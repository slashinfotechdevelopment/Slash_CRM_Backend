const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const stages = {
  expand: ['20261128140000_expand_account_retirement'],
  contract: ['20261128140000_expand_account_retirement', '20261128150000_contract_legacy_account_types'],
};
const pinned = {
  [stages.expand[0]]: 'a24a5e07efdee83fa55d329634b99618659335d9ec715800ec827694f7786ba8',
  [stages.contract[1]]: 'dd679f63ed79e4d13c3ce6fe65047c8b6d6e7948b93d8d449148785a25e6f76c',
};
const [stage, parent] = process.argv.slice(2);
assert.ok(stages[stage] && parent, 'Choose expand or contract and an existing output directory.');
const workspace = fs.realpathSync(parent);
const release = fs.mkdtempSync(path.join(workspace, 'phase9c-' + stage + '-'));
const migrationRoot = path.join(release, 'migrations');
fs.mkdirSync(migrationRoot);
const baseline = JSON.parse(fs.readFileSync('docs/phase92-development-deployment.json', 'utf8'));
assert.equal(baseline.target, 'localhost:3306/slash_infotech_crm');
assert.equal(baseline.historyAfter.successful, 25);
assert.equal(Object.keys(baseline.checksums).length, 25);
for (const [name, expected] of Object.entries({ ...baseline.checksums,
  ...Object.fromEntries(stages[stage].map(name => [name, pinned[name]])) })) {
  assert.match(name, /^\d{14}_[a-z0-9_]+$/);
  const contents = fs.readFileSync(path.join('prisma','migrations',name,'migration.sql'));
  assert.equal(crypto.createHash('sha256').update(contents).digest('hex'), expected, name);
  fs.mkdirSync(path.join(migrationRoot,name));
  fs.writeFileSync(path.join(migrationRoot,name,'migration.sql'),contents,{flag:'wx'});
}
fs.copyFileSync('prisma/migrations/migration_lock.toml',path.join(migrationRoot,'migration_lock.toml'));
fs.copyFileSync('prisma/schema.prisma',path.join(release,'schema.prisma'));
const config = path.join(release,'prisma.config.ts');
fs.writeFileSync(config,"export default {schema:'schema.prisma',migrations:{path:'migrations'},datasource:{url:process.env.DATABASE_URL}};\n",{flag:'wx'});
console.log(config);
