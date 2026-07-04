/**
 * GET /api/server-profiles?ip=...&port=...&hostname=...
 *   Look up a known server profile by IP:port or hostname substring.
 *   Returns: { ok, profile: {...} | null, allProfiles: [...] }
 *
 * Server profiles are stored in resources/server-profiles.json and contain:
 *   - ip, port, hostname patterns
 *   - commonDialogIds (with descriptions)
 *   - commonCommands
 *   - rpcPatterns (ids this server uses frequently)
 *   - notes
 */

import http from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { json, respondError } from "./_helpers.js";

const here = fileURLToPath(import.meta.url);
const projectRoot = here.replace(/[/\\]dist[/\\].*$/, "").replace(/[/\\]src[/\\].*$/, "");
const profilesPath = join(projectRoot, "resources", "server-profiles.json");

let cachedProfiles: unknown = null;
let cachedAt = 0;
const CACHE_MS = 60_000;

async function loadProfiles(): Promise<unknown> {
  if (cachedProfiles && Date.now() - cachedAt < CACHE_MS) return cachedProfiles;
  try {
    const raw = await readFile(profilesPath, "utf8");
    cachedProfiles = JSON.parse(raw);
    cachedAt = Date.now();
    return cachedProfiles;
  } catch {
    return { servers: [] };
  }
}

export async function GET(
  req: http.IncomingMessage,
  res: http.ServerResponse,
): Promise<void> {
  const url = new URL(req.url ?? "/", "http://localhost");
  const ip = url.searchParams.get("ip");
  const port = url.searchParams.get("port");
  const hostname = url.searchParams.get("hostname");

  const data = (await loadProfiles()) as {
    servers: Array<{
      id: string;
      name: string;
      ip?: string;
      port?: number;
      hostnamePatterns: string[];
      sampVersion: string;
      commonDialogIds?: Array<{ id: number; description: string; autoResponse?: string }>;
      commonCommands?: string[];
      rpcPatterns?: Array<{ id: number; name: string; direction: string }>;
      notes?: string;
    }>;
  };

  if (!ip && !hostname && !port) {
    // Return all profiles.
    json(res, 200, { ok: true, count: data.servers.length, servers: data.servers });
    return;
  }

  // Match by ip:port OR hostname substring.
  const matches = data.servers.filter((s) => {
    if (ip && s.ip && s.ip === ip) {
      if (port && s.port && s.port !== parseInt(port, 10)) return false;
      return true;
    }
    if (hostname && s.hostnamePatterns) {
      for (const pat of s.hostnamePatterns) {
        if (hostname.toLowerCase().includes(pat.toLowerCase())) return true;
      }
    }
    return false;
  });

  json(res, 200, {
    ok: true,
    query: { ip, port, hostname },
    matched: matches.length > 0,
    profile: matches[0] ?? null,
    allMatches: matches,
  });
}
