--[[
  template: aim-detector.lua
  --------------------------
  Detects when other players are aiming at you (via sampev aim sync).
  Logs each detection with timestamp and player info.

  Use this as a base for anti-aim, retaliation triggers, or just situational
  awareness in DM zones.
]]

local sampev = require("lib.samp.events")
local DETECTION_LOG = {}
local MAX_LOG = 100

local function logDetection(playerId, weaponId, origin)
  local entry = {
    timestamp = os.time(),
    playerId = playerId,
    nickname = sampGetPlayerNickname(playerId),
    weaponId = weaponId,
    origin = origin,
  }
  DETECTION_LOG[#DETECTION_LOG + 1] = entry
  if #DETECTION_LOG > MAX_LOG then table.remove(DETECTION_LOG, 1) end

  -- Also print so watch-script-output captures it
  print(string.format("[aim-detector] %s (id=%d) is aiming at me with weapon %d",
    entry.nickname, playerId, weaponId))

  -- In-game alert
  sampAddMessageToChat(
    string.format("[!] %s aims at you (wpn %d)", entry.nickname, weaponId),
    0xFF4105
  )
end

local function main()
  while not isSampLoaded() do wait(500) end
  while not isSampAvailable() do wait(500) end

  -- Hook incoming aim sync — fires when a remote player's aim updates
  sampev.onAimSync = function(playerId, data)
    -- data contains: camMode, camPos, camFwd, sp1, sp2
    -- We want to know if they're aiming AT us.
    local me = sampGetLocalPlayerId()
    if playerId == me then return false end

    -- Get local player position
    local myPed = memory.readU32(memory.readU32(0xB7CD98))
    if myPed == 0 then return false end
    local mx = memory.readFloat(myPed + 0x30)
    local my = memory.readFloat(myPed + 0x34)
    local mz = memory.readFloat(myPed + 0x38)

    -- Aim sync gives us camera forward vector and position
    if data.camPos and data.camFwd then
      local cx, cy, cz = data.camPos.x, data.camPos.y, data.camPos.z
      local fx, fy, fz = data.camFwd.x, data.camFwd.y, data.camFwd.z
      -- Vector from camera to me
      local dx, dy, dz = mx - cx, my - cy, mz - cz
      local len = math.sqrt(dx*dx + dy*dy + dz*dz)
      if len > 0.1 then
        -- Normalize
        dx, dy, dz = dx/len, dy/len, dz/len
        -- Dot product with forward vector — if >0.95, they're aiming at me
        local dot = dx*fx + dy*fy + dz*fz
        if dot > 0.95 and len < 100 then
          logDetection(playerId, data.camMode or 0, { dist = len, dot = dot })
        end
      end
    end
    return false
  end

  -- Also hook bullet sync (someone fired at us)
  sampev.onBulletSync = function(playerId, data)
    local me = sampGetLocalPlayerId()
    if playerId == me then return false end
    if data.hitType == 1 and data.hitId == me then
      -- hitType 1 = player, hitId = my id
      logDetection(playerId, data.weaponId or 0, { hit = true })
    end
    return false
  end

  _G.AIM_DETECTIONS = DETECTION_LOG
  print("[aim-detector] hooked — watching for aim sync targeting local player")
  sampAddMessageToChat("[aim-detector] active", 0x1f58f2)

  while true do wait(1000) end
end

main()
