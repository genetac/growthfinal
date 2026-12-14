/** Shape of the generated Atlas graph (lib/atlas.generated.ts). */

export type AtlasNodeKind = 'capability' | 'pack' | 'core-module' | 'connection' | 'provider' | 'journey' | 'skill' | 'design';
export type AtlasStatus = 'kit' | 'pack' | 'partial' | 'service' | 'none';
export type AtlasSupport = { status: string; note: string };
export type AtlasEdgeKind =
  | 'requires' | 'needs-unless-existing' | 'included' | 'recommends' | 'conditional'
  | 'built-from' | 'depends-on' | 'needs-connection' | 'uses-provider' | 'binding'
  | 'journey-step' | 'skill-for';

type NodeBase = { id: string; key: string; kind: AtlasNodeKind; title: string; summary: string };

/** Internal-only facts. `clientView` removes this object before anything reaches a customer. */
export type AtlasAdminFacts = { sourcePaths?: string[]; notes?: string[]; endpoint?: string; permission?: string; sha256?: string };

export type AtlasCapability = NodeBase & {
  kind: 'capability';
  group: string;
  status: AtlasStatus;
  presence: string;
  delivery: 'client-kit' | 'integration-project' | 'managed-service' | 'engine';
  price: number | null;
  bestFor: string[];
  unit: string;
  beyondUnit: string;
  inputs: string[];
  checks: string[];
  completeWhen: string[];
  exclusions: string;
  remaining: string[];
  kitNote: string;
  acceptance: string;
  runtime: { node: string; php: string };
  gate: { deferred: boolean; presetRequired: boolean; providerEvidence: boolean; quoteGate: string };
  admin: AtlasAdminFacts;
};

export type AtlasPack = NodeBase & {
  kind: 'pack';
  version: string;
  group: string;
  story: { headline: string; plain: string; benefit: string; example: string; steps: string[]; question: string };
  adminLabel: string;
  publicLabel: string | null;
  scheduled: boolean;
  webhook: boolean;
  dataClasses: string[];
  support: { node: AtlasSupport; php: AtlasSupport };
  admin: AtlasAdminFacts;
};

export type AtlasCoreModule = NodeBase & {
  kind: 'core-module';
  core: boolean;
  restaurantOnly: boolean;
  menu: string | null;
  support: { node: AtlasSupport; php: AtlasSupport };
  admin: AtlasAdminFacts;
};

export type AtlasConnection = NodeBase & { kind: 'connection' };
export type AtlasProvider = NodeBase & { kind: 'provider'; status: string; cost: string; checkedAt: string; docs: string; pricing: string };
export type AtlasJourney = NodeBase & { kind: 'journey'; trigger: string; result: string; metric: string; goals: string[]; signals: string[] };
export type AtlasSkill = NodeBase & { kind: 'skill'; category: string; humanApprovalRequired: boolean };
export type AtlasDesign = NodeBase & { kind: 'design'; accent: string; background: string };

export type AtlasNode = AtlasCapability | AtlasPack | AtlasCoreModule | AtlasConnection | AtlasProvider | AtlasJourney | AtlasSkill | AtlasDesign;

export type AtlasEdge = {
  from: string;
  to: string;
  kind: AtlasEdgeKind;
  when?: string;
  reason?: string;
  partial?: boolean;
  order?: number;
  implementation?: string;
};

export type AtlasGraph = {
  schema: 'growth-atlas/1';
  sourceDigest: string;
  groups: { id: string; title: string }[];
  packGroups: { id: string; title: string }[];
  presets: { id: string; label: string; capabilities: string[] }[];
  coreModules: string[];
  counts: { nodes: Record<string, number>; edges: Record<string, number> };
  nodes: AtlasNode[];
  edges: AtlasEdge[];
};
