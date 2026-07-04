/**
 * registerAllTools — register every MCP tool with the server.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { ToolRegister } from "./factory.js";

import { register as listClients } from "./impl/list-clients.js";
import { register as setActiveClient } from "./impl/set-active-client.js";
import { register as executeLua } from "./impl/execute-lua.js";
import { register as evalReturn } from "./impl/eval-return.js";
import { register as getServerInfo } from "./impl/get-server-info.js";
import { register as getGameInfo } from "./impl/get-game-info.js";
import { register as getLocalPlayer } from "./impl/get-local-player.js";
import { register as getPlayerList } from "./impl/get-player-list.js";
import { register as getPoolSummary } from "./impl/get-pool-summary.js";
import { register as searchMemory } from "./impl/search-memory.js";
import { register as readStruct } from "./impl/read-struct.js";
import { register as writeStruct } from "./impl/write-struct.js";
import { register as rpcSpyControl } from "./impl/rpc-spy-control.js";
import { register as getRpcSpyLogs } from "./impl/get-rpc-spy-logs.js";
import { register as sendRpc } from "./impl/send-rpc.js";
import { register as sendDialogResponse } from "./impl/send-dialog-response.js";
import { register as sendChat } from "./impl/send-chat.js";
import { register as pressKey } from "./impl/press-key.js";
import { register as listScripts } from "./impl/list-scripts.js";
import { register as getScript } from "./impl/get-script.js";
import { register as scriptGrep } from "./impl/script-grep.js";
import { register as screenshotWindow } from "./impl/screenshot-window.js";
import { register as saveLuaScript } from "./impl/save-lua-script.js";
import { register as injectLuaScript } from "./impl/inject-lua-script.js";
import { register as listSavedScripts } from "./impl/list-saved-scripts.js";
import { register as getSavedScript } from "./impl/get-saved-script.js";
import { register as deleteSavedScript } from "./impl/delete-saved-script.js";
import { register as getNearbyEntities } from "./impl/get-nearby-entities.js";
import { register as raycast } from "./impl/raycast.js";
import { register as getVehicleDetails } from "./impl/get-vehicle-details.js";
import { register as getCameraState } from "./impl/get-camera-state.js";
import { register as getScreenState } from "./impl/get-screen-state.js";
import { register as getEventHistory } from "./impl/get-event-history.js";
import { register as discoverServer } from "./impl/discover-server.js";
import { register as watchScriptOutput } from "./impl/watch-script-output.js";
import { register as reloadScript } from "./impl/reload-script.js";
import { register as listTemplates } from "./impl/list-templates.js";
import { register as getTemplate } from "./impl/get-template.js";
import { register as getSampFunctionReference } from "./impl/get-samp-function-reference.js";
import { register as getResourceDoc } from "./impl/get-resource-doc.js";
import { register as getMoonloaderLog } from "./impl/get-moonloader-log.js";
import { register as validateMemoryLayout } from "./impl/validate-memory-layout.js";
import { register as detectSampVersion } from "./impl/detect-samp-version.js";
import { register as memorySnapshot } from "./impl/memory-snapshot.js";
import { register as getRoadNodes } from "./impl/get-road-nodes.js";
import { register as findPath } from "./impl/find-path.js";
import { register as getServerProfile } from "./impl/get-server-profile.js";
import { register as getToolCallLog } from "./impl/get-tool-call-log.js";

const ALL_TOOLS: ToolRegister[] = [
  listClients,
  setActiveClient,
  executeLua,
  evalReturn,
  getServerInfo,
  getGameInfo,
  getLocalPlayer,
  getPlayerList,
  getPoolSummary,
  searchMemory,
  readStruct,
  writeStruct,
  rpcSpyControl,
  getRpcSpyLogs,
  sendRpc,
  sendDialogResponse,
  sendChat,
  pressKey,
  listScripts,
  getScript,
  scriptGrep,
  screenshotWindow,
  saveLuaScript,
  injectLuaScript,
  listSavedScripts,
  getSavedScript,
  deleteSavedScript,
  // World / spatial
  getNearbyEntities,
  raycast,
  getVehicleDetails,
  getCameraState,
  getScreenState,
  // Server context
  getEventHistory,
  discoverServer,
  getServerProfile,
  // Dev workflow
  watchScriptOutput,
  reloadScript,
  listTemplates,
  getTemplate,
  getSampFunctionReference,
  getResourceDoc,
  // NEW: safety / debugging
  getMoonloaderLog,
  validateMemoryLayout,
  detectSampVersion,
  memorySnapshot,
  // NEW: pathfinding
  getRoadNodes,
  findPath,
  // NEW: audit
  getToolCallLog,
];

export function registerAllTools(server: McpServer): void {
  for (const t of ALL_TOOLS) t(server);
}

/** Recommended exploration workflow — fed to the model as soft instructions. */
export const INSTRUCTIONS = [
  "## SAMP MCP — Recommended Exploration Workflow",
  "",
  "When asked to inspect or interact with a SAMP game client, follow this order:",
  "",
  "1. **list-clients** — confirm a SAMP client is connected. If none, instruct the",
  "   user to load connector.lua in Moonloader.",
  "2. **set-active-client** — only if multiple clients are connected and you need",
  "   to target a specific one.",
  "3. **get-game-info** — verify SAMP version (this fork targets 0.3.7 R3).",
  "4. **get-server-info** — confirm the client is connected to a server.",
  "5. **get-local-player** — see where the player is, HP, money, weapons, vehicle.",
  "6. **get-pool-summary** — see what's in the world (cheap).",
  "7. For deeper inspection:",
  "   - **search-memory** to find peds/vehicles/objects by predicate.",
  "   - **read-struct** to read fields from a specific entity by pool+slot or address.",
  "   - **rpc-spy-control** (start) + **get-rpc-spy-logs** to see traffic.",
  "8. For development:",
  "   - **list-scripts** + **script-grep** to find code in moonloader/.",
  "   - **get-script** to read a specific file.",
  "9. **eval-return** is the workhorse for any inspection that doesn't have a",
  "   dedicated tool: `return sampGetPlayerIdByNickname('Foo')` etc.",
  "10. **execute-lua** for side effects (no return value). Verify with other tools.",
  "11. **screenshot-window** when visual context helps.",
  "",
  "## Lua script development workflow",
  "",
  "When asked to write or iterate on a Lua script for the user:",
  "",
  "1. **list-templates** — see if there's a starting point that fits.",
  "   Available: hp-monitor, anti-afk, dialog-responder, server-spy, esp, auto-drive.",
  "2. **get-template** (file='auto-drive.lua') — read the source, understand the pattern.",
  "3. **get-samp-function-reference** (query='health') — discover the right SAMP/Moonloader",
  "   functions. Use this whenever you're unsure of the exact API name or signature.",
  "4. **get-resource-doc** (doc='sampev-events.md' or 'memory-layout.md') — for exhaustive",
  "   reference: all sampev hooks, all SAMP 0.3.7 R3 memory offsets.",
  "5. **save-lua-script** (path='my_script.lua', source=...) — saves to scripts/.",
  "6. **inject-lua-script** (path='my_script.lua') — loadstrings it in Moonloader.",
  "7. **watch-script-output** (basename='my_script.lua') — capture print() output to verify.",
  "8. To iterate: **get-saved-script**, modify, **save-lua-script(overwrite=true)**,",
  "   then **reload-script(basename='my_script.lua')** (faster than full re-inject).",
  "9. **list-saved-scripts** to see everything you've written.",
  "",
  "## Auto-drive / spatial reasoning workflow",
  "",
  "When writing scripts that need to understand the world (auto-drive, ESP,",
  "navigation, collision avoidance):",
  "",
  "1. **get-nearby-entities** (radius=60, types=['ped','vehicle','samp-player']) — one",
  "   call returns everything around the player with positions, velocities, headings,",
  "   distances. THIS IS THE WORKHORSE.",
  "2. **raycast** (from=playerPos, to=playerPos + heading*10) — check if the path ahead",
  "   is clear. Use multiple rays at +/- 15° for wider coverage.",
  "3. **get-vehicle-details** (currentVehicle=true) — speed, heading, health, occupants.",
  "4. **get-camera-state** — where the camera is pointing (for aim/wallbang scripts).",
  "5. **get-event-history** (filter='Dialog' or 'Chat') — what recently happened on the",
  "   server — useful context before reacting.",
  "6. **get-screen-state** — verify a dialog is open before send-dialog-response.",
  "",
  "## Pattern: cooperative script reload",
  "",
  "reload-script sets _G.RELOAD_REQUESTED[basename] = clock(). Design your scripts to",
  "check this in their main loop so they terminate cleanly on reload:",
  "",
  "```lua",
  "local MY_START = os.clock()",
  "local function main()",
  "  while true do",
  "    if _G.RELOAD_REQUESTED and _G.RELOAD_REQUESTED['my.lua']",
  "       and _G.RELOAD_REQUESTED['my.lua'] > MY_START then",
  "      print('[my] reloading...')",
  "      return",
  "    end",
  "    wait(1000)",
  "    -- ... script body ...",
  "  end",
  "end",
  "```",
  "",
  "## Server exploration workflow",
  "",
  "When first connecting to a new server:",
  "",
  "1. **get-server-info** — hostname, mode, players, ping.",
  "2. **discover-server** — runs /cmdlist /help /rules with RPC spy. Returns observed",
  "   RPCs — gives you a baseline of server traffic.",
  "3. **rpc-spy-control** (action='start') — begin continuous RPC capture.",
  "4. **get-event-history** (filter='Dialog') — see what dialogs the server has shown.",
  "5. **list-scripts** + **script-grep** — find existing scripts in moonloader/ that",
  "   might already handle this server.",
  "",
  "## SAMP 0.3.7 R3 — useful memory addresses",
  "",
  "- CPed pool: 0xB7CD98, size 0x7C0, max 140",
  "- CVehicle pool: 0xB7CD58, size 0x2A18, max 110",
  "- CObject pool: 0xB7CD48, size 0x318, max 350",
  "- CPickup pool: 0xB7CD78, size 0x20C, max 620",
  "- SAMP pool base: resolved at runtime via samp.lua + bit.module",
  "- CPed fields: position at +0x30/+0x34/+0x38, HP at +0x540, armor at +0x548,",
  "  current vehicle handle at +0x58C, skin at +0x47C, money via 0xB7CE50 (player ped only)",
  "",
  "## Known SAMP RPC ids (subset)",
  "",
  "- 0x01 = ClientJoin",
  "- 0x0A = ScmEvent (NPC/script event)",
  "- 0x0D = Chat",
  "- 0x18 = ServerJoin",
  "- 0x19 = ServerQuit",
  "- 0x1B = RequestClass",
  "- 0x1C = RequestSpawn",
  "- 0x20 = Spawn",
  "- 0x30 = Death",
  "- 0x32 = SendPlayerAnnounce (sync)",
  "- 0x40 = ShowDialog (incoming)",
  "- 0x4F = SendDialogResponse (outgoing)",
  "- 0x55 = ShowTextDraw",
  "- 0x66 = SetPlayerHealth",
  "- 0x70 = SetPlayerColor",
  "",
  "(Connector.lua has the full table — call eval-return `return RPC_NAMES` to dump.)",
].join("\n");
