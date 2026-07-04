--[[
  samp-mcp connector.lua — Moonloader-side bridge to the samp-mcp MCP server.

  Target: SAMP 0.3.7 R3 + Moonloader (Lua 5.1).

  Usage:
    1. Start samp-mcp server: `npm start` (in the samp-mcp repo)
    2. Drop this file into your GTA SA /moonloader/ folder (or load via autoexec).
    3. On load, the connector connects to ws://127.0.0.1:16385/ and registers
       itself. The MCP server then forwards tool calls to this connector.

  Dependencies (Moonloader libs):
    - bit, memory, ffi (built into Moonloader)
    - samp (SAMP.Lua — ships with Moonloader)
    - raknet (SAMP.Lua)
    - sampev (SAMP.Lua — for RPC hooks)
    - vkeys (built in)
    - websocket (lua-websockets luarocks package — install via:
        luarocks install lua-websockets
      Or fall back to the manual socket-based WS implementation included below.)

  RPC id table, memory offsets, and SAMP 0.3.7 R3 struct layouts are
  embedded below — see RPC_NAMES, SAMP_POOLS, PED_FIELDS, etc.
]]

local bit = require("bit")
local memory = require("memory")
local samp = require("samp.samp")
local raknet = require("samp.raknet")
local sampev = require("lib.samp.events")
local vkeys = require("vkeys")
local socket = require("socket")

-- Try to load a proper WebSocket client lib.
local WS_LIB = nil
for _, name in ipairs({ "websocket.client", "websocket", "ws.client" }) do
  local ok, lib = pcall(require, name)
  if ok then
    WS_LIB = lib
    break
  end
end

-- ============================================================================
-- Configuration
-- ============================================================================

local CONFIG = {
  host = "127.0.0.1",
  port = 16385,
  clientId = nil, -- generated on first run, persisted to a config file
  reconnectIntervalMs = 3000,
  pingIntervalMs = 15000,
  maxRpcLogs = 1000,
  sanitizeDepth = 8,
  sanitizeEntries = 60,
  sanitizeStringLen = 500,
}

-- Load persisted clientId if present.
local cfgFile = os.getenv("USERPROFILE") .. "\\samp-mcp-client.ini"
local function loadClientId()
  local f = io.open(cfgFile, "r")
  if f then
    local s = f:read("*a")
    f:close()
    s = s:match("^%s*(.-)%s*$")
    if s and #s > 0 then return s end
  end
  local newId = "c-" .. string.format("%012x", os.time()) .. "-" ..
                string.format("%04x", math.random(0, 0xFFFF))
  local f2 = io.open(cfgFile, "w")
  if f2 then
    f2:write(newId)
    f2:close()
  end
  return newId
end
CONFIG.clientId = loadClientId()

-- ============================================================================
-- WebSocket client (manual impl over lua-socket as fallback)
-- ============================================================================

-- Minimal WS client (RFC 6455) — protocol 13, no SSL, no extensions.
-- We only need: connect, sendText, recvText (blocking), close.

local WSClient = {}
WSClient.__index = WSClient

local function base64_encode(data)
  -- Minimal base64 encoder (no padding-stripping, handles arbitrary length).
  local chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
  local out = {}
  local i = 1
  while i <= #data do
    local b1 = data:byte(i)
    local b2 = data:byte(i + 1) or 0
    local b3 = data:byte(i + 2) or 0
    out[#out + 1] = chars:sub(bit.rshift(b1, 2) + 1, bit.rshift(b1, 2) + 1)
    out[#out + 1] = chars:sub(bit.band(bit.lshift(b1, 4), 0x3F) + bit.rshift(b2, 4) + 1,
                               bit.band(bit.lshift(b1, 4), 0x3F) + bit.rshift(b2, 4) + 1)
    if i + 1 <= #data then
      out[#out + 1] = chars:sub(bit.band(bit.lshift(b2, 2), 0x3F) + bit.rshift(b3, 6) + 1,
                                 bit.band(bit.lshift(b2, 2), 0x3F) + bit.rshift(b3, 6) + 1)
    else
      out[#out + 1] = "="
    end
    if i + 2 <= #data then
      out[#out + 1] = chars:sub(bit.band(b3, 0x3F) + 1, bit.band(b3, 0x3F) + 1)
    else
      out[#out + 1] = "="
    end
    i = i + 3
  end
  return table.concat(out)
end

function WSClient.new(host, port)
  local self = setmetatable({}, WSClient)
  self.host = host
  self.port = port
  self.sock = nil
  self.connected = false
  return self
end

function WSClient:connect()
  local sock = socket.tcp()
  sock:settimeout(5, "t")
  local ok, err = sock:connect(self.host, tostring(self.port))
  if not ok then return nil, err end
  self.sock = sock

  -- WS handshake.
  local key = base64_encode(string.rep("\0", 16):gsub(".", function(c)
    return string.char(math.random(0, 255))
  end))
  local req = string.format(
    "GET / HTTP/1.1\r\nHost: %s:%d\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n" ..
    "Sec-WebSocket-Key: %s\r\nSec-WebSocket-Version: 13\r\n\r\n",
    self.host, self.port, key
  )
  sock:send(req)

  -- Read response headers.
  local statusLine = sock:receive("*l")
  if not statusLine or not statusLine:find("101") then
    return nil, "ws handshake failed: " .. (statusLine or "no response")
  end
  -- Drain headers.
  while true do
    local line = sock:receive("*l")
    if not line or line == "" then break end
  end
  self.connected = true
  sock:settimeout(0, "t") -- non-blocking for recv loop
  return true
end

function WSClient:sendText(text)
  if not self.connected then return false, "not connected" end
  local len = #text
  local header
  if len < 126 then
    header = string.char(0x81, len)
  elseif len < 65536 then
    header = string.char(0x81, 126, bit.band(bit.rshift(len, 8), 0xFF), bit.band(len, 0xFF))
  else
    -- 64-bit length (we only use lower 32 bits)
    header = string.char(0x81, 127, 0, 0, 0, 0,
      bit.band(bit.rshift(len, 24), 0xFF),
      bit.band(bit.rshift(len, 16), 0xFF),
      bit.band(bit.rshift(len, 8), 0xFF),
      bit.band(len, 0xFF))
  end
  local ok, err = self.sock:send(header .. text)
  if not ok then return false, err end
  return true
end

-- Read one frame. Returns text or nil on close/error.
function WSClient:recvFrame()
  if not self.connected then return nil end
  local hdr = self.sock:receive(2)
  if not hdr or #hdr < 2 then return nil end
  local b1, b2 = hdr:byte(1), hdr:byte(2)
  local opcode = bit.band(b1, 0x0F)
  local masked = bit.band(b2, 0x80) ~= 0
  local len = bit.band(b2, 0x7F)
  if len == 126 then
    local ext = self.sock:receive(2)
    if not ext then return nil end
    len = bit.bor(bit.lshift(ext:byte(1), 8), ext:byte(2))
  elseif len == 127 then
    local ext = self.sock:receive(8)
    if not ext then return nil end
    -- Lower 32 bits only.
    len = bit.bor(bit.lshift(ext:byte(5), 24), bit.lshift(ext:byte(6), 16),
                  bit.lshift(ext:byte(7), 8), ext:byte(8))
  end
  local mask = ""
  if masked then
    mask = self.sock:receive(4) or ""
    if #mask < 4 then return nil end
  end
  local payload = ""
  if len > 0 then
    payload = self.sock:receive(len) or ""
    if #payload < len then return nil end
  end
  if masked and #payload > 0 then
    local unmasked = {}
    for i = 1, #payload do
      unmasked[i] = string.char(bit.bxor(payload:byte(i), mask:byte(((i - 1) % 4) + 1)))
    end
    payload = table.concat(unmasked)
  end
  if opcode == 0x8 then return nil end -- close
  if opcode == 0x9 then -- ping → pong
    self:sendRaw(0x8A, payload)
    return ""
  end
  if opcode == 0x1 or opcode == 0x2 or opcode == 0x0 then
    return payload
  end
  return ""
end

function WSClient:sendRaw(opcode, payload)
  local len = #payload
  local header
  if len < 126 then
    header = string.char(opcode, len)
  elseif len < 65536 then
    header = string.char(opcode, 126, bit.band(bit.rshift(len, 8), 0xFF), bit.band(len, 0xFF))
  else
    header = string.char(opcode, 127, 0, 0, 0, 0,
      bit.band(bit.rshift(len, 24), 0xFF),
      bit.band(bit.rshift(len, 16), 0xFF),
      bit.band(bit.rshift(len, 8), 0xFF),
      bit.band(len, 0xFF))
  end
  return self.sock:send(header .. payload)
end

function WSClient:close()
  if self.sock then
    pcall(function() self:sendRaw(0x88, "") end)
    self.sock:close()
  end
  self.connected = false
end

return WSClient, CONFIG, {
  bit = bit, memory = memory, samp = samp, raknet = raknet,
  sampev = sampev, vkeys = vkeys, socket = socket, WS_LIB = WS_LIB,
}
