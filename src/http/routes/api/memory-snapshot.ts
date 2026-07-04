/**
 * Memory snapshot + diff API.
 *
 * POST /api/memory/snapshot?action=snapshot
 *   body: { name="before_dialog", pools=["ped","vehicle"], clientId? }
 *   Captures a snapshot of pool summaries + key field values for all entities.
 *   Returns snapshotId.
 *
 * POST /api/memory/snapshot?action=diff
 *   body: { from="before_dialog", to="after_dialog", clientId? }
 *   Returns the differences between two snapshots.
 *
 * GET  /api/memory/snapshot?action=list
 *   Returns all stored snapshots for the active client.
 *
 * GET  /api/memory/snapshot?action=get&name=...
 *   Returns a specific snapshot.
 *
 * DELETE /api/memory/snapshot?name=...
 *   Removes a snapshot.
 */

import http from "node:http";
import { dispatch } from "../../../bridge/handlers/shared/communication.js";
import { listClients } from "../../../bridge/handlers/shared/registry.js";
import { json, respondError, readBody } from "./_helpers.js";

// Snapshots are stored client-side (in connector.lua memory).
// The server just relays the commands.

export async function GET(
  req: http.IncomingMessage,
  res: http.ServerResponse,
): Promise<void> {
  const url = new URL(req.url ?? "/", "http://localhost");
  const action = url.searchParams.get("action") ?? "list";
  const clients = listClients();
  if (clients.length === 0) {
    respondError(res, 503, "no SAMP client connected");
    return;
  }
  const name = url.searchParams.get("name") ?? "";
  try {
    const result = await dispatch<unknown>(
      "memory-snapshot",
      { action, name },
      { timeoutMs: 5_000 },
    );
    json(res, 200, { ok: true, ...((result as Record<string, unknown>) ?? {}) });
  } catch (e) {
    respondError(res, 500, (e as Error).message);
  }
}

export async function POST(
  req: http.IncomingMessage,
  res: http.ServerResponse,
): Promise<void> {
  const url = new URL(req.url ?? "/", "http://localhost");
  const action = url.searchParams.get("action") ?? "snapshot";
  const body = await readBody(req);
  let parsed: { name?: string; from?: string; to?: string; pools?: string[]; clientId?: string };
  try {
    parsed = JSON.parse(body);
  } catch {
    respondError(res, 400, "invalid JSON body");
    return;
  }
  const clients = listClients();
  if (clients.length === 0) {
    respondError(res, 503, "no SAMP client connected");
    return;
  }
  try {
    const result = await dispatch<unknown>(
      "memory-snapshot",
      {
        action,
        name: parsed.name,
        from: parsed.from,
        to: parsed.to,
        pools: parsed.pools ?? ["ped", "vehicle", "samp-player"],
      },
      { clientId: parsed.clientId, timeoutMs: 15_000 },
    );
    json(res, 200, { ok: true, ...((result as Record<string, unknown>) ?? {}) });
  } catch (e) {
    respondError(res, 500, (e as Error).message);
  }
}

export async function DELETE(
  req: http.IncomingMessage,
  res: http.ServerResponse,
): Promise<void> {
  const url = new URL(req.url ?? "/", "http://localhost");
  const name = url.searchParams.get("name") ?? "";
  const clients = listClients();
  if (clients.length === 0) {
    respondError(res, 503, "no SAMP client connected");
    return;
  }
  try {
    const result = await dispatch<unknown>(
      "memory-snapshot",
      { action: "delete", name },
      { timeoutMs: 5_000 },
    );
    json(res, 200, { ok: true, ...((result as Record<string, unknown>) ?? {}) });
  } catch (e) {
    respondError(res, 500, (e as Error).message);
  }
}
