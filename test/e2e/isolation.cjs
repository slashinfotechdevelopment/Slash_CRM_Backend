const assert = require('node:assert/strict');
const { existsSync, realpathSync } = require('node:fs');
const path = require('node:path');
const { testTarget, verifyMigrated } = require('./database.cjs');

module.exports = async () => {
  const runRoot = process.env.SLASH_E2E_RUN_ROOT;
  assert.ok(runRoot, 'Use npm run test:e2e with an isolated database URL.');
  const root = realpathSync(runRoot);
  assert.equal(realpathSync(process.cwd()), root);
  assert.match(path.basename(root), /^slash-e2e-[a-z0-9]+$/i);
  assert.ok(
    !existsSync(path.join(root, '.env')),
    'The snapshot must not contain a .env file.',
  );

  const target = testTarget(process.env.SLASH_E2E_DATABASE_URL, 'legacy');
  const pairs = [
    ['SLASH_CATALOG_TEST_DATABASE_URL', 'catalog'],
    ['SLASH_COURSE_TEST_DATABASE_URL', 'course'],
  ];
  for (const [key, kind] of pairs) {
    if (process.env[key]) testTarget(process.env[key], kind);
  }

  for (const key of ['STORAGE_LOCAL_ROOT', 'TMPDIR', 'TMP', 'TEMP']) {
    const resolved = realpathSync(process.env[key] || '.');
    assert.ok(
      resolved.startsWith(root + path.sep),
      key + ' must be inside the E2E workspace.',
    );
  }
  assert.equal(
    process.env.DATABASE_URL,
    'mysql://unused@127.0.0.1:1/no_fallback',
  );
  assert.equal(process.env.NODE_ENV, 'test');
  assert.equal(process.env.HOST, '127.0.0.1');
  assert.equal(process.env.PORT, '0');
  assert.equal(process.env.CLAMAV_HOST, '127.0.0.1');
  assert.equal(process.env.SMTP_HOST, 'in-memory.invalid');
  assert.ok(process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 48);
  assert.ok(/^[0-9a-f]{64}$/.test(process.env.OTP_HMAC_SECRET || ''));
  assert.notEqual(process.env.OTP_HMAC_SECRET, process.env.JWT_SECRET);
  const appSettings = {
    DB_HOST: target.host,
    DB_PORT: String(target.port),
    DB_NAME: target.database,
    DB_USER: target.user,
    DB_PASSWORD: target.password,
  };
  for (const [key, value] of Object.entries(appSettings)) {
    assert.ok(
      process.env[key] === value,
      key + ' does not match the verified test target.',
    );
  }
  await verifyMigrated(target, root);
};
