/**
 * CSV reading and writing for owner-supplied business lists and lead exports.
 *
 * Reading follows RFC 4180 (quoted fields, doubled quotes, CRLF or LF) and detects the delimiter from
 * the header line, because spreadsheet exports in Lithuania often use ";". Writing quotes every field
 * that needs it and neutralises cells that a spreadsheet would run as a formula.
 */
export const CSV_MAX_BYTES = 1_000_000;
export const CSV_MAX_ROWS = 5_000;
const MAX_COLUMNS = 60;

function delimiterOf(text: string) {
  const header = text.slice(0, text.search(/\r?\n|$/));
  const counts: Array<[string, number]> = [',', ';', '\t'].map(delimiter => {
    let count = 0, quoted = false;
    for (const char of header) {
      if (char === '"') quoted = !quoted;
      else if (!quoted && char === delimiter) count += 1;
    }
    return [delimiter, count];
  });
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 0 ? counts[0][0] : ',';
}

/** Returns rows of cells. Throws on oversize input or an unterminated quote. */
export function parseCsv(input: string): string[][] {
  if (new TextEncoder().encode(input).length > CSV_MAX_BYTES) throw new Error(`The list is larger than ${CSV_MAX_BYTES / 1_000_000} MB. Split it into smaller files.`);
  const text = input.replace(/^﻿/, '');
  const delimiter = delimiterOf(text);
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false, index = 0;
  const pushRow = () => {
    row.push(cell);
    cell = '';
    if (row.some(value => value.trim() !== '')) {
      if (row.length > MAX_COLUMNS) throw new Error(`A row has more than ${MAX_COLUMNS} columns.`);
      rows.push(row);
      if (rows.length > CSV_MAX_ROWS + 1) throw new Error(`The list has more than ${CSV_MAX_ROWS} rows. Split it into smaller files.`);
    }
    row = [];
  };
  while (index < text.length) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') { cell += '"'; index += 2; continue; }
      if (char === '"') { quoted = false; index += 1; continue; }
      cell += char; index += 1; continue;
    }
    if (char === '"' && cell === '') { quoted = true; index += 1; continue; }
    if (char === delimiter) { row.push(cell); cell = ''; index += 1; continue; }
    if (char === '\r' && text[index + 1] === '\n') { pushRow(); index += 2; continue; }
    if (char === '\n' || char === '\r') { pushRow(); index += 1; continue; }
    cell += char; index += 1;
  }
  if (quoted) throw new Error('The list has an unterminated quoted value.');
  if (cell !== '' || row.length) pushRow();
  return rows;
}

const formulaStart = /^[=+\-@\t\r]/;
// Digits with phone punctuation cannot call a function, so phone numbers such as +370 5 212 3456 stay readable.
const plainNumber = /^[+-]?[0-9][0-9 ().\/-]*$/;

export function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? '' : String(value);
  if (formulaStart.test(text) && !plainNumber.test(text)) text = "'" + text;
  return /[",;\r\n\t]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

export function toCsv(header: readonly string[], rows: ReadonlyArray<ReadonlyArray<unknown>>): string {
  return [header, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
