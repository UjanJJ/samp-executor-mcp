/* ============================================================
   samp-mcp — dashboard.js
   Polls /api/tool-calls?action=stats every 3s and renders cards.
   ============================================================ */

(function () {
  'use strict';

  async function fetchStats() {
    try {
      const res = await fetch('/api/tool?action=stats');
      if (!res.ok) return null;
      const data = await res.json();
      return data.stats;
    } catch {
      return null;
    }
  }

  function fmtMs(ms) {
    if (ms < 1) return '<1ms';
    if (ms < 1000) return `${ms}ms`;
    return `${(ms / 1000).toFixed(2)}s`;
  }

  function fmtPct(p) {
    return `${(p * 100).toFixed(1)}%`;
  }

  function renderStats(stats) {
    const root = document.getElementById('dashboard-content');
    if (!root) return;
    if (!stats || stats.totalCalls === 0) {
      root.innerHTML = `<div class="empty-state">${window.i18n ? window.i18n.t('dashboard.empty') : 'No data'}</div>`;
      return;
    }

    const topToolsRows = (stats.topTools || []).map((t) => {
      const pct = (t.successRate * 100).toFixed(0);
      const barColor = t.successRate > 0.95 ? 'var(--color-electric-cobalt)' :
                       t.successRate > 0.7 ? 'var(--color-signal-orange)' : '#ff0033';
      return `
        <div class="status-row">
          <span class="status-label">${escapeHtml(t.tool)}</span>
          <span class="status-value">
            ${t.count}× · avg ${fmtMs(t.avgMs)} · <span style="color:${barColor}">${pct}% ok</span>
          </span>
        </div>
      `;
    }).join('');

    const errorRows = (stats.recentErrors || []).map((e) => `
      <div class="status-row">
        <span class="status-label" style="color:var(--color-signal-orange)">${escapeHtml(e.tool)} #${e.callId}</span>
        <span class="status-value" style="color:var(--color-fog);font-size:11px">${escapeHtml(e.error.slice(0, 80))}</span>
      </div>
    `).join('');

    root.innerHTML = `
      <div class="dashboard-cards">
        <div class="dash-card">
          <div class="dash-card-label">${window.i18n ? window.i18n.t('dashboard.total') : 'Total'}</div>
          <div class="dash-card-value">${stats.totalCalls}</div>
        </div>
        <div class="dash-card">
          <div class="dash-card-label">${window.i18n ? window.i18n.t('dashboard.success') : 'Success'}</div>
          <div class="dash-card-value" style="color:${stats.successRate > 0.95 ? 'var(--color-electric-cobalt)' : 'var(--color-signal-orange)'}">${fmtPct(stats.successRate)}</div>
        </div>
        <div class="dash-card">
          <div class="dash-card-label">${window.i18n ? window.i18n.t('dashboard.avg') : 'Avg'}</div>
          <div class="dash-card-value">${fmtMs(stats.avgDurationMs)}</div>
        </div>
        <div class="dash-card">
          <div class="dash-card-label">${window.i18n ? window.i18n.t('dashboard.p95') : 'P95'}</div>
          <div class="dash-card-value">${fmtMs(stats.p95DurationMs)}</div>
        </div>
      </div>
      <div style="margin-top:32px">
        <div class="section-label" style="margin-bottom:16px">${window.i18n ? window.i18n.t('dashboard.top') : 'Top tools'}</div>
        ${topToolsRows || '<div class="empty-state">No data</div>'}
      </div>
      ${errorRows ? `
        <div style="margin-top:32px">
          <div class="section-label" style="margin-bottom:16px;color:var(--color-signal-orange)">${window.i18n ? window.i18n.t('dashboard.errors') : 'Recent errors'}</div>
          ${errorRows}
        </div>
      ` : ''}
    `;
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  async function refresh() {
    const stats = await fetchStats();
    renderStats(stats);
  }

  document.addEventListener('DOMContentLoaded', () => {
    refresh();
    setInterval(refresh, 3000);
  });
})();
