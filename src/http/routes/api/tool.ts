/**
 * POST /api/tool — invoke any MCP tool via HTTP.
 *
 * Body: { tool: string, args?: object }
 * Returns: { ok: boolean, output?: any, error?: string }
 *
 * This lets external scripts (curl, Python, Postman) use the same tools
 * as MCP clients. Useful for automation without restarting the AI client.
 *
 * For tool-call recording, this endpoint records the call like any other.
 */

import http from "node:http";
import { readBody, json, respondError } from "./_helpers.js";
import {
  listToolCalls,
  getToolCallStats,
  clearToolCalls,
} from "../../../bridge/handlers/shared/tool-call-recorder.js";
import { isSandboxed, isToolBlocked, listBlockedTools } from "../../../bridge/handlers/shared/sandbox.js";

export async function POST(
  req: http.IncomingMessage,
  res: http.ServerResponse,
): Promise<void> {
  const url = new URL(req.url ?? "/", "http://localhost");
  const action = url.searchParams.get("action") ?? "invoke";

  if (action === "stats") {
    json(res, 200, { ok: true, stats: getToolCallStats(), sandboxed: isSandboxed() });
    return;
  }

  if (action === "clear") {
    clearToolCalls();
    json(res, 200, { ok: true, cleared: true });
    return;
  }

  if (action === "list") {
    const limit = parseInt(url.searchParams.get("limit") ?? "100", 10);
    json(res, 200, { ok: true, calls: listToolCalls(limit) });
    return;
  }

  if (action === "sandbox") {
    json(res, 200, {
      ok: true,
      sandboxed: isSandboxed(),
      blockedTools: listBlockedTools(),
    });
    return;
  }

  if (action !== "invoke") {
    respondError(res, 400, `unknown action: ${action}`);
    return;
  }

  // Invoke a tool by name. We don't import every tool here — instead we
  // look up the registered tool from the MCP server. But that's not trivially
  // accessible. Simplest: maintain a registry of externally-callable tools.
  const body = await readBody(req);
  let parsed: { tool?: string; args?: Record<string, unknown> };
  try {
    parsed = JSON.parse(body);
  } catch {
    respondError(res, 400, "invalid JSON body");
    return;
  }
  const toolName = parsed.tool;
  if (!toolName) {
    respondError(res, 400, "missing `tool` field");
    return;
  }

  // Sandbox check.
  if (isToolBlocked(toolName)) {
    respondError(
      res,
      403,
      `Tool "${toolName}" is blocked in sandbox mode. Restart without --sandbox to enable.`,
    );
    return;
  }

  // Use the external tool registry.
  const { callToolExternally } = await import("./_tool-registry.js");
  try {
    const result = await callToolExternally(toolName, parsed.args ?? {});
    json(res, 200, { ok: true, output: result });
  } catch (e) {
    json(res, 200, { ok: false, error: (e as Error).message });
  }
}

export async function GET(
  req: http.IncomingMessage,
  res: http.ServerResponse,
): Promise<void> {
  const url = new URL(req.url ?? "/", "http://localhost");
  const action = url.searchParams.get("action") ?? "list";
  if (action === "stats") {
    json(res, 200, { ok: true, stats: getToolCallStats(), sandboxed: isSandboxed() });
    return;
  }
  if (action === "sandbox") {
    json(res, 200, {
      ok: true,
      sandboxed: isSandboxed(),
      blockedTools: listBlockedTools(),
    });
    return;
  }
  // default: list recent
  const limit = parseInt(url.searchParams.get("limit") ?? "100", 10);
  json(res, 200, { ok: true, calls: listToolCalls(limit) });
}
