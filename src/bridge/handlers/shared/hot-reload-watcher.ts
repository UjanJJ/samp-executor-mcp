/**
 * Hot reload watcher — monitors scripts/ for changes and auto-reloads
 * the corresponding script in the connected Moonloader client.
 *
 * Triggers on file write/create/delete:
 *   - .lua file changed/created → reload-script on the active client
 *   - .lua file deleted → no action (script may still be running in Moonloader)
 *
 * The watcher is created once at boot. It uses fs.watch (recursive on Win/macOS,
 * manual recursion on Linux). Debounce: 200ms per file to avoid multi-trigger
 * on save-then-write sequences.
 */

import { watch, type FSWatcher } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import { join, normalize, resolve, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { dispatch } from "./communication.js";
import { listClients } from "./registry.js";

const here = fileURLToPath(import.meta.url);
const projectRoot = here.replace(/[/\\]dist[/\\].*$/, "").replace(/[/\\]src[/\\].*$/, "");
const scriptsDir = resolve(projectRoot, "scripts");

const debounces = new Map<string, NodeJS.Timeout>();
const DEBOUNCE_MS = 200;
let watcher: FSWatcher | null = null;
let enabled = true;

/** Allow disabling hot-reload at runtime (e.g. via sandbox mode). */
export function setHotReloadEnabled(on: boolean): void {
  enabled = on;
}

function isValidLuaFile(file: string): boolean {
  const b = basename(file);
  if (!b.endsWith(".lua") && !b.endsWith(".luau")) return false;
  // Same naming rule as the connector's inject-script: alphanumerics, _, -, .lua
  return /^[A-Za-z0-9_\-]+\.lua$/.test(b) || /^[A-Za-z0-9_\-]+\.luau$/.test(b);
}

function onFileChange(event: string, file: string): void {
  if (!enabled) return;
  if (!isValidLuaFile(file)) return;
  // Only act on 'change' and 'rename' (rename fires on create + delete on Win).
  if (event !== "change" && event !== "rename") return;

  // Debounce per-file.
  const existing = debounces.get(file);
  if (existing) clearTimeout(existing);
  debounces.set(
    file,
    setTimeout(async () => {
      debounces.delete(file);
      const full = join(scriptsDir, file);
      try {
        await stat(full);
      } catch {
        // File was deleted — nothing to reload.
        return;
      }
      const clients = listClients();
      if (clients.length === 0) return; // no client to reload into
      // Send reload to the active client.
      const basenameOnly = basename(file);
      try {
        const r = await dispatch<{ ok: boolean; error?: string }>(
          "reload-script",
          { basename: basenameOnly },
          { timeoutMs: 10_000 },
        );
        if (r.ok) {
          process.stderr.write(`[samp-mcp] hot-reload: ${basenameOnly}\n`);
        } else {
          process.stderr.write(
            `[samp-mcp] hot-reload failed for ${basenameOnly}: ${r.error ?? "unknown"}\n`,
          );
        }
      } catch (e) {
        process.stderr.write(
          `[samp-mcp] hot-reload error for ${basenameOnly}: ${(e as Error).message}\n`,
        );
      }
    }, DEBOUNCE_MS),
  );
}

/** Recursively watch scriptsDir (and any subdirs we may add later). */
function watchRecursive(dir: string): FSWatcher {
  let w: FSWatcher;
  try {
    // Node 20+: recursive option works on Windows and macOS.
    w = watch(dir, { recursive: true }, (event, file) => {
      if (file) onFileChange(event, file);
    });
  } catch {
    // Linux fallback — manual recursion.
    w = watch(dir, (event, file) => {
      if (file) onFileChange(event, file);
    });
    // Recurse into subdirs (best-effort).
    void (async () => {
      try {
        const entries = await readdir(dir, { withFileTypes: true });
        for (const entry of entries) {
          if (entry.isDirectory()) {
            watchRecursive(join(dir, entry.name));
          }
        }
      } catch {
        /* ignore */
      }
    })();
  }
  return w;
}

export function startWatcher(): void {
  if (watcher) return;
  try {
    watcher = watchRecursive(scriptsDir);
    process.stderr.write(`[samp-mcp] hot-reload watcher active on ${scriptsDir}\n`);
  } catch (e) {
    process.stderr.write(
      `[samp-mcp] hot-reload watcher failed to start: ${(e as Error).message}\n`,
    );
  }
}

export function stopWatcher(): void {
  if (watcher) {
    watcher.close();
    watcher = null;
  }
}
