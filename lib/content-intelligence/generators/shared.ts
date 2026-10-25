import type {
  ContentGenerationAdapter,
  ContentGenerationRequest,
  GeneratedArtifactDraft,
} from "../artifact-engine.ts";
import type {
  ContentArtifactType,
  ContentBrief,
  ContentClaimCandidate,
  ContentClaimClass,
  VoiceProfile,
} from "../types.ts";
import {
  maskProtectedText,
  restoreProtectedText,
  type ProtectedSpanIntegrityReport,
} from "../protected-spans.ts";

export const COMMERCIAL_GENERATOR_VERSION = "csi-commercial-generator-v1" as const;

export type CommercialSegmentRole =
  | "greeting"
  | "opening"
  | "observation"
  | "competitor-difference"
  | "opportunity"
  | "suggested-step"
  | "cta"
  | "closing"
  | "section-heading"
  | "plan-item"
  | "measurement"
  | "boundary"
  | "keyword";

export type CommercialSourceSegment = {
  id: string;
  role: CommercialSegmentRole;
  text: string;
  claimClass: ContentClaimClass;
  evidenceIds?: string[];
  canonicalClaimIds?: string[];
  requiresEvidence?: boolean;
  explicitInferenceLanguage?: boolean;
  /** Locked segments are canonical factual wording and may not be rewritten by a model. */
  locked?: boolean;
};

export type CommercialRewriteSegment = {
  id: string;
  text: string;
};

export type CommercialRewriteRequest = {
  modelId: string;
  artifactType: ContentArtifactType;
  language: string;
  audience: string;
  goal: string;
  voiceProfile: VoiceProfile;
  segments: Array<{
    id: string;
    role: CommercialSegmentRole;
    text: string;
    locked: boolean;
  }>;
  rules: string[];
};

export type CommercialRewriteResponse = {
  segments: CommercialRewriteSegment[];
};

export interface CommercialCopyExecutor {
  rewrite(request: CommercialRewriteRequest): Promise<CommercialRewriteResponse>;
}

export type CommercialGeneratorDefinition = {
  artifactType: ContentArtifactType;
  segments: CommercialSourceSegment[];
  title: (brief: ContentBrief) => string;
  subject?: (brief: ContentBrief) => string | null;
  executor?: CommercialCopyExecutor | null;
  additionalRules?: string[];
};

function normalize(value: string): string {
  return String(value || "").normalize("NFC").trim();
}

function markerStart(id: string): string {
  return `⟪CSI_SEG:${id}⟫`;
}

function markerEnd(id: string): string {
  return `⟪/CSI_SEG:${id}⟫`;
}

function validateSegmentId(id: string): string {
  const normalized = normalize(id);
  if (!/^[A-Za-z0-9_.:-]+$/.test(normalized)) {
    throw new TypeError(`Invalid commercial segment id ${JSON.stringify(id)}.`);
  }
  return normalized;
}

function sourceWithMarkers(segments: readonly CommercialSourceSegment[]): string {
  return segments
    .map((segment) => `${markerStart(segment.id)}${segment.text}${markerEnd(segment.id)}`)
    .join("\n\n");
}

function parseMarkedSegments(text: string, expectedIds: readonly string[]): Map<string, string> {
  const output = new Map<string, string>();
  for (const id of expectedIds) {
    const start = markerStart(id);
    const end = markerEnd(id);
    const startIndex = text.indexOf(start);
    const endIndex = startIndex === -1 ? -1 : text.indexOf(end, startIndex + start.length);
    if (startIndex === -1 || endIndex === -1) {
      throw new Error(`Commercial rewrite lost segment boundary ${id}.`);
    }
    if (text.indexOf(start, startIndex + start.length) !== -1 || text.indexOf(end, endIndex + end.length) !== -1) {
      throw new Error(`Commercial rewrite duplicated segment boundary ${id}.`);
    }
    output.set(id, text.slice(startIndex + start.length, endIndex));
  }
  return output;
}

function literalSet(text: string): Set<string> {
  const stripped = text.replace(/⟦CSI_PS_[A-Z0-9_:-]+⟧/g, " ");
  const values = new Set<string>();
  for (const match of stripped.matchAll(/https?:\/\/[^\s)\]}>,]+/gi)) values.add(match[0]);
  for (const match of stripped.matchAll(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi)) values.add(match[0]);
  for (const match of stripped.matchAll(/(?<![\p{L}\p{N}])(?:\d[\d.,:%+/-]*\d|\d)(?![\p{L}\p{N}])/gu)) values.add(match[0]);
  return values;
}

function rejectNovelSensitiveLiterals(before: string, after: string, segmentId: string): void {
  const allowed = literalSet(before);
  const produced = literalSet(after);
  const novel = [...produced].filter((value) => !allowed.has(value));
  if (novel.length) {
    throw new Error(`Commercial rewrite introduced unsupported literal(s) in ${segmentId}: ${novel.join(", ")}`);
  }
}

function validateDefinition(definition: CommercialGeneratorDefinition): CommercialSourceSegment[] {
  const ids = new Set<string>();
  if (!definition.segments.length) throw new TypeError("Commercial generator requires at least one source segment.");
  return definition.segments.map((segment, index) => {
    const id = validateSegmentId(segment.id || `segment_${index + 1}`);
    if (ids.has(id)) throw new TypeError(`Duplicate commercial segment id ${id}.`);
    ids.add(id);
    const text = normalize(segment.text);
    if (!text) throw new TypeError(`Commercial segment ${id} must contain text.`);
    return {
      ...segment,
      id,
      text,
      evidenceIds: [...new Set((segment.evidenceIds || []).map(normalize).filter(Boolean))],
      canonicalClaimIds: [...new Set((segment.canonicalClaimIds || []).map(normalize).filter(Boolean))],
      locked: Boolean(segment.locked),
    };
  });
}

function bodyFromSegments(segments: readonly CommercialSourceSegment[], textById: Map<string, string>): string {
  return segments
    .map((segment) => normalize(textById.get(segment.id) || ""))
    .filter(Boolean)
    .join("\n\n");
}

function claimsFromSegments(segments: readonly CommercialSourceSegment[], textById: Map<string, string>): ContentClaimCandidate[] {
  return segments.map((segment) => ({
    id: `commercial_claim_${segment.id}`,
    text: normalize(textById.get(segment.id) || segment.text),
    claimClass: segment.claimClass,
    evidenceIds: [...(segment.evidenceIds || [])],
    canonicalClaimIds: [...(segment.canonicalClaimIds || [])],
    requiresEvidence: Boolean(segment.requiresEvidence),
    explicitInferenceLanguage: Boolean(segment.explicitInferenceLanguage),
  }));
}

function ensureResponseShape(
  response: CommercialRewriteResponse,
  maskedSegments: Map<string, string>,
  segments: readonly CommercialSourceSegment[],
): Map<string, string> {
  if (!response || !Array.isArray(response.segments)) throw new Error("Commercial copy executor returned no segment list.");
  const expected = new Set(segments.map((segment) => segment.id));
  const seen = new Set<string>();
  const output = new Map<string, string>();
  for (const item of response.segments) {
    const id = validateSegmentId(item?.id || "");
    if (!expected.has(id)) throw new Error(`Commercial copy executor returned unknown segment ${id}.`);
    if (seen.has(id)) throw new Error(`Commercial copy executor duplicated segment ${id}.`);
    seen.add(id);
    const text = normalize(item.text);
    if (!text) throw new Error(`Commercial copy executor returned an empty segment ${id}.`);
    output.set(id, text);
  }
  for (const segment of segments) {
    if (!output.has(segment.id)) throw new Error(`Commercial copy executor omitted segment ${segment.id}.`);
    const before = maskedSegments.get(segment.id) || "";
    const after = output.get(segment.id) || "";
    if (segment.locked && after !== normalize(before)) {
      throw new Error(`Commercial copy executor modified locked factual segment ${segment.id}.`);
    }
    if (!segment.locked) rejectNovelSensitiveLiterals(before, after, segment.id);
  }
  return output;
}

function maskedMarkedOutput(segments: readonly CommercialSourceSegment[], output: Map<string, string>): string {
  return segments
    .map((segment) => `${markerStart(segment.id)}${output.get(segment.id) || ""}${markerEnd(segment.id)}`)
    .join("\n\n");
}

function defaultRules(): string[] {
  return [
    "Do not add factual claims, numbers, URLs, contact details, rankings, guarantees, or named entities that are not present in the supplied segments.",
    "Do not change locked segments.",
    "Preserve every protected token exactly as supplied, including multiplicity.",
    "Rewrite only for clarity, specificity, natural cadence, and the requested voice.",
    "Return exactly one output segment for every supplied segment id and no additional segments.",
  ];
}

export class StructuredCommercialGenerator implements ContentGenerationAdapter {
  private readonly definition: CommercialGeneratorDefinition;

  constructor(definition: CommercialGeneratorDefinition) {
    this.definition = { ...definition, segments: validateDefinition(definition) };
  }

  async generate(request: ContentGenerationRequest): Promise<GeneratedArtifactDraft> {
    if (request.brief.artifactType !== this.definition.artifactType) {
      throw new Error(`Commercial generator for ${this.definition.artifactType} cannot generate ${request.brief.artifactType}.`);
    }

    const segments = this.definition.segments;
    const source = sourceWithMarkers(segments);
    const envelope = maskProtectedText(source, request.brief.protectedSpans);
    const maskedSegments = parseMarkedSegments(envelope.maskedText, segments.map((segment) => segment.id));

    let output = new Map(maskedSegments);
    if (this.definition.executor) {
      const response = await this.definition.executor.rewrite({
        modelId: request.generatorModel,
        artifactType: request.brief.artifactType,
        language: request.brief.language,
        audience: request.brief.audience,
        goal: request.brief.goal,
        voiceProfile: structuredClone(request.voiceProfile),
        segments: segments.map((segment) => ({
          id: segment.id,
          role: segment.role,
          text: maskedSegments.get(segment.id) || "",
          locked: Boolean(segment.locked),
        })),
        rules: [...defaultRules(), ...(this.definition.additionalRules || [])],
      });
      output = ensureResponseShape(response, maskedSegments, segments);
    }

    const restored = restoreProtectedText(maskedMarkedOutput(segments, output), envelope);
    const restoredSegments = parseMarkedSegments(restored.text, segments.map((segment) => segment.id));
    const bodyText = bodyFromSegments(segments, restoredSegments);

    return {
      title: this.definition.title(request.brief),
      subject: this.definition.subject ? this.definition.subject(request.brief) : null,
      bodyText,
      bodyHtml: null,
      claimCandidates: claimsFromSegments(segments, restoredSegments),
      claimsComplete: true,
      protectedIntegrity: restored.report as ProtectedSpanIntegrityReport,
    };
  }
}
