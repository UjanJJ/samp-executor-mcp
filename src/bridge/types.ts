/**
 * SAMP MCP — shared types
 *
 * A "client" is one running Moonloader instance (typically one GTA:SA window
 * with SAMP loaded). Multiple clients can be connected simultaneously.
 */

import type { WebSocket } from "ws";

/** Transport the client uses to talk to the server. */
export type Transport = "ws" | "http";

/** Identity of a connected client. Sent in the first {type:"register"} message. */
export interface ClientRegistration {
  clientId: string;
  nickname: string | null;
  sampVersion: string;          // e.g. "0.3.7 R3"
  serverIp: string | null;
  serverPort: number | null;
  hostname: string | null;
  transport: Transport;
}

/** A registered client with its live connection handle. */
export interface SAMPClient {
  clientId: string;
  nickname: string | null;
  sampVersion: string;
  serverIp: string | null;
  serverPort: number | null;
  hostname: string | null;
  transport: Transport;
  /** WebSocket if transport === "ws" */
  ws: WebSocket | null;
  /** Commands queued for an HTTP-poll client. */
  pendingHttpCommands: PendingCommand[];
  /** Resolver for the long-poll request currently held open (if any). */
  pendingPollResolve: ((cmds: PendingCommand[]) => void) | null;
  /** Pending responses keyed by request id, awaiting ack from the client. */
  pending: Map<string, PendingResponse>;
  /** Last time we saw activity from this client. */
  lastSeen: number;
  /** Connected at (epoch ms). */
  connectedAt: number;
}

/** A request the server dispatched to a client, awaiting a response. */
export interface PendingResponse {
  resolve: (r: SAMPResponse) => void;
  reject: (e: Error) => void;
  timer: NodeJS.Timeout;
  startedAt: number;
}

/** A command queued for an HTTP-poll client. */
export interface PendingCommand {
  id: string;
  type: string;
  data: unknown;
}

/** Response shape returned by the connector for almost every command. */
export interface SAMPResponse {
  id: string;
  success: boolean;
  output?: unknown;
  error?: string;
}

/** Result of dispatching a command to a client. */
export interface DispatchResult {
  ok: boolean;
  error?: string;
}

/** Default port for the bridge HTTP+WS server. */
export const BRIDGE_PORT = 16385; // 16384 is used by the upstream roblox project

/** HTTP long-poll timeout (ms). */
export const HTTP_POLL_TIMEOUT = 10_000;

/** Default per-call timeout (ms) for ws dispatch. */
export const DEFAULT_DISPATCH_TIMEOUT = 30_000;
