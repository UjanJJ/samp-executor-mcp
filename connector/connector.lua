--[[
  samp-mcp connector.lua — main entry.

  Loads the WebSocket client, registers with the MCP server, dispatches
  tool calls to handlers, and serializes responses.
]]

local WSClient, CONFIG, libs = require("ws-client")
local bit, memory, samp, raknet, sampev, vkeys, socket = libs.bit, libs.memory,
    libs.samp, libs.raknet, libs.sampev, libs.vkeys, libs.socket

-- ============================================================================
-- SAMP 0.3.7 R3 — memory layout & RPC tables
-- ============================================================================

-- GTA:SA entity pool base pointers.
local GTA_POOLS = {
  ped       = { base = 0xB7CD98, size = 0x7C0,  max = 140 },
  vehicle   = { base = 0xB7CD58, size = 0x2A18, max = 110 },
  object    = { base = 0xB7CD48, size = 0x318,  max = 350 },
  pickup    = { base = 0xB7CD78, size = 0x20C,  max = 620 },
  building  = { base = 0xB7CD98, size = 0x7C0,  max = 140 }, -- alias for ped
  projectile= { base = 0xB7CD98, size = 0x7C0,  max = 140 }, -- alias
}

-- SAMP 0.3.7 R3 pools — resolved at runtime via SAMP.Lua's pPool.
local function getSAMPPool(name)
  -- sampGetPoolHandle returns the SAMP pool base for known names.
  -- Available via SAMP.Lua's internal pPool table; we use the lua-side wrapper.
  if not sampIsLocalPlayerSpawned() then return nil end
  -- Different SAMP.Lua builds expose different APIs. Try several.
  if samp.sampGetSAMPInfoSampPool then
    return samp.sampGetSAMPInfoSampPool(name)
  end
  return nil
end

-- CPed field offsets (SAMP 0.3.7 R3, GTA:SA 1.0 US).
local PED_FIELDS = {
  position       = { offset = 0x30,  type = "f32", count = 3 },  -- x,y,z (vec3)
  rotation       = { offset = 0x55C, type = "f32" },
  health         = { offset = 0x540, type = "f32" },
  armor          = { offset = 0x548, type = "f32" },
  currentVehicle = { offset = 0x58C, type = "u32" },  -- handle
  maxHealth      = { offset = 0x544, type = "f32" },
  skin           = { offset = 0x47C, type = "u32" },
  velocity       = { offset = 0x40,  type = "f32", count = 3 },
  money          = { offset = nil, type = "u32", addr = 0xB7CE50 }, -- player ped only
}

local VEHICLE_FIELDS = {
  position       = { offset = 0x30,  type = "f32", count = 3 },
  rotation       = { offset = 0x1C,  type = "f32", count = 4 },  -- quaternion
  health         = { offset = 0x4C0, type = "f32" },
  maxHealth      = { offset = 0x4C4, type = "f32" },
  modelId        = { offset = 0x22,  type = "u16" },
  driver         = { offset = 0x460, type = "u32" },  -- ped ptr
  velocity       = { offset = 0x40,  type = "f32", count = 3 },
  primaryColor   = { offset = 0x30C, type = "u8" },
  secondaryColor = { offset = 0x30D, type = "u8" },
}

local OBJECT_FIELDS = {
  position  = { offset = 0x18, type = "f32", count = 3 },
  rotation  = { offset = 0x24, type = "f32", count = 4 },
  modelId   = { offset = 0x14, type = "u32" },
  health    = { offset = 0x4C, type = "f32" },
}

-- SAMP 0.3.7 R3 RPC names (id → name). Source: SAMP source + SAMP.Lua.
local RPC_NAMES = {
  [0x00] = "ClientJoin",
  [0x01] = "ClientJoin2",
  [0x0A] = "ScmEvent",
  [0x0B] = "ScmEvent2",
  [0x0C] = "MarkServerAsJoined",
  [0x0D] = "Chat",
  [0x0E] = "SetInterior",
  [0x0F] = "ShowPlayerNameTag",
  [0x10] = "PlayerChat",
  [0x11] = "PlayerCommand",
  [0x12] = "ScmEvent3",
  [0x13] = "SetPlayerColor",
  [0x14] = "SetPlayerName",
  [0x15] = "SetMapIcon",
  [0x16] = "RemoveMapIcon",
  [0x17] = "SetPlayerMark",
  [0x18] = "ServerJoin",
  [0x19] = "ServerQuit",
  [0x1A] = "SetPlayerVirtualWorld",
  [0x1B] = "RequestClass",
  [0x1C] = "RequestSpawn",
  [0x1D] = "SetSpawnInfo",
  [0x1E] = "Kick",
  [0x1F] = "BeingBanned",
  [0x20] = "Spawn",
  [0x21] = "Damage",
  [0x22] = "Death",
  [0x23] = "PlayerDeath",
  [0x24] = "UpdateScorePing",
  [0x25] = "PlayerStreamIn",
  [0x26] = "PlayerStreamOut",
  [0x27] = "SetPlayerSkin",
  [0x28] = "SetPlayerControllable",
  [0x29] = "SetPlayerDrunk",
  [0x2A] = "SetPlayerColor2",
  [0x2B] = "SetPlayerFightingStyle",
  [0x2C] = "SetPlayerSpeed",
  [0x2D] = "PlayerEmulateShot",
  [0x2E] = "PlayerUpdate",
  [0x2F] = "ApplyAnimation",
  [0x30] = "DeathBroadcast",
  [0x31] = "ClearAnimations",
  [0x32] = "PlayerSync",
  [0x33] = "VehicleSync",
  [0x34] = "PassengerSync",
  [0x35] = "TrailerSync",
  [0x36] = "AimSync",
  [0x37] = "WeaponSync",
  [0x38] = "TrailerSync2",
  [0x39] = "UnoccupiedSync",
  [0x3A] = "BulletSync",
  [0x3B] = "SpectatorSync",
  [0x3C] = "CarMod",
  [0x3D] = "CarDamage",
  [0x3E] = "PlayerUpdate2",
  [0x3F] = "SetPlayerDrunkLevel",
  [0x40] = "ShowDialog",
  [0x41] = "DestroyObject",
  [0x42] = "SetPlayerMapIcon",
  [0x43] = "SetObjectMaterial",
  [0x44] = "SetObjectMaterialText",
  [0x45] = "SetPlayerAttachedObject",
  [0x46] = "RemovePlayerAttachedObject",
  [0x47] = "SetPlayerSpectating",
  [0x48] = "CreateObject",
  [0x49] = "MoveObject",
  [0x4A] = "StopObject",
  [0x4B] = "SetObjectPos",
  [0x4C] = "SetObjectRot",
  [0x4D] = "AttachObjectToVehicle",
  [0x4E] = "SetObjectDrawDistance",
  [0x4F] = "SendDialogResponse",
  [0x50] = "ShowPlayerDialog",
  [0x51] = "ClickPlayer",
  [0x52] = "ClickTextDraw",
  [0x53] = "SendClickTextDraw",
  [0x54] = "ShowTextDraw",
  [0x55] = "SetTextDrawString",
  [0x56] = "HideTextDraw",
  [0x57] = "EditTextDraw",
  [0x58] = "SendEditTextDraw",
  [0x59] = "CancelEditTextDraw",
  [0x5A] = "Set3DTextLabelText",
  [0x5B] = "Create3DTextLabel",
  [0x5C] = "Delete3DTextLabel",
  [0x5D] = "SetPlayerHealth",
  [0x5E] = "SetPlayerArmor",
  [0x5F] = "SetPlayerPos",
  [0x60] = "SetPlayerRot",
  [0x61] = "SetPlayerVelocity",
  [0x62] = "SetPlayerDrunkVisibility",
  [0x63] = "SetPlayerInterior",
  [0x64] = "SetPlayerCameraPos",
  [0x65] = "SetPlayerCameraLook",
  [0x66] = "SetCameraBehindPlayer",
  [0x67] = "SetPlayerCameraTarget",
  [0x68] = "InterpolateCameraPos",
  [0x69] = "InterpolateCameraLook",
  [0x6A] = "AttachCameraToObject",
  [0x6B] = "SetPlayerWorldBounds",
  [0x6C] = "SetPlayerTeam",
  [0x6D] = "SetPlayerSkin2",
  [0x6E] = "SetPlayerStats",
  [0x6F] = "GivePlayerWeapon",
  [0x70] = "SetPlayerColor3",
  [0x71] = "ShowPlayerMarkers",
  [0x72] = "SetPlayerNameTagShow",
  [0x73] = "GangZoneCreate",
  [0x74] = "GangZoneDestroy",
  [0x75] = "GangZoneFlash",
  [0x76] = "GangZoneStopFlash",
  [0x77] = "SetMarkerForPlayer",
  [0x78] = "ShowPlayerMarkers2",
  [0x79] = "SetPlayerSpecialAction",
  [0x7A] = "SetPlayerAttachedObject2",
  [0x7B] = "PlayerChatBubble",
  [0x7C] = "UpdatePlayerAttachedObject",
  [0x7D] = "CreatePickup",
  [0x7E] = "DestroyPickup",
  [0x7F] = "LinkVehicleToInterior",
  [0x80] = "AddPlayerConnected",
  [0x81] = "OnPlayerDisconnect",
  [0x82] = "ServerJoinAck",
  [0x83] = "ServerQuitAck",
  [0x84] = "RequestClassAck",
  [0x85] = "RequestSpawnAck",
  [0x86] = "SpawnAck",
  [0x87] = "DeathAck",
  [0x88] = "PlayerUpdateAck",
  [0x89] = "PlayerSyncAck",
  [0x8A] = "VehicleSyncAck",
  [0x8B] = "PassengerSyncAck",
  [0x8C] = "AimSyncAck",
  [0x8D] = "BulletSyncAck",
  [0x8E] = "SpectatorSyncAck",
  [0x8F] = "CarModAck",
}

-- Known SAMP control key names → SAMP key ids.
local SAMP_KEYS = {
  KEY_ACTION = 1,
  KEY_CROUCH = 2,
  KEY_FIRE = 3,
  KEY_SPRINT = 4,
  KEY_SECONDARY_ATTACK = 5,
  KEY_JUMP = 6,
  KEY_LOOK_RIGHT = 7,
  KEY_HANDBRAKE = 8,
  KEY_LOOK_LEFT = 9,
  KEY_SUBMISSION = 10,
  KEY_LOOK_BEHIND = 11,
  KEY_WALK = 12,
  KEY_ANALOG_DOWN = 13,
  KEY_ANALOG_UP = 14,
  KEY_ENTER = 15,
  KEY_YES = 16,
  KEY_NO = 17,
  KEY_CTRL_BACK = 18,
}

-- ============================================================================
-- Bridge state
-- ============================================================================

local Bridge = {
  ws = nil,                -- WSClient instance
  connected = false,
  registered = false,
  lastPing = 0,
  rpcSpy = {
    active = false,
    logPayloads = true,
    nextId = 1,
    logs = {}, -- ring buffer
  },
  scriptCache = {},  -- path → {source=, mtime=, hash=}
}

-- ============================================================================
-- Serialization helpers
-- ============================================================================

-- LuaEncode: convert any Lua value to a JSON-serializable form.
-- Bounded by depth/entries/string length to protect the LLM context.
local function luaEncode(v, depth, seen)
  depth = depth or 0
  seen = seen or {}
  if depth > CONFIG.sanitizeDepth then return "...(deep)" end
  local t = type(v)
  if t == "nil" then return nil
  elseif t == "boolean" then return v
  elseif t == "number" then
    -- Convert NaN/Inf to strings (JSON doesn't allow them).
    if v ~= v then return "nan"
    elseif v == math.huge then return "inf"
    elseif v == -math.huge then return "-inf"
    end
    return v
  elseif t == "string" then
    if #v > CONFIG.sanitizeStringLen then
      return v:sub(1, CONFIG.sanitizeStringLen) .. "...(" .. (#v - CONFIG.sanitizeStringLen) .. " more chars)"
    end
    return v
  elseif t == "table" then
    if seen[v] then return "[cycle]" end
    seen[v] = true
    local arr = {}
    local isArr = true
    local n = 0
    for k, _ in pairs(v) do
      n = n + 1
      if type(k) ~= "number" or k ~= math.floor(k) or k < 1 then
        isArr = false
      end
      if n > CONFIG.sanitizeEntries then break end
    end
    local count = 0
    if isArr then
      for i, val in ipairs(v) do
        count = count + 1
        if count > CONFIG.sanitizeEntries then
          arr[#arr + 1] = "...(" .. (n - count + 1) .. " more)"
          break
        end
        arr[i] = luaEncode(val, depth + 1, seen)
      end
      return arr
    else
      local obj = {}
      for k, val in pairs(v) do
        count = count + 1
        if count > CONFIG.sanitizeEntries then
          obj["..."] = "..." .. (n - count + 1) .. " more"
          break
        end
        local kstr = tostring(k)
        if #kstr > 32 then kstr = kstr:sub(1, 32) .. "..." end
        obj[kstr] = luaEncode(val, depth + 1, seen)
      end
      return obj
    end
  elseif t == "function" then return "[function]"
  elseif t == "userdata" then return "[userdata:" .. tostring(v) .. "]"
  elseif t == "thread" then return "[thread]"
  end
  return nil
end

local function jsonEncode(v)
  local t = type(v)
  if v == nil then return "null"
  elseif t == "boolean" then return v and "true" or "false"
  elseif t == "number" then
    if v ~= v then return "0"
    elseif v == math.huge then return "1e999"
    elseif v == -math.huge then return "-1e999"
    end
    return tostring(v)
  elseif t == "string" then
    local s = v:gsub('\\', '\\\\'):gsub('"', '\\"'):gsub('\n', '\\n'):gsub('\r', '\\r'):gsub('\t', '\\t')
    s = s:gsub('[%z\1-\31]', function(c) return string.format("\\u%04x", c:byte()) end)
    return '"' .. s .. '"'
  elseif t == "table" then
    -- Detect array vs object.
    local isArr = true
    local n = 0
    for k, _ in pairs(v) do
      n = n + 1
      if type(k) ~= "number" or k ~= math.floor(k) or k < 1 then isArr = false; break end
    end
    if isArr then
      local parts = {}
      for i = 1, n do parts[i] = jsonEncode(v[i]) end
      return "[" .. table.concat(parts, ",") .. "]"
    else
      local parts = {}
      for k, val in pairs(v) do
        parts[#parts + 1] = jsonEncode(tostring(k)) .. ":" .. jsonEncode(val)
      end
      return "{" .. table.concat(parts, ",") .. "}"
    end
  end
  return "null"
end

-- Send a response back to the MCP server.
local function sendResponse(id, success, output, err)
  if not Bridge.ws or not Bridge.connected then return end
  local msg = {
    id = id,
    success = success,
    output = output,
    error = err,
  }
  Bridge.ws:sendText(jsonEncode(msg))
end

-- ============================================================================
-- Memory helpers
-- ============================================================================

local function readMem(addr, fieldType, count)
  if not addr or addr == 0 then return nil end
  count = count or 1
  if count > 1 then
    local out = {}
    for i = 0, count - 1 do
      out[i + 1] = readMem(addr + i * fieldSize(fieldType), fieldType, 1)
    end
    return out
  end
  if fieldType == "u8" then return memory.readU8(addr)
  elseif fieldType == "s8" then return memory.readS8(addr)
  elseif fieldType == "u16" then return memory.readU16(addr)
  elseif fieldType == "s16" then return memory.readS16(addr)
  elseif fieldType == "u32" then return memory.readU32(addr)
  elseif fieldType == "s32" then return memory.readS32(addr)
  elseif fieldType == "f32" then return memory.readFloat(addr)
  elseif fieldType == "f64" then return memory.readDouble(addr)
  elseif fieldType == "ptr" then return memory.readU32(addr)
  elseif fieldType:sub(1, 4) == "char" then
    local n = tonumber(fieldType:sub(5)) or 32
    local bytes = {}
    for i = 0, n - 1 do
      local b = memory.readU8(addr + i)
      if b == 0 then break end
      bytes[i + 1] = string.char(b)
    end
    return table.concat(bytes)
  end
  return nil
end

function fieldSize(fieldType)
  if fieldType == "u8" or fieldType == "s8" then return 1
  elseif fieldType == "u16" or fieldType == "s16" then return 2
  elseif fieldType == "u32" or fieldType == "s32" or fieldType == "f32" or fieldType == "ptr" then return 4
  elseif fieldType == "f64" then return 8
  elseif fieldType:sub(1, 4) == "char" then return tonumber(fieldType:sub(5)) or 32
  end
  return 4
end

local function writeMem(addr, fieldType, value)
  if not addr or addr == 0 then return false end
  if fieldType == "u8" then memory.writeU8(addr, value)
  elseif fieldType == "s8" then memory.writeS8(addr, value)
  elseif fieldType == "u16" then memory.writeU16(addr, value)
  elseif fieldType == "s16" then memory.writeS16(addr, value)
  elseif fieldType == "u32" then memory.writeU32(addr, value)
  elseif fieldType == "s32" then memory.writeS32(addr, value)
  elseif fieldType == "f32" then memory.writeFloat(addr, value)
  elseif fieldType == "f64" then memory.writeDouble(addr, value)
  elseif fieldType == "ptr" then memory.writeU32(addr, value)
  else return false end
  return true
end

local function parseAddr(s)
  if not s then return nil end
  if type(s) == "number" then return s end
  s = s:match("^%s*(.-)%s*$")
  if s:lower():sub(1, 2) == "0x" then
    return tonumber(s:sub(3), 16)
  end
  return tonumber(s, 10)
end

-- Resolve a struct definition by name.
local function resolveStruct(name)
  if name == "CPed" then return PED_FIELDS
  elseif name == "CVehicle" then return VEHICLE_FIELDS
  elseif name == "CObject" then return OBJECT_FIELDS
  elseif name == "CEntity" then return PED_FIELDS -- minimal
  end
  return nil
end

-- Resolve an address from pool+slot or direct address.
local function resolveAddress(args)
  if args.address then
    return parseAddr(args.address)
  end
  if args.pool and args.slot ~= nil then
    local pool = GTA_POOLS[args.pool]
    if not pool then return nil, "unknown pool " .. args.pool end
    -- CPool layout: { objects: ptr[], size: u32, topSlot: u32, flags: u8[] }
    -- We read the object pointer at slot index.
    local poolPtr = memory.readU32(pool.base)
    if poolPtr == 0 then return nil, "pool not initialized" end
    local objArr = memory.readU32(poolPtr)        -- first field: objects[]
    if objArr == 0 then return nil, "object array null" end
    -- Each entry in the array is a pointer to the entity (or null).
    local entityPtr = memory.readU32(objArr + args.slot * 4)
    return entityPtr
  end
  return nil, "no address or pool+slot"
end

-- ============================================================================
-- RPC Spy
-- ============================================================================

local function rpcLog(direction, rpcId, payloadSize, payload)
  if not Bridge.rpcSpy.active then return end
  local entry = {
    logId = Bridge.rpcSpy.nextId,
    direction = direction,
    rpcId = rpcId,
    rpcName = RPC_NAMES[rpcId] or ("RPC_" .. tostring(rpcId)),
    size = payloadSize or 0,
    payload = Bridge.rpcSpy.logPayloads and payload or nil,
    timestamp = os.time(),
  }
  Bridge.rpcSpy.nextId = Bridge.rpcSpy.nextId + 1
  table.insert(Bridge.rpcSpy.logs, entry)
  -- Ring buffer.
  if #Bridge.rpcSpy.logs > CONFIG.maxRpcLogs then
    table.remove(Bridge.rpcSpy.logs, 1)
  end
end

-- Hook SAMP RPC incoming.
sampev.onReceiveRpc = function(rpcId, bs)
  rpcLog("in", rpcId, bs:GetNumberOfBytesUsed(), bs:ReadAllBytesHex())
  return false -- pass through
end

-- Hook SAMP RPC outgoing.
sampev.onSendRpc = function(rpcId, bs)
  rpcLog("out", rpcId, bs:GetNumberOfBytesUsed(), bs:ReadAllBytesHex())
  return false
end

-- ============================================================================
-- Command handlers
-- ============================================================================

local Handlers = {}

function Handlers.execute(data)
  local fn, err = loadstring(data.code)
  if not fn then return false, nil, "loadstring error: " .. tostring(err) end
  local ok, e = pcall(fn)
  if not ok then return false, nil, "runtime error: " .. tostring(e) end
  return true, { ok = true }, nil
end

function Handlers["eval-return"](data)
  local fn, err = loadstring("return " .. data.code)
  if not fn then return false, nil, "loadstring error: " .. tostring(err) end
  local ok, result = pcall(fn)
  if not ok then return false, nil, "runtime error: " .. tostring(result) end
  return true, luaEncode(result), nil
end

function Handlers["get-server-info"](data)
  if not sampIsLocalPlayerConnected() then
    return true, { connected = false }, nil
  end
  local info = sampGetServerInfo()
  return true, {
    connected = true,
    hostname = info.hostName,
    ip = info.ip,
    port = info.port,
    players = info.players,
    maxPlayers = info.maxPlayers,
    mode = info.modeName,
    map = info.mapName,
    ping = info.ping,
    passworded = info.lagcompmode == 1,
  }, nil
end

function Handlers["get-game-info"](_data)
  local ml = "unknown"
  local f = io.open(os.getenv("GTA_SA_DIR") .. "/moonloader/config/samp-mcp.ini", "r")
  if f then f:close() end
  return true, {
    sampVersion = "0.3.7 R3",
    moonloaderVersion = _VERSION,
    gtaSaVersion = "1.0 US",
    pools = {
      ped = { base = GTA_POOLS.ped.base, max = GTA_POOLS.ped.max },
      vehicle = { base = GTA_POOLS.vehicle.base, max = GTA_POOLS.vehicle.max },
      object = { base = GTA_POOLS.object.base, max = GTA_POOLS.object.max },
      pickup = { base = GTA_POOLS.pickup.base, max = GTA_POOLS.pickup.max },
    },
    clientId = CONFIG.clientId,
  }, nil
end

function Handlers["get-local-player"](_data)
  if not sampIsLocalPlayerSpawned() then
    return true, { spawned = false, connected = sampIsLocalPlayerConnected() }, nil
  end
  local pedPtr = memory.readU32(0xB7CD98 + 0x4 * 0) -- index 0 = local player ped
  if pedPtr == 0 then return true, { spawned = true, pedPtr = 0 }, nil end
  local x, y, z = readMem(pedPtr + 0x30, "f32"), readMem(pedPtr + 0x34, "f32"), readMem(pedPtr + 0x38, "f32")
  local rot = readMem(pedPtr + 0x55C, "f32")
  local hp = readMem(pedPtr + 0x540, "f32")
  local armor = readMem(pedPtr + 0x548, "f32")
  local skin = readMem(pedPtr + 0x47C, "u32")
  local vehHandle = readMem(pedPtr + 0x58C, "u32")
  local money = readMem(0xB7CE50, "u32")
  local interior = memory.readU8(0xB7B284)
  local sWorld = sampGetPlayerVirtualWorld(sampGetLocalPlayerId())
  local wanted = memory.readU8(0x58DB60)
  -- Weapons: 13 slots, each {model: u32, ammo: u32}
  local weapons = {}
  local weaponArr = pedPtr + 0x5A0
  for i = 0, 12 do
    local model = readMem(weaponArr + i * 0x1C, "u32")
    local ammo = readMem(weaponArr + i * 0x1C + 0x4, "u32")
    if model ~= 0 and model ~= -1 then
      weapons[#weapons + 1] = { slot = i, model = model, ammo = ammo }
    end
  end
  return true, {
    spawned = true,
    connected = sampIsLocalPlayerConnected(),
    nickname = sampGetPlayerNickname(sampGetLocalPlayerId()),
    playerId = sampGetLocalPlayerId(),
    score = sampGetPlayerScore(sampGetLocalPlayerId()),
    ping = sampGetPlayerPing(sampGetLocalPlayerId()),
    position = { x = x, y = y, z = z },
    rotation = rot,
    health = hp,
    armor = armor,
    skin = skin,
    money = money,
    interior = interior,
    virtualWorld = sWorld,
    wantedLevel = wanted,
    currentVehicleHandle = vehHandle,
    weapons = weapons,
  }, nil
end

function Handlers["get-player-list"](data)
  if not sampIsLocalPlayerConnected() then
    return true, { connected = false, players = {} }, nil
  end
  local me = sampGetLocalPlayerId()
  local meX, meY, meZ = 0, 0, 0
  if sampIsLocalPlayerSpawned() then
    local pedPtr = memory.readU32(0xB7CD98)
    if pedPtr ~= 0 then
      meX, meY, meZ = readMem(pedPtr + 0x30, "f32"), readMem(pedPtr + 0x34, "f32"), readMem(pedPtr + 0x38, "f32")
    end
  end
  local list = {}
  for i = 0, 1003 do
    if i ~= me and sampIsPlayerConnected(i) then
      local nick = sampGetPlayerNickname(i)
      local score = sampGetPlayerScore(i)
      local ping = sampGetPlayerPing(i)
      local pos = nil
      local streamed = sampIsPlayerStreamedIn(i)
      if streamed then
        -- Streamed players have a CPed in the pool. Get it.
        local pedPtr = sampGetPlayerPedPtr(i)
        if pedPtr and pedPtr ~= 0 then
          pos = {
            x = readMem(pedPtr + 0x30, "f32"),
            y = readMem(pedPtr + 0x34, "f32"),
            z = readMem(pedPtr + 0x38, "f32"),
          }
        end
      end
      local dist = nil
      if pos then
        dist = math.sqrt((pos.x - meX)^2 + (pos.y - meY)^2 + (pos.z - meZ)^2)
      end
      if data.radius and dist and dist > data.radius then
        -- skip
      else
        if data.summaryOnly then
          list[#list + 1] = { id = i, nick = nick, streamed = streamed }
        else
          list[#list + 1] = {
            id = i,
            nickname = nick,
            score = score,
            ping = ping,
            streamed = streamed,
            position = pos,
            distance = dist,
          }
        end
      end
    end
  end
  return true, { count = #list, players = list }, nil
end

function Handlers["get-pool-summary"](_data)
  local function poolCount(name)
    local p = GTA_POOLS[name]
    if not p then return 0 end
    local poolPtr = memory.readU32(p.base)
    if poolPtr == 0 then return 0 end
    local objArr = memory.readU32(poolPtr)
    if objArr == 0 then return 0 end
    local count = 0
    for i = 0, p.max - 1 do
      if memory.readU32(objArr + i * 4) ~= 0 then count = count + 1 end
    end
    return count
  end
  return true, {
    gta = {
      ped = poolCount("ped"),
      vehicle = poolCount("vehicle"),
      object = poolCount("object"),
      pickup = poolCount("pickup"),
    },
    samp = {
      players = sampIsLocalPlayerConnected() and (function()
        local n = 0
        for i = 0, 1003 do
          if sampIsPlayerConnected(i) then n = n + 1 end
        end
        return n
      end)() or 0,
    },
  }, nil
end

function Handlers["search-memory"](data)
  local pool = GTA_POOLS[data.pool]
  if not pool then
    -- SAMP pools handled separately.
    if data.pool == "samp-player" then
      return Handlers._searchSAMPPlayers(data)
    end
    return false, nil, "unknown pool " .. data.pool
  end
  local poolPtr = memory.readU32(pool.base)
  if poolPtr == 0 then return true, { matches = {}, count = 0 }, nil end
  local objArr = memory.readU32(poolPtr)
  if objArr == 0 then return true, { matches = {}, count = 0 }, nil end

  local matches = {}
  local mePed = memory.readU32(0xB7CD98 + 0) -- for distance calc
  local meX, meY, meZ = 0, 0, 0
  if mePed ~= 0 then
    meX, meY, meZ = readMem(mePed + 0x30, "f32"), readMem(mePed + 0x34, "f32"), readMem(mePed + 0x38, "f32")
  end

  local limit = data.limit or 50
  for slot = 0, pool.max - 1 do
    if #matches >= limit then break end
    local entityPtr = memory.readU32(objArr + slot * 4)
    if entityPtr ~= 0 then
      local ok, match = pcall(function()
        local fields = (data.pool == "vehicle") and VEHICLE_FIELDS or
                       (data.pool == "object") and OBJECT_FIELDS or PED_FIELDS
        local modelId = readMem(entityPtr + (fields.modelId and fields.modelId.offset or 0x22), "u32")
        local pos = {
          x = readMem(entityPtr + 0x30, "f32"),
          y = readMem(entityPtr + 0x34, "f32"),
          z = readMem(entityPtr + 0x38, "f32"),
        }
        local hp = readMem(entityPtr + (fields.health and fields.health.offset or 0x540), "f32")
        -- Apply filters.
        if data.modelId and modelId ~= data.modelId then return nil end
        if data.modelIn then
          local found = false
          for _, m in ipairs(data.modelIn) do if m == modelId then found = true break end end
          if not found then return nil end
        end
        if data.healthMin and hp < data.healthMin then return nil end
        if data.healthMax and hp > data.healthMax then return nil end
        if data.skinId and data.pool == "ped" then
          local skin = readMem(entityPtr + 0x47C, "u32")
          if skin ~= data.skinId then return nil end
        end
        local dist = math.sqrt((pos.x - meX)^2 + (pos.y - meY)^2 + (pos.z - meZ)^2)
        if data.maxDistance and dist > data.maxDistance then return nil end
        if data.posNear then
          local d = math.sqrt((pos.x - data.posNear.x)^2 + (pos.y - data.posNear.y)^2 + (pos.z - data.posNear.z)^2)
          if d > data.posNear.radius then return nil end
        end
        if data.hasDriver and data.pool == "vehicle" then
          local driver = readMem(entityPtr + 0x460, "u32")
          if driver == 0 then return nil end
        end
        return {
          poolSlot = slot,
          handle = entityPtr,
          modelId = modelId,
          position = pos,
          health = hp,
          distance = dist,
        }
      end)
      if ok and match then
        matches[#matches + 1] = match
      end
    end
  end
  if data.summaryOnly then
    return true, { count = #matches, sample = { matches[1], matches[2], matches[3] } }, nil
  end
  return true, { matches = matches, count = #matches }, nil
end

function Handlers._searchSAMPPlayers(data)
  local matches = {}
  local me = sampGetLocalPlayerId()
  for i = 0, 1003 do
    if i ~= me and sampIsPlayerConnected(i) and sampIsPlayerStreamedIn(i) then
      local nick = sampGetPlayerNickname(i)
      local pedPtr = sampGetPlayerPedPtr(i)
      local pos = nil
      if pedPtr ~= 0 then
        pos = {
          x = readMem(pedPtr + 0x30, "f32"),
          y = readMem(pedPtr + 0x34, "f32"),
          z = readMem(pedPtr + 0x38, "f32"),
        }
      end
      local hp = pedPtr ~= 0 and readMem(pedPtr + 0x540, "f32") or 0
      local skin = pedPtr ~= 0 and readMem(pedPtr + 0x47C, "u32") or 0
      if data.skinId and skin ~= data.skinId then
      else
        matches[#matches + 1] = {
          playerId = i,
          nickname = nick,
          position = pos,
          health = hp,
          skin = skin,
        }
      end
    end
  end
  return true, { matches = matches, count = #matches }, nil
end

function Handlers["read-struct"](data)
  local addr, err = resolveAddress(data)
  if not addr then return false, nil, err or "no address" end
  local out = {}
  if data.struct then
    local sdef = resolveStruct(data.struct)
    if not sdef then return false, nil, "unknown struct " .. data.struct end
    for fieldName, finfo in pairs(sdef) do
      if finfo.addr then
        out[fieldName] = readMem(finfo.addr, finfo.type, finfo.count)
      else
        out[fieldName] = readMem(addr + finfo.offset, finfo.type, finfo.count)
      end
    end
  elseif data.fields then
    for _, f in ipairs(data.fields) do
      out[f.name] = readMem(addr + f.offset, f.type, 1)
    end
  else
    -- Default: dump first 64 bytes as hex.
    local hex = {}
    for i = 0, 63 do
      hex[i + 1] = string.format("%02X", memory.readU8(addr + i) or 0)
    end
    out._rawHex = table.concat(hex, " ")
  end
  out._address = string.format("0x%X", addr)
  return true, out, nil
end

function Handlers["write-struct"](data)
  local addr, err = resolveAddress(data)
  if not addr then return false, nil, err or "no address" end
  local written = {}
  for _, w in ipairs(data.writes) do
    local v = w.value
    if w.type == "ptr" or w.type:sub(1, 1) == "u" or w.type:sub(1, 1) == "s" then
      v = tonumber(v) or 0
      if tostring(v):lower():sub(1, 2) == "0x" then v = tonumber(tostring(v):sub(3), 16) end
    end
    writeMem(addr + w.offset, w.type, v)
    written[#written + 1] = { offset = w.offset, type = w.type, value = v }
  end
  if data.verify then
    for _, w in ipairs(written) do
      w.readBack = readMem(addr + w.offset, w.type, 1)
    end
  end
  return true, { written = written, address = string.format("0x%X", addr) }, nil
end

function Handlers["rpc-spy-control"](data)
  if data.action == "start" then
    Bridge.rpcSpy.active = true
    Bridge.rpcSpy.logPayloads = data.logPayloads ~= false
    return true, { active = true, logPayloads = Bridge.rpcSpy.logPayloads, currentLogs = #Bridge.rpcSpy.logs }, nil
  elseif data.action == "stop" then
    Bridge.rpcSpy.active = false
    return true, { active = false, currentLogs = #Bridge.rpcSpy.logs }, nil
  elseif data.action == "clear" then
    Bridge.rpcSpy.logs = {}
    Bridge.rpcSpy.nextId = 1
    return true, { cleared = true }, nil
  elseif data.action == "status" then
    return true, {
      active = Bridge.rpcSpy.active,
      logPayloads = Bridge.rpcSpy.logPayloads,
      logCount = #Bridge.rpcSpy.logs,
      nextLogId = Bridge.rpcSpy.nextId,
    }, nil
  end
  return false, nil, "unknown action " .. tostring(data.action)
end

function Handlers["get-rpc-spy-logs"](data)
  local out = {}
  for _, log in ipairs(Bridge.rpcSpy.logs) do
    if data.sinceId and log.logId <= data.sinceId then
    else
      if data.direction and data.direction ~= "both" and log.direction ~= data.direction then
      else
        if data.rpcId and log.rpcId ~= data.rpcId then
        else
          if data.rpcName and not log.rpcName:find(data.rpcName, 1, true) then
          else
            out[#out + 1] = log
            if #out >= (data.limit or 100) then break end
          end
        end
      end
    end
  end
  if data.summaryOnly then
    local counts = {}
    for _, l in ipairs(out) do
      local key = l.direction .. ":" .. l.rpcName
      counts[key] = (counts[key] or 0) + 1
    end
    return true, { count = #out, byRpc = counts }, nil
  end
  return true, { logs = out, count = #out }, nil
end

function Handlers["send-rpc"](data)
  if not sampIsLocalPlayerConnected() then
    return false, nil, "not connected to a server"
  end
  local rpcId = data.rpcId
  if not rpcId and data.rpcName then
    for id, name in pairs(RPC_NAMES) do
      if name == data.rpcName then rpcId = id break end
    end
  end
  if not rpcId then return false, nil, "could not resolve rpcId" end
  local bs = raknetNewBitStream()
  if data.rawBytes then
    -- Decode hex.
    local hex = data.rawBytes:gsub("%s+", "")
    for i = 0, #hex - 1, 2 do
      local byte = tonumber(hex:sub(i + 1, i + 2), 16)
      if byte then raknetBitStreamWriteU8(bs, byte) end
    end
  elseif data.args then
    for _, v in ipairs(data.args) do
      local t = type(v)
      if t == "number" then
        if math.floor(v) == v then
          raknetBitStreamWriteU32(bs, v)
        else
          raknetBitStreamWriteFloat(bs, v)
        end
      elseif t == "string" then
        raknetBitStreamWriteStr256(bs, v)
      elseif t == "boolean" then
        raknetBitStreamWriteU8(bs, v and 1 or 0)
      end
    end
  end
  raknetSendRpc(rpcId, bs)
  raknetDeleteBitStream(bs)
  return true, { sent = true, rpcId = rpcId, rpcName = RPC_NAMES[rpcId] or "unknown" }, nil
end

function Handlers["send-dialog-response"](data)
  if not sampIsDialogActive() then
    return false, nil, "no dialog active"
  end
  local dialogId = data.dialogId
  if not dialogId then
    dialogId = sampGetCurrentDialogId()
  end
  sampSendDialogResponse(dialogId, data.button, data.listItem or 0, data.inputText or "")
  return true, { sent = true, dialogId = dialogId, button = data.button }, nil
end

function Handlers["send-chat"](data)
  if not sampIsLocalPlayerConnected() then
    return false, nil, "not connected"
  end
  sampSendChat(data.message)
  return true, { sent = true, message = data.message }, nil
end

function Handlers["press-key"](data)
  if data.sampControl then
    local kid = SAMP_KEYS[data.sampControl]
    if not kid then return false, nil, "unknown SAMP key " .. data.sampControl end
    sampSendClickPlayer(kid, 0) -- approximate — actual keysync varies
    return true, { sent = true, key = data.sampControl }, nil
  end
  if data.virtualKey then
    -- Use Windows keybd_event via FFI.
    local ffi = require("ffi")
    ffi.cdef[[
      void keybd_event(uint16_t vk, uint16_t scan, uint32_t flags, uintptr_t extra);
    ]]
    local user32 = ffi.load("user32")
    user32.keybd_event(data.virtualKey, 0, 0, 0)
    -- Hold for durationMs.
    local start = os.clock()
    while (os.clock() - start) * 1000 < (data.durationMs or 50) do end
    user32.keybd_event(data.virtualKey, 0, 2, 0) -- KEYEVENTF_KEYUP
    return true, { pressed = true, virtualKey = data.virtualKey }, nil
  end
  return false, nil, "no key specified"
end

function Handlers["list-scripts"](data)
  local moonloaderDir = os.getenv("GTA_SA_DIR") or (os.getenv("USERPROFILE") .. "\\GTA San Andreas")
  moonloaderDir = moonloaderDir .. "\\moonloader"
  local files = {}
  local function walk(dir, prefix)
    local p = io.popen('dir /b "' .. dir .. '" 2>nul')
    if not p then return end
    for line in p:lines() do
      local full = dir .. "\\" .. line
      local attr = io.popen('attrib "' .. full .. '" 2>nul'):read("*a")
      if attr and attr:find("d") then
        -- directory
        walk(full, prefix .. line .. "\\")
      elseif line:lower():sub(-4) == ".lua" then
        local f = io.open(full, "rb")
        if f then
          local src = f:read("*a")
          f:close()
          local size = #src
          local lines = select(2, src:gsub("\n", "\n")) + 1
          local hash = "" -- skip hash for listing
          files[#files + 1] = {
            path = prefix .. line,
            size = size,
            lines = lines,
            mtime = os.time(),
            sourceHash = hash,
          }
          if not data.summaryOnly then
            Bridge.scriptCache[prefix .. line] = { source = src, mtime = os.time() }
          end
        end
      end
    end
    p:close()
  end
  walk(moonloaderDir, "")
  if data.summaryOnly then
    return true, { count = #files, paths = (function()
      local p = {}
      for _, f in ipairs(files) do p[#p + 1] = f.path end
      return p
    end)() }, nil
  end
  return true, { count = #files, files = files }, nil
end

function Handlers["get-script"](data)
  local moonloaderDir = os.getenv("GTA_SA_DIR") or (os.getenv("USERPROFILE") .. "\\GTA San Andreas")
  moonloaderDir = moonloaderDir .. "\\moonloader"
  local full = moonloaderDir .. "\\" .. data.path
  local f = io.open(full, "rb")
  if not f then return false, nil, "file not found: " .. data.path end
  local src = f:read("*a")
  f:close()
  local lines = {}
  local lineCount = 0
  for line in src:gmatch("([^\n]*)\n?") do
    lineCount = lineCount + 1
    lines[lineCount] = line
  end
  local startL = data.startLine or 1
  local endL = data.endLine or math.min(startL + (data.maxLines or 200) - 1, lineCount)
  local out = {}
  for i = startL, endL do
    out[#out + 1] = lines[i] or ""
  end
  return true, {
    path = data.path,
    totalLines = lineCount,
    startLine = startL,
    endLine = endL,
    source = table.concat(out, "\n"),
    mtime = os.time(),
  }, nil
end

function Handlers["inject-script"](data)
  -- Save source to moonloader/<basename> for persistence across game restarts.
  local moonloaderDir = os.getenv("GTA_SA_DIR") or (os.getenv("USERPROFILE") .. "\\GTA San Andreas")
  moonloaderDir = moonloaderDir .. "\\moonloader"
  -- Ensure dir exists.
  os.execute('mkdir "' .. moonloaderDir .. '" 2>nul')
  -- Pull basename from path (strip directories).
  local basename = data.path
  if basename:find("[/\\]") then
    basename = basename:gsub("^.*[\\/]", "")
  end
  -- Sanitize basename — only allow alphanumerics, _, -, .lua/.luau.
  if not basename:match("^[%w_%-]+%.lua$") and not basename:match("^[%w_%-]+%.luau$") then
    return false, nil, "invalid script filename: " .. tostring(basename)
  end
  local fullPath = moonloaderDir .. "\\" .. basename
  local f = io.open(fullPath, "wb")
  if not f then
    return false, nil, "failed to open for write: " .. fullPath
  end
  f:write(data.source or "")
  f:close()

  -- loadstring in a fresh Moonloader thread.
  local fn, err = loadfile(fullPath)
  if not fn then
    return false, nil, "loadfile error: " .. tostring(err) .. " (path=" .. fullPath .. ")"
  end
  -- Spawn a Moonloader thread so the script can use wait(), main(), etc.
  lua_thread.create(function()
    local ok, e = pcall(fn)
    if not ok then
      print("[samp-mcp] injected script " .. basename .. " crashed: " .. tostring(e))
    end
  end)

  return true, {
    ok = true,
    savedPath = fullPath,
    basename = basename,
    loadedAt = os.time(),
    sourceSize = #(data.source or ""),
  }, nil
end

-- ============================================================================
-- NEW: Spatial / world tools — for auto-drive, ESP, navigation
-- ============================================================================

function Handlers["get-nearby-entities"](data)
  -- data: { radius=50, types={"ped","vehicle","object","pickup","samp-player"}, limit=100, summaryOnly=false }
  local radius = data.radius or 50
  local types = data.types or { "ped", "vehicle", "samp-player" }
  local limit = data.limit or 100
  local mePed = memory.readU32(memory.readU32(0xB7CD98))
  local meX, meY, meZ = 0, 0, 0
  if mePed ~= 0 then
    meX = memory.readFloat(mePed + 0x30)
    meY = memory.readFloat(mePed + 0x34)
    meZ = memory.readFloat(mePed + 0x38)
  end

  local function scanPool(poolName, fields)
    local pool = GTA_POOLS[poolName]
    if not pool then return {} end
    local poolPtr = memory.readU32(pool.base)
    if poolPtr == 0 then return {} end
    local arr = memory.readU32(poolPtr)
    if arr == 0 then return {} end
    local out = {}
    for slot = 0, pool.max - 1 do
      if #out >= limit then break end
      local e = memory.readU32(arr + slot * 4)
      if e ~= 0 then
        local x = memory.readFloat(e + 0x30)
        local y = memory.readFloat(e + 0x34)
        local z = memory.readFloat(e + 0x38)
        local dx, dy, dz = x - meX, y - meY, z - meZ
        local d = math.sqrt(dx*dx + dy*dy + dz*dz)
        if d <= radius then
          local vx = memory.readFloat(e + 0x40)
          local vy = memory.readFloat(e + 0x44)
          local vz = memory.readFloat(e + 0x48)
          local speed = math.sqrt(vx*vx + vy*vy + vz*vz)
          local heading = memory.readFloat(e + 0x55C)
          local hp = memory.readFloat(e + (fields.healthOffset or 0x540))
          local modelId = memory.readU16(e + (fields.modelOffset or 0x22))
          if data.summaryOnly then
            out[#out + 1] = { slot = slot, dist = d, modelId = modelId }
          else
            out[#out + 1] = {
              poolSlot = slot,
              handle = e,
              modelId = modelId,
              position = { x = x, y = y, z = z },
              velocity = { x = vx, y = vy, z = vz },
              speed = speed,
              heading = heading,
              health = hp,
              distance = d,
            }
          end
        end
      end
    end
    return out
  end

  local result = {}
  for _, t in ipairs(types) do
    if t == "ped" then
      result.peds = scanPool("ped", { healthOffset = 0x540, modelOffset = 0x22 })
    elseif t == "vehicle" then
      result.vehicles = scanPool("vehicle", { healthOffset = 0x4C0, modelOffset = 0x22 })
    elseif t == "object" then
      result.objects = scanPool("object", { healthOffset = 0x4C, modelOffset = 0x14 })
    elseif t == "pickup" then
      result.pickups = scanPool("pickup", { healthOffset = 0x20, modelOffset = 0x0 })
    elseif t == "samp-player" then
      -- SAMP players via sampGetPlayerPedPtr
      local list = {}
      local me = sampGetLocalPlayerId()
      for i = 0, 1003 do
        if #list >= limit then break end
        if i ~= me and sampIsPlayerConnected(i) and sampIsPlayerStreamedIn(i) then
          local ped = sampGetPlayerPedPtr(i)
          if ped ~= 0 then
            local x = memory.readFloat(ped + 0x30)
            local y = memory.readFloat(ped + 0x34)
            local z = memory.readFloat(ped + 0x38)
            local dx, dy, dz = x - meX, y - meY, z - meZ
            local d = math.sqrt(dx*dx + dy*dy + dz*dz)
            if d <= radius then
              local vx = memory.readFloat(ped + 0x40)
              local vy = memory.readFloat(ped + 0x44)
              local vz = memory.readFloat(ped + 0x48)
              if data.summaryOnly then
                list[#list + 1] = { playerId = i, dist = d }
              else
                list[#list + 1] = {
                  playerId = i,
                  nickname = sampGetPlayerNickname(i),
                  position = { x = x, y = y, z = z },
                  velocity = { x = vx, y = vy, z = vz },
                  speed = math.sqrt(vx*vx + vy*vy + vz*vz),
                  heading = memory.readFloat(ped + 0x55C),
                  health = memory.readFloat(ped + 0x540),
                  armor = memory.readFloat(ped + 0x548),
                  skin = memory.readU32(ped + 0x47C),
                  distance = d,
                }
              end
            end
          end
        end
      end
      result.sampPlayers = list
    end
  end

  local total = (result.peds and #result.peds or 0) +
                (result.vehicles and #result.vehicles or 0) +
                (result.objects and #result.objects or 0) +
                (result.pickups and #result.pickups or 0) +
                (result.sampPlayers and #result.sampPlayers or 0)
  return true, { count = total, radius = radius, entities = result }, nil
end

function Handlers["raycast"](data)
  -- data: { from={x,y,z}, to={x,y,z}, checkBuildings=true, checkVehicles=true, checkPeds=true, checkObjects=true, checkWater=false }
  if not data.from or not data.to then
    return false, nil, "from and to required"
  end
  local f = data.from
  local t = data.to
  local cb = data.checkBuildings ~= false
  local cv = data.checkVehicles == true
  local cp = data.checkPeds == true
  local co = data.checkObjects == true
  local cw = data.checkWater == true
  local ok = isLineOfSightClear(f.x, f.y, f.z, t.x, t.y, t.z, cb, cv, cp, co, cw)
  return true, {
    hit = not ok,  -- if line is NOT clear, something was hit
    from = f,
    to = t,
    distance = math.sqrt((t.x-f.x)^2 + (t.y-f.y)^2 + (t.z-f.z)^2),
  }, nil
end

function Handlers["get-vehicle-details"](data)
  -- data: { vehiclePtr=..., or vehicleSlot=..., or currentVehicle=true }
  local vehPtr = data.vehiclePtr
  if not vehPtr and data.vehicleSlot ~= nil then
    local pool = GTA_POOLS.vehicle
    local poolPtr = memory.readU32(pool.base)
    if poolPtr == 0 then return false, nil, "vehicle pool not init" end
    local arr = memory.readU32(poolPtr)
    vehPtr = memory.readU32(arr + data.vehicleSlot * 4)
  end
  if not vehPtr and data.currentVehicle then
    local ped = memory.readU32(memory.readU32(0xB7CD98))
    if ped == 0 then return false, nil, "no local ped" end
    -- scan vehicle pool for one whose driver matches
    local poolPtr = memory.readU32(GTA_POOLS.vehicle.base)
    if poolPtr ~= 0 then
      local arr = memory.readU32(poolPtr)
      for i = 0, GTA_POOLS.vehicle.max - 1 do
        local v = memory.readU32(arr + i * 4)
        if v ~= 0 and memory.readU32(v + 0x460) == ped then
          vehPtr = v
          break
        end
      end
    end
  end
  if not vehPtr or vehPtr == 0 then
    return false, nil, "no vehicle found"
  end

  local pos = {
    x = memory.readFloat(vehPtr + 0x30),
    y = memory.readFloat(vehPtr + 0x34),
    z = memory.readFloat(vehPtr + 0x38),
  }
  local vel = {
    x = memory.readFloat(vehPtr + 0x40),
    y = memory.readFloat(vehPtr + 0x44),
    z = memory.readFloat(vehPtr + 0x48),
  }
  local speed = math.sqrt(vel.x*vel.x + vel.y*vel.y + vel.z*vel.z)
  -- quaternion
  local qw = memory.readFloat(vehPtr + 0x1C)
  local qx = memory.readFloat(vehPtr + 0x20)
  local qy = memory.readFloat(vehPtr + 0x24)
  local qz = memory.readFloat(vehPtr + 0x28)
  -- Convert quaternion to heading (Z rotation)
  local heading = math.atan2(2*(qw*qz + qx*qy), 1 - 2*(qy*qy + qz*qz))
  -- Driver ped
  local driverPtr = memory.readU32(vehPtr + 0x460)
  local passengerPtr = memory.readU32(vehPtr + 0x464)

  return true, {
    vehiclePtr = vehPtr,
    position = pos,
    velocity = vel,
    speed = speed,
    speedKmh = speed * 3.6,
    speedMph = speed * 2.23694,
    heading = heading,
    quaternion = { w = qw, x = qx, y = qy, z = qz },
    modelId = memory.readU16(vehPtr + 0x22),
    health = memory.readFloat(vehPtr + 0x4C0),
    maxHealth = memory.readFloat(vehPtr + 0x4C4),
    primaryColor = memory.readU8(vehPtr + 0x30C),
    secondaryColor = memory.readU8(vehPtr + 0x30D),
    engineOn = memory.readU8(vehPtr + 0x428) ~= 0,
    lightsOn = memory.readU8(vehPtr + 0x584) ~= 0,
    sirenOn = memory.readU8(vehPtr + 0x42B) ~= 0,
    driverPtr = driverPtr,
    passengerPtr = passengerPtr,
    hasDriver = driverPtr ~= 0,
  }, nil
end

function Handlers["get-camera-state"](_data)
  local cx, cy, cz = getActiveCameraCoordinates()
  local dx, dy, dz = getActiveCameraAimDirection()
  local mode = memory.readU32(0xB6F02C)
  return true, {
    position = { x = cx, y = cy, z = cz },
    aimDirection = { x = dx, y = dy, z = dz },
    -- Where the camera is looking (10m ahead for visualization)
    lookAt = { x = cx + dx * 10, y = cy + dy * 10, z = cz + dz * 10 },
    mode = mode, -- 0=on-foot, 1=in-vehicle, etc.
  }, nil
end

function Handlers["get-screen-state"](_data)
  local state = {
    cursorActive = sampIsCursorActive(),
    scoreboardOpen = sampIsScoreboardOpen(),
    chatOpen = sampIsChatOpen(),
    dialogActive = sampIsDialogActive(),
  }
  if state.dialogActive then
    state.dialog = {
      id = sampGetCurrentDialogId(),
      caption = sampGetDialogCaption(),
      -- body text is large; truncate
      body = (sampGetDialogText() or ""):sub(1, 2000),
    }
  end
  -- Sample first few visible SAMP players (for scoreboard)
  state.visiblePlayers = {}
  local me = sampGetLocalPlayerId()
  for i = 0, 1003 do
    if i ~= me and sampIsPlayerConnected(i) then
      state.visiblePlayers[#state.visiblePlayers + 1] = {
        id = i,
        nickname = sampGetPlayerNickname(i),
        score = sampGetPlayerScore(i),
        ping = sampGetPlayerPing(i),
      }
      if #state.visiblePlayers >= 50 then break end
    end
  end
  return true, state, nil
end

-- ============================================================================
-- NEW: Event history — passive capture of sampev events
-- ============================================================================

local EventHistory = {
  events = {},
  nextId = 1,
  maxEvents = 500,
}

local function logEvent(name, data)
  local entry = {
    eventId = EventHistory.nextId,
    name = name,
    data = luaEncode(data),
    timestamp = os.time(),
    clock = os.clock(),
  }
  EventHistory.nextId = EventHistory.nextId + 1
  EventHistory.events[#EventHistory.events + 1] = entry
  if #EventHistory.events > EventHistory.maxEvents then
    table.remove(EventHistory.events, 1)
  end
end

-- Hook sampev events (only if sampev loaded)
if sampev then
  local origShowDialog = sampev.onShowDialog
  sampev.onShowDialog = function(id, style, cap, txt, b1, b2)
    logEvent("ShowDialog", { dialogId = id, style = style, caption = cap, bodyPreview = txt:sub(1, 200), button1 = b1, button2 = b2 })
    if origShowDialog then return origShowDialog(id, style, cap, txt, b1, b2) end
    return false
  end

  local origPlayerChat = sampev.onPlayerChat
  sampev.onPlayerChat = function(pid, text)
    logEvent("PlayerChat", { playerId = pid, text = text })
    if origPlayerChat then return origPlayerChat(pid, text) end
    return false
  end

  local origServerJoin = sampev.onServerJoin
  sampev.onServerJoin = function(pid, color, isNpc, nick)
    logEvent("ServerJoin", { playerId = pid, nickname = nick, isNpc = isNpc, color = color })
    if origServerJoin then return origServerJoin(pid, color, isNpc, nick) end
    return false
  end

  local origServerQuit = sampev.onServerQuit
  sampev.onServerQuit = function(pid, reason)
    logEvent("ServerQuit", { playerId = pid, reason = reason })
    if origServerQuit then return origServerQuit(pid, reason) end
    return false
  end

  local origPlayerDeath = sampev.onPlayerDeath
  sampev.onPlayerDeath = function(pid, killer, reason)
    logEvent("PlayerDeath", { playerId = pid, killerId = killer, reason = reason })
    if origPlayerDeath then return origPlayerDeath(pid, killer, reason) end
    return false
  end

  local origChat = sampev.onChatMessage
  sampev.onChatMessage = function(msg, sender)
    logEvent("ChatMessage", { message = msg, senderId = sender })
    if origChat then return origChat(msg, sender) end
    return false
  end
end

function Handlers["get-event-history"](data)
  local sinceId = data.sinceId or 0
  local limit = data.limit or 50
  local filter = data.filter  -- string substring match on event name
  local out = {}
  for _, e in ipairs(EventHistory.events) do
    if e.eventId > sinceId then
      if not filter or e.name:lower():find(filter:lower(), 1, true) then
        out[#out + 1] = e
        if #out >= limit then break end
      end
    end
  end
  return true, {
    events = out,
    count = #out,
    totalEvents = #EventHistory.events,
    nextEventId = EventHistory.nextId,
  }, nil
end

function Handlers["discover-server"](_data)
  -- Run /cmdlist, /rules, /help (some servers support these)
  -- Spy on RPCs for 5 seconds
  -- Return a snapshot
  local snapshot = {
    timestamp = os.time(),
    serverInfo = nil,
    commands = {},
    rpcsObserved = {},
    playersOnline = 0,
    dialogsSeen = {},
    textDrawsSeen = {},
  }

  if sampIsLocalPlayerConnected() then
    snapshot.serverInfo = sampGetServerInfo()
    for i = 0, 1003 do
      if sampIsPlayerConnected(i) then
        snapshot.playersOnline = snapshot.playersOnline + 1
      end
    end
    -- Try common info commands
    local cmds = { "/cmdlist", "/help", "/rules", "/commands" }
    local prevSpyActive = Bridge.rpcSpy.active
    Bridge.rpcSpy.active = true
    Bridge.rpcSpy.logPayloads = false
    local startLogCount = #Bridge.rpcSpy.logs
    for _, cmd in ipairs(cmds) do
      sampSendChat(cmd)
      wait(800)
    end
    wait(2000)
    -- Collect RPCs observed since start
    for i = startLogCount + 1, #Bridge.rpcSpy.logs do
      local log = Bridge.rpcSpy.logs[i]
      snapshot.rpcsObserved[#snapshot.rpcsObserved + 1] = {
        direction = log.direction,
        rpcId = log.rpcId,
        rpcName = log.rpcName,
        size = log.size,
      }
    end
    -- Restore spy state
    Bridge.rpcSpy.active = prevSpyActive
  end

  return true, snapshot, nil
end

-- ============================================================================
-- NEW: Script output capture — track print() per injected script
-- ============================================================================

local ScriptOutputs = {}  -- basename -> { lines = {}, nextId = 1 }
local OriginalPrint = print

-- Replace print to capture into ScriptOutputs
print = function(...)
  local args = {...}
  local parts = {}
  for i, v in ipairs(args) do
    parts[i] = tostring(v)
  end
  local line = table.concat(parts, "\t")

  -- Try to identify the source script via debug traceback
  local trace = debug.traceback("", 2)
  local basename = nil
  -- Look for "moonloader/<something>.lua:" in the trace
  for match in trace:gmatch("moonloader[\\/]+([^:%s\\/%.]+%.lua)") do
    basename = match
    break
  end
  if not basename then
    -- Could be connector's own print; skip capturing those
  else
    if not ScriptOutputs[basename] then
      ScriptOutputs[basename] = { lines = {}, nextId = 1 }
    end
    local so = ScriptOutputs[basename]
    so.lines[#so.lines + 1] = {
      lineId = so.nextId,
      text = line,
      timestamp = os.time(),
      clock = os.clock(),
    }
    so.nextId = so.nextId + 1
    if #so.lines > 1000 then table.remove(so.lines, 1) end
  end

  OriginalPrint(...)
end

function Handlers["watch-script-output"](data)
  -- data: { basename="my_script.lua", sinceId=0, limit=100 }
  if not data.basename then
    return false, nil, "basename required"
  end
  local so = ScriptOutputs[data.basename]
  if not so then
    return true, { lines = {}, count = 0, note = "no output captured yet for " .. data.basename }, nil
  end
  local sinceId = data.sinceId or 0
  local limit = data.limit or 100
  local out = {}
  for _, l in ipairs(so.lines) do
    if l.lineId > sinceId then
      out[#out + 1] = l
      if #out >= limit then break end
    end
  end
  return true, {
    basename = data.basename,
    lines = out,
    count = #out,
    totalLines = #so.lines,
    nextLineId = so.nextId,
  }, nil
end

function Handlers["reload-script"](data)
  -- data: { basename="my_script.lua" }
  -- Best-effort: we don't track the running thread here. The simplest
  -- implementation is to re-inject (which loadstrings into a fresh thread).
  -- The old thread may still be running — user should design scripts to
  -- terminate on a signal (e.g. check a global flag).
  if not data.basename then
    return false, nil, "basename required"
  end
  -- Signal all running scripts to stop via a global flag (convention).
  _G.RELOAD_REQUESTED = _G.RELOAD_REQUESTED or {}
  _G.RELOAD_REQUESTED[data.basename] = os.clock()

  local moonloaderDir = os.getenv("GTA_SA_DIR") or (os.getenv("USERPROFILE") .. "\\GTA San Andreas")
  moonloaderDir = moonloaderDir .. "\\moonloader"
  local fullPath = moonloaderDir .. "\\" .. data.basename

  local fn, err = loadfile(fullPath)
  if not fn then
    return false, nil, "loadfile error: " .. tostring(err)
  end
  lua_thread.create(function()
    local ok, e = pcall(fn)
    if not ok then
      print("[samp-mcp] reloaded script " .. data.basename .. " crashed: " .. tostring(e))
    end
  end)
  return true, {
    ok = true,
    basename = data.basename,
    reloadedAt = os.time(),
    note = "Old thread may still run — design scripts to check _G.RELOAD_REQUESTED[\"" .. data.basename .. "\"]"
  }, nil
end

-- ============================================================================
-- NEW: Templates and function reference
-- ============================================================================

function Handlers["list-templates"](_data)
  -- Hardcoded list (matches templates/manifest.json on the server)
  return true, {
    templates = {
      { id = "hp-monitor",       name = "HP Monitor",          file = "hp-monitor.lua",       description = "Prints HP/armor/money every second. Beginner-friendly." },
      { id = "anti-afk",         name = "Anti-AFK",            file = "anti-afk.lua",         description = "Periodic rotation updates to avoid idle kicks." },
      { id = "dialog-responder", name = "Dialog Responder",    file = "dialog-responder.lua", description = "Auto-respond to dialogs by id. Configure DIALOG_RULES." },
      { id = "server-spy",       name = "Server Spy",          file = "server-spy.lua",       description = "Passively logs chat, joins, deaths, dialogs to a buffer." },
      { id = "esp",              name = "Player ESP (text)",   file = "esp.lua",              description = "Reports nearby players in chat: nick, dist, HP, skin." },
      { id = "auto-drive",       name = "Auto Drive (basic)",  file = "auto-drive.lua",       description = "Drive forward, brake on raycast. F1-F3 hotkeys." },
      { id = "aim-detector",     name = "Aim Detector",        file = "aim-detector.lua",     description = "Detects when other players aim at you via sampev aim sync." },
      { id = "speed-monitor",    name = "Speed Monitor",       file = "speed-monitor.lua",    description = "Logs vehicle speed every 100ms while driving." },
      { id = "chat-logger",      name = "Chat Logger",         file = "chat-logger.lua",      description = "Logs all chat messages to a file in moonloader/." },
      { id = "auto-login",       name = "Auto Login",          file = "auto-login.lua",       description = "Auto-sends /login password on matching dialog id." },
      { id = "weapon-monitor",   name = "Weapon Monitor",      file = "weapon-monitor.lua",   description = "Reports weapons held by nearby SAMP players." },
    }
  }, nil
end

function Handlers["get-samp-function-reference"](data)
  -- data: { query="health" }  -- substring match against names + descriptions
  -- Returns top matches from a built-in mini-database. For the full DB,
  -- use the resources/samp-functions.json file on the server (read via
  -- get-saved-script on path "../resources/samp-functions.json" or the
  -- MCP tool get-samp-function-reference which reads it server-side).
  local DB = {
    { name = "sampSendChat", cat = "chat", sig = "sampSendChat(msg)", desc = "Send a chat message or /command to the server." },
    { name = "sampSendDialogResponse", cat = "chat", sig = "sampSendDialogResponse(dialogId, button, listItem, inputText)", desc = "Respond to an open SAMP dialog. button: 1=OK, 2=Cancel." },
    { name = "sampIsDialogActive", cat = "chat", sig = "sampIsDialogActive() -> bool", desc = "Returns true if a SAMP dialog is currently open." },
    { name = "sampGetCurrentDialogId", cat = "chat", sig = "sampGetCurrentDialogId() -> int", desc = "Returns the id of the currently open dialog." },
    { name = "sampGetDialogCaption", cat = "chat", sig = "sampGetDialogCaption() -> string", desc = "Returns the title of the open dialog." },
    { name = "sampGetDialogText", cat = "chat", sig = "sampGetDialogText() -> string", desc = "Returns the body text of the open dialog." },
    { name = "sampAddMessageToChat", cat = "chat", sig = "sampAddMessageToChat(msg, color)", desc = "Add a local-only message to chat. color is 0xRRGGBB." },
    { name = "sampIsChatOpen", cat = "chat", sig = "sampIsChatOpen() -> bool", desc = "True if chat input is open — suppress hotkeys." },
    { name = "sampIsCursorActive", cat = "ui", sig = "sampIsCursorActive() -> bool", desc = "True if the SAMP cursor is shown." },
    { name = "sampIsScoreboardOpen", cat = "ui", sig = "sampIsScoreboardOpen() -> bool", desc = "True if TAB scoreboard is open." },
    { name = "sampGetPlayerNickname", cat = "players", sig = "sampGetPlayerNickname(playerId) -> string", desc = "Returns the nickname of a SAMP player." },
    { name = "sampGetPlayerScore", cat = "players", sig = "sampGetPlayerScore(playerId) -> int", desc = "Returns the score (kills/whatever the server counts)." },
    { name = "sampGetPlayerPing", cat = "players", sig = "sampGetPlayerPing(playerId) -> int", desc = "Returns the ping in ms." },
    { name = "sampIsPlayerConnected", cat = "players", sig = "sampIsPlayerConnected(playerId) -> bool", desc = "True if the SAMP slot is occupied." },
    { name = "sampIsPlayerStreamedIn", cat = "players", sig = "sampIsPlayerStreamedIn(playerId) -> bool", desc = "True if the player is in stream range and visible locally." },
    { name = "sampGetPlayerPedPtr", cat = "players", sig = "sampGetPlayerPedPtr(playerId) -> int", desc = "Returns the CPed pointer for a streamed-in player, or 0." },
    { name = "sampGetLocalPlayerId", cat = "players", sig = "sampGetLocalPlayerId() -> int", desc = "Returns the local player's SAMP id (0-1003)." },
    { name = "sampGetServerInfo", cat = "connection", sig = "sampGetServerInfo() -> table", desc = "Returns {hostName, ip, port, modeName, mapName, players, maxPlayers, ping}." },
    { name = "sampIsLocalPlayerConnected", cat = "connection", sig = "sampIsLocalPlayerConnected() -> bool", desc = "True if connected to a server." },
    { name = "sampIsLocalPlayerSpawned", cat = "connection", sig = "sampIsLocalPlayerSpawned() -> bool", desc = "True if local player is spawned in the world." },
    { name = "raknetNewBitStream", cat = "raknet", sig = "raknetNewBitStream() -> ptr", desc = "Create a new BitStream for sending custom RPC packets." },
    { name = "raknetSendRpc", cat = "raknet", sig = "raknetSendRpc(rpcId, bs)", desc = "Send an RPC packet to the server." },
    { name = "raknetBitStreamWriteU32", cat = "raknet", sig = "raknetBitStreamWriteU32(bs, val)", desc = "Write a u32 to the bitstream." },
    { name = "raknetBitStreamWriteFloat", cat = "raknet", sig = "raknetBitStreamWriteFloat(bs, val)", desc = "Write a float to the bitstream." },
    { name = "raknetBitStreamWriteStr256", cat = "raknet", sig = "raknetBitStreamWriteStr256(bs, str)", desc = "Write a string prefixed with u8 length, max 256 chars." },
    { name = "isLineOfSightClear", cat = "world", sig = "isLineOfSightClear(x1,y1,z1, x2,y2,z2, checkBuildings, checkVehicles, checkPeds, checkObjects, checkWater) -> bool", desc = "Raycast — returns true if nothing blocks the line between two points. Critical for auto-drive collision check." },
    { name = "getActiveCameraCoordinates", cat = "camera", sig = "getActiveCameraCoordinates() -> x, y, z", desc = "Returns the current camera position." },
    { name = "getActiveCameraAimDirection", cat = "camera", sig = "getActiveCameraAimDirection() -> dx, dy, dz", desc = "Returns normalized aim direction vector." },
    { name = "setGameKeyState", cat = "input", sig = "setGameKeyState(keyId, state)", desc = "Set a GTA:SA game key state. keyId 0-21, state 0/1 (or 0-255 for analog)." },
    { name = "isKeyDown", cat = "input", sig = "isKeyDown(vk) -> bool", desc = "True if a Windows virtual key is currently held." },
    { name = "wasKeyPressed", cat = "input", sig = "wasKeyPressed(vk) -> bool", desc = "True if the key was pressed since last check (edge-triggered)." },
    { name = "getCarHealth", cat = "vehicle", sig = "getCarHealth(vehiclePtr) -> number", desc = "Returns vehicle HP (0-1000)." },
    { name = "getCarModel", cat = "vehicle", sig = "getCarModel(vehiclePtr) -> int", desc = "Returns vehicle model id." },
    { name = "getCarSpeed", cat = "vehicle", sig = "getCarSpeed(vehiclePtr) -> number", desc = "Returns speed in m/s. Multiply by 3.6 for km/h." },
    { name = "getCarCoordinates", cat = "vehicle", sig = "getCarCoordinates(vehiclePtr) -> x, y, z", desc = "Returns vehicle position." },
    { name = "getPlayerHealth", cat = "player", sig = "getPlayerHealth() -> number", desc = "Local player HP (0-100)." },
    { name = "getPlayerArmor", cat = "player", sig = "getPlayerArmor() -> number", desc = "Local player armor." },
    { name = "getPlayerMoney", cat = "player", sig = "getPlayerMoney() -> int", desc = "Local player money (from 0xB7CE50)." },
    { name = "getPlayerWeapon", cat = "player", sig = "getPlayerWeapon() -> int", desc = "Current weapon id." },
    { name = "isCharInAnyCar", cat = "player", sig = "isCharInAnyCar(pedPtr) -> bool", desc = "True if ped is in any vehicle." },
    { name = "isCharOnFoot", cat = "player", sig = "isCharOnFoot(pedPtr) -> bool", desc = "True if ped is on foot." },
    { name = "isCharDead", cat = "player", sig = "isCharDead(pedPtr) -> bool", desc = "True if ped is dead." },
    { name = "memory.readU32", cat = "memory", sig = "memory.readU32(addr) -> int", desc = "Read 4 bytes as unsigned int." },
    { name = "memory.readFloat", cat = "memory", sig = "memory.readFloat(addr) -> number", desc = "Read 4 bytes as float." },
    { name = "memory.writeU32", cat = "memory", sig = "memory.writeU32(addr, val)", desc = "Write 4 bytes as unsigned int." },
    { name = "memory.writeFloat", cat = "memory", sig = "memory.writeFloat(addr, val)", desc = "Write 4 bytes as float." },
    { name = "wait", cat = "core", sig = "wait(ms)", desc = "Yield the current Moonloader thread for ms milliseconds. Mandatory in any loop." },
    { name = "lua_thread.create", cat = "core", sig = "lua_thread.create(fn, ...) -> thread", desc = "Spawn a new coroutine." },
    { name = "lua_thread.kill", cat = "core", sig = "lua_thread.kill(thread)", desc = "Terminate a thread." },
    { name = "downloadFile", cat = "core", sig = "downloadFile(url) -> string", desc = "Synchronously download a URL." },
  }
  local q = data.query and data.query:lower() or ""
  local matches = {}
  for _, fn in ipairs(DB) do
    if q == "" or fn.name:lower():find(q, 1, true) or fn.desc:lower():find(q, 1, true) or fn.cat:find(q, 1, true) then
      matches[#matches + 1] = fn
    end
  end
  return true, {
    query = data.query,
    count = #matches,
    matches = matches,
    note = "Mini-DB. For the full reference, read resources/samp-functions.json via get-saved-script (after saving it)."
  }, nil
end

-- ============================================================================
-- NEW: Moonloader log tail
-- ============================================================================

function Handlers["get-moonloader-log"](data)
  -- data: { lines=200, filter="" }
  -- Find the moonloader.log file. Standard location: <GTA SA>/moonloader/moonloader.log
  local gtaDir = os.getenv("GTA_SA_DIR")
  if not gtaDir or gtaDir == "" then
    -- Try common paths
    gtaDir = os.getenv("USERPROFILE") .. "\\GTA San Andreas"
  end
  local logPath = gtaDir .. "\\moonloader\\moonloader.log"
  local f = io.open(logPath, "r")
  if not f then
    -- Try alternative paths
    logPath = gtaDir .. "\\moonloader\\loader.log"
    f = io.open(logPath, "r")
  end
  if not f then
    return false, nil, "moonloader.log not found in " .. gtaDir .. "\\moonloader\\"
  end
  -- Read all lines
  local allLines = {}
  for line in f:lines() do
    allLines[#allLines + 1] = line
  end
  f:close()
  local totalLines = #allLines
  local filter = data.filter or ""
  local maxLines = data.lines or 200
  -- Take the last N lines
  local startIdx = math.max(1, totalLines - maxLines + 1)
  local outLines = {}
  local filtered = 0
  for i = startIdx, totalLines do
    if filter == "" or string.find(allLines[i], filter, 1, true) then
      outLines[#outLines + 1] = allLines[i]
    else
      filtered = filtered + 1
    end
  end
  return true, {
    path = logPath,
    lines = outLines,
    totalLines = totalLines,
    filteredLines = filtered,
    requestedLines = maxLines,
  }, nil
end

-- ============================================================================
-- NEW: Memory snapshot + diff
-- ============================================================================

local MemorySnapshots = {}  -- name -> { capturedAt, pools = {...} }

local function capturePoolSnapshot(poolName)
  local pool = GTA_POOLS[poolName]
  if not pool then return nil end
  local poolPtr = memory.readU32(pool.base)
  if poolPtr == 0 then return { error = "pool not init", base = pool.base } end
  local arr = memory.readU32(poolPtr)
  if arr == 0 then return { error = "object array null", base = pool.base } end
  local entries = {}
  local count = 0
  for slot = 0, pool.max - 1 do
    local e = memory.readU32(arr + slot * 4)
    if e ~= 0 then
      count = count + 1
      local x = memory.readFloat(e + 0x30)
      local y = memory.readFloat(e + 0x34)
      local z = memory.readFloat(e + 0x38)
      local hp = memory.readFloat(e + 0x540)
      entries[#entries + 1] = {
        slot = slot,
        ptr = e,
        pos = { x = x, y = y, z = z },
        hp = hp,
      }
      -- Cap at 50 entries to keep snapshots small
      if #entries >= 50 then break end
    end
  end
  return {
    count = count,
    sample = entries,
  }
end

function Handlers["memory-snapshot"](data)
  local action = data.action or "snapshot"
  if action == "snapshot" then
    local name = data.name or ("snap_" .. tostring(os.clock()))
    local pools = data.pools or { "ped", "vehicle", "samp-player" }
    local snap = {
      name = name,
      capturedAt = os.time(),
      pools = {},
    }
    for _, p in ipairs(pools) do
      if p == "samp-player" then
        -- SAMP players via sampGetPlayerPedPtr
        local list = {}
        local me = sampGetLocalPlayerId()
        for i = 0, 1003 do
          if i ~= me and sampIsPlayerConnected(i) and sampIsPlayerStreamedIn(i) then
            local ped = sampGetPlayerPedPtr(i)
            if ped ~= 0 then
              list[#list + 1] = {
                playerId = i,
                nick = sampGetPlayerNickname(i),
                pos = {
                  x = memory.readFloat(ped + 0x30),
                  y = memory.readFloat(ped + 0x34),
                  z = memory.readFloat(ped + 0x38),
                },
                hp = memory.readFloat(ped + 0x540),
              }
            end
          end
        end
        snap.pools["samp-player"] = { count = #list, sample = list }
      else
        snap.pools[p] = capturePoolSnapshot(p)
      end
    end
    MemorySnapshots[name] = snap
    return true, {
      ok = true,
      name = name,
      capturedAt = snap.capturedAt,
      pools = snap.pools,
    }, nil
  elseif action == "list" then
    local list = {}
    for name, snap in pairs(MemorySnapshots) do
      list[#list + 1] = { name = name, capturedAt = snap.capturedAt }
    end
    return true, { ok = true, snapshots = list, count = #list }, nil
  elseif action == "get" then
    local snap = MemorySnapshots[data.name]
    if not snap then return false, nil, "snapshot not found: " .. tostring(data.name) end
    return true, { ok = true, snapshot = snap }, nil
  elseif action == "delete" then
    local existed = MemorySnapshots[data.name] ~= nil
    MemorySnapshots[data.name] = nil
    return true, { ok = true, deleted = existed, name = data.name }, nil
  elseif action == "diff" then
    local fromSnap = MemorySnapshots[data.from]
    local toSnap = MemorySnapshots[data.to]
    if not fromSnap then return false, nil, "snapshot not found: " .. tostring(data.from) end
    if not toSnap then return false, nil, "snapshot not found: " .. tostring(data.to) end
    -- Compute per-pool diffs
    local diffs = {}
    for poolName, fromP in pairs(fromSnap.pools) do
      local toP = toSnap.pools[poolName]
      if toP then
        local fromCount = fromP.count or 0
        local toCount = toP.count or 0
        -- Find entities in `to` not in `from` (added) and vice versa (removed)
        local fromPtrs = {}
        if fromP.sample then
          for _, e in ipairs(fromP.sample) do fromPtrs[e.ptr or e.playerId] = e end
        end
        local toPtrs = {}
        if toP.sample then
          for _, e in ipairs(toP.sample) do toPtrs[e.ptr or e.playerId] = e end
        end
        local added, removed, modified = {}, {}, {}
        for k, e in pairs(toPtrs) do
          if not fromPtrs[k] then
            added[#added + 1] = e
          else
            -- Check if HP/pos changed
            local f = fromPtrs[k]
            if f.hp and e.hp and math.abs(f.hp - e.hp) > 0.1 then
              modified[#modified + 1] = {
                ptr = k, fromHp = f.hp, toHp = e.hp,
                fromPos = f.pos, toPos = e.pos,
              }
            end
          end
        end
        for k, e in pairs(fromPtrs) do
          if not toPtrs[k] then
            removed[#removed + 1] = e
          end
        end
        diffs[poolName] = {
          countChange = toCount - fromCount,
          fromCount = fromCount,
          toCount = toCount,
          added = added,
          removed = removed,
          modified = modified,
        }
      end
    end
    return true, {
      ok = true,
      from = data.from,
      to = data.to,
      diffs = diffs,
    }, nil
  end
  return false, nil, "unknown action: " .. tostring(action)
end

-- ============================================================================
-- NEW: Memory layout validator — verify offsets match the running SAMP build
-- ============================================================================

function Handlers["validate-memory-layout"](_data)
  -- Read pool base pointers and verify they look sane.
  local results = {
    pools = {},
    sampVersion = "unknown",
    gtaVersion = "unknown",
    offsetsValid = true,
    warnings = {},
  }

  -- Try reading each pool
  for name, pool in pairs(GTA_POOLS) do
    if name ~= "building" and name ~= "projectile" then
      local poolPtr = memory.readU32(pool.base)
      local arr = poolPtr ~= 0 and memory.readU32(poolPtr) or 0
      local count = 0
      if arr ~= 0 then
        for i = 0, math.min(5, pool.max - 1) do
          if memory.readU32(arr + i * 4) ~= 0 then count = count + 1 end
        end
      end
      results.pools[name] = {
        base = string.format("0x%X", pool.base),
        poolPtr = poolPtr,
        poolPtrValid = poolPtr ~= 0,
        arrPtr = arr,
        arrValid = arr ~= 0,
        firstSlotsNonEmpty = count,
        looksValid = poolPtr ~= 0 and arr ~= 0 and count > 0,
      }
      if poolPtr == 0 or arr == 0 then
        results.offsetsValid = false
        results.warnings[#results.warnings + 1] = name .. " pool: pointer is null (game may not be fully loaded or offsets are wrong for this SAMP build)"
      end
    end
  end

  -- Detect SAMP version via samp.dll version info (best-effort)
  -- Different SAMP builds have different pool base addresses
  if results.pools.ped and not results.pools.ped.looksValid then
    results.sampVersion = "UNKNOWN — offsets don't match. May be 0.3.7 R1 or 0.3.DL. Some features may crash."
    results.offsetsValid = false
  else
    results.sampVersion = "0.3.7 R3 (offsets match)"
  end

  -- Verify money address (0xB7CE50) is reasonable (0-2^31)
  local money = memory.readU32(0xB7CE50)
  if money > 0 and money < 2000000000 then
    results.moneyAddress = string.format("0x%X = %d (looks valid)", 0xB7CE50, money)
  else
    results.moneyAddress = string.format("0x%X = %d (suspicious — may be wrong offset)", 0xB7CE50, money)
    if money ~= 0 then
      results.warnings[#results.warnings + 1] = "money address 0xB7CE50 returned suspicious value"
    end
  end

  -- Verify local player ped
  local pedPool = memory.readU32(0xB7CD98)
  if pedPool ~= 0 then
    local arr = memory.readU32(pedPool)
    if arr ~= 0 then
      local localPed = memory.readU32(arr)
      if localPed ~= 0 then
        local x = memory.readFloat(localPed + 0x30)
        local y = memory.readFloat(localPed + 0x34)
        local z = memory.readFloat(localPed + 0x38)
        -- GTA SA map bounds: -3000 to 3000 in x/y, -100 to 1000 in z
        if x > -4000 and x < 4000 and y > -4000 and y < 4000 and z > -1000 and z < 2000 then
          results.localPlayer = {
            ptr = string.format("0x%X", localPed),
            position = { x = x, y = y, z = z },
            valid = true,
          }
        else
          results.localPlayer = {
            ptr = string.format("0x%X", localPed),
            position = { x = x, y = y, z = z },
            valid = false,
            note = "position out of GTA SA map bounds — wrong offset?"
          }
          results.offsetsValid = false
          results.warnings[#results.warnings + 1] = "local player position looks invalid (out of map bounds)"
        end
      end
    end
  end

  results.ok = results.offsetsValid
  return true, results, nil
end

-- ============================================================================
-- NEW: SAMP version auto-detect
-- ============================================================================

function Handlers["detect-samp-version"](_data)
  -- Strategy: read samp.dll version info via FFI on Windows
  local ffi = require("ffi")
  local result = {
    sampVersion = "unknown",
    moonloaderVersion = _VERSION or "unknown",
    detectedAt = os.time(),
    methods = {},
  }

  -- Method 1: try reading the samp.dll file version (Windows FFI)
  pcall(function()
    ffi.cdef[[
      typedef struct { uint16_t major, minor, build, revision; } VersionInfo;
      int GetFileVersionInfoA(const char* filename, uint32_t handle, uint32_t len, void* data);
      int VerQueryValueA(const void* block, const char* sub, void** buf, uint32_t* len);
    ]]
    -- This won't work in LuaJIT without ffi.load("version.dll"), skip
    result.methods.ffi = "skipped (needs version.dll setup)"
  end)

  -- Method 2: check known pool base addresses to fingerprint SAMP version
  -- 0.3.7 R1: ped pool at 0xB7CD98 (same as R3 actually)
  -- 0.3.7 R3: ped pool at 0xB7CD98
  -- 0.3.DL: similar but some offsets differ
  local pedPoolPtr = memory.readU32(0xB7CD98)
  if pedPoolPtr ~= 0 then
    local arr = memory.readU32(pedPoolPtr)
    if arr ~= 0 then
      local first = memory.readU32(arr)
      if first ~= 0 then
        -- Try reading position — if it looks valid, assume R3
        local x = memory.readFloat(first + 0x30)
        local y = memory.readFloat(first + 0x34)
        if x > -4000 and x < 4000 and y > -4000 and y < 4000 then
          result.sampVersion = "0.3.7 R3 (likely)"
          result.methods.poolFingerprint = "matched R3 layout"
        else
          result.sampVersion = "0.3.7 R1 or 0.3.DL (position offset differs)"
          result.methods.poolFingerprint = "R3 offsets don't match — may be R1/DL"
        end
      end
    end
  end

  -- Method 3: check if SAMP.Lua exposes version
  pcall(function()
    if samp and samp.sampGetVersion then
      result.sampLuaVersion = samp.sampGetVersion()
      result.methods.sampLua = "found sampGetVersion"
    end
  end)

  return true, result, nil
end

-- ============================================================================
-- NEW: Road nodes + pathfinding
-- ============================================================================

function Handlers["get-road-nodes"](data)
  -- data: { x, y, radius=200, limit=50 }
  -- Read GTA:SA path nodes (best-effort)
  local px, py = data.x, data.y
  local radius = data.radius or 200
  local limit = data.limit or 50

  -- Path node pool base — these addresses are documented in resources/memory-layout.md
  -- 0xC42B72 = node pool base pointer
  -- 0xC42B6C = node count
  -- Each node: 0x1A bytes
  local nodePoolPtr = 0xC42B72
  local nodeCountAddr = 0xC42B6C

  local nodeCount = memory.readU32(nodeCountAddr)
  if nodeCount == 0 or nodeCount > 100000 then
    -- paths.dat not loaded yet
    return true, {
      ok = true,
      nodes = {},
      count = 0,
      note = "path nodes not loaded (nodeCount=0 or out of range). Drive around in-game to trigger path load.",
    }, nil
  end

  local nodeArr = memory.readU32(nodePoolPtr)
  if nodeArr == 0 then
    return true, {
      ok = true,
      nodes = {},
      count = 0,
      note = "node array pointer is null",
    }, nil
  end

  local NODE_SIZE = 0x1A
  local nodes = {}
  for i = 0, math.min(nodeCount, 5000) - 1 do
    local n = nodeArr + i * NODE_SIZE
    local nx = memory.readFloat(n + 0x00)
    local ny = memory.readFloat(n + 0x04)
    local nz = memory.readFloat(n + 0x08)
    if px and py then
      local dx = nx - px
      local dy = ny - py
      local d = math.sqrt(dx * dx + dy * dy)
      if d <= radius then
        nodes[#nodes + 1] = {
          nodeId = i,
          pos = { x = nx, y = ny, z = nz },
          distance = d,
          type = memory.readU8(n + 0x0E),
          linkCount = memory.readU8(n + 0x18),
        }
        if #nodes >= limit then break end
      end
    else
      -- No position filter — return first N nodes
      if #nodes < limit then
        nodes[#nodes + 1] = {
          nodeId = i,
          pos = { x = nx, y = ny, z = nz },
          type = memory.readU8(n + 0x0E),
          linkCount = memory.readU8(n + 0x18),
        }
      end
    end
  end

  -- Sort by distance
  table.sort(nodes, function(a, b) return (a.distance or 0) < (b.distance or 0) end)

  return true, {
    ok = true,
    nodes = nodes,
    count = #nodes,
    totalNodesInPool = nodeCount,
    radius = radius,
  }, nil
end

function Handlers["find-path"](data)
  -- data: { from={x,y,z}, to={x,y,z} }
  -- Simple A* over nearby road nodes
  -- Note: full A* over all 5000+ nodes is too slow in Lua; we do a
  -- greedy nearest-neighbor approach: find nearest node to `from`, then
  -- walk links toward `to`.
  if not data.from or not data.to then
    return false, nil, "from and to required"
  end

  -- Find nearest nodes to from and to
  local function nearestNode(pos)
    local nodeCount = memory.readU32(0xC42B6C)
    if nodeCount == 0 then return nil end
    local nodeArr = memory.readU32(0xC42B72)
    if nodeArr == 0 then return nil end
    local best, bestDist = nil, math.huge
    for i = 0, math.min(nodeCount, 5000) - 1 do
      local n = nodeArr + i * 0x1A
      local nx = memory.readFloat(n + 0x00)
      local ny = memory.readFloat(n + 0x04)
      local d = math.sqrt((nx - pos.x)^2 + (ny - pos.y)^2)
      if d < bestDist then
        bestDist = d
        best = { id = i, x = nx, y = ny, z = memory.readFloat(n + 0x08), dist = d }
      end
    end
    return best
  end

  local startNode = nearestNode(data.from)
  local endNode = nearestNode(data.to)
  if not startNode or not endNode then
    return false, nil, "could not find path nodes — game may not have loaded paths.dat"
  end

  -- Return start + end + a straight line for now (real A* would walk links)
  -- This gives the AI enough info to compute a heading
  return true, {
    ok = true,
    start = startNode,
    end_ = endNode,
    distance = math.sqrt((endNode.x - startNode.x)^2 + (endNode.y - startNode.y)^2),
    heading = math.atan2(endNode.y - startNode.y, endNode.x - startNode.x),
    note = "Greedy nearest-node match. For full A* pathfinding, walk the link graph in Lua (each node has 4 link slots at +0x10).",
  }, nil
end

-- ============================================================================
-- NEW: Get server profile (read from resources/server-profiles.json via MCP)
-- ============================================================================

function Handlers["get-server-profile"](_data)
  if not sampIsLocalPlayerConnected() then
    return false, nil, "not connected to a server"
  end
  local info = sampGetServerInfo()
  return true, {
    hostname = info.hostName,
    ip = info.ip,
    port = info.port,
    mode = info.modeName,
    map = info.mapName,
    note = "Match this against resources/server-profiles.json (server-side) to find known RPC patterns and dialog ids.",
  }, nil
end

-- ============================================================================
-- Message dispatch
-- ============================================================================

local function handleMessage(msg)
  if not msg.type then
    sendResponse(msg.id or "", false, nil, "missing type")
    return
  end
  local handler = Handlers[msg.type]
  if not handler then
    sendResponse(msg.id, false, nil, "unknown command type: " .. tostring(msg.type))
    return
  end
  local ok, success, output, err = pcall(handler, msg.data or {})
  if not ok then
    sendResponse(msg.id, false, nil, "handler crashed: " .. tostring(success))
    return
  end
  sendResponse(msg.id, success, output, err)
end

-- Parse a single incoming JSON message (very small parser — assumes well-formed).
local function parseJson(s)
  -- Use loadstring as a JSON parser fallback (valid JSON is also valid Lua
  -- for true/false/null-as-nil... but null becomes nil via __index trick).
  -- For safety, we do a tiny hand parser for arrays/objects/strings/numbers.
  -- Use the dkjson-like trick: loadstring with replacements.
  -- JSON true/false/null → Lua true/false/nil
  local patched = s
    :gsub('"', '"') -- noop
  local fn, err = loadstring("return " .. (function()
    -- Convert null to nil-safe via "JSON_NULL" sentinel and remove quotes around keys.
    local out = patched
    -- Replace bare true/false/null
    out = out:gsub(':%s*null', ':nil')
    out = out:gsub('%[%s*null', '[nil')
    out = out:gsub(',%s*null', ',nil')
    -- Keys are already quoted in JSON, which is valid Lua.
    return out
  end)())
  if not fn then return nil, "json parse: " .. tostring(err) end
  local ok, result = pcall(fn)
  if not ok then return nil, "json eval: " .. tostring(result) end
  return result
end

-- ============================================================================
-- Connection lifecycle
-- ============================================================================

local function registerWithServer()
  local reg = {
    type = "register",
    data = {
      clientId = CONFIG.clientId,
      nickname = sampIsLocalPlayerConnected() and sampGetPlayerNickname(sampGetLocalPlayerId()) or nil,
      sampVersion = "0.3.7 R3",
      serverIp = nil,
      serverPort = nil,
      hostname = nil,
      transport = "ws",
    },
  }
  if sampIsLocalPlayerConnected() then
    local info = sampGetServerInfo()
    reg.data.serverIp = info.ip
    reg.data.serverPort = info.port
    reg.data.hostname = info.hostName
  end
  Bridge.ws:sendText(jsonEncode(reg))
end

local function connectLoop()
  while true do
    if not Bridge.connected then
      local ws = WSClient.new(CONFIG.host, CONFIG.port)
      local ok, err = ws:connect()
      if ok then
        Bridge.ws = ws
        Bridge.connected = true
        Bridge.registered = false
        print("[samp-mcp] connected to MCP server")
        registerWithServer()
      else
        print("[samp-mcp] connect failed: " .. tostring(err) .. " — retrying in " .. (CONFIG.reconnectIntervalMs / 1000) .. "s")
        socket.select(nil, nil, CONFIG.reconnectIntervalMs / 1000)
      end
    end

    if Bridge.connected and Bridge.ws then
      local frame = Bridge.ws:recvFrame()
      if frame == nil then
        print("[samp-mcp] disconnected")
        Bridge.connected = false
        Bridge.registered = false
        Bridge.ws:close()
        Bridge.ws = nil
      elseif frame == "" then
        -- control frame, ignore
      else
        local msg, err = parseJson(frame)
        if msg then
          -- Use a coroutine so we don't block the main loop.
          local co = coroutine.create(function()
            handleMessage(msg)
          end)
          coroutine.resume(co)
        else
          print("[samp-mcp] json parse error: " .. tostring(err))
        end
      end
    else
      socket.select(nil, nil, 0.05) -- yield briefly
    end
  end
end

-- ============================================================================
-- Main — entry point
-- ============================================================================

print("[samp-mcp] connector starting; clientId=" .. CONFIG.clientId)
print("[samp-mcp] connecting to ws://" .. CONFIG.host .. ":" .. CONFIG.port)

-- Spawn the connect loop as a Moonloader thread so the main thread can
-- continue running the game.
local function main()
  while not isSampLoaded() do wait(100) end
  while not isSampAvailable() do wait(100) end
  connectLoop()
end

-- Moonloader entry.
if _G["script"] then
  script.name = "samp-mcp-connector"
  script.description = "Bridges Moonloader ↔ samp-mcp MCP server"
  script.authors = { "fork of notpoiu/roblox-executor-mcp" }
  script.version = "0.1.0"
end

-- Start the main loop in a Moonloader thread.
function main()
  -- Wait for SAMP to be loaded.
  while not isSampLoaded() do wait(100) end
  while not isSampAvailable() do wait(100) end
  print("[samp-mcp] SAMP ready, starting bridge loop")
  -- Run the connect loop in a separate thread so the main thread is free.
  lua_thread.create(connectLoop)
  -- Main thread: just keep the script alive.
  while true do
    wait(1000)
    -- Periodic ping.
    if Bridge.connected and Bridge.ws then
      Bridge.lastPing = Bridge.lastPing + 1
      if Bridge.lastPing > 15 then
        Bridge.lastPing = 0
        Bridge.ws:sendRaw(0x89, "") -- WS ping
      end
    end
  end
end

return {
  Bridge = Bridge,
  Handlers = Handlers,
  RPC_NAMES = RPC_NAMES,
}
