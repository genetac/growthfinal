# SaaS adapter boundaries

This package contains shared/reference boundaries. It is not proof that public multi-tenant SaaS or every provider adapter is production-ready. The repository root remains the active Growth OS application.

- **Tenancy:** carry verified tenant/workspace/business scope through every read, write, worker and export. Test isolation on the actual storage/runtime. PostgreSQL row security is a possible additional boundary if that storage is selected, not a requirement to migrate the existing Worker/D1 platform merely for this package.
- **Billing:** verify callbacks, reconcile authoritative provider state, preserve idempotency and enforce approved usage. Keep card data out of Growth OS. A configured provider is not measured settlement or completed customer delivery.
- **CRM:** consume scoped canonical leads/artifacts; declare mappings and authority. Never export credentials or let provider sync bypass evidence and communication policy.
- **Workers:** jobs need durable state, bounded retries, leases/fencing, cancellation and reconciliation. BullMQ/Redis is an implementation option, not an established dependency of every supported runtime.

Follow the [current integration plan](../../../docs/current/integration-plan-v2/Growth-OS-Unified-Integration-Master-Plan.md) and [canonical state](../../../docs/current/CANONICAL-STATE.md) when implementing these boundaries. Account licensing, permissions, data routing and actual runtime acceptance remain capability-specific.
