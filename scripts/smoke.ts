/**
 * Smoke test (read-only): lists devs from each tool and prints the cross-correlation table.
 * Exit code 1 if >50% unresolved or all providers down.
 *
 * Usage: npx tsx scripts/smoke.ts
 */
import { buildDevelopers } from "../lib/correlate";
import { getEnv, providerEnabled } from "../lib/env";

async function main() {
  const env = getEnv();
  const enabled = (["anthropic", "openai", "github"] as const).filter((p) => providerEnabled(env, p));
  console.log(`Providers configurados: ${enabled.join(", ") || "(nenhum)"}`);
  if (enabled.length === 0) {
    console.error("Nenhum provider configurado. Defina pelo menos uma chave admin.");
    process.exit(1);
  }

  const result = await buildDevelopers();

  console.log(`\nTotal devs: ${result.totalDevs} | unresolved: ${result.unresolvedCount}\n`);

  console.log(
    "email".padEnd(40) +
      "claude".padEnd(8) +
      "openai".padEnd(8) +
      "copilot".padEnd(8) +
      "reason",
  );
  console.log("-".repeat(80));
  for (const d of result.developers) {
    const email = (d.email ?? d.displayName ?? d.key).padEnd(40);
    const c = d.identities.claude ? "yes" : "—";
    const o = d.identities["openai-platform"] ? "yes" : "—";
    const g = d.identities.copilot ? "yes" : "—";
    const reason = d.unresolvedReason ?? "";
    console.log(email + c.padEnd(8) + o.padEnd(8) + g.padEnd(8) + reason);
  }

  if (result.warnings.length) {
    console.log("\nWarnings:");
    for (const w of result.warnings) console.log(" - " + w);
  }

  const ratio = result.totalDevs ? result.unresolvedCount / result.totalDevs : 0;
  if (ratio > 0.5) {
    console.error(`\n>50% unresolved (${result.unresolvedCount}/${result.totalDevs}).`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
