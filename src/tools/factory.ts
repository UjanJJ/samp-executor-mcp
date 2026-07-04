/**
 * Tool factory — boilerplate helpers shared by every tool implementation.
 *
 *   - sendAndWait: dispatch to active client, format the output, prepend a
 *     "[client=... server=...]" stamp so the LLM doesn't blend stale context
 *     across clients.
 *   - sendFireAndForget: dispatch without waiting (for `execute-lua`).
 *   - formatToolText: head+tail truncate long output to fight lost-in-the-middle.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { dispatch, dispatchFireAndForget } from "../bridge/handlers/shared/communication.js";
import {
  getActiveClient,
  getClient,
  setActiveClient,
  clientStamp,
} from "../bridge/handlers/shared/registry.js";
import { isToolBlocked, isSandboxed } from "../bridge/handlers/shared/sandbox.js";

export interface SendAndWaitOpts {
  type: string;
  data?: unknown;
  timeoutMs?: number;
  clientId?: string;
  failureMessage?: string;
  maxOutputChars?: number;
  /** If false, don't prepend the [client=...] stamp. */
  stampClient?: boolean;
}

/**
 * sendAndWait — dispatch to active client.
 * Honors sandbox mode: blocked tools throw with a clear error.
 */
export async function sendAndWait<T = unknown>(
  opts: SendAndWaitOpts,
): Promise<T> {
  if (isToolBlocked(opts.type)) {
    throw new Error(
      `Tool "${opts.type}" is blocked in sandbox mode. Restart without --sandbox to enable.`,
    );
  }
  return dispatch<T>(opts.type, opts.data ?? {}, {
    clientId: opts.clientId,
    timeoutMs: opts.timeoutMs,
  });
}

export function sendFireAndForget(
  type: string,
  data: unknown = {},
  clientId?: string,
): { ok: boolean; error?: string } {
  if (isToolBlocked(type)) {
    return {
      ok: false,
      error: `Tool "${type}" is blocked in sandbox mode. Restart without --sandbox to enable.`,
    };
  }
  return dispatchFireAndForget(type, data, { clientId });
}

/** Truncate long text by keeping head + tail with a middle-omission marker. */
export function formatToolText(
  text: string,
  maxChars: number = 6000,
): string {
  if (text.length <= maxChars) return text;
  const head = Math.floor(maxChars * 0.6);
  const tail = maxChars - head;
  const omitted = text.length - maxChars;
  return (
    text.slice(0, head) +
    `\n\n…[omitted ${omitted} chars]…\n\n` +
    text.slice(text.length - tail)
  );
}

/** Prepend a one-line client stamp so the model doesn't blend clients. */
export function withClientStamp(text: string, clientId?: string): string {
  const c = (clientId ? getClient(clientId) : undefined) ?? getActiveClient();
  if (!c) return text;
  return `${clientStamp(c)}\n${text}`;
}

/** Convert any value to a string for toolTextResponse. */
export function stringify(v: unknown): string {
  if (typeof v === "string") return v;
  if (v === undefined) return "(undefined)";
  if (v === null) return "(null)";
  try {
    return JSON.stringify(v, null, 2);
  } catch {
    return String(v);
  }
}

/** Convenience: build a TextContent response. */
export function toolTextResponse(text: string): {
  content: Array<{ type: "text"; text: string }>;
} {
  return { content: [{ type: "text", text }] };
}

/** Helper used by every tool file to register itself. */
export type ToolRegister = (server: McpServer) => void;

/** Helper for resolving clientId from optional hint. */
export function resolveClientId(hint?: string): string | undefined {
  if (!hint) return undefined;
  const exact = getClient(hint);
  if (exact) return exact.clientId;
  const matched = setActiveClient(hint);
  return matched?.clientId;
}

/** Expose sandbox state for tools that want to mention it in their output. */
export { isSandboxed };

