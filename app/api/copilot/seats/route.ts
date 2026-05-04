import { NextResponse } from "next/server";
import { listCopilotSeats } from "@/lib/providers/github";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const seats = await listCopilotSeats();
    return NextResponse.json({ count: seats.length, seats });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
