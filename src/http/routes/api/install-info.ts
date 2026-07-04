/**
 * GET /api/install-info — return install snippets for every supported AI client.
 * Used by the website to render copy-paste configs.
 */

import http from "node:http";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { readFile } from "node:fs/promises";

const here = fileURLToPath(import.meta.url);
const projectRoot = here.replace(/[/\\]dist[/\\].*$/, "").replace(/[/\\]src[/\\].*$/, "");
const configsDir = join(projectRoot, "configs");

interface AIConfig {
  id: string;
  name: string;
  description: string;
  configPath: string;          // where the user puts the config
  configFilename: string;      // typical filename
  snippet: string;             // ready-to-paste config block
  docsUrl: string;
}

export async function GET(
  _req: http.IncomingMessage,
  res: http.ServerResponse,
): Promise<void> {
  const manifestPath = join(configsDir, "manifest.json");
  let manifest: AIConfig[];
  try {
    const raw = await readFile(manifestPath, "utf8");
    manifest = JSON.parse(raw);
  } catch (e) {
    res.writeHead(500, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: false, error: `manifest not loaded: ${String(e)}` }));
    return;
  }
  // Inject snippets by reading each config file.
  const enriched = await Promise.all(
    manifest.map(async (m) => {
      try {
        const snippet = await readFile(join(configsDir, m.id + ".txt"), "utf8");
        return { ...m, snippet };
      } catch {
        return { ...m, snippet: `(snippet missing: ${m.id}.txt)` };
      }
    }),
  );
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ ok: true, clients: enriched }));
}
