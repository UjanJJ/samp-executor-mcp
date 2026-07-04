--[[
  template: hp-monitor.lua
  ------------------------
  Simplest template — prints local player HP every second.
  Good first test of save-lua-script + inject-lua-script flow.
]]

local function main()
  while true do
    wait(1000)
    if isSampLoaded() and isSampAvailable() and sampIsLocalPlayerSpawned() then
      local me = memory.readU32(memory.readU32(0xB7CD98))
      if me ~= 0 then
        local hp = memory.readFloat(me + 0x540)
        local armor = memory.readFloat(me + 0x548)
        local money = memory.readU32(0xB7CE50)
        print(string.format("[hp-monitor] HP=%.0f armor=%.0f money=$%d", hp, armor, money))
      end
    end
  end
end

main()
