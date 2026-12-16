const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const { createHash, randomBytes } = require('node:crypto');
const mariadb = require('mariadb');
const { testTarget } = require('../test/e2e/database.cjs');

const external = ['CLI001', 'CLI002', 'CLI003', 'CLI004', 'CLI005'];
const admins = ['A001', 'A002'];
const historic = [...admins, ...external, 'CLI006'];
const profileFields = 'id,user_id,company_name,website,tax_number,address_line_1,address_line_2,city,state,postal_code,country,logo_media_id,created_at,updated_at';
const id = () => randomBytes(15).toString('hex');
const tuple = list => list.map(() => '?').join(',');
const counts = query => Number(query[0].n);

function cutoverTarget(value, assertedName) {
  const target = testTarget(value, 'legacy');
  assert.equal(target.database, assertedName);
  assert.match(target.database, /^slash_legacy_test_phase9c_upgrade_[a-f0-9]{10}$/);
  return { ...target, dateStrings: true };
}

function developmentTarget(value, assertedName, proof) {
  const url = new URL(value);
  assert.equal(assertedName, 'localhost:3306/slash_infotech_crm');
  assert.equal(url.protocol + '//' + url.host + url.pathname, 'mysql://' + assertedName);
  assert.ok(!url.search && !url.hash && url.username);
  assert.equal(proof.target, assertedName);
  assert.equal(proof.restoredSuccessful, 25);
  assert.match(proof.restoreDatabase, /^slash_legacy_test_phase9c_(?:upgrade|baseline)_[a-f0-9]{10}$/);
  assert.equal(createHash('sha256').update(fs.readFileSync(proof.backup.file)).digest('hex'), proof.backup.sha256);
  return { host: url.hostname, port: 3306, database: url.pathname.slice(1), user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password), allowPublicKeyRetrieval: true, dateStrings: true };
}

async function requireDevelopmentQuiescence(tx) {
  await new Promise((resolve, reject) => {
    const socket = net.connect(5000, '127.0.0.1');
    socket.once('connect', () => { socket.destroy(); reject(new Error('The API writer is still running.')); });
    socket.once('error', err => err.code === 'ECONNREFUSED' ? resolve() : reject(err));
    socket.setTimeout(3000, () => { socket.destroy(); reject(new Error('Writer state could not be verified.')); });
  });
  const rows = await tx.query(`SELECT COUNT(*) n FROM information_schema.PROCESSLIST
    WHERE DB=DATABASE() AND ID<>CONNECTION_ID() AND COMMAND<>'Sleep'`);
  assert.equal(counts(rows), 0);
}

async function audit(tx, user, change, details) {
  await tx.query(`INSERT INTO audit_logs (id, action, module, entity_type, entity_id, old_values, new_values, created_at)
    VALUES (?,'UPDATE','users','USER',?,?,?,UTC_TIMESTAMP(3))`, [id(), user.id,
    JSON.stringify({ type: user.type, status: user.status }), JSON.stringify({ change, ...details })]);
}

async function deactivateAuth(tx, users) {
  for (const user of users) {
    await tx.query(`UPDATE user_sessions SET status='REVOKED',revoked_at=UTC_TIMESTAMP(3),updated_at=UTC_TIMESTAMP(3)
      WHERE user_id=? AND status='ACTIVE'`, [user.id]);
    await tx.query(`UPDATE otp_requests SET status='CANCELLED'
      WHERE (user_id=? OR (user_id IS NULL AND email=?)) AND status IN ('PENDING','VERIFIED') AND consumed_at IS NULL`,
    [user.id, user.email]);
  }
}

async function cutover(databaseUrl, assertedName, manifest, developmentProof) {
  assert.deepEqual(manifest.map(x => x.code), historic);
  const target = developmentProof ? developmentTarget(databaseUrl, assertedName, developmentProof) : cutoverTarget(databaseUrl, assertedName);
  const tx = await mariadb.createConnection(target);
  try {
    const [db] = await tx.query('SELECT DATABASE() name, @@port port');
    assert.deepEqual([db.name, Number(db.port)], [target.database, 3306]);
    if (developmentProof) await requireDevelopmentQuiescence(tx);
    const migration = '20261128140000_expand_account_retirement';
    const [expand] = await tx.query(`SELECT checksum FROM _prisma_migrations WHERE migration_name=?
      AND finished_at IS NOT NULL AND rolled_back_at IS NULL`, [migration]);
    const hash = createHash('sha256').update(fs.readFileSync('prisma/migrations/' + migration + '/migration.sql')).digest('hex');
    assert.equal(expand?.checksum, hash);
    await tx.beginTransaction();
    const users = await tx.query(`SELECT u.id,u.user_code code,u.status,u.deleted_at,u.email,t.code type,
      u.email_verified_at FROM users u JOIN user_types t ON t.id=u.user_type_id
      WHERE u.user_code IN (${tuple(historic)}) ORDER BY u.user_code FOR UPDATE`, historic);
    assert.deepEqual(users.map(({ id, code, type }) => ({ id, code, type })), manifest);
    assert(users.every(row => row.status === 'ACTIVE' && !row.deleted_at && row.email_verified_at));
    const retiring = users.filter(x => external.includes(x.code));
    const transitioning = users.filter(x => admins.includes(x.code));
    assert.equal(counts(await tx.query(`SELECT COUNT(*) n FROM users u JOIN user_types t ON t.id=u.user_type_id
      WHERE t.code IN ('ADMIN','CLIENT')`)), 7);
    const [employee] = await tx.query("SELECT id FROM user_types WHERE code='EMPLOYEE' AND status='ACTIVE'");
    assert.ok(employee?.id);
    const [employeeProfile] = await tx.query('SELECT id FROM employee_profiles WHERE user_id=?', [users.at(-1).id]);
    assert.ok(employeeProfile?.id);
    assert.equal(counts(await tx.query(`SELECT COUNT(*) n FROM clients WHERE client_profile_id IS NOT NULL`)), 0);
    const profiles = () => tx.query('SELECT '+profileFields+' FROM client_profiles ORDER BY id');
    const oldProfiles = await profiles();
    assert.equal(oldProfiles.length, 6);
    assert.deepEqual(oldProfiles.map(x => x.user_id).sort(), users.filter(x => x.code.startsWith('CLI')).map(x => x.id).sort());
    const archived = await tx.query('INSERT INTO legacy_client_profile_archives ('+profileFields+') SELECT '+profileFields+' FROM client_profiles');
    assert.equal(archived.affectedRows, 6);
    assert.deepEqual(await tx.query('SELECT '+profileFields+' FROM legacy_client_profile_archives ORDER BY id'), oldProfiles);
    assert.equal(counts(await tx.query(`SELECT COUNT(*) n FROM employee_profiles WHERE user_id IN (${tuple(transitioning)})`, transitioning.map(x=>x.id))),0);
    for (const user of transitioning) {
      const [roles] = await tx.query(`SELECT COUNT(*) n FROM user_roles ur JOIN roles r ON r.id=ur.role_id
        WHERE ur.user_id=? AND r.code='ADMIN' AND r.status='ACTIVE' AND r.deleted_at IS NULL`, [user.id]);
      assert.equal(Number(roles.n), 1);
      const [members] = await tx.query(`SELECT COUNT(*) n FROM user_departments ud JOIN departments d ON d.id=ud.department_id
        WHERE ud.user_id=? AND d.code='MANAGEMENT' AND ud.is_primary=TRUE`, [user.id]);
      assert.equal(Number(members.n), 1);
      await tx.query('INSERT INTO employee_profiles (id,user_id,created_at,updated_at) VALUES (?,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))', [id(),user.id]);
    }
    const action = await tx.query(`UPDATE users SET user_type_id=?,updated_at=UTC_TIMESTAMP(3) WHERE id IN (${tuple(transitioning)})`,
      [employee.id,...transitioning.map(x=>x.id)]);
    assert.equal(action.affectedRows, 2);
    for (const user of transitioning) await audit(tx, user, 'ADMIN_TRANSITION', { type: 'EMPLOYEE', preservedCode: user.code });
    const affected = await tx.query(`UPDATE users SET user_type_id=NULL,status='INACTIVE',deleted_at=UTC_TIMESTAMP(3),
      authentication_retired_at=UTC_TIMESTAMP(3),updated_at=UTC_TIMESTAMP(3) WHERE id IN (${tuple(retiring)})`, retiring.map(x=>x.id));
    assert.equal(affected.affectedRows, 5);
    for (const user of retiring) {
      const roles = await tx.query(`SELECT ur.role_id roleId,r.code roleCode,ur.assigned_at assignedAt,ur.assigned_by assignedBy
        FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=? ORDER BY r.id`, [user.id]);
      assert.deepEqual(roles.map(role=>role.roleCode), user.code === 'CLI005' ? ['SALES'] : []);
      assert.equal(counts(await tx.query('SELECT COUNT(*) n FROM user_permissions WHERE user_id=?',[user.id])),0);
      await audit(tx, user, 'CLIENT_AUTHENTICATION_RETIREMENT', { preservedCode: user.code, formerRoleAssignments: roles });
      await tx.query('DELETE FROM user_roles WHERE user_id=?',[user.id]);
    }
    await deactivateAuth(tx,[...transitioning,...retiring]);
    const sequences = await tx.query(`UPDATE user_code_sequences SET retired_at=UTC_TIMESTAMP(3),updated_at=UTC_TIMESTAMP(3)
      WHERE user_type_code IN ('ADMIN','CLIENT') AND retired_at IS NULL`);
    assert.equal(sequences.affectedRows,2);
    await tx.commit();
    return { adminTransitions:2, externalRetirements:5, archivedProfiles:6, preservedEmployee:'CLI006', obsoleteSequencesRetired:2 };
  } catch (error) {
    await tx.rollback();
    throw error;
  } finally {
    await tx.end();
  }
}

if (require.main === module) {
  (async () => {
    const [mode, name, artifact] = process.argv.slice(2);
    assert.ok(mode === '--isolated' || mode === '--approved-development');
    const evidence = JSON.parse(fs.readFileSync(artifact, 'utf8'));
    if (mode === '--isolated') assert.equal(evidence.upgrade, name);
    console.log(JSON.stringify(await cutover(process.env.SLASH_PHASE9C_DATABASE_URL, name, evidence.accounts,
      mode === '--approved-development' ? evidence : undefined)));
  })().catch(() => {
    console.error('Phase 9C cutover was stopped. No partial account transaction was committed.');
    process.exitCode=1;
  });
}
module.exports = { cutover };
