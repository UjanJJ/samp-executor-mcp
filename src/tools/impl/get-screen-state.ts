/**
 * get-screen-state — what's currently on the SAMP screen.
 * Returns: cursorActive, scoreboardOpen, chatOpen, dialogActive, dialog (if open:
 * id/caption/body up to 2000 chars), visiblePlayers (first 50 with nick/score/ping).
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  sendAndWait, formatToolText, stringify, toolTextResponse,
  withClientStamp, resolveClientId, type ToolRegister,
} from "../factory.js";
import { clientContextSchema, maxOutputCharsSchema } from "../schemas.js";

export const register: ToolRegister = (server) => {
  server.tool(
    "get-screen-state",
    "Snapshot of the current SAMP UI: cursorActive, scoreboardOpen, chatOpen, dialogActive. If a dialog is open, returns its id, caption, and body text (up to 2000 chars). Also lists first 50 visible SAMP players (id, nickname, score, ping). Use this BEFORE sending input to verify the expected UI is showing — e.g. confirm dialog id matches before send-dialog-response.",
    {
      ...clientContextSchema.shape,
      maxOutputChars: maxOutputCharsSchema,
    },
    async (args) => {
      const clientId = resolveClientId(args.clientId);
      try {
        const result = await sendAndWait<unknown>({
          type: "get-screen-state",
          clientId,
          timeoutMs: 5_000,
        });
        return toolTextResponse(
          withClientStamp(formatToolText(stringify(result), args.maxOutputChars ?? 6000), clientId),
        );
      } catch (e) {
        return toolTextResponse(`get-screen-state failed: ${(e as Error).message}`);
      }
    },
  );
};
