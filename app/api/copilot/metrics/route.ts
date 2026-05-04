import { NextResponse } from "next/server";
import { getCopilotUsersMetrics28d } from "@/lib/providers/github";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const metrics = await getCopilotUsersMetrics28d();
    return NextResponse.json({ count: metrics.length, metrics });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
