/**
 * POST /register — HTTP-mode client registration.
 * Body: ClientRegistration JSON.
 *
 * Mostly used by the HTTP fallback path. WS clients register by sending
 * their first message with {type:"register", data: {...}}.
 */

import http from "node:http";
import { registerClient } from "../../bridge/handlers/shared/registry.js";
import type { ClientRegistration } from "../../bridge/types.js";

export async function POST(
  req: http.IncomingMessage,
  res: http.ServerResponse,
): Promise<void> {
  const body = await readBody(req);
  let parsed: ClientRegistration;
  try {
    parsed = JSON.parse(body);
  } catch {
    res.writeHead(400, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "invalid JSON" }));
    return;
  }
  const client = registerClient({ ...parsed, transport: "http" });
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ ok: true, clientId: client.clientId }));
}

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let buf = "";
    req.on("data", (chunk) => {
      buf += chunk;
      if (buf.length > 1024 * 1024) {
        reject(new Error("body too large"));
      }
    });
    req.on("end", () => resolve(buf));
    req.on("error", reject);
  });
}
