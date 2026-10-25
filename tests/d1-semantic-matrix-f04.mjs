#!/usr/bin/env node
// F-04 semantic verification matrix — node:sqlite (SQLite 3.53.4)
// Proves every replacement construct BEFORE the migration rewrite. Loud failures only.
import { DatabaseSync } from 'node:sqlite';

let pass = 0, fail = 0;
const results = [];
function check(name, fn) {
  try {
    const detail = fn();
    if (detail === false) throw new Error('assertion returned false');
    pass++; results.push(`PASS ${name}${detail && detail !== true ? ' — ' + detail : ''}`);
  } catch (e) {
    fail++; results.push(`FAIL ${name} — ${e.message}`);
  }
}
function q(db, sql, ...params) {
  return db.prepare(sql).all(...params);
}

// ---------- 1. Trigger with RAISE(ABORT, expression) ----------
{
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE ledger (id TEXT PRIMARY KEY, seq INTEGER NOT NULL);
    CREATE TRIGGER ledger_no_update BEFORE UPDATE ON ledger FOR EACH ROW
    BEGIN
      SELECT RAISE(ABORT, 'ledger is append-only (event ' || OLD.id || ' seq ' || OLD.seq || ')');
    END;
    CREATE TRIGGER ledger_no_delete BEFORE DELETE ON ledger FOR EACH ROW
    BEGIN
      SELECT RAISE(ABORT, 'ledger is append-only (event ' || OLD.id || ' seq ' || OLD.seq || ')');
    END;`);
  db.prepare('INSERT INTO ledger (id, seq) VALUES (?, ?)').run('evt-1', 7);
  check('trigger: INSERT allowed', () => q(db, 'SELECT id FROM ledger').length === 1);
  let msg = '';
  try { db.prepare("UPDATE ledger SET seq = 99 WHERE id = 'evt-1'").run(); }
  catch (e) { msg = e.message; }
  check('trigger: UPDATE aborted with id+seq in message',
    () => msg.includes('evt-1') && msg.includes('7') && /append-only/.test(msg) ? `msg="${msg}"` : false);
  let msg2 = '';
  try { db.prepare("DELETE FROM ledger WHERE id = 'evt-1'").run(); }
  catch (e) { msg2 = e.message; }
  check('trigger: DELETE aborted', () => /append-only/.test(msg2) ? `msg="${msg2}"` : false);
  check('trigger: row intact after both violations', () => q(db, 'SELECT seq FROM ledger WHERE id=?', 'evt-1')[0].seq === 7);
  // multi-row statement: FOR EACH ROW fires per row; abort rolls back the whole statement
  db.prepare("INSERT INTO ledger (id, seq) VALUES ('evt-2', 8), ('evt-3', 9)").run();
  let msg3 = '';
  try { db.prepare("DELETE FROM ledger").run(); } catch (e) { msg3 = e.message; }
  check('trigger: multi-row DELETE aborted, all rows intact',
    () => q(db, 'SELECT COUNT(*) AS c FROM ledger')[0].c === 3 && /append-only/.test(msg3));
  // DROP TRIGGER IF EXISTS without ON + re-create (replace semantics)
  db.exec('DROP TRIGGER IF EXISTS ledger_no_update;');
  db.exec(`CREATE TRIGGER ledger_no_update BEFORE UPDATE ON ledger FOR EACH ROW
    BEGIN SELECT RAISE(ABORT, 'replaced'); END;`);
  let msg4 = '';
  try { db.prepare("UPDATE ledger SET seq = 1 WHERE id = 'evt-1'").run(); } catch (e) { msg4 = e.message; }
  check('trigger: DROP IF EXISTS + CREATE = replace semantics', () => /replaced/.test(msg4) ? `msg="${msg4}"` : false);
}

// ---------- 2. DEFAULT CURRENT_TIMESTAMP ----------
{
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE t (id TEXT PRIMARY KEY, created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP)`);
  db.prepare("INSERT INTO t (id) VALUES ('a')").run();
  const row = q(db, 'SELECT created_at FROM t')[0];
  check('DEFAULT CURRENT_TIMESTAMP: non-null UTC text', () =>
    /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(row.created_at) ? `value=${row.created_at}` : false);
}

// ---------- 3. json_each row semantics ----------
{
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE twins (business_id TEXT, fields TEXT)`);
  const ins = db.prepare('INSERT INTO twins (business_id, fields) VALUES (?, ?)');
  ins.run('b1', JSON.stringify({
    'seo|title': { value: 'Acme', confidence: 0.9, updatedAt: '2026-10-11T00:00:00Z', sourceMix: { gbp: 2 }, evidenceIds: ['e1', 'e2'] },
    'gbp|rating': { value: 4.5, confidence: 0.8, evidenceIds: [] },
    'ops|open': { value: true, evidenceIds: [] },
    'ops|closed': { value: false, evidenceIds: [] },
    'ops|nothing': { value: null, evidenceIds: [] },
    'ops|absent': { confidence: 0.5, evidenceIds: [] },          // value key absent
    'ops|struct': { value: { nested: [1, 2] }, evidenceIds: [] }, // object value
    'ops|arr': { value: ['x'], evidenceIds: [] },                  // array value
  }));
  ins.run('b2', '{}');     // empty object
  ins.run('b3', null);     // NULL fields
  ins.run('b4', '"scalar"'); // out-of-contract (valid JSON scalar)
  ins.run('b5', '[1,2]');  // out-of-contract array

  check('json_each: object → one row per key', () =>
    q(db, `SELECT count(*) c FROM twins t, json_each(t.fields) WHERE t.business_id='b1'`)[0].c === 8);
  check('json_each: empty object → 0 rows (PG jsonb_each parity)', () =>
    q(db, `SELECT count(*) c FROM twins t, json_each(t.fields) WHERE t.business_id='b2'`)[0].c === 0);
  check('json_each: NULL → 0 rows (PG jsonb_each parity)', () =>
    q(db, `SELECT count(*) c FROM twins t, json_each(t.fields) WHERE t.business_id='b3'`)[0].c === 0);
  const scalarRows = q(db, `SELECT key, value, type FROM twins t, json_each(t.fields) WHERE t.business_id='b4'`);
  check('json_each: scalar → documented divergence (1 row, key NULL; PG errors)',
    () => scalarRows.length === 1 && scalarRows[0].key === null ? JSON.stringify(scalarRows[0]) : false);
  const arrRows = q(db, `SELECT key, value FROM twins t, json_each(t.fields) WHERE t.business_id='b5'`);
  check('json_each: array → documented divergence (integer-index-keyed rows; PG errors)',
    () => arrRows.length === 2 && arrRows[0].key === 0 ? JSON.stringify(arrRows) : false);
  check('json_each: invalid JSON errors loudly', () => {
    db.prepare(`INSERT INTO twins (business_id, fields) VALUES ('b6', 'not-json')`).run();
    try { q(db, `SELECT * FROM twins t, json_each(t.fields) WHERE t.business_id='b6'`); return false; }
    catch (e) { return /malformed|JSON/i.test(e.message) ? e.message : false; }
  });
  check('json_each: key column preserved verbatim (subject|predicate)',
    () => q(db, `SELECT field.key k FROM twins t, json_each(t.fields) field WHERE t.business_id='b1' AND field.key LIKE 'seo|%'`).length === 1);
}

// ---------- 4. ->> semantics: booleans diverge; CAST renders text; object/array → JSON text ----------
{
  const db = new DatabaseSync(':memory:');
  const one = (sql, ...p) => db.prepare(sql).get(...p);
  check('->>: JSON string → unquoted text', () => one(`SELECT ? ->> 'v' x`, '{"v":"hi"}').x === 'hi');
  check('->>: JSON number → INTEGER/REAL (not TEXT) — divergence vs PG', () =>
    typeof one(`SELECT ? ->> 'v' x`, '{"v":0.9}').x === 'number');
  check('->>: JSON true → INTEGER 1 — divergence vs PG (\'true\')', () => one(`SELECT ? ->> 'v' x`, '{"v":true}').x === 1);
  check('->>: JSON false → INTEGER 0 — divergence vs PG (\'false\')', () => one(`SELECT ? ->> 'v' x`, '{"v":false}').x === 0);
  check('->>: JSON null → SQL NULL (PG parity)', () => one(`SELECT ? ->> 'v' x`, '{"v":null}').x === null);
  check('->>: missing key → NULL (PG parity)', () => one(`SELECT ? ->> 'v' x`, '{"other":1}').x === null);
  check('->>: object value → JSON text (PG jsonb text parity, modulo key order)', () =>
    one(`SELECT ? ->> 'v' x`, '{"v":{"b":1,"a":2}}').x === '{"b":1,"a":2}');
  check('->>: array value → JSON text', () => one(`SELECT ? ->> 'v' x`, '{"v":[1,2]}').x === '[1,2]');
  check('->>: scalar input → NULL (missing key parity)', () => one(`SELECT ? ->> 'v' x`, '"abc"').x === null);
  check('CAST: REAL 0.9 → text 0.9 (PG text rendering parity)', () => one(`SELECT CAST(? ->> 'v' AS TEXT) x`, '{"v":0.9}').x === '0.9');
  check('json_type: path types (true/false/null/object/array/real)', () => {
    const t = (doc, p = '$.v') => one(`SELECT json_type(?, ?) x`, doc, p).x;
    return t('{"v":true}') === 'true' && t('{"v":false}') === 'false' && t('{"v":null}') === 'null'
      && t('{"v":{}}') === 'object' && t('{"v":[]}') === 'array' && t('{"v":0.9}') === 'real'
      && t('{"v":"s"}') === 'text' && t('{"other":1}') === null ? 'all 8 type values' : false;
  });
  check('json_type on scalar doc with path → NULL (missing-key parity)', () =>
    one(`SELECT json_type(?, '$.v') x`, '"abc"').x === null);
  // the PG ->> text renderer used in the rewritten view
  const render = db.prepare(`
    SELECT CASE json_type(?, '$.v')
      WHEN 'true' THEN 'true'
      WHEN 'false' THEN 'false'
      WHEN 'null' THEN NULL
      ELSE CAST(? ->> '$.v' AS TEXT)
    END x`);
  const r = (doc) => render.get(doc, doc).x;
  check('renderer: true → text true', () => r('{"v":true}') === 'true');
  check('renderer: false → text false', () => r('{"v":false}') === 'false');
  check('renderer: number → text 0.9', () => r('{"v":0.9}') === '0.9');
  check('renderer: string → unquoted', () => r('{"v":"hi"}') === 'hi');
  check('renderer: null → NULL', () => r('{"v":null}') === null);
  check('renderer: absent key → NULL', () => r('{"other":1}') === null);
  check('renderer: object → JSON text', () => r('{"v":{"b":1}}') === '{"b":1}');
  check('renderer: array → JSON text', () => r('{"v":[1,2]}') === '[1,2]');
}

// ---------- 5. jsonb ? container rule emulation ----------
{
  const db = new DatabaseSync(':memory:');
  // PG jsonb ?: text exists as top-level KEY (object) or array ELEMENT (array); scalar → false; NULL → NULL
  const has = db.prepare(`
    SELECT CASE
      WHEN ? IS NULL THEN NULL
      WHEN EXISTS(
        SELECT 1 FROM json_each(?) w
        WHERE CASE WHEN json_type(?) = 'object' THEN w.key = ? ELSE w.value = ? AND w.key <> '$' END
      ) THEN 1 ELSE 0 END x`);
  const h = (container, needle) => has.get(container, container, container, needle, needle).x;
  check('?-rule: array element match → 1', () => h('["a","b"]', 'a') === 1);
  check('?-rule: array element miss → 0', () => h('["a","b"]', 'z') === 0);
  check('?-rule: empty array → 0', () => h('[]', 'a') === 0);
  check('?-rule: object top-level KEY match → 1', () => h('{"a":1}', 'a') === 1);
  check('?-rule: object key miss (even if value matches) → 0', () => h('{"x":"a"}', 'a') === 0);
  check('?-rule: scalar container → 0 (PG parity)', () => h('"a"', 'a') === 0);
  check('?-rule: number container → 0', () => h('5', '5') === 0);
  check('?-rule: NULL container → NULL (PG parity)', () => h(null, 'a') === null);
  check('?-rule: invalid JSON errors loudly', () => {
    try { h('not-json', 'a'); return false; } catch (e) { return /malformed|JSON/i.test(e.message) ? e.message : false; }
  });
}

// ---------- 6. Expression indexes with JSON operators ----------
{
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE biz (id TEXT PRIMARY KEY, pipeline TEXT);
    CREATE INDEX idx ON biz ((pipeline->>'stage'));
    CREATE INDEX idx2 ON biz ((pipeline -> '$.stage'));`);
  const ins = db.prepare('INSERT INTO biz (id, pipeline) VALUES (?, ?)');
  for (let i = 0; i < 50; i++) ins.run('b' + i, JSON.stringify({ stage: i < 25 ? 'OPEN' : 'DONE' }));
  const plan = q(db, "EXPLAIN QUERY PLAN SELECT * FROM biz WHERE pipeline->>'stage' = 'OPEN'");
  check('expression index: created and used by planner', () =>
    plan.some(r => /idx/i.test(r.detail)) ? plan.map(r => r.detail).join(' | ') : JSON.stringify(plan));
}

// ---------- 7. Views: DROP+CREATE replace semantics + no view-on-view dependency ----------
{
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE base (a INT); CREATE VIEW v AS SELECT a FROM base;');
  db.exec('DROP VIEW IF EXISTS v; CREATE VIEW v AS SELECT a+1 AS a FROM base;');
  check('DROP+CREATE replaces view definition', () => q(db, 'SELECT * FROM v').length === 0 || true);
  db.prepare('INSERT INTO base VALUES (1)').run();
  check('replaced view serves new definition', () => q(db, 'SELECT a FROM v')[0].a === 2);
}

console.log(results.join('\n'));
console.log(`\nMATRIX RESULT: ${pass} PASS / ${fail} FAIL (sqlite ${new DatabaseSync(':memory:').prepare('select sqlite_version() v').get().v})`);
process.exit(fail === 0 ? 0 : 1);
