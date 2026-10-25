import { NextResponse } from "next/server";
import {
  cancelAgencyBatch,
  createAgencyBatch,
  getAgencyCommandCenter,
  processAgencyBatchForRequest,
  retryAgencyBatch,
  snoozeAgencyAttention,
  unsnoozeAgencyAttention,
} from "@/lib/agency-command-center";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    return NextResponse.json(await getAgencyCommandCenter(request), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Agency command center could not load.",
      },
      { status: 400 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const input = (await request.json()) as {
      command?:
        | "create-batch"
        | "process-batch"
        | "cancel-batch"
        | "retry-batch"
        | "snooze-attention"
        | "unsnooze-attention";
      operation?: unknown;
      businessIds?: unknown;
      idempotencyKey?: unknown;
      batchId?: string;
      limit?: number;
      attentionKey?: unknown;
      snoozedUntil?: unknown;
      note?: unknown;
    };
    const command = input.command || "create-batch";
    const result =
      command === "create-batch"
        ? await createAgencyBatch(request, input)
        : command === "process-batch"
          ? await processAgencyBatchForRequest(
              request,
              String(input.batchId || ""),
              input.limit,
            )
          : command === "cancel-batch"
            ? await cancelAgencyBatch(request, String(input.batchId || ""))
            : command === "retry-batch"
              ? await retryAgencyBatch(request, String(input.batchId || ""))
              : command === "snooze-attention"
                ? await snoozeAgencyAttention(request, input)
                : command === "unsnooze-attention"
                  ? await unsnoozeAgencyAttention(request, input)
              : (() => {
                  throw new Error("Choose a supported agency batch command.");
                })();
    return NextResponse.json({
      result,
      state: await getAgencyCommandCenter(request),
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Agency batch operation failed.",
      },
      { status: 400 },
    );
  }
}

