import {
  PUBLIC_API_ENGINE_VERSION,
  PUBLIC_API_SCOPES,
  PUBLIC_API_VERSION,
  PUBLIC_WEBHOOK_EVENT_TYPES,
} from "./public-api-contract";

const errorResponse = {
  description: "Structured Growth OS API error",
  content: {
    "application/json": {
      schema: {
        type: "object",
        required: ["error"],
        properties: {
          error: {
            type: "object",
            required: ["code", "message", "request_id"],
            properties: {
              code: { type: "string" },
              message: { type: "string" },
              request_id: { type: "string" },
            },
          },
        },
      },
    },
  },
};

const mutationInputErrors = {
  "408": errorResponse, "413": errorResponse, "415": errorResponse,
  "422": errorResponse, "429": errorResponse,
  "503": {...errorResponse, description: "Operation may have completed; retain the same operation key and reconcile its saved state."},
};

const signedMutationParameters = [
  {
    name: "Idempotency-Key",
    in: "header",
    required: true,
    schema: { type: "string", minLength: 8, maxLength: 200 },
    description: "Stable operation key for this exact request. A completed result replays unchanged. After an unknown/interrupted effect, keep this key and reconcile operation_review_required in API controls; never switch keys to force execution.",
  },
  {
    name: "X-GrowthOS-Timestamp",
    in: "header",
    required: true,
    schema: { type: "string", pattern: "^[0-9]{10}$" },
    description: "Unix timestamp in seconds; accepted clock skew is five minutes.",
  },
  {
    name: "X-GrowthOS-Nonce",
    in: "header",
    required: true,
    schema: { type: "string", minLength: 16, maxLength: 128 },
    description: "Unique nonce consumed once per credential.",
  },
  {
    name: "X-GrowthOS-Signature",
    in: "header",
    required: true,
    schema: { type: "string", example: "v1=0123456789abcdef" },
    description:
      "HMAC-SHA256 over v1, timestamp, nonce, method, exact path/query and SHA-256 of the exact request body.",
  },
];

const success = (description: string) => ({
  description,
  content: {
    "application/json": {
      schema: {
        type: "object",
        required: ["data", "meta"],
        properties: {
          data: {},
          meta: {
            type: "object",
            required: ["api_version", "engine_version", "request_id"],
          },
        },
      },
    },
  },
});

export const PUBLIC_API_OPENAPI = {
  openapi: "3.1.0",
  info: {
    title: "Growth OS Public API",
    version: `${PUBLIC_API_VERSION}.${PUBLIC_API_ENGINE_VERSION}`,
    summary: "Evidence-to-verification business growth execution API",
    description:
      "Versioned Growth OS control-plane API. API callers never bypass business scope, deterministic policy authorization, durable workflow state, connector capability checks, budgets or independent verification.",
  },
  servers: [{ url: "/api/v1" }],
  security: [{ GrowthOSApiKey: [] }],
  tags: [
    { name: "Businesses" },
    { name: "Scans" },
    { name: "Evidence" },
    { name: "Opportunities" },
    { name: "Actions" },
    { name: "Metrics" },
    { name: "Outcomes" },
    { name: "Scenarios" },
  ],
  paths: {
    "/businesses": {
      get: {
        tags: ["Businesses"],
        summary: "List authorized businesses",
        "x-growth-os-scope": "businesses:read",
        responses: { "200": success("Business collection"), "401": errorResponse, "403": errorResponse },
      },
      post: {
        tags: ["Businesses"],
        summary: "Create a business",
        "x-growth-os-scope": "businesses:write",
        parameters: signedMutationParameters,
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["name", "category", "city"],
                properties: {
                  name: { type: "string" }, category: { type: "string" }, city: { type: "string" },
                  country: { type: "string" }, website: { type: "string", format: "uri" },
                  phone: { type: "string" }, address: { type: "string" }, primary_goal: { type: "string" },
                },
              },
            },
          },
        },
        responses: { ...mutationInputErrors, "201": success("Created business"), "400": errorResponse, "401": errorResponse, "403": errorResponse, "409": errorResponse },
      },
    },
    "/businesses/{businessId}": {
      get: {
        tags: ["Businesses"], summary: "Retrieve one authorized business", "x-growth-os-scope": "businesses:read",
        parameters: [{ name: "businessId", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": success("Business"), "404": errorResponse },
      },
    },
    "/scans": {
      post: {
        tags: ["Scans"], summary: "Run a real evidence scan", "x-growth-os-scope": "scans:write",
        parameters: signedMutationParameters,
        requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["business_id"], properties: { business_id: { type: "string" } } } } } },
        responses: { ...mutationInputErrors, "201": success("Durable scan record"), "400": errorResponse, "409": errorResponse, "429": errorResponse },
      },
    },
    "/scans/{scanId}": {
      get: {
        tags: ["Scans"], summary: "Retrieve a scan", "x-growth-os-scope": "scans:read",
        parameters: [{ name: "scanId", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": success("Scan"), "404": errorResponse },
      },
    },
    "/evidence": {
      get: {
        tags: ["Evidence"], summary: "List canonical evidence claims", "x-growth-os-scope": "evidence:read",
        parameters: [{ name: "business_id", in: "query", required: true, schema: { type: "string" } }],
        responses: { "200": success("Evidence collection"), "403": errorResponse },
      },
    },
    "/opportunities": {
      get: {
        tags: ["Opportunities"], summary: "List economically ranked opportunities", "x-growth-os-scope": "opportunities:read",
        parameters: [{ name: "business_id", in: "query", required: true, schema: { type: "string" } }],
        responses: { "200": success("Opportunity collection") },
      },
    },
    "/actions": {
      get: {
        tags: ["Actions"], summary: "List canonical Growth Action contracts", "x-growth-os-scope": "actions:read",
        parameters: [{ name: "business_id", in: "query", required: true, schema: { type: "string" } }],
        responses: { "200": success("Growth Action collection") },
      },
    },
    "/actions/{actionId}/approve": {
      post: {
        tags: ["Actions"], summary: "Approve the current locked Growth Action", "x-growth-os-scope": "actions:approve",
        description: "Records a human/API approval bound to the exact current action-contract hash, then deterministically re-evaluates policy.",
        parameters: [{ name: "actionId", in: "path", required: true, schema: { type: "string" } }, ...signedMutationParameters],
        requestBody: { required: false, content: { "application/json": { schema: { type: "object", properties: { note: { type: "string" } } } } } },
        responses: { ...mutationInputErrors, "200": success("Bound approval and policy decision"), "409": errorResponse },
      },
    },
    "/actions/{actionId}/execute": {
      post: {
        tags: ["Actions"], summary: "Request governed durable execution", "x-growth-os-scope": "actions:execute",
        description: "Creates or replays the immutable policy-authorized workflow. It never calls a connector directly and does not claim verification.",
        parameters: [{ name: "actionId", in: "path", required: true, schema: { type: "string" } }, ...signedMutationParameters],
        requestBody: { required: false, content: { "application/json": { schema: { type: "object", properties: { workflow_input: { type: "object", additionalProperties: true } } } } } },
        responses: { ...mutationInputErrors, "202": success("Governed workflow or waiting-human handoff"), "409": errorResponse },
      },
    },
    "/metrics": {
      get: {
        tags: ["Metrics"], summary: "List measured or explicitly stated metrics", "x-growth-os-scope": "metrics:read",
        parameters: [{ name: "business_id", in: "query", required: true, schema: { type: "string" } }],
        responses: { "200": success("Metric collection") },
      },
    },
    "/scenarios": {
      get: {
        tags: ["Scenarios"], summary: "List current allocation inputs and recent scenarios", "x-growth-os-scope": "scenarios:read",
        parameters: [{ name: "business_id", in: "query", required: true, schema: { type: "string" } }],
        responses: { "200": success("Resource allocation workspace"), "401": errorResponse, "403": errorResponse },
      },
      post: {
        tags: ["Scenarios"], summary: "Compile one deterministic resource-allocation scenario", "x-growth-os-scope": "scenarios:write",
        parameters: signedMutationParameters,
        requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["business_id"], properties: { business_id: { type: "string" }, scenario: { type: "object" } } } } } },
        responses: { ...mutationInputErrors, "201": success("Compiled resource-allocation scenario"), "400": errorResponse, "401": errorResponse, "403": errorResponse },
      },
    },
    "/outcomes": {
      get: {
        tags: ["Outcomes"], summary: "List canonical business-outcome receipts and summaries", "x-growth-os-scope": "outcomes:read",
        parameters: [
          { name: "business_id", in: "query", required: true, schema: { type: "string" } },
          { name: "include_voided", in: "query", required: false, schema: { type: "boolean" } },
        ],
        responses: { "200": success("Business outcome receipt collection") },
      },
      post: {
        tags: ["Outcomes"], summary: "Record one idempotent first-party business outcome", "x-growth-os-scope": "outcomes:write",
        description: "Records a lead/call/form/booking/sale/revenue/gross-profit receipt without storing raw customer PII. Association to an action/experiment is observational, not causal.",
        parameters: signedMutationParameters,
        requestBody: { required: true, content: { "application/json": { schema: {
          type: "object", required: ["business_id", "event_type"], properties: {
            business_id: { type: "string" },
            event_type: { type: "string", enum: ["lead.received", "lead.qualified", "call.received", "form.submitted", "booking.created", "booking.completed", "sale.recorded", "revenue.recorded", "gross_profit.recorded"] },
            occurred_at: { type: "string", format: "date-time" }, quantity: { type: "integer", minimum: 1 },
            amount: { type: ["number", "null"], minimum: 0 }, currency: { type: "string", minLength: 3, maxLength: 3 },
            source_system: { type: "string" }, source_event_id: { type: "string", description: "External event/reference; hashed before storage." },
            journey_reference: { type: "string", description: "Internal journey identifier; hashed before storage. Do not send customer PII." },
            subject_reference: { type: "string", description: "Internal subject/CRM identifier; hashed before storage. Do not send customer PII." },
            service: { type: "string" }, channel: { type: "string" },
            association: { type: "string", enum: ["unattributed", "observed-after", "experiment-window"] },
            related_action_id: { type: "string" }, related_experiment_id: { type: "string" },
            metadata: { type: "object", additionalProperties: true }, note: { type: "string" },
          }
        } } } },
        responses: { ...mutationInputErrors, "201": success("Recorded business outcome receipt"), "400": errorResponse, "409": errorResponse },
      },
    },
  },
  webhooks: {
    GrowthOSEvent: {
      post: {
        summary: "Signed at-least-once canonical Growth OS event",
        parameters: [
          { name: "X-GrowthOS-Event-Id", in: "header", required: true, schema: { type: "string" } },
          { name: "X-GrowthOS-Delivery-Id", in: "header", required: true, schema: { type: "string" } },
          { name: "X-GrowthOS-Timestamp", in: "header", required: true, schema: { type: "string" } },
          { name: "X-GrowthOS-Signature", in: "header", required: true, schema: { type: "string" } },
          { name: "X-GrowthOS-Attempt", in: "header", required: true, schema: { type: "integer" } },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["schema_version", "event_id", "type", "created_at", "workspace_id", "data"],
                properties: {
                  schema_version: { const: "1" }, event_id: { type: "string" },
                  type: { type: "string", enum: [...PUBLIC_WEBHOOK_EVENT_TYPES] },
                  created_at: { type: "string", format: "date-time" }, workspace_id: { type: "string" },
                  business_id: { type: ["string", "null"] }, data: { type: "object" },
                },
              },
            },
          },
        },
        responses: { "200": { description: "Receiver accepted the event" } },
      },
    },
  },
  components: {
    securitySchemes: {
      GrowthOSApiKey: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "gos_live.pak_id.secret",
        description: "One-time-visible scoped API key. The server stores only a peppered secret hash.",
      },
    },
  },
  "x-growth-os-scopes": [...PUBLIC_API_SCOPES],
  "x-growth-os-signature-canonical-form":
    "v1\\n{unix_timestamp}\\n{nonce}\\n{METHOD}\\n{/api/v1/path?exact=query}\\n{sha256_hex(exact_body_bytes)}",
  "x-growth-os-boundary":
    "AI never grants permission. API execution remains constrained by deterministic policy, connector capability, budget, immutable workflow authorization and separate verification.",
} as const;
