# samp-executor-mcp

> MCP-сервер, соединяющий AI-клиентов (Claude Code, Cursor, Codex, OpenCode, Antigravity, Kiro, Gemini CLI, Qwen CLI, Factory Droid, Windsurf, Devin) с живым клиентом **SA-MP 0.3.7 R3** через Moonloader. Форк [notpoiu/roblox-executor-mcp](https://github.com/notpoiu/roblox-executor-mcp), переписанный с Roblox на SAMP.

---

## 📖 Оглавление

1. [Что это и зачем](#-что-это-и-зачем)
2. [Архитектура (как всё связано)](#-архитектура-как-всё-связано)
3. [Что где лежит](#-что-где-лежит)
4. [Требования](#-требования)
5. [Установка за 4 шага](#-установка-за-4-шага)
6. [Как проверять что работает](#-как-проверять-что-работает)
7. [Список MCP-инструментов (40 шт)](#-список-mcp-инструментов-40-шт)
8. [Примеры использования](#-примеры-использования)
9. [Лендинг-сайт](#-лендинг-сайт)
10. [HTTP API (для внешних скриптов)](#-http-api-для-внешних-скриптов)
11. [Решение проблем](#-решение-проблем)
12. [Безопасность и анти-чит](#-безопасность-и-анти-чит)
13. [Отличия от оригинального roblox-executor-mcp](#-отличия-от-оригинального-roblox-executor-mcp)
14. [Лицензия и credits](#-лицензия-и-credits)

---

## 🎯 Что это и зачем

Позволяет ИИ (Claude, GPT, Gemini и др.) **видеть и управлять** вашим SAMP-клиентом в реальном времени:

- Читать позицию, HP, броню, деньги, оружие, машину
- Видеть ближайших игроков и NPC с их скоростями и направлениями
- Шпионить за RPC-пакетами (входящие/исходящие) — что сервер шлёт и что вы шлёте
- Читать и писать напрямую в память игры (CPed, CVehicle, CObject структуры)
- Отвечать на диалоги, слать чат, нажимать клавиши
- **Писать Lua-скрипты и сразу их инжектировать в Moonloader** — ИИ пишет код, сохраняет, тестирует, итерирует
- Делать скриншоты окна игры
- Грепать исходники ваших .lua скриптов

**Зачем это нужно:**
- 🛠 Разработка и отладка своих Moonloader-скриптов с AI-помощником
- 🔍 Реверс-инжиниринг RPC протоколов серверов
- 🤖 Создание ботов/макросов (с осторожностью — см. раздел безопасности)
- 📚 Изучение структуры памяти SAMP 0.3.7 R3

---

## 🏗 Архитектура (как всё связано)

```
┌──────────────────────┐    stdio (JSON-RPC)    ┌─────────────────────────────┐
│  AI Client           │◀──────────────────────▶│  MCP Server (Node.js + TS)  │
│  Claude Code /       │                         │  src/index.ts               │
│  Cursor / Codex /    │                         │  ├ 40 MCP tools             │
│  Gemini CLI / etc.   │                         │  └ HTTP+WS bridge :16385    │
└──────────────────────┘                         │                             │
                                                  │  Also serves:               │
                                                  │  ├ Landing site  (/)        │
                                                  │  ├ Static assets (/assets/) │
                                                  │  └ REST API     (/api/*)    │
                                                  └─────────────┬───────────────┘
                                                                │
                                                                │ WebSocket
                                                                │ ws://127.0.0.1:16385
                                                                ▼
                                          ┌─────────────────────────────────────────┐
                                          │  connector.lua  (в Moonloader)          │
                                          │  ├ Регистрируется при загрузке          │
                                          │  ├ Получает команды, исполняет, отвечает│
                                          │  ├ sampev hooks — RPC spy + event log   │
                                          │  ├ memory.read/write — прямая память    │
                                          │  ├ loadstring() — авто-инжектор скриптов│
                                          │  └ print() capture — трекинг вывода     │
                                          └────────────────────┬────────────────────┘
                                                               │
                                                               ▼
                                          ┌─────────────────────────────────────────┐
                                          │  GTA SA + SAMP 0.3.7 R3                 │
                                          │  (gta_sa.exe — одно или несколько окон) │
                                          └─────────────────────────────────────────┘
```

**Ключевые моменты:**
1. MCP-сервер говорит с AI-клиентом по stdio (стандарт MCP)
2. MCP-сервер держит HTTP+WS сервер на порту **16385**
3. Lua-коннектор в Moonloader подключается к этому порту по WebSocket
4. Каждый вызов MCP-инструмента → команда коннектору → ответ обратно
5. Лендинг-сайт и REST API доступны на том же порту 16385

---

## 📁 Что где лежит

```
samp-executor-mcp/
│
├── 📦 package.json              # npm-зависимости и скрипты
├── 📦 tsconfig.json             # конфиг TypeScript
├── 📦 .gitignore                # исключения для git (node_modules, dist)
├── 📄 README.md                 # этот файл
│
├── 📁 src/                      # ИСХОДНИКИ MCP-СЕРВЕРА (TypeScript)
│   ├── index.ts                 # точка входа: запускает MCP-сервер + bridge
│   ├── bridge/                  # ядро моста
│   │   ├── boot.ts              # запуск HTTP+WS сервера
│   │   ├── types.ts             # типы (SAMPClient, SAMPResponse, и т.д.)
│   │   └── handlers/
│   │       ├── shared/
│   │       │   ├── registry.ts          # реестр подключённых клиентов
│   │       │   ├── communication.ts     # отправка команд и ожидание ответов
│   │       │   └── script-source-store.ts
│   │       └── server/
│   │           └── primary.ts           # http.createServer + WebSocketServer
│   ├── http/
│   │   ├── router.ts            # авто-обнаружение маршрутов по файлам
│   │   └── routes/
│   │       ├── _ws-fallback.ts  # обработчик WebSocket-апгрейда
│   │       ├── index.ts         # GET / — лендинг
│   │       ├── assets.ts        # GET /assets/* — CSS, JS, шрифты
│   │       ├── script.lua.ts    # GET /script.lua — исходник коннектора
│   │       ├── health.ts        # GET /health
│   │       ├── register.ts      # POST /register (HTTP-режим)
│   │       ├── poll.ts          # GET /poll (HTTP long-poll)
│   │       ├── respond.ts       # POST /respond
│   │       └── api/
│   │           ├── clients.ts        # GET /api/clients
│   │           ├── install-info.ts   # GET /api/install-info
│   │           └── scripts.ts        # /api/scripts/* (save/get/list/inject/delete)
│   └── tools/
│       ├── factory.ts           # sendAndWait, formatToolText, clientStamp
│       ├── schemas.ts           # общие Zod-схемы
│       ├── index.ts             # registerAllTools + INSTRUCTIONS для ИИ
│       └── impl/                # 40 файлов — по одному на каждый MCP-инструмент
│
├── 📁 connector/                # LUA-КОННЕКТОР (для Moonloader)
│   ├── connector.lua            # главный файл: handlers + RPC spy + авто-инжектор
│   └── ws-client.lua            # минимальный WebSocket-клиент (RFC 6455)
│                                 # → КОПИРОВАТЬ В: GTA SA\moonloader\
│
├── 📁 configs/                  # ГОТОВЫЕ КОНФИГИ ДЛЯ 11 AI-КЛИЕНТОВ
│   ├── manifest.json            # список всех клиентов с метаданными
│   ├── claude-code.txt          # → .mcp.json в корне проекта
│   ├── cursor.txt               # → ~/.cursor/mcp.json
│   ├── codex.txt                # → ~/.codex/config.toml
│   ├── opencode.txt             # → opencode.json
│   ├── antigravity.txt          # → .antigravity/mcp.json
│   ├── kiro.txt                 # → ~/.kiro/settings/mcp.json
│   ├── gemini-cli.txt           # → ~/.gemini/settings.json
│   ├── qwen-cli.txt             # → ~/.qwen/settings.json
│   ├── factory-droid.txt        # → .factory/mcp.json
│   ├── windsurf.txt             # → ~/.codeium/windsurf/mcp_config.json
│   └── devin.txt                # → настраивается через веб-интерфейс Devin
│
├── 📁 resources/                # СПРАВОЧНИКИ ДЛЯ AI (читаются через get-resource-doc)
│   ├── samp-functions.json      # ~50 SAMP/Moonloader функций с сигнатурами
│   ├── sampev-events.md         # все hookable sampev события
│   └── memory-layout.md         # все смещения SAMP 0.3.7 R3 (pools, structs, globals)
│
├── 📁 templates/                # ШАБЛОНЫ LUA-СКРИПТОВ (6 шт)
│   ├── manifest.json            # описания шаблонов с тегами
│   ├── hp-monitor.lua           # простейший: HP/armor/money каждую секунду
│   ├── anti-afk.lua             # предотвращает кик за idle
│   ├── dialog-responder.lua     # авто-ответ на диалоги по id
│   ├── server-spy.lua           # пассивный логер событий сервера
│   ├── esp.lua                  # вывод ближайших игроков в чат
│   └── auto-drive.lua           # авто-вождение с raycast-обнаружением препятствий
│
├── 📁 scripts/                  # AI WORKSPACE — скрипты, которые ИИ сохраняет
│                                 # (пустая папка, заполняется через save-lua-script)
│                                 # НЕ ТРОГАТЬ ВРУЧНУЮ — ИИ управляет ей
│
└── 📁 web/                      # ЛЕНДИНГ-САЙТ
    ├── index.html               # главная страница
    └── assets/
        ├── css/styles.css       # стили (Atlantic.vc дизайн-система)
        └── js/app.js            # particle canvas + live polling
```

---

## ✅ Требования

| Компонент | Версия | Где взять |
|-----------|--------|----------|
| **Windows** | 10/11 | — (только Windows, из-за memory access + screenshot) |
| **Node.js** | ≥ 18 | https://nodejs.org/ |
| **GTA San Andreas** | 1.0 US (не Steam) | любая чистая установка |
| **SAMP** | 0.3.7 R3 | https://sa-mp.com/ |
| **Moonloader** | ≥ 0.26 | https://gtaforums.com/topic/890552-moonloader/ |
| **SAMP.Lua** | входит в Moonloader | ставится вместе с Moonloader |

**Lua-библиотеки**, нужные коннектору (входят в стандартный Moonloader):
- `bit`, `memory`, `vkeys`, `socket`, `ffi`, `luasocket` — встроены
- `samp.samp`, `samp.raknet`, `lib.samp.events` (sampev) — из SAMP.Lua

---

## 🚀 Установка за 4 шага

### Шаг 1. Клонировать репозиторий и собрать MCP-сервер

```bash
git clone https://github.com/UjanJJ/samp-executor-mcp.git
cd samp-executor-mcp
npm install
npm run build
```

После этого в папке `dist/` появятся скомпилированные `.js` файлы.

> 💡 **Проверка**: выполни `node dist/index.js` — должно вывести на stderr:
> ```
> [samp-mcp] bridge listening on http://127.0.0.1:16385 (ws + http)
> [samp-mcp] MCP server connected on stdio. Bridge on http://127.0.0.1:16385.
> ```
> Нажми Ctrl+C чтобы остановить.

### Шаг 2. Установить Lua-коннектор в Moonloader

Скопируй **два файла** из репозитория в папку Moonloader:

```
ИЗ:  samp-executor-mcp/connector/connector.lua
ИЗ:  samp-executor-mcp/connector/ws-client.lua
В:   <путь к GTA SA>\moonloader\connector.lua
В:   <путь к GTA SA>\moonloader\ws-client.lua
```

**Пример пути:** `C:\Program Files\GTA San Andreas\moonloader\`

> 💡 **Альтернатива**: можно НЕ копировать файлы вручную, а загрузить их прямо в игре через Moonloader-консоль (`~`):
> ```lua
> loadstring(downloadFile("http://127.0.0.1:16385/script.lua"))()
> ```
> Но для авто-загрузки при старте игры лучше скопировать файлы.

### Шаг 3. Подключить MCP-сервер к твоему AI-клиенту

Выбери свой AI-клиент ниже и создай конфиг:

#### Claude Code
Создай файл `.mcp.json` в корне проекта (или в `~/.claude.json` для глобального):
```json
{
  "mcpServers": {
    "samp-mcp": {
      "command": "node",
      "args": ["C:\\полный\\путь\\к\\samp-executor-mcp\\dist\\index.js"]
    }
  }
}
```

#### Cursor
Создай `~/.cursor/mcp.json` (или `.cursor/mcp.json` в проекте):
```json
{
  "mcpServers": {
    "samp-mcp": {
      "command": "node",
      "args": ["C:\\полный\\путь\\к\\samp-executor-mcp\\dist\\index.js"]
    }
  }
}
```

#### Codex CLI
Создай `~/.codex/config.toml`:
```toml
[mcp_servers.samp-mcp]
command = "node"
args = ["C:\\полный\\путь\\к\\samp-executor-mcp\\dist\\index.js"]
```

#### OpenCode
Создай `opencode.json` в корне проекта:
```json
{
  "mcp": {
    "samp-mcp": {
      "type": "local",
      "command": ["node", "C:\\полный\\путь\\к\\samp-executor-mcp\\dist\\index.js"]
    }
  }
}
```

#### Antigravity / Kiro / Gemini CLI / Qwen CLI / Factory Droid / Windsurf
Готовые сниппеты в папке [`configs/`](configs/) — открой нужный `.txt` файл, скопируй содержимое, вставь в путь, указанный в [`configs/manifest.json`](configs/manifest.json).

#### Devin
Настраивается через веб-интерфейс: Settings → Tools → MCP Servers → Add. Параметры:
- Server name: `samp-mcp`
- Transport: `stdio`
- Command: `node`
- Arguments: `C:\полный\путь\к\samp-executor-mcp\dist\index.js`

> ⚠️ **Важно**: путь в `args` должен быть **полным абсолютным путём** к `dist/index.js`. Замени `C:\полный\путь\к\samp-executor-mcp\` на твой реальный путь установки.

### Шаг 4. Запустить и проверить

1. **Запусти MCP-сервер** (он должен работать, пока ты используешь AI-клиента):
   ```bash
   cd samp-executor-mcp
   node dist/index.js
   ```
   Должно вывести:
   ```
   [samp-mcp] bridge listening on http://127.0.0.1:16385
   [samp-mcp] MCP server connected on stdio.
   ```

2. **Открой лендинг в браузере**: http://127.0.0.1:16385/
   - Должна открыться страница с hero-секцией и particle-анимацией
   - В разделе **Live Status** будет "None connected" — это нормально, коннектор ещё не загружен

3. **Запусти GTA SA + SAMP** (можешь не подключаться к серверу — для проверки хватит меню)

4. **Коннектор загрузится автоматически** при старте Moonloader. На лендинге в разделе **Live Status** появится твой клиент.

5. **Открой свой AI-клиент** (Claude Code, Cursor и т.д.) и спроси:
   > "What SAMP version am I running?"
   
   ИИ должен вызвать `list-clients` → `get-game-info` и ответить с версией.

---

## 🧪 Как проверять что работает

### Проверка 1: Лендинг-сайт

Открой в браузере: **http://127.0.0.1:16385/**

Что должно быть:
- Hero с анимированными частицами (электрик-синий цвет)
- Раздел **Install** с 4 карточками
- Раздел **Tools** с 40 инструментами
- Раздел **AI Clients** с 11 карточками и кнопкой "Copy config"
- Раздел **Live Status** — обновляется каждые 3 сек
- Раздел **Saved Scripts** — обновляется каждые 5 сек

### Проверка 2: Health endpoint

```bash
curl http://127.0.0.1:16385/health
# Должно вернуть: {"ok":true,"clients":0}
```

### Проверка 3: Коннектор в Moonloader

После запуска GTA SA + SAMP открой лендинг. В разделе **Live Status** должно появиться:
```
Bridge          ● Listening on :16385
Connected Clients  1
Client c-xxxxxxx   ● YourNick @ ServerName (1.2.3.4:7777)
```

Если клиент не появился — открой консоль Moonloader (`~` в игре) и проверь ошибки.

### Проверка 4: AI-клиент

В своём AI-клиенте спроси:
> "List my connected SAMP clients"

ИИ должен вызвать MCP-инструмент `list-clients` и вернуть твои данные.

### Проверка 5: Сохранение и инъекция скрипта

Попроси ИИ:
> "Save a Lua script named 'test.lua' with content `print('hello from samp-mcp')` and inject it"

После этого:
- На лендинге в разделе **Saved Scripts** появится `test.lua`
- В консоли Moonloader (открой `~` в игре) появится строка `hello from samp-mcp`
- ИИ сможет прочитать вывод через `watch-script-output(basename='test.lua')`

---

## 🛠 Список MCP-инструментов (40 шт)

ИИ может вызывать эти инструменты. Полная документация каждого — в разделе Tools на лендинге.

### 👥 Клиенты (2)
- `list-clients` — список подключённых SAMP-клиентов
- `set-active-client` — выбрать активный клиент (префикс-матч)

### ⚡ Выполнение Lua (2)
- `execute-lua` — выполнить Lua без возврата значения (fire-and-forget)
- `eval-return` — выполнить Lua и вернуть значение (bounded serialization)

### 🌐 Сервер и игра (4)
- `get-server-info` — hostname, IP:port, игроки, режим, пинг
- `get-game-info` — версии SAMP/Moonloader/GTA, адреса пулов
- `get-local-player` — позиция, HP, броня, деньги, оружие, машина
- `get-player-list` — ближайшие SAMP-игроки с дистанциями

### 🧠 Память (4)
- `get-pool-summary` — счётчики пулов (peds, vehicles, objects, pickups)
- `search-memory` — поиск по пулу с фильтрами (model, HP, позиция, skin)
- `read-struct` — чтение полей структуры (CPed, CVehicle, CObject, ...)
- `write-struct` — запись полей в структуру (с optional verify)

### 📡 RPC Spy (3)
- `rpc-spy-control` — старт/стоп/очистка/статус шпиона
- `get-rpc-spy-logs` — логи перехваченных RPC-пакетов
- `send-rpc` — отправить произвольный RPC (по id или имени)

### 🖱 GUI и ввод (3)
- `send-dialog-response` — ответить на открытый диалог
- `send-chat` — отправить сообщение или /команду
- `press-key` — симулировать нажатие клавиши (VK или SAMP control)

### 📂 Скрипты Moonloader (3)
- `list-scripts` — список .lua файлов в moonloader/
- `get-script` — исходник конкретного скрипта (с пагинацией)
- `script-grep` — серверный regex-поиск по всем .lua скриптам

### 💾 AI Workspace (5) — НОВОЕ
- `save-lua-script` — сохранить Lua в `scripts/` (постоянное хранилище)
- `inject-lua-script` — loadstring скрипта в Moonloader немедленно
- `list-saved-scripts` — список сохранённых скриптов
- `get-saved-script` — исходник сохранённого скрипта
- `delete-saved-script` — удалить сохранённый скрипт

### 🌍 Понимание мира (5) — НОВОЕ
- `get-nearby-entities` — все сущности в радиусе с позициями/скоростями/heading
- `raycast` — проверка линии видимости (препятствие или нет)
- `get-vehicle-details` — полная инфа о ТС: speed, heading, quaternion, occupants
- `get-camera-state` — позиция и направление камеры
- `get-screen-state` — что на экране: диалог, курсор, scoreboard, видимые игроки

### 📡 Контекст сервера (2) — НОВОЕ
- `get-event-history` — последние 500 событий (chat, joins, deaths, dialogs)
- `discover-server` — авто-проверка: /cmdlist + /rules + RPC spy 5 сек

### 🛠 Workflow разработки (6) — НОВОЕ
- `watch-script-output` — перехват print() конкретного скрипта
- `reload-script` — перезагрузка скрипта (cooperative через флаг)
- `list-templates` — список доступных шаблонов
- `get-template` — исходник шаблона
- `get-samp-function-reference` — поиск по ~50 SAMP функциям
- `get-resource-doc` — чтение sampev-events.md / memory-layout.md

### 📸 Vision (1)
- `screenshot-window` — JPEG скриншот окна gta_sa.exe

---

## 💡 Примеры использования

### Пример 1: Простой мониторинг HP

**Спроси ИИ:**
> "Save a Lua script that prints my HP, armor, and money every second, then inject it."

**Что произойдёт:**
1. ИИ вызовет `save-lua-script(path="hp_monitor.lua", source="...")`
2. ИИ вызовет `inject-lua-script(path="hp_monitor.lua")`
3. Коннектор сохранит файл в `moonloader/hp_monitor.lua` и loadstring'нёт его
4. ИИ вызовет `watch-script-output(basename="hp_monitor.lua")` и покажет тебе вывод

### Пример 2: Авто-ответ на диалог

**Спроси ИИ:**
> "Watch for SAMP dialogs and tell me when one appears. Then auto-respond with button 1."

**Что произойдёт:**
1. ИИ вызовет `get-event-history(filter="Dialog")` — увидит историю диалогов
2. ИИ вызовет `get-screen-state` — увидит текущий диалог (id, caption, body)
3. ИИ вызовет `send-dialog-response(button=1, listItem=0, inputText="")`
4. При необходимости ИИ сохранит скрипт-резидент через `save-lua-script` + `inject-lua-script`

### Пример 3: Auto-drive

**Спроси ИИ:**
> "Use the auto-drive template to make my car drive forward, braking when there's an obstacle."

**Что произойдёт:**
1. ИИ вызовет `list-templates` — найдёт `auto-drive`
2. ИИ вызовет `get-template(file="auto-drive.lua")` — прочитает исходник
3. ИИ вызовет `get-samp-function-reference(query="raycast")` — проверит API
4. ИИ вызовет `get-resource-doc(doc="memory-layout.md")` — проверит смещения CVehicle
5. ИИ модифицирует шаблон, вызовет `save-lua-script` + `inject-lua-script`
6. В игре нажми **F1** чтобы включить авто-вождение

### Пример 4: Изучение нового сервера

**Спроси ИИ:**
> "I just connected to a new server. Discover what commands it has and what RPCs it sends."

**Что произойдёт:**
1. ИИ вызовет `get-server-info` — базовая инфа
2. ИИ вызовет `discover-server` — запустит /cmdlist, /help, /rules с RPC-шпионом
3. ИИ вызовет `rpc-spy-control(action="start")` для постоянного мониторинга
4. ИИ вызовет `get-event-history(filter="Chat")` — увидит недавние сообщения
5. ИИ суммирует: какие команды есть, какие RPC использует сервер

---

## 🌐 Лендинг-сайт

После запуска MCP-сервера открой **http://127.0.0.1:16385/** в браузере.

**Что там есть:**
- **Hero** — анимированный particle canvas (Atlantic.vc-стиль)
- **Install** — 4 карточки с copy-paste кодом для установки
- **Tools** — все 40 MCP-инструментов в виде сетки с описаниями
- **AI Clients** — 11 карточек, каждая с кнопкой "Copy config" и ссылкой на docs
- **Live Status** — опрашивает `/api/clients` каждые 3 сек, показывает подключённых клиентов
- **Saved Scripts** — опрашивает `/api/scripts/list` каждые 5 сек, кнопки Inject/Delete

**Дизайн:** Atlantic.vc-inspired — тёмный charcoal canvas, ice-white wireframes, electric cobalt (#1f58f2) акценты, signal orange (#ff4105) для CTA. Без теней, плоские поверхности, моноширинные микро-лейблы.

---

## 🔌 HTTP API (для внешних скриптов)

Все эндпоинты доступны на `http://127.0.0.1:16385`. Можно использовать из любого языка для автоматизации.

### Основные

| Метод | Путь | Назначение |
|-------|------|-----------|
| GET | `/` | Лендинг (HTML) |
| GET | `/assets/*` | CSS, JS, шрифты |
| GET | `/script.lua` | Исходник коннектора (для `loadstring(downloadFile(...))()`) |
| GET | `/health` | Liveness probe: `{"ok":true,"clients":N}` |

### API для AI workspace

| Метод | Путь | Назначение |
|-------|------|-----------|
| GET | `/api/clients` | Список подключённых SAMP-клиентов (JSON) |
| GET | `/api/install-info` | Сниппеты конфигов для 11 AI-клиентов |
| GET | `/api/scripts/list` | Список сохранённых скриптов |
| GET | `/api/scripts/get?path=foo.lua` | Исходник конкретного скрипта |
| POST | `/api/scripts/save?action=save` | Сохранить скрипт (body: `{path, source, overwrite}`) |
| POST | `/api/scripts/inject?action=inject` | Сохранить + заинжектить (body: `{path?, source?, clientId?}`) |
| DELETE | `/api/scripts/delete?path=foo.lua` | Удалить скрипт |

### Пример: сохранить и заинжектить скрипт через curl

```bash
# Сохранить
curl -X POST "http://127.0.0.1:16385/api/scripts/save?action=save" \
  -H "Content-Type: application/json" \
  -d '{"path":"hello.lua","source":"print(\"hi from curl\")","overwrite":true}'

# Заинжектить
curl -X POST "http://127.0.0.1:16385/api/scripts/inject?action=inject" \
  -H "Content-Type: application/json" \
  -d '{"path":"hello.lua"}'

# Проверить список
curl http://127.0.0.1:16385/api/scripts/list
```

---

## 🔧 Решение проблем

### Проблема: MCP-сервер не запускается

**Симптом:** `node dist/index.js` выдаёт ошибку или падает.

**Решения:**
1. Проверь версию Node.js: `node --version` (должно быть ≥ 18)
2. Проверь что выполнил `npm install` и `npm run build`
3. Проверь что папка `dist/` существует и в ней есть `index.js`
4. Посмотри полный вывод ошибки в stderr

### Проблема: Коннектор не подключается

**Симптом:** На лендинге в Live Status пишет "None connected".

**Решения:**
1. Убедись что MCP-сервер запущен (`node dist/index.js`)
2. Убедись что `connector.lua` и `ws-client.lua` лежат в `moonloader/`
3. Открой консоль Moonloader в игре (клавиша `~`) и проверь ошибки
4. Проверь что порт 16385 не занят другим приложением:
   ```bash
   netstat -ano | findstr :16385
   ```
5. Проверь что Moonloader загрузил скрипт — в `moonloader.log` должно быть `[samp-mcp] connector starting`

### Проблема: AI-клиент не видит MCP-инструменты

**Симптом:** В Claude Code / Cursor нет инструментов samp-mcp.

**Решения:**
1. Проверь что конфиг правильный (путь к `dist/index.js` абсолютный)
2. В Claude Code выполни `/mcp` — должен показать samp-mcp с зелёной галочкой
3. Перезапусти AI-клиент после изменения конфига
4. Проверь что путь в `args` использует двойные обратные слеши: `C:\\path\\to\\dist\\index.js`
5. В Windows PowerShell проверь что путь заключён в кавычки если есть пробелы

### Проблема: ИИ не может вызвать инструмент

**Симптом:** ИИ вызывает `list-clients` и получает ошибку "No active SAMP client".

**Решения:**
1. Проверь что GTA SA + SAMP запущены
2. Проверь что коннектор загрузился (раздел Live Status на лендинге)
3. Если несколько окон SAMP — используй `set-active-client(prefix="...")`

### Проблема: Memory access выдаёт 0 или крашит игру

**Симптом:** `read-struct` возвращает нули, `write-struct` крашит GTA.

**Решения:**
1. Сначала вызови `get-game-info` — проверь что SAMP версия действительно 0.3.7 R3
2. Сначала вызови `get-pool-summary` — если все пулы 0, значит пулы ещё не инициализированы (подожди спавна)
3. **ВСЕГДА** вызывай `read-struct` перед `write-struct` чтобы проверить адрес
4. Если используешь нестандартную сборку SAMP (Arizona, SRV и т.д.) — смещения могут отличаться

### Проблема: Inject не работает

**Симптом:** `inject-lua-script` возвращает ошибку.

**Решения:**
1. Убедись что коннектор подключён (Live Status показывает клиента)
2. Проверь что в Lua-коде нет синтаксических ошибок — коннектор вернёт ошибку `loadstring error: ...`
3. Имя файла должно соответствовать `^[A-Za-z0-9_-]+\.lua$` — без путей, без подкаталогов

### Проблема: Скриншот не работает

**Симптом:** `screenshot-window` возвращает ошибку.

**Решения:**
1. Скриншоты работают **только на Windows** (используется PowerShell + user32)
2. Убедись что GTA SA запущена и окно titled "GTA:SA:MP" или "GTA: San Andreas"
3. Запусти AI-клиента от администратора (иногда нужно для BitBlt)

### Проблема: Производительность

**Симптом:** Игра лагает при активном RPC-шпионе.

**Решения:**
1. Используй `rpc-spy-control(action="start", logPayloads=false)` — не декодировать payload'ы
2. Регулярно вызывай `rpc-spy-control(action="clear")` чтобы не копить логи
3. Не вызывай `get-nearby-entities` с радиусом > 200 — будет сканировать много пулов
4. Используй `summaryOnly=true` где не нужны полные данные

---

## ⚠️ Безопасность и анти-чит

Этот форк поддерживает **чтение И запись памяти** и **отправку произвольных RPC**. На серверах с анти-читом это может привести к бану.

### ✅ Рекомендуемые сценарии
- Локальная разработка своих Moonloader-скриптов
- Подключение к своему тестовому серверу
- Реверс-инжиниринг RPC на контролируемом окружении
- Изучение структуры памяти SAMP 0.3.7 R3

### ❌ НЕ рекомендуемые сценарии
- Публичные серверы с анти-читом (Phoenix, Arizona RP, SRV, Arizona и т.д.)
- Серверы, явно запрещающие автоматизацию
- Любая незаконная активность

### Правила безопасности
1. **ВСЕГДА** вызывай `read-struct` перед `write-struct` — проверь адрес
2. Не отправляй RPC-пакеты, не поняв их формат (используй `rpc-spy-control` сначала)
3. Не модифицируй память на серверах с anti-cheat-mod (кроме чтения)
4. Не используй `send-rpc` для подделки синхронизации (сервисы типа RakNet детектят это)

---

## 🔄 Отличия от оригинального roblox-executor-mcp

| Аспект | Оригинал (Roblox) | Этот форк (SAMP) |
|--------|-------------------|------------------|
| Игра | Roblox | GTA:SA + SAMP 0.3.7 R3 |
| Среда | Roblox executor (Luau) | Moonloader (Lua 5.1) |
| Нужен декомпилятор? | Да (Luau bytecode) | Нет — `.lua` исходники plaintext |
| RPC spy | Cobalt library | `sampev.onReceiveRpc/onSendRpc` (встроено) |
| Дерево сущностей | `search-instances` (CSS-селекторы) | `search-memory` (предикатный поиск по пулам) |
| **AI workspace** | — | **НОВОЕ**: save/inject/list/get/delete-saved-script |
| **Авто-инжектор** | — | **НОВОЕ**: коннектор сохраняет + loadstring'ит скрипты ИИ |
| **Лендинг-сайт** | — | **НОВОЕ**: http://127.0.0.1:16385/ с live status |
| **Конфиги AI-клиентов** | — | **НОВОЕ**: 11 готовых сниппетов |
| **Templates** | — | **НОВОЕ**: 6 готовых Lua-шаблонов |
| **Resource docs** | — | **НОВОЕ**: sampev-events.md, memory-layout.md, samp-functions.json |
| **Event history** | — | **НОВОЕ**: авто-захват chat/dialogs/joins/deaths |
| **Script output watch** | — | **НОВОЕ**: перехват print() по источнику |
| Мульти-клиент | Да | Да |
| Транспорт | WS + HTTP polling | Только WebSocket |
| Primary/Secondary | Да (cross-OS) | Нет (один хост) |
| Скриншот | Roblox window | `gta_sa.exe` (тот же PowerShell-подход) |
| Порт | 16384 | **16385** (чтобы не конфликтовать если оба установлены) |

---

## 📄 Лицензия и credits

**Лицензия:** MIT — как и оригинал.

**Credits:**
- **Оригинальный проект:** [notpoiu/roblox-executor-mcp](https://github.com/notpoiu/roblox-executor-mcp) — архитектура, MCP-паттерны, factory helpers, output budgeting
- **SAMP.Lua / Moonloader** — без них этот форк был бы невозможен
- **SAMP 0.3.7 R3 memory layout** — задокументирован сообществом SA-MP modding
- **Дизайн-система:** Atlantic.vc — midnight observatory palette (charcoal canvas, ice-white wireframes, electric cobalt accents, signal orange CTAs)

---

## 🎯 Что делать дальше

После установки и проверки:

1. **Изучи лендинг** на http://127.0.0.1:16385/ — там есть все 40 инструментов с описанием
2. **Попробуй простой скрипт**: попроси ИИ сохранить и заинжектить `print("hello")`
3. **Используй шаблон**: попроси ИИ взять `hp-monitor.lua` как основу для своего скрипта
4. **Изучи RPC**: запусти `rpc-spy-control` и сделай действие в игре — посмотри что шлёт сервер
5. **Поэкспериментируй с auto-drive**: загрузи шаблон, сядь в машину, нажми F1

Удачи! 🚀
