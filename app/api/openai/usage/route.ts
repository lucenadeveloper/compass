import { NextRequest, NextResponse } from "next/server";
import { getCompletionsUsage } from "@/lib/providers/openai";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const startTime =
      Number(req.nextUrl.searchParams.get("start_time")) ||
      Math.floor(Date.now() / 1000) - 7 * 24 * 3600;
    const usage = await getCompletionsUsage({
      startTime,
      bucketWidth: "1d",
      groupBy: ["user_id", "model"],
    });
    return NextResponse.json(usage);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
