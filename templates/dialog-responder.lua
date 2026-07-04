--[[
  template: dialog-responder.lua
  -----------------------------
  Auto-responds to known dialogs by id.

  CONFIG: edit DIALOG_RULES below — each rule is:
    { id = <dialogId>, button = <1 or 2>, listItem = <int>, inputText = <string>, delay = <ms> }

  When a dialog with a matching id opens, the script waits `delay` ms then
  sends the configured response. Use rpc-spy-control first to find the
  dialog id you want to handle.
]]

local sampev = require("lib.samp.events")

local DIALOG_RULES = {
  -- Example: auto-click OK on the welcome dialog after 1s
  { id = 1, button = 1, listItem = 0, inputText = "", delay = 1000 },
  -- Example: auto-fill login dialog with creds
  -- { id = 100, button = 1, listItem = 0, inputText = "mypassword", delay = 500 },
}

local function main()
  while not isSampLoaded() do wait(500) end
  while not isSampAvailable() do wait(500) end

  sampev.onShowDialog = function(dialogId, style, caption, text, button1, button2)
    for _, rule in ipairs(DIALOG_RULES) do
      if rule.id == dialogId then
        print(string.format("[dialog-responder] auto-responding to dialog %d: btn=%d item=%d text=%q",
          dialogId, rule.button, rule.listItem, rule.inputText))
        lua_thread.create(function()
          wait(rule.delay or 500)
          sampSendDialogResponse(dialogId, rule.button, rule.listItem, rule.inputText or "")
        end)
        return false -- let the dialog render normally
      end
    end
    return false
  end

  print("[dialog-responder] hooked — rules:")
  for _, r in ipairs(DIALOG_RULES) do
    print(string.format("  dialog %d → button=%d", r.id, r.button))
  end

  -- Keep alive
  while true do wait(1000) end
end

main()
