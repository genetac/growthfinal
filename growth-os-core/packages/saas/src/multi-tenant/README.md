# Multi-tenant boundary

Every production query must receive a `TenantContext`, add `tenantId` to application queries, and rely on PostgreSQL row-level security as a second enforcement layer. The local inspection server is an adapter for preview only and is not the production tenancy implementation.
