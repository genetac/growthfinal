/* RC36 — Reference Verifier for RC35 acceptance criteria.
   Evaluates the verification contract emitted by the segment compiler against a
   fresh observation. Mirrors the RC35 integration-gate rules exactly:
   - Manual / provider methods are never machine-passed: MANUAL_REQUIRED.
   - Unknown field forms or expect expressions become UNVERIFIABLE, never PASS.
   - Missing observation fields become NOT_MEASURED, never a fail or a pass.
   Aggregation to action level: FIXED / PARTIAL / NOT_FIXED / UNVERIFIABLE. */
(() => {
  'use strict';

  const MANUAL_METHODS = new Set(['manual-event-trace', 'manual-network-trace', 'manual-submission-test', 'provider-field']);
  const MACHINE_METHODS = new Set(['recrawl-field', 'recrawl-url']);
  const PERMITTED = new Set([...MACHINE_METHODS, ...MANUAL_METHODS]);

  const t = v => String(v ?? '').trim();
  const nonEmpty = v => v !== undefined && v !== null && String(v).trim() !== '';
  const toNum = v => {
    if (typeof v === 'number' && isFinite(v)) return v;
    if (typeof v === 'string' && v.trim() !== '' && isFinite(Number(v))) return Number(v);
    return null;
  };
  const getPath = (o, dotted) => String(dotted).split('.').reduce((v, k) => (v == null ? undefined : v[k]), o);

  /* ---------- field resolution ---------- */

  /* Supported forms (full RC35 surface):
     site.robots.httpStatus          plain dotted path
     pages.0.canonicalSelfReferencing numeric index path
     pages[].canonical               array-all with subpath (nested ok)
     pages[role=privacy]             role selector (recrawl-url) */
  function resolveField(observation, field) {
    const f = String(field || '');
    let m = /^([A-Za-z_][\w]*)\[role=([\w-]+)\]$/.exec(f);
    if (m) {
      const pages = observation?.pages;
      if (!Array.isArray(pages)) return { kind: 'MISSING', reason: 'pages collection not measured' };
      return { kind: 'ROLE_PAGES', pages: pages.filter(p => p && p.role === m[2]) };
    }
    m = /^([A-Za-z_][\w]*)\[\]\.(.+)$/.exec(f);
    if (m) {
      const container = observation?.[m[1]];
      if (!Array.isArray(container)) return { kind: 'MISSING', reason: `${m[1]} collection not measured` };
      return { kind: 'ARRAY_ALL', items: container, subpath: m[2] };
    }
    if (/^pages\.\d+\./.test(f)) {
      const parts = f.split('.');
      const idx = Number(parts[1]);
      const pages = observation?.pages;
      if (!Array.isArray(pages)) return { kind: 'MISSING', reason: 'pages collection not measured' };
      const page = pages[idx];
      if (!page) return { kind: 'MISSING', reason: `pages.${idx} not collected` };
      const value = getPath(page, parts.slice(2).join('.'));
      return value === undefined ? { kind: 'MISSING', reason: `${f} not measured` } : { kind: 'VALUE', value };
    }
    if (/\[\]|\[role=/.test(f)) return { kind: 'UNKNOWN_FORM', reason: 'field expression form not supported by the reference verifier' };
    const value = getPath(observation, f);
    if (value === undefined) return { kind: 'MISSING', reason: `${f} not measured` };
    return { kind: 'VALUE', value };
  }

  /* ---------- expect evaluation on scalar values ---------- */

  const allKeysTruthy = (value, keys) => {
    if (!value || typeof value !== 'object') return 'NOT_MEASURED';
    return keys.every(k => nonEmpty(value[k])) ? 'PASS' : 'FAIL';
  };

  function evalScalar(expect, value, observation) {
    const e = t(expect);

    /* Conditional: consent must be present when analytics is detected. */
    if (/^true when site\.analytics\.detected is true$/i.test(e)) {
      const analytics = observation?.site?.analytics?.detected;
      if (analytics !== true) return analytics === false ? 'PASS' : 'NOT_MEASURED';
      return value === true ? 'PASS' : 'FAIL';
    }
    if (e === 'true') return value === true ? 'PASS' : (value === false ? 'FAIL' : 'NOT_MEASURED');
    if (e === 'false') return value === false ? 'PASS' : (value === true ? 'FAIL' : 'NOT_MEASURED');
    if (e === 'not false') {
      if (value === undefined || value === null) return 'NOT_MEASURED';
      return value === false ? 'FAIL' : 'PASS';
    }
    if (e === 'non-empty') return nonEmpty(value) ? 'PASS' : 'FAIL';
    if (e === 'empty array') {
      if (Array.isArray(value)) return value.length === 0 ? 'PASS' : 'FAIL';
      return 'UNVERIFIABLE';
    }
    let m = /^length\s*>=\s*(\d+)$/.exec(e);
    if (m) {
      if (Array.isArray(value)) return value.length >= Number(m[1]) ? 'PASS' : 'FAIL';
      if (typeof value === 'string') return value.length >= Number(m[1]) ? 'PASS' : 'FAIL';
      return 'UNVERIFIABLE';
    }
    m = /^(>=|<=|>|<)\s*(-?\d+(?:\.\d+)?)$/.exec(e);
    if (m) {
      const n = toNum(value);
      if (n === null) return value === undefined ? 'NOT_MEASURED' : 'UNVERIFIABLE';
      const c = Number(m[2]);
      return (m[1] === '>=' ? n >= c : m[1] === '<=' ? n <= c : m[1] === '>' ? n > c : n < c) ? 'PASS' : 'FAIL';
    }
    m = /^(-?\d+(?:\.\d+)?)\s+or\s+(-?\d+(?:\.\d+)?)$/.exec(e);
    if (m) {
      const n = toNum(value);
      if (n === null) return value === undefined ? 'NOT_MEASURED' : 'UNVERIFIABLE';
      return (n === Number(m[1]) || n === Number(m[2])) ? 'PASS' : 'FAIL';
    }
    m = /^(\d+)\.\.(\d+)$/.exec(e);
    if (m) {
      const n = toNum(value);
      if (n === null) return value === undefined ? 'NOT_MEASURED' : 'UNVERIFIABLE';
      return (n >= Number(m[1]) && n <= Number(m[2])) ? 'PASS' : 'FAIL';
    }
    m = /^(-?\d+(?:\.\d+)?)$/.exec(e);
    if (m) {
      const n = toNum(value);
      if (n === null) return value === undefined ? 'NOT_MEASURED' : 'UNVERIFIABLE';
      return n === Number(m[1]) ? 'PASS' : 'FAIL';
    }
    /* Compound object truthiness: "title && description && image true",
       "main && nav && header && footer". */
    m = /^([\w]+(?:\s*&&\s*[\w]+)+)(?:\s+true)?$/.exec(e);
    if (m) return allKeysTruthy(value, m[1].split('&&').map(t));
    return 'UNVERIFIABLE';
  }

  /* ---------- expect evaluation over array-all items ---------- */

  function evalArrayAll(expect, items, subpath, observation) {
    const e = t(expect);

    /* Scope filters decide WHICH items the criterion applies to. */
    const inScope = (page) => {
      if (e === 'non-empty for all indexable pages') return page.indexable !== false;
      if (e === 'non-empty on service/commercial/contact pages') return ['service', 'commercial', 'contact'].includes(page.role);
      if (e === 'true on service/commercial pages') return ['service', 'commercial'].includes(page.role);
      if (e === 'true where a phone is shown') return page.phoneObserved === true;
      if (e === 'true wherever schemaTypes includes FAQPage') return Array.isArray(page.schemaTypes) && page.schemaTypes.includes('FAQPage');
      return true; /* every other array-all expect applies to all items */
    };

    /* Value predicates evaluate one in-scope item. */
    const evaluate = (v) => {
      let m;
      if (e === 'non-empty' || e === 'non-empty for all indexable pages' || e === 'non-empty on service/commercial/contact pages') return nonEmpty(v) ? 'PASS' : 'FAIL';
      if (e === 'true' || e === 'true on service/commercial pages' || e === 'true where a phone is shown' ||
          e === 'true wherever schemaTypes includes FAQPage' || e === 'true on the assigned page') return v === true ? 'PASS' : 'FAIL';
      if (e === 'false') return v === false ? 'PASS' : 'FAIL';
      m = /^(title|description|image)(?:\s*&&\s*(?:title|description|image))*\s+true$/.exec(e);
      if (m) return allKeysTruthy(v, e.replace(/\s+true$/, '').split('&&').map(t));
      m = /^(main|nav|header|footer)(?:\s*&&\s*(?:main|nav|header|footer))*$/.exec(e);
      if (m) return allKeysTruthy(v, e.split('&&').map(t));
      return evalScalar(e, v, observation);
    };

    const detail = { passed: 0, failed: 0, unmeasured: 0, unverifiable: 0 };
    let matched = 0;
    for (const page of items) {
      if (!page || !inScope(page)) continue;
      matched++;
      const v = getPath(page, subpath);
      /* An uncollected field on an in-scope item is NOT_MEASURED, never a FAIL. */
      if (v === undefined) { detail.unmeasured++; continue; }
      const r = evaluate(v);
      if (r === 'PASS') detail.passed++;
      else if (r === 'FAIL') detail.failed++;
      else if (r === 'UNVERIFIABLE') detail.unverifiable++;
      else detail.unmeasured++;
    }
    if (matched === 0) {
      return { result: 'NOT_MEASURED', detail: 'no items in scope for this criterion' };
    }
    if (detail.failed > 0) return { result: 'FAIL', detail };
    if (detail.unverifiable > 0) return { result: 'UNVERIFIABLE', detail };
    if (detail.unmeasured > 0) return { result: 'NOT_MEASURED', detail };
    return { result: 'PASS', detail };
  }

  /* ---------- page-expression evaluation for recrawl-url ---------- */

  function evalPageExpr(expr, page) {
    const parts = String(expr).split('&&').map(t).filter(Boolean);
    if (!parts.length) return 'UNVERIFIABLE';
    for (const part of parts) {
      let m = /^([\w]+)\s*==\s*(-?\d+)$/.exec(part);
      if (m) {
        const n = toNum(page[m[1]]);
        if (n === null) return 'NOT_MEASURED';
        if (n !== Number(m[2])) return 'FAIL';
        continue;
      }
      m = /^([\w]+)\s*>=\s*(-?\d+)$/.exec(part);
      if (m) {
        const n = toNum(page[m[1]]);
        if (n === null) return 'NOT_MEASURED';
        if (n < Number(m[2])) return 'FAIL';
        continue;
      }
      m = /^([\w]+)$/.exec(part);
      if (m) {
        if (page[m[1]] === undefined) return 'NOT_MEASURED';
        if (page[m[1]] !== true) return 'FAIL';
        continue;
      }
      return 'UNVERIFIABLE';
    }
    return 'PASS';
  }

  /* ---------- entry point ---------- */

  function verifyExpectations(expectations, observation) {
    const obs = observation || {};
    return (expectations || []).map(exp => {
      const method = exp?.method || exp?.verify?.method;
      const field = exp?.field || exp?.verify?.field;
      const expect = exp?.expect !== undefined ? exp.expect : exp?.verify?.expect;
      const findingId = exp?.findingId || exp?.id || null;
      const statement = exp?.statement || null;
      if (!PERMITTED.has(method)) {
        return { findingId, statement, method, field, expect, result: 'UNVERIFIABLE', detail: `unknown verification method ${method}` };
      }
      if (MANUAL_METHODS.has(method)) {
        return { findingId, statement, method, field, expect, result: 'MANUAL_REQUIRED', detail: 'manual or provider evidence required — never machine-passed' };
      }
      const resolved = resolveField(obs, field);

      if (method === 'recrawl-url') {
        if (resolved.kind === 'MISSING') {
          return { findingId, statement, method, field, expect, result: 'NOT_MEASURED', detail: resolved.reason };
        }
        if (resolved.kind === 'UNKNOWN_FORM') {
          return { findingId, statement, method, field, expect, result: 'UNVERIFIABLE', detail: resolved.reason };
        }
        if (resolved.kind === 'ROLE_PAGES') {
          if (!resolved.pages.length) {
            return { findingId, statement, method, field, expect, result: 'FAIL', detail: 'no page with the required role was found' };
          }
          const results = resolved.pages.map(p => evalPageExpr(expect, p));
          if (results.includes('FAIL')) return { findingId, statement, method, field, expect, result: 'FAIL', detail: 'page expression failed' };
          if (results.includes('UNVERIFIABLE')) return { findingId, statement, method, field, expect, result: 'UNVERIFIABLE', detail: 'page expression form unsupported' };
          if (results.includes('NOT_MEASURED')) return { findingId, statement, method, field, expect, result: 'NOT_MEASURED', detail: 'page fields not measured' };
          return { findingId, statement, method, field, expect, result: 'PASS', detail: null };
        }
        return { findingId, statement, method, field, expect, result: 'UNVERIFIABLE', detail: 'recrawl-url requires a pages[role=...] selector' };
      }

      /* recrawl-field */
      if (resolved.kind === 'MISSING') {
        return { findingId, statement, method, field, expect, result: 'NOT_MEASURED', detail: resolved.reason };
      }
      if (resolved.kind === 'UNKNOWN_FORM') {
        return { findingId, statement, method, field, expect, result: 'UNVERIFIABLE', detail: resolved.reason };
      }
      if (resolved.kind === 'ARRAY_ALL') {
        const r = evalArrayAll(expect, resolved.items, resolved.subpath, obs);
        return { findingId, statement, method, field, expect, result: r.result, detail: r.detail };
      }
      const r = evalScalar(expect, resolved.value, obs);
      return { findingId, statement, method, field, expect, result: r, detail: null };
    });
  }

  /* Aggregate per-criterion results into the action verification state. */
  function aggregateVerification(results) {
    const rs = (results || []).map(r => r.result);
    if (!rs.length) return { state: 'UNVERIFIABLE', reason: 'no acceptance criteria to verify' };
    if (rs.every(r => r === 'PASS')) return { state: 'FIXED', reason: 'all acceptance criteria pass on the verification observation' };
    if (rs.includes('FAIL')) return { state: 'NOT_FIXED', reason: 'at least one acceptance criterion fails' };
    const hasPass = rs.includes('PASS');
    if (hasPass) return { state: 'PARTIAL', reason: 'some criteria pass, none fail, others are not machine-concludable' };
    return { state: 'UNVERIFIABLE', reason: 'no criterion machine-passed and none failed' };
  }

  globalThis.ScoutOilVerifierV3600 = Object.freeze({
    version: 'rc36-oil-verifier-v1',
    verifyExpectations, aggregateVerification, resolveField,
    MANUAL_METHODS: [...MANUAL_METHODS], MACHINE_METHODS: [...MACHINE_METHODS]
  });
})();
