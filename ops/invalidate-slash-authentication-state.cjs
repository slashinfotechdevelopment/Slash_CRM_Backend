const assert = require('node:assert/strict');

async function invalidateAuthenticationState(connection) {
  await connection.beginTransaction();
  try {
    const sessions = await connection.query(
      "UPDATE user_sessions SET status='REVOKED', revoked_at=CURRENT_TIMESTAMP(3), updated_at=CURRENT_TIMESTAMP(3) WHERE status='ACTIVE'",
    );
    const challenges = await connection.query("UPDATE otp_requests SET status='CANCELLED' WHERE status='PENDING'");
    await connection.commit();
    return { revokedSessions: sessions.affectedRows, cancelledChallenges: challenges.affectedRows };
  } catch (error) {
    await connection.rollback();
    throw error;
  }
}

if (require.main === module) {
  async function rotateDevelopment() {
    assert.deepEqual(process.argv.slice(2), ['--normal-development', '--writers-paused', '--rotation-approved']);
    const fs = require('node:fs');
    const path = require('node:path');
    const dotenv = require('dotenv');
    const mariadb = require('mariadb');
    const { createHash } = require('node:crypto');
    const config = dotenv.parse(fs.readFileSync(path.join(__dirname, '..', '.env')));
    const url = new URL(config.DATABASE_URL);
    if (url.protocol !== 'mysql:' || !['localhost', '127.0.0.1'].includes(url.hostname) ||
      Number(url.port || 3306) !== 3306 || url.pathname !== '/slash_infotech_crm' || url.search || url.hash) {
      throw new Error('Expected the exact local development MySQL target.');
    }
    const connection = await mariadb.createConnection({ host: '127.0.0.1', port: 3306, database: 'slash_infotech_crm',
      user: decodeURIComponent(url.username), password: decodeURIComponent(url.password), allowPublicKeyRetrieval: true });
    try {
      const [actual] = await connection.query('SELECT DATABASE() AS name, @@port AS port');
      assert.equal(actual.name, 'slash_infotech_crm');
      assert.equal(Number(actual.port), 3306);
      const directory = path.join(__dirname, '..', 'prisma', 'migrations');
      const expected = fs.readdirSync(directory, { withFileTypes: true }).filter(entry => entry.isDirectory());
      const ledger = await connection.query(
        'SELECT migration_name, checksum, finished_at, rolled_back_at FROM _prisma_migrations',
      );
      assert.ok(ledger.every(row => row.finished_at || row.rolled_back_at));
      const applied = ledger.filter(row => row.finished_at && !row.rolled_back_at);
      assert.deepEqual(applied.map(row => row.migration_name).sort(), expected.map(entry => entry.name).sort());
      for (const row of applied) {
        const sql = fs.readFileSync(path.join(directory, row.migration_name, 'migration.sql'));
        assert.equal(createHash('sha256').update(sql).digest('hex'), row.checksum);
      }
      const active = await invalidateAuthenticationState(connection);
      console.log(JSON.stringify(active));
    } finally { await connection.end(); }
  }
  rotateDevelopment().catch(() => {
    console.error('Authentication-state rotation did not complete.');
    process.exitCode = 1;
  });
}

module.exports = { invalidateAuthenticationState };
