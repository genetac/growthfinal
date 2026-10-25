import { runAITaskText } from "./ai-task-router";
import { compileApplicationBusinessIntelligence } from "./application-business-intelligence";
import { loadCanonicalBusinessEvidenceSnapshot } from "./canonical-business-engine";
import { getWorkspaceSnapshot } from "./product-data";
import { certifyBusinessAIWithRunner, type LiveCertificationTaskRunner } from "./ai-live-certification-core.ts";

export async function certifyBusinessAI(input: {
  owner: string;
  request: Request;
  businessId: string;
  language?: string;
  runTask?: LiveCertificationTaskRunner;
}) {
  const workspace = await getWorkspaceSnapshot(input.owner, input.request);
  const business = workspace.businesses.find((row) => row.id === input.businessId);
  if (!business) throw new Error("Business was not found in this workspace.");
  const canonical = await loadCanonicalBusinessEvidenceSnapshot(input.businessId);
  const intelligence = compileApplicationBusinessIntelligence({ workspace, business, canonical });
  if (!intelligence.ai.connected) throw new Error("Connect and verify an AI route before running live certification.");
  return certifyBusinessAIWithRunner({
    workspaceId: workspace.workspace.id,
    businessId: input.businessId,
    intelligence,
    runTask: input.runTask || (runAITaskText as LiveCertificationTaskRunner),
    language: input.language,
  });
}
