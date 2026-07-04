--[[
  template: auto-drive.lua
  -----------------------
  Basic auto-driving loop. Drives forward along current heading, brakes when
  an obstacle is detected via raycast. Steers toward open road.

  This is a STARTING POINT — real auto-drive needs pathfinding via road nodes.
  See get-road-nodes MCP tool + the routing pattern in resources/memory-layout.md.

  Controls:
    F1 = start/stop auto-drive
    F2 = increase target speed
    F3 = decrease target speed

  Requires:
    vkeys, isKeyDown, wasKeyPressed (Moonloader built-in)
]]

require "lib.samp.events"

local vkeys = require("vkeys")
local AUTO_DRIVE_ENABLED = false
local TARGET_SPEED = 30.0  -- m/s, ~108 km/h
local BRAKE_DISTANCE = 8.0 -- meters
local SCAN_DISTANCE = 12.0 -- raycast ahead this far

-- Key VK codes we'll simulate (via setGameKeyState)
-- GTA:SA game keys (setGameKeyState uses 0-21 indices):
--   1 = KEY_ACTION      (accelerate in vehicle? no — that's mapped to the pedal)
--   15 = KEY_ENTER      (used as accelerate by some configs)
-- Actually, for vehicles the standard mapping is:
--   VK_W = forward       (key index 1 mapped to analog)
--   VK_S = brake/reverse
--   VK_A = steer left
--   VK_D = steer right
--   VK_SPACE = handbrake
-- We'll use setGameKeyState with key indexes:
--   1 = KEY_ACTION (no, this is on-foot)
--   17 = KEY_YES (also not vehicle)
-- Best approach: use ffi keybd_event with actual VK codes.

local ffi = require("ffi")
ffi.cdef[[
  void keybd_event(uint16_t vk, uint16_t scan, uint32_t flags, uintptr_t extra);
  uint16_t GetAsyncKeyState(int vkey);
]]
local user32 = ffi.load("user32")

local function pressKey(vk, holdMs)
  user32.keybd_event(vk, 0, 0, 0)
  wait(holdMs or 50)
  user32.keybd_event(vk, 0, 2, 0) -- KEYEVENTF_KEYUP
end

local function holdKey(vk)
  user32.keybd_event(vk, 0, 0, 0)
end

local function releaseKey(vk)
  user32.keybd_event(vk, 0, 2, 0)
end

local function getLocalPedPtr()
  local poolPtr = memory.readU32(0xB7CD98)
  if poolPtr == 0 then return 0 end
  local arrPtr = memory.readU32(poolPtr)
  if arrPtr == 0 then return 0 end
  return memory.readU32(arrPtr) -- slot 0 = local player
end

local function getVehiclePtrFromPed(pedPtr)
  if pedPtr == 0 then return 0 end
  local handle = memory.readU32(pedPtr + 0x58C)
  if handle == 0 then return 0 end
  -- handle is a CPed* ref, need to resolve via pool
  -- Actually 0x58C is the vehicle handle (not pointer) in some builds.
  -- Easier: scan vehicle pool for one whose driver matches pedPtr.
  local vehPool = memory.readU32(0xB7CD58)
  if vehPool == 0 then return 0 end
  local arr = memory.readU32(vehPool)
  if arr == 0 then return 0 end
  for i = 0, 109 do
    local v = memory.readU32(arr + i * 4)
    if v ~= 0 then
      local driver = memory.readU32(v + 0x460)
      if driver == pedPtr then return v end
    end
  end
  return 0
end

local function getVehicleSpeed(vehPtr)
  if vehPtr == 0 then return 0 end
  local vx = memory.readFloat(vehPtr + 0x40)
  local vy = memory.readFloat(vehPtr + 0x44)
  local vz = memory.readFloat(vehPtr + 0x48)
  return math.sqrt(vx*vx + vy*vy + vz*vz)
end

local function getVehiclePos(vehPtr)
  if vehPtr == 0 then return 0, 0, 0 end
  return memory.readFloat(vehPtr + 0x30),
         memory.readFloat(vehPtr + 0x34),
         memory.readFloat(vehPtr + 0x38)
end

local function getVehicleHeading(vehPtr)
  if vehPtr == 0 then return 0 end
  -- quaternion w,x,y,z at 0x1C
  local w = memory.readFloat(vehPtr + 0x1C)
  local y = memory.readFloat(vehPtr + 0x24)
  -- heading = atan2(2*(w*y + x*z), 1 - 2*(y*y + z*z))
  local x = memory.readFloat(vehPtr + 0x20)
  local z = memory.readFloat(vehPtr + 0x28)
  local heading = math.atan2(2*(w*y + x*z), 1 - 2*(y*y + z*z))
  return heading
end

local function checkObstacleAhead(vehPtr, scanDist)
  local x, y, z = getVehiclePos(vehPtr)
  if vehPtr == 0 then return false end
  local heading = getVehicleHeading(vehPtr)
  local dx = math.cos(heading) * scanDist
  local dy = math.sin(heading) * scanDist
  -- Check 3 rays: straight, +15°, -15°
  local rays = {
    { dx = dx, dy = dy },
    { dx = math.cos(heading + 0.26) * scanDist, dy = math.sin(heading + 0.26) * scanDist },
    { dx = math.cos(heading - 0.26) * scanDist, dy = math.sin(heading - 0.26) * scanDist },
  }
  for _, r in ipairs(rays) do
    if not isLineOfSightClear(x, y, z, x + r.dx, y + r.dy, z, true, true, true, true, false) then
      return true -- obstacle detected
    end
  end
  return false
end

local function autoDriveLoop()
  while AUTO_DRIVE_ENABLED do
    wait(50)  -- 20Hz
    local ped = getLocalPedPtr()
    if ped == 0 then goto continue end
    local veh = getVehiclePtrFromPed(ped)
    if veh == 0 then
      print("[auto-drive] not in vehicle, stopping")
      AUTO_DRIVE_ENABLED = false
      releaseKey(0x57) -- VK_W
      releaseKey(0x53) -- VK_S
      goto continue
    end

    local speed = getVehicleSpeed(veh)
    local obstacle = checkObstacleAhead(veh, SCAN_DISTANCE)

    if obstacle and speed > 5 then
      -- Brake
      releaseKey(0x57) -- release W
      holdKey(0x53)    -- hold S
    elseif obstacle then
      -- Slow crawl
      releaseKey(0x53)
      -- brief W tap
      pressKey(0x57, 30)
    elseif speed < TARGET_SPEED then
      -- Accelerate
      releaseKey(0x53)
      holdKey(0x57)
    else
      -- Coast
      releaseKey(0x57)
      releaseKey(0x53)
    end

    ::continue::
  end
  -- Cleanup on stop
  releaseKey(0x57)
  releaseKey(0x53)
end

local function main()
  while not isSampLoaded() do wait(500) end
  while not isSampAvailable() do wait(500) end

  print("[auto-drive] loaded. F1=start/stop, F2=faster, F3=slower")
  print(string.format("[auto-drive] target speed: %.1f m/s (%.0f km/h)", TARGET_SPEED, TARGET_SPEED * 3.6))

  while true do
    wait(50)
    if wasKeyPressed(vkeys.VK_F1) then
      AUTO_DRIVE_ENABLED = not AUTO_DRIVE_ENABLED
      if AUTO_DRIVE_ENABLED then
        print("[auto-drive] ENABLED")
        lua_thread.create(autoDriveLoop)
      else
        print("[auto-drive] DISABLED")
      end
    elseif wasKeyPressed(vkeys.VK_F2) then
      TARGET_SPEED = math.min(TARGET_SPEED + 5, 60)
      print(string.format("[auto-drive] target speed: %.0f km/h", TARGET_SPEED * 3.6))
    elseif wasKeyPressed(vkeys.VK_F3) then
      TARGET_SPEED = math.max(TARGET_SPEED - 5, 5)
      print(string.format("[auto-drive] target speed: %.0f km/h", TARGET_SPEED * 3.6))
    end
  end
end

main()
