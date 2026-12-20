/**
 * GitBranches Unified MCP App (4 connected tabs):
 *   1. Hoy (Morning Rundown + actionable live blockers)
 *   2. Portfolio (SVG Worktree Lanes + Interactive DAG + cross PR badges)
 *   3. Worktrees y DAG (deep inspector + clickable dirty files + Preflight)
 *   4. Pre-Merge (diff stat + configurable reviewers + launch review)
 *
 * Zero-React, bundled into one self-contained HTML file via esbuild.
 */

import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables
} from '@modelcontextprotocol/ext-apps';
import { z } from 'zod';
import { escapeHtml } from '../../src/ui/svg-graph.mjs';
import { renderRundownTab } from './views/rundown-view.mjs';
import { renderPortfolioTab } from './views/portfolio-view.mjs';
import { renderWorktreesTab } from './views/worktrees-view.mjs';
import { renderReviewTab } from './views/review-view.mjs';

const ToggleAuxPaneResultSchema = z.object({ isError: z.boolean().optional() }).passthrough();

const state = {
  connected: false,
  busy: false,
  error: '',
  notice: '',
  rundownEnabled: true,
  portfolio: null,
  rundown: null,
  activeTab: 'portfolio', // 'rundown' | 'portfolio' | 'worktrees' | 'review'
  filter: 'all',
  globalViewMode: 'lanes',
  viewModeByProject: new Map(),
  selectedCommitByProject: new Map(),
  selectedRoot: '',
  selectedProject: '',
  selectedBranch: '',
  detail: null,
  preflight: null,
  snapshot: null,
  caps: {}
};

const rootEl = document.getElementById('app');
const app = new App({ name: 'GitBranches', version: '2.0.0' }, {});

function syncHostTheme(ctx) {
  if (!ctx) return;
  if (ctx.theme) {
    applyDocumentTheme(ctx.theme);
    document.documentElement.dataset.theme = ctx.theme;
  }
  if (ctx.styles?.variables) {
    applyHostStyleVariables(ctx.styles.variables);
  }
}

function isSafeHttpUrl(raw) {
  try {
    const u = new URL(String(raw || '').trim());
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

function buildRefreshPrompt(rundown) {
  const sources = Array.isArray(rundown?.sources) && rundown.sources.length > 0
    ? rundown.sources.join(', ')
    : 'github, notion, gmail, calendar';
  const label = rundown?.workspaceLabel ? ` (${rundown.workspaceLabel})` : '';
  return `Ejecuta el resumen matutino${label} en modo solo lectura consultando la cartera con open_gitbranches y las fuentes conectadas (${sources}), y guarda el resultado estructurado llamando a save_rundown_snapshot para actualizar la pestaña Hoy de GitBranches.`;
}

async function callServerTool(name, args = {}) {
  state.busy = true;
  render();
  try {
    const res = await app.callServerTool({ name, arguments: args });
    return res?.structuredContent || null;
  } catch (err) {
    state.notice = `Error al ejecutar ${name}: ${err instanceof Error ? err.message : String(err)}`;
    return null;
  } finally {
    state.busy = false;
    render();
  }
}

function applyPortfolioAndRundown(sc) {
  if (sc?.portfolio) {
    state.portfolio = sc.portfolio;
    state.selectedRoot = sc.portfolio.activeRoot || state.selectedRoot;
    const folders = sc.portfolio.projects.map((p) => p.folder);
    if (!folders.includes(state.selectedProject)) {
      state.selectedProject = folders[0] || '';
      state.detail = null;
      state.snapshot = null;
      state.preflight = null;
    }
  }
  if (sc?.rundown) {
    state.rundown = sc.rundown;
    if (typeof sc.rundown.enabled === 'boolean') state.rundownEnabled = sc.rundown.enabled;
  }
  if (typeof sc?.rundownEnabled === 'boolean') {
    state.rundownEnabled = sc.rundownEnabled;
  }
}

async function refreshAll(targetRoot = null) {
  const rootArg = targetRoot || state.selectedRoot || undefined;
  const sc = await callServerTool('portfolio_refresh', rootArg ? { root: rootArg } : {});
  if (sc) {
    applyPortfolioAndRundown(sc);
    state.notice = `Actualizado (${new Date().toLocaleTimeString()}).`;
    render();
  }
}

async function refreshRundown(date = null) {
  const sc = await callServerTool('rundown_refresh', {
    ...(date ? { date } : {}),
    ...(state.selectedRoot ? { root: state.selectedRoot } : {})
  });
  if (sc) {
    applyPortfolioAndRundown(sc);
    state.notice = '';
    render();
  }
}

async function loadProjectDetail(folder) {
  if (!folder) return;
  state.preflight = null;
  const sc = await callServerTool('portfolio_project_detail', {
    project: folder,
    ...(state.selectedRoot ? { root: state.selectedRoot } : {})
  });
  if (sc?.detail) {
    state.detail = sc.detail;
    const nonMain = sc.detail.worktrees.find((w) => w.branch !== sc.detail.rootBranch);
    if (!state.selectedBranch || !sc.detail.worktrees.some((w) => w.branch === state.selectedBranch)) {
      state.selectedBranch = nonMain?.branch || '';
    }
    render();
  }
}

async function loadReviewSnapshot(folder, branch = '') {
  if (!folder) return;
  const sc = await callServerTool('portfolio_review_gate', {
    project: folder,
    ...(branch ? { sourceBranch: branch } : {}),
    ...(state.selectedRoot ? { root: state.selectedRoot } : {})
  });
  if (sc?.snapshot) {
    state.snapshot = sc.snapshot;
    state.selectedBranch = sc.snapshot.sourceBranch;
    render();
  }
}

async function runPreflight(folder, laneOrBranch) {
  if (!folder) return;
  const sc = await callServerTool('portfolio_preflight', {
    project: folder,
    ...(laneOrBranch ? { laneOrBranch } : {}),
    ...(state.selectedRoot ? { root: state.selectedRoot } : {})
  });
  if (sc?.preflight) {
    state.preflight = sc.preflight;
    render();
  }
}

async function openFileInPane(uri) {
  if (!uri) return;
  try {
    const res = await app.request(
      { method: 'com.google.antigravity/toggle-aux-pane', params: { tabType: 'fileView', uri } },
      ToggleAuxPaneResultSchema
    );
    if (res?.isError) {
      state.notice = 'No se pudo abrir en panel auxiliar (vista global sin panel lateral).';
      render();
    }
  } catch {
    state.notice = 'Este cliente MCP no soporta apertura directa de archivos en panel auxiliar.';
    render();
  }
}

async function openExternalLink(url) {
  if (!state.caps.openLinks || !isSafeHttpUrl(url)) return;
  try {
    await app.openLink({ url });
  } catch {
    state.notice = `No se pudo abrir el enlace externo: ${url}`;
    render();
  }
}

async function sendTextMessage(text, mode = 'current', successLabel = 'Mensaje enviado.') {
  if (!state.caps.message) return;
  try {
    const params = {
      role: 'user',
      content: [{ type: 'text', text }],
      ...(mode === 'new' ? { _meta: { 'com.google.antigravity/message': { target: 'new' } } } : {})
    };
    const res = await app.sendMessage(params);
    state.notice = res?.isError ? 'El host rechazó el envío del mensaje.' : successLabel;
    render();
  } catch (err) {
    state.notice = `Error al enviar mensaje: ${err instanceof Error ? err.message : String(err)}`;
    render();
  }
}

function getTabs() {
  const count = state.portfolio?.projects?.length;
  const tabs = [];
  if (state.rundownEnabled) tabs.push({ id: 'rundown', label: 'Hoy' });
  tabs.push({ id: 'portfolio', label: count !== undefined ? `Portfolio (${count})` : 'Portfolio' });
  tabs.push({ id: 'worktrees', label: 'Worktrees y DAG' });
  tabs.push({ id: 'review', label: 'Pre-Merge' });
  return tabs;
}

function renderActivePanel() {
  if (state.activeTab === 'rundown' && state.rundownEnabled) {
    return renderRundownTab({
      rundown: state.rundown,
      portfolio: state.portfolio,
      caps: state.caps,
      busy: state.busy
    });
  }
  if (state.activeTab === 'worktrees') {
    return renderWorktreesTab({
      portfolio: state.portfolio,
      selectedProject: state.selectedProject,
      detail: state.detail,
      preflight: state.preflight,
      selectedCommitByProject: state.selectedCommitByProject,
      caps: state.caps
    });
  }
  if (state.activeTab === 'review') {
    return renderReviewTab({
      portfolio: state.portfolio,
      selectedProject: state.selectedProject,
      selectedBranch: state.selectedBranch,
      snapshot: state.snapshot,
      caps: state.caps
    });
  }
  return renderPortfolioTab({
    portfolio: state.portfolio,
    rundown: state.rundown,
    filter: state.filter,
    globalViewMode: state.globalViewMode,
    viewModeByProject: state.viewModeByProject,
    selectedCommitByProject: state.selectedCommitByProject,
    caps: state.caps
  });
}

function render() {
  if (!rootEl) return;
  if (state.error) {
    rootEl.innerHTML = `<main class="app-shell"><div class="status-banner" role="alert">${escapeHtml(state.error)}</div></main>`;
    return;
  }

  const roots = state.portfolio?.roots || [];
  const tabs = getTabs();
  if (!tabs.some((t) => t.id === state.activeTab)) {
    state.activeTab = tabs[0]?.id || 'portfolio';
  }
  const subtitle = state.portfolio?.workspaceLabel
    ? `${state.portfolio.workspaceLabel} · Solo lectura · Hoy, Portfolio SVG/DAG, Worktrees y Pre-Merge`
    : 'Solo lectura · Hoy, Portfolio SVG/DAG, Worktrees y Pre-Merge';

  rootEl.innerHTML = `
    <main class="app-shell">
      <header class="topbar">
        <div class="brand-group">
          <h1 class="brand-title">GitBranches</h1>
          <p class="brand-subtitle">${escapeHtml(subtitle)}</p>
        </div>
        <div class="controls">
          ${
            roots.length > 1
              ? `
                <select class="select-control" id="root-selector" aria-label="Workspace activo" ${state.busy ? 'disabled' : ''}>
                  ${roots
                    .map((r) => `<option value="${escapeHtml(r.path)}" ${r.path.toLowerCase() === (state.selectedRoot || '').toLowerCase() ? 'selected' : ''}>${escapeHtml(r.label)}</option>`)
                    .join('')}
                </select>
              `
              : ''
          }
          <button type="button" class="btn" id="btn-refresh" ${state.busy || !state.connected ? 'disabled' : ''}>
            ${state.busy ? 'Actualizando…' : 'Refrescar (0 tokens)'}
          </button>
        </div>
      </header>

      <div class="tablist" role="tablist" aria-label="Vistas de GitBranches">
        ${tabs
          .map(
            (t) => `
              <button
                type="button"
                role="tab"
                id="tab-${t.id}"
                data-tab="${t.id}"
                aria-selected="${state.activeTab === t.id}"
                tabindex="${state.activeTab === t.id ? 0 : -1}"
              >${escapeHtml(t.label)}</button>
            `
          )
          .join('')}
      </div>

      ${state.notice ? `<div class="status-banner" role="status">${escapeHtml(state.notice)}</div>` : ''}

      ${
        !state.portfolio
          ? '<div class="status-banner">Conectando con GitBranches MCP y leyendo topología Git en vivo…</div>'
          : `<div role="tabpanel" aria-labelledby="tab-${escapeHtml(state.activeTab)}">${renderActivePanel()}</div>`
      }
    </main>
  `;
}

rootEl?.addEventListener('click', (e) => {
  const tabBtn = e.target.closest('[data-tab]');
  if (tabBtn) {
    state.activeTab = tabBtn.getAttribute('data-tab');
    render();
    if (state.activeTab === 'worktrees' && state.selectedProject) {
      void loadProjectDetail(state.selectedProject);
    } else if (state.activeTab === 'review' && state.selectedProject) {
      void loadReviewSnapshot(state.selectedProject, state.selectedBranch);
    }
    return;
  }

  if (e.target.closest('#btn-refresh')) {
    void refreshAll();
    return;
  }

  const filterBtn = e.target.closest('[data-filter]');
  if (filterBtn) {
    state.filter = filterBtn.getAttribute('data-filter');
    render();
    return;
  }

  const globalViewBtn = e.target.closest('[data-global-view]');
  if (globalViewBtn) {
    state.globalViewMode = globalViewBtn.getAttribute('data-global-view');
    state.viewModeByProject.clear();
    render();
    return;
  }

  const projViewBtn = e.target.closest('[data-proj-view]');
  if (projViewBtn) {
    state.viewModeByProject.set(projViewBtn.getAttribute('data-proj-id'), projViewBtn.getAttribute('data-proj-view'));
    render();
    return;
  }

  const dagRow = e.target.closest('[data-dag-hash]');
  if (dagRow) {
    state.selectedCommitByProject.set(dagRow.getAttribute('data-dag-project'), dagRow.getAttribute('data-dag-hash'));
    render();
    return;
  }

  const inspectBtn = e.target.closest('[data-inspect-project]');
  if (inspectBtn) {
    state.selectedProject = inspectBtn.getAttribute('data-inspect-project');
    state.activeTab = 'worktrees';
    render();
    void loadProjectDetail(state.selectedProject);
    return;
  }

  const reviewBtn = e.target.closest('[data-review-project]');
  if (reviewBtn) {
    state.selectedProject = reviewBtn.getAttribute('data-review-project');
    state.selectedBranch = '';
    state.activeTab = 'review';
    render();
    void loadReviewSnapshot(state.selectedProject);
    return;
  }

  const reviewBranchBtn = e.target.closest('[data-review-branch]');
  if (reviewBranchBtn) {
    state.selectedBranch = reviewBranchBtn.getAttribute('data-review-branch');
    state.activeTab = 'review';
    render();
    void loadReviewSnapshot(state.selectedProject, state.selectedBranch);
    return;
  }

  const preflightBtn = e.target.closest('[data-preflight-lane]');
  if (preflightBtn) {
    void runPreflight(state.selectedProject, preflightBtn.getAttribute('data-preflight-lane'));
    return;
  }

  const fileBtn = e.target.closest('[data-open-file]');
  if (fileBtn) {
    void openFileInPane(fileBtn.getAttribute('data-open-file'));
    return;
  }

  const linkBtn = e.target.closest('[data-open-link]');
  if (linkBtn) {
    void openExternalLink(linkBtn.getAttribute('data-open-link'));
    return;
  }

  const actionBtn = e.target.closest('[data-action]');
  if (actionBtn) {
    const act = actionBtn.getAttribute('data-action');
    if (act === 'sync-rundown') {
      void sendTextMessage(
        buildRefreshPrompt(state.rundown),
        'current',
        'Solicitud enviada al agente. Cuando guarde el snapshot, pulsa "Refrescar (0 tokens)".'
      );
    } else if (act === 'attach-detail' && state.caps.updateModelContext && state.detail) {
      const d = state.detail;
      const text = [
        `[Contexto GitBranches — ${d.folder}]`,
        `Ruta: ${d.fullPath}`,
        `GitHub: ${d.remoteUrl || 'Repositorio local'}`,
        `Avance: ${d.progressPercent}% (${d.stageLabel})`,
        ...d.worktrees.map((w) => `- [${w.roleLabel || w.role}] ${w.branch}@${w.head} (+${w.ahead}/-${w.behind}, ${w.dirtyCount} dirty)`)
      ].join('\n');
      void app.updateModelContext({ content: [{ type: 'text', text }] }).then(() => {
        state.notice = `Contexto de ${d.folder} adjuntado al próximo mensaje.`;
        render();
      });
    } else if (act === 'attach-review' && state.caps.updateModelContext && state.snapshot) {
      void app.updateModelContext({ content: [{ type: 'text', text: state.snapshot.reviewPrompt }] }).then(() => {
        state.notice = `Paquete pre-merge de ${state.snapshot.projectFolder} adjuntado al próximo mensaje.`;
        render();
      });
    } else if (act === 'launch-review-current' && state.snapshot) {
      void sendTextMessage(
        state.snapshot.reviewPrompt,
        'current',
        `Revisión pre-merge enviada a la conversación activa para ${state.snapshot.projectFolder}.`
      );
    } else if (act === 'launch-review-new' && state.snapshot) {
      void sendTextMessage(
        state.snapshot.reviewPrompt,
        'new',
        `Revisión pre-merge lanzada en hilo nuevo para ${state.snapshot.projectFolder}.`
      );
    }
  }
});

rootEl?.addEventListener('change', (e) => {
  if (e.target.id === 'root-selector') {
    state.selectedRoot = e.target.value;
    void refreshAll(state.selectedRoot);
  } else if (e.target.id === 'rundown-date-select') {
    void refreshRundown(e.target.value);
  } else if (e.target.id === 'detail-project-select') {
    state.selectedProject = e.target.value;
    void loadProjectDetail(state.selectedProject);
  } else if (e.target.id === 'review-project-select') {
    state.selectedProject = e.target.value;
    state.selectedBranch = '';
    state.snapshot = null;
    void loadReviewSnapshot(state.selectedProject);
  } else if (e.target.id === 'review-branch-select') {
    state.selectedBranch = e.target.value;
    void loadReviewSnapshot(state.selectedProject, state.selectedBranch);
  }
});

rootEl?.addEventListener('keydown', (e) => {
  const dagRow = e.target.closest('[data-dag-hash]');
  if (dagRow && (e.key === 'Enter' || e.key === ' ')) {
    e.preventDefault();
    state.selectedCommitByProject.set(dagRow.getAttribute('data-dag-project'), dagRow.getAttribute('data-dag-hash'));
    render();
    return;
  }

  const tabBtn = e.target.closest('[role="tab"]');
  if (tabBtn && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
    const allTabs = Array.from(rootEl.querySelectorAll('[role="tab"]'));
    const idx = allTabs.indexOf(tabBtn);
    let next = idx;
    if (e.key === 'ArrowRight') next = (idx + 1) % allTabs.length;
    else if (e.key === 'ArrowLeft') next = (idx - 1 + allTabs.length) % allTabs.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = allTabs.length - 1;
    e.preventDefault();
    allTabs[next]?.click();
    allTabs[next]?.focus();
  }
});

// Register handlers BEFORE connect()
app.ontoolinput = (input) => {
  const args = input?.arguments || {};
  if (args.project) state.selectedProject = args.project;
  if (args.tab) state.activeTab = args.tab === 'detail' ? 'worktrees' : args.tab;
  if (args.viewMode) state.globalViewMode = args.viewMode;
  if (args.root) state.selectedRoot = args.root;
  render();
};

app.ontoolresult = (result) => {
  const sc = result?.structuredContent;
  if (sc?.portfolio || sc?.rundown) {
    applyPortfolioAndRundown(sc);
    const first = sc.initialProject || sc.portfolio?.projects?.[0]?.folder || '';
    state.selectedProject = sc.initialProject || state.selectedProject || first;
    if (sc.initialTab) state.activeTab = sc.initialTab;
    if (sc.initialViewMode) state.globalViewMode = sc.initialViewMode;
    render();
    if (state.activeTab === 'worktrees' && state.selectedProject) {
      void loadProjectDetail(state.selectedProject);
    } else if (state.activeTab === 'review' && state.selectedProject) {
      void loadReviewSnapshot(state.selectedProject);
    }
  }
};

app.onhostcontextchanged = (ctx) => syncHostTheme(ctx);

render();

try {
  await app.connect();
  state.connected = true;
  state.caps = app.getHostCapabilities() || {};
  syncHostTheme(app.getHostContext());
  render();
  if (!state.portfolio) {
    await refreshAll();
  }
} catch (err) {
  state.error = `Error de conexión MCP App: ${err instanceof Error ? err.message : String(err)}`;
  render();
}
