--[[
  template: esp.lua
  -----------------
  Draws player names + HP + distance in chat every 2 seconds for streamed-in
  players within 80m. Simple text ESP — no on-screen rendering (that requires
  a rendering lib like moonloader's render or fawesome).

  For real visual ESP, replace the sampAddMessageToChat call with renderDrawText
  after projecting world coords to screen via ffi on CCamera matrix.
]]

local ESP_INTERVAL_MS = 2000
local ESP_RADIUS = 80

local function main()
  while not isSampLoaded() do wait(500) end
  while not isSampAvailable() do wait(500) end
  while not sampIsLocalPlayerSpawned() do wait(500) end

  print("[esp] started — scanning every " .. ESP_INTERVAL_MS .. "ms within " .. ESP_RADIUS .. "m")

  while true do
    wait(ESP_INTERVAL_MS)
    if sampIsLocalPlayerConnected() and sampIsLocalPlayerSpawned() then
      local me = sampGetLocalPlayerId()
      local myPed = memory.readU32(memory.readU32(0xB7CD98))
      if myPed == 0 then goto continue end
      local meX = memory.readFloat(myPed + 0x30)
      local meY = memory.readFloat(myPed + 0x34)
      local meZ = memory.readFloat(myPed + 0x38)

      for i = 0, 1003 do
        if i ~= me and sampIsPlayerConnected(i) and sampIsPlayerStreamedIn(i) then
          local ped = sampGetPlayerPedPtr(i)
          if ped ~= 0 then
            local px = memory.readFloat(ped + 0x30)
            local py = memory.readFloat(ped + 0x34)
            local pz = memory.readFloat(ped + 0x38)
            local dist = math.sqrt((px-meX)^2 + (py-meY)^2 + (pz-meZ)^2)
            if dist <= ESP_RADIUS then
              local hp = memory.readFloat(ped + 0x540)
              local armor = memory.readFloat(ped + 0x548)
              local skin = memory.readU32(ped + 0x47C)
              local nick = sampGetPlayerNickname(i)
              local color = sampGetPlayerColor(i)
              -- color is 0xRRGGBBAA; convert to 0xRRGGBB for chat
              local chatColor = bit.band(bit.rshift(color, 8), 0xFFFFFF)
              local msg = string.format("[ESP] %s (id=%d) dist=%.0fm HP=%.0f armor=%.0f skin=%d",
                nick, i, dist, hp, armor, skin)
              sampAddMessageToChat(msg, chatColor or 0xFFFFFF)
            end
          end
        end
      end
    end
    ::continue::
  end
end

main()
