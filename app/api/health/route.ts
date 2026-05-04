import { NextResponse } from "next/server";
import { getEnv, providerEnabled } from "@/lib/env";
import * as anthropic from "@/lib/providers/anthropic";
import * as openai from "@/lib/providers/openai";
import * as github from "@/lib/providers/github";

export const dynamic = "force-dynamic";

export async function GET() {
  const env = getEnv();
  const checks = await Promise.all([
    providerEnabled(env, "anthropic")
      ? anthropic.ping().then((r) => ({ provider: "anthropic", ...r }))
      : Promise.resolve({ provider: "anthropic", ok: false, message: "not configured" }),
    providerEnabled(env, "openai")
      ? openai.ping().then((r) => ({ provider: "openai", ...r }))
      : Promise.resolve({ provider: "openai", ok: false, message: "not configured" }),
    providerEnabled(env, "github")
      ? github.ping().then((r) => ({ provider: "github", ...r }))
      : Promise.resolve({ provider: "github", ok: false, message: "not configured" }),
  ]);
  const allOk = checks.every((c) => c.ok);
  return NextResponse.json(
    { ok: allOk, ts: new Date().toISOString(), providers: checks },
    { status: allOk ? 200 : 503 },
  );
}
