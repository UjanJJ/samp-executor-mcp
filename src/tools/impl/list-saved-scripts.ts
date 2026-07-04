/**
 * list-saved-scripts — list scripts in the AI's workspace (projectRoot/scripts/).
 *
 * Returns each script's path, size, mtime, line count. Cheap call.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  toolTextResponse,
  withClientStamp,
  type ToolRegister,
} from "../factory.js";
import { readdir, stat, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const here = fileURLToPath(import.meta.url);
const projectRoot = here.replace(/[/\\]dist[/\\].*$/, "").replace(/[/\\]src[/\\].*$/, "");
const scriptsDir = join(projectRoot, "scripts");

async function walk(
  root: string,
  prefix: string,
): Promise<Array<{ path: string; size: number; mtime: number; lines: number }>> {
  const out: Array<{ path: string; size: number; mtime: number; lines: number }> = [];
  let entries: string[] = [];
  try {
    entries = await readdir(root);
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = join(root, entry);
    const rel = prefix ? `${prefix}/${entry}` : entry;
    const st = await stat(full);
    if (st.isDirectory()) {
      out.push(...(await walk(full, rel)));
    } else if (entry.endsWith(".lua") || entry.endsWith(".luau")) {
      const src = await readFile(full, "utf8");
      out.push({
        path: rel,
        size: src.length,
        mtime: st.mtimeMs,
        lines: src.split("\n").length,
      });
    }
  }
  return out;
}

export const register: ToolRegister = (server) => {
  server.tool(
    "list-saved-scripts",
    "List Lua scripts saved in the AI workspace (projectRoot/scripts/). Returns each script's path, size, mtime, and line count. Use get-saved-script to fetch the source, save-lua-script to add/update, inject-lua-script to loadstring in Moonloader, delete-saved-script to remove.",
    {},
    async () => {
      try {
        const scripts = await walk(scriptsDir, "");
        if (scripts.length === 0) {
          return toolTextResponse(
            withClientStamp(
              "No saved scripts yet. Use save-lua-script(path='hello.lua', source='print(\"hi\")') to create your first.",
            ),
          );
        }
        const lines = scripts.map(
          (s) => `  ${s.path} — ${s.lines} lines, ${s.size} bytes, mtime ${new Date(s.mtime).toISOString()}`,
        );
        return toolTextResponse(
          withClientStamp(`Saved scripts (${scripts.length}):\n${lines.join("\n")}`),
        );
      } catch (e) {
        return toolTextResponse(`list-saved-scripts failed: ${(e as Error).message}`);
      }
    },
  );
};
