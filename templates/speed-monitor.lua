--[[
  template: speed-monitor.lua
  ---------------------------
  Logs the local player's vehicle speed every 100ms while driving.
  Useful for tuning auto-drive scripts — see how your speed changes over time.
]]

local SAMPLE_INTERVAL_MS = 100
local MAX_SAMPLES = 1000
local samples = {}

local function main()
  while not isSampLoaded() do wait(500) end
  while not isSampAvailable() do wait(500) end

  print("[speed-monitor] started — sampling every " .. SAMPLE_INTERVAL_MS .. "ms while driving")

  while true do
    wait(SAMPLE_INTERVAL_MS)
    if sampIsLocalPlayerSpawned() then
      local ped = memory.readU32(memory.readU32(0xB7CD98))
      if ped ~= 0 then
        -- Check if in vehicle
        local vehHandle = memory.readU32(ped + 0x58C)
        -- Find vehicle via pool scan
        local vehPoolPtr = memory.readU32(0xB7CD58)
        local vehArr = vehPoolPtr ~= 0 and memory.readU32(vehPoolPtr) or 0
        local inVeh = false
        local vehPtr = 0
        if vehArr ~= 0 then
          for i = 0, 109 do
            local v = memory.readU32(vehArr + i * 4)
            if v ~= 0 and memory.readU32(v + 0x460) == ped then
              vehPtr = v
              inVeh = true
              break
            end
          end
        end
        if inVeh and vehPtr ~= 0 then
          local vx = memory.readFloat(vehPtr + 0x40)
          local vy = memory.readFloat(vehPtr + 0x44)
          local vz = memory.readFloat(vehPtr + 0x48)
          local speedMs = math.sqrt(vx*vx + vy*vy + vz*vz)
          local speedKmh = speedMs * 3.6
          local hp = memory.readFloat(vehPtr + 0x4C0)
          local sample = {
            t = os.clock(),
            speedMs = speedMs,
            speedKmh = speedKmh,
            hp = hp,
          }
          samples[#samples + 1] = sample
          if #samples > MAX_SAMPLES then table.remove(samples, 1) end
          -- Print every 10th sample
          if #samples % 10 == 0 then
            print(string.format("[speed-monitor] t=%.1f speed=%.1f km/h HP=%.0f", sample.t, speedKmh, hp))
          end
        end
      end
    end
  end
end

_G.SPEED_SAMPLES = samples
main()
