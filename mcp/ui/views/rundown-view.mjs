/**
 * Tab 1 ("Hoy"): Morning Rundown + actionable live portfolio blockers.
 * Every repository / Git blocker row jumps directly to "Worktrees y DAG" or "Pre-Merge".
 */

import { escapeHtml } from '../../../src/ui/svg-graph.mjs';

function isSafeHttpUrl(raw) {
  try {
    const u = new URL(String(raw || '').trim());
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

function renderLinkBtn(url, canOpenLinks, label = 'Abrir') {
  if (!canOpenLinks || !isSafeHttpUrl(url)) return '';
  return `<button type="button" class="btn" data-open-link="${escapeHtml(url)}">${escapeHtml(label)}</button>`;
}

function matchProjectFolder(blockerTitle, projects) {
  if (!blockerTitle || !Array.isArray(projects)) return '';
  const lower = String(blockerTitle).toLowerCase();
  const match = projects.find((p) => {
    const folder = String(p.folder || '').toLowerCase();
    const shortName = String(p.shortName || '').toLowerCase();
    return (folder && lower.startsWith(`${folder}:`)) || (shortName && lower.startsWith(`${shortName}:`));
  });
  return match?.folder || '';
}

export function renderRundownTab({ rundown, portfolio, caps, busy }) {
  const r = rundown || {};
  const snap = r.snapshot || null;
  const projects = portfolio?.projects || [];
  const m = portfolio?.metrics || null;
  const liveBlockers = r.liveBlockers || [];
  const allBlockers = [...liveBlockers, ...(snap?.blockers || [])];
  const urgentEmails = (snap?.emails || []).filter((e) => e.urgent).length;
  const selectedDate = r.selectedDate || '';
  const canOpenLinks = Boolean(caps?.openLinks);

  const controlsBar = `
    <div class="filter-bar">
      <span class="project-meta">
        ${
          snap
            ? `Snapshot <strong class="mono">${escapeHtml(snap.date)}</strong> (${escapeHtml(r.timezone || 'UTC')}) · Portfolio en vivo`
            : `Hoy <strong class="mono">${escapeHtml(r.today || '')}</strong> (${escapeHtml(r.timezone || 'UTC')}) · Sin snapshot diario aún`
        }
      </span>
      <div class="controls">
        ${
          r.availableDates?.length > 0
            ? `
              <select class="select-control" id="rundown-date-select" aria-label="Fecha del snapshot" ${busy ? 'disabled' : ''}>
                ${r.availableDates
                  .map((d) => `<option value="${escapeHtml(d)}" ${d === selectedDate ? 'selected' : ''}>${escapeHtml(d)}</option>`)
                  .join('')}
              </select>
            `
            : ''
        }
        ${
          caps?.message
            ? `<button type="button" class="btn btn-primary" data-action="sync-rundown" ${busy ? 'disabled' : ''}>Actualizar fuentes</button>`
            : ''
        }
      </div>
    </div>
  `;

  const kpiStrip = `
    <div class="metrics-strip">
      <div class="metric-box">
        <span class="metric-value">${m ? m.totalProjects : '—'}</span>
        <span class="metric-label">Proyectos</span>
      </div>
      <div class="metric-box">
        <span class="metric-value">${m ? m.totalWorktrees : '—'}</span>
        <span class="metric-label">Worktrees Git</span>
      </div>
      <div class="metric-box">
        <span class="metric-value">${allBlockers.length}</span>
        <span class="metric-label">Bloqueos activos</span>
      </div>
      <div class="metric-box">
        <span class="metric-value">${snap ? snap.agenda.length : 0}</span>
        <span class="metric-label">Eventos hoy</span>
      </div>
      <div class="metric-box">
        <span class="metric-value">${urgentEmails}</span>
        <span class="metric-label">Correos urgentes</span>
      </div>
      <div class="metric-box">
        <span class="metric-value">${snap ? snap.github.length : 0}</span>
        <span class="metric-label">GitHub PRs / Issues</span>
      </div>
    </div>
  `;

  const execCard =
    snap?.nextAction || snap?.summary || r.diff
      ? `
        <section class="section-card card-full" aria-labelledby="exec-heading">
          <div class="card-head">
            <h2 class="section-title" id="exec-heading">Resumen ejecutivo y foco del día</h2>
            ${r.diff ? `<span class="badge badge-info">Comparado vs ${escapeHtml(r.diff.previousDate)}</span>` : ''}
          </div>
          ${
            snap?.nextAction?.title
              ? `
                <div class="next-action">
                  <span class="next-action-label">Siguiente tarea recomendada</span>
                  <span class="item-title">${escapeHtml(snap.nextAction.title)}</span>
                  ${snap.nextAction.reason ? `<span class="item-meta">${escapeHtml(snap.nextAction.reason)}</span>` : ''}
                  ${
                    snap.nextAction.project
                      ? `
                        <div class="action-row" style="margin-block-start:4px;">
                          <button type="button" class="btn" data-inspect-project="${escapeHtml(snap.nextAction.project)}">Ver Worktrees &amp; DAG</button>
                          <button type="button" class="btn btn-primary" data-review-project="${escapeHtml(snap.nextAction.project)}">Pre-Merge</button>
                        </div>
                      `
                      : ''
                  }
                </div>
              `
              : ''
          }
          ${snap?.summary ? `<p style="margin:0;">${escapeHtml(snap.summary)}</p>` : ''}
          ${
            r.diff && (r.diff.newBlockers.length > 0 || r.diff.resolvedBlockers.length > 0)
              ? `
                <div class="item-meta">
                  ${r.diff.newBlockers.length > 0 ? `<div>Nuevos bloqueos: ${escapeHtml(r.diff.newBlockers.join(', '))}</div>` : ''}
                  ${r.diff.resolvedBlockers.length > 0 ? `<div>Resueltos: ${escapeHtml(r.diff.resolvedBlockers.join(', '))}</div>` : ''}
                </div>
              `
              : ''
          }
        </section>
      `
      : '';

  const portfolioCard = `
    <article class="section-card">
      <div class="card-head">
        <h2 class="section-title">Salud en vivo del Portfolio (${projects.length})</h2>
        ${m ? `<span class="badge badge-info">Avance ${m.averageProgress}%</span>` : ''}
      </div>
      ${
        projects.length === 0
          ? '<p class="empty-state">Sin repositorios detectados en la carpeta activa.</p>'
          : `
            <ul class="item-list">
              ${projects
                .map((p) => {
                  const statusBadge = p.diverged
                    ? '<span class="badge badge-danger">Divergente</span>'
                    : p.totalDirty > 0
                      ? `<span class="badge badge-warn">${p.totalDirty} dirty</span>`
                      : '<span class="badge badge-ok">Limpio</span>';
                  return `
                    <li class="item-row" style="flex-wrap:wrap;">
                      <div style="min-inline-size:160px; flex:1;">
                        <div class="item-title">${escapeHtml(p.shortName || p.folder)}</div>
                        <div class="item-meta mono">
                          ${escapeHtml(p.rootBranch)}@${escapeHtml(p.rootCommit || '—')} · ${p.git?.worktrees?.length || 0} wt · ${p.progressPercent}%
                        </div>
                      </div>
                      <div class="badge-row">
                        ${statusBadge}
                        <button type="button" class="btn" data-inspect-project="${escapeHtml(p.folder)}">DAG</button>
                        <button type="button" class="btn btn-primary" data-review-project="${escapeHtml(p.folder)}">Pre-Merge</button>
                      </div>
                    </li>
                  `;
                })
                .join('')}
            </ul>
          `
      }
    </article>
  `;

  const blockersCard = `
    <article class="section-card">
      <div class="card-head">
        <h2 class="section-title">Bloqueos y atención requerida (${allBlockers.length})</h2>
      </div>
      ${
        allBlockers.length === 0
          ? '<p class="empty-state">Sin bloqueos activos reportados hoy.</p>'
          : `
            <ul class="item-list">
              ${allBlockers
                .map((b) => {
                  const sevClass = b.severity === 'high' ? 'badge-danger' : b.severity === 'medium' ? 'badge-warn' : 'badge-neutral';
                  const folder = matchProjectFolder(b.title, projects);
                  return `
                    <li class="item-row" style="flex-wrap:wrap;">
                      <div style="min-inline-size:160px; flex:1;">
                        <div class="item-title">${escapeHtml(b.title)}</div>
                        ${b.detail ? `<div class="item-meta">${escapeHtml(b.detail)}</div>` : ''}
                      </div>
                      <div class="badge-row">
                        <span class="badge ${sevClass}">${escapeHtml(b.source || 'info')}</span>
                        ${folder ? `<button type="button" class="btn" data-inspect-project="${escapeHtml(folder)}">Worktrees &amp; DAG</button>` : ''}
                        ${folder ? `<button type="button" class="btn btn-primary" data-review-project="${escapeHtml(folder)}">Pre-Merge</button>` : ''}
                        ${renderLinkBtn(b.url, canOpenLinks)}
                      </div>
                    </li>
                  `;
                })
                .join('')}
            </ul>
          `
      }
    </article>
  `;

  const agendaCard = `
    <article class="section-card">
      <div class="card-head"><h2 class="section-title">Agenda del día (${snap?.agenda?.length || 0})</h2></div>
      ${
        !snap?.agenda?.length
          ? '<p class="empty-state">Sin eventos registrados en el snapshot.</p>'
          : `
            <ul class="item-list">
              ${snap.agenda
                .map(
                  (ev) => `
                    <li class="item-row">
                      <div>
                        <div class="item-title">${escapeHtml(ev.title)}</div>
                        <div class="item-meta mono">
                          ${escapeHtml(ev.start)}${ev.end ? ` – ${escapeHtml(ev.end)}` : ''}
                          ${ev.location ? ` · ${escapeHtml(ev.location)}` : ''}
                        </div>
                      </div>
                      <div class="badge-row">
                        ${ev.clash ? '<span class="badge badge-danger">Conflicto</span>' : ''}
                        ${renderLinkBtn(ev.url, canOpenLinks)}
                      </div>
                    </li>
                  `
                )
                .join('')}
            </ul>
          `
      }
    </article>
  `;

  const emailsCard = `
    <article class="section-card">
      <div class="card-head"><h2 class="section-title">Correos prioritarios (${snap?.emails?.length || 0})</h2></div>
      ${
        !snap?.emails?.length
          ? '<p class="empty-state">Sin correos urgentes en el snapshot.</p>'
          : `
            <ul class="item-list">
              ${snap.emails
                .map(
                  (em) => `
                    <li class="item-row">
                      <div style="min-inline-size:0; flex:1;">
                        <div class="item-title">${escapeHtml(em.subject)}</div>
                        <div class="item-meta">${escapeHtml(em.from)}${em.receivedAt ? ` · ${escapeHtml(em.receivedAt)}` : ''}</div>
                        ${em.snippet ? `<div class="item-meta">${escapeHtml(em.snippet)}</div>` : ''}
                      </div>
                      <div class="badge-row">
                        ${em.urgent ? '<span class="badge badge-warn">Urgente</span>' : ''}
                        ${renderLinkBtn(em.url, canOpenLinks)}
                      </div>
                    </li>
                  `
                )
                .join('')}
            </ul>
          `
      }
    </article>
  `;

  const githubCard = `
    <article class="section-card">
      <div class="card-head"><h2 class="section-title">GitHub PRs e Issues (${snap?.github?.length || 0})</h2></div>
      ${
        !snap?.github?.length
          ? '<p class="empty-state">Sin PRs o issues registrados en el snapshot.</p>'
          : `
            <ul class="item-list">
              ${snap.github
                .map(
                  (g) => `
                    <li class="item-row">
                      <div style="min-inline-size:0; flex:1;">
                        <div class="item-title">${escapeHtml(g.title)}</div>
                        <div class="item-meta mono">${escapeHtml(g.repo)} #${g.number} · ${escapeHtml(g.kind.toUpperCase())} · ${escapeHtml(g.state)}</div>
                      </div>
                      <div class="badge-row">
                        ${g.critical ? '<span class="badge badge-danger">Crítico</span>' : ''}
                        ${renderLinkBtn(g.url, canOpenLinks)}
                      </div>
                    </li>
                  `
                )
                .join('')}
            </ul>
          `
      }
    </article>
  `;

  const notionCard = `
    <article class="section-card">
      <div class="card-head"><h2 class="section-title">Notion y notas (${snap?.notion?.length || 0})</h2></div>
      ${
        !snap?.notion?.length
          ? '<p class="empty-state">Sin elementos de Notion en el snapshot.</p>'
          : `
            <ul class="item-list">
              ${snap.notion
                .map(
                  (n) => `
                    <li class="item-row">
                      <div style="min-inline-size:0; flex:1;">
                        <div class="item-title">${escapeHtml(n.title)}</div>
                        <div class="item-meta">${[n.status, n.due ? `Vence: ${n.due}` : ''].filter(Boolean).map(escapeHtml).join(' · ')}</div>
                      </div>
                      ${renderLinkBtn(n.url, canOpenLinks)}
                    </li>
                  `
                )
                .join('')}
            </ul>
          `
      }
    </article>
  `;

  return `
    <section aria-label="Resumen diario Morning Rundown" style="display:grid; gap:12px;">
      ${controlsBar}
      ${kpiStrip}
      <div class="rundown-grid">
        ${execCard}
        ${portfolioCard}
        ${blockersCard}
        ${agendaCard}
        ${emailsCard}
        ${githubCard}
        ${notionCard}
      </div>
    </section>
  `;
}
