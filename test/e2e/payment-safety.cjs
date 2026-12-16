const assert = require('node:assert/strict');
const mariadb = require('mariadb');

const flags = [
  '$.gateway.simulationEnabled', '$.gateway.liveEnabled', '$.operationalRestrictions.projectCommencement',
  '$.operationalRestrictions.courseEnrollment', '$.operationalRestrictions.courseCommencement',
  '$.operationalRestrictions.internshipCommencement',
];

async function checkOptionalPaymentFlags(target, restore) {
  assert.match(target.database, /^slash_(legacy|assignment)_test_[a-z0-9_]+$/);
  const connection = await mariadb.createConnection(target);
  try {
    const [actual] = await connection.query('SELECT DATABASE() AS name, @@port AS port');
    assert.equal(actual.name, target.database);
    assert.equal(Number(actual.port), target.port);
    const fields = flags.map((_, index) => 'JSON_UNQUOTE(JSON_EXTRACT(configuration, ?)) AS flag' + index);
    const [row] = await connection.query('SELECT ' + fields.join(',') + ' FROM payment_policy WHERE id=1', flags);
    const enabled = flags.filter((_, index) => ['true', true, '1', 1].includes(row?.['flag' + index]));
    if (!enabled.length) return;
    if (restore) {
      const fields = enabled.map(() => "?, CAST('false' AS JSON)").join(',');
      await connection.query('UPDATE payment_policy SET configuration=JSON_SET(configuration,' + fields + ') WHERE id=1', enabled);
    }
    throw new Error(restore ? 'Guarded E2E restored leaked optional payment flags.' : 'The isolated target has optional payment flags enabled.');
  } finally { await connection.end(); }
}

module.exports = { checkOptionalPaymentFlags };
