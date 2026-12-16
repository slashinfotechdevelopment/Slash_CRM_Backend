const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

function stageBrowserBuild(directory, workspace) {
  const source = fs.realpathSync(directory);
  const entry = path.join(source, 'index.html');
  const assets = path.join(source, 'assets');
  assert.ok(fs.lstatSync(entry).isFile() && fs.lstatSync(assets).isDirectory(), 'Expected a Vite production build.');
  const names = fs.readdirSync(assets, { withFileTypes: true });
  assert.ok(names.length > 0 && names.every(item =>
    item.isFile() && /^[a-z0-9_.-]+$/i.test(item.name)), 'Build assets must be regular files.');
  const html = fs.readFileSync(entry, 'utf8');
  const module = html.match(/<script\b[^>]*\btype="module"[^>]*\bsrc="(?:\/|\.\/)?assets\/(index-[a-z0-9_-]+\.js)"/i);
  assert.ok(module && names.some(item => item.name === module[1]), 'Vite build entry script is missing.');
  const destination = fs.mkdtempSync(path.join(workspace, 'slash-phase88-build-'));
  fs.copyFileSync(entry, path.join(destination, 'index.html'));
  fs.mkdirSync(path.join(destination, 'assets'));
  for (const file of names)
    fs.copyFileSync(path.join(assets, file.name), path.join(destination, 'assets', file.name));
  const logo = path.join(source, 'logo.png');
  if (fs.existsSync(logo) && fs.lstatSync(logo).isFile())
    fs.copyFileSync(logo, path.join(destination, 'logo.png'));
  return destination;
}

module.exports = { stageBrowserBuild };
