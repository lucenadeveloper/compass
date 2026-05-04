import { NextRequest, NextResponse } from "next/server";
import { readAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const limit = Number(req.nextUrl.searchParams.get("limit") ?? "200");
  const events = await readAudit(Number.isFinite(limit) ? limit : 200);
  return NextResponse.json({ count: events.length, events });
}
