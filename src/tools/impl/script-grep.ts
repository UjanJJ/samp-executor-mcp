/**
 * script-grep — regex/literal grep across all .lua files in moonloader/.
 *
 * Runs SERVER-SIDE over the cached script sources (refreshed by list-scripts
 * and get-script). If the cache is empty, the tool will first trigger a
 * client round-trip to populate it.
 *
 * Returns matching lines with file path, line number, and 1-2 context lines
 * on each side.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  toolTextResponse,
  withClientStamp,
  resolveClientId,
  type ToolRegister,
} from "../factory.js";
import { clientContextSchema, maxOutputCharsSchema } from "../schemas.js";
import {
  listScripts,
  getScript,
  upsertScript,
} from "../../bridge/handlers/shared/script-source-store.js";
import { dispatch } from "../../bridge/handlers/shared/communication.js";

interface GrepMatch {
  path: string;
  line: number;
  text: string;
  ctxBefore: string[];
  ctxAfter: string[];
}

export const register: ToolRegister = (server) => {
  server.tool(
    "script-grep",
    "Regex or literal grep across all .lua files in moonloader/. Runs SERVER-SIDE over the cached script sources (refreshed by list-scripts / get-script; if cache is empty, the tool populates it first via a client round-trip). Returns matching lines with file path, line number, and 1-2 context lines on each side. Use this to find: function definitions, RPC handler registrations, samp function calls, memory addresses, etc.",
    {
      pattern: z.string().min(1).describe("Regex (JS) or literal pattern."),
      isRegex: z.boolean().default(true),
      caseInsensitive: z.boolean().default(false),
      contextLines: z.number().int().min(0).max(10).default(2),
      fileGlob: z
        .string()
        .optional()
        .describe("Optional: only search files whose path matches this glob (e.g. 'libs/*.lua')."),
      limit: z.number().int().min(1).max(500).default(100),
      ...clientContextSchema?.shape,
      maxOutputChars: maxOutputCharsSchema,
    },
    async (args) => {
      const clientId = resolveClientId(args.clientId);
      if (!clientId) {
        return toolTextResponse("script-grep: no active client.");
      }

      // Ensure the cache is populated.
      let cached = listScripts(clientId);
      if (cached.length === 0) {
        try {
          const listing = await dispatch<{ files: Array<{ path: string; size: number; mtime: number }> }>(
            "list-scripts",
            { summaryOnly: false },
            { clientId, timeoutMs: 15_000 },
          );
          for (const f of listing.files ?? []) {
            try {
              const fetched = await dispatch<{ path: string; source: string; mtime: number }>(
                "get-script",
                { path: f.path, maxLines: 2000 },
                { clientId, timeoutMs: 10_000 },
              );
              upsertScript(clientId, fetched.path, fetched.source, fetched.mtime);
            } catch {
              // skip files that fail to fetch
            }
          }
          cached = listScripts(clientId);
        } catch (e) {
          return toolTextResponse(
            `script-grep: failed to populate cache: ${(e as Error).message}`,
          );
        }
      }

      // Compile the regex.
      let re: RegExp;
      try {
        re = new RegExp(args.pattern, args.caseInsensitive ? "i" : "");
      } catch (e) {
        return toolTextResponse(
          `script-grep: invalid regex: ${(e as Error).message}`,
        );
      }
      if (!args.isRegex) {
        // Literal: escape regex metachars.
        const escaped = args.pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        re = new RegExp(escaped, args.caseInsensitive ? "i" : "");
      }

      const matches: GrepMatch[] = [];
      const globRe = args.fileGlob ? globToRegex(args.fileGlob) : null;

      for (const entry of cached) {
        if (globRe && !globRe.test(entry.path)) continue;
        const lines = entry.source.split("\n");
        for (let i = 0; i < lines.length; i++) {
          if (re.test(lines[i])) {
            const ctx = Math.max(0, i - args.contextLines);
            const ctxEnd = Math.min(lines.length - 1, i + args.contextLines);
            matches.push({
              path: entry.path,
              line: i + 1,
              text: lines[i],
              ctxBefore: lines.slice(ctx, i),
              ctxAfter: lines.slice(i + 1, ctxEnd + 1),
            });
            if (matches.length >= args.limit) break;
          }
        }
        if (matches.length >= args.limit) break;
      }

      // Format as text.
      const lines: string[] = [];
      lines.push(`${matches.length} match(es) (limit ${args.limit}).`);
      for (const m of matches) {
        lines.push(`\n--- ${m.path}:${m.line} ---`);
        for (let i = 0; i < m.ctxBefore.length; i++) {
          lines.push(`  ${m.line - m.ctxBefore.length + i}: ${m.ctxBefore[i]}`);
        }
        lines.push(`> ${m.line}: ${m.text}`);
        for (let i = 0; i < m.ctxAfter.length; i++) {
          lines.push(`  ${m.line + 1 + i}: ${m.ctxAfter[i]}`);
        }
      }
      const text = lines.join("\n");
      return toolTextResponse(
        withClientStamp(text.slice(0, args.maxOutputChars ?? 6000), clientId),
      );
    },
  );
};

function globToRegex(glob: string): RegExp {
  // Simple glob → regex: * → .*, ? → .
  const escaped = glob.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".");
  return new RegExp("^" + escaped + "$");
}

// `getScript` import is unused but kept for parity with the original code structure.
void getScript;
