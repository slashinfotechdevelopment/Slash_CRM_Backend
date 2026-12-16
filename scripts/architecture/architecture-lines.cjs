const { execFileSync } = require('node:child_process');
const ts = require('typescript');

const newlines = /\r\n|[\n\r\u2028\u2029]/g;

function occupiedLines(source, spans) {
  const starts = [0, ...Array.from(source.matchAll(newlines), match => match.index + match[0].length)];
  const lines = new Set();
  for (const [start, end] of spans) {
    if (end <= start) continue;
    let low = 0;
    let high = starts.length;
    while (low + 1 < high) {
      const middle = (low + high) >> 1;
      if (starts[middle] <= start) low = middle;
      else high = middle;
    }
    for (let line = low; line < starts.length && starts[line] < end; line++) {
      const left = Math.max(start, starts[line]);
      const right = Math.min(end, starts[line + 1] ?? source.length);
      if (/\S/.test(source.slice(left, right))) lines.add(line + 1);
    }
  }
  return lines;
}

function sourceFile(file, input) {
  const parsed = ts.createSourceFile(file, input, ts.ScriptTarget.Latest, true);
  if (parsed.parseDiagnostics.length) {
    const [diagnostic] = parsed.parseDiagnostics;
    const line = parsed.getLineAndCharacterOfPosition(diagnostic.start ?? 0).line + 1;
    throw new Error(file + ':' + line + ' ' + ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'));
  }
  return parsed;
}

function scriptLines(parsed) {
  const spans = [];
  function visit(node) {
    if (node.kind >= ts.SyntaxKind.FirstJSDocNode && node.kind <= ts.SyntaxKind.LastJSDocNode) return;
    if (ts.isJsxExpression(node) && !node.expression) return;
    const children = node.getChildren(parsed);
    if (children.length) {
      children.forEach(visit);
      return;
    }
    if (node.kind === ts.SyntaxKind.EndOfFileToken || node.kind === ts.SyntaxKind.SyntaxList ||
        node.kind === ts.SyntaxKind.OmittedExpression || node.pos === node.end) return;
    const jsx = node.kind === ts.SyntaxKind.JsxText || node.kind === ts.SyntaxKind.JsxTextAllWhiteSpaces;
    spans.push([jsx ? node.pos : node.getStart(parsed), node.end]);
  }
  visit(parsed);
  return occupiedLines(parsed.text, spans);
}

function powershellLines(file, input) {
  // Pass the path as data. This script never evaluates the source being measured.
  const command = [
    '$tokens=$null; $errors=$null',
    '[System.Management.Automation.Language.Parser]::ParseFile($env:SLASH_COUNT_SOURCE,[ref]$tokens,[ref]$errors) | Out-Null',
    'if ($errors.Count) { $errors | Select-Object -First 1 | Out-String | Write-Error; exit 1 }',
    '$tokens | Where-Object {$_.Kind -notin @("Comment","NewLine","EndOfInput")} | ForEach-Object { "{0} {1}" -f $_.Extent.StartLineNumber,$_.Extent.EndLineNumber }',
  ].join('; ');
  const executable = process.platform === 'win32' ? 'powershell.exe' : 'pwsh';
  const result = execFileSync(executable, ['-NoProfile', '-NonInteractive', '-Command', command], {
    encoding: 'utf8', env: { ...process.env, SLASH_COUNT_SOURCE: file },
  });
  const lines = input.split(newlines);
  const occupied = new Set();
  for (const range of result.trim().split(/\r?\n/).filter(Boolean)) {
    const [start, end] = range.split(' ').map(Number);
    for (let line = start; line <= end; line++) {
      if (/\S/.test(lines[line - 1] ?? '')) occupied.add(line);
    }
  }
  return occupied;
}

module.exports = { powershellLines, scriptLines, sourceFile };
