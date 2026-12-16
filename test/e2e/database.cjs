const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readdirSync, readFileSync } = require('node:fs');
const path = require('node:path');
const mariadb = require('mariadb');

function testTarget(value, kind) {
  const url = new URL(value || 'about:blank');
  const prefix = { legacy: '(?:legacy|assignment)', catalog: 'catalog', course: 'course' }[
    kind
  ];
  const name = url.pathname.slice(1);
  assert.ok(
    prefix &&
      url.protocol === 'mysql:' &&
      ['localhost', '127.0.0.1'].includes(url.hostname) &&
      Number(url.port || 3306) === 3306 &&
      new RegExp('^slash_' + prefix + '_test_[a-z0-9_]+$').test(name) &&
      url.username &&
      !url.search &&
      !url.hash,
    'An explicit localhost MySQL URL for a dedicated ' +
      kind +
      ' test database is required.',
  );
  return {
    host: url.hostname,
    port: 3306,
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: name,
    allowPublicKeyRetrieval: true,
  };
}

async function verifyMigrated(target, project) {
  const db = await mariadb.createConnection(target);
  try {
    const [actual] = await db.query('SELECT DATABASE() name, @@port port');
    assert.equal(actual.name, target.database);
    assert.equal(Number(actual.port), target.port);
    const root = path.join(project, 'prisma', 'migrations');
    const files = readdirSync(root, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
    assert.ok(files.length >= 13, 'Expected the CRM migration history.');
    const history = await db.query(
      'SELECT migration_name name, checksum, finished_at, rolled_back_at FROM _prisma_migrations',
    );
    assert.ok(history.every((row) => row.finished_at || row.rolled_back_at));
    const applied = history.filter(
      (row) => row.finished_at && !row.rolled_back_at,
    );
    assert.equal(
      applied
        .map((row) => row.name)
        .sort()
        .join(),
      files.join(),
    );
    for (const row of applied) {
      const bytes = readFileSync(path.join(root, row.name, 'migration.sql'));
      assert.equal(
        createHash('sha256').update(bytes).digest('hex'),
        row.checksum,
        row.name,
      );
    }
    return { database: actual.name, migrations: applied.length };
  } finally {
    await db.end();
  }
}

module.exports = { testTarget, verifyMigrated };
