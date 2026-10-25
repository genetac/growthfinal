// Node-only loader support for bounded Worker orchestration tests. These are
// controlled base classes, not a certification of a live Workflow runtime.
export class DurableObject {constructor(ctx,env){this.ctx=ctx;this.env=env;}}
export class WorkflowEntrypoint {constructor(ctx,env){this.ctx=ctx;this.env=env;}}
