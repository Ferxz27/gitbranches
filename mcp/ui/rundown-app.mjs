/**
 * GitBranches · Morning Rundown MCP App UI
 * Zero-React, single-file bundled with esbuild + `@modelcontextprotocol/ext-apps`.
 * Combines live GitBranches repository/worktree health with daily persisted
 * snapshots (blockers, agenda, urgent emails, GitHub PRs/issues, Notion, next action).
 */

import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables
} from '@modelcontextprotocol/ext-apps';
import { escapeHtml } from '../../src/ui/svg-graph.mjs';

const state = {
  connected: false,
  busy: false,
  error: '',
  notice: '',
  payload: null,
  caps: {}
};

const rootEl = document.getElementById('app');
const app = new App({ name: 'GitBranches Morning Rundown', version: '1.0.0' }, {});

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

function buildRefreshPrompt(payload) {
  const sources = Array.isArray(payload?.sources) && payload.sources.length > 0
    ? payload.sources.join(', ')
    : 'github, notion, gmail, calendar';
  const label = payload?.workspaceLabel ? ` (${payload.workspaceLabel})` : '';
  return `Ejecuta el resumen matutino${label} en modo solo lectura consultando la cartera de repositorios con open_portfolio y las fuentes conectadas (${sources}), y guarda el resultado estructurado llamando a save_rundown_snapshot para actualizar el dashboard Morning Rundown.`;
}

async function handleRefresh(date = null) {
  state.busy = true;
  state.notice = '';
  render();
  try {
    const res = await app.callServerTool({
      name: 'rundown_refresh',
      arguments: date ? { date } : {}
    });
    if (res?.structuredContent) {
      state.payload = res.structuredContent;
    }
  } catch (err) {
    state.notice = `No se pudo recargar: ${err instanceof Error ? err.message : String(err)}`;
  } finally {
    state.busy = false;
    render();
  }
}

async function handleTriggerSync() {
  if (!state.caps.message) return;
  state.busy = true;
  render();
  try {
    await app.sendMessage({
      role: 'user',
      content: [{ type: 'text', text: buildRefreshPrompt(state.payload) }]
    });
    state.notice = 'Solicitud enviada al agente. Cuando guarde el snapshot, pulsa "Recargar".';
  } catch (err) {
    state.notice = `No se pudo enviar al agente: ${err instanceof Error ? err.message : String(err)}`;
  } finally {
    state.busy = false;
    render();
  }
}

async function handleOpenLink(url) {
  if (!state.caps.openLinks || !isSafeHttpUrl(url)) return;
  try {
    await app.openLink({ url });
  } catch {
    state.notice = `No se pudo abrir el enlace: ${url}`;
    render();
  }
}

function renderLinkButton(url, label = 'Abrir') {
  if (!state.caps.openLinks || !isSafeHttpUrl(url)) return '';
  return `<button type="button" class="btn" data-open-link="${escapeHtml(url)}">${escapeHtml(label)}</button>`;
}

function renderKpiStrip(payload) {
  const m = payload.livePortfolio?.metrics;
  const snap = payload.snapshot;
  const totalBlockers = (payload.liveBlockers?.length || 0) + (snap?.blockers?.length || 0);
  const urgentEmails = (snap?.emails || []).filter((e) => e.urgent).length;

  return `
    <div class="metrics-strip">
      <div class="metric-box">
        <span class="metric-value">${m ? m.totalProjects : '—'}</span>
        <span class="metric-label">Proyectos activos</span>
      </div>
      <div class="metric-box">
        <span class="metric-value">${m ? m.totalWorktrees : '—'}</span>
        <span class="metric-label">Worktrees Git</span>
      </div>
      <div class="metric-box">
        <span class="metric-value">${totalBlockers}</span>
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
}

function renderPortfolioAndBlockers(payload) {
  const projects = payload.livePortfolio?.projects || [];
  const allBlockers = [
    ...(payload.liveBlockers || []),
    ...(payload.snapshot?.blockers || [])
  ];

  return `
    <article class="section-card">
      <div class="card-head">
        <h2 class="section-title">Salud en vivo del Portfolio (${projects.length})</h2>
        ${
          payload.livePortfolio?.metrics
            ? `<span class="badge badge-info">Avance ${payload.livePortfolio.metrics.averageProgress}%</span>`
            : ''
        }
      </div>
      ${
        payload.portfolioError
          ? `<div class="status-banner" role="alert">${escapeHtml(payload.portfolioError)}</div>`
          : projects.length === 0
            ? '<p class="empty-state">Sin repositorios detectados en la carpeta configurada.</p>'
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
                      <li class="item-row">
                        <div style="min-inline-size:0; flex:1;">
                          <div class="item-title">${escapeHtml(p.shortName || p.folder)}</div>
                          <div class="item-meta mono">
                            ${escapeHtml(p.rootBranch)}@${escapeHtml(p.rootCommit || '—')} · ${p.git?.worktrees?.length || 0} wt · ${p.progressPercent}%
                          </div>
                        </div>
                        <div class="badge-row">
                          ${statusBadge}
                          ${renderLinkButton(p.remoteUrl, 'Repo')}
                        </div>
                      </li>
                    `;
                  })
                  .join('')}
              </ul>
            `
      }
    </article>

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
                  return `
                    <li class="item-row">
                      <div style="min-inline-size:0; flex:1;">
                        <div class="item-title">${escapeHtml(b.title)}</div>
                        ${b.detail ? `<div class="item-meta">${escapeHtml(b.detail)}</div>` : ''}
                      </div>
                      <div class="badge-row">
                        <span class="badge ${sevClass}">${escapeHtml(b.source || 'info')}</span>
                        ${renderLinkButton(b.url)}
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
}

function renderAgendaAndEmails(snap) {
  const agenda = snap?.agenda || [];
  const emails = snap?.emails || [];

  return `
    <article class="section-card">
      <div class="card-head">
        <h2 class="section-title">Agenda del día (${agenda.length})</h2>
      </div>
      ${
        agenda.length === 0
          ? '<p class="empty-state">Sin eventos registrados en el snapshot.</p>'
          : `
            <ul class="item-list">
              ${agenda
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
                        ${renderLinkButton(ev.url)}
                      </div>
                    </li>
                  `
                )
                .join('')}
            </ul>
          `
      }
    </article>

    <article class="section-card">
      <div class="card-head">
        <h2 class="section-title">Correos prioritarios (${emails.length})</h2>
      </div>
      ${
        emails.length === 0
          ? '<p class="empty-state">Sin correos urgentes en el snapshot.</p>'
          : `
            <ul class="item-list">
              ${emails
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
                        ${renderLinkButton(em.url)}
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
}

function renderGithubAndNotion(snap) {
  const github = snap?.github || [];
  const notion = snap?.notion || [];

  return `
    <article class="section-card">
      <div class="card-head">
        <h2 class="section-title">GitHub PRs e Issues (${github.length})</h2>
      </div>
      ${
        github.length === 0
          ? '<p class="empty-state">Sin PRs o issues registrados en el snapshot.</p>'
          : `
            <ul class="item-list">
              ${github
                .map(
                  (g) => `
                    <li class="item-row">
                      <div style="min-inline-size:0; flex:1;">
                        <div class="item-title">${escapeHtml(g.title)}</div>
                        <div class="item-meta mono">${escapeHtml(g.repo)} #${g.number} · ${escapeHtml(g.kind.toUpperCase())} · ${escapeHtml(g.state)}</div>
                      </div>
                      <div class="badge-row">
                        ${g.critical ? '<span class="badge badge-danger">Crítico</span>' : ''}
                        ${renderLinkButton(g.url)}
                      </div>
                    </li>
                  `
                )
                .join('')}
            </ul>
          `
      }
    </article>

    <article class="section-card">
      <div class="card-head">
        <h2 class="section-title">Notion y notas (${notion.length})</h2>
      </div>
      ${
        notion.length === 0
          ? '<p class="empty-state">Sin elementos de Notion en el snapshot.</p>'
          : `
            <ul class="item-list">
              ${notion
                .map(
                  (n) => `
                    <li class="item-row">
                      <div style="min-inline-size:0; flex:1;">
                        <div class="item-title">${escapeHtml(n.title)}</div>
                        <div class="item-meta">${[n.status, n.due ? `Vence: ${n.due}` : ''].filter(Boolean).map(escapeHtml).join(' · ')}</div>
                      </div>
                      ${renderLinkButton(n.url)}
                    </li>
                  `
                )
                .join('')}
            </ul>
          `
      }
    </article>
  `;
}

function render() {
  if (!rootEl) return;
  const p = state.payload;
  const selectedDate = p?.selectedDate || '';
  const metaText = p
    ? p.snapshot
      ? `Snapshot ${p.snapshot.date} (${p.timezone}) · Portfolio en vivo`
      : `Hoy ${p.today} (${p.timezone}) · Solo portfolio en vivo (sin snapshot diario aún)`
    : state.connected
      ? 'Cargando resumen matutino…'
      : 'Conectando con el host MCP…';

  rootEl.innerHTML = `
    <main class="app-shell">
      <header class="topbar">
        <div class="brand-group">
          <h1 class="brand-title">GitBranches · Morning Rundown</h1>
          <p class="brand-subtitle">${escapeHtml(metaText)}</p>
        </div>
        <div class="controls">
          ${
            p?.availableDates?.length > 0
              ? `
                <select class="select-control" id="rundown-date-select" aria-label="Fecha del snapshot" ${state.busy ? 'disabled' : ''}>
                  ${p.availableDates
                    .map((d) => `<option value="${escapeHtml(d)}" ${d === selectedDate ? 'selected' : ''}>${escapeHtml(d)}</option>`)
                    .join('')}
                </select>
              `
              : ''
          }
          <button type="button" class="btn" id="btn-rundown-refresh" ${!state.connected || state.busy ? 'disabled' : ''}>
            ${state.busy ? 'Cargando…' : 'Recargar'}
          </button>
          ${
            state.caps.message
              ? `<button type="button" class="btn btn-primary" id="btn-rundown-sync" ${state.busy ? 'disabled' : ''}>Actualizar fuentes</button>`
              : ''
          }
        </div>
      </header>

      ${state.error ? `<div class="status-banner" role="alert">${escapeHtml(state.error)}</div>` : ''}
      ${state.notice ? `<div class="status-banner" role="status">${escapeHtml(state.notice)}</div>` : ''}

      ${
        !p
          ? `
            <div class="section-card">
              <h2 class="section-title">Esperando datos del servidor MCP</h2>
              <p class="empty-state">Abre este dashboard desde la barra lateral o ejecuta <code>open_morning_rundown</code>.</p>
            </div>
          `
          : `
            <div class="rundown-grid">
              <div class="card-full">${renderKpiStrip(p)}</div>

              ${
                p.snapshot?.nextAction || p.snapshot?.summary || p.diff
                  ? `
                    <section class="section-card card-full" aria-labelledby="exec-heading">
                      <div class="card-head">
                        <h2 class="section-title" id="exec-heading">Resumen ejecutivo y foco del día</h2>
                        ${p.diff ? `<span class="badge badge-info">Comparado vs ${escapeHtml(p.diff.previousDate)}</span>` : ''}
                      </div>
                      ${
                        p.snapshot?.nextAction
                          ? `
                            <div class="next-action">
                              <span class="next-action-label">Siguiente tarea recomendada</span>
                              <span class="item-title">${escapeHtml(p.snapshot.nextAction.title)}</span>
                              ${p.snapshot.nextAction.reason ? `<span class="item-meta">${escapeHtml(p.snapshot.nextAction.reason)}</span>` : ''}
                            </div>
                          `
                          : ''
                      }
                      ${p.snapshot?.summary ? `<p style="margin:0;">${escapeHtml(p.snapshot.summary)}</p>` : ''}
                      ${
                        p.diff && (p.diff.newBlockers.length > 0 || p.diff.resolvedBlockers.length > 0)
                          ? `
                            <div class="item-meta">
                              ${p.diff.newBlockers.length > 0 ? `<div>Nuevos bloqueos: ${escapeHtml(p.diff.newBlockers.join(', '))}</div>` : ''}
                              ${p.diff.resolvedBlockers.length > 0 ? `<div>Resueltos: ${escapeHtml(p.diff.resolvedBlockers.join(', '))}</div>` : ''}
                            </div>
                          `
                          : ''
                      }
                    </section>
                  `
                  : ''
              }

              ${renderPortfolioAndBlockers(p)}
              ${renderAgendaAndEmails(p.snapshot)}
              ${renderGithubAndNotion(p.snapshot)}
            </div>
          `
      }
    </main>
  `;
}

rootEl?.addEventListener('click', (e) => {
  if (e.target.closest('#btn-rundown-refresh')) {
    void handleRefresh(state.payload?.selectedDate || null);
    return;
  }
  if (e.target.closest('#btn-rundown-sync')) {
    void handleTriggerSync();
    return;
  }
  const linkBtn = e.target.closest('[data-open-link]');
  if (linkBtn) {
    void handleOpenLink(linkBtn.getAttribute('data-open-link'));
  }
});

rootEl?.addEventListener('change', (e) => {
  if (e.target.id === 'rundown-date-select') {
    void handleRefresh(e.target.value);
  }
});

app.ontoolresult = (result) => {
  const sc = result?.structuredContent;
  if (sc && typeof sc.today === 'string') {
    state.payload = sc;
    state.notice = '';
    render();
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
  if (!state.payload) {
    await handleRefresh();
  }
} catch (err) {
  state.error = `Error de conexión MCP App: ${err instanceof Error ? err.message : String(err)}`;
  render();
}
