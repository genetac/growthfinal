import { createHash } from 'node:crypto';
import { getBlueprint, validateBlueprintInput } from './blueprints.mjs';
export function parseModuleCsv({ moduleId, csv, delimiter = ',' }) {
    if (![
        ',',
        ';'
    ].includes(delimiter)) throw new Error('explicit comma or semicolon delimiter required');
    if (typeof csv !== 'string' || !csv.isWellFormed() || Buffer.byteLength(csv) > 30000 || csv.includes('\u0000')) throw new Error('CSV must be well-formed UTF-8 text up to 30000 bytes');
    const original = csv;
    if (csv.startsWith('\uFEFF')) csv = csv.slice(1);
    const rows = [];
    let row = [], cell = '', quoted = false, closed = false, started = false;
    const pushCell = ()=>{
        row.push(cell);
        if (row.length > 32) throw new Error('CSV column limit exceeded');
        cell = '';
        quoted = false;
        closed = false;
        started = false;
    };
    const pushRow = ()=>{
        pushCell();
        rows.push(row);
        row = [];
        if (rows.length > 101) throw new Error('CSV record limit exceeded');
    };
    for(let i = 0; i < csv.length; i++){
        const ch = csv[i];
        if (quoted) {
            if (ch === '"') {
                if (csv[i + 1] === '"') {
                    cell += '"';
                    i++;
                } else {
                    quoted = false;
                    closed = true;
                }
            } else cell += ch;
        } else if (ch === delimiter) {
            pushCell();
        } else if (ch === '\r' || ch === '\n') {
            if (ch === '\r') {
                if (csv[i + 1] !== '\n') throw new Error('bare carriage return outside a quoted CSV cell');
                i++;
            }
            pushRow();
        } else if (ch === '"') {
            if (started || closed) throw new Error('unexpected CSV quote');
            quoted = true;
            started = true;
        } else {
            if (closed) throw new Error('data after closing CSV quote');
            started = true;
            cell += ch;
        }
        if (cell.length > 16000) throw new Error('CSV cell limit exceeded');
    }
    if (quoted) throw new Error('unterminated quoted CSV cell');
    if (started || closed || cell || row.length) pushRow();
    if (rows.length < 2) throw new Error('CSV header and at least one record required');
    const blueprint = getBlueprint(moduleId), names = Object.keys(blueprint.fields), header = rows.shift();
    if (header.length !== names.length || new Set(header).size !== header.length || names.some((n)=>!header.includes(n))) throw new Error('CSV headers must match exactly the selected record fields');
    const records = rows.map((cells)=>{
        if (cells.length !== header.length) throw new Error('CSV row width differs from header');
        const record = {};
        for(let i = 0; i < header.length; i++){
            const key = header[i], type = blueprint.fields[key], value = cells[i];
            if ([
                'whole',
                'positive',
                'score'
            ].includes(type)) {
                if (!/^(0|[1-9]\d*)$/.test(value)) throw new Error('CSV whole-number field is invalid');
                record[key] = Number(value);
            } else if (type === 'nonempty-array') {
                try {
                    record[key] = JSON.parse(value);
                } catch  {
                    throw new Error('CSV history must be a JSON array');
                }
            } else record[key] = value;
        }
        const validation = validateBlueprintInput(moduleId, record);
        if (!validation.valid) throw new Error('CSV record violates the selected blueprint');
        return record;
    });
    return {
        moduleId,
        records,
        sourceSha256: createHash('sha256').update(original, 'utf8').digest('hex'),
        mode: 'manual-reviewed-file',
        providerVerified: false
    };
}
