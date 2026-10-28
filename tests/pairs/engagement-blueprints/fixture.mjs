// A workspace with one intake (order request) and three people: the owner (also the first operator),
// an admin (the second operator) and a viewer. Switching GROWTH_OS_LOCAL_OWNER_EMAIL switches who is acting.
import { shim, owner, workspaceId, key } from '../../helpers/project-map-fixture.mjs';
export { shim, owner, workspaceId };
export const intakeId = key.replace('order:', '');
export const adminEmail = 'second-operator@example.invalid';
export const viewerEmail = 'viewer@example.invalid';
const at = new Date().toISOString();
for (const [id, email, role] of [['bp-admin', adminEmail, 'admin'], ['bp-viewer', viewerEmail, 'viewer']])
  shim.sqlite.prepare("INSERT INTO workspace_members(id,workspace_id,email,role,business_scope_json,status,invited_by,created_at,updated_at) VALUES(?,?,?,?,'[\"*\"]','active','fixture',?,?)").run(id, workspaceId, email, role, at, at);
export const as = (email) => { process.env.GROWTH_OS_LOCAL_OWNER_EMAIL = email; };
export const asOwner = () => as(owner);
export const setCategory = (category) => shim.sqlite.prepare('UPDATE agency_order_requests SET category=? WHERE id=?').run(category, intakeId);
export const req = (path = '', init) => new Request('http://localhost/api/engagement-blueprint' + path, init);
export const lib = await import('../../../lib/engagement-blueprints.ts');
export const engine = await import('../../../vendor/growth-engagement/packages/engagement-core/src/index.ts');
export const activity = () => shim.sqlite.prepare("SELECT actor, action, detail FROM activity_events WHERE action LIKE 'engagement.blueprint.%' ORDER BY created_at, rowid").all();
export const rows = () => shim.sqlite.prepare('SELECT * FROM engagement_blueprints ORDER BY version').all();
export const reset = () => { shim.sqlite.prepare('DELETE FROM engagement_blueprints').run(); shim.sqlite.prepare("DELETE FROM activity_events WHERE action LIKE 'engagement.blueprint.%'").run(); asOwner(); setCategory('Lebanese restaurant'); };
