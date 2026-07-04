/**
 * GET /script.lua — serves the Moonloader connector source so users can do
 *   loadstring(downloadFile("http://127.0.0.1:16385/script.lua"))()
 * in their autoexec or console.
 */

import http from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = fileURLToPath(import.meta.url);
const projectRoot = here
  .replace(/[/\\]src[/\\].*$/, "")
  .replace(/[/\\]dist[/\\].*$/, "");
const connectorPath = join(projectRoot, "connector", "connector.lua");

export async function GET(
  _req: http.IncomingMessage,
  res: http.ServerResponse,
): Promise<void> {
  let source: string;
  try {
    source = await readFile(connectorPath, "utf8");
  } catch (e) {
    res.writeHead(500, { "Content-Type": "text/plain" });
    res.end(`-- failed to load connector.lua: ${(e as Error).message}`);
    return;
  }
  res.writeHead(200, {
    "Content-Type": "text/x-lua; charset=utf-8",
    "Cache-Control": "no-cache",
  });
  res.end(source);
}
