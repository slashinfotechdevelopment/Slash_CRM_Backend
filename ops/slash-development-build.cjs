'use strict';

const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
const dist = path.join(root, 'dist');
const receiptName = '.slash-build-receipt.json';
const receiptPath = path.join(dist, receiptName);
const rebuild = 'Stable build is missing, stale, or unreadable. Rebuild this checkout with npm.cmd run build.';
const configName = path.join(root, 'tsconfig.build.json');

function localName(file) {
  const relative = path.relative(root, file);
  if (!relative || path.isAbsolute(relative) || relative === '..' || relative.startsWith('..' + path.sep)) {
    throw new Error('Build input or compiler cache must be inside this checkout.');
  }
  return relative.split(path.sep).join('/');
}

function walk(directory) {
  if (!fs.lstatSync(directory).isDirectory()) {
    throw new Error('Build inputs and outputs must use local directories.');
  }
  const files = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...walk(file));
    else if (entry.isFile()) files.push(file);
    else throw new Error('Build inputs and outputs must be regular files.');
  }
  return files;
}

function digest(files) {
  const hash = createHash('sha256');
  for (const name of [...files.keys()].sort()) {
    const file = files.get(name);
    if (!fs.lstatSync(file).isFile()) throw new Error('Build inputs and outputs must be regular files.');
    const contents = createHash('sha256').update(fs.readFileSync(file)).digest('hex');
    hash.update(JSON.stringify([name, contents]) + '\n');
  }
  return hash.digest('hex');
}

function buildInputs() {
  const files = new Map();
  const add = file => files.set(localName(file), file);
  const config = ts.getParsedCommandLineOfConfigFile(configName, {}, {
    ...ts.sys,
    readFile(file) {
      add(file);
      return ts.sys.readFile(file);
    },
    onUnRecoverableConfigFileDiagnostic() {
      throw new Error('Cannot read the TypeScript build configuration.');
    },
  });
  if (!config || config.errors.length || path.resolve(config.options.outDir || root) !== dist) {
    throw new Error('The TypeScript build configuration must produce the local dist directory.');
  }
  for (const name of fs.readdirSync(root)) {
    if (/^(?:tsconfig.*\.json|package(?:-lock)?\.json|nest-cli\.json|prisma\.config\.ts)$/.test(name)) {
      add(path.join(root, name));
    }
  }
  for (const file of walk(path.join(root, 'src'))) add(file);
  for (const file of walk(path.join(root, 'prisma'))) {
    if (file.endsWith('.prisma')) add(file);
  }
  for (const file of config.fileNames) add(file);
  add(__filename);
  for (const tool of ['typescript', '@nestjs/cli', 'prisma', '@prisma/client']) {
    files.set('toolchain/' + tool, require.resolve(tool + '/package.json'));
  }
  return { hash: digest(files), cache: ts.getTsBuildInfoEmitOutputFilePath(config.options) };
}

function buildOutput() {
  const files = walk(dist).filter(file => file !== receiptPath);
  if (!files.includes(path.join(dist, 'main.js'))) throw new Error('The build did not emit dist/main.js.');
  return digest(new Map(files.map(file => [localName(file), file])));
}

function build(args) {
  const previousOutput = fs.lstatSync(dist, { throwIfNoEntry: false });
  if (previousOutput && !previousOutput.isDirectory()) throw new Error('The build output must be a local directory.');
  fs.rmSync(receiptPath, { force: true });
  const before = buildInputs();
  if (before.cache) {
    const cacheDirectory = path.dirname(path.resolve(before.cache));
    if (!before.cache.endsWith('.tsbuildinfo') || ![root, dist].includes(cacheDirectory)) {
      throw new Error('The TypeScript build cache must be local to the checkout or dist.');
    }
    fs.rmSync(before.cache, { force: true });
  }

  const cli = path.join(path.dirname(require.resolve('@nestjs/cli/package.json')), 'bin', 'nest.js');
  const result = spawnSync(process.execPath, [cli, 'build', ...args], { cwd: root, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    process.exitCode = result.status ?? 1;
    return;
  }
  if (args.length) return;

  const output = buildOutput();
  if (buildInputs().hash !== before.hash) throw new Error('Build inputs changed during compilation. Rebuild this checkout.');
  fs.writeFileSync(receiptPath, JSON.stringify({ version: 1, input: before.hash, output }) + '\n', { flag: 'wx' });
}

function verify() {
  try {
    if (!fs.lstatSync(dist).isDirectory() || !fs.lstatSync(receiptPath).isFile()) throw new Error(rebuild);
    const receipt = JSON.parse(fs.readFileSync(receiptPath, 'utf8'));
    if (receipt.version !== 1 || receipt.input !== buildInputs().hash || receipt.output !== buildOutput()) {
      throw new Error(rebuild);
    }
  } catch {
    throw new Error(rebuild);
  }
}

const [action, ...args] = process.argv.slice(2);
const quiet = action === 'verify' && args.length === 1 && args[0] === '--quiet';
try {
  if (action === 'build') build(args);
  else if (action === 'verify' && (!args.length || quiet)) verify();
  else throw new Error('Choose build or verify.');
} catch (error) {
  if (!quiet) console.error(error.message);
  process.exitCode = 1;
}
