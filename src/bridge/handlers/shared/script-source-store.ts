/**
 * Per-client cache of Moonloader script sources, keyed by clientId.
 *
 * Used by the server-side script-grep tool so we don't have to round-trip
 * to the client for every search.
 */

import { createHash } from "node:crypto";

export interface ScriptEntry {
  path: string;          // e.g. "moonloader/my_script.lua"
  sourceHash: string;    // sha256 of source text
  size: number;
  lines: number;
  source: string;
  mtime: number;
}

interface ClientCache {
  byPath: Map<string, ScriptEntry>;
  updatedAt: number;
}

const caches = new Map<string, ClientCache>();

export function invalidateClient(clientId: string): void {
  caches.delete(clientId);
}

export function clearClient(clientId: string): void {
  caches.delete(clientId);
}

export function upsertScript(
  clientId: string,
  path: string,
  source: string,
  mtime: number,
): ScriptEntry {
  let cache = caches.get(clientId);
  if (!cache) {
    cache = { byPath: new Map(), updatedAt: Date.now() };
    caches.set(clientId, cache);
  }
  const sourceHash = createHash("sha256").update(source).digest("hex");
  const entry: ScriptEntry = {
    path,
    sourceHash,
    size: source.length,
    lines: source.split("\n").length,
    source,
    mtime,
  };
  cache.byPath.set(path, entry);
  cache.updatedAt = Date.now();
  return entry;
}

export function getScript(clientId: string, path: string): ScriptEntry | undefined {
  return caches.get(clientId)?.byPath.get(path);
}

export function listScripts(clientId: string): ScriptEntry[] {
  const cache = caches.get(clientId);
  if (!cache) return [];
  return Array.from(cache.byPath.values());
}

/** Sync the server-side cache by asking the client for the current file list. */
export async function refreshFromClient(
  clientId: string,
  fetcher: (path: string) => Promise<{ source: string; mtime: number } | null>,
  listPaths: () => Promise<string[]>,
): Promise<number> {
  const paths = await listPaths();
  let updated = 0;
  for (const path of paths) {
    const existing = getScript(clientId, path);
    const fetched = await fetcher(path);
    if (!fetched) continue;
    const newHash = createHash("sha256")
      .update(fetched.source)
      .digest("hex");
    if (existing && existing.sourceHash === newHash) continue;
    upsertScript(clientId, path, fetched.source, fetched.mtime);
    updated++;
  }
  return updated;
}
