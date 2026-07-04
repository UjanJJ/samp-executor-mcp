/**
 * Tool call recording — middleware that logs every tool dispatch to a ring
 * buffer. Used by the performance dashboard and the audit log.
 *
 * Records: tool name, args (truncated), clientId, startedAt, durationMs,
 * success, error (if any), outputSize.
 *
 * Exposed via:
 *   - GET /api/tool-calls?limit=N  → list recent tool calls (JSON)
 *   - GET /api/tool-calls/stats    → aggregate stats (count, avg latency,
 *                                     success rate, top tools)
 *   - MCP tool get-tool-call-log   → same data for the AI to inspect
 */

export interface ToolCallEntry {
  callId: number;
  tool: string;
  argsPreview: string;     // first 500 chars of JSON.stringify(args)
  clientId: string | null;
  startedAt: number;       // epoch ms
  durationMs: number;
  success: boolean;
  error: string | null;
  outputSize: number;      // chars of the stringified output
}

const MAX_ENTRIES = 2000;
const entries: ToolCallEntry[] = [];
let nextCallId = 1;

export function recordToolCallStart(
  tool: string,
  args: unknown,
  clientId: string | null,
): number {
  const callId = nextCallId++;
  // Don't store full args — just preview. Avoids leaking huge code blobs.
  let argsStr: string;
  try {
    argsStr = JSON.stringify(args) ?? "";
  } catch {
    argsStr = "(unserializable)";
  }
  if (argsStr.length > 500) {
    argsStr = argsStr.slice(0, 500) + `...(+${argsStr.length - 500} chars)`;
  }
  // Stash start info in a side map keyed by callId.
  pendingStarts.set(callId, {
    tool,
    argsPreview: argsStr,
    clientId,
    startedAt: Date.now(),
  });
  return callId;
}

interface PendingStart {
  tool: string;
  argsPreview: string;
  clientId: string | null;
  startedAt: number;
}

const pendingStarts = new Map<number, PendingStart>();

export function recordToolCallEnd(
  callId: number,
  success: boolean,
  error: string | null,
  outputSize: number,
): void {
  const start = pendingStarts.get(callId);
  if (!start) return;
  pendingStarts.delete(callId);
  const entry: ToolCallEntry = {
    callId,
    tool: start.tool,
    argsPreview: start.argsPreview,
    clientId: start.clientId,
    startedAt: start.startedAt,
    durationMs: Date.now() - start.startedAt,
    success,
    error,
    outputSize,
  };
  entries.push(entry);
  if (entries.length > MAX_ENTRIES) entries.shift();
}

export function listToolCalls(limit: number = 100): ToolCallEntry[] {
  return entries.slice(-limit).reverse();
}

export interface ToolCallStats {
  totalCalls: number;
  successRate: number;
  avgDurationMs: number;
  p95DurationMs: number;
  maxDurationMs: number;
  topTools: Array<{ tool: string; count: number; avgMs: number; successRate: number }>;
  recentErrors: Array<{ callId: number; tool: string; error: string; at: number }>;
  windowStartedAt: number;
  windowEndedAt: number;
}

export function getToolCallStats(): ToolCallStats {
  const total = entries.length;
  if (total === 0) {
    return {
      totalCalls: 0,
      successRate: 0,
      avgDurationMs: 0,
      p95DurationMs: 0,
      maxDurationMs: 0,
      topTools: [],
      recentErrors: [],
      windowStartedAt: 0,
      windowEndedAt: 0,
    };
  }
  let successCount = 0;
  let totalMs = 0;
  let maxMs = 0;
  const durations: number[] = [];
  const byTool = new Map<
    string,
    { count: number; success: number; totalMs: number }
  >();
  const recentErrors: ToolCallStats["recentErrors"] = [];

  for (const e of entries) {
    if (e.success) successCount++;
    totalMs += e.durationMs;
    if (e.durationMs > maxMs) maxMs = e.durationMs;
    durations.push(e.durationMs);
    let t = byTool.get(e.tool);
    if (!t) {
      t = { count: 0, success: 0, totalMs: 0 };
      byTool.set(e.tool, t);
    }
    t.count++;
    if (e.success) t.success++;
    t.totalMs += e.durationMs;
    if (!e.success && recentErrors.length < 10) {
      recentErrors.push({
        callId: e.callId,
        tool: e.tool,
        error: e.error ?? "(unknown)",
        at: e.startedAt,
      });
    }
  }

  durations.sort((a, b) => a - b);
  const p95Index = Math.floor(durations.length * 0.95);
  const p95 = durations[p95Index] ?? durations[durations.length - 1];

  const topTools = Array.from(byTool.entries())
    .map(([tool, t]) => ({
      tool,
      count: t.count,
      avgMs: Math.round(t.totalMs / t.count),
      successRate: t.success / t.count,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 15);

  return {
    totalCalls: total,
    successRate: successCount / total,
    avgDurationMs: Math.round(totalMs / total),
    p95DurationMs: p95,
    maxDurationMs: maxMs,
    topTools,
    recentErrors,
    windowStartedAt: entries[0].startedAt,
    windowEndedAt: entries[entries.length - 1].startedAt,
  };
}

export function clearToolCalls(): void {
  entries.length = 0;
  pendingStarts.clear();
}
