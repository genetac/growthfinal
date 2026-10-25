/**
 * Minimal Cloudflare D1 binding emulation over node:sqlite for behavioral
 * tests. Implements the surface drizzle-orm/d1 exercises:
 *
 *   prepare(sql) -> { bind(...params) -> statement, run/all/first/raw }
 *   batch(statements) -> executes every statement inside ONE transaction
 *                        (workerd D1 batches are atomic; this shim is too)
 *
 * Also records per-statement bound-parameter counts so tests can assert the
 * D1 bind ceiling the same way workerd would enforce it. `enforceD1Limits`
 * makes batch()/run() REJECT any statement exceeding
 * D1_MAX_BOUND_PARAMETERS_PER_STATEMENT — turning the node:sqlite divergence
 * (documented as falsely safe by the old stand-in) into a real gate.
 */
import { DatabaseSync } from "node:sqlite";
import {
  D1_MAX_BOUND_PARAMETERS_PER_STATEMENT,
} from "../../lib/d1-limits.ts";

export class D1LimitError extends Error {
  constructor(sql, params, limit) {
    super(
      `D1 statement exceeds bound-parameter limit: ${params.length} variables > ${limit} (workerd would reject this statement). SQL: ${sql.slice(0, 120)}…`,
    );
    this.name = "D1LimitError";
  }
}

export function createD1Shim(options = {}) {
  const {
    path = ":memory:",
    enforceD1Limits = true,
    maxBinds = D1_MAX_BOUND_PARAMETERS_PER_STATEMENT,
    failOn = null, // optional predicate({ sql, params, index }) -> throw
  } = options;
  const sqlite = new DatabaseSync(path);
  const calls = { batch: 0, statements: 0, bindCounts: [] };
  let lastError = null;

  const validateBound = (sql, params) => {
    calls.statements += 1;
    calls.bindCounts.push(params.length);
    if (enforceD1Limits && params.length > maxBinds) {
      lastError = new D1LimitError(sql, params, maxBinds);
      throw lastError;
    }
    if (failOn && failOn({ sql, params })) {
      lastError = new Error(`Forced test failure for statement: ${sql.slice(0, 80)}…`);
      throw lastError;
    }
  };
  const executeBound = (sql, params) => {
    validateBound(sql, params);
    return sqlite.prepare(sql).run(...params);
  };

  const statement = (sql) => ({
    sql,
    bind: (...params) => ({
      sql,
      params,
      run: () => {
        const result = executeBound(sql, params);
        return { success: true, meta: { changes: result.changes } };
      },
      all: () => { validateBound(sql, params); return { results: sqlite.prepare(sql).all(...params), success: true }; },
      first: () => { validateBound(sql, params); return sqlite.prepare(sql).get(...params) ?? null; },
      // drizzle values() expects D1 raw(): an ARRAY of row-arrays
      raw: () => { validateBound(sql, params); return sqlite.prepare(sql).all(...params).map((row) => Object.values(row)); },
    }),
    // drizzle may execute an unbound prepared statement (no parameters)
    run: () => executeBound(sql, []),
    all: () => ({ results: sqlite.prepare(sql).all(...[]), success: true }),
    first: () => sqlite.prepare(sql).get() ?? null,
    raw: () => ({ rows: sqlite.prepare(sql).all() }),
  });

  return {
    sqlite,
    calls,
    get lastError() {
      return lastError;
    },
    prepare: (sql) => statement(sql),
    exec: (sql) => sqlite.exec(sql),
    async batch(statements) {
      calls.batch += 1;
      const results = [];
      sqlite.exec("BEGIN");
      try {
        for (const bound of statements) {
          // drizzle passes already-bound statements (from .bind(...)); each
          // carries run() executing with its recorded parameters.
          results.push(bound.run());
        }
        sqlite.exec("COMMIT");
        return results;
      } catch (error) {
        lastError = error;
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
  };
}
