import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import {
  growthActions,
  managedSiteReleases,
  managedSites,
  providerConnectionChecks,
  providerConnections,
  strategyCompilerRuns,
  websiteRevisions,
} from "@/db/schema";
import { runtimeValue } from "./runtime";
import type { CanonicalEvidenceInput } from "./canonical-evidence";
import { evaluateManagedRollbackReadiness } from "./closed-loop-action";
import { loadProgramGrowthActionState } from "./program-growth-action-state";

import { wordPressCoreActionSupport } from "./wordpress-execution-contract";
import { richSemanticPurposesForAction } from "./wordpress-rich-contract";

export const CONNECTOR_FRAMEWORK_VERSION = "9.29" as const;
export const CONNECTOR_EXECUTION_BOUNDARY =
  "v9.29 discovers connector capabilities and action compatibility only. The canonical connector framework cannot execute, publish, deploy, send, approve, or roll back an action. The connector framework itself still cannot execute, publish, deploy, send, approve, or roll back. v9.31 may adapt an exact existing governed connector capability only through the separate durable workflow orchestrator after consuming an immutable v9.30 authorization snapshot.";

export type ConnectorHealthState =
  | "ready"
  | "degraded"
  | "not-configured"
  | "not-applicable"
  | "manual-only";

export type ConnectorCapabilityMode = "read" | "write" | "verify" | "rollback";

export type ConnectorCapability = {
  id: string;
  label: string;
  mode: ConnectorCapabilityMode;
  actionTypes: string[];
  description: string;
  externalEffect: boolean;
  approvalRequired: boolean;
  reversible: boolean;
};

export type ConnectorState = {
  id: string;
  label: string;
  kind: "managed-site" | "cms" | "business-profile" | "manual";
  health: ConnectorHealthState;
  configured: boolean;
  executionMode: "framework-disabled" | "manual-only";
  frameworkExecutionEnabled: false;
  capabilities: ConnectorCapability[];
  blockers: string[];
  evidence: string[];
  boundary: string;
};

export type ConnectorActionMatchState =
  | "ready"
  | "partial"
  | "not-configured"
  | "manual-only"
  | "unsupported";

export type ConnectorActionMatch = {
  actionId: string;
  actionType: string;
  connectorId: string;
  connectorLabel: string;
  capabilityIds: string[];
  state: ConnectorActionMatchState;
  frameworkExecutionEnabled: false;
  automationReady: boolean;
  blockers: string[];
  reason: string;
};

export type ConnectorDiscoveryBundle = {
  schemaVersion: 1;
  frameworkVersion: typeof CONNECTOR_FRAMEWORK_VERSION;
  runId: string;
  generatedAt: string;
  businessId: string;
  nextBestActionId: string;
  nextBestActionType: string;
  connectors: ConnectorState[];
  actionMatches: ConnectorActionMatch[];
  counts: {
    ready: number;
    degraded: number;
    notConfigured: number;
    manualOnly: number;
    directReadyMatches: number;
    partialMatches: number;
  };
  boundary: string;
};

type BusinessContext = {
  id: string;
  workspaceId: string;
  name: string;
  website: string;
};

const capability = (
  id: string,
  label: string,
  mode: ConnectorCapabilityMode,
  actionTypes: string[],
  description: string,
  options: Partial<Pick<ConnectorCapability, "externalEffect" | "approvalRequired" | "reversible">> = {},
): ConnectorCapability => ({
  id,
  label,
  mode,
  actionTypes,
  description,
  externalEffect: options.externalEffect ?? mode !== "read",
  approvalRequired: options.approvalRequired ?? mode !== "read",
  reversible: options.reversible ?? false,
});

const MANAGED_SITE_CAPABILITIES: ConnectorCapability[] = [
  capability(
    "website.revision.read",
    "Read immutable website revisions",
    "read",
    ["website.revision.read"],
    "Reads Growth OS generated immutable website revision state.",
    { externalEffect: false, approvalRequired: false, reversible: true },
  ),
  capability(
    "website.release.prepare",
    "Prepare managed-site release",
    "write",
    ["website.release.prepare"],
    "Creates a governed release candidate from an existing immutable website revision; it does not activate the public route.",
    { reversible: true },
  ),
  capability(
    "website.release.activate",
    "Activate approved managed-site release",
    "write",
    ["website.release.activate"],
    "Existing governed path can switch the stable managed route to an explicitly approved immutable release.",
    { reversible: true },
  ),
  capability(
    "website.release.rollback",
    "Rollback managed-site release",
    "rollback",
    ["website.release.rollback"],
    "Existing governed path can switch the managed route back to an earlier immutable release after safety checks.",
    { reversible: true },
  ),
];

const WORDPRESS_CAPABILITIES: ConnectorCapability[] = [
  capability(
    "website.post.draft.create",
    "Create private WordPress post draft",
    "write",
    ["website.post.draft.create"],
    "Legacy governed delivery path creates a private WordPress post draft from an approved production revision.",
    { reversible: false },
  ),
  capability(
    "website.wordpress.content.write",
    "Create or update exact WordPress content",
    "write",
    ["website.*", "search.snippet.*"],
    "v9.47 can execute a website/search action only after the current GrowthAction has been materialized into an exact WordPress page/post contract. Rich REST/meta writes require live site capability proof; existing-resource updates are precondition-fingerprinted.",
    { reversible: true },
  ),
  capability(
    "website.wordpress.capabilities.read",
    "Discover exact WordPress REST capabilities",
    "read",
    ["website.*", "search.snippet.*"],
    "Discovers this exact site's authenticated REST schema, writable custom fields, observed meta keys and media-upload permission without treating plugin names as capabilities.",
    { externalEffect: false, approvalRequired: false, reversible: false },
  ),
  capability(
    "website.wordpress.media.upload",
    "Upload rights-confirmed WordPress media",
    "write",
    ["website.*"],
    "Uploads only a rights-confirmed Website Studio image hash-locked into the approved GrowthAction and reconciles it by deterministic SHA-256-derived slug.",
    { reversible: false },
  ),
  capability(
    "website.wordpress.rest-field.write",
    "Write capability-proven WordPress REST/meta field",
    "write",
    ["website.page.update-meta", "website.page.add-canonical", "website.schema.*", "website.page.update-schema", "search.snippet.*"],
    "Writes an exact custom REST/meta field only when the authenticated WordPress REST schema proves that field/container writable for the selected resource.",
    { reversible: true },
  ),
  capability(
    "website.wordpress.content.verify",
    "Verify exact WordPress content",
    "verify",
    ["website.*", "search.snippet.*"],
    "Fresh authenticated WordPress reads compare exact approved core/meta/custom fields and media; published rich actions also receive fresh public semantic verification.",
    { externalEffect: false, approvalRequired: false, reversible: true },
  ),
  capability(
    "website.wordpress.content.rollback",
    "Restore an exact WordPress pre-change snapshot",
    "rollback",
    ["website.wordpress.rollback"],
    "A separate protected rollback action can restore the immutable pre-execution snapshot only while the live resource still matches the source execution result.",
    { reversible: false },
  ),
];

const GBP_CAPABILITIES: ConnectorCapability[] = [
  capability(
    "gbp.reviews.read",
    "Read Google Business Profile reviews",
    "read",
    ["gbp.reviews.read"],
    "Reads real reviews for the operator-selected Business Profile location.",
    { externalEffect: false, approvalRequired: false },
  ),
  capability(
    "gbp.post.publish",
    "Publish approved Business Profile local post",
    "write",
    ["gbp.post.publish"],
    "Existing governed path can publish an exact approved local-post payload to the selected Business Profile location.",
  ),
  capability(
    "gbp.review.reply.publish",
    "Publish approved review reply",
    "write",
    ["gbp.review.reply.publish"],
    "Existing governed path can publish an exact approved response to a cached real review.",
  ),
  capability(
    "gbp.review.reply.verify",
    "Verify review reply by resync",
    "verify",
    ["gbp.review.reply.publish"],
    "The review inbox can be synchronized again and compared with Google's persisted reply state.",
    { externalEffect: false, approvalRequired: false },
  ),
];

const MANUAL_CAPABILITIES: ConnectorCapability[] = [
  capability(
    "manual.handoff",
    "Human operator handoff",
    "write",
    ["*"],
    "Produces a manual implementation handoff only. Growth OS does not claim external execution.",
    { externalEffect: false, approvalRequired: true, reversible: true },
  ),
];

function matchesAction(pattern: string, actionType: string) {
  if (pattern === "*") return true;
  if (pattern.endsWith(".*")) return actionType.startsWith(pattern.slice(0, -1));
  return pattern === actionType;
}

function directCapabilities(state: ConnectorState, actionType: string) {
  return state.capabilities.filter((item) =>
    item.actionTypes.some((pattern) => matchesAction(pattern, actionType)),
  );
}

function actionMatch(
  action: { id: string; actionType: string; implementationJson?: string } | null,
  connector: ConnectorState,
  context: {
    hasWebsiteRevision: boolean;
    approvedManagedReleaseId: string;
    activeManagedReleaseId: string;
    managedReleases: Array<{
      id: string;
      websiteRevisionId: string;
      rollbackOfReleaseId: string | null;
    }>;
  },
): ConnectorActionMatch | null {
  if (!action) return null;
  const direct = directCapabilities(connector, action.actionType);
  if (connector.id === "manual-operator") {
    return {
      actionId: action.id,
      actionType: action.actionType,
      connectorId: connector.id,
      connectorLabel: connector.label,
      capabilityIds: direct.map((item) => item.id),
      state: "manual-only",
      frameworkExecutionEnabled: false,
      automationReady: false,
      blockers: ["A human must perform and verify the external change."],
      reason: "Manual handoff remains available for every canonical action, but it is not automated connector execution.",
    };
  }
  if (direct.length) {
    if (
      connector.id === "growth-os-managed-site" &&
      action.actionType === "website.release.activate"
    ) {
      let releaseId = "";
      try {
        const implementation = JSON.parse(action.implementationJson || "{}") as Record<string, unknown>;
        releaseId = String(implementation.releaseId || "");
      } catch {
        releaseId = "";
      }
      if (!releaseId || releaseId !== context.approvedManagedReleaseId) {
        return {
          actionId: action.id,
          actionType: action.actionType,
          connectorId: connector.id,
          connectorLabel: connector.label,
          capabilityIds: direct.map((item) => item.id),
          state: "partial",
          frameworkExecutionEnabled: false,
          automationReady: false,
          blockers: [
            !releaseId
              ? "The GrowthAction does not lock an exact managed-site releaseId."
              : "The release locked by the GrowthAction is no longer the current approved managed-site release.",
          ],
          reason:
            "Managed-site activation is executable only while the exact hash-locked immutable release remains approved.",
        };
      }
    }
    if (
      connector.id === "growth-os-managed-site" &&
      action.actionType === "website.release.rollback"
    ) {
      let implementation: Record<string, unknown> = {};
      try {
        implementation = JSON.parse(
          action.implementationJson || "{}",
        ) as Record<string, unknown>;
      } catch {
        implementation = {};
      }
      const readiness = evaluateManagedRollbackReadiness({
        implementation,
        activeReleaseId: context.activeManagedReleaseId,
        releases: context.managedReleases,
      });
      if (!readiness.ready) {
        return {
          actionId: action.id,
          actionType: action.actionType,
          connectorId: connector.id,
          connectorLabel: connector.label,
          capabilityIds: direct.map((item) => item.id),
          state: "partial",
          frameworkExecutionEnabled: false,
          automationReady: false,
          blockers: [readiness.blocker],
          reason:
            "Managed-site rollback is executable only while the exact locked source/target release contract remains current in this business release history.",
        };
      }
    }
    if (connector.id === "wordpress" && action.actionType !== "website.post.draft.create") {
      const semanticSupport = wordPressCoreActionSupport(action.actionType);
      const richPurposes = richSemanticPurposesForAction(action.actionType);
      let implementation: Record<string, unknown> = {};
      try {
        implementation = JSON.parse(action.implementationJson || "{}") as Record<string, unknown>;
      } catch {
        implementation = {};
      }
      const kind = String(implementation.kind || "");
      const mode = String(implementation.mode || "");
      const mapping = implementation.semanticMapping && typeof implementation.semanticMapping === "object" && !Array.isArray(implementation.semanticMapping) ? implementation.semanticMapping as Record<string, unknown> : {};
      const richPrepared = kind === "wordpress-content-mutation" && ["create", "update"].includes(mode) && String(implementation.canonicalActionType || "") === action.actionType && richPurposes.includes(String(mapping.purpose || "") as never);
      if (!semanticSupport.supported && !richPrepared) {
        return {
          actionId: action.id, actionType: action.actionType, connectorId: connector.id, connectorLabel: connector.label,
          capabilityIds: direct.map((item) => item.id), state: connector.health === "not-configured" ? "not-configured" : richPurposes.length ? "partial" : "unsupported",
          frameworkExecutionEnabled: false, automationReady: false, blockers: [...connector.blockers, richPurposes.length ? "Prepare an exact capability-proven REST/meta semantic mapping for this Growth Action before authorization." : semanticSupport.reason],
          reason: richPurposes.length ? "This action has a governed rich-WordPress path, but connector readiness is withheld until the exact site field and semantic verification contract are locked into the GrowthAction." : "WordPress core does not claim this canonical action. A specific CMS/theme/plugin/technical capability must exist before execution can be authorized.",
        };
      }
      const prepared =
        (kind === "wordpress-content-mutation" && ["create", "update"].includes(mode)) ||
        (kind === "wordpress-content-rollback" && mode === "rollback");
      if (!prepared) {
        return {
          actionId: action.id,
          actionType: action.actionType,
          connectorId: connector.id,
          connectorLabel: connector.label,
          capabilityIds: direct.map((item) => item.id),
          state: connector.health === "not-configured" ? "not-configured" : "partial",
          frameworkExecutionEnabled: false,
          automationReady: false,
          blockers: [
            ...connector.blockers,
            "Materialize the current GrowthAction into an exact WordPress page/post payload before policy authorization. Generic website intent is not executable by itself.",
          ],
          reason:
            "WordPress can execute this semantic action only after the exact resource, fields, precondition fingerprint and rollback boundary are hash-locked into the GrowthAction contract.",
        };
      }
    }
    const healthState: ConnectorActionMatchState =
      connector.health === "ready"
        ? "ready"
        : connector.health === "not-configured"
          ? "not-configured"
          : "partial";
    return {
      actionId: action.id,
      actionType: action.actionType,
      connectorId: connector.id,
      connectorLabel: connector.label,
      capabilityIds: direct.map((item) => item.id),
      state: healthState,
      frameworkExecutionEnabled: false,
      automationReady: healthState === "ready",
      blockers: [...connector.blockers],
      reason:
        healthState === "ready"
          ? "The existing environment exposes a directly matching governed capability. v9.29 discovery still performs no side effect; a later durable workflow may consume this match only after deterministic policy authorization."
          : "The connector declares a matching capability but its current health/prerequisites do not make it execution-ready.",
    };
  }
  if (
    connector.id === "growth-os-managed-site" &&
    (action.actionType.startsWith("website.") || action.actionType.startsWith("search.snippet."))
  ) {
    const blockers = [
      "The managed-site connector can deploy immutable revisions, but it cannot itself perform this page/technical edit.",
      "A new immutable revision containing the approved change must be generated and reviewed first.",
      "v9.29 framework execution remains disabled.",
    ];
    if (!context.hasWebsiteRevision) blockers.unshift("No immutable website revision exists for this business yet.");
    return {
      actionId: action.id,
      actionType: action.actionType,
      connectorId: connector.id,
      connectorLabel: connector.label,
      capabilityIds: ["website.release.prepare", "website.release.activate", "website.release.rollback"],
      state: "partial",
      frameworkExecutionEnabled: false,
      automationReady: false,
      blockers,
      reason:
        "Growth OS Managed Sites can become the delivery environment after a revised immutable artifact exists; it is not a direct editor for this action type.",
    };
  }
  return {
    actionId: action.id,
    actionType: action.actionType,
    connectorId: connector.id,
    connectorLabel: connector.label,
    capabilityIds: [],
    state: connector.health === "not-configured" ? "not-configured" : "unsupported",
    frameworkExecutionEnabled: false,
    automationReady: false,
    blockers: connector.blockers,
    reason: "This connector does not declare a direct capability for the current canonical action type.",
  };
}

export async function discoverConnectorCapabilities(input: {
  workspaceId: string;
  business: BusinessContext;
  generatedAt?: string;
}): Promise<ConnectorDiscoveryBundle> {
  const db = getDb();
  const generatedAt = input.generatedAt || new Date().toISOString();
  const [latestRevision, managedSite, wordpressCheck, wordpressConnection, gbpConnection, latestStrategyRun] =
    await Promise.all([
      db.query.websiteRevisions.findFirst({
        where: eq(websiteRevisions.businessId, input.business.id),
        orderBy: [desc(websiteRevisions.createdAt)],
      }),
      db.query.managedSites.findFirst({
        where: eq(managedSites.businessId, input.business.id),
      }),
      db.query.providerConnectionChecks.findFirst({
        where: and(
          eq(providerConnectionChecks.workspaceId, input.workspaceId),
          eq(providerConnectionChecks.providerId, "wordpress"),
        ),
        orderBy: [desc(providerConnectionChecks.checkedAt)],
      }),
      db.query.providerConnections.findFirst({
        where: and(
          eq(providerConnections.workspaceId, input.workspaceId),
          eq(providerConnections.businessId, input.business.id),
          eq(providerConnections.providerId, "wordpress"),
        ),
      }),
      db.query.providerConnections.findFirst({
        where: and(
          eq(providerConnections.workspaceId, input.workspaceId),
          eq(providerConnections.businessId, input.business.id),
          eq(providerConnections.providerId, "business-profile"),
        ),
      }),
      db.query.strategyCompilerRuns.findFirst({
        where: eq(strategyCompilerRuns.businessId, input.business.id),
        orderBy: [desc(strategyCompilerRuns.updatedAt)],
      }),
    ]);

  const programActionState = await loadProgramGrowthActionState({
    workspaceId: input.workspaceId,
    businessId: input.business.id,
    generatedAt,
  });
  const selectedActionId = programActionState.bundle
    ? (programActionState.state === "compiled" ? programActionState.bridge?.current?.actionId || "" : "")
    : (latestStrategyRun?.nextBestActionId || "");
  const latestAction = selectedActionId
    ? await db.query.growthActions.findFirst({
        where: and(
          eq(growthActions.id, selectedActionId),
          eq(growthActions.businessId, input.business.id),
        ),
      })
    : null;

  const managedReleaseHistory = managedSite
    ? await db
        .select()
        .from(managedSiteReleases)
        .where(eq(managedSiteReleases.managedSiteId, managedSite.id))
    : [];
  const latestManagedRelease = [...managedReleaseHistory].sort(
    (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt),
  )[0] || null;

  const wordpressRuntimeConfigured = Boolean(
    runtimeValue("WORDPRESS_URL") &&
      runtimeValue("WORDPRESS_USERNAME") &&
      runtimeValue("WORDPRESS_APPLICATION_PASSWORD"),
  );
  const wordpressBusinessConfigured = Boolean(
    wordpressConnection?.status === "connected" &&
      wordpressConnection.externalLocationName &&
      wordpressConnection.externalAccountId &&
      wordpressConnection.accessTokenEncrypted,
  );
  const wordpressConfigured = wordpressBusinessConfigured || wordpressRuntimeConfigured;
  const wordpressReady = wordpressBusinessConfigured || (wordpressRuntimeConfigured && wordpressCheck?.status === "connected");
  const gbpReady = Boolean(
    gbpConnection?.status === "connected" && gbpConnection.externalLocationName,
  );

  const connectors: ConnectorState[] = [
    {
      id: "growth-os-managed-site",
      label: "Growth OS Managed Site",
      kind: "managed-site",
      health: latestRevision ? "ready" : "degraded",
      configured: true,
      executionMode: "framework-disabled",
      frameworkExecutionEnabled: false,
      capabilities: MANAGED_SITE_CAPABILITIES,
      blockers: latestRevision
        ? []
        : ["Generate an immutable Growth OS website revision before release preparation is possible."],
      evidence: [
        `Latest immutable revision: ${latestRevision ? `available (${latestRevision.id})` : "missing"}.`,
        `Managed site: ${managedSite ? `present (${managedSite.status})` : "not created yet; the existing governed release path can create it during preparation"}.`,
        `Latest release: ${latestManagedRelease ? `${latestManagedRelease.status} (#${latestManagedRelease.releaseNumber})` : "none"}.`,
      ],
      boundary:
        "This connector represents the existing immutable Growth OS managed-site release path. It does not edit arbitrary external websites and v9.29 cannot invoke prepare/activate/rollback through the canonical connector framework.",
    },
    {
      id: "wordpress",
      label: "WordPress REST",
      kind: "cms",
      health: wordpressReady ? "ready" : wordpressConfigured ? "degraded" : "not-configured",
      configured: wordpressConfigured,
      executionMode: "framework-disabled",
      frameworkExecutionEnabled: false,
      capabilities: WORDPRESS_CAPABILITIES,
      blockers: wordpressReady
        ? []
        : wordpressConfigured
          ? ["The available WordPress credential path is not currently verified ready for this business."]
          : ["Connect this managed business to WordPress with a revocable Application Password, or configure the legacy runtime fallback."],
      evidence: [
        wordpressBusinessConfigured
          ? `Business-scoped WordPress connection: ${wordpressConnection?.externalLocationLabel || wordpressConnection?.externalLocationName || "connected"}.`
          : wordpressRuntimeConfigured
            ? "Legacy server-side WordPress runtime credential set is present."
            : "No WordPress credential set is available.",
        wordpressBusinessConfigured
          ? `Business connection state: ${wordpressConnection?.status}; updated ${wordpressConnection?.updatedAt}.`
          : wordpressCheck
            ? `Latest legacy WordPress connection check: ${wordpressCheck.status} at ${wordpressCheck.checkedAt}.`
            : "No legacy WordPress connection check has been recorded.",
      ],
      boundary:
        "v9.46 broad WordPress writes are considered direct capabilities only after the current GrowthAction locks an exact WordPress content-mutation/rollback contract. Connector discovery itself still performs no side effect.",
    },
    {
      id: "google-business-profile",
      label: "Google Business Profile",
      kind: "business-profile",
      health: gbpReady ? "ready" : gbpConnection ? "degraded" : "not-configured",
      configured: Boolean(gbpConnection),
      executionMode: "framework-disabled",
      frameworkExecutionEnabled: false,
      capabilities: GBP_CAPABILITIES,
      blockers: gbpReady
        ? []
        : gbpConnection
          ? ["Complete or repair the per-business OAuth/location connection before provider actions are usable."]
          : ["Connect and select the exact Google Business Profile location for this business."],
      evidence: [
        gbpConnection
          ? `Connection state: ${gbpConnection.status}; selected location: ${gbpConnection.externalLocationLabel || gbpConnection.externalLocationName || "none"}.`
          : "No per-business Google Business Profile connection exists.",
      ],
      boundary:
        "The existing GBP paths already require explicit approval and exact payloads. v9.29 only declares capabilities and health; it cannot publish a post or review reply through the canonical framework.",
    },
    {
      id: "manual-operator",
      label: "Human operator",
      kind: "manual",
      health: "manual-only",
      configured: true,
      executionMode: "manual-only",
      frameworkExecutionEnabled: false,
      capabilities: MANUAL_CAPABILITIES,
      blockers: ["External work and verification remain human-operated."],
      evidence: ["Manual implementation handoff is always available without claiming automated execution."],
      boundary:
        "Manual handoff is a fallback, not an automated connector. Completion must be explicitly recorded and later verified from fresh evidence.",
    },
  ];

  const action = latestAction
    ? { id: latestAction.id, actionType: latestAction.actionType, implementationJson: latestAction.implementationJson }
    : null;
  const actionMatches = connectors
    .map((connector) =>
      actionMatch(action, connector, {
        hasWebsiteRevision: Boolean(latestRevision),
        approvedManagedReleaseId: latestManagedRelease?.status === "approved" ? latestManagedRelease.id : "",
        activeManagedReleaseId: managedSite?.activeReleaseId || "",
        managedReleases: managedReleaseHistory.map((release) => ({
          id: release.id,
          websiteRevisionId: release.websiteRevisionId,
          rollbackOfReleaseId: release.rollbackOfReleaseId,
        })),
      }),
    )
    .filter((item): item is ConnectorActionMatch => Boolean(item));

  const counts = {
    ready: connectors.filter((item) => item.health === "ready").length,
    degraded: connectors.filter((item) => item.health === "degraded").length,
    notConfigured: connectors.filter((item) => item.health === "not-configured").length,
    manualOnly: connectors.filter((item) => item.health === "manual-only").length,
    directReadyMatches: actionMatches.filter((item) => item.state === "ready").length,
    partialMatches: actionMatches.filter((item) => item.state === "partial").length,
  };

  return {
    schemaVersion: 1,
    frameworkVersion: CONNECTOR_FRAMEWORK_VERSION,
    runId: `connector_${crypto.randomUUID()}`,
    generatedAt,
    businessId: input.business.id,
    nextBestActionId: latestAction?.id || "",
    nextBestActionType: latestAction?.actionType || "",
    connectors,
    actionMatches,
    counts,
    boundary: programActionState.bundle
      ? `${CONNECTOR_EXECUTION_BOUNDARY} Active Growth Program scope is authoritative: connector matching is exposed only for the exact action with a current Program → GrowthAction compilation receipt.`
      : CONNECTOR_EXECUTION_BOUNDARY,
  };
}

export function connectorCapabilityClaims(
  bundle: ConnectorDiscoveryBundle,
): CanonicalEvidenceInput[] {
  const baseScope = { runId: bundle.runId, frameworkVersion: bundle.frameworkVersion };
  const claims: CanonicalEvidenceInput[] = bundle.connectors.map((connector) => ({
    field: "connector.state",
    value: connector,
    provenance: "calculated",
    qualityState: "supported",
    provider: "growth-os-connector-framework",
    observedAt: bundle.generatedAt,
    scope: { ...baseScope, connectorId: connector.id },
    note: connector.boundary,
  }));
  for (const match of bundle.actionMatches) {
    claims.push({
      field: "connector.action.match",
      value: match,
      provenance: "calculated",
      qualityState: "supported",
      provider: "growth-os-connector-framework",
      observedAt: bundle.generatedAt,
      scope: {
        ...baseScope,
        actionId: match.actionId,
        actionType: match.actionType,
        connectorId: match.connectorId,
      },
      note: match.reason,
    });
  }
  claims.push({
    field: "connector.discovery.run",
    value: {
      runId: bundle.runId,
      frameworkVersion: bundle.frameworkVersion,
      nextBestActionId: bundle.nextBestActionId,
      nextBestActionType: bundle.nextBestActionType,
      counts: bundle.counts,
      connectorIds: bundle.connectors.map((item) => item.id),
      boundary: bundle.boundary,
    },
    provenance: "calculated",
    qualityState: "supported",
    provider: "growth-os-connector-framework",
    observedAt: bundle.generatedAt,
    scope: baseScope,
    note: bundle.boundary,
  });
  return claims;
}
