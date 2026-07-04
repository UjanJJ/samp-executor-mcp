/**
 * Saved Lua scripts API.
 *
 * Endpoints:
 *   GET    /api/scripts/list                — list all saved scripts
 *   GET    /api/scripts/get?path=foo.lua    — fetch one script's source
 *   POST   /api/scripts/save                — body: {path, source, overwrite}
 *   POST   /api/scripts/inject              — body: {path?, source?, clientId?}
 *                                              Saves + dispatches to connector
 *                                              which writes to moonloader/ and
 *                                              loadstrings it immediately.
 *   DELETE /api/scripts/delete?path=foo.lua — remove a script
 *
 * Saved scripts live in <projectRoot>/scripts/ — meant to be the AI's
 * persistent workspace for Lua code under development.
 */

import http from "node:http";
import { readFile, writeFile, unlink, mkdir, readdir, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join, normalize, resolve } from "node:path";
import { dispatch } from "../../../bridge/handlers/shared/communication.js";
import { getActiveClient, listClients } from "../../../bridge/handlers/shared/registry.js";

const here = fileURLToPath(import.meta.url);
const projectRoot = here.replace(/[/\\]dist[/\\].*$/, "").replace(/[/\\]src[/\\].*$/, "");
const scriptsDir = join(projectRoot, "scripts");

async function ensureScriptsDir(): Promise<void> {
  await mkdir(scriptsDir, { recursive: true });
}

/** Validate and resolve a path under scripts/. Returns null if invalid. */
function safePath(path: string): string | null {
  if (!path || typeof path !== "string") return null;
  if (path.startsWith("/") || path.startsWith("\\") || /^[a-zA-Z]:/.test(path)) return null;
  if (path.includes("..")) return null;
  if (!path.endsWith(".lua") && !path.endsWith(".luau")) return null;
  const normalized = normalize(path).replace(/\\/g, "/");
  const full = resolve(scriptsDir, normalized);
  if (!full.startsWith(scriptsDir)) return null;
  return full;
}

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolveFn, rejectFn) => {
    let buf = "";
    req.on("data", (chunk) => {
      buf += chunk;
      if (buf.length > 4 * 1024 * 1024) rejectFn(new Error("body too large (4MB)"));
    });
    req.on("end", () => resolveFn(buf));
    req.on("error", rejectFn);
  });
}

function json(res: http.ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

export async function GET(
  req: http.IncomingMessage,
  res: http.ServerResponse,
): Promise<void> {
  await ensureScriptsDir();
  const url = new URL(req.url ?? "/", "http://localhost");
  const action = url.searchParams.get("action") ?? "list";

  if (action === "list") {
    try {
      const entries = await listFilesRecursive(scriptsDir, "");
      json(res, 200, { ok: true, scripts: entries });
    } catch (e) {
      json(res, 500, { ok: false, error: String(e) });
    }
    return;
  }

  if (action === "get") {
    const path = url.searchParams.get("path");
    const full = path ? safePath(path) : null;
    if (!full) {
      json(res, 400, { ok: false, error: "invalid or missing path" });
      return;
    }
    try {
      const source = await readFile(full, "utf8");
      const st = await stat(full);
      json(res, 200, { ok: true, path, source, mtime: st.mtimeMs, size: source.length });
    } catch {
      json(res, 404, { ok: false, error: `not found: ${path}` });
    }
    return;
  }

  json(res, 400, { ok: false, error: `unknown action: ${action}` });
}

export async function POST(
  req: http.IncomingMessage,
  res: http.ServerResponse,
): Promise<void> {
  await ensureScriptsDir();
  const url = new URL(req.url ?? "/", "http://localhost");
  const action = url.searchParams.get("action") ?? "save";
  const body = await readBody(req);
  let parsed: { path?: string; source?: string; overwrite?: boolean; clientId?: string };
  try {
    parsed = JSON.parse(body);
  } catch {
    json(res, 400, { ok: false, error: "invalid JSON body" });
    return;
  }

  if (action === "save") {
    const full = parsed.path ? safePath(parsed.path) : null;
    if (!full || !parsed.source) {
      json(res, 400, { ok: false, error: "invalid path or missing source" });
      return;
    }
    try {
      try {
        await stat(full);
        if (!parsed.overwrite) {
          json(res, 409, {
            ok: false,
            error: `already exists: ${parsed.path} (pass overwrite:true to replace)`,
          });
          return;
        }
      } catch {
        /* doesn't exist — proceed */
      }
      const dir = dirname(full);
      await mkdir(dir, { recursive: true });
      await writeFile(full, parsed.source, "utf8");
      const st = await stat(full);
      json(res, 200, {
        ok: true,
        path: parsed.path,
        saved: true,
        size: parsed.source.length,
        mtime: st.mtimeMs,
      });
    } catch (e) {
      json(res, 500, { ok: false, error: String(e) });
    }
    return;
  }

  if (action === "inject") {
    let source: string | undefined = parsed.source;
    let path = parsed.path;
    if (!source && path) {
      const full = safePath(path);
      if (!full) {
        json(res, 400, { ok: false, error: "invalid path" });
        return;
      }
      try {
        source = await readFile(full, "utf8");
      } catch {
        json(res, 404, { ok: false, error: `not found: ${path}` });
        return;
      }
    } else if (source && path) {
      const full = safePath(path);
      if (full) {
        try {
          await mkdir(dirname(full), { recursive: true });
          await writeFile(full, source, "utf8");
        } catch {
          /* ignore save errors during inject */
        }
      }
    } else if (source && !path) {
      path = `__ad_hoc_${Date.now()}.lua`;
    } else {
      json(res, 400, { ok: false, error: "provide path and/or source" });
      return;
    }

    const clients = listClients();
    if (clients.length === 0) {
      json(res, 503, {
        ok: false,
        error: "no SAMP client connected — load connector.lua in Moonloader first",
      });
      return;
    }
    const client = parsed.clientId
      ? (clients.find((c) => c.clientId === parsed.clientId) ?? getActiveClient())
      : getActiveClient();
    if (!client) {
      json(res, 503, { ok: false, error: "no active client" });
      return;
    }
    try {
      const result = await dispatch<{ ok: boolean; error?: string; savedPath?: string }>(
        "inject-script",
        { path, source },
        { clientId: client.clientId, timeoutMs: 15_000 },
      );
      json(res, 200, { ok: true, path, clientId: client.clientId, injectResult: result });
    } catch (e) {
      json(res, 500, { ok: false, error: String(e) });
    }
    return;
  }

  json(res, 400, { ok: false, error: `unknown action: ${action}` });
}

export async function DELETE(
  req: http.IncomingMessage,
  res: http.ServerResponse,
): Promise<void> {
  await ensureScriptsDir();
  const url = new URL(req.url ?? "/", "http://localhost");
  const path = url.searchParams.get("path");
  const full = path ? safePath(path) : null;
  if (!full) {
    json(res, 400, { ok: false, error: "invalid or missing path" });
    return;
  }
  try {
    await unlink(full);
    json(res, 200, { ok: true, deleted: true, path });
  } catch {
    json(res, 404, { ok: false, error: `not found: ${path}` });
  }
}

async function listFilesRecursive(
  root: string,
  prefix: string,
): Promise<Array<{ path: string; size: number; mtime: number; lines: number }>> {
  const out: Array<{ path: string; size: number; mtime: number; lines: number }> = [];
  let entries: string[] = [];
  try {
    entries = await readdir(root);
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = join(root, entry);
    const rel = prefix ? `${prefix}/${entry}` : entry;
    const st = await stat(full);
    if (st.isDirectory()) {
      const sub = await listFilesRecursive(full, rel);
      out.push(...sub);
    } else if (entry.endsWith(".lua") || entry.endsWith(".luau")) {
      const source = await readFile(full, "utf8");
      out.push({
        path: rel,
        size: source.length,
        mtime: st.mtimeMs,
        lines: source.split("\n").length,
      });
    }
  }
  return out;
}
