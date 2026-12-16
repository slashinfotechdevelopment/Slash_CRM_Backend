function needsTextPrefix(value: string): boolean {
  if (/^[\t\r\n]/.test(value)) return true;

  for (const character of value) {
    if (character.charCodeAt(0) > 31 && !/\s/u.test(character)) {
      return '=+-@'.includes(character);
    }
  }
  return false;
}

export function quoteSpreadsheetCsvCell(value: string): string {
  const safe = needsTextPrefix(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function quoteSpreadsheetCsvDecimal(value: string): string {
  return /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value) && value === value.trim()
    ? '"' + value + '"'
    : quoteSpreadsheetCsvCell(value);
}
