/**
 * Sandbox mode — when enabled, blocks dangerous tools:
 *   - write-struct
 *   - send-rpc
 *   - inject-lua-script (only save is allowed)
 *   - inject-script (connector-side; the connector should respect sandbox too)
 *   - execute-lua (anything could happen)
 *   - eval-return (anything could happen)
 *   - send-dialog-response, send-chat, press-key
 *
 * Enabled via:
 *   - CLI flag:  --sandbox
 *   - Env var:   SAMP_MCP_SANDBOX=1
 *
 * When sandbox is on, the bridge responds with an error instead of dispatching.
 */

const SANDBOX_TOOLS = new Set([
  "write-struct",
  "send-rpc",
  "inject-lua-script",
  "execute-lua",
  "eval-return",
  "send-dialog-response",
  "send-chat",
  "press-key",
]);

let sandboxEnabled = false;

export function initSandbox(): void {
  if (process.env.SAMP_MCP_SANDBOX === "1" || process.env.SAMP_MCP_SANDBOX === "true") {
    sandboxEnabled = true;
  }
  // CLI flag check (set by index.ts before calling this)
  if (process.argv.includes("--sandbox")) {
    sandboxEnabled = true;
  }
  if (sandboxEnabled) {
    process.stderr.write(
      "[samp-mcp] SANDBOX MODE ON — write/inject/send tools are blocked\n",
    );
  }
}

export function isSandboxed(): boolean {
  return sandboxEnabled;
}

export function setSandbox(on: boolean): void {
  sandboxEnabled = on;
}

export function isToolBlocked(tool: string): boolean {
  return sandboxEnabled && SANDBOX_TOOLS.has(tool);
}

export function listBlockedTools(): string[] {
  return Array.from(SANDBOX_TOOLS).sort();
}
