const fs = require('node:fs');
const path = require('node:path');
const { measure, increased } = require('./architecture-inventory.cjs');

const args = process.argv.slice(2);
const rootArg = args.find(value => value.startsWith('--root='));
const captureArg = args.find(value => value.startsWith('--capture='));
const baselineArg = args.find(value => value.startsWith('--baseline='));
const root = path.resolve(rootArg?.slice('--root='.length) ?? '.');
const result = measure(root);
const entries = Object.entries(result.violations);
const baselinePath = baselineArg?.slice('--baseline='.length) ?? 'scripts/architecture/architecture-debt.json';
const strict = args.includes('--strict') || !baselineArg;
const baseline = strict || !fs.existsSync(baselinePath) ? {} : JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
const rejected = increased(result.violations, baseline);
if (captureArg) fs.writeFileSync(captureArg.slice('--capture='.length), JSON.stringify(result, null, 2) + '\n');
const categories = Object.fromEntries([...new Set(entries.map(([key]) => key.split(':')[0]))].map(kind => [
  kind, entries.filter(([key]) => key.startsWith(kind + ':')).length,
]));
console.log(JSON.stringify({ maintained: result.totals.files, maxCodeLines: Math.max(...Object.values(result.inventory)),
  categories, rejected: rejected.length, strict }));
for (const [key, amount] of rejected) console.error(key + ' ' + amount);
if (rejected.length && !args.includes('--measure')) process.exitCode = 1;
