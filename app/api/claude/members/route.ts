import { NextResponse } from "next/server";
import { listOrgUsers, listWorkspaces, listApiKeys } from "@/lib/providers/anthropic";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [users, workspaces, apiKeys] = await Promise.all([
      listOrgUsers(),
      listWorkspaces(),
      listApiKeys(),
    ]);
    return NextResponse.json({ users, workspaces, apiKeys });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
