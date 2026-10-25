import type { ProtectedSpan, ProtectedSpanKind } from "./types.ts";

export const PROTECTED_SPAN_ENGINE_VERSION = "csi-protected-spans-v1" as const;

export type ProtectedSpanCandidate = {
  id?: string;
  kind: ProtectedSpanKind;
  value: string;
  sourceRef?: string;
  required?: boolean;
  replacementToken?: string;
};


export type ProtectedSpanSourceValue =
  | string
  | {
      id?: string;
      value: string;
      sourceRef?: string;
      required?: boolean;
    };

export type CanonicalProtectedSpanSources = {
  keywords?: readonly ProtectedSpanSourceValue[];
  metrics?: readonly ProtectedSpanSourceValue[];
  businessName?: ProtectedSpanSourceValue;
  organizationNames?: readonly ProtectedSpanSourceValue[];
  legalName?: ProtectedSpanSourceValue;
  personNames?: readonly ProtectedSpanSourceValue[];
  addresses?: readonly ProtectedSpanSourceValue[];
  phones?: readonly ProtectedSpanSourceValue[];
  emails?: readonly ProtectedSpanSourceValue[];
  urls?: readonly ProtectedSpanSourceValue[];
  schemaTypes?: readonly ProtectedSpanSourceValue[];
  sourceQuotes?: readonly ProtectedSpanSourceValue[];
  productNames?: readonly ProtectedSpanSourceValue[];
  evidenceIds?: readonly ProtectedSpanSourceValue[];
  claimIds?: readonly ProtectedSpanSourceValue[];
  actionIds?: readonly ProtectedSpanSourceValue[];
};

export type ProtectedSpanOccurrence = {
  spanId: string;
  token: string;
  count: number;
};

export type ProtectedSpanViolationCode =
  | "INVALID_SPAN"
  | "INTEGRITY_REPORT_MISSING"
  | "INTEGRITY_REPORT_VERSION_MISMATCH"
  | "DUPLICATE_SPAN_ID"
  | "DUPLICATE_TOKEN"
  | "AMBIGUOUS_VALUE"
  | "TOKEN_COLLISION_IN_SOURCE"
  | "REQUIRED_VALUE_MISSING_FROM_SOURCE"
  | "TOKEN_MISSING"
  | "TOKEN_DUPLICATED"
  | "UNKNOWN_TOKEN"
  | "MALFORMED_TOKEN"
  | "RESTORED_VALUE_MISMATCH";

export type ProtectedSpanViolation = {
  code: ProtectedSpanViolationCode;
  spanId?: string;
  token?: string;
  expected?: number | string;
  actual?: number | string;
  message: string;
};

export type ProtectedTextEnvelope = {
  engineVersion: typeof PROTECTED_SPAN_ENGINE_VERSION;
  sourceText: string;
  maskedText: string;
  spans: ProtectedSpan[];
  /** Actual inserted token counts after overlap resolution. */
  occurrences: ProtectedSpanOccurrence[];
  /** Exact canonical literal counts in the original source, including nested literals. */
  sourceCounts: Array<{ spanId: string; count: number }>;
};

export type ProtectedSpanIntegrityReport = {
  ok: boolean;
  state: "pass" | "block";
  engineVersion: typeof PROTECTED_SPAN_ENGINE_VERSION;
  violations: ProtectedSpanViolation[];
  occurrenceChecks: Array<{
    spanId: string;
    token: string;
    expected: number;
    actual: number;
  }>;
};

export class ProtectedSpanIntegrityError extends Error {
  readonly report: ProtectedSpanIntegrityReport;

  constructor(message: string, report: ProtectedSpanIntegrityReport) {
    super(message);
    this.name = "ProtectedSpanIntegrityError";
    this.report = report;
  }
}

const TOKEN_PREFIX = "⟦CSI_PS_";
const TOKEN_SUFFIX = "⟧";
const TOKEN_PATTERN = /⟦CSI_PS_[A-Z0-9_:-]+⟧/g;
const TOKEN_FRAGMENT_PATTERN = /⟦CSI_PS_[^⟧]*(?:⟧|$)/g;

function assertText(value: unknown, label: string): asserts value is string {
  if (typeof value !== "string") {
    throw new TypeError(`${label} must be a string`);
  }
}

function countLiteral(text: string, value: string): number {
  if (!value) return 0;
  let count = 0;
  let offset = 0;
  while (offset <= text.length - value.length) {
    const index = text.indexOf(value, offset);
    if (index === -1) break;
    count += 1;
    offset = index + value.length;
  }
  return count;
}

function replaceLiteral(text: string, value: string, replacement: string): string {
  if (!value) return text;
  return text.split(value).join(replacement);
}

function stableHash(input: string): string {
  // FNV-1a, implemented without Node-only APIs so this module stays dual-loadable.
  let hash = 0x811c9dc5;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36).toUpperCase().padStart(7, "0");
}

function sanitizeTokenPart(input: string): string {
  const cleaned = input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 18);
  return cleaned || "SPAN";
}

function defaultSpanId(candidate: ProtectedSpanCandidate, ordinal: number): string {
  return `ps_${candidate.kind}_${stableHash(`${candidate.kind}\u0000${candidate.value}`)}_${ordinal + 1}`;
}

function defaultToken(kind: ProtectedSpanKind, id: string): string {
  return `${TOKEN_PREFIX}${sanitizeTokenPart(kind)}_${stableHash(id)}${TOKEN_SUFFIX}`;
}

function validateTokenShape(token: string): boolean {
  if (!token.startsWith(TOKEN_PREFIX) || !token.endsWith(TOKEN_SUFFIX)) return false;
  TOKEN_PATTERN.lastIndex = 0;
  const matches = token.match(TOKEN_PATTERN);
  return matches?.length === 1 && matches[0] === token;
}

function normalizeCandidate(candidate: ProtectedSpanCandidate, ordinal: number): ProtectedSpan {
  if (!candidate || typeof candidate !== "object") {
    throw new TypeError(`protected span candidate at index ${ordinal} must be an object`);
  }
  assertText(candidate.value, `protected span value at index ${ordinal}`);
  if (!candidate.value.length) {
    throw new TypeError(`protected span value at index ${ordinal} must not be empty`);
  }
  if (/\r|\n/.test(candidate.replacementToken || "")) {
    throw new TypeError(`protected span replacement token at index ${ordinal} must be single-line`);
  }

  const id = candidate.id?.trim() || defaultSpanId(candidate, ordinal);
  const replacementToken = candidate.replacementToken?.trim() || defaultToken(candidate.kind, id);

  if (!validateTokenShape(replacementToken)) {
    throw new TypeError(
      `protected span ${id} has invalid replacement token; expected ${TOKEN_PREFIX}...${TOKEN_SUFFIX}`,
    );
  }

  return {
    id,
    kind: candidate.kind,
    value: candidate.value,
    replacementToken,
    ...(candidate.sourceRef ? { sourceRef: candidate.sourceRef } : {}),
    required: candidate.required ?? false,
  };
}

/**
 * Builds a deterministic protected-span set from canonical values.
 * Duplicate kind+value candidates are deduplicated; required wins when any copy is required.
 * The same literal value assigned to different kinds is rejected because masking would be ambiguous.
 */
export function createProtectedSpanSet(candidates: readonly ProtectedSpanCandidate[]): ProtectedSpan[] {
  const byKey = new Map<string, ProtectedSpanCandidate>();
  const valueKinds = new Map<string, ProtectedSpanKind>();

  for (const candidate of candidates) {
    assertText(candidate?.value, "protected span candidate value");
    if (!candidate.value.length) throw new TypeError("protected span values must not be empty");

    const priorKind = valueKinds.get(candidate.value);
    if (priorKind && priorKind !== candidate.kind) {
      throw new TypeError(
        `protected value ${JSON.stringify(candidate.value)} is ambiguous across ${priorKind} and ${candidate.kind}`,
      );
    }
    valueKinds.set(candidate.value, candidate.kind);

    const key = `${candidate.kind}\u0000${candidate.value}`;
    const previous = byKey.get(key);
    if (!previous) {
      byKey.set(key, { ...candidate });
      continue;
    }
    byKey.set(key, {
      ...previous,
      required: Boolean(previous.required || candidate.required),
      sourceRef: previous.sourceRef || candidate.sourceRef,
      id: previous.id || candidate.id,
      replacementToken: previous.replacementToken || candidate.replacementToken,
    });
  }

  return [...byKey.values()].map(normalizeCandidate);
}


function asCandidate(
  kind: ProtectedSpanKind,
  input: ProtectedSpanSourceValue,
  ordinal: number,
): ProtectedSpanCandidate {
  if (typeof input === "string") {
    return {
      kind,
      value: input,
      id: `canonical_${kind}_${ordinal + 1}_${stableHash(input)}`,
      required: false,
    };
  }
  return {
    kind,
    value: input.value,
    ...(input.id ? { id: input.id } : {}),
    ...(input.sourceRef ? { sourceRef: input.sourceRef } : {}),
    required: input.required ?? false,
  };
}

/**
 * Converts canonical Growth OS business/SEO/authority values into one protected-span set.
 * The caller decides which values are required in the current draft; values not present can
 * remain optional and therefore do not force output insertion.
 */
export function collectCanonicalProtectedSpans(
  sources: CanonicalProtectedSpanSources,
): ProtectedSpan[] {
  const candidates: ProtectedSpanCandidate[] = [];
  const append = (kind: ProtectedSpanKind, values?: readonly ProtectedSpanSourceValue[]) => {
    for (const [index, value] of (values || []).entries()) {
      candidates.push(asCandidate(kind, value, index));
    }
  };
  const appendOne = (kind: ProtectedSpanKind, value?: ProtectedSpanSourceValue) => {
    if (value === undefined) return;
    candidates.push(asCandidate(kind, value, 0));
  };

  append("keyword", sources.keywords);
  append("metric", sources.metrics);
  appendOne("business-name", sources.businessName);
  append("organization-name", sources.organizationNames);
  appendOne("legal-name", sources.legalName);
  append("person-name", sources.personNames);
  append("address", sources.addresses);
  append("phone", sources.phones);
  append("email", sources.emails);
  append("url", sources.urls);
  append("schema-type", sources.schemaTypes);
  append("source-quote", sources.sourceQuotes);
  append("product-name", sources.productNames);
  append("evidence-id", sources.evidenceIds);
  append("claim-id", sources.claimIds);
  append("action-id", sources.actionIds);

  return createProtectedSpanSet(candidates);
}

function validateSpanDefinitions(spans: readonly ProtectedSpan[]): ProtectedSpanViolation[] {
  const violations: ProtectedSpanViolation[] = [];
  const ids = new Set<string>();
  const tokens = new Set<string>();
  const values = new Map<string, ProtectedSpan>();

  for (const span of spans) {
    if (!span || !span.id || !span.kind || !span.value || !span.replacementToken) {
      violations.push({
        code: "INVALID_SPAN",
        spanId: span?.id,
        message: "Protected span definition is incomplete.",
      });
      continue;
    }
    if (!validateTokenShape(span.replacementToken)) {
      violations.push({
        code: "INVALID_SPAN",
        spanId: span.id,
        token: span.replacementToken,
        message: "Protected span replacement token has an invalid shape.",
      });
    }
    if (ids.has(span.id)) {
      violations.push({
        code: "DUPLICATE_SPAN_ID",
        spanId: span.id,
        message: `Protected span id ${span.id} appears more than once.`,
      });
    }
    ids.add(span.id);

    if (tokens.has(span.replacementToken)) {
      violations.push({
        code: "DUPLICATE_TOKEN",
        spanId: span.id,
        token: span.replacementToken,
        message: `Protected token ${span.replacementToken} is shared by multiple spans.`,
      });
    }
    tokens.add(span.replacementToken);

    const prior = values.get(span.value);
    if (prior && prior.id !== span.id) {
      violations.push({
        code: "AMBIGUOUS_VALUE",
        spanId: span.id,
        message: `Exact protected value ${JSON.stringify(span.value)} belongs to more than one span.`,
      });
    }
    values.set(span.value, span);
  }

  return violations;
}

/**
 * Replaces exact protected literals with opaque tokens before an AI/editor rewrite.
 * Longer literals are masked first so nested values (for example a domain inside a URL) are safe.
 */
export function maskProtectedText(
  sourceText: string,
  spans: readonly ProtectedSpan[],
): ProtectedTextEnvelope {
  assertText(sourceText, "sourceText");
  const definitions = validateSpanDefinitions(spans);
  if (definitions.length) {
    const report: ProtectedSpanIntegrityReport = {
      ok: false,
      state: "block",
      engineVersion: PROTECTED_SPAN_ENGINE_VERSION,
      violations: definitions,
      occurrenceChecks: [],
    };
    throw new ProtectedSpanIntegrityError("Protected span definitions are invalid.", report);
  }

  const violations: ProtectedSpanViolation[] = [];
  for (const span of spans) {
    if (sourceText.includes(span.replacementToken)) {
      violations.push({
        code: "TOKEN_COLLISION_IN_SOURCE",
        spanId: span.id,
        token: span.replacementToken,
        message: `Source text already contains protected token ${span.replacementToken}.`,
      });
    }
  }
  if (violations.length) {
    const report: ProtectedSpanIntegrityReport = {
      ok: false,
      state: "block",
      engineVersion: PROTECTED_SPAN_ENGINE_VERSION,
      violations,
      occurrenceChecks: [],
    };
    throw new ProtectedSpanIntegrityError("Protected token collision detected in source text.", report);
  }

  const sourceCounts = spans.map((span) => ({
    spanId: span.id,
    count: countLiteral(sourceText, span.value),
  }));
  const sourceCountById = new Map(sourceCounts.map((entry) => [entry.spanId, entry.count]));

  // Required means the canonical literal must be present in the original source. A shorter
  // required value may be nested inside a longer protected value; the longer mask protects it
  // transitively, so occurrence accounting below only records tokens that are actually inserted.
  for (const span of spans) {
    const sourceCount = sourceCountById.get(span.id) || 0;
    if (span.required && sourceCount === 0) {
      violations.push({
        code: "REQUIRED_VALUE_MISSING_FROM_SOURCE",
        spanId: span.id,
        token: span.replacementToken,
        expected: 1,
        actual: 0,
        message: `Required protected value for span ${span.id} is missing from source text.`,
      });
    }
  }

  if (violations.length) {
    const report: ProtectedSpanIntegrityReport = {
      ok: false,
      state: "block",
      engineVersion: PROTECTED_SPAN_ENGINE_VERSION,
      violations,
      occurrenceChecks: [],
    };
    throw new ProtectedSpanIntegrityError("A required protected value is missing from source text.", report);
  }

  // Longest literals are masked first. This prevents a nested value such as `example.com`
  // from producing an extra token inside `https://example.com/path`.
  const orderedSpans = spans
    .slice()
    .sort((a, b) => b.value.length - a.value.length || a.id.localeCompare(b.id));

  const occurrences: ProtectedSpanOccurrence[] = [];
  let maskedText = sourceText;
  for (const span of orderedSpans) {
    const count = countLiteral(maskedText, span.value);
    if (count === 0) continue;
    maskedText = replaceLiteral(maskedText, span.value, span.replacementToken);
    occurrences.push({ spanId: span.id, token: span.replacementToken, count });
  }

  return {
    engineVersion: PROTECTED_SPAN_ENGINE_VERSION,
    sourceText,
    maskedText,
    spans: spans.map((span) => ({ ...span })),
    occurrences,
    sourceCounts,
  };
}

function knownTokenSet(envelope: ProtectedTextEnvelope): Set<string> {
  return new Set(envelope.occurrences.map((entry) => entry.token));
}

/**
 * Validates that a rewrite preserved every active token with exactly the expected multiplicity.
 */
export function validateProtectedRewrite(
  rewrittenMaskedText: string,
  envelope: ProtectedTextEnvelope,
): ProtectedSpanIntegrityReport {
  assertText(rewrittenMaskedText, "rewrittenMaskedText");
  const violations: ProtectedSpanViolation[] = [];
  const occurrenceChecks: ProtectedSpanIntegrityReport["occurrenceChecks"] = [];
  const known = knownTokenSet(envelope);

  for (const expected of envelope.occurrences) {
    const actual = countLiteral(rewrittenMaskedText, expected.token);
    occurrenceChecks.push({
      spanId: expected.spanId,
      token: expected.token,
      expected: expected.count,
      actual,
    });
    if (actual < expected.count) {
      violations.push({
        code: "TOKEN_MISSING",
        spanId: expected.spanId,
        token: expected.token,
        expected: expected.count,
        actual,
        message: `Protected token ${expected.token} is missing from the rewritten text.`,
      });
    } else if (actual > expected.count) {
      violations.push({
        code: "TOKEN_DUPLICATED",
        spanId: expected.spanId,
        token: expected.token,
        expected: expected.count,
        actual,
        message: `Protected token ${expected.token} appears more often than in the source text.`,
      });
    }
  }

  TOKEN_PATTERN.lastIndex = 0;
  const completeTokens = rewrittenMaskedText.match(TOKEN_PATTERN) || [];
  for (const token of completeTokens) {
    if (!known.has(token)) {
      violations.push({
        code: "UNKNOWN_TOKEN",
        token,
        message: `Unknown protected token ${token} appeared in the rewritten text.`,
      });
    }
  }

  TOKEN_FRAGMENT_PATTERN.lastIndex = 0;
  const fragments = rewrittenMaskedText.match(TOKEN_FRAGMENT_PATTERN) || [];
  for (const fragment of fragments) {
    if (!fragment.endsWith(TOKEN_SUFFIX) || !validateTokenShape(fragment)) {
      violations.push({
        code: "MALFORMED_TOKEN",
        token: fragment,
        message: `Malformed protected token fragment ${JSON.stringify(fragment)} detected.`,
      });
    }
  }

  return {
    ok: violations.length === 0,
    state: violations.length === 0 ? "pass" : "block",
    engineVersion: PROTECTED_SPAN_ENGINE_VERSION,
    violations,
    occurrenceChecks,
  };
}

/**
 * Restores exact canonical literals after a rewrite. Restoration is fail-closed.
 */
export function restoreProtectedText(
  rewrittenMaskedText: string,
  envelope: ProtectedTextEnvelope,
): { text: string; report: ProtectedSpanIntegrityReport } {
  const report = validateProtectedRewrite(rewrittenMaskedText, envelope);
  if (!report.ok) {
    throw new ProtectedSpanIntegrityError("Protected rewrite failed integrity validation.", report);
  }

  const byId = new Map(envelope.spans.map((span) => [span.id, span]));
  let text = rewrittenMaskedText;
  for (const occurrence of envelope.occurrences) {
    const span = byId.get(occurrence.spanId);
    if (!span) {
      const failed: ProtectedSpanIntegrityReport = {
        ...report,
        ok: false,
        state: "block",
        violations: [
          ...report.violations,
          {
            code: "INVALID_SPAN",
            spanId: occurrence.spanId,
            message: `Protected span ${occurrence.spanId} is missing from the envelope.`,
          },
        ],
      };
      throw new ProtectedSpanIntegrityError("Protected span envelope is internally inconsistent.", failed);
    }
    text = replaceLiteral(text, occurrence.token, span.value);
  }

  const sourceCountById = new Map(envelope.sourceCounts.map((entry) => [entry.spanId, entry.count]));
  for (const span of envelope.spans) {
    const expectedCount = sourceCountById.get(span.id) || 0;
    if (expectedCount === 0) continue;
    const restoredCount = countLiteral(text, span.value);
    if (restoredCount !== expectedCount) {
      const failed: ProtectedSpanIntegrityReport = {
        ...report,
        ok: false,
        state: "block",
        violations: [
          ...report.violations,
          {
            code: "RESTORED_VALUE_MISMATCH",
            spanId: span.id,
            expected: expectedCount,
            actual: restoredCount,
            message: `Restored value count for span ${span.id} differs from the canonical source.`,
          },
        ],
      };
      throw new ProtectedSpanIntegrityError("Protected value restoration failed.", failed);
    }
  }

  return { text, report };
}

/**
 * Convenience operation for deterministic/non-AI editors.
 */
export function rewriteWithProtectedSpans(
  sourceText: string,
  spans: readonly ProtectedSpan[],
  rewrite: (maskedText: string) => string,
): { text: string; envelope: ProtectedTextEnvelope; report: ProtectedSpanIntegrityReport } {
  const envelope = maskProtectedText(sourceText, spans);
  const rewritten = rewrite(envelope.maskedText);
  const restored = restoreProtectedText(rewritten, envelope);
  return { text: restored.text, envelope, report: restored.report };
}
