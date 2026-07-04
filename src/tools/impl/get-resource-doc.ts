/**
 * get-resource-doc — read a documentation file from resources/.
 * Available: 'samp-functions.md', 'sampev-events.md', 'memory-layout.md'.
 * These docs give the AI exhaustive reference for writing SAMP scripts.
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
import { join } from "node:path";

const here = fileURLToPath(import.meta.url);
const projectRoot = here.replace(/[/\\]dist[/\\].*$/, "").replace(/[/\\]src[/\\].*$/, "");
const resourcesDir = join(projectRoot, "resources");

const VALID_DOCS = [
  "sampev-events.md",
  "memory-layout.md",
] as const;

export const register: ToolRegister = (server) => {
  server.tool(
    "get-resource-doc",
    `Read a documentation file from the resources/ directory. Available: ${VALID_DOCS.map(d => `'${d}'`).join(", ")}. Returns the markdown source. Use this when you need exhaustive reference: sampev-events.md lists all hookable SAMP events with signatures and examples; memory-layout.md lists all known SAMP 0.3.7 R3 memory offsets (pools, CPed/CVehicle fields, camera, globals). For the function reference DB, use get-samp-function-reference instead (it's searchable).`,
    {
      doc: z.enum(VALID_DOCS).describe("Which doc to read."),
      maxOutputChars: maxOutputCharsSchema,
    },
    async (args) => {
      try {
        const source = await readFile(join(resourcesDir, args.doc), "utf8");
        return toolTextResponse(
          withClientStamp(formatToolText(source, args.maxOutputChars ?? 10000)),
        );
      } catch (e) {
        return toolTextResponse(`get-resource-doc failed: ${(e as Error).message}`);
      }
    },
  );
};
