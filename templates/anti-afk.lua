--[[
  template: anti-afk.lua
  ----------------------
  Sends a periodic sync packet and rotation change so the server doesn't
  flag the player as AFK. Useful for farming servers that kick idle players.

  Pattern: hook main loop, every ~25s send a small rotation update.
]]

local ANTI_AFK_INTERVAL_MS = 25000

local function main()
  while not isSampLoaded() do wait(500) end
  while not isSampAvailable() do wait(500) end
  while not sampIsLocalPlayerSpawned() do wait(500) end

  print("[anti-afk] started — keeping player active")

  while true do
    wait(ANTI_AFK_INTERVAL_MS)
    if sampIsLocalPlayerConnected() and sampIsLocalPlayerSpawned() then
      -- Tiny rotation change via memory write
      local me = memory.readU32(memory.readU32(0xB7CD98))
      if me ~= 0 then
        local cur = memory.readFloat(me + 0x55C)
        memory.writeFloat(me + 0x55C, cur + 0.01)
      end
      -- Send a no-op chat command that most servers accept
      -- (comment out if your server kicks for spamming /time)
      -- sampSendChat("/time")
      print("[anti-afk] pinged")
    end
  end
end

main()
