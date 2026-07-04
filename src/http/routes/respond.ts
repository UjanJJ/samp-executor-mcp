/**
 * POST /respond — HTTP-mode client posts a response to a previous command.
 * Body: SAMPResponse JSON.
 */

import http from "node:http";
import { handleSAMPResponse } from "../../bridge/handlers/shared/communication.js";
import type { SAMPResponse } from "../../bridge/types.js";

export async function POST(
  req: http.IncomingMessage,
  res: http.ServerResponse,
): Promise<void> {
  const body = await readBody(req);
  let parsed: SAMPResponse;
  try {
    parsed = JSON.parse(body);
  } catch {
    res.writeHead(400, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "invalid JSON" }));
    return;
  }
  handleSAMPResponse(parsed);
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ ok: true }));
}

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let buf = "";
    req.on("data", (chunk) => {
      buf += chunk;
      if (buf.length > 4 * 1024 * 1024) reject(new Error("body too large"));
    });
    req.on("end", () => resolve(buf));
    req.on("error", reject);
  });
}
