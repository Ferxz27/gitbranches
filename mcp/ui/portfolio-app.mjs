/**
 * GitBranches · Portfolio & Worktrees MCP App UI
 * Zero-React, single-file bundled with esbuild + `@modelcontextprotocol/ext-apps`.
 * Shares the exact SVG Worktree Lane Diagram and Interactive Commit DAG renderer
 * from `../../src/ui/svg-graph.mjs` for 100% visual parity with GitBranches Dashboard.
 */

import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables
} from '@modelcontextprotocol/ext-apps';
import { z } from 'zod';
import {
  escapeHtml,
  renderBranchTopologySvg,
  renderBranchDagSvg
} from '../../src/ui/svg-graph.mjs';

const ToggleAuxPaneResultSchema = z.object({ isError: z.boolean().optional() }).passthrough();

const state = {
  connected: false,
  busy: false,
  error: '',
  notice: '',
  portfolio: null,
  activeTab: 'portfolio', // 'portfolio' | 'detail' | 'review'
  filter: 'all',          // 'all' | 'attention' | 'github' | 'clean'
  globalViewMode: 'lanes', // 'lanes' | 'dag' | 'compact'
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

const app = new App({ name: 'GitBranches Portfolio', version: '1.0.0' }, {});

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

function getProjectViewMode(projectId) {
  return state.viewModeByProject.get(projectId) || state.globalViewMode;
}

function isSafeHttpUrl(raw) {
  try {
    const u = new URL(String(raw || '').trim());
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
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

async function refreshPortfolio(targetRoot = null) {
  const rootArg = targetRoot || state.selectedRoot || undefined;
  const sc = await callServerTool('portfolio_refresh', rootArg ? { root: rootArg } : {});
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
    state.notice = `Actualizado (${new Date(sc.portfolio.generatedAt).toLocaleTimeString()}).`;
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
      {
        method: 'com.google.antigravity/toggle-aux-pane',
        params: { tabType: 'fileView', uri }
      },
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

async function attachDetailToPrompt() {
  if (!state.caps.updateModelContext || !state.detail) return;
  const d = state.detail;
  const text = [
    `[Contexto GitBranches — ${d.folder}]`,
    `Ruta: ${d.fullPath}`,
    `GitHub: ${d.remoteUrl || 'Repositorio local'}`,
    `Avance: ${d.progressPercent}% (${d.stageLabel})`,
    ...d.worktrees.map(
      (w) => `- [${w.roleLabel || w.role}] ${w.branch}@${w.head} (+${w.ahead}/-${w.behind}, ${w.dirtyCount} dirty)`
    )
  ].join('\n');
  await app.updateModelContext({ content: [{ type: 'text', text }] });
  state.notice = `Contexto de ${d.folder} adjuntado al próximo mensaje.`;
  render();
}

async function attachReviewToPrompt() {
  if (!state.caps.updateModelContext || !state.snapshot) return;
  await app.updateModelContext({ content: [{ type: 'text', text: state.snapshot.reviewPrompt }] });
  state.notice = `Paquete de revisión pre-merge de ${state.snapshot.projectFolder} adjuntado al próximo mensaje.`;
  render();
}

async function launchReviewInChat(mode) {
  if (!state.caps.message || !state.snapshot) return;
  try {
    const params = {
      role: 'user',
      content: [{ type: 'text', text: state.snapshot.reviewPrompt }],
      ...(mode === 'new' ? { _meta: { 'com.google.antigravity/message': { target: 'new' } } } : {})
    };
    const res = await app.sendMessage(params);
    state.notice = res?.isError
      ? 'El host rechazó el envío del mensaje.'
      : mode === 'new'
        ? `Revisión pre-merge lanzada en conversación nueva para ${state.snapshot.projectFolder}.`
        : `Revisión pre-merge enviada a la conversación activa para ${state.snapshot.projectFolder}.`;
    render();
  } catch (err) {
    state.notice = `Error al lanzar revisión: ${err instanceof Error ? err.message : String(err)}`;
    render();
  }
}

function renderCompactLanesTable(p) {
  const mainT = p.git?.agentTrees?.main;
  const rows = [
    {
      label: mainT?.branch || p.rootBranch || 'main',
      head: mainT?.head || p.rootCommit || '—',
      branch: mainT?.branch || p.rootBranch || 'main',
      ahead: 0,
      behind: 0,
      dirtyCount: mainT?.dirtyCount || 0
    },
    ...(p.git?.agentLanes || []).map((l) => ({
      label: l.label,
      head: l.head || '—',
      branch: l.branch || '—',
      ahead: l.ahead || 0,
      behind: l.behind || 0,
      dirtyCount: l.dirtyCount || 0
    }))
  ];

  return `
    <div class="lane-table" aria-label="Resumen de carriles de ${escapeHtml(p.folder)}">
      ${rows
        .map((r) => {
          const stats = [
            r.ahead > 0 ? `+${r.ahead}` : '',
            r.behind > 0 ? `-${r.behind}` : '',
            r.dirtyCount > 0 ? `${r.dirtyCount}d` : '0d'
          ]
            .filter(Boolean)
            .join(' ');
          return `
            <div class="lane-row">
              <strong>${escapeHtml(r.label)}</strong>
              <span class="lane-branch" title="${escapeHtml(r.branch)}">${escapeHtml(r.head)} · ${escapeHtml(r.branch)}</span>
              <span class="mono">${escapeHtml(stats)}</span>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

function renderPortfolioTab() {
  const p = state.portfolio;
  const m = p.metrics;
  const agents = p.agents || [];
  const filtered = p.projects.filter((proj) => {
    if (state.filter === 'attention') return proj.needsAttention;
    if (state.filter === 'github') return proj.hasGithubRemote;
    if (state.filter === 'clean') return !proj.needsAttention;
    return true;
  });

  const attentionCount = p.projects.filter((x) => x.needsAttention).length;

  return `
    <section aria-label="Resumen de repositorios y worktrees" style="display:grid; gap:12px;">
      <div class="metrics-strip">
        <div class="metric-box">
          <span class="metric-value">${m.totalProjects}</span>
          <span class="metric-label">Proyectos</span>
        </div>
        <div class="metric-box">
          <span class="metric-value">${m.totalBranches}</span>
          <span class="metric-label">Ramas locales</span>
        </div>
        <div class="metric-box">
          <span class="metric-value">${m.totalWorktrees}</span>
          <span class="metric-label">Worktrees</span>
        </div>
        <div class="metric-box">
          <span class="metric-value">${m.divergedProjects}</span>
          <span class="metric-label">Divergentes</span>
        </div>
        <div class="metric-box">
          <span class="metric-value">${m.dirtyProjects}</span>
          <span class="metric-label">Cambios locales</span>
        </div>
        <div class="metric-box">
          <span class="metric-value">${m.averageProgress}%</span>
          <span class="metric-label">Avance promedio</span>
        </div>
      </div>

      <div class="filter-bar">
        <div class="filter-group" role="group" aria-label="Filtros de proyectos">
          ${[
            ['all', `Todos (${p.projects.length})`],
            ['attention', `Atención (${attentionCount})`],
            ['github', `GitHub (${m.githubConnected})`],
            ['clean', `Limpios (${m.cleanProjects})`]
          ]
            .map(
              ([id, label]) => `
                <button type="button" class="chip" data-filter="${id}" aria-pressed="${state.filter === id}">
                  ${escapeHtml(label)}
                </button>
              `
            )
            .join('')}
        </div>

        <div class="segmented" role="group" aria-label="Modo gráfico global">
          ${[
            ['lanes', 'Carriles SVG'],
            ['dag', 'Grafo DAG'],
            ['compact', 'Compacto']
          ]
            .map(
              ([mode, label]) => `
                <button type="button" data-global-view="${mode}" aria-pressed="${state.globalViewMode === mode}">
                  ${escapeHtml(label)}
                </button>
              `
            )
            .join('')}
        </div>
      </div>

      ${filtered.length === 0 ? `<div class="status-banner">No hay proyectos que coincidan con el filtro seleccionado.</div>` : ''}

      <div class="project-grid">
        ${filtered
          .map((proj) => {
            const mode = getProjectViewMode(proj.id);
            const selectedHash =
              state.selectedCommitByProject.get(proj.id) || proj.git?.dag?.nodes?.[0]?.hash;

            const graphHtml =
              mode === 'dag'
                ? renderBranchDagSvg(proj, {
                    agents,
                    selectedHash,
                    maxRows: 10,
                    compact: true,
                    showInspector: true
                  })
                : mode === 'lanes'
                  ? renderBranchTopologySvg(proj, { agents, showBranchChips: true })
                  : renderCompactLanesTable(proj);

            const statusBadge = proj.diverged
              ? '<span class="badge badge-danger">Divergente</span>'
              : proj.totalDirty > 0
                ? `<span class="badge badge-warn">${proj.totalDirty} dirty</span>`
                : '<span class="badge badge-ok">Alineado</span>';

            return `
              <article class="project-card">
                <header class="project-card-header">
                  <div>
                    <h2 class="project-name">${escapeHtml(proj.shortName || proj.folder)}</h2>
                    <div class="project-meta">
                      ${escapeHtml(proj.primaryAgent)}
                      ${proj.devPort ? ` · :${proj.devPort}` : ''}
                      · ${proj.git.worktrees.length} wt · ${proj.git.branches.length} ramas
                      ${proj.tasksTotal > 0 ? ` · Plan ${proj.tasksCompleted}/${proj.tasksTotal}` : ''}
                    </div>
                  </div>
                  <div class="badge-row">
                    <span class="badge ${proj.hasGithubRemote ? 'badge-info' : 'badge-neutral'}">
                      ${proj.hasGithubRemote ? 'GitHub' : 'Local'}
                    </span>
                    ${statusBadge}
                  </div>
                </header>

                <div class="progress-block">
                  <div class="progress-head">
                    <span class="progress-stage" title="${escapeHtml(proj.deploymentState || proj.stageLabel)}">
                      ${escapeHtml(proj.stageLabel || proj.deploymentState || 'Progreso')}
                    </span>
                    <strong class="mono">${proj.progressPercent}%</strong>
                  </div>
                  <progress class="progress-bar" value="${proj.progressPercent}" max="100" aria-label="Avance de ${escapeHtml(proj.folder)}"></progress>
                </div>

                <div class="filter-bar">
                  <span class="project-meta mono">HEAD ${escapeHtml(proj.rootBranch)}@${escapeHtml(proj.rootCommit || '—')}</span>
                  <div class="segmented" role="group" aria-label="Vista gráfica de ${escapeHtml(proj.folder)}">
                    <button type="button" data-proj-view="lanes" data-proj-id="${escapeHtml(proj.id)}" aria-pressed="${mode === 'lanes'}">Carriles</button>
                    <button type="button" data-proj-view="dag" data-proj-id="${escapeHtml(proj.id)}" aria-pressed="${mode === 'dag'}">DAG</button>
                    <button type="button" data-proj-view="compact" data-proj-id="${escapeHtml(proj.id)}" aria-pressed="${mode === 'compact'}">Lista</button>
                  </div>
                </div>

                ${graphHtml}

                ${proj.lastCommit ? `<div class="commit-line" title="${escapeHtml(proj.lastCommit)}">${escapeHtml(proj.lastCommit)}</div>` : ''}

                <footer class="card-footer">
                  <button type="button" class="btn" data-inspect-project="${escapeHtml(proj.folder)}">Worktrees &amp; DAG</button>
                  <button type="button" class="btn btn-primary" data-review-project="${escapeHtml(proj.folder)}">Pre-Merge</button>
                  ${proj.planFileUri ? `<button type="button" class="btn" data-open-file="${escapeHtml(proj.planFileUri)}">PLAN.md</button>` : ''}
                  ${state.caps.openLinks && isSafeHttpUrl(proj.remoteUrl) ? `<button type="button" class="btn" data-open-link="${escapeHtml(proj.remoteUrl)}">Repo</button>` : ''}
                </footer>
              </article>
            `;
          })
          .join('')}
      </div>
    </section>
  `;
}

function renderDetailTab() {
  const folders = state.portfolio?.projects.map((p) => p.folder) || [];
  const d = state.detail;
  const agents = state.portfolio?.agents || [];

  return `
    <section aria-label="Inspector de worktrees y grafo DAG" style="display:grid; gap:12px;">
      <div class="section-card">
        <div class="filter-bar">
          <label style="display:inline-flex; align-items:center; gap:8px; font-weight:600;">
            Proyecto:
            <select class="select-control" id="detail-project-select">
              ${folders
                .map(
                  (f) => `<option value="${escapeHtml(f)}" ${f === state.selectedProject ? 'selected' : ''}>${escapeHtml(f)}</option>`
                )
                .join('')}
            </select>
          </label>
          ${
            d
              ? `
                <div class="action-row">
                  ${d.planFileUri ? `<button type="button" class="btn" data-open-file="${escapeHtml(d.planFileUri)}">Abrir PLAN.md</button>` : ''}
                  ${state.caps.updateModelContext ? `<button type="button" class="btn btn-primary" data-action="attach-detail">Adjuntar al prompt</button>` : ''}
                </div>
              `
              : ''
          }
        </div>
        ${
          state.preflight
            ? `
              <div class="status-banner" role="status">
                <strong>${state.preflight.readyForDev ? 'Listo para desarrollo' : 'Atención en carril'}:</strong>
                ${escapeHtml(state.preflight.summary)}
              </div>
            `
            : ''
        }
      </div>

      ${!d ? `<div class="status-banner">Cargando worktrees y grafo DAG en modo solo lectura…</div>` : `
        <div class="section-card">
          <h2 class="section-title">Diagrama gráfico de carriles y worktrees</h2>
          ${renderBranchTopologySvg(d, { agents, showBranchChips: true })}
        </div>

        <div class="section-card">
          <h2 class="section-title">Grafo DAG interactivo de commits</h2>
          ${renderBranchDagSvg(d, {
            agents,
            selectedHash: state.selectedCommitByProject.get(d.id) || d.git?.dag?.nodes?.[0]?.hash,
            maxRows: 36,
            compact: false,
            showInspector: true
          })}
        </div>

        <div class="section-card">
          <h2 class="section-title">Worktrees activos y archivos modificados (${d.worktrees.length})</h2>
          <div style="display:grid; gap:8px;">
            ${d.worktrees
              .map(
                (wt) => `
                  <div class="worktree-card">
                    <div class="filter-bar">
                      <div>
                        <strong>[${escapeHtml(wt.roleLabel || wt.role)}]</strong>
                        <code class="mono">${escapeHtml(wt.branch)} @ ${escapeHtml(wt.head || '—')}</code>
                      </div>
                      <div class="badge-row">
                        ${wt.ahead > 0 ? `<span class="badge badge-info">+${wt.ahead} ahead</span>` : ''}
                        ${wt.behind > 0 ? `<span class="badge badge-danger">-${wt.behind} behind</span>` : ''}
                        <span class="badge ${wt.dirtyCount > 0 ? 'badge-warn' : 'badge-ok'}">${wt.dirtyCount} dirty</span>
                        <button type="button" class="btn" data-preflight-lane="${escapeHtml(wt.branch)}">Preflight</button>
                        ${wt.branch !== d.rootBranch ? `<button type="button" class="btn btn-primary" data-review-branch="${escapeHtml(wt.branch)}">Pre-Merge</button>` : ''}
                      </div>
                    </div>
                    <div class="commit-line" title="${escapeHtml(wt.path)}">${escapeHtml(wt.path)}</div>
                    ${
                      wt.dirtyFiles?.length > 0
                        ? `
                          <ul class="file-list" aria-label="Archivos modificados en ${escapeHtml(wt.branch)}">
                            ${wt.dirtyFiles
                              .map(
                                (file) => `
                                  <li>
                                    <button type="button" class="file-btn" data-open-file="${escapeHtml(file.fileUri)}">
                                      <span class="badge badge-neutral">${escapeHtml(file.status)}</span>
                                      <span>${escapeHtml(file.relPath)}</span>
                                    </button>
                                  </li>
                                `
                              )
                              .join('')}
                          </ul>
                        `
                        : ''
                    }
                  </div>
                `
              )
              .join('')}
          </div>
        </div>
      `}
    </section>
  `;
}

function renderReviewTab() {
  const folders = state.portfolio?.projects.map((p) => p.folder) || [];
  const snap = state.snapshot;
  const branches = snap?.availableBranches || [];

  return `
    <section aria-label="Compuerta de revisión pre-merge" style="display:grid; gap:12px;">
      <div class="section-card">
        <div class="filter-bar">
          <div class="action-row">
            <label style="display:inline-flex; align-items:center; gap:6px; font-weight:600;">
              Proyecto:
              <select class="select-control" id="review-project-select">
                ${folders
                  .map(
                    (f) => `<option value="${escapeHtml(f)}" ${f === state.selectedProject ? 'selected' : ''}>${escapeHtml(f)}</option>`
                  )
                  .join('')}
              </select>
            </label>
            ${
              branches.length > 0
                ? `
                  <label style="display:inline-flex; align-items:center; gap:6px; font-weight:600;">
                    Rama:
                    <select class="select-control" id="review-branch-select">
                      ${branches
                        .map(
                          (b) => `<option value="${escapeHtml(b)}" ${b === state.selectedBranch ? 'selected' : ''}>${escapeHtml(b)}</option>`
                        )
                        .join('')}
                    </select>
                  </label>
                `
                : ''
            }
          </div>

          ${
            snap
              ? `
                <div class="action-row">
                  ${state.caps.updateModelContext ? `<button type="button" class="btn" data-action="attach-review">Adjuntar paquete</button>` : ''}
                  ${state.caps.message ? `<button type="button" class="btn btn-primary" data-action="launch-review-current">Revisar aquí</button>` : ''}
                  ${state.caps.message ? `<button type="button" class="btn" data-action="launch-review-new">Revisar en hilo nuevo</button>` : ''}
                </div>
              `
              : ''
          }
        </div>
      </div>

      ${!snap ? `<div class="status-banner">Preparando diff y revisores pre-merge en modo solo lectura…</div>` : `
        <div class="section-card">
          <div class="card-head">
            <h2 class="section-title">${escapeHtml(snap.projectFolder)}: ${escapeHtml(snap.sourceBranch)} → ${escapeHtml(snap.rootBranch)}</h2>
            <div class="badge-row">
              <span class="badge badge-info">+${snap.ahead} ahead / -${snap.behind} behind</span>
              <span class="badge ${snap.dirtyCount > 0 ? 'badge-warn' : 'badge-ok'}">${snap.dirtyCount} dirty</span>
              <span class="badge badge-neutral">${snap.changedFilesCount} archivo(s)</span>
            </div>
          </div>

          <pre class="diff-pre">${escapeHtml(snap.diffStat)}</pre>

          <div style="display:grid; gap:6px;">
            <strong style="font-size:12px;">Revisores configurados</strong>
            ${snap.recommendedReviewers
              .map(
                (r) => `
                  <div class="reviewer-card">
                    <div class="card-head">
                      <strong>${escapeHtml(r.name)}</strong>
                      <span class="badge ${r.installed ? 'badge-ok' : 'badge-neutral'}">${r.installed ? 'Disponible' : 'Opcional'}</span>
                    </div>
                    <div class="item-meta">${escapeHtml(r.scope)}</div>
                  </div>
                `
              )
              .join('')}
          </div>
        </div>
      `}
    </section>
  `;
}

function render() {
  if (!rootEl) return;
  if (state.error) {
    rootEl.innerHTML = `<main class="app-shell"><div class="status-banner" role="alert">${escapeHtml(state.error)}</div></main>`;
    return;
  }

  const roots = state.portfolio?.roots || [];
  const subtitle = state.portfolio?.workspaceLabel
    ? `${state.portfolio.workspaceLabel} · Solo lectura · Worktrees SVG, Grafo DAG y Compuerta Pre-Merge`
    : 'Solo lectura · Worktrees SVG, Grafo DAG interactivo y Compuerta Pre-Merge';

  const tabs = [
    { id: 'portfolio', label: state.portfolio ? `Portfolio (${state.portfolio.projects.length})` : 'Portfolio' },
    { id: 'detail', label: 'Worktrees y DAG' },
    { id: 'review', label: 'Compuerta Pre-Merge' }
  ];

  rootEl.innerHTML = `
    <main class="app-shell">
      <header class="topbar">
        <div class="brand-group">
          <h1 class="brand-title">GitBranches · Portfolio &amp; Worktrees</h1>
          <p class="brand-subtitle">${escapeHtml(subtitle)}</p>
        </div>
        <div class="controls">
          ${
            roots.length > 1
              ? `
                <select class="select-control" id="root-selector" aria-label="Workspace activo" ${state.busy ? 'disabled' : ''}>
                  ${roots
                    .map(
                      (r) => `<option value="${escapeHtml(r.path)}" ${r.path.toLowerCase() === (state.selectedRoot || '').toLowerCase() ? 'selected' : ''}>${escapeHtml(r.label)}</option>`
                    )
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

      <div class="tablist" role="tablist" aria-label="Vistas de GitBranches Portfolio">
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
          : `
            <div role="tabpanel" aria-labelledby="tab-portfolio" ${state.activeTab !== 'portfolio' ? 'hidden' : ''}>
              ${state.activeTab === 'portfolio' ? renderPortfolioTab() : ''}
            </div>
            <div role="tabpanel" aria-labelledby="tab-detail" ${state.activeTab !== 'detail' ? 'hidden' : ''}>
              ${state.activeTab === 'detail' ? renderDetailTab() : ''}
            </div>
            <div role="tabpanel" aria-labelledby="tab-review" ${state.activeTab !== 'review' ? 'hidden' : ''}>
              ${state.activeTab === 'review' ? renderReviewTab() : ''}
            </div>
          `
      }
    </main>
  `;
}

// Delegated event listeners
rootEl?.addEventListener('click', (e) => {
  const tabBtn = e.target.closest('[data-tab]');
  if (tabBtn) {
    const nextTab = tabBtn.getAttribute('data-tab');
    state.activeTab = nextTab;
    render();
    if (nextTab === 'detail' && state.selectedProject) {
      void loadProjectDetail(state.selectedProject);
    } else if (nextTab === 'review' && state.selectedProject) {
      void loadReviewSnapshot(state.selectedProject, state.selectedBranch);
    }
    return;
  }

  if (e.target.closest('#btn-refresh')) {
    void refreshPortfolio();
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
    state.viewModeByProject.set(
      projViewBtn.getAttribute('data-proj-id'),
      projViewBtn.getAttribute('data-proj-view')
    );
    render();
    return;
  }

  const dagRow = e.target.closest('[data-dag-hash]');
  if (dagRow) {
    const pid = dagRow.getAttribute('data-dag-project');
    const hash = dagRow.getAttribute('data-dag-hash');
    state.selectedCommitByProject.set(pid, hash);
    render();
    return;
  }

  const inspectBtn = e.target.closest('[data-inspect-project]');
  if (inspectBtn) {
    state.selectedProject = inspectBtn.getAttribute('data-inspect-project');
    state.activeTab = 'detail';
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
    if (act === 'attach-detail') void attachDetailToPrompt();
    else if (act === 'attach-review') void attachReviewToPrompt();
    else if (act === 'launch-review-current') void launchReviewInChat('current');
    else if (act === 'launch-review-new') void launchReviewInChat('new');
  }
});

rootEl?.addEventListener('change', (e) => {
  if (e.target.id === 'root-selector') {
    state.selectedRoot = e.target.value;
    void refreshPortfolio(state.selectedRoot);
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
    state.selectedCommitByProject.set(
      dagRow.getAttribute('data-dag-project'),
      dagRow.getAttribute('data-dag-hash')
    );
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
    const target = allTabs[next];
    if (target) {
      target.click();
      target.focus();
    }
  }
});

// Register MCP App handlers BEFORE connect() so no notification is missed
app.ontoolinput = (input) => {
  const args = input?.arguments || {};
  if (args.project) state.selectedProject = args.project;
  if (args.tab) state.activeTab = args.tab;
  if (args.viewMode) state.globalViewMode = args.viewMode;
  if (args.root) state.selectedRoot = args.root;
  render();
};

app.ontoolresult = (result) => {
  const sc = result?.structuredContent;
  if (sc?.portfolio) {
    state.portfolio = sc.portfolio;
    state.selectedRoot = sc.portfolio.activeRoot || state.selectedRoot;
    const first = sc.initialProject || sc.portfolio.projects[0]?.folder || '';
    state.selectedProject = sc.initialProject || state.selectedProject || first;
    if (sc.initialTab) state.activeTab = sc.initialTab;
    if (sc.initialViewMode) state.globalViewMode = sc.initialViewMode;
    render();
    if (state.activeTab === 'detail' && state.selectedProject) {
      void loadProjectDetail(state.selectedProject);
    } else if (state.activeTab === 'review' && state.selectedProject) {
      void loadReviewSnapshot(state.selectedProject);
    }
  }
};

app.onhostcontextchanged = (ctx) => {
  syncHostTheme(ctx);
};

render();

try {
  await app.connect();
  state.connected = true;
  state.caps = app.getHostCapabilities() || {};
  syncHostTheme(app.getHostContext());
  render();
  if (!state.portfolio) {
    await refreshPortfolio();
  }
} catch (err) {
  state.error = `Error de conexión MCP App: ${err instanceof Error ? err.message : String(err)}`;
  render();
}
