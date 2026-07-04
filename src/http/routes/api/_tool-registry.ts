/**
 * External tool registry — lets /api/tool invoke MCP tools by name.
 *
 * Each tool that wants to be callable via HTTP registers itself here.
 * Registration happens at module load time when the tools/impl/* files
 * are imported.
 *
 * Tools that need to be HTTP-callable should add this at the bottom of
 * their .ts file:
 *
 *   import { registerExternalTool } from "../../http/routes/api/_tool-registry.js";
 *   registerExternalTool("my-tool-name", async (args) => {
 *     // ... same logic as the MCP handler ...
 *     return result;
 *   });
 *
 * But to avoid duplicating logic, we re-export the underlying implementation
 * from each tool. The simplest pattern: each tool's `register()` function
 * also registers an external handler here.
 */

type ExternalToolHandler = (args: Record<string, unknown>) => Promise<unknown>;

const externalTools = new Map<string, ExternalToolHandler>();

export function registerExternalTool(name: string, handler: ExternalToolHandler): void {
  externalTools.set(name, handler);
}

export function listExternalTools(): string[] {
  return Array.from(externalTools.keys()).sort();
}

export async function callToolExternally(
  name: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  const handler = externalTools.get(name);
  if (!handler) {
    throw new Error(
      `Tool "${name}" is not externally callable. Available: ${listExternalTools().join(", ")}`,
    );
  }
  return handler(args);
}
