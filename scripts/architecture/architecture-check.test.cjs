const assert = require('node:assert/strict');
const { test } = require('node:test');
const { sourceFile, scriptLines } = require('./architecture-lines.cjs');
const { cycles, increased, controllerBoundaries } = require('./architecture-inventory.cjs');

const parse = (file, text) => [...scriptLines(sourceFile(file, text))];
const delimiter = String.fromCharCode(96);

test('counts code and mixed comments while ignoring trivia and JSX comment containers', () => {
  assert.deepEqual(parse('sample.ts', '// comment\n/** docs\n * docs\n */\nconst a = 1; // trailing\n/* comment */\nconst b = "https://slash.test/*literal*/";\nconst c = /https?:\\/\\//;\n'), [5, 7, 8]);
  assert.deepEqual(parse('sample.tsx', 'const a = <main>\n {/* comment */}\n {/* another\n   comment */}\n text\n</main>;\n'), [1, 5, 6]);
  assert.deepEqual(parse('sample.ts', 'const a = ' + delimiter + 'first\n// literal\n\n/* literal */\n' + delimiter + ';'), [1, 2, 4, 5]);
});

test('handles blank files, mixed newline forms and exact boundaries', () => {
  assert.deepEqual(parse('sample.ts', ''), []);
  assert.deepEqual(parse('sample.ts', '\ufeff// note\r\n\rconst a = 1;\rconst b = 2;\n'), [3, 4]);
  for (const length of [299, 300, 301]) {
    const text = Array.from({ length }, (_, i) => 'let n' + i + ' = 0;').join('\n');
    assert.equal(parse('sample.ts', text).length, length);
  }
});

test('only newly introduced or increased violations fail progressive enforcement', () => {
  assert.deepEqual(increased({ 'lines:a': 304, 'lines:b': 318, 'typed-this:c': 1 }, {
    'lines:a': 306, 'lines:b': 310,
  }), [['lines:b', 318], ['typed-this:c', 1]]);
});

test('finds runtime cycle members and self-edges', () => {
  assert.deepEqual(cycles(new Map([
    ['a', new Set(['b'])], ['b', new Set(['a'])], ['c', new Set()], ['d', new Set(['d'])],
  ])), [['a', 'b'], ['d']]);
});

test('requires feature route constants and keeps Prisma out of controller methods', () => {
  const sample = sourceFile('example.controller.ts', "class Native { @Get('all') list() { return this.prisma.user.findMany(); } }");
  const result = {};
  controllerBoundaries(sample.statements[0], 'example.controller.ts', result);
  assert.deepEqual(result, {
    'inline-route:example.controller.ts': 1,
    'controller-persistence:example.controller.ts': 1,
  });
  const safe = sourceFile('example.controller.ts', 'class Native { @Get(paths.all) list() { return this.users.findMany(); } }');
  const accepted = {};
  controllerBoundaries(safe.statements[0], 'example.controller.ts', accepted);
  assert.deepEqual(accepted, {});
});

const { expectedPlacement } = require('./architecture-placement.cjs');

function placement(file, text = 'export const example = 1;') {
  const full = 'src/modules/' + file;
  return expectedPlacement(sourceFile(full, text), full)?.replace('src/modules/', '');
}

test('requires the matching feature layer wherever it applies', () => {
  assert.equal(placement('deals/services/deal.service.ts'), undefined);
  assert.equal(placement('deals/deal.service.ts'), 'deals/services/deal.service.ts');
  assert.equal(placement('deals/routes/deal.service.ts'), 'deals/services/deal.service.ts');
  assert.equal(placement('deals/services/deal.repository.ts'), 'deals/repositories/deal.repository.ts');
  assert.equal(placement('deals/services/routes/deal.service.ts'), 'deals/services/deal.service.ts');
  assert.equal(placement('deals/deals.module.ts'), undefined);
  assert.equal(placement('deals/deal.service.spec.ts'), undefined);
});

test('preserves nested domains while enforcing their layer folders', () => {
  assert.equal(placement('settings/documents/controllers/document-settings.controller.ts'), undefined);
  assert.equal(placement('settings/documents/document-settings.routes.ts'), 'settings/documents/routes/document-settings.routes.ts');
  assert.equal(placement('tasks/storage/config/multer-task-attachment.config.ts'), undefined);
  assert.equal(placement('tasks/storage/attachment.types.ts'), 'tasks/storage/types/attachment.types.ts');
});

test('allows the exact native storage provider exception only', () => {
  assert.equal(placement('tasks/storage/local-storage.provider.ts'), undefined);
  assert.equal(placement('tasks/storage/other-storage.provider.ts'), 'tasks/storage/providers/other-storage.provider.ts');
});

test('recognizes controller implementation in route files and by Nest decorator aliases', () => {
  assert.equal(placement('users/routes/user.routes.ts'), undefined);
  assert.equal(placement('users/routes/user-base.routes.ts', 'export abstract class UserRoutesBase {}'),
    'users/controllers/user-base.controller.ts');
  assert.equal(placement('users/routes/user.routes.ts', 'export const User = class {};'),
    'users/controllers/user.controller.ts');
  assert.equal(placement('users/utils/user.util.ts', "import { Controller as Handler } from '@nestjs/common'; @Handler() class UserController {}"),
    'users/controllers/user.controller.ts');
  assert.equal(placement('users/services/user.service.ts', "import * as nest from '@nestjs/common'; @nest.Controller() class UserController {}"),
    'users/controllers/user.controller.ts');
});
