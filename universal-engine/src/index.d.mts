import type { Server } from "node:http";
import type { Buffer } from "node:buffer";
export type JSONValue =
  | null
  | boolean
  | number
  | string
  | JSONValue[]
  | { [key: string]: JSONValue | undefined };
export interface Ref {
  type: string;
  id: string;
}
export interface Grant {
  actions: string[];
  businesses: "all" | string[];
}
export interface Session {
  tenant: string;
  actor: string;
  tokenId: string;
  grants: Grant;
  expiresAt: number;
}
export interface DomainRecords {
  business: {
    name: string;
    location: string;
    identityConfirmed: boolean;
    identitySource: string;
    website?: string;
  };
  contact: {
    name: string;
    purpose: "service" | "recruitment" | "supplier";
    email?: string;
    phone?: string;
    marketingConsent?: boolean;
  };
  website: {
    url: string;
    title: string;
    owner: Ref;
    configuration?: Record<string, JSONValue>;
  };
  intake: { contact: Ref; request: string; requestedAt: number };
  document: {
    title: string;
    text: string;
    source: string;
    classification: "client" | "research" | "generated";
  };
  evidence: {
    subject: Ref;
    source: string;
    sourceUrl?: string;
    observedAt: number;
    validUntil: number;
    classification:
      "measured" | "manual" | "provider" | "estimated" | "generated";
    value: string | number | boolean | null;
    unit: string;
    method: string;
  };
  proposal: {
    title: string;
    subject: Ref;
    evidence: Ref[];
    recommendation: string;
  };
}
export interface Entity<T = Record<string, JSONValue>> {
  tenant: string;
  business: string;
  type: string;
  id: string;
  revision: number;
  updatedAt: number;
  data: T;
  deleted?: boolean;
}
export interface Page<T> {
  items: T[];
  next: string | null;
}
export interface Receipt {
  id: string;
  revision?: number;
  type?: string;
  state?: string;
  status?: string;
}
export interface Codec {
  seal(scope: string, value: unknown): string;
  open(scope: string, value: string): unknown;
  sign(value: unknown): string;
  verify(value: unknown, signature: string): boolean;
}
export function codec(key: Buffer): Codec;
export function digest(value: unknown): string;
export function id(value: unknown, name?: string): string;
export class EngineError extends Error {
  code: string;
  status: number;
  constructor(code: string, message?: string, status?: number);
}
export class SQLiteDriver {
  kind: "sqlite";
  constructor(path?: string);
  migrate(): Promise<void>;
  close(): Promise<void>;
}
export class PostgresDriver {
  kind: "postgresql";
  constructor(pool: unknown);
  migrate(): Promise<void>;
  validateRole(): Promise<void>;
  close(): Promise<void>;
}
export class Store {
  codec: Codec;
  driver: SQLiteDriver | PostgresDriver;
  constructor(
    driver: SQLiteDriver | PostgresDriver,
    codec: Codec,
    options?: { clock?: () => number },
  );
  initialize(): Promise<void>;
  bootstrap(tenant: string, name: string): Promise<void>;
  now(): number;
  get(
    tenant: string,
    business: string,
    type: string,
    id: string,
    options?: { includeDeleted?: boolean },
  ): Promise<Entity | null>;
  list(
    tenant: string,
    business: string,
    type: string,
    options?: { limit?: number; after?: string },
  ): Promise<Page<Entity>>;
  close(): Promise<void>;
}
export class Security {
  constructor(store: Store);
  issue(
    input: { tenant: string; actor: string; grant: Grant; expiresAt: number },
    parent?: Session | null,
  ): Promise<{ token: string; tokenId: string; expiresAt: number }>;
  authenticate(
    token: string,
    operation?: string,
    business?: string,
  ): Promise<Session>;
  revoke(token: string, tokenId: string): Promise<{ revoked: boolean }>;
}
export class Engine {
  store: Store;
  security: Security;
  constructor(store: Store, options?: Record<string, unknown>);
  create<T extends keyof DomainRecords>(
    token: string,
    business: string,
    key: string,
    input: { type: T; id: string; data: DomainRecords[T] },
  ): Promise<Receipt>;
  update<T extends keyof DomainRecords>(
    token: string,
    business: string,
    key: string,
    input: { type: T; id: string; expected: number; data: DomainRecords[T] },
  ): Promise<Receipt>;
  get<T extends keyof DomainRecords>(
    token: string,
    business: string,
    type: T,
    id: string,
  ): Promise<Entity<DomainRecords[T]>>;
  list<T extends keyof DomainRecords>(
    token: string,
    business: string,
    type: T,
    options?: { limit?: number; after?: string },
  ): Promise<Page<Entity<DomainRecords[T]>>>;
  relate(
    token: string,
    business: string,
    key: string,
    input: { id: string; source: Ref; target: Ref; relation: string },
  ): Promise<Receipt>;
  exportBusiness(token: string, business: string): Promise<unknown>;
  audit(
    token: string,
    business: string,
    options?: { limit?: number; after?: number },
  ): Promise<unknown>;
}
export interface Transition {
  name: string;
  from: string;
  to: string;
  requireEvidence: boolean;
}
export class Workflows {
  constructor(engine: Engine);
  define(
    token: string,
    business: string,
    key: string,
    input: {
      id: string;
      states: string[];
      initial: string;
      transitions: Transition[];
    },
  ): Promise<Receipt>;
  start(
    token: string,
    business: string,
    key: string,
    input: { id: string; definition: string; subject: Ref },
  ): Promise<Receipt>;
  propose(
    token: string,
    business: string,
    key: string,
    input: {
      id: string;
      run: string;
      expected: number;
      action: string;
      evidence?: Ref[];
    },
  ): Promise<Receipt>;
  approve(
    token: string,
    business: string,
    key: string,
    input: { id: string; expected: number },
  ): Promise<Receipt>;
  execute(
    token: string,
    business: string,
    key: string,
    input: { id: string; expected: number },
  ): Promise<Receipt>;
}
export class Care {
  constructor(engine: Engine);
  define(
    token: string,
    business: string,
    key: string,
    input: {
      id: string;
      subject: Ref;
      operator: "eq" | "ne" | "gt" | "gte" | "lt" | "contains";
      expected: string | boolean | number;
      unit: string;
      intervalMs: number;
      maxAgeMs: number;
      owner: string;
    },
  ): Promise<Receipt>;
  observe(
    token: string,
    business: string,
    key: string,
    input: { id: string; check: string; evidence?: string },
  ): Promise<
    Receipt & {
      result: "passed" | "failed" | "unknown";
      finding: string | null;
    }
  >;
  status(
    token: string,
    business: string,
    check: string,
  ): Promise<{
    status: "passed" | "failed" | "unknown";
    reason: string | null;
    check: string;
    owner: string;
    nextDue: number;
  }>;
  close(
    token: string,
    business: string,
    key: string,
    input: {
      finding: string;
      expected: number;
      change: string;
      observation: string;
    },
  ): Promise<Receipt>;
  schedule(
    token: string,
    business: string,
    key: string,
    input: { check: string },
  ): Promise<unknown>;
}
export class Assets {
  constructor(engine: Engine, objects: LocalObjects | R2Objects);
  put(
    token: string,
    business: string,
    key: string,
    input: { id: string; name: string; contentType: string; bytes: Buffer },
  ): Promise<Receipt>;
  get(
    token: string,
    business: string,
    id: string,
  ): Promise<{ bytes: Buffer; contentType: string; name: string }>;
}
export class LocalObjects {
  constructor(directory: string);
  health(): Promise<unknown>;
  put(key: string, body: Buffer): Promise<unknown>;
  get(key: string): Promise<Buffer>;
  delete(key: string): Promise<unknown>;
}
export class R2Objects {
  constructor(options: Record<string, unknown>);
  health(): Promise<unknown>;
  put(key: string, body: Buffer): Promise<unknown>;
  get(key: string): Promise<Buffer>;
  delete(key: string): Promise<unknown>;
}
export class ScopedCache {
  constructor(options?: { maxEntries?: number; clock?: () => number });
  set(
    tenant: string,
    business: string,
    namespace: string,
    key: string,
    value: unknown,
    ttlMs: number,
  ): void;
  get(
    tenant: string,
    business: string,
    namespace: string,
    key: string,
  ): unknown;
  invalidate(tenant: string, business: string): void;
}
export class Intelligence {
  constructor(engine: Engine, options?: Record<string, unknown>);
  context(
    token: string,
    business: string,
    input: { query: string; limit?: number; maxRecords?: number },
  ): Promise<unknown>;
  prompt(
    token: string,
    business: string,
    key: string,
    input: { id: string; template: string; variables: string[] },
  ): Promise<Receipt>;
  budget(
    token: string,
    business: string,
    key: string,
    input: { id: string; maxCalls: number },
  ): Promise<Receipt>;
  run(
    token: string,
    business: string,
    key: string,
    input: {
      id: string;
      model: string;
      prompt: string;
      values: Record<string, string>;
      query: string;
      budget: string;
    },
  ): Promise<unknown>;
}
export class ErasureJournal {
  constructor(path: string, codec: Codec);
  entries(): unknown[];
  export(): unknown;
}
export class Maintenance {
  constructor(
    engine: Engine,
    options?: { journal?: ErasureJournal; objects?: LocalObjects | R2Objects },
  );
  backup(token: string): Promise<unknown>;
  freeze(token: string, key: string): Promise<unknown>;
  restore(
    store: Store,
    archive: unknown,
    journal: unknown,
    options: { minimumJournalSequence: number; stage?: boolean },
  ): Promise<unknown>;
  activate(
    token: string,
    key: string,
    input: { reviewer: string; evidence: string },
  ): Promise<unknown>;
}
export class Integrations {
  constructor(engine: Engine, options?: Record<string, unknown>);
  catalog(): unknown[];
}
export class Catalog {
  constructor(engine: Engine);
  describe(): unknown;
}
export class Telemetry {
  constructor(options?: Record<string, unknown>);
  snapshot(): unknown;
}
export function createService(options: Record<string, unknown>): Server;
export function calculate(id: string, inputs: unknown): unknown;
export function evaluateReadiness(input?: Record<string, unknown>): {
  ready: boolean;
  failures: string[];
  approval: string;
};

export class Applications {
  constructor(
    engine: Engine,
    integrations: Integrations,
    options?: { primaryResourceId?: string },
  );
  createRecord<T extends keyof DomainRecords>(
    token: string,
    business: string,
    binding: string,
    key: string,
    input: { type: T; id: string; data: DomainRecords[T] },
  ): Promise<Receipt>;
  readRecord<T extends keyof DomainRecords>(
    token: string,
    business: string,
    binding: string,
    type: T,
    id: string,
  ): Promise<Entity<DomainRecords[T]>>;
  putAsset(
    token: string,
    business: string,
    binding: string,
    key: string,
    input: { id: string; name: string; contentType: string; bytes: Buffer },
  ): Promise<Receipt>;
  getAsset(
    token: string,
    business: string,
    binding: string,
    id: string,
  ): Promise<{ bytes: Buffer; contentType: string; name: string }>;
}

export function fail(code: string, message?: string, status?: number): never;
export function str(value: unknown, name?: string, max?: number): string;
export function int(
  value: unknown,
  name?: string,
  min?: number,
  max?: number,
): number;
export function json(value: unknown, max?: number): string;
export function canonical(value: unknown): string;
export function fields(
  value: unknown,
  allowed: string[],
  required?: string[],
): unknown;
export function uid(): string;
export function timestamp(value: unknown): number;
export function ref(type: string, id: string): Ref;
export function scopeOf(
  tenant: string,
  business: string,
  type: string,
  id: string,
): string;
export function httpsUrl(value: string): URL;
export function safeError(error: unknown): { code: string; message: string };
export function allows(grants: string[], operation: string): boolean;
export class SecretVault {
  constructor(store: Store);
  put(
    session: Session,
    key: string,
    id: string,
    value: string,
  ): Promise<Receipt>;
  resolve(tenant: string, id: string): Promise<string>;
}
export interface Job {
  tenant: string;
  business: string;
  id: string;
  kind: string;
  data: Record<string, JSONValue>;
  attempt: number;
  fence: number;
  worker: string;
  leaseUntil: number;
}
export class Worker {
  constructor(
    store: Store,
    options: {
      tenant: string;
      id: string;
      handlers: Record<string, (job: Job) => Promise<unknown>>;
      maxAttempts?: number;
      leaseMs?: number;
    },
  );
  once(): Promise<{ id: string; state: string } | null>;
}
export class NetworkPolicy {
  constructor(options?: {
    allowHosts?: string[];
    allowLoopbackForTests?: boolean;
    timeoutMs?: number;
    maxBytes?: number;
  });
  send(
    url: string,
    request?: {
      method?: string;
      headers?: Record<string, string>;
      body?: Buffer | null;
    },
  ): Promise<{
    status: number;
    headers: Record<string, string | string[] | undefined>;
    body: Buffer;
  }>;
  resolve(url: string | URL): Promise<unknown>;
}
export function publicAddress(address: string): boolean;
export function encodePath(value: string): string;
export function signS3(options: {
  method: string;
  url: string;
  body?: Buffer;
  accessKeyId: string;
  secretAccessKey: string;
  region?: string;
  date?: Date;
  headers?: Record<string, string>;
}): {
  headers: Record<string, string>;
  canonicalRequest: string;
  stringToSign: string;
  signature: string;
};
export class Notifications {
  constructor(
    engine: Engine,
    options: {
      targets?: Record<string, { url: string; signingSecret: string }>;
      network?: NetworkPolicy;
    },
  );
  queue(
    token: string,
    business: string,
    key: string,
    input: { id: string; target: string; finding: string },
  ): Promise<Receipt>;
  deliver(job: Job): Promise<unknown>;
  acknowledge(
    token: string,
    business: string,
    key: string,
    input: { id: string; delivery: string },
  ): Promise<Receipt>;
}
export class HTTPChecks {
  constructor(engine: Engine, care: Care, network: NetworkPolicy);
  collect(
    token: string,
    business: string,
    key: string,
    input: { website: string; check: string; validForMs?: number },
  ): Promise<Receipt>;
}
export class Schemas {
  register(
    type: string,
    definition: {
      properties: Record<string, (value: unknown) => unknown>;
      required: string[];
      publicWrite?: boolean;
    },
  ): this;
  validate(
    type: string,
    data: Record<string, JSONValue>,
    options?: { publicWrite?: boolean },
  ): Record<string, JSONValue>;
  list(): unknown[];
}
export function businessSchemas(): Schemas;
export const conditions: Record<string, (a: unknown, b: unknown) => boolean>;
export function queryRows(
  rows: Entity[],
  query?: { filters?: { field: string; operator: string; value: JSONValue }[] },
): Entity[];
export function jsonModelAdapter(options: {
  endpoint: string;
  apiKey: string;
  model: string;
  network?: NetworkPolicy;
}): (input: Record<string, unknown>) => Promise<unknown>;
export function usageReport(
  engine: Engine,
  token: string,
  business: string,
  options?: { maxRecords?: number },
): Promise<unknown>;
export const calculationRegistry: Readonly<
  Record<
    string,
    {
      id: string;
      version: number;
      name: string;
      calculate: (input: unknown) => unknown;
    }
  >
>;
export const REQUIRED_GATES: readonly string[];
export const TABLES: Readonly<Record<string, readonly string[]>>;
export interface Runtime {
  directory: string;
  config: Record<string, unknown>;
  store: Store;
  engine: Engine;
  workflows: Workflows;
  care: Care;
  assets: Assets;
  objects: LocalObjects;
  maintenance: Maintenance;
  integrations: Integrations;
  applications: Applications;
  intelligence: Intelligence;
  catalog: Catalog;
  telemetry: Telemetry;
  close: () => Promise<void>;
}
export function openRuntime(
  directory: string,
  options?: { migrate?: boolean },
): Promise<Runtime>;
export function initializeDirectory(
  directory: string,
  options?: { tenant?: string; owner?: string },
): Promise<{ directory: string; tokenFile: string; expiresAt: number }>;
export function privateRead(path: string): Promise<string>;
