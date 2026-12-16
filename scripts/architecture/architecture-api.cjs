require('reflect-metadata');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { RequestMethod } = require('@nestjs/common');
const {
  GUARDS_METADATA, HEADERS_METADATA, HTTP_CODE_METADATA, INTERCEPTORS_METADATA, METHOD_METADATA,
  MODULE_METADATA, PARAMTYPES_METADATA, PATH_METADATA, PIPES_METADATA, REDIRECT_METADATA,
  ROUTE_ARGS_METADATA, SSE_METADATA, VERSION_METADATA,
} = require('@nestjs/common/constants');
const { MetadataScanner } = require('@nestjs/core/metadata-scanner');
const { DECORATORS } = require(path.join(path.dirname(require.resolve('@nestjs/swagger')), 'constants.js'));

const scanner = new MetadataScanner();
const meta = (name, target) => Reflect.getMetadata(name, target);
const array = value => value === undefined ? [] : Array.isArray(value) ? value : [value];
const token = item => typeof item === 'function' ? item.name : typeof item === 'symbol' ? String(item) :
  typeof item === 'object' && item !== null ? item.constructor?.name : item;
const permissionKey = key => typeof key === 'string' && /permission/i.test(key);
const endpoints = value => value === undefined ? [''] : array(value);
const prefixPath = (prefix, route) => '/' + ['api', prefix, route].map(p => p.replace(/^\/+|\/+$/g, '')).filter(Boolean).join('/');
const listMeta = (name, target) => array(meta(name, target)).map(token);

function describe(value, active = new Set()) {
  if (typeof value === 'function') return { typeName: value.name };
  if (typeof value === 'bigint' || typeof value === 'symbol') return String(value);
  if (!value || typeof value !== 'object') return value;
  if (active.has(value)) return { circular: true };
  const next = new Set([...active, value]);
  if (Array.isArray(value)) return value.map(item => describe(item, next));
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, describe(value[key], next)]));
}

function operation(controller, handler) {
  const prototype = controller.prototype;
  const method = prototype[handler];
  let owner = prototype;
  while (owner && !Object.prototype.hasOwnProperty.call(owner, handler)) owner = Object.getPrototypeOf(owner);
  const request = Reflect.getMetadata(ROUTE_ARGS_METADATA, controller, handler);
  const parameters = Reflect.getMetadata(PARAMTYPES_METADATA, prototype, handler) ?? [];
  const recognized = ['API_OPERATION', 'API_PARAMETERS', 'API_RESPONSE', 'API_SECURITY', 'API_CONSUMES', 'API_PRODUCES'];
  return {
    controller: controller.name,
    handler,
    guards: [...listMeta(GUARDS_METADATA, controller), ...listMeta(GUARDS_METADATA, method)],
    interceptors: [...listMeta(INTERCEPTORS_METADATA, controller), ...listMeta(INTERCEPTORS_METADATA, method)]
      .map(name => typeof name === 'string' && /^[0-9a-f]{21}$/.test(name) ? '<Nest mixin>' : name),
    pipes: [...listMeta(PIPES_METADATA, controller), ...listMeta(PIPES_METADATA, method)],
    permissions: Object.fromEntries([...new Set([...Reflect.getMetadataKeys(controller), ...Reflect.getMetadataKeys(method)])]
      .filter(permissionKey).sort().map(key => [key, meta(key, method) ?? meta(key, controller)])),
    status: meta(HTTP_CODE_METADATA, method) ?? (meta(METHOD_METADATA, method) === RequestMethod.POST ? 201 : 200),
    headers: array(meta(HEADERS_METADATA, method)),
    redirect: meta(REDIRECT_METADATA, method),
    sse: meta(SSE_METADATA, method) ?? false,
    version: meta(VERSION_METADATA, method) ?? meta(VERSION_METADATA, controller),
    request: Object.entries(request ?? {}).sort(([, a], [, b]) => a.index - b.index).map(([key, argument]) => ({
      binding: key.includes('__customRouteArgs__') ? 'custom' : key.split(':')[0],
      index: argument.index, parameterType: token(parameters[argument.index]),
      data: argument.data, pipes: array(argument.pipes).map(token),
    })),
    returnType: token(Reflect.getMetadata('design:returntype', prototype, handler)),
    swagger: Object.fromEntries(recognized.map(key => [key, describe(meta(DECORATORS[key], method))]).filter(([, value]) => value !== undefined)),
    declaredOn: owner?.constructor.name ?? controller.name,
  };
}

function moduleGraph(root) {
  const ordered = [];
  const seen = new Set();
  function add(module) {
    if (!module || seen.has(module)) return;
    seen.add(module);
    ordered.push(module);
    const type = module.module ?? module;
    const imports = [...array(meta(MODULE_METADATA.IMPORTS, type)), ...array(module.imports)];
    for (const value of imports) add(value?.forwardRef ? value.forwardRef() : value);
  }
  add(root);
  return ordered;
}

function overlapping(a, b) {
  const parts = entry => entry.path.split('/').filter(Boolean);
  if (a.method !== b.method) return false;
  const left = parts(a);
  const right = parts(b);
  return left.length === right.length && left.every((segment, index) =>
    segment === right[index] || segment.startsWith(':') || right[index].startsWith(':'));
}

function capture(root) {
  if (process.env.SLASH_ARCHITECTURE_SOURCE) {
    require('ts-node').register({ project: path.join(root, 'tsconfig.json'), transpileOnly: true, experimentalResolver: true });
  }
  const { AppModule } = !process.env.SLASH_ARCHITECTURE_SOURCE && fs.existsSync(path.join(root, 'dist', 'app.module.js'))
    ? require(path.join(root, 'dist', 'app.module.js'))
    : require(path.join(root, 'src', 'app.module.ts'));
  const graph = moduleGraph(AppModule);
  const operations = [];
  const modules = [];
  for (const entry of graph) {
    const type = entry.module ?? entry;
    const controllers = [...array(meta(MODULE_METADATA.CONTROLLERS, type)), ...array(entry.controllers)];
    modules.push({ module: type.name, controllers: controllers.map(token), imports: [
      ...array(meta(MODULE_METADATA.IMPORTS, type)), ...array(entry.imports),
    ].map(value => token(value?.module ?? value)), exports: [
      ...array(meta(MODULE_METADATA.EXPORTS, type)), ...array(entry.exports),
    ].map(value => token(value?.provide ?? value)) });
    for (const controller of controllers) {
      for (const handler of scanner.getAllMethodNames(controller.prototype)) {
        const method = controller.prototype[handler];
        const route = meta(PATH_METADATA, method);
        if (route === undefined) continue;
        const detail = operation(controller, handler);
        for (const prefix of endpoints(meta(PATH_METADATA, controller))) {
          for (const segment of endpoints(route)) {
            operations.push({ order: operations.length, module: type.name, method: RequestMethod[meta(METHOD_METADATA, method)],
              path: prefixPath(prefix, segment), ...detail });
          }
        }
      }
    }
  }
  const overlaps = [];
  for (let i = 0; i < operations.length; i++) for (let j = i + 1; j < operations.length; j++) {
    if (overlapping(operations[i], operations[j])) overlaps.push([i, j]);
  }
  assert.ok(operations.length, 'No Nest operations registered');
  return { prefix: '/api', modules, operations, overlaps };
}

if (require.main === module) {
  const root = path.resolve(process.argv[2] || '.');
  assert.ok(!fs.existsSync(path.join(root, '.env')), 'Metadata capture must use the isolated workspace');
  const result = capture(root);
  const output = process.argv[3];
  if (output) fs.writeFileSync(output, JSON.stringify(result, null, 2) + '\n');
  else console.log(JSON.stringify(result, null, 2));
  if (output) console.log(JSON.stringify({ operations: result.operations.length, overlaps: result.overlaps.length, output }));
}
module.exports = { capture, overlapping };
