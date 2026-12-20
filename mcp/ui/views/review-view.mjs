/**
 * Tab 4 ("Pre-Merge"): branch diff stat against root branch, changed files,
 * configured reviewer status, and capability-gated review launch actions.
 */

import { escapeHtml } from '../../../src/ui/svg-graph.mjs';

export function renderReviewTab({
  portfolio,
  selectedProject,
  selectedBranch,
  snapshot,
  caps
}) {
  const folders = portfolio?.projects.map((p) => p.folder) || [];
  const branches = snapshot?.availableBranches || [];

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
                    (f) => `<option value="${escapeHtml(f)}" ${f === selectedProject ? 'selected' : ''}>${escapeHtml(f)}</option>`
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
                          (b) => `<option value="${escapeHtml(b)}" ${b === selectedBranch ? 'selected' : ''}>${escapeHtml(b)}</option>`
                        )
                        .join('')}
                    </select>
                  </label>
                `
                : ''
            }
          </div>

          ${
            snapshot
              ? `
                <div class="action-row">
                  ${caps?.updateModelContext ? `<button type="button" class="btn" data-action="attach-review">Adjuntar paquete</button>` : ''}
                  ${caps?.message ? `<button type="button" class="btn btn-primary" data-action="launch-review-current">Revisar aquí</button>` : ''}
                  ${caps?.message ? `<button type="button" class="btn" data-action="launch-review-new">Revisar en hilo nuevo</button>` : ''}
                </div>
              `
              : ''
          }
        </div>
      </div>

      ${!snapshot ? `<div class="status-banner">Preparando diff y revisores pre-merge en modo solo lectura…</div>` : `
        <div class="section-card">
          <div class="card-head">
            <h2 class="section-title">${escapeHtml(snapshot.projectFolder)}: ${escapeHtml(snapshot.sourceBranch)} → ${escapeHtml(snapshot.rootBranch)}</h2>
            <div class="badge-row">
              <span class="badge badge-info">+${snapshot.ahead} ahead / -${snapshot.behind} behind</span>
              <span class="badge ${snapshot.dirtyCount > 0 ? 'badge-warn' : 'badge-ok'}">${snapshot.dirtyCount} dirty</span>
              <span class="badge badge-neutral">${snapshot.changedFilesCount} archivo(s)</span>
            </div>
          </div>

          <pre class="diff-pre">${escapeHtml(snapshot.diffStat)}</pre>

          <div style="display:grid; gap:6px;">
            <strong style="font-size:12px;">Revisores configurados</strong>
            ${snapshot.recommendedReviewers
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
