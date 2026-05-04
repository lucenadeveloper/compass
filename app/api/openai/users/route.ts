import { NextResponse } from "next/server";
import { listOrgUsers, listProjects } from "@/lib/providers/openai";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [users, projects] = await Promise.all([listOrgUsers(), listProjects()]);
    return NextResponse.json({ users, projects });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
