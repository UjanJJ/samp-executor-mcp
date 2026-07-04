/**
 * GET / — serve the landing page (web/index.html).
 */

import http from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join, extname } from "node:path";

const here = fileURLToPath(import.meta.url);
// dist/http/routes/index.js → project root
const projectRoot = here.replace(/[/\\]dist[/\\].*$/, "").replace(/[/\\]src[/\\].*$/, "");
const webDir = join(projectRoot, "web");

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
};

export async function GET(
  req: http.IncomingMessage,
  res: http.ServerResponse,
): Promise<void> {
  const url = new URL(req.url ?? "/", "http://localhost");
  let path = url.pathname;

  // Normalize: /assets/foo.css → /web/assets/foo.css
  // / → /web/index.html
  if (path === "/" || path === "") path = "/index.html";

  // For /assets/* and /index.html, serve from web/
  let filePath: string;
  if (path.startsWith("/assets/")) {
    filePath = join(webDir, path);
  } else if (path === "/index.html" || path === "/index") {
    filePath = join(webDir, "index.html");
  } else {
    // For other top-level paths, also try web/ (e.g. /favicon.ico)
    filePath = join(webDir, path);
  }

  try {
    const buf = await readFile(filePath);
    const ext = extname(filePath).toLowerCase();
    res.writeHead(200, {
      "Content-Type": MIME[ext] ?? "application/octet-stream",
      "Cache-Control": ext === ".html" ? "no-cache" : "public, max-age=3600",
    });
    res.end(buf);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end(`not found: ${path}`);
  }
}
