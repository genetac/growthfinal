import { NextResponse } from "next/server";
import { acceptWorkspaceInvitation } from "@/lib/team";

export async function POST(request: Request) {
  try {
    const input = (await request.json()) as { token?: string };
    return NextResponse.json(
      await acceptWorkspaceInvitation(request, String(input.token || "")),
    );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Invitation failed." },
      { status: 400 },
    );
  }
}
