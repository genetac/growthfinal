# Scout lifecycle limitations

MV3 workers may stop between callbacks. A setTimeout is not a durable scheduler.
The historical C.2.3 design described a 1-minute aiDispatching recovery window,
12-minute AI-stall recovery (AI_STALL_MS) and aiJobControllersV60 recovery. An
aborted process must leave recoverable work rather than a successful claim.

Operator guidance for client demos: verify saved work, worker state, source
availability and explicit confirmation before presenting a live result. C.7 is the
historical summary reference. Growth OS research jobs and scan derivations use
persisted leases/outbox state; do not rely on a demo tab remaining open.
