/**
 * Shared helpers for /api/* routes — read body, JSON response, error response.
 */

import http from "node:http";

export function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let buf = "";
    req.on("data", (chunk) => {
      buf += chunk;
      if (buf.length > 8 * 1024 * 1024) reject(new Error("body too large (8MB)"));
    });
    req.on("end", () => resolve(buf));
    req.on("error", reject);
  });
}

export function json(res: http.ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

export function respondError(
  res: http.ServerResponse,
  status: number,
  message: string,
): void {
  json(res, status, { ok: false, error: message });
}
