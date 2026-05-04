import { NextResponse } from "next/server";
import { buildDevelopers } from "@/lib/correlate";

export const dynamic = "force-dynamic";

export async function GET() {
  const result = await buildDevelopers();
  return NextResponse.json(result);
}
