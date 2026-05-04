import { promises as fs } from "node:fs";
import { parse } from "yaml";
import { getEnv } from "./env";
import { memoize } from "./cache";

export type LoginEmailMap = Record<string, string>;

async function load(): Promise<LoginEmailMap> {
  const env = getEnv();
  try {
    const text = await fs.readFile(env.LOGIN_EMAIL_MAP_PATH, "utf8");
    const parsed = parse(text) ?? {};
    if (typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: LoginEmailMap = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "string") out[k.toLowerCase()] = v.toLowerCase();
    }
    return out;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw err;
  }
}

export function getIdentityMap(): Promise<LoginEmailMap> {
  return memoize("identity-map", 60, load);
}

export async function loginToEmail(login: string): Promise<string | undefined> {
  const map = await getIdentityMap();
  return map[login.toLowerCase()];
}
