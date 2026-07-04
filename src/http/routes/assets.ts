/**
 * GET /assets/* — serve static assets (CSS, JS, images, fonts) from web/assets/.
 *
 * The router matches this file's URL path as "/assets", and the prefix-match
 * in matchRoute() routes any /assets/* subpath here.
 */

import http from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join, extname, normalize } from "node:path";

const here = fileURLToPath(import.meta.url);
const projectRoot = here.replace(/[/\\]dist[/\\].*$/, "").replace(/[/\\]src[/\\].*$/, "");
const webDir = join(projectRoot, "web");

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".map": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

export async function GET(
  req: http.IncomingMessage,
  res: http.ServerResponse,
): Promise<void> {
  const url = new URL(req.url ?? "/", "http://localhost");
  // Strip leading "/assets/" — keep the rest as the relative path.
  let rel = url.pathname.replace(/^\/assets\//, "");
  // Normalize and prevent path traversal.
  rel = normalize(rel).replace(/\\/g, "/");
  if (rel.includes("..")) {
    res.writeHead(400, { "Content-Type": "text/plain" });
    res.end("invalid path");
    return;
  }
  const filePath = join(webDir, "assets", rel);
  try {
    const buf = await readFile(filePath);
    const ext = extname(filePath).toLowerCase();
    res.writeHead(200, {
      "Content-Type": MIME[ext] ?? "application/octet-stream",
      "Cache-Control": "public, max-age=3600",
    });
    res.end(buf);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end(`asset not found: ${rel}`);
  }
}
