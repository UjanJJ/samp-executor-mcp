/**
 * save-lua-script — persist a Lua script to the AI's workspace.
 *
 * The script is saved to <projectRoot>/scripts/<path>. Subdirectories are
 * created on demand. Use inject-lua-script to also loadstring it in the
 * running Moonloader immediately.
 *
 * ⚠️ Path safety: paths are validated to stay under scripts/. No absolute
 * paths, no "..", no drive letters.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  toolTextResponse,
  withClientStamp,
  type ToolRegister,
} from "../factory.js";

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
    "save-lua-script",
    "Save a Lua script to the AI's persistent workspace (projectRoot/scripts/<path>). Subdirectories are created on demand. Path is RELATIVE (e.g. 'my_script.lua' or 'libs/utils.lua') and must end in .lua or .luau. If the file exists, pass overwrite:true to replace. Use inject-lua-script to also loadstring it in the running Moonloader immediately. After save, the file is visible in the website's Scripts panel and can be injected later.",
    {
      path: z
        .string()
        .min(1)
        .describe("Relative path under scripts/. Must end in .lua or .luau. No '..' or absolute paths."),
      source: z.string().min(1).describe("Lua source code."),
      overwrite: z
        .boolean()
        .default(false)
        .describe("If false and the file exists, returns a 409-style error."),
    },
    async (args) => {
      const full = safePath(args.path);
      if (!full) {
        return toolTextResponse(`save-lua-script: invalid path: ${args.path}`);
      }
      try {
        try {
          await stat(full);
          if (!args.overwrite) {
            return toolTextResponse(
              `save-lua-script: already exists: ${args.path} (pass overwrite:true to replace)`,
            );
          }
        } catch {
          /* doesn't exist — proceed */
        }
        await mkdir(dirname(full), { recursive: true });
        await writeFile(full, args.source, "utf8");
        const st = await stat(full);
        return toolTextResponse(
          withClientStamp(
            `saved: ${args.path} (${args.source.length} bytes, ${st.mtimeMs} ms epoch)\n` +
              `Inject with: inject-lua-script(path="${args.path}")`,
          ),
        );
      } catch (e) {
        return toolTextResponse(`save-lua-script failed: ${(e as Error).message}`);
      }
    },
  );
};
