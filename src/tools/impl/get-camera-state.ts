/**
 * get-camera-state — current camera position, aim direction, look-at point, mode.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  sendAndWait, stringify, toolTextResponse,
  withClientStamp, resolveClientId, type ToolRegister,
} from "../factory.js";
import { clientContextSchema } from "../schemas.js";

export const register: ToolRegister = (server) => {
  server.tool(
    "get-camera-state",
    "Get the current camera state: position (x,y,z), aimDirection (normalized dx,dy,dz), lookAt (a point 10m ahead of the camera), and mode (0=on-foot, 1=in-vehicle, etc.). Use this for: aim calculations (where am I pointing?), wallbang detection (raycast from camera pos along aim direction), screenshot context, or verifying camera transitions.",
    { ...clientContextSchema.shape },
    async (args) => {
      const clientId = resolveClientId(args.clientId);
      try {
        const result = await sendAndWait<unknown>({
          type: "get-camera-state",
          clientId,
          timeoutMs: 3_000,
        });
        return toolTextResponse(withClientStamp(stringify(result), clientId));
      } catch (e) {
        return toolTextResponse(`get-camera-state failed: ${(e as Error).message}`);
      }
    },
  );
};
