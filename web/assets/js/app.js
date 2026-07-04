/* ============================================================
   samp-mcp landing — app.js
   Particle canvas, live status polling, scripts panel,
   install snippets, copy-to-clipboard.
   ============================================================ */

(function () {
  'use strict';

  // ============================================================
  // Particle cloud canvas — electric cobalt dots forming wave patterns
  // ============================================================
  function initParticles() {
    const canvas = document.getElementById('particle-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let particles = [];
    let mouseX = 0, mouseY = 0;
    let w = 0, h = 0;

    const COLORS = ['#1f58f2', '#1f58f2', '#1f58f2', '#565e66', '#6c757f'];
    const PARTICLE_COUNT = 220;

    function resize() {
      w = canvas.offsetWidth;
      h = canvas.offsetHeight;
      canvas.width = w * window.devicePixelRatio;
      canvas.height = h * window.devicePixelRatio;
      ctx.scale(window.devicePixelRatio, window.devicePixelRatio);
    }

    function spawn() {
      particles = [];
      for (let i = 0; i < PARTICLE_COUNT; i++) {
        particles.push({
          x: Math.random() * w,
          y: Math.random() * h,
          vx: (Math.random() - 0.5) * 0.25,
          vy: (Math.random() - 0.5) * 0.25,
          r: Math.random() * 1.5 + 0.4,
          color: COLORS[Math.floor(Math.random() * COLORS.length)],
          opacity: Math.random() * 0.7 + 0.2,
        });
      }
    }

    function tick() {
      ctx.clearRect(0, 0, w, h);

      // Slight wave motion influenced by mouse.
      for (const p of particles) {
        p.x += p.vx + Math.sin((p.y + Date.now() * 0.02) * 0.01) * 0.15;
        p.y += p.vy + Math.cos((p.x + Date.now() * 0.02) * 0.01) * 0.15;
        // Wrap.
        if (p.x < -10) p.x = w + 10;
        if (p.x > w + 10) p.x = -10;
        if (p.y < -10) p.y = h + 10;
        if (p.y > h + 10) p.y = -10;
        // Mouse attraction.
        const dx = mouseX - p.x;
        const dy = mouseY - p.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < 120 && dist > 0.1) {
          const force = (120 - dist) / 120 * 0.02;
          p.vx += (dx / dist) * force;
          p.vy += (dy / dist) * force;
        }
        // Damping.
        p.vx *= 0.99;
        p.vy *= 0.99;

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.globalAlpha = p.opacity;
        ctx.fill();
      }

      // Connect close particles with hairlines.
      ctx.globalAlpha = 0.06;
      ctx.strokeStyle = '#1f58f2';
      ctx.lineWidth = 0.5;
      for (let i = 0; i < particles.length; i++) {
        for (let j = i + 1; j < particles.length; j++) {
          const a = particles[i], b = particles[j];
          const dx = a.x - b.x, dy = a.y - b.y;
          const d = dx * dx + dy * dy;
          if (d < 9000) { // ~95px
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
      }
      ctx.globalAlpha = 1;

      requestAnimationFrame(tick);
    }

    resize();
    spawn();
    tick();

    window.addEventListener('resize', () => {
      resize();
      spawn();
    });
    canvas.addEventListener('mousemove', (e) => {
      const rect = canvas.getBoundingClientRect();
      mouseX = e.clientX - rect.left;
      mouseY = e.clientY - rect.top;
    });
    canvas.addEventListener('mouseleave', () => {
      mouseX = -9999;
      mouseY = -9999;
    });
  }

  // ============================================================
  // Toast
  // ============================================================
  function showToast(msg) {
    let toast = document.getElementById('toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'toast';
      toast.className = 'toast';
      document.body.appendChild(toast);
    }
    toast.textContent = msg;
    toast.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => toast.classList.remove('show'), 2000);
  }

  // ============================================================
  // Copy to clipboard
  // ============================================================
  function copyText(text, btn) {
    navigator.clipboard.writeText(text).then(() => {
      if (btn) {
        const oldText = btn.textContent;
        btn.textContent = '✓ Copied';
        btn.classList.add('copied');
        setTimeout(() => {
          btn.textContent = oldText;
          btn.classList.remove('copied');
        }, 1500);
      } else {
        showToast('Copied to clipboard');
      }
    }).catch(() => showToast('Copy failed'));
  }

  // ============================================================
  // Wire up copy buttons on existing code blocks
  // ============================================================
  function wireCopyButtons() {
    document.querySelectorAll('.code-block').forEach((block) => {
      if (block.querySelector('.code-copy')) return;
      const btn = document.createElement('button');
      btn.className = 'code-copy';
      btn.textContent = 'Copy';
      btn.addEventListener('click', () => {
        const pre = block.querySelector('pre');
        const text = pre ? pre.textContent : block.textContent;
        copyText(text, btn);
      });
      block.appendChild(btn);
    });
  }

  // ============================================================
  // Live status panel — poll /api/clients every 3s
  // ============================================================
  async function fetchJSON(url, opts = {}) {
    const res = await fetch(url, opts);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  async function refreshStatus() {
    const root = document.getElementById('status-content');
    if (!root) return;
    try {
      const data = await fetchJSON('/api/clients');
      const clients = data.clients || [];
      if (clients.length === 0) {
        root.innerHTML = `
          <div class="status-row">
            <span class="status-label">Bridge</span>
            <span class="status-value"><span class="status-dot live"></span>Listening on :16385</span>
          </div>
          <div class="status-row">
            <span class="status-label">SAMP Clients</span>
            <span class="status-value"><span class="status-dot dead"></span>None connected</span>
          </div>
          <div class="status-row">
            <span class="status-label">Hint</span>
            <span class="status-value" style="color:var(--color-fog);font-size:11px">Load connector.lua in Moonloader to connect</span>
          </div>
        `;
        return;
      }
      const rows = clients.map((c) => {
        const server = c.hostname
          ? `${escapeHtml(c.hostname)} (${escapeHtml(c.serverIp || '?')}:${c.serverPort || '?'})`
          : 'no server';
        const nick = c.nickname ? escapeHtml(c.nickname) : '<no nick>';
        return `
          <div class="status-row">
            <span class="status-label">Client ${escapeHtml(c.clientId.slice(0, 8))}</span>
            <span class="status-value">
              <span class="status-dot live"></span>${nick} @ ${server}
            </span>
          </div>
        `;
      });
      root.innerHTML = `
        <div class="status-row">
          <span class="status-label">Bridge</span>
          <span class="status-value"><span class="status-dot live"></span>Listening on :16385</span>
        </div>
        <div class="status-row">
          <span class="status-label">Connected Clients</span>
          <span class="status-value">${clients.length}</span>
        </div>
        ${rows.join('')}
      `;
    } catch (e) {
      root.innerHTML = `<div class="status-row"><span class="status-label">Error</span><span class="status-value">${escapeHtml(String(e))}</span></div>`;
    }
  }

  // ============================================================
  // Saved scripts panel — poll /api/scripts/list
  // ============================================================
  async function refreshScripts() {
    const root = document.getElementById('scripts-list');
    if (!root) return;
    try {
      const data = await fetchJSON('/api/scripts/list?action=list');
      const scripts = data.scripts || [];
      if (scripts.length === 0) {
        root.innerHTML = `<div class="empty-state">No saved scripts yet — ask your AI to write one with save-lua-script.</div>`;
        return;
      }
      root.innerHTML = scripts.map((s) => {
        const path = escapeHtml(s.path);
        const size = formatBytes(s.size);
        const mtime = new Date(s.mtime).toLocaleString();
        return `
          <div class="script-row" data-path="${path}">
            <span class="script-path">${path}</span>
            <span class="script-meta">${s.lines} lines · ${size}</span>
            <span class="script-meta">${mtime}</span>
            <div class="script-actions">
              <button class="script-btn script-btn-inject" data-action="inject">Inject</button>
              <button class="script-btn script-btn-del" data-action="delete">Delete</button>
            </div>
          </div>
        `;
      }).join('');

      // Wire action buttons.
      root.querySelectorAll('.script-btn').forEach((btn) => {
        btn.addEventListener('click', async (e) => {
          const row = e.target.closest('.script-row');
          const path = row?.dataset.path;
          const action = e.target.dataset.action;
          if (!path || !action) return;
          if (action === 'delete') {
            if (!confirm(`Delete ${path}?`)) return;
            try {
              await fetch(`/api/scripts/delete?path=${encodeURIComponent(path)}`, { method: 'DELETE' });
              showToast(`Deleted ${path}`);
              refreshScripts();
            } catch (err) {
              showToast(`Delete failed: ${err}`);
            }
          } else if (action === 'inject') {
            try {
              const res = await fetchJSON('/api/scripts/inject?action=inject', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ path }),
              });
              if (res.ok) {
                showToast(`Injected ${path} → ${res.clientId?.slice(0, 8) || '?'}`);
              } else {
                showToast(`Inject failed: ${res.error || 'unknown'}`);
              }
            } catch (err) {
              showToast(`Inject failed: ${err}`);
            }
          }
        });
      });
    } catch (e) {
      root.innerHTML = `<div class="empty-state">Failed to load: ${escapeHtml(String(e))}</div>`;
    }
  }

  function formatBytes(n) {
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // ============================================================
  // AI clients grid — fetch /api/install-info and render cards
  // ============================================================
  async function renderClientsGrid() {
    const root = document.getElementById('clients-grid');
    if (!root) return;
    try {
      const data = await fetchJSON('/api/install-info');
      const clients = data.clients || [];
      if (clients.length === 0) {
        root.innerHTML = '<div class="empty-state">No AI clients configured.</div>';
        return;
      }
      root.innerHTML = clients.map((c) => `
        <div class="client-card">
          <div class="client-name">${escapeHtml(c.name)}</div>
          <div class="client-desc">${escapeHtml(c.description)}</div>
          <div class="client-path">${escapeHtml(c.configPath)}<br>${escapeHtml(c.configFilename)}</div>
          <div class="client-actions">
            <button class="client-btn client-btn-copy" data-snippet="${encodeURIComponent(c.snippet)}">Copy config</button>
            <a class="client-btn client-btn-docs" href="${escapeHtml(c.docsUrl)}" target="_blank" rel="noopener">Docs ↗</a>
          </div>
        </div>
      `).join('');

      root.querySelectorAll('.client-btn-copy').forEach((btn) => {
        btn.addEventListener('click', () => {
          const snippet = decodeURIComponent(btn.dataset.snippet || '');
          copyText(snippet, btn);
        });
      });
    } catch (e) {
      root.innerHTML = `<div class="empty-state">Failed to load AI clients: ${escapeHtml(String(e))}</div>`;
    }
  }

  // ============================================================
  // Inject snippet into hero copy button
  // ============================================================
  function wireHeroActions() {
    const btn = document.getElementById('hero-copy-cmd');
    if (btn) {
      btn.addEventListener('click', () => {
        copyText('npx samp-mcp', btn);
      });
    }
  }

  // ============================================================
  // Init
  // ============================================================
  document.addEventListener('DOMContentLoaded', () => {
    initParticles();
    wireCopyButtons();
    wireHeroActions();
    refreshStatus();
    refreshScripts();
    renderClientsGrid();
    setInterval(refreshStatus, 3000);
    setInterval(refreshScripts, 5000);
  });
})();
