/* ============================================================
   samp-mcp — editor.js
   Monaco-based Lua editor for scripts/*.lua files.
   Loads Monaco from CDN on demand.
   ============================================================ */

(function () {
  'use strict';

  let editor = null;
  let monacoReady = false;
  let currentPath = null;

  function loadMonaco() {
    return new Promise((resolve, reject) => {
      if (monacoReady && window.monaco) {
        resolve(window.monaco);
        return;
      }
      // Load Monaco from CDN
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/monaco-editor@0.45.0/min/vs/loader.js';
      script.onload = () => {
        if (!window.require) {
          reject(new Error('Monaco loader failed'));
          return;
        }
        window.require.config({
          paths: { vs: 'https://cdn.jsdelivr.net/npm/monaco-editor@0.45.0/min/vs' },
        });
        window.require(['vs/editor/editor.main'], () => {
          monacoReady = true;
          resolve(window.monaco);
        });
      };
      script.onerror = () => reject(new Error('Failed to load Monaco'));
      document.head.appendChild(script);
    });
  }

  async function openFile(path) {
    try {
      const res = await fetch(`/api/scripts/get?action=get&path=${encodeURIComponent(path)}`);
      const data = await res.json();
      if (!data.ok) {
        window.showToast?.(data.error || 'Failed to load');
        return;
      }
      currentPath = path;
      const monaco = await loadMonaco();

      const container = document.getElementById('monaco-container');
      if (!container) return;

      // Destroy existing editor
      if (editor) editor.dispose();

      editor = monaco.editor.create(container, {
        value: data.source,
        language: 'lua',
        theme: 'vs-dark',
        automaticLayout: true,
        fontSize: 14,
        minimap: { enabled: false },
        scrollBeyondLastLine: false,
        tabSize: 2,
        wordWrap: 'on',
      });

      // Cmd/Ctrl+S → save (no inject)
      editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
        saveCurrent(false);
      });

      // Update editor header
      const header = document.getElementById('editor-header');
      if (header) {
        header.innerHTML = `
          <span style="font-family:var(--font-mono);font-size:12px;color:var(--color-electric-cobalt)">${escapeHtml(path)}</span>
          <span style="margin-left:auto;font-family:var(--font-mono);font-size:10px;color:var(--color-fog)">${data.lines} lines · ${data.size} bytes</span>
          <button id="editor-save-btn" class="btn btn-ghost" style="padding:6px 12px;font-size:10px;margin-left:12px">${window.i18n ? window.i18n.t('editor.save') : 'Save'}</button>
          <button id="editor-inject-btn" class="btn btn-primary" style="padding:6px 12px;font-size:10px;margin-left:8px">${window.i18n ? window.i18n.t('editor.inject') : 'Save & Inject'}</button>
        `;
        document.getElementById('editor-save-btn')?.addEventListener('click', () => saveCurrent(false));
        document.getElementById('editor-inject-btn')?.addEventListener('click', () => saveCurrent(true));
      }

      window.showToast?.(`Opened ${path}`);
    } catch (e) {
      window.showToast?.(`Failed to open: ${e.message}`);
    }
  }

  async function saveCurrent(inject) {
    if (!editor || !currentPath) {
      window.showToast?.('No file open');
      return;
    }
    const source = editor.getValue();

    // Save
    try {
      const res = await fetch('/api/scripts/save?action=save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: currentPath, source, overwrite: true }),
      });
      const data = await res.json();
      if (!data.ok) {
        window.showToast?.(`Save failed: ${data.error}`);
        return;
      }
    } catch (e) {
      window.showToast?.(`Save failed: ${e.message}`);
      return;
    }

    if (inject) {
      try {
        const res = await fetch('/api/scripts/inject?action=inject', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path: currentPath }),
        });
        const data = await res.json();
        if (data.ok) {
          window.showToast?.(`Saved + injected ${currentPath}`);
        } else {
          window.showToast?.(`Inject failed: ${data.error || 'unknown'}`);
        }
      } catch (e) {
        window.showToast?.(`Inject failed: ${e.message}`);
      }
    } else {
      window.showToast?.(`Saved ${currentPath}`);
    }
  }

  function escapeHtml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  // Wire up file picker
  document.addEventListener('DOMContentLoaded', () => {
    const picker = document.getElementById('editor-file-picker');
    if (!picker) return;

    async function loadFileList() {
      try {
        const res = await fetch('/api/scripts/list?action=list');
        const data = await res.json();
        if (!data.ok) return;
        const scripts = data.scripts || [];
        if (scripts.length === 0) {
          picker.innerHTML = `<option value="">${window.i18n ? window.i18n.t('scripts.empty') : 'No scripts yet'}</option>`;
          return;
        }
        picker.innerHTML = '<option value="">— Select a script —</option>' +
          scripts.map((s) => `<option value="${escapeHtml(s.path)}">${escapeHtml(s.path)} (${s.lines} lines)</option>`).join('');
      } catch {
        // ignore
      }
    }

    picker.addEventListener('change', (e) => {
      const path = e.target.value;
      if (path) openFile(path);
    });

    loadFileList();
    setInterval(loadFileList, 5000);
  });

  // Expose
  window.editorModule = { openFile, saveCurrent };
})();
