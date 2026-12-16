import { crc32, deflateRawSync } from 'node:zlib';

const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const sheet = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const packages = 'http://schemas.openxmlformats.org/package/2006';
const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
function xmlText(input: string): string {
  const valid = Array.from(input).filter(character => {
    const code = character.charCodeAt(0);
    return code === 9 || code === 10 || code === 13 || (code >= 32 && code !== 0xfffe && code !== 0xffff);
  });
  return valid.join('').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);
}

export function invoiceWorkbook(rows: string[][], sheetName = 'Billing register') {
  const value = (cell: string) => '<c t="inlineStr"><is><t xml:space="preserve">' + xmlText(cell) + '</t></is></c>';
  const table = rows.map((row, index) => '<row r="' + String(index + 1) + '">' + row.map(value).join('') + '</row>').join('');
  const relationships = (id: string, kind: string, target: string) =>
    '<Relationships xmlns="' + packages + '/relationships"><Relationship Id="' + id + '" Type="' + rel + '/' + kind +
    '" Target="' + target + '"/></Relationships>';
  return zip({
    '[Content_Types].xml': '<Types xmlns="' + packages + '/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="' + mime + '.sheet.main+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="' + mime + '.worksheet+xml"/></Types>',
    '_rels/.rels': relationships('rId1', 'officeDocument', 'xl/workbook.xml'),
    'xl/workbook.xml': '<workbook xmlns="' + sheet + '" xmlns:r="' + rel +
      '"><sheets><sheet name="' + xmlText(sheetName).replace(/"/g, '&quot;') + '" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': relationships('rId1', 'worksheet', 'worksheets/sheet1.xml'),
    'xl/worksheets/sheet1.xml': '<worksheet xmlns="' + sheet + '"><sheetData>' + table + '</sheetData></worksheet>',
  });
}

function zip(files: Record<string, string>) {
  const locals: Buffer[] = [], central: Buffer[] = [];
  let offset = 0, centralLength = 0;
  for (const [key, value] of Object.entries(files)) {
    const name = Buffer.from(key, 'ascii'), plain = Buffer.from(declaration + value);
    const data = deflateRawSync(plain), checksum = crc32(plain);
    const local = Buffer.alloc(30), directory = Buffer.alloc(46);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(33, 12);
    local.writeUInt32LE(checksum, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(plain.length, 22);
    local.writeUInt16LE(name.length, 26);
    directory.writeUInt32LE(0x02014b50);
    directory.writeUInt16LE(20, 4);
    local.copy(directory, 6, 4, 28);
    directory.writeUInt32LE(offset, 42);
    locals.push(local, name, data);
    central.push(directory, name);
    offset += local.length + name.length + data.length;
    centralLength += directory.length + name.length;
  }
  const end = Buffer.alloc(22), length = Object.keys(files).length;
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(length, 8);
  end.writeUInt16LE(length, 10);
  end.writeUInt32LE(centralLength, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...central, end]);
}
