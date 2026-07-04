--[[
  template: server-spy.lua
  ------------------------
  Passively observes server traffic: chats, joins, quits, deaths, dialogs.
  Stores events in a ring buffer that can be queried via the connector.

  Use this as a base for any "watch the server" script — extend the
  sampev hooks to capture whatever you need.
]]

local sampev = require("lib.samp.events")

local MAX_EVENTS = 500
local events = {}
local nextEventId = 1

local function logEvent(name, data)
  local entry = {
    eventId = nextEventId,
    name = name,
    data = data,
    timestamp = os.time(),
    clock = os.clock(),
  }
  nextEventId = nextEventId + 1
  events[#events + 1] = entry
  if #events > MAX_EVENTS then table.remove(events, 1) end
  -- Also print so watch-script-output can capture it
  print(string.format("[server-spy] %s: %s", name, json_or_tostring(data)))
end

local function json_or_tostring(v)
  if type(v) == "table" then
    local parts = {}
    for k, val in pairs(v) do
      parts[#parts + 1] = tostring(k) .. "=" .. tostring(val)
    end
    return "{" .. table.concat(parts, ", ") .. "}"
  end
  return tostring(v)
end

local function main()
  while not isSampLoaded() do wait(500) end
  while not isSampAvailable() do wait(500) end

  -- Wire all useful sampev hooks
  sampev.onPlayerChat = function(playerId, text)
    logEvent("PlayerChat", { playerId = playerId, text = text })
    return false
  end

  sampev.onPlayerCommand = function(playerId, command)
    logEvent("PlayerCommand", { playerId = playerId, command = command })
    return false
  end

  sampev.onServerJoin = function(playerId, color, isNpc, nickname)
    logEvent("ServerJoin", { playerId = playerId, nickname = nickname, isNpc = isNpc })
    return false
  end

  sampev.onServerQuit = function(playerId, reason)
    logEvent("ServerQuit", { playerId = playerId, reason = reason })
    return false
  end

  sampev.onPlayerDeath = function(playerId, killerId, reason)
    logEvent("PlayerDeath", { playerId = playerId, killerId = killerId, reason = reason })
    return false
  end

  sampev.onShowDialog = function(dialogId, style, caption, text, button1, button2)
    logEvent("ShowDialog", {
      dialogId = dialogId,
      style = style,
      caption = caption,
      body = text:sub(1, 200),
      button1 = button1,
      button2 = button2,
    })
    return false
  end

  sampev.onChatMessage = function(message, senderId)
    logEvent("ChatMessage", { senderId = senderId, message = message })
    return false
  end

  -- Expose the events buffer globally so the connector can read it
  _G.SERVER_SPY_EVENTS = events

  print("[server-spy] hooked. Events buffer exposed as _G.SERVER_SPY_EVENTS")
  print("[server-spy] query via: eval-return 'return SERVER_SPY_EVENTS' (after injecting)")

  while true do wait(1000) end
end

main()
