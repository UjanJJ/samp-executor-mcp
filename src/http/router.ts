/**
 * File-system router — auto-discovers route handlers under src/http/routes/.
 *
 * Each route file can export:
 *   export const GET  = (req, res, ctx) => ...
 *   export const POST = (req, res, ctx) => ...
 *   export const WS   = (ws, req, ctx) => ...    // WebSocket upgrade
 *
 * File path → URL mapping:
 *   routes/health.ts          → /health
 *   routes/script.lua.ts      → /script.lua
 *   routes/api/tool.ts        → /api/tool
 *   routes/(grp)/foo.ts       → /foo   (parenthesized segments dropped, like Next.js)
 *
 * The "_ws-fallback.ts" file (if present) is used as the default WS handler
 * when no route file matches the request path for an upgrade.
 */

import http from "node:http";
import type { WebSocket } from "ws";
import { pathToFileURL } from "node:url";
import { readdir } from "node:fs/promises";
import { join, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";

type MethodHandler = (
  req: http.IncomingMessage,
  res: http.ServerResponse,
) => Promise<void> | void;

type WSHandler = (
  ws: WebSocket,
  req: http.IncomingMessage,
) => Promise<void> | void;

interface RouteModule {
  GET?: MethodHandler;
  POST?: MethodHandler;
  PUT?: MethodHandler;
  DELETE?: MethodHandler;
  WS?: WSHandler;
}

interface Route {
  urlPath: string;
  module: RouteModule;
}

let routes: Route[] = [];
let defaultWS: WSHandler | null = null;
let loaded = false;

async function loadRoutes(): Promise<void> {
  if (loaded) return;
  loaded = true;
  const here = fileURLToPath(import.meta.url);
  const dir = dirname(here);
  const routesDir = join(dir, "routes");
  const files = await walk(routesDir);
  for (const file of files) {
    if (!file.endsWith(".js") && !file.endsWith(".ts")) continue;
    // Skip when running compiled JS and seeing a .ts file in source —
    // we only import the .js variant that tsc emits alongside.
    if (extname(file) === ".ts" && process.env.NODE_ENV !== "dev") continue;
    const url = pathToFileURL(file).href;
    const mod = (await import(url)) as RouteModule;
    const urlPath = fileToUrl(file, routesDir);
    if (file.endsWith("_ws-fallback.ts") || file.endsWith("_ws-fallback.js")) {
      defaultWS = mod.WS ?? null;
      continue;
    }
    routes.push({ urlPath, module: mod });
  }
  // Sort by specificity: longest path first.
  routes.sort((a, b) => b.urlPath.length - a.urlPath.length);
}

async function walk(dir: string): Promise<string[]> {
  let out: string[] = [];
  let entries: string[] = [];
  try {
    entries = await readdir(dir);
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = join(dir, entry);
    const { stat } = await import("node:fs/promises");
    const s = await stat(full);
    if (s.isDirectory()) {
      out = out.concat(await walk(full));
    } else {
      out.push(full);
    }
  }
  return out;
}

function fileToUrl(file: string, routesDir: string): string {
  let rel = file.slice(routesDir.length).replace(/\\/g, "/");
  // Drop extension.
  rel = rel.replace(/\.(ts|js)$/, "");
  // Drop parenthesized segments (Next.js groups).
  const segs = rel
    .split("/")
    .map((seg) => (seg.startsWith("(") && seg.endsWith(")") ? "" : seg));
  // Remove empty segments (from group dirs) but keep leading "/".
  const cleaned = segs.filter((seg) => seg !== "");
  let urlPath = "/" + cleaned.join("/");
  if (urlPath === "/index" || urlPath === "") urlPath = "/";
  return urlPath;
}

function matchRoute(urlPath: string): Route | undefined {
  // Strip query string.
  const path = urlPath.split("?")[0];
  for (const r of routes) {
    if (r.urlPath === path) return r;
  }
  // Prefix match (longest-first thanks to the sort).
  for (const r of routes) {
    if (path.startsWith(r.urlPath + "/")) return r;
  }
  return undefined;
}

export async function routeRequest(
  req: http.IncomingMessage,
  res: http.ServerResponse,
): Promise<void> {
  await loadRoutes();
  const url = req.url ?? "/";
  const r = matchRoute(url);
  if (!r) {
    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: `no route for ${url}` }));
    return;
  }
  const method = (req.method ?? "GET").toUpperCase() as keyof RouteModule;
  const handler = r.module[method] as MethodHandler | undefined;
  if (!handler) {
    res.writeHead(405, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: `method ${method} not allowed on ${url}` }));
    return;
  }
  await handler(req, res);
}

export async function routeWS(
  ws: WebSocket,
  req: http.IncomingMessage,
): Promise<void> {
  await loadRoutes();
  const url = req.url ?? "/";
  const r = matchRoute(url);
  const handler = r?.module.WS ?? defaultWS;
  if (!handler) {
    ws.close(1008, "no WS handler");
    return;
  }
  await handler(ws, req);
}
