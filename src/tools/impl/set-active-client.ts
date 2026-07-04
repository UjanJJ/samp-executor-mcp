/**
 * set-active-client — route future tool calls to a specific connected SAMP client.
 * Accepts an exact clientId or a unique prefix (matched on clientId or nickname).
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  toolTextResponse,
  type ToolRegister,
} from "../factory.js";
import {
  setActiveClient,
  formatClientList,
} from "../../bridge/handlers/shared/registry.js";

export const register: ToolRegister = (server) => {
  server.tool(
    "set-active-client",
    "Route future tool calls to a specific connected SAMP client. Accepts an exact clientId or a unique prefix (matched against clientId or nickname). If multiple clients match the prefix, returns the list and asks the model to disambiguate.",
    {
      prefix: z
        .string()
        .min(1)
        .describe("clientId (exact) or unique prefix (e.g. first 8 chars) or nickname prefix."),
    },
    async ({ prefix }) => {
      const c = setActiveClient(prefix);
      if (c) {
        return toolTextResponse(
          `Active client set to [${c.clientId}] ${c.nickname ?? ""} @ ${c.hostname ?? "no server"}`,
        );
      }
      return toolTextResponse(
        `No unique client matched "${prefix}". Connected clients:\n${formatClientList()}`,
      );
    },
  );
};
