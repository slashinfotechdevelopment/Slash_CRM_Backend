const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { powershellLines, scriptLines, sourceFile } = require('./architecture-lines.cjs');
const { expectedPlacement, frameworkProviders } = require('./architecture-placement.cjs');

const extensions = /\.(?:[cm]?[jt]sx?|ps1)$/i;
const featurePrefix = 'src/modules/';
const approvedLayer = /\.(?:routes|controller|service|repository|dto|types|util|constants|spec|module)\.ts$/;
const framework = /\.(?:guard|decorator|interceptor|filter|pipe|config)\.ts$/;
const placeholders = /(?:^|[-.])(?:helper|manager|handler|facade|mixin|orchestrator|core|part\d+|utils\d*|provider)(?=[-.])/;
const layers = /\.(controller|service|repository|module)\.ts$/;
const normalized = file => file.split(path.sep).join('/');

function retainedSources(root) {
  const scopes = ['src', 'test', 'scripts', 'ops', 'prisma'];
  const scoped = scopes.flatMap(dir => {
    const base = path.join(root, dir);
    if (!fs.existsSync(base)) return [];
    return fs.readdirSync(base, { recursive: true, withFileTypes: true })
      .filter(entry => entry.isFile())
      .map(entry => path.relative(root, path.join(entry.parentPath ?? entry.path, entry.name)));
  });
  const top = fs.readdirSync(root, { withFileTypes: true }).filter(entry => entry.isFile()).map(entry => entry.name);
  return [...top, ...scoped].map(normalized).filter(file =>
    extensions.test(file) && !/^(?:src\/generated|prisma\/migrations)\//.test(file)).sort();
}

function decorators(node) {
  return (ts.canHaveDecorators(node) ? ts.getDecorators(node) : []) ?? [];
}

function classLayer(node) {
  return decorators(node).map(item => {
    const expression = item.expression;
    return ts.isCallExpression(expression) ? expression.expression.getText() : expression.getText();
  });
}

function visit(node, action) {
  action(node);
  ts.forEachChild(node, next => visit(next, action));
}

function cycles(graph) {
  const stack = [];
  const visiting = new Set();
  const positions = new Map();
  const result = [];
  let serial = 0;
  function search(node) {
    const value = { index: serial, lowest: serial++ };
    positions.set(node, value);
    visiting.add(node);
    stack.push(node);
    for (const next of graph.get(node) ?? []) {
      if (!positions.has(next)) {
        search(next);
        value.lowest = Math.min(value.lowest, positions.get(next).lowest);
      } else if (visiting.has(next)) {
        value.lowest = Math.min(value.lowest, positions.get(next).index);
      }
    }
    if (value.lowest !== value.index) return;
    const group = [];
    let member;
    do {
      member = stack.pop();
      visiting.delete(member);
      group.push(member);
    } while (member !== node);
    if (group.length > 1 || graph.get(node)?.has(node)) result.push(group.sort());
  }
  for (const key of graph.keys()) if (!positions.has(key)) search(key);
  return result.sort((a, b) => a[0].localeCompare(b[0]));
}

function moduleImports(node) {
  const metadata = decorators(node).find(d => ts.isCallExpression(d.expression) && d.expression.expression.getText() === 'Module');
  const value = metadata?.expression.arguments[0];
  const imports = value && ts.isObjectLiteralExpression(value) && value.properties.find(prop =>
    ts.isPropertyAssignment(prop) && prop.name.getText() === 'imports')?.initializer;
  if (!imports || !ts.isArrayLiteralExpression(imports)) return new Set();
  return new Set(imports.elements.flatMap(item => {
    if (ts.isIdentifier(item)) return [item.text];
    if (ts.isCallExpression(item) && ts.isPropertyAccessExpression(item.expression)) {
      return [item.expression.expression.getText()];
    }
    const target = item.getText().match(/^forwardRef\(\(\)\s*=>\s*(\w+)/);
    return target ? [target[1]] : [];
  }));
}

function classMismatch(parsed, file) {
  const layer = path.basename(file).match(layers)?.[1];
  if (!layer) return;
  const exported = parsed.statements.filter(node => ts.isClassDeclaration(node) && node.name &&
    node.modifiers?.some(m => m.kind === ts.SyntaxKind.ExportKeyword) &&
    !node.modifiers?.some(m => m.kind === ts.SyntaxKind.AbstractKeyword));
  let primary = exported.filter(node => node.name.text.toLowerCase().endsWith(layer));
  if (primary.length !== 1 && exported.length === 1) primary = exported;
  if (primary.length !== 1) return;
  const name = primary[0].name.text;
  const stem = path.basename(file, '.ts').replace(/[-.]/g, '').toLowerCase();
  if (stem !== name.toLowerCase()) return name;
}

function isForward(node) {
  if (!ts.isMethodDeclaration(node) || decorators(node).length || node.body?.statements.length !== 1) return false;
  const statement = node.body.statements[0];
  if (!ts.isReturnStatement(statement) || !statement.expression) return false;
  const target = ts.isAwaitExpression(statement.expression) ? statement.expression.expression : statement.expression;
  return ts.isCallExpression(target) && /^this\.\w+\.\w+$/.test(target.expression.getText()) &&
    target.arguments.length === node.parameters.length &&
    target.arguments.every((arg, index) => arg.getText() === node.parameters[index].name.getText());
}

function controllerBoundaries(node, file, violations) {
  const routeDecorators = /^(?:Controller|Get|Post|Put|Patch|Delete|Head|Options|All|Sse|RequirePermissions|RequireAnyPermissions)$/;
  const routes = decorators(node).some(d => d.expression.expression?.getText() === 'Controller') ||
    node.members.some(member => decorators(member).some(d => routeDecorators.test(d.expression.expression?.getText() ?? '')));
  if (!routes) return;
  visit(node, child => {
    if (ts.isDecorator(child) && ts.isCallExpression(child.expression) && routeDecorators.test(child.expression.expression.getText())) {
      const literals = child.expression.arguments.flatMap(arg => ts.isArrayLiteralExpression(arg) ? [...arg.elements] : [arg]);
      if (literals.some(literal => ts.isStringLiteral(literal) || ts.isNoSubstitutionTemplateLiteral(literal))) {
        const key = 'inline-route:' + file;
        violations[key] = (violations[key] ?? 0) + 1;
      }
    }
    if (!ts.isCallExpression(child) || !ts.isPropertyAccessExpression(child.expression)) return;
    const { name, expression } = child.expression;
    const directQuery = /^(?:findFirst|findUnique|findMany|create|update|delete|upsert|aggregate|groupBy|count)/.test(name.text) &&
      /^(?:tx|this\.(?:db|prisma))\.\w+$/.test(expression.getText());
    if (directQuery || /^\$(?:transaction|queryRaw|executeRaw)/.test(name.text)) {
      const key = 'controller-persistence:' + file;
      violations[key] = (violations[key] ?? 0) + 1;
    }
  });
}

function collectFile(parsed, file, totals, modules, violations) {
  let typedThis = 0;
  let aliases = 0;
  const byName = new Set();
  visit(parsed, node => {
    if (node.kind === ts.SyntaxKind.AnyKeyword) totals.explicitAny++;
    if ((ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node)) && node.parameters[0]?.name.getText() === 'this') {
      typedThis++;
      if (node.name) byName.add(node.name.getText());
    }
    if (ts.isClassDeclaration(node) && node.name) {
      const name = node.name.text;
      const registration = classLayer(node);
      if (registration.includes('Module')) modules.set(name, moduleImports(node));
      if (registration.includes('Controller')) totals.controllers++;
      if (file.startsWith(featurePrefix)) controllerBoundaries(node, file, violations);
      if (name.endsWith('Service')) totals.serviceNamedClasses++;
      if (name.endsWith('Repository')) totals.repositoryNamedClasses++;
      for (const member of node.members) if (isForward(member) && file.endsWith('.service.ts')) {
        totals.forwards.push({ file, member: name + '.' + member.name.getText() });
      }
    }
  });
  if (typedThis) violations['typed-this:' + file] = typedThis;
  const mismatch = file.startsWith(featurePrefix) && classMismatch(parsed, file);
  if (mismatch) violations['class:' + file + ':' + mismatch] = 1;
  if (!file.startsWith(featurePrefix)) return;
  const placement = expectedPlacement(parsed, file);
  if (placement) violations['placement:' + file + ' -> ' + placement] = 1;
  const base = path.basename(file);
  if ((!approvedLayer.test(base) && !framework.test(base) && !/\.e2e-spec\.ts$/.test(base) &&
       !frameworkProviders.has(file)) || (placeholders.test(base) && !frameworkProviders.has(file))) {
    violations['naming:' + file] = 1;
  }
  for (const node of parsed.statements) {
    if (!ts.isClassDeclaration(node)) continue;
    for (const member of node.members) if (ts.isPropertyDeclaration(member) &&
      member.initializer && ts.isIdentifier(member.initializer)) {
      const id = member.initializer.text;
      if (id.endsWith('Operation') || byName.has(id)) aliases++;
    }
  }
  if (aliases) violations['bound-operation:' + file] = aliases;
}

function emittedGraph(sources) {
  const config = { module: ts.ModuleKind.NodeNext, target: ts.ScriptTarget.ES2023, experimentalDecorators: true, emitDecoratorMetadata: true };
  const graph = new Map();
  for (const [file, parsed] of sources) {
    const built = ts.transpileModule(parsed.text, { fileName: file, compilerOptions: config }).outputText;
    const targets = new Set();
    for (const match of built.matchAll(/\brequire\(["'](\.[^"']+)["']\)|(?:\bfrom\s+|\bimport\s*)["'](\.[^"']+)["']/g)) {
      const target = path.posix.normalize(path.posix.join(path.posix.dirname(file), match[1] || match[2]));
      const resolved = [target, target.replace(/\.js$/, '.ts'), target + '.ts', target + '/index.ts'].find(item => sources.has(item));
      if (resolved) targets.add(resolved);
    }
    graph.set(file, targets);
  }
  return graph;
}

function measure(root) {
  const files = retainedSources(root);
  const sources = new Map();
  const modules = new Map();
  const violations = {};
  const inventory = {};
  const totals = { files: files.length, features: fs.readdirSync(path.join(root, 'src/modules'), { withFileTypes: true }).filter(x => x.isDirectory()).length,
    modules: 0, controllers: 0, serviceNamedClasses: 0, repositoryNamedClasses: 0, repositoryFiles: 0, explicitAny: 0, forwards: [] };
  for (const file of files) {
    const full = path.join(root, file);
    const text = fs.readFileSync(full, 'utf8');
    let count;
    if (file.endsWith('.ps1')) count = powershellLines(full, text).size;
    else {
      const parsed = sourceFile(file, text);
      count = scriptLines(parsed).size;
      if (file.startsWith('src/') && !file.endsWith('.spec.ts')) {
        sources.set(file, parsed);
        collectFile(parsed, file, totals, modules, violations);
        if (file.includes('/repositories/') || file.endsWith('.repository.ts')) totals.repositoryFiles++;
      }
    }
    inventory[file] = count;
    if (count > 300) violations['lines:' + file] = count;
  }
  totals.modules = modules.size;
  const nest = cycles(new Map([...modules].map(([key, values]) => [key, new Set([...values].filter(item => modules.has(item)))])));
  const runtime = cycles(emittedGraph(sources));
  for (const members of nest) violations['nest-cycle:' + members.join('|')] = 1;
  for (const members of runtime) violations['runtime-cycle:' + members.join('|')] = 1;
  return { totals, inventory, violations, runtime, nest };
}

function increased(current, baseline) {
  return Object.entries(current).filter(([key, value]) => value > (baseline[key] ?? 0));
}

module.exports = { increased, measure, cycles, retainedSources, controllerBoundaries };
