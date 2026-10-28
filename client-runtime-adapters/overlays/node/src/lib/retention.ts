import { contactForUser } from "./loyalty";
import { runtime } from "./engagement-runtime";

/** Erase a member's loyalty data (their own request, or the owner acting on it). Safe to repeat. */
export async function eraseMember(userId: string, actor: string) {
  const { contacts } = await runtime();
  const c = await contactForUser(userId);
  return contacts.erase(c.id, { now: new Date().toISOString(), actor });
}

/** Monthly: remind inactive consented members at 18 months, close and unlink at 24. */
export async function runRetention(now = new Date().toISOString()) {
  const { engine } = await runtime();
  return engine.retentionSweep(now);
}
