# SAMP 0.3.7 R3 Memory Layout (GTA:SA 1.0 US)

Useful addresses for direct memory access from Moonloader's `memory.read*` / `memory.write*`.

## ⚠️ Safety

- Always `read-struct` first to verify an address before `write-struct`.
- Bad writes crash the game.
- Anti-cheat may detect some write patterns. Use `get-pool-summary` + `read-struct` first to map your specific build.
- These offsets are for **vanilla 0.3.7 R3**. Some custom builds (Arizona, SRV) patch memory — verify with `get-game-info`.

## Entity pools

Each pool is a `CPool<T>` struct:
```c
struct CPool {
  T*   objects;     // +0x00 — array of entity pointers (size 4 each)
  u32  size;        // +0x04 — max entities
  u32  topSlot;     // +0x08 — first empty slot index
  u8*  flags;       // +0x0C — array of "is this slot used" bytes
};
```

| Pool | Base address | Max entities | Entity size |
|------|--------------|--------------|-------------|
| CPed | 0xB7CD98 | 140 | 0x7C0 |
| CVehicle | 0xB7CD58 | 110 | 0x2A18 |
| CObject | 0xB7CD48 | 350 | 0x318 |
| CPickup | 0xB7CD78 | 620 | 0x20C |
| CBuilding | (no pool) | large | varies |
| CProjectile | 0xC81490 (derived) | small | varies |

```lua
-- Read the local player ped (always slot 0):
local pedPoolPtr = memory.readU32(0xB7CD98)  -- CPool*
local objArrPtr  = memory.readU32(pedPoolPtr) -- T*
local localPed   = memory.readU32(objArrPtr + 0 * 4)
```

## CPed field offsets

| Field | Offset | Type | Notes |
|-------|--------|------|-------|
| vtable | 0x00 | u32 | virtual table |
| position | 0x30 + 0x34 + 0x38 | f32 ×3 | x, y, z (world coords) |
| velocity | 0x40 + 0x44 + 0x48 | f32 ×3 | speed vector |
| modelId | (via CEntity) | — | read via `getCarModel` |
| rotation | 0x55C | f32 | Z angle in radians (heading) |
| health | 0x540 | f32 | 0-100 normally |
| maxHealth | 0x544 | f32 | usually 100 |
| armor | 0x548 | f32 | 0-100 |
| skin | 0x47C | u32 | model id (e.g. 0 = CJ, 280 = cop) |
| currentVehicle (handle) | 0x58C | u32 | handle of vehicle the ped is in |
| currentVehicle (ptr) | 0x460 in CVehicle | — | look at vehicle's driver pointer |
| weapons[13] | 0x5A0 + i*0x1C | struct | each: {model u32, ammo u32} |
| wanted | 0x588 | u8 | wanted level |

## CVehicle field offsets

| Field | Offset | Type | Notes |
|-------|--------|------|-------|
| position | 0x30 + 0x34 + 0x38 | f32 ×3 | |
| velocity | 0x40 + 0x44 + 0x48 | f32 ×3 | m/s |
| rotation (quaternion) | 0x1C + 0x20 + 0x24 + 0x28 | f32 ×4 | w, x, y, z |
| modelId | 0x22 | u16 | |
| primaryColor | 0x30C | u8 | |
| secondaryColor | 0x30D | u8 | |
| health | 0x4C0 | f32 | 0-1000 (1000 = full) |
| maxHealth | 0x4C4 | f32 | |
| driver ped ptr | 0x460 | u32 | CPed* |
| passenger ped ptr | 0x464 | u32 | CPed* |
| doors open flags | 0x4F8 | u8 bitmask | |
| engine state | 0x428 | u8 | 1 = on, 0 = off |
| lights on | 0x584 | u8 | |
| siren on | 0x42B | u8 | |
| gear | 0x5A0 | u8 | |
| wheel status[4] | 0x61C | u8 ×4 | 0=inflated, 1=flat, 2=destroyed |

## Player ped globals (no pointer needed)

| Address | Type | Meaning |
|---------|------|---------|
| 0xB7CD98 | CPool* | CPed pool header |
| 0xB7CD58 | CPool* | CVehicle pool header |
| 0xB7CD48 | CPool* | CObject pool header |
| 0xB7CD78 | CPool* | CPickup pool header |
| 0xB7CE50 | u32 | Local player money |
| 0xB7B284 | u8 | Local player interior |
| 0xB70158 | u32 | Current game time |
| 0xB7CB64 | u32 | Current weather |
| 0x58DB60 | u8 | Local player wanted level |
| 0xB6F5DC | u32 | Camera mode (0=on-foot, 1=in-vehicle, etc.) |
| 0xB6F028 | CCamera* | Main camera |
| 0xB7CD98 + 0x4 | u32 | First ped handle in pool (often local player) |

## Camera

| Address | Type | Meaning |
|---------|------|---------|
| 0xB6F028 | CCamera | Main camera struct |
| 0xB6F99C + 0x40 | float*3 | Camera position (use `getActiveCameraCoordinates()` instead) |
| 0xB6F99C + 0x4C | float*3 | Camera aim direction (use `getActiveCameraAimDirection()` instead) |
| 0xB6F02C | u32 | Active camera mode |

## Path nodes (for auto-drive / routing)

GTA:SA stores the navigation graph in memory after loading paths.dat:
- 0xC42B72 — node pool base pointer
- 0xC42B6C — node count

Each node:
```c
struct CPathNode {
  float x, y, z;       // +0x00, +0x04, +0x08 — position
  u16  nodeId;         // +0x0C
  u8   type;           // +0x0E — 0=road, 1=water, 2=air
  u16  links[4];       // +0x10 — connected node ids
  u8   linkCount;      // +0x18
  u8   flags;          // +0x19 — highway, intersection, etc.
};
```

Walk nearby nodes from the local player position to plan routes. Note: paths.dat isn't always loaded — verify the count is non-zero.

## Useful C functions (call via FFI)

| Function | Address | Purpose |
|----------|---------|---------|
| `CCamera::GetActiveCameraCoordinates` | 0x0051B6F0 | Returns vec3 of camera position |
| `CCamera::GetActiveCameraAimDirection` | 0x0051B910 | Returns vec3 of aim direction |
| `CWorld::ProcessLineOfSight` | 0x0056BA60 | Raycast — slow but accurate. Use `isLineOfSightClear` Lua wrapper instead. |
| `CWorld::FindFirstBuilding` | 0x00566670 | Iterate buildings |
| `CPools::GetPedRef` | 0x0053E020 | Convert ped ptr to handle |

## Common patterns

```lua
-- Find nearest vehicle within 50m
local me = memory.readU32(memory.readU32(0xB7CD98)) -- ped ptr
local meX = memory.readFloat(me + 0x30)
local meY = memory.readFloat(me + 0x34)
local meZ = memory.readFloat(me + 0x38)

local vehPoolPtr = memory.readU32(0xB7CD58)
local vehArr     = memory.readU32(vehPoolPtr)
local nearest, nearestDist = nil, math.huge
for i = 0, 109 do
  local v = memory.readU32(vehArr + i * 4)
  if v ~= 0 then
    local vx = memory.readFloat(v + 0x30)
    local vy = memory.readFloat(v + 0x34)
    local vz = memory.readFloat(v + 0x38)
    local d = math.sqrt((vx-meX)^2 + (vy-meY)^2 + (vz-meZ)^2)
    if d < nearestDist and d < 50 then
      nearestDist = d
      nearest = { ptr = v, pos = { x=vx, y=vy, z=vz }, dist = d }
    end
  end
end
```

```lua
-- Set local player money
memory.writeU32(0xB7CE50, 99999)
```

```lua
-- Teleport local player
local me = memory.readU32(memory.readU32(0xB7CD98))
memory.writeFloat(me + 0x30, 1248.5)
memory.writeFloat(me + 0x34, -2038.7)
memory.writeFloat(me + 0x38, 60.0)
```
