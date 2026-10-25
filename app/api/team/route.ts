import { NextResponse } from "next/server";
import {
  createWorkspaceInvitation,
  listWorkspaceTeam,
  revokeWorkspaceAccess,
  updateWorkspaceMember,
} from "@/lib/team";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    return NextResponse.json(await listWorkspaceTeam(request), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Team access failed." },
      { status: 403 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const invitation = await createWorkspaceInvitation(
      request,
      await request.json(),
    );
    return NextResponse.json({ invitation, ...(await listWorkspaceTeam(request)) });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Invitation failed." },
      { status: 400 },
    );
  }
}

export async function PATCH(request: Request) {
  try {
    await updateWorkspaceMember(request, await request.json());
    return NextResponse.json(await listWorkspaceTeam(request));
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Member update failed." },
      { status: 400 },
    );
  }
}

export async function DELETE(request: Request) {
  try {
    await revokeWorkspaceAccess(request, await request.json());
    return NextResponse.json(await listWorkspaceTeam(request));
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Access removal failed." },
      { status: 400 },
    );
  }
}
