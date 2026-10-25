import { NextResponse } from "next/server";
import { completeGmailOutreachAuthorization } from "@/lib/gmail-outreach";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const target = new URL("/prospects", url.origin);
  try {
    const error = url.searchParams.get("error");
    if (error) throw new Error(`Google authorization was not completed: ${error}.`);
    await completeGmailOutreachAuthorization(request, {
      state: url.searchParams.get("state") || "",
      code: url.searchParams.get("code") || "",
    });
    target.searchParams.set("gmail", "connected");
  } catch (error) {
    target.searchParams.set("gmail", "error");
    target.searchParams.set(
      "reason",
      error instanceof Error ? error.message.slice(0, 300) : "Gmail connection failed.",
    );
  }
  return NextResponse.redirect(target);
}
