/**
 * delete-saved-script — remove a saved Lua script.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { toolTextResponse, withClientStamp, type ToolRegister } from "../factory.js";
import { unlink, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join, normalize, resolve } from "node:path";

const here = fileURLToPath(import.meta.url);
const projectRoot = here.replace(/[/\\]dist[/\\].*$/, "").replace(/[/\\]src[/\\].*$/, "");
const scriptsDir = join(projectRoot, "scripts");

function safePath(path: string): string | null {
  if (!path || typeof path !== "string") return null;
  if (path.startsWith("/") || path.startsWith("\\") || /^[a-zA-Z]:/.test(path)) return null;
  if (path.includes("..")) return null;
  if (!path.endsWith(".lua") && !path.endsWith(".luau")) return null;
  const normalized = normalize(path).replace(/\\/g, "/");
  const full = resolve(scriptsDir, normalized);
  if (!full.startsWith(scriptsDir)) return null;
  return full;
}

export const register: ToolRegister = (server) => {
  server.tool(
    "delete-saved-script",
    "Delete a saved Lua script from the AI workspace (projectRoot/scripts/). Irreversible. Returns {deleted: true, path}.",
    {
      path: z.string().min(1).describe("Relative path under scripts/."),
    },
    async (args) => {
      const full = safePath(args.path);
      if (!full) {
        return toolTextResponse(`delete-saved-script: invalid path: ${args.path}`);
      }
      try {
        await stat(full); // throws if missing
        await unlink(full);
        return toolTextResponse(
          withClientStamp(`deleted: ${args.path}`),
        );
      } catch (e) {
        return toolTextResponse(`delete-saved-script failed: ${(e as Error).message}`);
      }
    },
  );
};
