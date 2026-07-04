# sampev Events Reference (SAMP 0.3.7 R3)

`sampev` (SAMP.Lua's `lib.samp.events`) lets you hook into SAMP's incoming and outgoing traffic. Each hook can return `true` to **suppress** the original event (block it from being processed/sent), or return nothing to allow it through.

## Hooking pattern

```lua
local sampev = require("lib.samp.events")

sampev.onReceiveRpc = function(rpcId, bs)
  -- rpcId: int (0-254)
  -- bs: BitStream ptr — use raknetBitStreamRead* to consume bytes
  print(string.format("[RPC in] 0x%02X", rpcId))
  -- return true to suppress processing
end

sampev.onSendRpc = function(rpcId, bs)
  print(string.format("[RPC out] 0x%02X", rpcId))
  -- return true to block sending
end
```

## Incoming RPC hooks (most useful)

| Hook | Trigger | Args |
|------|---------|------|
| `onReceiveRpc(rpcId, bs)` | Any incoming RPC | id, bitstream |
| `onShowDialog(dialogId, style, caption, text, button1, button2)` | Server shows dialog | all strings/ints |
| `onShowTextDraw(tdId, data)` | Server creates/updates textdraw | id, table with fields |
| `onHideTextDraw(tdId)` | Server hides a textdraw | id |
| `onCreate3DTextLabel(id, color, x, y, z, distance, attachedPlayer, attachedVehicle, testLOS, worldId)` | Server creates 3D label | many args |
| `onDelete3DTextLabel(id)` | Server removes 3D label | id |
| `onServerJoin(playerId, color, isNpc, nickname)` | A player joins the server | id, int, bool, string |
| `onServerQuit(playerId, reason)` | A player leaves | id, int |
| `onPlayerStreamIn(playerId, ...)` | A remote player becomes visible | id, team, skin, position |
| `onPlayerStreamOut(playerId)` | A remote player becomes invisible | id |
| `onPlayerDeath(playerId, killerId, reason)` | Player death broadcast | ids, int |
| `onPlayerChat(playerId, text)` | Player says something in chat | id, string |
| `onPlayerCommand(playerId, command)` | Player runs /cmd | id, string |
| `onChatMessage(message, senderId)` | Incoming chat line (incl. server messages) | string, int |
| `onSetPlayerHealth(health)` | Server sets local HP | float |
| `onSetPlayerArmor(armor)` | Server sets local armor | float |
| `onSetPlayerColor(playerId, color)` | Server sets a player's color | id, int |
| `onSetPlayerMapIcon(iconId, x, y, z, type, color, style)` | Server adds map icon | many args |
| `onRemoveMapIcon(iconId)` | Server removes map icon | id |
| `onGangZoneCreate(zoneId)` | Server creates gang zone | id |
| `onGangZoneDestroy(zoneId)` | Server destroys gang zone | id |
| `onGangZoneFlash(zoneId, color)` | Server starts flashing zone | id, int |
| `onGangZoneStopFlash(zoneId)` | Server stops flashing zone | id |
| `onPlayerDeath(playerId, killerId, reason)` | Player death broadcast | ids, int |
| `onApplyAnimation(playerId, animLib, animName, ...)` | Animation applied to player | many |
| `onClearAnimations(playerId)` | Animations cleared for player | id |
| `onSetPlayerSpecialAction(playerId, actionId)` | Special action (cellphone, handsup, etc.) | id, int |
| `onGivePlayerWeapon(weaponId, ammo)` | Server gives local player a weapon | int, int |
| `onSetPlayerAttachedObject(playerId, index, model, bone, ...)` | Object attached to player | many |
| `onRemovePlayerAttachedObject(playerId, index)` | Object detached | id, int |
| `onPlayerUpdate(playerId, ...)` | Position/sync update for a remote player | id, sync data |
| `onPlayerSync(playerId, syncType, data)` | Generic sync hook | id, int, table |
| `onVehicleSync(vehicleId, ...)` | Vehicle sync update | id, sync data |
| `onPassengerSync(playerId, ...)` | Passenger sync | id, sync data |
| `onAimSync(playerId, ...)` | Aim sync | id, sync data |
| `onBulletSync(playerId, type, originX, Y, Z, hitPos, X, Y, Z, ..., targetPlayer, targetVehicle)` | Bullet fired | many |
| `onUnoccupiedSync(vehicleId, seat, ...)` | Unoccupied vehicle sync | many |
| `onTrailerSync(trailerId, ...)` | Trailer sync | id, sync data |

## Outgoing RPC hooks

| Hook | Trigger | Args |
|------|---------|------|
| `onSendRpc(rpcId, bs)` | Any outgoing RPC | id, bitstream |
| `onSendPlayerSync(data)` | Local player position sync | table |
| `onSendVehicleSync(data)` | Vehicle sync (when driving) | table |
| `onSendPassengerSync(data)` | Passenger sync | table |
| `onSendAimSync(data)` | Aim sync | table |
| `onSendBulletSync(data)` | Bullet fire | table |
| `onSendSpectatorSync(data)` | Spectator sync | table |
| `onSendDialogResponse(dialogId, button, listItem, inputText)` | Local dialog response | ids, string |
| `onSendClickTextDraw(textdrawId)` | Click on textdraw | int |
| `onSendChat(message)` | Local chat send | string |
| `onSendCommand(command)` | Local /command send | string |
| `onSendSpawn()` | Local spawn request | — |
| `onSendRequestClass(classId)` | Class selection | int |
| `onSendRequestSpawn()` | Spawn request | — |
| `onSendExitVehicle(vehicleId)` | Exit vehicle | int |
| `onSendEnterVehicle(vehicleId, passenger)` | Enter vehicle | int, bool |
| `onSendClickPlayer(playerId, source)` | Click on a player (Tab scoreboard) | int, int |

## Common event subscription pattern

```lua
local sampev = require("lib.samp.events")

local EVENT_LOG = {}

local function logEvent(name, data)
  EVENT_LOG[#EVENT_LOG + 1] = {
    name = name,
    data = data,
    timestamp = os.clock(),
  }
  if #EVENT_LOG > 200 then table.remove(EVENT_LOG, 1) end
end

-- Wire all useful hooks
sampev.onShowDialog = function(id, style, cap, txt, b1, b2)
  logEvent("ShowDialog", { id=id, style=style, caption=cap, body=txt, button1=b1, button2=b2 })
end
sampev.onPlayerChat = function(pid, text)
  logEvent("PlayerChat", { playerId=pid, text=text })
end
sampev.onPlayerDeath = function(pid, killer, reason)
  logEvent("PlayerDeath", { playerId=pid, killerId=killer, reason=reason })
end
sampev.onServerJoin = function(pid, color, isNpc, nick)
  logEvent("ServerJoin", { playerId=pid, nickname=nick, isNpc=isNpc, color=color })
end
sampev.onServerQuit = function(pid, reason)
  logEvent("ServerQuit", { playerId=pid, reason=reason })
end

-- Export for the MCP connector to read
return EVENT_LOG
```

## Tips

- **Returning `true`** from any hook suppresses the event. Useful for blocking server messages or filtering chat.
- **Reading bitstream bytes consumes them** — once read in your hook, downstream code will see the cursor advanced. If you need to peek without consuming, copy the bitstream first.
- **Hooks run synchronously on the network thread** — avoid `wait()` calls inside them. If you need to delay work, push to a queue and process in a `lua_thread.create`.
- **`onBulletSync` gives you hit position and target** — perfect for anti-aim or aimbot detection.
- **`onPlayerStreamIn/Out` is the right place** to start/stop per-player tracking (esp position polling).
