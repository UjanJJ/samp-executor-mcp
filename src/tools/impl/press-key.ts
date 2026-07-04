/**
 * press-key — simulate a key press in the game.
 *
 * Two modes:
 *   - virtualKey: a Windows virtual key code (e.g. 0x0D = Enter, 0x1B = Esc,
 *     0x20 = Space, 0x59 = Y). Simulated at the OS level via keybd_event.
 *   - sampControl: a SAMP-defined control key (e.g. 'KEY_YES', 'KEY_NO',
 *     'KEY_LOOK_BEHIND', 'KEY_SUBMISSION', etc.) — sent via SAMP's
 *     keysync RPC.
 *
 * Duration: hold time in ms (default 50).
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

export const register: ToolRegister = (server) => {
  server.tool(
    "press-key",
    "Simulate a key press. Two modes: (1) virtualKey — a Windows VK code (e.g. 13 = Enter, 27 = Esc, 32 = Space, 89 = Y, 9 = Tab). (2) sampControl — a SAMP control key name like 'KEY_YES', 'KEY_NO', 'KEY_LOOK_BEHIND', 'KEY_SUBMISSION'. Provide one of the two. durationMs: hold time (default 50ms).",
    {
      virtualKey: z.number().int().min(0).max(255).optional(),
      sampControl: z.string().optional(),
      durationMs: z.number().int().min(1).max(5000).default(50),
      ...clientContextSchema?.shape,
    },
    async (args) => {
      const clientId = resolveClientId(args.clientId);
      if (args.virtualKey === undefined && !args.sampControl) {
        return toolTextResponse(
          "press-key: provide either `virtualKey` or `sampControl`.",
        );
      }
      try {
        const result = await sendAndWait<unknown>({
          type: "press-key",
          data: {
            virtualKey: args.virtualKey,
            sampControl: args.sampControl,
            durationMs: args.durationMs,
          },
          clientId,
          timeoutMs: 5_000,
        });
        return toolTextResponse(
          withClientStamp(stringify(result), clientId),
        );
      } catch (e) {
        return toolTextResponse(`press-key failed: ${(e as Error).message}`);
      }
    },
  );
};
