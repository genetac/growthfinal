import {
  GROWTH_METRIC_CATALOG,
  buildOutcomeFirstMetricStrategy,
  defaultProgramSuccessMetrics,
} from "./growth-program.ts";
import type {
  Business,
  GrowthMetricKey,
  GrowthProgramBundle,
  GrowthProgramImportSpec,
  ProgramCommitment,
  ProgramImportCommitment,
  ProgramImportSource,
  ProgramSourceAuthority,
} from "./types";

function stableValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => [key, stableValue(item)]),
    );
  }
  return value;
}

export function stableProgramSourceJson(value: unknown): string {
  return JSON.stringify(stableValue(value));
}

export async function sha256ProgramSource(value: unknown): Promise<string> {
  const body = stableProgramSourceJson(value);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function assertUniqueKeys(label: string, values: Array<{ key: string }>) {
  const seen = new Set<string>();
  for (const item of values) {
    if (!item.key.trim()) throw new Error(`${label} key must not be empty.`);
    if (seen.has(item.key)) throw new Error(`Duplicate ${label} key: ${item.key}`);
    seen.add(item.key);
  }
}

function sourceMayAuthorizeCommitment(
  authority: ProgramSourceAuthority,
  kind: ProgramImportCommitment["kind"],
) {
  if (kind === "contractual") return authority === "contractual";
  if (kind === "approved-plan") {
    return authority === "contractual" || authority === "client-approved" || authority === "operator-approved";
  }
  if (kind === "operational") {
    return authority === "contractual" || authority === "client-approved" || authority === "operator-approved";
  }
  return true;
}

function defaultExecutionPolicy(commitment: ProgramImportCommitment): string {
  if (commitment.workstream === "authority") return "research-only-no-outreach-without-approval";
  if (commitment.deliverableType.includes("draft") || commitment.workstream === "content") {
    return "draft-only-until-approved-and-compiled-to-growth-action";
  }
  return "planning-only-until-canonical-growth-action";
}

function defaultVerificationPolicy(commitment: ProgramImportCommitment): string {
  if (commitment.workstream === "authority") return "independently-observe-placement-before-counting-link";
  if (commitment.workstream === "measurement") return "provider-or-first-party-measurement-required";
  if (commitment.workstream === "technical") return "independent-live-technical-observation-before-complete";
  return "human-review-and-independent-observation-before-complete";
}

function commitmentMetricKeys(commitment: ProgramImportCommitment): GrowthMetricKey[] {
  const requested = commitment.successMetricKeys || defaultProgramSuccessMetrics(commitment.workstream);
  const catalog = new Set(GROWTH_METRIC_CATALOG.map((metric) => metric.key));
  for (const key of requested) {
    if (!catalog.has(key)) throw new Error(`Unsupported Growth Program metric: ${key}`);
  }
  return [...new Set(requested)];
}

function sourceFingerprintPayload(source: ProgramImportSource) {
  return {
    sourceType: source.sourceType,
    authority: source.authority,
    title: source.title,
    sourceRef: source.sourceRef,
    version: source.version,
    payload: source.payload,
  };
}

/**
 * Compiles approved documents/updates into the canonical Growth Program planning model.
 * Source payloads are fingerprinted but not copied into ProgramSource metadata. This keeps
 * the Program provenance-addressable without turning the planning tables into a shadow
 * document store or duplicating credentials/client correspondence.
 *
 * This function creates planning objects only. It cannot execute connectors, publish,
 * send outreach, alter websites or bypass the canonical GrowthAction/Policy workflow.
 */
export async function compileGrowthProgramFromSources(input: {
  business: Business;
  spec: GrowthProgramImportSpec;
  createId: () => string;
  createdAt?: string;
}): Promise<GrowthProgramBundle> {
  const createdAt = input.createdAt || new Date().toISOString();
  const { business, spec } = input;

  assertUniqueKeys("source", spec.sources);
  assertUniqueKeys("commitment", spec.commitments);
  assertUniqueKeys("constraint", spec.constraints || []);
  assertUniqueKeys("milestone", spec.milestones || []);

  if (!spec.sources.length) throw new Error("A Growth Program import requires at least one source.");

  const programId = input.createId();
  const sourceIds = new Map<string, string>();
  const sourceAuthority = new Map<string, ProgramSourceAuthority>();

  const sources = [] as GrowthProgramBundle["sources"];
  for (const source of spec.sources) {
    const id = input.createId();
    sourceIds.set(source.key, id);
    sourceAuthority.set(source.key, source.authority);
    sources.push({
      id,
      programId,
      businessId: business.id,
      sourceType: source.sourceType,
      authority: source.authority,
      title: source.title,
      sourceRef: source.sourceRef,
      sourceHash: await sha256ProgramSource(sourceFingerprintPayload(source)),
      version: source.version,
      immutable: source.immutable ?? source.authority !== "planning",
      metadataJson: JSON.stringify({
        ...(source.metadata || {}),
        importKey: source.key,
        payloadPersisted: false,
        fingerprintAlgorithm: "SHA-256",
      }),
      createdAt,
    });
  }

  const commitmentIds = new Map<string, string>();
  for (const commitment of spec.commitments) commitmentIds.set(commitment.key, input.createId());

  const commitments: ProgramCommitment[] = spec.commitments.map((commitment) => {
    const sourceId = sourceIds.get(commitment.sourceKey);
    if (!sourceId) throw new Error(`Commitment ${commitment.key} references missing source ${commitment.sourceKey}.`);
    const authority = sourceAuthority.get(commitment.sourceKey)!;
    if (!sourceMayAuthorizeCommitment(authority, commitment.kind)) {
      throw new Error(
        `Source authority ${authority} cannot authorize ${commitment.kind} commitment ${commitment.key}.`,
      );
    }

    const dependencies = (commitment.dependencyKeys || []).map((key) => {
      const id = commitmentIds.get(key);
      if (!id) throw new Error(`Commitment ${commitment.key} references missing dependency ${key}.`);
      return id;
    });

    return {
      id: commitmentIds.get(commitment.key)!,
      programId,
      businessId: business.id,
      sourceId,
      kind: commitment.kind,
      workstream: commitment.workstream,
      title: commitment.title,
      description: commitment.description,
      deliverableType: commitment.deliverableType,
      required: commitment.required,
      minimumQuantity: commitment.minimumQuantity ?? null,
      unit: commitment.unit || "deliverable",
      priority: commitment.priority,
      state: commitment.state || "planned",
      earliestStartAt: commitment.earliestStartAt ?? null,
      targetStartAt: commitment.targetStartAt ?? null,
      targetEndAt: commitment.targetEndAt ?? null,
      deadlineAt: commitment.deadlineAt ?? null,
      dependencyIdsJson: JSON.stringify(dependencies),
      accessRequirementsJson: JSON.stringify(commitment.accessRequirements || []),
      evidenceRequirementsJson: JSON.stringify(commitment.evidenceRequirements || []),
      successMetricKeysJson: JSON.stringify(commitmentMetricKeys(commitment)),
      executionPolicy: commitment.executionPolicy || defaultExecutionPolicy(commitment),
      verificationPolicy: commitment.verificationPolicy || defaultVerificationPolicy(commitment),
      createdAt,
      updatedAt: createdAt,
    };
  });

  const constraints = (spec.constraints || []).map((constraint) => {
    const sourceId = sourceIds.get(constraint.sourceKey);
    if (!sourceId) throw new Error(`Constraint ${constraint.key} references missing source ${constraint.sourceKey}.`);
    const blockedCommitments = (constraint.blocksCommitmentKeys || []).map((key) => {
      const id = commitmentIds.get(key);
      if (!id) throw new Error(`Constraint ${constraint.key} references missing commitment ${key}.`);
      return id;
    });
    return {
      id: input.createId(),
      programId,
      businessId: business.id,
      sourceId,
      kind: constraint.kind,
      state: constraint.state || "active" as const,
      severity: constraint.severity,
      title: constraint.title,
      description: constraint.description,
      blocksWorkstreamsJson: JSON.stringify(constraint.blocksWorkstreams || []),
      blocksCommitmentIdsJson: JSON.stringify(blockedCommitments),
      evidenceClaimIdsJson: JSON.stringify(constraint.evidenceClaimIds || []),
      startsAt: constraint.startsAt ?? null,
      expectedResolutionAt: constraint.expectedResolutionAt ?? null,
      resolvedAt: constraint.resolvedAt ?? null,
      createdAt,
      updatedAt: createdAt,
    };
  });

  const milestones = (spec.milestones || []).map((milestone) => {
    const sourceId = sourceIds.get(milestone.sourceKey);
    if (!sourceId) throw new Error(`Milestone ${milestone.key} references missing source ${milestone.sourceKey}.`);
    const ids = milestone.commitmentKeys.map((key) => {
      const id = commitmentIds.get(key);
      if (!id) throw new Error(`Milestone ${milestone.key} references missing commitment ${key}.`);
      return id;
    });
    return {
      id: input.createId(),
      programId,
      businessId: business.id,
      sourceId,
      title: milestone.title,
      objective: milestone.objective,
      commitmentIdsJson: JSON.stringify(ids),
      exitCriteriaJson: JSON.stringify(milestone.exitCriteria),
      verificationJson: JSON.stringify({
        noRankingGuarantee: true,
        ...(milestone.verification || {}),
      }),
      state: milestone.state || "planned" as const,
      targetAt: milestone.targetAt ?? null,
      verifiedAt: milestone.verifiedAt ?? null,
      createdAt,
      updatedAt: createdAt,
    };
  });

  const metricStrategy = buildOutcomeFirstMetricStrategy({
    category: business.category,
    primaryGoal: spec.primaryObjective || business.primaryGoal,
  });

  const program = {
    id: programId,
    workspaceId: business.workspaceId,
    businessId: business.id,
    title: spec.title,
    version: spec.version,
    status: spec.status || "draft" as const,
    planningMode: spec.planningMode || "adaptive" as const,
    primaryObjective: spec.primaryObjective || business.primaryGoal,
    optimizationProfileJson: JSON.stringify(metricStrategy),
    sourceIdsJson: JSON.stringify(sources.map((source) => source.id)),
    commitmentIdsJson: JSON.stringify(commitments.map((commitment) => commitment.id)),
    constraintIdsJson: JSON.stringify(constraints.map((constraint) => constraint.id)),
    milestoneIdsJson: JSON.stringify(milestones.map((milestone) => milestone.id)),
    legacyCampaignId: spec.legacyCampaignId || "",
    startsAt: spec.startsAt ?? createdAt,
    targetEndAt: spec.targetEndAt ?? null,
    createdAt,
    updatedAt: createdAt,
  };

  return { program, sources, commitments, constraints, milestones, metricStrategy };
}

export function assertGrowthProgramPlanningSafety(bundle: GrowthProgramBundle): true {
  const sourceIds = new Set(bundle.sources.map((source) => source.id));
  const commitmentIds = new Set(bundle.commitments.map((commitment) => commitment.id));
  const catalog = new Set(GROWTH_METRIC_CATALOG.map((metric) => metric.key));

  if (bundle.metricStrategy.optimizationObjective !== "business-outcomes") {
    throw new Error("Growth Program optimization must remain business-outcome-first.");
  }
  if (bundle.metricStrategy.primaryMetricKeys.includes("average_position")) {
    throw new Error("Average position cannot be a primary Growth Program outcome.");
  }

  for (const commitment of bundle.commitments) {
    if (!sourceIds.has(commitment.sourceId)) throw new Error(`Orphan commitment source: ${commitment.id}`);
    if (/automatic-publish|automatic-outreach|execute-connector|bypass-policy/i.test(commitment.executionPolicy)) {
      throw new Error(`Program commitment attempts to create execution authority: ${commitment.id}`);
    }
    const metrics = JSON.parse(commitment.successMetricKeysJson) as GrowthMetricKey[];
    for (const metric of metrics) {
      if (!catalog.has(metric)) throw new Error(`Unknown commitment metric: ${metric}`);
    }
  }

  for (const constraint of bundle.constraints) {
    if (!sourceIds.has(constraint.sourceId)) throw new Error(`Orphan constraint source: ${constraint.id}`);
    for (const commitmentId of JSON.parse(constraint.blocksCommitmentIdsJson) as string[]) {
      if (!commitmentIds.has(commitmentId)) throw new Error(`Constraint blocks unknown commitment: ${commitmentId}`);
    }
  }

  for (const milestone of bundle.milestones) {
    if (!sourceIds.has(milestone.sourceId)) throw new Error(`Orphan milestone source: ${milestone.id}`);
    for (const commitmentId of JSON.parse(milestone.commitmentIdsJson) as string[]) {
      if (!commitmentIds.has(commitmentId)) throw new Error(`Milestone references unknown commitment: ${commitmentId}`);
    }
  }

  return true;
}
