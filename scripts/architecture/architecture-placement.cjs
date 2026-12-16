const path = require('node:path').posix;
const ts = require('typescript');

const featurePrefix = 'src/modules/';
const frameworkProviders = new Set(['src/modules/tasks/storage/local-storage.provider.ts']);
const layerFolders = new Map([
  ['controller', 'controllers'], ['service', 'services'], ['repository', 'repositories'],
  ['dto', 'dto'], ['types', 'types'], ['util', 'utils'], ['constants', 'constants'],
  ['routes', 'routes'], ['guard', 'guards'], ['decorator', 'decorators'],
  ['interceptor', 'interceptors'], ['filter', 'filters'], ['pipe', 'pipes'],
  ['config', 'config'], ['provider', 'providers'],
]);
const layerNames = new Set(layerFolders.values());

function controllerFile(parsed, routeMetadata) {
  const nestController = new Set();
  const nestNamespaces = new Set();
  for (const item of parsed.statements) {
    if (!ts.isImportDeclaration(item) || item.moduleSpecifier.text !== '@nestjs/common') continue;
    const bindings = item.importClause?.namedBindings;
    if (!bindings) continue;
    if (ts.isNamespaceImport(bindings)) nestNamespaces.add(bindings.name.text);
    else for (const name of bindings.elements) {
      if ((name.propertyName ?? name.name).text === 'Controller') nestController.add(name.name.text);
    }
  }
  return parsed.statements.some(item => {
    if (!ts.isClassDeclaration(item) && !(routeMetadata && ts.isVariableStatement(item))) return false;
    if (routeMetadata && ts.isVariableStatement(item)) {
      return item.declarationList.declarations.some(decl => decl.initializer && ts.isClassExpression(decl.initializer));
    }
    if (routeMetadata) return true;
    return (ts.getDecorators(item) ?? []).some(decorator => {
      const expression = decorator.expression;
      if (!ts.isCallExpression(expression)) return false;
      const target = expression.expression;
      if (ts.isIdentifier(target)) return nestController.has(target.text);
      return ts.isPropertyAccessExpression(target) && target.name.text === 'Controller' &&
        ts.isIdentifier(target.expression) && nestNamespaces.has(target.expression.text);
    });
  });
}

function expectedPlacement(parsed, file) {
  if (!file.startsWith(featurePrefix) || frameworkProviders.has(file)) return;
  const [feature, ...parts] = file.slice(featurePrefix.length).split('/');
  const name = parts.pop();
  if (!name || /(?:^|[.-])spec\.ts$/.test(name) || name.endsWith('.module.ts')) return;
  const match = name.match(/\.([^.]+)\.ts$/);
  const suffix = match?.[1];
  const isController = controllerFile(parsed, suffix === 'routes');
  const layer = isController ? 'controller' : suffix;
  const folder = layerFolders.get(layer);
  if (!folder) return;
  const expectedName = isController && suffix !== 'controller'
    ? name.replace(/(?:\.[^.]+)?\.ts$/, '.controller.ts')
    : name;
  const firstLayer = parts.findIndex(part => layerNames.has(part));
  const start = firstLayer === -1 ? parts.length : firstLayer;
  const subfolders = parts.slice(start).filter(part => !layerNames.has(part));
  const expected = path.join(featurePrefix, feature, ...parts.slice(0, start), folder, ...subfolders, expectedName);
  if (expected !== file) return expected;
}

module.exports = { expectedPlacement, frameworkProviders };
