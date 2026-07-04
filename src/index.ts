#!/usr/bin/env node

/**
 * samp-mcp — entry point.
 *
 * Boots a Model Context Protocol server over stdio and a sidecar HTTP+WS
 * bridge on port 16385 for the Moonloader connector.
 *
 * Usage:
 *   node dist/index.js
 *
 * In package.json scripts:
 *   npm start        # runs the compiled version
 *   npm run start:dev  # runs via tsx (no build step)
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { registerAllTools, INSTRUCTIONS } from "./tools/index.js";
import { boot } from "./bridge/boot.js";

async function main(): Promise<void> {
  // Start the bridge (HTTP+WS server) first — the connector.lua connects to it.
  boot();

  // Then start the MCP server on stdio.
  const server = new McpServer({
    name: "samp-mcp",
    version: "0.1.0",
  });

  registerAllTools(server);

  // The instructions are written to stderr so they're visible in MCP client logs.
  process.stderr.write(`[samp-mcp] ${INSTRUCTIONS.length} chars of instructions available\n`);

  const transport = new StdioServerTransport();
  await server.connect(transport);

  process.stderr.write(
    "[samp-mcp] MCP server connected on stdio. Bridge on http://127.0.0.1:16385.\n",
  );
  process.stderr.write(
    "[samp-mcp] Load connector.lua in Moonloader to connect a SAMP client.\n",
  );
}

main().catch((e: unknown) => {
  console.error("[samp-mcp] fatal:", e);
  process.exit(1);
});
