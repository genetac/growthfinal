import { runAITaskText } from "../../ai-task-router";
import {
  createApplicationCommercialCopyExecutorCore,
  type ApplicationAITaskRunner,
} from "./application-commercial-copy-executor-core.ts";

export const APPLICATION_COMMERCIAL_COPY_EXECUTOR_VERSION = "csi13.5-application-copy-executor-v1" as const;

export function createApplicationCommercialCopyExecutor(input: {
  workspaceId: string;
  businessId?: string;
  runTask?: ApplicationAITaskRunner;
}) {
  return createApplicationCommercialCopyExecutorCore({
    workspaceId: input.workspaceId,
    businessId: input.businessId,
    runTask: input.runTask || (runAITaskText as ApplicationAITaskRunner),
  });
}
