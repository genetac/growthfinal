import { NextResponse } from "next/server";
import {
  disconnectGmailOutreach,
  gmailOutreachConnectionStatus,
} from "@/lib/gmail-outreach";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    return NextResponse.json(await gmailOutreachConnectionStatus(request), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Gmail connection status could not load." },
      { status: 400 },
    );
  }
}

export async function DELETE(request: Request) {
  try {
    return NextResponse.json(await disconnectGmailOutreach(request));
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Gmail connection could not be disconnected." },
      { status: 400 },
    );
  }
}
