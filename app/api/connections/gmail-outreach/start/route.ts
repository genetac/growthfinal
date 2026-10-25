import { NextResponse } from "next/server";
import { beginGmailOutreachAuthorization } from "@/lib/gmail-outreach";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    return NextResponse.json(await beginGmailOutreachAuthorization(request));
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Gmail authorization could not start." },
      { status: 400 },
    );
  }
}
