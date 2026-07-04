/**
 * get-server-profile — match current server against known profiles database.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  sendAndWait, stringify, toolTextResponse,
  withClientStamp, resolveClientId, type ToolRegister,
} from "../factory.js";
import { clientContextSchema } from "../schemas.js";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const here = fileURLToPath(import.meta.url);
const projectRoot = here.replace(/[/\\]dist[/\\].*$/, "").replace(/[/\\]src[/\\].*$/, "");
const profilesPath = join(projectRoot, "resources", "server-profiles.json");

let cachedProfiles: { servers: unknown[] } | null = null;
let cachedAt = 0;

async function loadProfiles(): Promise<{ servers: unknown[] }> {
  if (cachedProfiles && Date.now() - cachedAt < 60_000) return cachedProfiles;
  try {
    const raw = await readFile(profilesPath, "utf8");
    const parsed = JSON.parse(raw);
    cachedProfiles = { servers: (parsed as { servers?: unknown[] }).servers ?? [] };
    cachedAt = Date.now();
    return cachedProfiles;
  } catch {
    cachedProfiles = { servers: [] };
    cachedAt = Date.now();
    return cachedProfiles;
  }
}

interface ServerProfile {
  id: string;
  name: string;
  hostnamePatterns: string[];
  sampVersion: string;
  commonDialogIds?: Array<{ id: number; description: string; autoResponse?: string }>;
  commonCommands?: string[];
  rpcPatterns?: Array<{ id: number; name: string; direction: string }>;
  notes?: string;
}

export const register: ToolRegister = (server) => {
  server.tool(
    "get-server-profile",
    "Look up the currently connected server against the known profiles database (resources/server-profiles.json). Returns: hostname, ip, port, mode, plus matched profile (if found) with commonDialogIds, commonCommands, rpcPatterns, notes. Use this when first connecting to a known server (Arizona RP, SRV, Phoenix, etc.) to skip discovery — the AI immediately knows what dialog ids mean and what commands the server has. Submit PRs to add more servers to resources/server-profiles.json.",
    { ...clientContextSchema.shape },
    async (args) => {
      const clientId = resolveClientId(args.clientId);
      try {
        // Get current server info from connector
        const serverInfo = await sendAndWait<{
          hostname: string;
          ip: string;
          port: number;
          mode: string;
        }>({
          type: "get-server-profile",
          clientId,
          timeoutMs: 5_000,
        });

        // Match against profiles DB
        const db = await loadProfiles();
        const servers = (db.servers as ServerProfile[]) || [];
        let matched: ServerProfile | null = null;
        if (serverInfo.hostname) {
          for (const s of servers) {
            for (const pat of s.hostnamePatterns || []) {
              if (serverInfo.hostname.toLowerCase().includes(pat.toLowerCase())) {
                matched = s;
                break;
              }
            }
            if (matched) break;
          }
        }

        return toolTextResponse(
          withClientStamp(
            stringify({
              connectedTo: serverInfo,
              matchedProfile: matched,
              allKnownProfilesCount: servers.length,
              hint: matched
                ? "Profile matched — use the commonDialogIds and rpcPatterns to skip discovery."
                : "No profile match. Use discover-server to learn the server, then consider submitting the findings to resources/server-profiles.json.",
            }),
            clientId,
          ),
        );
      } catch (e) {
        return toolTextResponse(`get-server-profile failed: ${(e as Error).message}`);
      }
    },
  );
};
