/**
 * list-clients — list connected SAMP clients, one compact line each.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { toolTextResponse, type ToolRegister } from "../factory.js";
import { formatClientList } from "../../bridge/handlers/shared/registry.js";

export const register: ToolRegister = (server) => {
  server.tool(
    "list-clients",
    "List all currently connected SAMP clients (each is one running Moonloader instance). Output: one compact line per client with active marker, clientId, nickname, server (hostname + IP:port), SAMP version, and transport.",
    {},
    async () => {
      return toolTextResponse(formatClientList());
    },
  );
};
