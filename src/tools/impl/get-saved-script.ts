/**
 * get-saved-script — fetch the source of a saved Lua script.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  formatToolText,
  toolTextResponse,
  withClientStamp,
  type ToolRegister,
} from "../factory.js";
import { maxOutputCharsSchema } from "../schemas.js";
import { readFile, stat } from "node:fs/promises";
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
    "get-saved-script",
    "Fetch the source of a saved Lua script from the AI workspace (projectRoot/scripts/). Supports line pagination via startLine/endLine/maxLines. Use list-saved-scripts to see what's available.",
    {
      path: z.string().min(1).describe("Relative path under scripts/."),
      startLine: z.number().int().min(1).default(1).optional(),
      endLine: z.number().int().min(1).optional(),
      maxLines: z.number().int().min(1).max(5000).default(500).optional(),
      maxOutputChars: maxOutputCharsSchema,
    },
    async (args) => {
      const full = safePath(args.path);
      if (!full) {
        return toolTextResponse(`get-saved-script: invalid path: ${args.path}`);
      }
      try {
        const src = await readFile(full, "utf8");
        const st = await stat(full);
        const lines = src.split("\n");
        const startL = args.startLine ?? 1;
        const endL = Math.min(args.endLine ?? startL + (args.maxLines ?? 500) - 1, lines.length);
        const slice = lines.slice(startL - 1, endL).join("\n");
        const header = `// ${args.path} — lines ${startL}-${endL} of ${lines.length} (${src.length} bytes, mtime ${new Date(st.mtimeMs).toISOString()})\n\n`;
        return toolTextResponse(
          withClientStamp(formatToolText(header + slice, args.maxOutputChars ?? 8000)),
        );
      } catch (e) {
        return toolTextResponse(`get-saved-script failed: ${(e as Error).message}`);
      }
    },
  );
};
