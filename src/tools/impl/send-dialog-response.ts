/**
 * send-dialog-response — respond to a currently-open SAMP dialog.
 *
 * Either specify dialogId explicitly, or omit to target the currently-active
 * dialog. button: 1 = left (OK), 2 = right (Cancel), 0 = close.
 * listItem: index for list dialogs. inputText: for input dialogs.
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
    "send-dialog-response",
    "Respond to a currently-open SAMP dialog. If dialogId is omitted, targets the active dialog (use sampGetCurrentDialogId). button: 1 = left/OK, 2 = right/Cancel, 0 = close (ESC). listItem: 0-based index for list-type dialogs. inputText: text for input dialogs.",
    {
      dialogId: z.number().int().min(0).max(65535).optional(),
      button: z.number().int().min(0).max(2),
      listItem: z.number().int().min(0).default(0).optional(),
      inputText: z.string().default(""),
      ...clientContextSchema?.shape,
    },
    async (args) => {
      const clientId = resolveClientId(args.clientId);
      try {
        const result = await sendAndWait<unknown>({
          type: "send-dialog-response",
          data: {
            dialogId: args.dialogId,
            button: args.button,
            listItem: args.listItem,
            inputText: args.inputText,
          },
          clientId,
          timeoutMs: 5_000,
        });
        return toolTextResponse(
          withClientStamp(stringify(result), clientId),
        );
      } catch (e) {
        return toolTextResponse(`send-dialog-response failed: ${(e as Error).message}`);
      }
    },
  );
};
