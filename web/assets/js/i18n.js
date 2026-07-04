/* ============================================================
   samp-mcp — i18n module (RU/EN)
   Load this BEFORE app.js. Exposes window.i18n with t() function.
   ============================================================ */

(function () {
  'use strict';

  const DICT = {
    ru: {
      'nav.install': 'Установка',
      'nav.tools': 'Инструменты',
      'nav.clients': 'AI Клиенты',
      'nav.status': 'Статус',
      'nav.scripts': 'Скрипты',
      'nav.dashboard': 'Дашборд',
      'nav.editor': 'Редактор',
      'nav.cta': 'Форкнуть на GitHub',

      'hero.tag': 'MCP СЕРВЕР · SAMP 0.3.7 R3 · MOONLOADER',
      'hero.headline1': 'Пусть твой ',
      'hero.headline2': 'AI агент',
      'hero.headline3': ' управляет живым клиентом ',
      'hero.headline4': 'SA-MP',
      'hero.headline5': '.',
      'hero.sub': 'samp-mcp соединяет AI-клиентов (Claude Code, Cursor, Codex и ещё 8) с запущенным клиентом SAMP 0.3.7 R3 через Moonloader — чтение пулов сущностей, шпион RPC, написание Lua-скриптов и их инъекция в реальном времени. Форк notpoiu/roblox-executor-mcp.',
      'hero.cta.copy': 'Скопировать команду установки',
      'hero.cta.docs': 'Читать документацию ↓',

      'install.label': 'Установка',
      'install.headline1': 'Четыре шага от ',
      'install.headline2': 'npm install',
      'install.headline3': ' до первого RPC под управлением AI.',
      'install.text': 'samp-mcp работает на Windows (тот же хост, что и GTA:SA + Moonloader). Он говорит с AI-клиентом по stdio, а с Lua-коннектором в Moonloader — по WebSocket на порту 16385. Без прав администратора, без инъекции DLL — только стандартный API скриптинга Moonloader.',

      'tools.label': 'Инструменты · 49 MCP-примитивов',
      'tools.headline1': 'Каждая ',
      'tools.headline2': 'инспекция',
      'tools.headline3': ', каждое ',
      'tools.headline4': 'действие',
      'tools.headline5': ' — один вызов инструмента.',

      'clients.label': 'AI Клиенты · 11 поддерживаемых',
      'clients.headline1': 'Выбери своего ',
      'clients.headline2': 'агента',
      'clients.headline3': ', скопируй сниппет.',

      'status.label': 'Живой статус · Реальное время',
      'status.headline1': 'Видишь свои ',
      'status.headline2': 'подключённые клиенты',
      'status.headline3': ' прямо сейчас.',

      'scripts.label': 'Сохранённые скрипты · AI Workspace',
      'scripts.headline1': 'Скрипты, которые твой AI ',
      'scripts.headline2': 'написал',
      'scripts.headline3': ', в одном месте.',
      'scripts.text': 'Каждый вызов save-lua-script попадает сюда. Один клик — инъекция в Moonloader: коннектор записывает файл в moonloader/ и loadstring-ит его в новом потоке, так что скрипт переживает рестарт игры.',
      'scripts.empty': 'Нет сохранённых скриптов — попроси AI написать первый через save-lua-script.',

      'dashboard.label': 'Дашборд · Производительность',
      'dashboard.headline1': 'Аналитика ',
      'dashboard.headline2': 'вызовов инструментов',
      'dashboard.headline3': ' в реальном времени.',
      'dashboard.text': 'Каждый вызов MCP-инструмента логируется с длительностью, успехом и размером вывода. Используй это чтобы найти медленные инструменты, частые ошибки и паттерны использования.',
      'dashboard.empty': 'Нет данных — вызови инструменты чтобы увидеть статистику.',
      'dashboard.total': 'Всего вызовов',
      'dashboard.success': 'Успешность',
      'dashboard.avg': 'Среднее время',
      'dashboard.p95': 'P95',
      'dashboard.top': 'Топ инструментов',
      'dashboard.errors': 'Недавние ошибки',

      'editor.label': 'Редактор · Monaco',
      'editor.headline1': 'Редактируй Lua ',
      'editor.headline2': 'прямо в браузере',
      'editor.headline3': '.',
      'editor.text': 'Выбери скрипт из списка — откроется редактор Monaco (как в VS Code). Cmd/Ctrl+S сохраняет и авто-инжектирует.',
      'editor.empty': 'Выбери скрипт из списка выше, чтобы открыть его в редакторе.',
      'editor.save': 'Сохранить',
      'editor.inject': 'Сохранить и заинжектить',

      'footer.tag.project': 'Проект',
      'footer.tag.resources': 'Ресурсы',
      'footer.headline': 'Форк roblox-executor-mcp, переписанный на SAMP.',
      'footer.resources': 'Углубиться.',

      'toast.copied': 'Скопировано в буфер обмена',
      'toast.injected': 'Заинжекчено',
      'toast.injectFailed': 'Инъекция не удалась',
      'toast.deleted': 'Удалено',
      'toast.deleteFailed': 'Удаление не удалось',
      'toast.saved': 'Сохранено',
      'toast.saveFailed': 'Сохранение не удалось',
    },
    en: {
      'nav.install': 'Install',
      'nav.tools': 'Tools',
      'nav.clients': 'AI Clients',
      'nav.status': 'Live Status',
      'nav.scripts': 'Scripts',
      'nav.dashboard': 'Dashboard',
      'nav.editor': 'Editor',
      'nav.cta': 'Fork on GitHub',

      'hero.tag': 'MCP SERVER · SAMP 0.3.7 R3 · MOONLOADER',
      'hero.headline1': 'Let your ',
      'hero.headline2': 'AI agent',
      'hero.headline3': ' drive a live ',
      'hero.headline4': 'SA-MP',
      'hero.headline5': ' client.',
      'hero.sub': 'samp-mcp bridges AI coding clients (Claude Code, Cursor, Codex and 8 more) to a running SAMP 0.3.7 R3 client via Moonloader — read entity pools, spy on RPC packets, write Lua scripts, and inject them live. Forked from notpoiu/roblox-executor-mcp.',
      'hero.cta.copy': 'Copy install command',
      'hero.cta.docs': 'Read the docs ↓',

      'install.label': 'Installation',
      'install.headline1': 'Four steps from ',
      'install.headline2': 'npm install',
      'install.headline3': ' to your first AI-driven RPC.',
      'install.text': 'samp-mcp runs on Windows (same host as your GTA:SA + Moonloader). It speaks MCP over stdio to your AI client, and WebSocket on port 16385 to the Lua connector running inside Moonloader. No admin rights, no DLL injection — just Moonloader\'s standard scripting API.',

      'tools.label': 'Tools · 49 MCP primitives',
      'tools.headline1': 'Every ',
      'tools.headline2': 'inspection',
      'tools.headline3': ', every ',
      'tools.headline4': 'action',
      'tools.headline5': ', one tool call away.',

      'clients.label': 'AI Clients · 11 supported',
      'clients.headline1': 'Pick your ',
      'clients.headline2': 'agent',
      'clients.headline3': ', copy the snippet.',

      'status.label': 'Live Status · Real-time',
      'status.headline1': 'See your ',
      'status.headline2': 'connected clients',
      'status.headline3': ' right now.',

      'scripts.label': 'Saved Scripts · AI Workspace',
      'scripts.headline1': 'Scripts your AI ',
      'scripts.headline2': 'wrote',
      'scripts.headline3': ', in one place.',
      'scripts.text': 'Every save-lua-script call lands here. Inject any saved script into Moonloader with one click — the connector writes it to moonloader/ and loadstrings it in a fresh thread, so it survives game restarts.',
      'scripts.empty': 'No saved scripts yet — ask your AI to write one with save-lua-script.',

      'dashboard.label': 'Dashboard · Performance',
      'dashboard.headline1': 'Analytics of ',
      'dashboard.headline2': 'tool calls',
      'dashboard.headline3': ' in real time.',
      'dashboard.text': 'Every MCP tool call is logged with duration, success, and output size. Use this to find slow tools, frequent errors, and usage patterns.',
      'dashboard.empty': 'No data — invoke some tools to see stats.',
      'dashboard.total': 'Total calls',
      'dashboard.success': 'Success rate',
      'dashboard.avg': 'Avg duration',
      'dashboard.p95': 'P95',
      'dashboard.top': 'Top tools',
      'dashboard.errors': 'Recent errors',

      'editor.label': 'Editor · Monaco',
      'editor.headline1': 'Edit Lua ',
      'editor.headline2': 'right in the browser',
      'editor.headline3': '.',
      'editor.text': 'Pick a script from the list — Monaco editor opens (like VS Code). Cmd/Ctrl+S saves and auto-injects.',
      'editor.empty': 'Pick a script from the list above to open it in the editor.',
      'editor.save': 'Save',
      'editor.inject': 'Save & Inject',

      'footer.tag.project': 'Project',
      'footer.tag.resources': 'Resources',
      'footer.headline': 'Forked from roblox-executor-mcp, retargeted to SAMP.',
      'footer.resources': 'Go deeper.',

      'toast.copied': 'Copied to clipboard',
      'toast.injected': 'Injected',
      'toast.injectFailed': 'Inject failed',
      'toast.deleted': 'Deleted',
      'toast.deleteFailed': 'Delete failed',
      'toast.saved': 'Saved',
      'toast.saveFailed': 'Save failed',
    },
  };

  let currentLang = localStorage.getItem('samp-mcp-lang') || 'ru';

  function t(key) {
    return (DICT[currentLang] && DICT[currentLang][key]) || (DICT.en[key]) || key;
  }

  function setLang(lang) {
    if (!DICT[lang]) return;
    currentLang = lang;
    localStorage.setItem('samp-mcp-lang', lang);
    applyTranslations();
  }

  function getLang() {
    return currentLang;
  }

  function applyTranslations() {
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      el.textContent = t(key);
    });
    document.querySelectorAll('[data-i18n-html]').forEach((el) => {
      const key = el.getAttribute('data-i18n-html');
      el.innerHTML = t(key);
    });
    // Update lang toggle button
    const toggle = document.getElementById('lang-toggle');
    if (toggle) {
      toggle.textContent = currentLang === 'ru' ? '🇬🇧 EN' : '🇷🇺 RU';
    }
  }

  window.i18n = { t, setLang, getLang, applyTranslations };

  // Auto-apply on DOM ready.
  document.addEventListener('DOMContentLoaded', () => {
    applyTranslations();
    const toggle = document.getElementById('lang-toggle');
    if (toggle) {
      toggle.addEventListener('click', () => {
        setLang(currentLang === 'ru' ? 'en' : 'ru');
      });
    }
  });
})();
