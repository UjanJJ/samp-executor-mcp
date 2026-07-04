/**
 * Shared Zod schemas used by many tools.
 *
 * Mirrors the upstream roblox-mcp's "threadContextSchema" + "maxOutputCharsSchema"
 * pattern, but adapted for SAMP (no thread identity concept; we have a
 * "clientId" hint instead).
 */

import { z } from "zod";

/** Hint about which client to dispatch to (optional). */
export const clientContextSchema = z.object({
  clientId: z
    .string()
    .min(1)
    .optional()
    .describe(
      "Optional clientId (or prefix) to target a specific connected SAMP client. Defaults to the active client.",
    ),
});

/** Per-call output budget. Mirrors the upstream hard cap. */
export const maxOutputCharsSchema = z
  .number()
  .int()
  .min(100)
  .max(32_000)
  .default(6000)
  .describe(
    "Maximum characters to return. Output longer than this is head+tail truncated.",
  );

/** Common pagination. */
export const paginationSchema = z.object({
  startLine: z.number().int().min(1).default(1).optional(),
  endLine: z.number().int().min(1).optional(),
  maxLines: z.number().int().min(1).max(2000).default(200).optional(),
});

/** Common summary flag — return counts instead of full data. */
export const summaryOnlySchema = z
  .boolean()
  .default(false)
  .describe("If true, return only summary counts (cheaper, fits in context).");
