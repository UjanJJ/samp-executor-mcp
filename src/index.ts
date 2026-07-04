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
import { startWatcher } from "./bridge/handlers/shared/hot-reload-watcher.js";
import { initSandbox, isSandboxed, listBlockedTools } from "./bridge/handlers/shared/sandbox.js";

async function main(): Promise<void> {
  // Initialize sandbox mode from env / CLI flag.
  initSandbox();

  // Start the bridge (HTTP+WS server) first — the connector.lua connects to it.
  boot();

  // Start hot-reload watcher (auto-reloads scripts/ changes in Moonloader).
  // Disabled in sandbox mode (no injects allowed there).
  if (!isSandboxed()) {
    startWatcher();
  }

  // Then start the MCP server on stdio.
  const server = new McpServer({
    name: "samp-mcp",
    version: "0.2.0",
  });

  registerAllTools(server);

  // The instructions are written to stderr so they're visible in MCP client logs.
  if (isSandboxed()) {
    process.stderr.write(
      `[samp-mcp] Blocked tools in sandbox: ${listBlockedTools().join(", ")}\n`,
    );
  }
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
