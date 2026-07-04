/**
 * Communication core — dispatching commands to clients and awaiting responses.
 *
 * Two transport paths:
 *   - WebSocket: send {id,type,data} as JSON, await a {id,...} response.
 *   - HTTP: push the command onto the client's pendingHttpCommands queue;
 *     the long-poll /poll endpoint will drain it, and /respond posts the answer.
 */

import { randomUUID } from "node:crypto";
import type {
  SAMPClient,
  SAMPResponse,
  PendingResponse,
  PendingCommand,
  DispatchResult,
} from "../../types.js";
import {
  getClient,
  getActiveClient,
  listClients,
} from "./registry.js";
import { DEFAULT_DISPATCH_TIMEOUT } from "../../types.js";

/** Send a command to a specific client and await its response. */
export function SendToClientAndWait(
  client: SAMPClient,
  type: string,
  data: unknown,
  timeoutMs: number = DEFAULT_DISPATCH_TIMEOUT,
): Promise<SAMPResponse> {
  const id = randomUUID();
  return new Promise<SAMPResponse>((resolve, reject) => {
    const timer = setTimeout(() => {
      client.pending.delete(id);
      reject(
        new Error(
          `timeout after ${timeoutMs}ms waiting for response to "${type}" from client ${client.clientId}`,
        ),
      );
    }, timeoutMs);

    const pending: PendingResponse = {
      resolve,
      reject,
      timer,
      startedAt: Date.now(),
    };
    client.pending.set(id, pending);

    const payload = JSON.stringify({ id, type, data });

    if (client.transport === "ws" && client.ws) {
      try {
        client.ws.send(payload);
      } catch (e) {
        clearTimeout(timer);
        client.pending.delete(id);
        reject(new Error(`failed to send on ws: ${(e as Error).message}`));
      }
    } else {
      // HTTP long-poll: enqueue and resolve the held poll if any.
      const cmd: PendingCommand = { id, type, data };
      client.pendingHttpCommands.push(cmd);
      if (client.pendingPollResolve) {
        const resolve = client.pendingPollResolve;
        client.pendingPollResolve = null;
        // Dequeue everything currently pending.
        const cmds = client.pendingHttpCommands.splice(0);
        resolve(cmds);
      }
    }
  });
}

/** Resolve a pending response when the client replies (via WS or HTTP /respond). */
export function handleSAMPResponse(res: SAMPResponse): void {
  // Look at all clients — responses don't carry clientId in the body
  // (the wire transport identifies them).
  for (const c of listClients()) {
    const p = c.pending.get(res.id);
    if (p) {
      clearTimeout(p.timer);
      c.pending.delete(res.id);
      p.resolve(res);
      c.lastSeen = Date.now();
      return;
    }
  }
  // No matching pending — drop silently (could be a stale duplicate).
}

/** Send a command to a specific client by id, fire-and-forget. */
export function SendToClient(
  clientId: string,
  type: string,
  data: unknown,
): DispatchResult {
  const client = getClient(clientId);
  if (!client) return { ok: false, error: `unknown client ${clientId}` };
  const payload = JSON.stringify({ id: randomUUID(), type, data });
  if (client.transport === "ws" && client.ws) {
    try {
      client.ws.send(payload);
      return { ok: true };
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
  }
  client.pendingHttpCommands.push({ id: randomUUID(), type, data });
  if (client.pendingPollResolve) {
    const resolve = client.pendingPollResolve;
    client.pendingPollResolve = null;
    const cmds = client.pendingHttpCommands.splice(0);
    resolve(cmds);
  }
  return { ok: true };
}

/**
 * Dispatch to the active client (or to an explicit clientId if data carries one).
 * Throws if no clients are connected.
 *
 * Wraps SendToClientAndWait with tool-call recording middleware.
 */
export async function dispatch<T = unknown>(
  type: string,
  data: unknown = {},
  opts: { clientId?: string; timeoutMs?: number } = {},
): Promise<T> {
  const client = opts.clientId
    ? getClient(opts.clientId)
    : getActiveClient();
  if (!client) {
    throw new Error(
      "No active SAMP client. Make sure Moonloader + connector.lua are loaded.",
    );
  }
  // Tool call recording — start
  let callId: number | null = null;
  try {
    // Lazy import to avoid circular dep at module load.
    const { recordToolCallStart } = await import("./tool-call-recorder.js");
    callId = recordToolCallStart(type, data, client.clientId);
  } catch {
    /* recorder not available — skip */
  }

  try {
    const res = await SendToClientAndWait(
      client,
      type,
      data,
      opts.timeoutMs ?? DEFAULT_DISPATCH_TIMEOUT,
    );
    if (!res.success) {
      throw new Error(res.error ?? `command "${type}" failed`);
    }
    // Tool call recording — success
    if (callId !== null) {
      try {
        const { recordToolCallEnd } = await import("./tool-call-recorder.js");
        const outSize = typeof res.output === "string"
          ? res.output.length
          : JSON.stringify(res.output ?? "").length;
        recordToolCallEnd(callId, true, null, outSize);
      } catch {
        /* ignore */
      }
    }
    return res.output as T;
  } catch (e) {
    // Tool call recording — failure
    if (callId !== null) {
      try {
        const { recordToolCallEnd } = await import("./tool-call-recorder.js");
        recordToolCallEnd(callId, false, (e as Error).message, 0);
      } catch {
        /* ignore */
      }
    }
    throw e;
  }
}

/** Fire-and-forget dispatch — no wait, no response. */
export function dispatchFireAndForget(
  type: string,
  data: unknown = {},
  opts: { clientId?: string } = {},
): DispatchResult {
  const client = opts.clientId
    ? getClient(opts.clientId)
    : getActiveClient();
  if (!client) {
    return { ok: false, error: "no active client" };
  }
  return SendToClient(client.clientId, type, data);
}
