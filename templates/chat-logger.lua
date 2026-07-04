--[[
  template: chat-logger.lua
  -------------------------
  Logs ALL incoming chat messages (server + player) to a file in moonloader/.
  Useful for audit, server research, or training data collection.
]]

local sampev = require("lib.samp.events")
local LOG_PATH = os.getenv("GTA_SA_DIR") and (os.getenv("GTA_SA_DIR") .. "\\moonloader\\chat-log.txt")
  or (os.getenv("USERPROFILE") .. "\\GTA San Andreas\\moonloader\\chat-log.txt")

local function appendLog(line)
  local f = io.open(LOG_PATH, "a")
  if f then
    f:write(os.date("[%Y-%m-%d %H:%M:%S] ") .. line .. "\n")
    f:close()
  end
end

local function main()
  while not isSampLoaded() do wait(500) end
  while not isSampAvailable() do wait(500) end

  -- Hook all incoming chat messages (player chat + server messages)
  sampev.onChatMessage = function(message, senderId)
    local nick = "(server)"
    if senderId >= 0 and senderId <= 1003 and sampIsPlayerConnected(senderId) then
      nick = sampGetPlayerNickname(senderId)
    end
    appendLog(string.format("CHAT  %s: %s", nick, message))
    print(string.format("[chat-logger] %s: %s", nick, message))
    return false
  end

  sampev.onPlayerChat = function(playerId, text)
    local nick = sampGetPlayerNickname(playerId)
    appendLog(string.format("SAY   %s: %s", nick, text))
    return false
  end

  sampev.onPlayerCommand = function(playerId, command)
    local nick = sampGetPlayerNickname(playerId)
    appendLog(string.format("CMD   %s: %s", nick, command))
    return false
  end

  -- Log server info on connect
  while not sampIsLocalPlayerConnected() do wait(500) end
  local info = sampGetServerInfo()
  appendLog(string.format("=== Connected to %s (%s:%d) mode=%s ===",
    info.hostName, info.ip, info.port, info.modeName))

  print("[chat-logger] logging to: " .. LOG_PATH)
  sampAddMessageToChat("[chat-logger] active — logging to file", 0x1f58f2)

  while true do wait(1000) end
end

main()
