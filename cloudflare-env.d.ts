/// <reference types="@cloudflare/workers-types" />

declare namespace Cloudflare {
  interface Env {
    DB: D1Database;
    BUCKET: R2Bucket;
    EXECUTION_QUEUE?: Queue<import("./lib/cloudflare-orchestration").ExecutionDispatchEnvelope>;
    GROWTH_ACTION_WORKFLOW?: Workflow<import("./lib/cloudflare-orchestration").ExecutionDispatchEnvelope>;
    BUSINESS_COORDINATOR?: DurableObjectNamespace;
  }
}
