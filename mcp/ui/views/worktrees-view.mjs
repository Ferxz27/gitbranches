/**
 * Tab 3 ("Worktrees y DAG"): deep inspector with full-size SVG Worktree Lane
 * diagram, 36-commit interactive DAG, worktrees with clickable dirty files,
 * and read-only preflight check per branch/lane.
 */

import {
  escapeHtml,
  renderBranchTopologySvg,
  renderBranchDagSvg
} from '../../../src/ui/svg-graph.mjs';

export function renderWorktreesTab({
  portfolio,
  selectedProject,
  detail,
  preflight,
  selectedCommitByProject,
  caps
}) {
  const folders = portfolio?.projects.map((p) => p.folder) || [];
  const agents = portfolio?.agents || [];

  return `
    <section aria-label="Inspector de worktrees y grafo DAG" style="display:grid; gap:12px;">
      <div class="section-card">
        <div class="filter-bar">
          <label style="display:inline-flex; align-items:center; gap:8px; font-weight:600;">
            Proyecto:
            <select class="select-control" id="detail-project-select">
              ${folders
                .map(
                  (f) => `<option value="${escapeHtml(f)}" ${f === selectedProject ? 'selected' : ''}>${escapeHtml(f)}</option>`
                )
                .join('')}
            </select>
          </label>
          ${
            detail
              ? `
                <div class="action-row">
                  ${detail.planFileUri ? `<button type="button" class="btn" data-open-file="${escapeHtml(detail.planFileUri)}">Abrir PLAN.md</button>` : ''}
                  ${caps?.updateModelContext ? `<button type="button" class="btn btn-primary" data-action="attach-detail">Adjuntar al prompt</button>` : ''}
                </div>
              `
              : ''
          }
        </div>
        ${
          preflight
            ? `
              <div class="status-banner" role="status">
                <strong>${preflight.readyForDev ? 'Listo para desarrollo' : 'Atención en carril'}:</strong>
                ${escapeHtml(preflight.summary)}
              </div>
            `
            : ''
        }
      </div>

      ${!detail ? `<div class="status-banner">Cargando worktrees y grafo DAG en modo solo lectura…</div>` : `
        <div class="section-card">
          <h2 class="section-title">Diagrama gráfico de carriles y worktrees</h2>
          ${renderBranchTopologySvg(detail, { agents, showBranchChips: true })}
        </div>

        <div class="section-card">
          <h2 class="section-title">Grafo DAG interactivo de commits</h2>
          ${renderBranchDagSvg(detail, {
            agents,
            selectedHash: selectedCommitByProject.get(detail.id) || detail.git?.dag?.nodes?.[0]?.hash,
            maxRows: 36,
            compact: false,
            showInspector: true
          })}
        </div>

        <div class="section-card">
          <h2 class="section-title">Worktrees activos y archivos modificados (${detail.worktrees.length})</h2>
          <div style="display:grid; gap:8px;">
            ${detail.worktrees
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
                        ${wt.branch !== detail.rootBranch ? `<button type="button" class="btn btn-primary" data-review-branch="${escapeHtml(wt.branch)}">Pre-Merge</button>` : ''}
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
