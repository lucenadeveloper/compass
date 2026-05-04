import { NextRequest, NextResponse } from "next/server";
import { getMessagesUsage } from "@/lib/providers/anthropic";

export const dynamic = "force-dynamic";

function defaultStart(): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - 7);
  d.setUTCHours(0, 0, 0, 0);
  return d.toISOString();
}

export async function GET(req: NextRequest) {
  try {
    const startsAt = req.nextUrl.searchParams.get("starts_at") ?? defaultStart();
    const report = await getMessagesUsage({
      startsAt,
      bucketWidth: "1d",
      groupBy: ["workspace_id", "model"],
    });
    return NextResponse.json(report);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
