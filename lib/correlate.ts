import { createHash } from "node:crypto";
import type { Developer, IdentitySource, Seat, ToolId, UsageWindow } from "@/types/domain";
import { providerEnabled, getEnv } from "./env";
import * as anthropic from "./providers/anthropic";
import * as openai from "./providers/openai";
import * as github from "./providers/github";
import { loginToEmail } from "./identity-map";

function keyForEmail(email: string): string {
  return createHash("sha256").update(email.toLowerCase()).digest("hex").slice(0, 16);
}

function ensure(map: Map<string, Developer>, key: string, init: Partial<Developer>): Developer {
  let d = map.get(key);
  if (!d) {
    d = {
      key,
      identities: {},
      seats: [],
      usage: [],
      unresolved: false,
      ...init,
    };
    map.set(key, d);
  }
  return d;
}

function attach(dev: Developer, source: ToolId, identity: IdentitySource, seats: Seat[]): void {
  dev.identities[source] = identity;
  dev.seats.push(...seats);
  if (!dev.email && identity.email) dev.email = identity.email;
  if (!dev.displayName && identity.displayName) dev.displayName = identity.displayName;
}

export type CorrelationResult = {
  developers: Developer[];
  unresolvedCount: number;
  totalDevs: number;
  warnings: string[];
};

function startOfNDaysAgoISO(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  d.setUTCHours(0, 0, 0, 0);
  return d.toISOString();
}

export async function buildDevelopers(): Promise<CorrelationResult> {
  const env = getEnv();
  const warnings: string[] = [];
  const map = new Map<string, Developer>();

  if (providerEnabled(env, "anthropic")) {
    try {
      const users = await anthropic.listOrgUsers();
      const seatsByEmail = anthropic.toSeats(users, []);
      for (const u of users) {
        const id = anthropic.toIdentities([u])[0];
        const email = u.email.toLowerCase();
        const key = keyForEmail(email);
        const dev = ensure(map, key, { email, displayName: u.name });
        attach(dev, "claude", id, seatsByEmail.get(email) ?? []);
      }
    } catch (err) {
      warnings.push(
        `Anthropic indisponível: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  } else {
    warnings.push("Anthropic não configurado (ANTHROPIC_ADMIN_KEY ausente)");
  }

  if (providerEnabled(env, "openai")) {
    try {
      const users = await openai.listOrgUsers();
      const seatsByEmail = openai.toSeats(users);
      for (const u of users) {
        const id = openai.toIdentities([u])[0];
        const email = u.email.toLowerCase();
        const key = keyForEmail(email);
        const dev = ensure(map, key, { email, displayName: u.name });
        attach(dev, "openai-platform", id, seatsByEmail.get(email) ?? []);
      }

      try {
        const since = Math.floor(new Date(startOfNDaysAgoISO(7)).getTime() / 1000);
        const usage = await openai.getCompletionsUsage({
          startTime: since,
          bucketWidth: "1d",
          groupBy: ["user_id", "model"],
        });
        const usageById = openai.groupUsageByUser(usage);
        for (const dev of map.values()) {
          const id = dev.identities["openai-platform"];
          if (!id) continue;
          const windows = usageById.get(id.externalId) ?? [];
          dev.usage.push(...windows);
        }
      } catch (err) {
        warnings.push(
          `OpenAI usage indisponível: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    } catch (err) {
      warnings.push(
        `OpenAI indisponível: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  } else {
    warnings.push("OpenAI não configurado (OPENAI_ADMIN_KEY ausente)");
  }

  if (providerEnabled(env, "github")) {
    try {
      const seats = await github.listCopilotSeats();
      const seatsByLogin = github.toSeats(seats);
      const metrics = await github.getCopilotUsersMetrics28d().catch((e) => {
        warnings.push(
          `Copilot metrics indisponível (provavelmente <5 ativos): ${e instanceof Error ? e.message : String(e)}`,
        );
        return [] as github.CopilotUserMetric[];
      });
      const metricsByLogin = new Map(metrics.map((m) => [m.user_login.toLowerCase(), m]));

      for (const s of seats) {
        if (!s.assignee) continue;
        const login = s.assignee.login.toLowerCase();
        const email = await loginToEmail(login);
        const key = email ? keyForEmail(email) : `unresolved-github:${login}`;
        const dev = ensure(map, key, {
          email,
          displayName: s.assignee.login,
          unresolved: !email,
          unresolvedReason: email ? undefined : "GitHub login sem mapping em identity-map.yaml",
        });
        attach(
          dev,
          "copilot",
          {
            tool: "copilot",
            externalId: login,
            email,
            displayName: s.assignee.login,
            raw: s.assignee,
          },
          seatsByLogin.get(login) ?? [],
        );
        const m = metricsByLogin.get(login);
        if (m) dev.usage.push(...github.metricsToUsage(m));
      }
    } catch (err) {
      warnings.push(
        `GitHub indisponível: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  } else {
    warnings.push("GitHub não configurado (GITHUB_TOKEN/GITHUB_ORG ausentes)");
  }

  const developers = Array.from(map.values()).sort((a, b) => {
    if (a.unresolved !== b.unresolved) return a.unresolved ? 1 : -1;
    return (a.email ?? a.displayName ?? "").localeCompare(b.email ?? b.displayName ?? "");
  });

  return {
    developers,
    unresolvedCount: developers.filter((d) => d.unresolved).length,
    totalDevs: developers.length,
    warnings,
  };
}

export function getDeveloperByKey(devs: Developer[], key: string): Developer | undefined {
  return devs.find((d) => d.key === key);
}
