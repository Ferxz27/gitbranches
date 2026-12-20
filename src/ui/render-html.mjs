import { DASHBOARD_STYLES } from './styles.mjs';
import { buildClientScript } from './client-script.mjs';

function escapeAttr(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function serializeSafeJson(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

export function renderDashboardHtml(portfolio, options = {}) {
  const roots = Array.isArray(options.roots) && options.roots.length > 0
    ? options.roots
    : [{ id: 'active', label: 'Proyectos', path: portfolio.rootPath }];
  const activeRoot = options.activeRoot || portfolio.rootPath;
  const agents = Array.isArray(options.agents)
    ? options.agents
    : Array.isArray(portfolio.agents)
      ? portfolio.agents
      : [];
  const workspaceLabel = String(options.workspaceLabel ?? portfolio.workspaceLabel ?? '').trim();
  const rundown = options.rundown ?? portfolio.rundown ?? null;

  const safeJson = serializeSafeJson({ ...portfolio, roots, activeRoot, agents, workspaceLabel, rundown });
  const safeRootsJson = serializeSafeJson(roots);
  const safeActiveRootJson = serializeSafeJson(activeRoot);

  const clientScript = buildClientScript({ safeJson, safeRootsJson, safeActiveRootJson });

  const legendItemsHtml = [
    '<span class="legend-item"><span class="legend-swatch" style="background: var(--main);"></span>Rama Raíz (main)</span>',
    ...agents.map((ag) => {
      const prefixes = (ag.branchPrefixes || []).map((p) => `${p}*`).join(', ');
      const suffix = prefixes ? ` (${prefixes})` : '';
      return `<span class="legend-item"><span class="legend-swatch" style="background: ${escapeAttr(ag.color || '#38bdf8')};"></span>${escapeAttr(ag.label)}${escapeAttr(suffix)}</span>`;
    }),
    '<span class="legend-item"><span class="legend-swatch" style="background: var(--amber);"></span>Otras Ramas</span>'
  ].join('\n            ');

  return `<!DOCTYPE html>
<html lang="es" class="dark">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="dark" />
  <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%23070b14'/%3E%3Ccircle cx='10' cy='10' r='3.5' fill='%2334d399'/%3E%3Ccircle cx='22' cy='10' r='3.5' fill='%2338bdf8'/%3E%3Ccircle cx='16' cy='23' r='3.5' fill='%23c084fc'/%3E%3Cpath d='M10 13.5V17c0 3 6 2 6 6M22 13.5V17c0 3-6 2-6 6' stroke='%2394a3b8' stroke-width='2.2' fill='none'/%3E%3C/svg%3E" />
  <title>GitBranches — Dashboard de Repositorios y Árboles Git</title>
  <style>${DASHBOARD_STYLES}</style>
</head>
<body>
  <div class="container">
    <h1 class="sr-only">GitBranches — Dashboard Local de Repositorios, Progreso y Ramas Git</h1>

    <header class="dashboard-navbar">
      <div class="nav-left">
        <div class="nav-brand">
          <span class="brand-icon" aria-hidden="true">⚡</span>
          <span class="brand-name">GitBranches${workspaceLabel ? ` <span class="brand-ver">${escapeAttr(workspaceLabel)}</span>` : ''}</span>
        </div>

        <div class="nav-project-summary">
          <span class="nav-section-title">Repositorios y Árboles Git</span>
          <span id="nav-project-count" class="tab-pill-badge badge-main">${portfolio.metrics.totalProjects} Proyectos</span>
        </div>
      </div>

      <div class="nav-right">
        <div class="root-controls">
          <label for="root-selector" class="sr-only">Carpeta de proyectos activa</label>
          <select id="root-selector" class="root-select" aria-label="Seleccionar carpeta de proyectos"></select>
          <button type="button" id="btn-manage-roots" class="btn-refresh btn-subtle" aria-label="Gestionar carpetas de repositorios">
            + Carpetas
          </button>
        </div>

        <div class="status-live">
          <span class="pulse-dot" aria-hidden="true"></span>
          <span id="live-mode-label">En vivo</span>
        </div>

        <div class="sync-badge mono">
          <span>Sinc:</span> <strong id="last-sync-label">${portfolio.generatedAtLocal}</strong>
        </div>

        <button type="button" id="btn-probe-web" class="btn-refresh" aria-label="Ejecutar sonda HTTP de despliegues web">
          🌐 Sondear Web
        </button>

        <button type="button" class="btn-refresh" onclick="refreshFromApiOrReload()">
          <span aria-hidden="true">↻</span>
          <span>Actualizar</span>
        </button>
      </div>
    </header>

    <div id="tab-panel-portfolio">
      <section class="kpi-grid" id="kpi-container" aria-label="Indicadores globales"></section>

      <section id="rundown-section" class="rundown-web-slot" aria-label="Resumen diario Morning Rundown" hidden></section>

      <section class="overview-panel" aria-label="Resumen global de progreso">
        <div class="panel-title-row">
          <div class="panel-title">
            <span aria-hidden="true">🎯</span>
            <span>Resumen Global de Proyectos y Ramas</span>
          </div>
          <div class="legend-row" id="agents-legend">
            ${legendItemsHtml}
          </div>
        </div>
        <div class="roadmap-bars" id="roadmap-overview"></div>
      </section>

      <search class="toolbar" aria-label="Filtros y vista de ramas">
        <div class="filter-tabs">
          <button type="button" class="filter-btn active" data-filter="all" onclick="setFilter('all', this)">Todos (<span id="count-all">0</span>)</button>
          <button type="button" class="filter-btn" data-filter="active" onclick="setFilter('active', this)">Activos / Desplegados (<span id="count-active">0</span>)</button>
          <button type="button" class="filter-btn" data-filter="waiting" onclick="setFilter('waiting', this)">En Espera (<span id="count-waiting">0</span>)</button>
          <button type="button" class="filter-btn" data-filter="diverged" onclick="setFilter('diverged', this)">Atención Git (<span id="count-diverged">0</span>)</button>
        </div>
        <div class="toolbar-right">
          <div class="view-segmented" role="group" aria-label="Vista global de ramas Git">
            <button type="button" class="view-seg-btn active" data-global-branch-view="dag" aria-pressed="true">Grafo DAG</button>
            <button type="button" class="view-seg-btn" data-global-branch-view="lanes" aria-pressed="false">Carriles</button>
          </div>
          <label for="search-box" class="sr-only">Buscar proyectos, tareas o ramas</label>
          <input
            type="search"
            id="search-box"
            class="search-input"
            placeholder="Filtrar proyecto, rama, tarea o agente..."
            oninput="renderProjects()"
          />
        </div>
      </search>

      <main class="projects-list" id="projects-container"></main>
    </div>
  </div>

  <!-- Diálogo modal nativo para gestionar carpetas monitorizadas -->
  <dialog id="roots-dialog" class="roots-dialog" closedby="any" aria-labelledby="roots-dialog-title">
    <div class="dialog-header">
      <h1 id="roots-dialog-title" class="dialog-title">📁 Carpetas de Repositorios Monitorizadas</h1>
      <button type="button" id="btn-close-roots-dialog" class="inspector-close-btn" aria-label="Cerrar ventana">✕</button>
    </div>
    <div class="dialog-body">
      <ul id="roots-modal-list" class="roots-list"></ul>
      <form id="add-root-form" class="root-form">
        <div class="root-form-grid">
          <div class="form-field">
            <label for="new-root-path">Ruta absoluta de la carpeta o repositorio Git</label>
            <input id="new-root-path" type="text" class="form-input mono" placeholder="Ej. C:\\Proyectos o /home/usuario/proyectos" required autofocus />
          </div>
          <div class="form-field">
            <label for="new-root-label">Etiqueta visible (opcional)</label>
            <input id="new-root-label" type="text" class="form-input" placeholder="Ej. Workspace Principal" />
          </div>
        </div>
        <div id="root-form-error" class="form-error" role="status" aria-live="polite"></div>
        <div style="display:flex; justify-content:flex-end; gap:0.5rem;">
          <button type="button" class="btn-refresh btn-subtle" onclick="document.getElementById('roots-dialog').close()">Cerrar</button>
          <button type="submit" class="btn-refresh" style="border-color: var(--codex-border);">+ Agregar y Cambiar</button>
        </div>
      </form>
    </div>
  </dialog>

  <script>${clientScript}</script>
</body>
</html>`;
}
