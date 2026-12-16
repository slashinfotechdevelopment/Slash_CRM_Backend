import { quoteSpreadsheetCsvCell, quoteSpreadsheetCsvDecimal } from './spreadsheet-csv.util';

describe('spreadsheet CSV cells', () => {
  it.each(['=Label', ' +Label', '\u0000\u001f-Label', '@Label', '\ttab', '\rline', '\nline'])(
    'marks formula-like values and leading line controls as literal text',
    value => expect(quoteSpreadsheetCsvCell(value)).toBe('"\x27' + value + '"'),
  );

  it('preserves ordinary text, whitespace, and CSV quoting', () => {
    expect(quoteSpreadsheetCsvCell('  Lead "A", B')).toBe('"  Lead ""A"", B"');
    expect(quoteSpreadsheetCsvCell('')).toBe('""');
    expect(quoteSpreadsheetCsvCell(' \u0000')).toBe('" \u0000"');
  });

  it('keeps exact decimal text for declared numeric columns and rejects expression-shaped strings', () => {
    expect(quoteSpreadsheetCsvDecimal('-123456789012345.123400')).toBe('"-123456789012345.123400"');
    expect(quoteSpreadsheetCsvDecimal('0.00')).toBe('"0.00"');
    expect(quoteSpreadsheetCsvDecimal('-12+7')).toBe('"\x27-12+7"');
    expect(quoteSpreadsheetCsvCell('-01234')).toBe('"\x27-01234"');
  });
});
