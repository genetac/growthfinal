/** Strict boundary validators. Identifiers must be opaque references, never personal data. */
export function object(value, name = 'input') {
    if (!value || Object.getPrototypeOf(value) !== Object.prototype) throw new Error(`${name}: plain object required`);
    return value;
}
export function identifier(value, name = 'id') {
    if (typeof value !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,95}$/.test(value)) throw new Error(`${name}: invalid identifier`);
    return value;
}
export function whole(value, name = 'value', min = 0, max = 1000000) {
    if (!Number.isSafeInteger(value) || value < min || value > max) throw new Error(`${name}: integer out of range`);
    return value;
}
export function minor(value, name = 'amount', signed = false) {
    if (typeof value !== 'string' || !(signed ? /^-?(0|[1-9]\d{0,39})$/ : /^(0|[1-9]\d{0,39})$/).test(value)) throw new Error(`${name}: canonical integer string required`);
    return value;
}
export function text(value, name = 'text', max = 1000) {
    if (typeof value !== 'string' || !value.trim() || value.length > max || /[\u0000-\u001f\u007f]/.test(value) || !value.isWellFormed()) throw new Error(`${name}: invalid text`);
    return value;
}
export function instant(value, name = 'timestamp') {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)) throw new Error(`${name}: UTC ISO timestamp required`);
    const n = Date.parse(value);
    if (!Number.isFinite(n) || new Date(n).toISOString() !== value.replace(/Z$/, value.includes('.') ? 'Z' : '.000Z')) throw new Error(`${name}: invalid instant`);
    return n;
}
export function canonical(value) {
    if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value);
    if (typeof value === 'number' && Number.isSafeInteger(value)) return JSON.stringify(value);
    if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
    if (value && Object.getPrototypeOf(value) === Object.prototype) return '{' + Object.keys(value).sort().map((k)=>JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
    throw new Error('unsupported JSON value');
}
export function fields(input, schema) {
    object(input);
    for (const key of Object.keys(input))if (!Object.hasOwn(schema, key)) throw new Error(`unexpected field: ${key}`);
    for (const [key, validate] of Object.entries(schema)){
        if (!Object.hasOwn(input, key)) throw new Error(`missing field: ${key}`);
        validate(input[key], key);
    }
    return input;
}
export const v = {
    id: identifier,
    text,
    minor,
    signedMinor: (x, k)=>minor(x, k, true),
    whole,
    positive: (x, k)=>whole(x, k, 1),
    score: (x, k)=>whole(x, k, 1, 5),
    instant,
    boolean: (x, k)=>{
        if (typeof x !== 'boolean') throw new Error(`${k}: boolean required`);
    },
    enum: (...options)=>(x, k)=>{
            if (!options.includes(x)) throw new Error(`${k}: invalid choice`);
        },
    array: (check, min = 1, max = 100)=>(xs, k)=>{
            if (!Array.isArray(xs) || xs.length < min || xs.length > max) throw new Error(`${k}: array size out of range`);
            xs.forEach((x, i)=>check(x, `${k}[${i}]`));
        },
    shape: (schema)=>(x)=>fields(x, schema)
};
export function unique(xs, key = (x)=>x) {
    if (new Set(xs.map(key)).size !== xs.length) throw new Error('duplicate identity');
    return xs;
}
export function revision(value) {
    return whole(value, 'expectedRevision', 0, 1000000000);
}
export function page(after, limit = 50) {
    whole(after, 'after', 0, Number.MAX_SAFE_INTEGER);
    whole(limit, 'limit', 1, 100);
    return limit;
}
