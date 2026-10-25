# Worker boundary

The production target uses BullMQ + Redis for scans, AI generation, reviews, content generation, validation, and deployments. Jobs must be idempotent, tenant-scoped, retry-limited, observable, and safe to resume.
