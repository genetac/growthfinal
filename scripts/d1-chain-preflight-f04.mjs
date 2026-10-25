#!/usr/bin/env node
// F-04 pre-flight: full 65-file chain on node:sqlite (SQLite 3.53.4), in order, loud failures.
import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = new URL('../drizzle/', import.meta.url).pathname;
const files = readdirSync(dir).filter(f => f.endsWith('.sql')).sort();
if (files.length !== 65) { console.error(`EXPECTED 65 files, got ${files.length}`); process.exit(1); }

const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys = ON');
let applied = 0;
for (const f of files) {
  const sql = readFileSync(join(dir, f), 'utf8');
  try {
    db.exec(sql); // each file applied as a unit; throws loudly on any bad statement
    applied++;
    console.log(`OK   ${f}`);
  } catch (e) {
    console.error(`FAIL ${f} — ${e.message}`);
    process.exit(1);
  }
}
console.log(`\nCHAIN: ${applied}/65 files applied cleanly on node:sqlite`);

// spot-check the F-04 objects
const counts = {
  rc36_tables: db.prepare("SELECT COUNT(*) c FROM sqlite_master WHERE type='table' AND name LIKE 'rc36_%'").get().c,
  triggers: db.prepare("SELECT COUNT(*) c FROM sqlite_master WHERE type='trigger' AND name LIKE 'rc36_ledger%'").get().c,
  views: db.prepare("SELECT COUNT(*) c FROM sqlite_master WHERE type='view' AND name LIKE 'rc40_%'").get().c,
  tables: db.prepare("SELECT COUNT(*) c FROM sqlite_master WHERE type='table'").get().c,
  indexes: db.prepare("SELECT COUNT(*) c FROM sqlite_master WHERE type='index' AND sql IS NOT NULL").get().c,
};
console.log('OBJECTS:', JSON.stringify(counts));
const trig = db.prepare("SELECT name FROM sqlite_master WHERE type='trigger' ORDER BY name").all();
console.log('TRIGGERS:', trig.map(t => t.name).join(', '));
const views = db.prepare("SELECT name FROM sqlite_master WHERE type='view' ORDER BY name").all();
console.log('VIEWS:', views.map(v => v.name).join(', '));

// behavioral spot checks on the real migration-built schema
db.prepare(`INSERT INTO rc36_businesses (id, identity, pipeline, commercial) VALUES ('b1', '{}', '{}', '{}')`).run();
const ts = db.prepare('SELECT created_at, updated_at FROM rc36_businesses WHERE id=?').get('b1');
console.log('DEFAULT CHECK:', JSON.stringify(ts));
db.prepare(`INSERT INTO rc36_ledger_events (id, seq, at, actor, type, prev_hash, hash) VALUES ('e1', 1, '2026-01-01', '{}', 'x', 'p', 'h')`).run();
try { db.prepare("UPDATE rc36_ledger_events SET type='y' WHERE id='e1'").run(); console.log('TRIGGER FAIL: UPDATE allowed'); process.exit(1); }
catch (e) { console.log('TRIGGER UPDATE REJECTED:', e.message); }
try { db.prepare("DELETE FROM rc36_ledger_events WHERE id='e1'").run(); console.log('TRIGGER FAIL: DELETE allowed'); process.exit(1); }
catch (e) { console.log('TRIGGER DELETE REJECTED:', e.message); }
process.exit(0);
