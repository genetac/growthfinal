/** Explicit legacy compatibility provisioning; never a hosted request migration. */
export type RuntimeSchemaDatabase = {
  prepare(query: string): {
    run(): Promise<unknown>;
    all<T = unknown>(): Promise<{ results: T[] }>;
  };
  batch(statements: readonly unknown[]): Promise<unknown>;
};

export async function applyRuntimeSchemaUpgrades(db:RuntimeSchemaDatabase):Promise<void>{
      // Location identity/provenance is additive; retain existing business IDs.
      const discoveryColumns = await db.prepare("PRAGMA table_info(businesses)").all<{ name: string }>();
      const discoveryNames = new Set((discoveryColumns.results || []).map(column => column.name));
      if (!discoveryNames.has("discovery_json")) await db.prepare("ALTER TABLE businesses ADD COLUMN discovery_json text NOT NULL DEFAULT '{}'").run();
      if (!discoveryNames.has("identity_key")) await db.prepare("ALTER TABLE businesses ADD COLUMN identity_key text NOT NULL DEFAULT ''").run();
      await db.batch([
        db.prepare("DROP INDEX IF EXISTS business_workspace_name_idx"),
        db.prepare("CREATE INDEX IF NOT EXISTS business_workspace_name_idx ON businesses (workspace_id, name, city)"),
        db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS business_workspace_identity_idx ON businesses (workspace_id, identity_key) WHERE identity_key != ''"),
      ]);

      // Older archives could leave more than one active monitoring row. Close
      // all but the newest row before installing the per-business run lock.
      await db.prepare(`
        WITH ranked AS (
          SELECT id,
            ROW_NUMBER() OVER (
              PARTITION BY business_id
              ORDER BY started_at DESC, id DESC
            ) AS position
          FROM monitoring_runs
          WHERE status = 'running'
        )
        UPDATE monitoring_runs
        SET status = 'failed',
            completed_at = COALESCE(completed_at, updated_at),
            note = 'Superseded duplicate active run closed during runtime schema upgrade.'
        WHERE id IN (SELECT id FROM ranked WHERE position > 1)
      `).run();
      await db.prepare(
        "CREATE UNIQUE INDEX IF NOT EXISTS monitoring_run_active_business_idx ON monitoring_runs (business_id) WHERE status = 'running'",
      ).run();
      const performanceColumns = await db.prepare("PRAGMA table_info(content_performance_observations)").all<{ name: string }>();
      const performanceNames = new Set((performanceColumns.results || []).map((column) => column.name));
      const performanceUpgrades = [
        ["source_kind", "ALTER TABLE content_performance_observations ADD COLUMN source_kind text NOT NULL DEFAULT 'system'"],
        ["source_ref", "ALTER TABLE content_performance_observations ADD COLUMN source_ref text"],
        ["unit", "ALTER TABLE content_performance_observations ADD COLUMN unit text"],
        ["window_start", "ALTER TABLE content_performance_observations ADD COLUMN window_start text"],
        ["window_end", "ALTER TABLE content_performance_observations ADD COLUMN window_end text"],
        ["experiment_id", "ALTER TABLE content_performance_observations ADD COLUMN experiment_id text"],
        ["verification_receipt_id", "ALTER TABLE content_performance_observations ADD COLUMN verification_receipt_id text"],
        ["verified", "ALTER TABLE content_performance_observations ADD COLUMN verified integer NOT NULL DEFAULT 0"],
      ] as const;
      for (const [column, statement] of performanceUpgrades) {
        if (!performanceNames.has(column)) await db.prepare(statement).run();
      }
      await db.prepare("CREATE INDEX IF NOT EXISTS content_performance_experiment_idx ON content_performance_observations (workspace_id, business_id, experiment_id, observed_at)").run();
      await db.prepare("CREATE INDEX IF NOT EXISTS content_performance_source_idx ON content_performance_observations (workspace_id, business_id, source_kind, observed_at)").run();

      const scanColumns = await db.prepare("PRAGMA table_info(scans)").all<{
        name: string;
      }>();
      if (
        !scanColumns.results?.some(
          (column) => column.name === "score_states_json",
        )
      ) {
        await db.prepare(
          "ALTER TABLE scans ADD COLUMN score_states_json text DEFAULT '{}' NOT NULL",
        ).run();
      }
      const existingScanColumns = new Set(
        (scanColumns.results || []).map((column) => column.name),
      );
      const scanColumnStatements = [
        [
          "evidence_json",
          "ALTER TABLE scans ADD COLUMN evidence_json text DEFAULT '{}' NOT NULL",
        ],
        [
          "evidence_hash",
          "ALTER TABLE scans ADD COLUMN evidence_hash text DEFAULT '' NOT NULL",
        ],
        [
          "baseline_scan_id",
          "ALTER TABLE scans ADD COLUMN baseline_scan_id text DEFAULT '' NOT NULL",
        ],
        [
          "coverage_percent",
          "ALTER TABLE scans ADD COLUMN coverage_percent integer DEFAULT 0 NOT NULL",
        ],
        [
          "confidence",
          "ALTER TABLE scans ADD COLUMN confidence text DEFAULT 'low' NOT NULL",
        ],
        [
          "revision",
          "ALTER TABLE scans ADD COLUMN revision integer DEFAULT 1 NOT NULL",
        ],
      ] as const;
      const missingScanColumns = scanColumnStatements.filter(
        ([name]) => !existingScanColumns.has(name),
      );
      if (missingScanColumns.length) {
        await db.batch(
          missingScanColumns.map(([, statement]) => db.prepare(statement)),
        );
      }
      const deliveryColumns = await db.prepare(
        "PRAGMA table_info(delivery_jobs)",
      ).all<{ name: string }>();
      if (
        !deliveryColumns.results?.some(
          (column) => column.name === "content_revision_id",
        )
      ) {
        await db.prepare(
          "ALTER TABLE delivery_jobs ADD COLUMN content_revision_id text",
        ).run();
      }
      await db.batch([
        db.prepare("DROP INDEX IF EXISTS delivery_content_channel_idx"),
        db.prepare(
          "CREATE UNIQUE INDEX IF NOT EXISTS delivery_revision_channel_idx ON delivery_jobs (content_revision_id, channel)",
        ),
      ]);
      const outreachColumns = await db.prepare(
        "PRAGMA table_info(outreach_drafts)",
      ).all<{ name: string }>();
      if (
        !outreachColumns.results?.some(
          (column) => column.name === "authority_target_id",
        )
      ) {
        await db.prepare(
          "ALTER TABLE outreach_drafts ADD COLUMN authority_target_id text",
        ).run();
      }
      const shareColumns = await db.prepare(
        "PRAGMA table_info(dossier_shares)",
      ).all<{ name: string }>();
      const existingShareColumns = new Set(
        (shareColumns.results || []).map((column) => column.name),
      );
      const shareColumnStatements = [
        [
          "label",
          "ALTER TABLE dossier_shares ADD COLUMN label text DEFAULT 'Client dossier' NOT NULL",
        ],
        [
          "permission",
          "ALTER TABLE dossier_shares ADD COLUMN permission text DEFAULT 'view' NOT NULL",
        ],
        [
          "client_name",
          "ALTER TABLE dossier_shares ADD COLUMN client_name text DEFAULT '' NOT NULL",
        ],
        [
          "client_email",
          "ALTER TABLE dossier_shares ADD COLUMN client_email text DEFAULT '' NOT NULL",
        ],
        [
          "revoked_by",
          "ALTER TABLE dossier_shares ADD COLUMN revoked_by text DEFAULT '' NOT NULL",
        ],
        [
          "revocation_note",
          "ALTER TABLE dossier_shares ADD COLUMN revocation_note text DEFAULT '' NOT NULL",
        ],
        [
          "updated_at",
          "ALTER TABLE dossier_shares ADD COLUMN updated_at text DEFAULT '' NOT NULL",
        ],
      ] as const;
      const missingShareColumns = shareColumnStatements.filter(
        ([name]) => !existingShareColumns.has(name),
      );
      if (missingShareColumns.length) {
        await db.batch(
          missingShareColumns.map(([, statement]) =>
            db.prepare(statement),
          ),
        );
      }
      await db.prepare(
        "UPDATE dossier_shares SET updated_at = created_at WHERE updated_at = ''",
      ).run();
      const revisionColumns = await db.prepare(
        "PRAGMA table_info(website_revisions)",
      ).all<{ name: string }>();
      const existingRevisionColumns = new Set(
        (revisionColumns.results || []).map((column) => column.name),
      );
      const revisionColumnStatements = [
        [
          "template_id",
          "ALTER TABLE website_revisions ADD COLUMN template_id text DEFAULT 'local-service-trust' NOT NULL",
        ],
        [
          "generator",
          "ALTER TABLE website_revisions ADD COLUMN generator text DEFAULT 'local-template' NOT NULL",
        ],
        [
          "model",
          "ALTER TABLE website_revisions ADD COLUMN model text DEFAULT 'Growth OS template engine' NOT NULL",
        ],
        [
          "brief_json",
          "ALTER TABLE website_revisions ADD COLUMN brief_json text DEFAULT '{}' NOT NULL",
        ],
        [
          "content_json",
          "ALTER TABLE website_revisions ADD COLUMN content_json text DEFAULT '{}' NOT NULL",
        ],
        [
          "asset_manifest_json",
          "ALTER TABLE website_revisions ADD COLUMN asset_manifest_json text DEFAULT '[]' NOT NULL",
        ],
        [
          "design_tokens_json",
          "ALTER TABLE website_revisions ADD COLUMN design_tokens_json text DEFAULT '{}' NOT NULL",
        ],
      ] as const;
      const missingRevisionColumns = revisionColumnStatements.filter(
        ([name]) => !existingRevisionColumns.has(name),
      );
      if (missingRevisionColumns.length) {
        await db.batch(
          missingRevisionColumns.map(([, statement]) =>
            db.prepare(statement),
          ),
        );
      }
      const growthActionColumns = await db.prepare(
        "PRAGMA table_info(growth_actions)",
      ).all<{ name: string }>();
      const existingGrowthActionColumns = new Set(
        (growthActionColumns.results || []).map((column) => column.name),
      );
      const growthActionColumnStatements = [
        [
          "implementation_json",
          "ALTER TABLE growth_actions ADD COLUMN implementation_json text DEFAULT '{}' NOT NULL",
        ],
        [
          "cost_json",
          "ALTER TABLE growth_actions ADD COLUMN cost_json text DEFAULT '{}' NOT NULL",
        ],
        [
          "measurement_plan_json",
          "ALTER TABLE growth_actions ADD COLUMN measurement_plan_json text DEFAULT '{}' NOT NULL",
        ],
      ] as const;
      const missingGrowthActionColumns = growthActionColumnStatements.filter(
        ([name]) => !existingGrowthActionColumns.has(name),
      );
      if (missingGrowthActionColumns.length) {
        await db.batch(
          missingGrowthActionColumns.map(([, statement]) =>
            db.prepare(statement),
          ),
        );
      }
      await db.batch([
        db.prepare(`CREATE TABLE IF NOT EXISTS growth_kernel_entities (
          row_id text PRIMARY KEY NOT NULL, collection text NOT NULL, entity_id text NOT NULL,
          workspace_id text, business_id text, entity_json text NOT NULL, append_only integer NOT NULL DEFAULT 0,
          created_at text NOT NULL, updated_at text NOT NULL
        )`),
        db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS growth_kernel_entity_idx ON growth_kernel_entities (collection, entity_id)"),
        db.prepare("CREATE INDEX IF NOT EXISTS growth_kernel_workspace_idx ON growth_kernel_entities (workspace_id, collection, updated_at)"),
        db.prepare("CREATE INDEX IF NOT EXISTS growth_kernel_business_idx ON growth_kernel_entities (workspace_id, business_id, collection, updated_at)"),
        db.prepare(`CREATE TABLE IF NOT EXISTS intelligence_schedules (
          id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text, schedule_type text NOT NULL, cadence text NOT NULL,
          enabled integer NOT NULL DEFAULT 1, config_json text NOT NULL DEFAULT '{}', last_run_at text, next_run_at text NOT NULL,
          created_at text NOT NULL, updated_at text NOT NULL
        )`),
        db.prepare("CREATE INDEX IF NOT EXISTS intelligence_schedule_due_idx ON intelligence_schedules (enabled, next_run_at)"),
        db.prepare("CREATE INDEX IF NOT EXISTS intelligence_schedule_business_idx ON intelligence_schedules (workspace_id, business_id, schedule_type)"),
        db.prepare(`CREATE TABLE IF NOT EXISTS growth_artifact_versions (
          id text PRIMARY KEY NOT NULL, artifact_key text NOT NULL, version integer NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL,
          category text NOT NULL, name text NOT NULL, path text NOT NULL, content_type text NOT NULL, content_json text NOT NULL,
          evidence_refs_json text NOT NULL DEFAULT '[]', created_by_json text NOT NULL DEFAULT '{}', created_at text NOT NULL
        )`),
        db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS growth_artifact_version_idx ON growth_artifact_versions (workspace_id, artifact_key, version)"),
        db.prepare("CREATE INDEX IF NOT EXISTS growth_artifact_business_idx ON growth_artifact_versions (workspace_id, business_id, category, created_at)"),
      ]);
}
