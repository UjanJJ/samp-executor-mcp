/**
 * Client registry — keeps track of connected Moonloader clients.
 *
 * Reuses a clientId on reconnect (so the AI client doesn't lose context),
 * and supports prefix matching for "set-active-client".
 */

import type { ClientRegistration, SAMPClient } from "../../types.js";
import { BRIDGE_PORT } from "../../types.js";

const clients = new Map<string, SAMPClient>();
let activeClientId: string | null = null;

export function registerClient(reg: ClientRegistration): SAMPClient {
  const existing = clients.get(reg.clientId);
  if (existing) {
    // Reuse the existing slot — refresh metadata.
    existing.nickname = reg.nickname;
    existing.sampVersion = reg.sampVersion;
    existing.serverIp = reg.serverIp;
    existing.serverPort = reg.serverPort;
    existing.hostname = reg.hostname;
    existing.transport = reg.transport;
    existing.lastSeen = Date.now();
    return existing;
  }
  const client: SAMPClient = {
    ...reg,
    ws: null,
    pendingHttpCommands: [],
    pendingPollResolve: null,
    pending: new Map(),
    lastSeen: Date.now(),
    connectedAt: Date.now(),
  };
  clients.set(reg.clientId, client);
  if (activeClientId === null) activeClientId = client.clientId;
  return client;
}

export function unregisterClient(clientId: string): void {
  const c = clients.get(clientId);
  if (!c) return;
  // Reject any pending responses — the client is gone.
  for (const p of c.pending.values()) {
    clearTimeout(p.timer);
    p.reject(new Error(`client ${clientId} disconnected`));
  }
  c.pending.clear();
  clients.delete(clientId);
  if (activeClientId === clientId) {
    // Pick a new active client (any remaining).
    activeClientId = clients.values().next().value?.clientId ?? null;
  }
}

export function getClient(clientId: string): SAMPClient | undefined {
  return clients.get(clientId);
}

export function listClients(): SAMPClient[] {
  return Array.from(clients.values());
}

export function getActiveClient(): SAMPClient | undefined {
  if (activeClientId) return clients.get(activeClientId);
  return undefined;
}

export function setActiveClient(prefix: string): SAMPClient | undefined {
  // Exact match first.
  if (clients.has(prefix)) {
    activeClientId = prefix;
    return clients.get(prefix);
  }
  // Prefix match on clientId or nickname.
  const matches = listClients().filter(
    (c) =>
      c.clientId.toLowerCase().startsWith(prefix.toLowerCase()) ||
      (c.nickname?.toLowerCase().startsWith(prefix.toLowerCase()) ?? false),
  );
  if (matches.length === 1) {
    activeClientId = matches[0].clientId;
    return matches[0];
  }
  return undefined;
}

/** Compact one-line-per-client summary, for the LLM. */
export function formatClientList(): string {
  const all = listClients();
  if (all.length === 0) {
    return "No connected SAMP clients. Make sure Moonloader is running and connector.lua is loaded.";
  }
  const lines = all.map((c) => {
    const active = c.clientId === activeClientId ? "*" : " ";
    const server = c.hostname
      ? `${c.hostname} (${c.serverIp}:${c.serverPort})`
      : "no server";
    const nick = c.nickname ?? "<no nick>";
    return `${active} [${c.clientId}] ${nick} @ ${server} — v${c.sampVersion} — ${c.transport}`;
  });
  return lines.join("\n");
}

export function clientStamp(c: SAMPClient): string {
  const server = c.hostname
    ? `${c.hostname} ${c.serverIp}:${c.serverPort}`
    : "no-server";
  return `[client=${c.clientId} nick=${c.nickname ?? "?"} server=${server}]`;
}

export { BRIDGE_PORT };
