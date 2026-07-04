--[[
  template: auto-login.lua
  ------------------------
  Auto-sends /login <password> when a known login dialog appears.
  Configure LOGIN_RULES below with the server hostname pattern + password.

  SECURITY: don't commit your real password. This file is for local use only.
  Consider storing passwords in a separate config file outside the repo.
]]

local sampev = require("lib.samp.events")

-- Edit these rules:
local LOGIN_RULES = {
  -- Example: auto-login on Arizona RP servers
  {
    hostnameContains = "arizona",   -- substring match (case-insensitive)
    dialogId = 1,                    -- login dialog id (use rpc-spy-control to find it)
    password = "YOUR_PASSWORD_HERE", -- replace!
    button = 1,                      -- 1 = OK
    delay = 500,                     -- ms to wait before responding
  },
  -- Add more rules for other servers...
}

local function main()
  while not isSampLoaded() do wait(500) end
  while not isSampAvailable() do wait(500) end

  -- Find matching rule for current server
  local function findRule()
    if not sampIsLocalPlayerConnected() then return nil end
    local info = sampGetServerInfo()
    for _, rule in ipairs(LOGIN_RULES) do
      if info.hostName:lower():find(rule.hostnameContains:lower(), 1, true) then
        return rule
      end
    end
    return nil
  end

  local activeRule = findRule()
  if not activeRule then
    print("[auto-login] no matching rule for current server — auto-login disabled")
    while true do wait(1000) end
    return
  end

  print("[auto-login] active rule: " .. activeRule.hostnameContains .. " (dialog id=" .. activeRule.dialogId .. ")")
  sampAddMessageToChat("[auto-login] armed", 0x1f58f2)

  -- Hook dialog show
  sampev.onShowDialog = function(dialogId, style, caption, text, button1, button2)
    if dialogId == activeRule.dialogId then
      print(string.format("[auto-login] dialog %d matched — sending password", dialogId))
      lua_thread.create(function()
        wait(activeRule.delay or 500)
        sampSendDialogResponse(dialogId, activeRule.button or 1, 0, activeRule.password)
        sampAddMessageToChat("[auto-login] sent", 0x00FF00)
      end)
      return false -- let dialog render normally (or return true to suppress)
    end
    return false
  end

  while true do wait(1000) end
end

main()
