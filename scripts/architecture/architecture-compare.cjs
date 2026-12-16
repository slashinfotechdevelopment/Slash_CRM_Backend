const assert = require('node:assert/strict');
const fs = require('node:fs');

const [oldPath, newPath, ...features] = process.argv.slice(2);
assert.ok(oldPath && newPath && features.length, 'Supply baseline API, candidate API, and affected module names');
const before = JSON.parse(fs.readFileSync(oldPath, 'utf8'));
const after = JSON.parse(fs.readFileSync(newPath, 'utf8'));
const key = row => row.method + ' ' + row.path;
const moduleName = name => name === 'CommercialDocumentsModule' ? 'CommercialCoreModule' : name;
const selected = new Set(features.map(moduleName));
const included = row => selected.has(moduleName(row.module));
const stable = value => {
  const { order, controller, declaredOn, ...other } = value;
  return { ...other, module: moduleName(other.module), interceptors: other.interceptors.map(name => /^[0-9a-f]{21}$/.test(name) ? '<Nest mixin>' : name) };
};
const table = capture => new Map(capture.operations.filter(included).map(row => [key(row), stable(row)]));
const previous = table(before);
const next = table(after);
const differences = [];
for (const [path, row] of previous) {
  if (!next.has(path) || JSON.stringify(row) !== JSON.stringify(next.get(path))) differences.push({
    path,
    changes: Object.keys(row).filter(k => JSON.stringify(row[k]) !== JSON.stringify(next.get(path)?.[k])),
  });
}
for (const path of next.keys()) if (!previous.has(path)) differences.push({ path, changes: ['added'] });
const overlaps = capture => capture.overlaps.map(pair => pair.map(index => capture.operations[index]))
  .filter(pair => pair.some(included)).map(pair => pair.map(key).join(' before ')).sort();
const a = overlaps(before);
const b = overlaps(after);
const precedence = a.length === b.length && a.every((pair, i) => pair === b[i]);
console.log(JSON.stringify({ features, before: previous.size, after: next.size, overlapPairs: a.length, precedence, differences }, null, 2));
if (differences.length || !precedence) process.exitCode = 1;
