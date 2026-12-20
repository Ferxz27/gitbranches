/**
 * Tab 2 ("Portfolio"): project grid with graphical SVG Worktree Lanes,
 * Interactive Commit DAG, compact list mode, and cross-context badges from
 * the daily Morning Rundown snapshot (matching GitHub PRs/issues).
 */

import {
  escapeHtml,
  renderBranchTopologySvg,
  renderBranchDagSvg
} from '../../../src/ui/svg-graph.mjs';

function isSafeHttpUrl(raw) {
  try {
    const u = new URL(String(raw || '').trim());
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

function countMatchingGithubItems(proj, githubItems) {
  if (!Array.isArray(githubItems) || githubItems.length === 0) return 0;
  const folderLower = String(proj.folder || '').toLowerCase();
  const shortLower = String(proj.shortName || '').toLowerCase();
  const remoteLower = String(proj.remoteUrl || '').toLowerCase();

  return githubItems.filter((item) => {
    const repo = String(item?.repo || '').toLowerCase();
    if (!repo) return false;
    const repoShort = repo.split('/').pop() || repo;
    return (
      repoShort === folderLower ||
      repoShort === shortLower ||
      (remoteLower && remoteLower.includes(repo))
    );
  }).length;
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

export function renderPortfolioTab({
  portfolio,
  rundown,
  filter,
  globalViewMode,
  viewModeByProject,
  selectedCommitByProject,
  caps
}) {
  const m = portfolio.metrics;
  const agents = portfolio.agents || [];
  const githubItems = rundown?.snapshot?.github || [];
  const filtered = portfolio.projects.filter((proj) => {
    if (filter === 'attention') return proj.needsAttention;
    if (filter === 'github') return proj.hasGithubRemote;
    if (filter === 'clean') return !proj.needsAttention;
    return true;
  });

  const attentionCount = portfolio.projects.filter((x) => x.needsAttention).length;

  return `
    <section aria-label="Resumen de repositorios y worktrees" style="display:grid; gap:12px;">
      <div class="metrics-strip">
        <div class="metric-box"><span class="metric-value">${m.totalProjects}</span><span class="metric-label">Proyectos</span></div>
        <div class="metric-box"><span class="metric-value">${m.totalBranches}</span><span class="metric-label">Ramas locales</span></div>
        <div class="metric-box"><span class="metric-value">${m.totalWorktrees}</span><span class="metric-label">Worktrees</span></div>
        <div class="metric-box"><span class="metric-value">${m.divergedProjects}</span><span class="metric-label">Divergentes</span></div>
        <div class="metric-box"><span class="metric-value">${m.dirtyProjects}</span><span class="metric-label">Cambios locales</span></div>
        <div class="metric-box"><span class="metric-value">${m.averageProgress}%</span><span class="metric-label">Avance promedio</span></div>
      </div>

      <div class="filter-bar">
        <div class="filter-group" role="group" aria-label="Filtros de proyectos">
          ${[
            ['all', `Todos (${portfolio.projects.length})`],
            ['attention', `Atención (${attentionCount})`],
            ['github', `GitHub (${m.githubConnected})`],
            ['clean', `Limpios (${m.cleanProjects})`]
          ]
            .map(
              ([id, label]) => `
                <button type="button" class="chip" data-filter="${id}" aria-pressed="${filter === id}">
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
                <button type="button" data-global-view="${mode}" aria-pressed="${globalViewMode === mode}">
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
            const mode = viewModeByProject.get(proj.id) || globalViewMode;
            const selectedHash =
              selectedCommitByProject.get(proj.id) || proj.git?.dag?.nodes?.[0]?.hash;
            const matchingPrs = countMatchingGithubItems(proj, githubItems);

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
                    ${matchingPrs > 0 ? `<span class="badge badge-info">${matchingPrs} PR/issue hoy</span>` : ''}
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
                  ${caps?.openLinks && isSafeHttpUrl(proj.remoteUrl) ? `<button type="button" class="btn" data-open-link="${escapeHtml(proj.remoteUrl)}">Repo</button>` : ''}
                </footer>
              </article>
            `;
          })
          .join('')}
      </div>
    </section>
  `;
}
