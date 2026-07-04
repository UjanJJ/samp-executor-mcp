/**
 * get-template — fetch the source of a Lua template.
 * Reads from <projectRoot>/templates/<file>.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  formatToolText, toolTextResponse,
  withClientStamp, type ToolRegister,
} from "../factory.js";
import { maxOutputCharsSchema } from "../schemas.js";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join, normalize, resolve } from "node:path";

const here = fileURLToPath(import.meta.url);
const projectRoot = here.replace(/[/\\]dist[/\\].*$/, "").replace(/[/\\]src[/\\].*$/, "");
const templatesDir = join(projectRoot, "templates");

function safePath(file: string): string | null {
  if (!file || typeof file !== "string") return null;
  if (file.includes("..")) return null;
  if (!file.endsWith(".lua") && !file.endsWith(".luau")) return null;
  const normalized = normalize(file).replace(/\\/g, "/");
  const full = resolve(templatesDir, normalized);
  if (!full.startsWith(templatesDir)) return null;
  return full;
}

export const register: ToolRegister = (server) => {
  server.tool(
    "get-template",
    "Fetch the source code of a Lua template (from the templates/ directory). Use list-templates first to see what's available. The source is returned as plain text — modify it, then save via save-lua-script and inject via inject-lua-script. Templates are read-only references; to customize, save a copy to scripts/ with a new name.",
    {
      file: z.string().min(1).describe("Template filename (e.g. 'auto-drive.lua')."),
      maxOutputChars: maxOutputCharsSchema,
    },
    async (args) => {
      const full = safePath(args.file);
      if (!full) {
        return toolTextResponse(`get-template: invalid file: ${args.file}`);
      }
      try {
        const source = await readFile(full, "utf8");
        const header = `// template: ${args.file} (${source.length} bytes)\n// Modify and save via save-lua-script, then inject via inject-lua-script.\n\n`;
        return toolTextResponse(
          withClientStamp(formatToolText(header + source, args.maxOutputChars ?? 8000)),
        );
      } catch (e) {
        return toolTextResponse(`get-template failed: ${(e as Error).message}`);
      }
    },
  );
};
