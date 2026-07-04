/**
 * inject-lua-script — save (optional) + loadstring a Lua script in the
 * connected Moonloader immediately.
 *
 * Two modes:
 *   1. path only              — load an already-saved script (or one in moonloader/)
 *   2. path + source          — save to scripts/ first, then inject
 *   3. source only (no path)  — ad-hoc inject, no persistence
 *
 * The connector writes the source to moonloader/<basename> (so the file
 * survives a game restart) and loadstrings it in a fresh thread.
 *
 * Returns: { ok, savedPath, loadedAt }
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  sendAndWait,
  stringify,
  toolTextResponse,
  withClientStamp,
  resolveClientId,
  type ToolRegister,
} from "../factory.js";
import { clientContextSchema } from "../schemas.js";
import { writeFile, mkdir, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join, normalize, resolve } from "node:path";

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
    "inject-lua-script",
    "Inject (loadstring) a Lua script in the connected Moonloader immediately. Two modes: (1) path only — load an already-saved script from scripts/; (2) path + source — save first, then inject. The connector writes the source to moonloader/<basename> and loadstrings it in a fresh thread, so the script survives a game restart. Use this after iterating on save-lua-script to test your code live. Returns {ok, savedPath, loadedAt}.",
    {
      path: z
        .string()
        .optional()
        .describe("Relative path under scripts/. If omitted, source is required (ad-hoc inject)."),
      source: z
        .string()
        .optional()
        .describe("Lua source. If omitted, the saved file at `path` is loaded. If both given, source is saved to path first, then injected."),
      overwrite: z
        .boolean()
        .default(true)
        .describe("If true (default), overwrites the saved file when path+source are both given."),
      ...clientContextSchema.shape,
    },
    async (args) => {
      const clientId = resolveClientId(args.clientId);
      let source = args.source;
      let path = args.path;

      if (!source && !path) {
        return toolTextResponse("inject-lua-script: provide path and/or source.");
      }

      // If source given, save to scripts/ first.
      if (source && path) {
        const full = safePath(path);
        if (!full) {
          return toolTextResponse(`inject-lua-script: invalid path: ${path}`);
        }
        try {
          try {
            await stat(full);
            if (!args.overwrite) {
              return toolTextResponse(
                `inject-lua-script: file exists, overwrite=false: ${path}`,
              );
            }
          } catch {
            /* ok */
          }
          await mkdir(dirname(full), { recursive: true });
          await writeFile(full, source, "utf8");
        } catch (e) {
          return toolTextResponse(`inject-lua-script: save failed: ${(e as Error).message}`);
        }
      } else if (!source && path) {
        const full = safePath(path);
        if (!full) {
          return toolTextResponse(`inject-lua-script: invalid path: ${path}`);
        }
        try {
          source = await (await import("node:fs/promises")).readFile(full, "utf8");
        } catch (e) {
          return toolTextResponse(`inject-lua-script: read failed: ${(e as Error).message}`);
        }
      } else if (source && !path) {
        path = `__ad_hoc_${Date.now()}.lua`;
      }

      try {
        const result = await sendAndWait<unknown>({
          type: "inject-script",
          data: { path, source },
          clientId,
          timeoutMs: 15_000,
        });
        return toolTextResponse(
          withClientStamp(stringify(result), clientId),
        );
      } catch (e) {
        return toolTextResponse(`inject-lua-script failed: ${(e as Error).message}`);
      }
    },
  );
};
