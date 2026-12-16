const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { testTarget, verifyMigrated } = require('./database.cjs');
const { stageBrowserBuild } = require('./browser-build.cjs');
const { checkOptionalPaymentFlags } = require('./payment-safety.cjs');

async function run() {
  const project = path.resolve(__dirname, '../..');
  const target = testTarget(process.env.SLASH_E2E_DATABASE_URL, 'legacy');
  const identity = await verifyMigrated(target, project);
  await checkOptionalPaymentFlags(target, false);
  for (const [key, kind] of [
    ['SLASH_CATALOG_TEST_DATABASE_URL', 'catalog'],
    ['SLASH_COURSE_TEST_DATABASE_URL', 'course'],
  ]) {
    if (process.env[key])
      await verifyMigrated(testTarget(process.env[key], kind), project);
  }

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'slash-e2e-'));
  for (const entry of [
    'src',
    'test',
    'prisma',
    'ops',
    'package.json',
    'tsconfig.json',
    'jest.config.ts',
  ]) {
    fs.cpSync(path.join(project, entry), path.join(root, entry), {
      recursive: true,
    });
  }
  fs.symlinkSync(
    path.join(project, 'node_modules'),
    path.join(root, 'node_modules'),
    'junction',
  );
  const storage = fs.mkdtempSync(path.join(root, 'storage-'));
  const temp = fs.mkdtempSync(path.join(root, 'tmp-'));

  // Keep host tooling available while discarding application settings from the caller.
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) =>
      /^(path|systemroot|windir|comspec|pathext|home|userprofile|appdata|localappdata|systemdrive|number_of_processors|processor_architecture|slash_(?:e2e_database|catalog_test_database|course_test_database)_url)$/i.test(
        key,
      ),
    ),
  );
  if (process.env.SLASH_E2E_APPROVED_OPTIONAL_PAYMENTS === 'true')
    env.SLASH_E2E_APPROVED_OPTIONAL_PAYMENTS = 'true';
  for (const key of ['SLASH_PHASE88_WEB_BUILD', 'SLASH_PHASE88_WEB_CONTROL']) {
    if (process.env[key]) env[key] = stageBrowserBuild(process.env[key], root);
  }
  Object.assign(env, {
    SLASH_E2E_RUN_ROOT: root,
    DATABASE_URL: 'mysql://unused@127.0.0.1:1/no_fallback',
    DB_HOST: target.host,
    DB_PORT: String(target.port),
    DB_NAME: target.database,
    DB_USER: target.user,
    DB_PASSWORD: target.password,
    NODE_ENV: 'test',
    HOST: '127.0.0.1',
    PORT: '0',
    TZ: 'UTC',
    JWT_SECRET: randomBytes(48).toString('hex'),
    OTP_HMAC_SECRET: randomBytes(32).toString('hex'),
    SMTP_HOST: 'in-memory.invalid',
    SMTP_PORT: '1',
    SMTP_SECURE: 'false',
    SMTP_USER: 'test',
    SMTP_PASSWORD: 'test',
    SMTP_FROM_EMAIL: 'crm@example.invalid',
    STORAGE_LOCAL_ROOT: storage,
    SLASH_OTP_QUEUE_ROOT: path.join(storage, 'otp-queue'),
    TMPDIR: temp,
    TMP: temp,
    TEMP: temp,
    CLAMAV_ENABLED: 'false',
    CLAMAV_STRICT: 'false',
    CLAMAV_HOST: '127.0.0.1',
    CLAMAV_PORT: '1',
  });
  console.log(
    'Isolated E2E target:',
    identity.database,
    '| Migrations:',
    identity.migrations,
  );
  console.log('E2E workspace:', root);
  let result;
  try {
    result = spawnSync(
    process.execPath,
    [
      '--experimental-vm-modules',
      path.join(root, 'node_modules/jest/bin/jest.js'),
      '--config',
      'test/jest-e2e.json',
      '--runInBand',
      ...process.argv.slice(2),
    ],
    { cwd: root, env, stdio: 'inherit' },
    );
  } finally {
    await checkOptionalPaymentFlags(target, true);
  }
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}

run().catch((error) => {
  console.error(
    String(error.message).replace(/(?:mysql|mariadb):\/\/\S+/gi, '[redacted]'),
  );
  process.exitCode = 1;
});
