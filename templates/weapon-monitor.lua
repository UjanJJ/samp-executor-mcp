--[[
  template: weapon-monitor.lua
  ----------------------------
  Reports weapons held by nearby SAMP players (within 50m).
  Updates every 3 seconds via chat.
]]

local SCAN_INTERVAL_MS = 3000
local SCAN_RADIUS = 50

-- Weapon id → name (subset, extend as needed)
local WEAPON_NAMES = {
  [0] = "Fist", [1] = "Brass Knuckles", [2] = "Golf Club", [3] = "Nightstick",
  [4] = "Knife", [5] = "Bat", [6] = "Shovel", [7] = "Pool Cue", [8] = "Katana",
  [9] = "Chainsaw", [10] = "Dildo", [11] = "Vibrator", [14] = "Flowers",
  [15] = "Cane", [16] = "Grenade", [17] = "Tear Gas", [18] = "Molotov",
  [22] = "Pistol", [23] = "Silenced Pistol", [24] = "Desert Eagle",
  [25] = "Shotgun", [26] = "Sawn-off Shotgun", [27] = "Combat Shotgun",
  [28] = "Micro SMG", [29] = "MP5", [30] = "AK-47", [31] = "M4",
  [32] = "Tec-9", [33] = "Country Rifle", [34] = "Sniper Rifle",
  [35] = "RPG", [36] = "Heat-Seeking RPG", [37] = "Flamethrower",
  [38] = "Minigun", [39] = "Satchel Charges", [40] = "Detonator",
  [41] = "Spray Can", [42] = "Fire Extinguisher", [43] = "Camera",
  [44] = "Night Vision Goggles", [45] = "Thermal Goggles", [46] = "Parachute",
}

local function weaponName(id)
  return WEAPON_NAMES[id] or ("Wpn_" .. tostring(id))
end

-- Player ped weapon slot: index 0-12, each at ped + 0x5A0 + i*0x1C
-- Each slot: { model: u32, ammo: u32 }
-- Current weapon: stored at ped + 0x718 (u32)

local function getPedCurrentWeapon(pedPtr)
  if pedPtr == 0 then return nil end
  local w = memory.readU32(pedPtr + 0x718)
  return w
end

local function getPedAllWeapons(pedPtr)
  if pedPtr == 0 then return {} end
  local list = {}
  for i = 0, 12 do
    local model = memory.readU32(pedPtr + 0x5A0 + i * 0x1C)
    local ammo = memory.readU32(pedPtr + 0x5A0 + i * 0x1C + 0x4)
    if model ~= 0 and model ~= -1 and ammo > 0 then
      list[#list + 1] = { slot = i, model = model, ammo = ammo, name = weaponName(model) }
    end
  end
  return list
end

local function main()
  while not isSampLoaded() do wait(500) end
  while not isSampAvailable() do wait(500) end
  while not sampIsLocalPlayerSpawned() do wait(500) end

  print("[weapon-monitor] scanning every " .. SCAN_INTERVAL_MS .. "ms within " .. SCAN_RADIUS .. "m")

  while true do
    wait(SCAN_INTERVAL_MS)
    local myPed = memory.readU32(memory.readU32(0xB7CD98))
    if myPed == 0 then goto continue end
    local mx = memory.readFloat(myPed + 0x30)
    local my = memory.readFloat(myPed + 0x34)
    local mz = memory.readFloat(myPed + 0x38)
    local me = sampGetLocalPlayerId()

    local reports = {}
    for i = 0, 1003 do
      if i ~= me and sampIsPlayerConnected(i) and sampIsPlayerStreamedIn(i) then
        local ped = sampGetPlayerPedPtr(i)
        if ped ~= 0 then
          local px = memory.readFloat(ped + 0x30)
          local py = memory.readFloat(ped + 0x34)
          local pz = memory.readFloat(ped + 0x38)
          local dist = math.sqrt((px-mx)^2 + (py-my)^2 + (pz-mz)^2)
          if dist <= SCAN_RADIUS then
            local current = getPedCurrentWeapon(ped)
            local all = getPedAllWeapons(ped)
            if current or #all > 0 then
              reports[#reports + 1] = {
                nick = sampGetPlayerNickname(i),
                id = i,
                dist = math.floor(dist),
                current = current and weaponName(current) or "Fist",
                arsenal = all,
              }
            end
          end
        end
      end
    end

    if #reports > 0 then
      sampAddMessageToChat(string.format("[weapons] %d player(s) armed within %dm:", #reports, SCAN_RADIUS), 0xFF4105)
      for _, r in ipairs(reports) do
        local arsenalStr = ""
        for _, w in ipairs(r.arsenal) do
          arsenalStr = arsenalStr .. w.name .. "(" .. w.ammo .. ") "
        end
        sampAddMessageToChat(
          string.format("  %s [%dm] current=%s | %s",
            r.nick, r.dist, r.current, arsenalStr),
          0xFFFFFF
        )
      end
    end
    ::continue::
  end
end

main()
