import { getBrowserSvgGraphBundle } from './svg-graph.mjs';

export function buildClientScript({ safeJson, safeRootsJson, safeActiveRootJson }) {
  const sharedSvgHelpers = getBrowserSvgGraphBundle();
  return `
    window.__PORTFOLIO_DATA__ = ${safeJson};
    window.__ROOTS_CONFIG__ = ${safeRootsJson};
    window.__ACTIVE_ROOT__ = ${safeActiveRootJson};

    let currentFilter = 'all';
    let globalBranchViewMode = 'dag';
    const branchViewByProject = new Map();
    const selectedCommitByProject = new Map();

    ${sharedSvgHelpers}

    function isSafeHttpUrl(rawUrl) {
      try {
        const u = new URL(String(rawUrl || '').trim());
        return u.protocol === 'https:' || u.protocol === 'http:';
      } catch {
        return false;
      }
    }

    function normalizeUrlKey(rawUrl) {
      let s = String(rawUrl || '').trim().toLowerCase();
      while (s.endsWith('/')) s = s.slice(0, -1);
      return s;
    }

    function formatShortHost(rawUrl) {
      try {
        const u = new URL(rawUrl);
        return u.host + (u.pathname && u.pathname !== '/' ? u.pathname : '');
      } catch {
        return String(rawUrl || '');
      }
    }

    function formatProbeTimestamp(isoStr) {
      if (!isoStr) return '';
      const dt = new Date(isoStr);
      if (Number.isNaN(dt.getTime())) return '';
      return dt.toLocaleString('es-MX', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit'
      });
    }

    function renderDeploymentTargetHtml(p) {
      const contractSites = Array.isArray(p.deploymentContract?.sites) ? p.deploymentContract.sites : [];
      const probedSites = Array.isArray(p.deployCheck?.siteResults) ? p.deployCheck.siteResults : [];
      const mergedSites = [];
      const seen = new Set();

      for (const s of probedSites) {
        if (!isSafeHttpUrl(s?.url)) continue;
        const key = normalizeUrlKey(s.url);
        if (seen.has(key)) continue;
        seen.add(key);
        mergedSites.push(s);
      }
      for (const s of contractSites) {
        if (!isSafeHttpUrl(s?.url)) continue;
        const key = normalizeUrlKey(s.url);
        if (seen.has(key)) continue;
        seen.add(key);
        mergedSites.push({ role: s.role, label: s.label, url: s.url, ok: null, status: null, protectedByAccess: false });
      }
      if (mergedSites.length === 0 && isSafeHttpUrl(p.deploymentContract?.url)) {
        mergedSites.push({
          role: 'public',
          label: 'Web',
          url: p.deploymentContract.url,
          ok: p.deployCheck?.verified ? true : null,
          status: p.deployCheck?.liveStatus ?? null,
          protectedByAccess: false
        });
      }

      if (mergedSites.length === 0) {
        return '<div class="deploy-target-plain"><strong>Destino / Entorno:</strong> ' + escapeHtml(p.deploymentTarget) + '</div>';
      }

      const linksHtml = mergedSites.map((site) => {
        const stateClass = site.ok === true
          ? (site.protectedByAccess ? 'is-protected' : 'is-ok')
          : site.ok === false
            ? 'is-error'
            : 'is-pending';
        const statusText = typeof site.status === 'number'
          ? (site.protectedByAccess ? 'Access ' + site.status : 'HTTP ' + site.status)
          : (site.ok === true ? 'Verificado' : 'Sin sondear');
        const labelPrefix = site.label ? site.label + ': ' : '';
        return '<a class="deploy-site-link ' + stateClass + '" href="' + escapeHtml(site.url) + '" target="_blank" rel="noopener noreferrer">' +
          '<span class="deploy-site-label">' + escapeHtml(labelPrefix + formatShortHost(site.url)) + '</span>' +
          '<span class="deploy-site-status mono">' + escapeHtml(statusText) + '</span>' +
        '</a>';
      }).join('');

      const metaParts = [];
      const checkedLabel = formatProbeTimestamp(p.deployCheck?.checkedAt);
      if (checkedLabel) {
        metaParts.push('Sondeo: ' + checkedLabel);
      }
      const prodCommit = p.deployCheck?.remoteCommit || p.deployCheck?.deployedCommit;
      if (prodCommit) {
        const shortProd = String(prodCommit).slice(0, 7);
        const parityText = p.deployCheck?.commitParity === 'matched'
          ? 'en paridad con main'
          : p.deployCheck?.hasPostDeployCommits
            ? 'cambios posteriores en main'
            : '';
        metaParts.push('Prod: ' + shortProd + (parityText ? ' (' + parityText + ')' : ''));
      }

      return '<div class="deploy-sites-row">' +
        '<span class="deploy-sites-prefix">Destino:</span>' +
        linksHtml +
        (metaParts.length > 0 ? '<span class="deploy-probe-meta mono">' + escapeHtml(metaParts.join(' · ')) + '</span>' : '') +
      '</div>';
    }

    function getProgressColor(pct) {
      if (pct >= 85) return 'linear-gradient(90deg, #10b981, #34d399)';
      if (pct >= 50) return 'linear-gradient(90deg, #0ea5e9, #38bdf8)';
      if (pct >= 25) return 'linear-gradient(90deg, #8b5cf6, #c084fc)';
      return 'linear-gradient(90deg, #475569, #64748b)';
    }

    function getConfiguredAgents() {
      return Array.isArray(window.__PORTFOLIO_DATA__?.agents) ? window.__PORTFOLIO_DATA__.agents : [];
    }

    function resolveAgentStyleForUi(agentLabelOrId, fallbackColor = null) {
      return resolveAgentStyle(agentLabelOrId, getConfiguredAgents(), fallbackColor);
    }

    function getProjectBranchView(projectId) {
      return branchViewByProject.get(projectId) || globalBranchViewMode;
    }

    function setGlobalBranchView(mode) {
      globalBranchViewMode = mode;
      branchViewByProject.clear();
      document.querySelectorAll('[data-global-branch-view]').forEach((btn) => {
        const isActive = btn.getAttribute('data-global-branch-view') === mode;
        btn.classList.toggle('active', isActive);
        btn.setAttribute('aria-pressed', String(isActive));
      });
      renderProjects();
    }

    function setProjectBranchView(projectId, mode) {
      branchViewByProject.set(projectId, mode);
      renderProjects();
    }

    function selectDagCommit(projectId, commitHash) {
      const current = selectedCommitByProject.get(projectId);
      selectedCommitByProject.set(projectId, current === commitHash ? null : commitHash);
      renderProjects();
    }

    function renderLegend(data) {
      const legendEl = document.getElementById('agents-legend');
      if (!legendEl) return;
      const agents = Array.isArray(data.agents) ? data.agents : [];
      const items = [
        '<span class="legend-item"><span class="legend-swatch" style="background: var(--main);"></span>Rama Raíz (main)</span>',
        ...agents.map((ag) => {
          const prefixes = (ag.branchPrefixes || []).map((p) => p + '*').join(', ');
          const suffix = prefixes ? ' (' + prefixes + ')' : '';
          return '<span class="legend-item"><span class="legend-swatch" style="background:' + escapeHtml(ag.color || '#38bdf8') + ';"></span>' + escapeHtml(ag.label + suffix) + '</span>';
        }),
        '<span class="legend-item"><span class="legend-swatch" style="background: var(--amber);"></span>Otras Ramas</span>'
      ];
      legendEl.innerHTML = items.join('');
    }

    function renderBranchTopologyForDashboard(proj) {
      return renderBranchTopologySvg(proj, { agents: getConfiguredAgents() });
    }

    function renderBranchDagForDashboard(proj) {
      return renderBranchDagSvg(proj, {
        agents: getConfiguredAgents(),
        selectedHash: selectedCommitByProject.get(proj.id) || proj.git?.dag?.nodes?.[0]?.hash
      });
    }

    function renderKpis(data) {
      const m = data.metrics;
      const totalCommits = data.projects.reduce((acc, p) => acc + p.git.commits.length, 0);
      const totalWorktrees = data.projects.reduce((acc, p) => acc + p.git.worktrees.length, 0);
      const activeNames = data.projects.filter((p) => p.progressPercent >= 25).slice(0, 4).map((p) => p.shortName || p.folder).join(', ') || 'Ninguno aún';
      const verifiedProjects = data.projects.filter((p) => p.deployCheck?.verified === true);
      const deployedNames = verifiedProjects.slice(0, 4).map((p) => p.shortName || p.folder).join(', ') || 'Sin despliegues verificados';
      const readySuffix = (m.readyForDeploy || 0) > 0 ? ' · +' + m.readyForDeploy + ' listo(s) sin verificar' : '';

      document.getElementById('kpi-container').innerHTML = \`
        <div class="kpi-card">
          <span class="kpi-label">Repositorios / Proyectos</span>
          <div class="kpi-value">\${m.totalProjects}</div>
          <div class="kpi-foot">\${m.totalBranches || 0} ramas locales en total</div>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">En Desarrollo Activo</span>
          <div class="kpi-value" style="color: var(--codex);">\${m.activeProjects}</div>
          <div class="kpi-foot">\${escapeHtml(activeNames)}</div>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Desplegados / Verificados</span>
          <div class="kpi-value" style="color: var(--main);">\${m.deployedOrDelivered}</div>
          <div class="kpi-foot">\${escapeHtml(deployedNames + readySuffix)}</div>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Worktrees Git Activos</span>
          <div class="kpi-value" style="color: var(--agy);">\${totalWorktrees}</div>
          <div class="kpi-foot">\${m.attentionProjects || 0} proyecto(s) requieren atención Git</div>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Avance Global Ponderado</span>
          <div class="kpi-value" style="color: var(--amber);">\${m.averageProgress}%</div>
          <div class="kpi-foot">\${totalCommits} commits recientes auditados</div>
        </div>
      \`;
    }

    function renderOverviewBars(data) {
      const container = document.getElementById('roadmap-overview');
      container.innerHTML = data.projects.map((p) => \`
        <button type="button" class="mini-proj-bar" data-scroll-target="proj-\${escapeHtml(p.id)}">
          <div class="mini-top">
            <span class="mini-proj-title">
              \${p.iconDataUri ? \`<img class="mini-proj-icon" src="\${p.iconDataUri}" alt="" width="18" height="18" />\` : ''}
              <span>\${escapeHtml(p.shortName || p.folder)}</span>
            </span>
            <span class="mini-status">\${p.progressPercent}% · \${escapeHtml(p.deploymentState.split('·')[0].trim())}</span>
          </div>
          <div class="mini-track">
            <div class="mini-fill" style="width: \${p.progressPercent}%; background: \${getProgressColor(p.progressPercent)};"></div>
          </div>
        </button>
      \`).join('');
    }

    function setFilter(filterName, btnEl) {
      currentFilter = filterName;
      document.querySelectorAll('.filter-btn').forEach((b) => b.classList.remove('active'));
      if (btnEl) btnEl.classList.add('active');
      renderProjects();
    }

    function projectNeedsGitAttention(p) {
      const hasLaneAhead = (p.git.agentLanes || []).some((l) => l.ahead > 0);
      return Boolean(p.git.coordHealth?.needsAttention || hasLaneAhead);
    }

    function renderProjects() {
      const data = window.__PORTFOLIO_DATA__;
      const query = (document.getElementById('search-box')?.value || '').trim().toLowerCase();

      const allProjects = data.projects || [];
      const activeCount = allProjects.filter((p) => p.progressPercent >= 25).length;
      const waitingCount = allProjects.filter((p) => p.progressPercent < 25).length;
      const divergedCount = allProjects.filter(projectNeedsGitAttention).length;

      document.getElementById('count-all').textContent = allProjects.length;
      document.getElementById('count-active').textContent = activeCount;
      document.getElementById('count-waiting').textContent = waitingCount;
      document.getElementById('count-diverged').textContent = divergedCount;

      const filtered = allProjects.filter((p) => {
        if (currentFilter === 'active' && p.progressPercent < 25) return false;
        if (currentFilter === 'waiting' && p.progressPercent >= 25) return false;
        if (currentFilter === 'diverged' && !projectNeedsGitAttention(p)) return false;
        if (!query) return true;
        const haystack = [
          p.folder,
          p.shortName,
          p.displayName,
          p.category,
          p.primaryAgent,
          p.finalObjective,
          p.nextStep,
          p.lastExecution,
          ...Object.values(p.agentSummaries || {}),
          ...(p.git.branches || []).map((b) => b.name),
          ...p.tasks.map((t) => t.id + ' ' + t.description + ' ' + t.agent),
          ...p.git.commits.map((c) => c.hash + ' ' + c.subject + ' ' + c.agent)
        ].join(' ').toLowerCase();
        return haystack.includes(query);
      });

      const container = document.getElementById('projects-container');
      if (allProjects.length === 0) {
        container.innerHTML = \`
          <div class="overview-panel" style="text-align:center; padding: 2.5rem; color: var(--text-muted);">
            <p style="color: var(--text); font-weight: 700; margin-block-end: 0.45rem;">No se encontraron repositorios Git ni proyectos en la carpeta activa.</p>
            <p style="font-size: 0.85rem;">Usa el botón <strong>+ Carpetas</strong> en la barra superior para añadir un directorio con tus proyectos o apuntar directamente a un repositorio Git.</p>
          </div>
        \`;
        return;
      }

      if (filtered.length === 0) {
        container.innerHTML = \`
          <div class="overview-panel" style="text-align:center; padding: 2.5rem; color: var(--text-muted);">
            No se encontraron proyectos que coincidan con el filtro o búsqueda actual.
          </div>
        \`;
        return;
      }

      container.innerHTML = filtered.map((p) => {
        const mainT = p.git.agentTrees.main;
        const agentLanes = Array.isArray(p.git.agentLanes) ? p.git.agentLanes : [];
        const completedTasksCount = p.tasks.filter((t) => t.status === 'completada').length;
        const viewMode = getProjectBranchView(p.id);
        const laneNamesLabel = ['Main', ...agentLanes.map((l) => l.label)].join(' · ');

        const dynamicLaneCardsHtml = agentLanes.map((lane) => {
          const color = lane.color || '#38bdf8';
          const summary = p.agentSummaries?.[lane.id] || ('Sin commits registrados aún en el carril de ' + lane.label + '.');
          return \`
            <div class="lane-box" style="border-block-start: 3px solid \${escapeHtml(color)};">
              <div class="lane-header">
                <span style="color: \${escapeHtml(color)};">● \${escapeHtml(lane.label.toUpperCase())}</span>
                <span class="mono" style="color: \${escapeHtml(color)};">\${escapeHtml(lane.head || '—')}</span>
              </div>
              <div class="lane-branch mono">\${escapeHtml(lane.branch)}</div>
              <div class="lane-meta">
                <span>Ahead: <strong>\${lane.ahead}</strong></span>
                <span>Behind: <strong>\${lane.behind}</strong></span>
                <span>\${lane.dirtyCount === 0 ? 'Limpio ✓' : lane.dirtyCount + ' mod.'}</span>
              </div>
              <p class="lane-desc">\${escapeHtml(summary)}</p>
            </div>
          \`;
        }).join('');

        const deployBadgeClass = p.deployCheck?.verified
          ? 'badge-main'
          : p.progressPercent >= 80
            ? 'badge-amber'
            : p.progressPercent >= 25
              ? 'badge-codex'
              : 'badge-neutral';

        return \`
          <article class="project-card" id="proj-\${escapeHtml(p.id)}">
            <div class="project-header">
              <div class="proj-title-group">
                <div class="proj-title-line">
                  \${p.iconDataUri ? \`<img class="proj-icon" src="\${p.iconDataUri}" alt="Ícono \${escapeHtml(p.shortName || p.folder)}" width="34" height="34" />\` : ''}
                  <h2 class="proj-name">\${escapeHtml(p.displayName)}</h2>
                  <span class="badge \${deployBadgeClass}">
                    \${escapeHtml(p.deploymentState)}
                  </span>
                  \${p.deployCheck?.verified && p.deployCheck?.hasPostDeployCommits ? '<span class="badge badge-amber">Cambios locales sin desplegar</span>' : ''}
                  \${p.isAutoDetectedNew ? '<span class="badge badge-amber">Detectado</span>' : ''}
                </div>
                <div class="proj-meta">
                  <span>📂 Carpeta: <code class="mono">\${escapeHtml(p.folder)}</code></span>
                  <span>🤖 Agente / Flujo: <strong>\${escapeHtml(p.primaryAgent)}</strong></span>
                  \${p.devPort ? \`<span>🔌 Puerto Dev: <code class="mono">localhost:\${p.devPort}</code></span>\` : ''}
                  <span>🌿 Ramas: <strong>\${p.git.branches.length}</strong> · Worktrees: <strong>\${p.git.worktrees.length}</strong></span>
                </div>
              </div>
              <div>
                <span class="badge badge-agy">\${escapeHtml(p.category)}</span>
              </div>
            </div>

            <div class="progress-section">
              <div class="objective-box">
                <div>
                  <span class="objective-label">🎯 Resumen y Objetivo</span>
                  <p class="objective-text">\${escapeHtml(p.finalObjective)}</p>
                  \${renderDeploymentTargetHtml(p)}
                </div>
                <div>
                  <div class="pct-big">\${p.progressPercent}%</div>
                  <span class="pct-stage">\${escapeHtml(p.stageLabel)}</span>
                </div>
              </div>
              <div class="progress-track" role="progressbar" aria-valuenow="\${p.progressPercent}" aria-valuemin="0" aria-valuemax="100" aria-label="Progreso de \${escapeHtml(p.shortName || p.folder)}">
                <div class="progress-fill" style="width: \${p.progressPercent}%; background: \${getProgressColor(p.progressPercent)};"></div>
              </div>
              \${p.tasks.length > 0 ? \`
              <div class="milestones-scale">
                <span class="\${p.progressPercent >= 10 ? 'reached' : ''}">1. Inicio &amp; Git (10%)</span>
                <span class="\${p.progressPercent >= 30 ? 'reached' : ''}">2. Planificación (30%)</span>
                <span class="\${p.progressPercent >= 60 ? 'reached' : ''}">3. Desarrollo &amp; Pruebas (60%)</span>
                <span class="\${p.progressPercent >= 85 ? 'reached' : ''}">4. Verificación &amp; Build (85%)</span>
                <span class="\${p.progressPercent === 100 ? 'reached' : ''}">5. Desplegado (100%)</span>
              </div>
              \` : ''}
            </div>

            <div class="next-step-banner">
              <div class="next-step-title">
                <span>🧭 Siguiente Paso / Estado Actual</span>
              </div>
              <div class="next-step-body">\${escapeHtml(p.nextStep)}</div>
              <div class="last-exec-line">
                <strong>⏱️ Última actividad registrada:</strong> \${escapeHtml(p.lastExecution)}
              </div>
            </div>

            \${(p.coordState || (p.git.coordHealth?.issues?.length > 0)) ? \`
            <div class="ecc-coord-banner \${(p.git.coordHealth?.needsAttention || p.coordState?.staleReservation) ? 'has-warning' : ''}">
              \${p.coordState ? \`
              <div class="ecc-coord-row">
                <span class="badge \${p.coordState?.parallelMode ? 'badge-agy' : 'badge-main'}" style="font-size:0.7rem;">
                  \${p.coordState?.parallelMode ? '⚡ Modo Paralelo Activo' : '🔒 Modo Secuencial / Coordinado'}
                </span>
                \${p.coordState?.activeTaskCodex ? \`<span>🤖 Codex: <code class="mono">\${escapeHtml(p.coordState.activeTaskCodex)}</code></span>\` : ''}
                \${p.coordState?.activeTaskAntigravity ? \`<span>✨ Antigravity: <code class="mono">\${escapeHtml(p.coordState.activeTaskAntigravity)}</code></span>\` : ''}
                \${p.coordState?.staleReservation ? '<span class="badge badge-amber" style="font-size:0.7rem;">⚠️ Reserva Obsoleta en .ecc-state.json</span>' : ''}
              </div>
              \` : ''}
              \${p.coordState?.handoffNote ? \`<div style="color:#cbd5e1;"><strong>📝 Handoff:</strong> \${escapeHtml(p.coordState.handoffNote)}</div>\` : ''}
              \${(p.git.coordHealth?.issues || []).map((issue) => \`<div class="ecc-health-warn">⚠️ \${escapeHtml(issue)}</div>\`).join('')}
            </div>
            \` : ''}

            <div class="project-body-grid">
              <div class="subpanel">
                <div class="subpanel-title">
                  <span>🌳 Ramas Git y Worktrees (\${escapeHtml(laneNamesLabel)})</span>
                  <div style="display:flex; align-items:center; gap:0.55rem; flex-wrap:wrap;">
                    <span class="mono" style="font-size: 0.73rem; color: var(--text-muted);">HEAD: \${escapeHtml(p.git.rootCommit || 'N/A')}</span>
                    <div class="view-segmented" role="group" aria-label="Modo de visualización de ramas para \${escapeHtml(p.shortName || p.folder)}">
                      <button type="button" class="view-seg-btn \${viewMode === 'dag' ? 'active' : ''}" data-branch-view="dag" data-project-id="\${escapeHtml(p.id)}" aria-pressed="\${viewMode === 'dag'}">Grafo DAG</button>
                      <button type="button" class="view-seg-btn \${viewMode === 'lanes' ? 'active' : ''}" data-branch-view="lanes" data-project-id="\${escapeHtml(p.id)}" aria-pressed="\${viewMode === 'lanes'}">Carriles</button>
                    </div>
                  </div>
                </div>

                \${viewMode === 'dag' ? renderBranchDagForDashboard(p) : renderBranchTopologyForDashboard(p)}

                <div class="lanes-grid">
                  <div class="lane-box lane-main">
                    <div class="lane-header">
                      <span style="color: var(--main);">● ÁRBOL RAÍZ</span>
                      <span class="mono" style="color: var(--main);">\${escapeHtml(mainT.head || '—')}</span>
                    </div>
                    <div class="lane-branch mono">\${escapeHtml(mainT.branch)}</div>
                    <div class="lane-meta">
                      <span>Worktree: \${mainT.dirtyCount === 0 ? 'Limpio ✓' : mainT.dirtyCount + ' archivo(s) sin commit'}</span>
                    </div>
                    <p class="lane-desc">Referencia principal de integración del repositorio.</p>
                  </div>

                  \${dynamicLaneCardsHtml}
                </div>

                <div class="git-dag-container">
                  <div style="font-size: 0.75rem; font-weight: 700; color: var(--text-muted); margin-block-end: 0.45rem; display:flex; justify-content:space-between; flex-wrap:wrap; gap:0.4rem;">
                    <span>HISTORIAL RECIENTE (--all)</span>
                    <span class="mono">\${p.git.branches.length} rama(s) locales</span>
                  </div>
                  <div class="commit-timeline">
                    \${p.git.commits.slice(0, 14).map((c) => {
                      const st = resolveAgentStyleForUi(c.agentId || c.agent, c.agentColor);
                      return \`
                        <div class="commit-row" style="border-inline-start-color: \${st.color};">
                          <span class="badge" style="font-size: 0.67rem; padding: 0.1rem 0.42rem; justify-content:center; background:\${st.bg}; color:\${st.color}; border:1px solid \${st.border};">
                            \${escapeHtml(c.agent)}
                          </span>
                          <span class="commit-hash mono">\${escapeHtml(c.hash)}</span>
                          <span class="commit-date mono">\${escapeHtml(c.date)}</span>
                          <div class="commit-msg">
                            \${c.refs ? \`<span class="commit-refs mono">\${escapeHtml(c.refs)}</span>\` : ''}
                            <span>\${escapeHtml(c.subject)}</span>
                          </div>
                        </div>
                      \`;
                    }).join('')}
                  </div>
                </div>
              </div>

              <div class="subpanel">
                <div class="subpanel-title">
                  <span>📋 Tareas y Seguimiento (docs/PLAN.md)</span>
                  <span style="font-size: 0.75rem; color: var(--main);">\${completedTasksCount}/\${p.tasks.length} completadas</span>
                </div>
                <div class="tasks-scroll">
                  \${p.tasks.length > 0 ? p.tasks.map((t) => {
                    const st = resolveAgentStyleForUi(t.agent);
                    return \`
                      <div class="task-item">
                        <span class="task-id mono">\${escapeHtml(t.id)}</span>
                        <span class="badge" style="justify-content:center; font-size:0.68rem; background:\${st.bg}; color:\${st.color}; border:1px solid \${st.border};">
                          \${escapeHtml(t.agent)}
                        </span>
                        <span class="task-desc">\${escapeHtml(t.description)}</span>
                        <span class="status-pill st-\${escapeHtml(t.status)}">
                          \${t.status === 'completada' ? '✓ Completada' : t.status === 'en_curso' ? '⚡ En Curso' : t.status === 'cancelada' ? 'Cancelada' : 'Pendiente'}
                        </span>
                      </div>
                    \`;
                  }).join('') : \`
                    <div style="padding: 1rem; color: var(--text-muted); font-size: 0.84rem;">
                      Sin tabla de tareas en <code>docs/PLAN.md</code>. El avance mostrado refleja la actividad real del repositorio Git.
                    </div>
                  \`}
                </div>
              </div>
            </div>
          </article>
        \`;
      }).join('');
    }

    function renderRootsControls() {
      const selectEl = document.getElementById('root-selector');
      const listEl = document.getElementById('roots-modal-list');
      const roots = window.__ROOTS_CONFIG__ || [];
      const active = window.__ACTIVE_ROOT__ || '';

      if (selectEl) {
        selectEl.innerHTML = roots.map((r) => \`
          <option value="\${escapeHtml(r.path)}" \${r.path.toLowerCase() === active.toLowerCase() ? 'selected' : ''}>
            📁 \${escapeHtml(r.label)}
          </option>
        \`).join('');
      }

      if (listEl) {
        listEl.innerHTML = roots.map((r) => {
          const isCurrent = r.path.toLowerCase() === active.toLowerCase();
          return \`
            <li class="root-row \${isCurrent ? 'is-active' : ''}">
              <div class="root-row-info">
                <strong>\${escapeHtml(r.label)} \${isCurrent ? '<span class="badge badge-main" style="font-size:0.66rem;">Activa</span>' : ''}</strong>
                <span class="root-row-path mono">\${escapeHtml(r.path)}</span>
              </div>
              <div style="display:flex; gap:0.4rem;">
                \${!isCurrent ? \`<button type="button" class="btn-refresh btn-subtle" data-activate-root="\${escapeHtml(r.path)}">Usar</button>\` : ''}
                \${roots.length > 1 ? \`<button type="button" class="btn-refresh btn-subtle" data-delete-root="\${escapeHtml(r.id)}" aria-label="Quitar carpeta \${escapeHtml(r.label)}">Quitar</button>\` : ''}
              </div>
            </li>
          \`;
        }).join('');
      }
    }

    function renderOptionalRundown(data) {
      const slot = document.getElementById('rundown-section');
      if (!slot) return;
      const r = data?.rundown;
      const snap = r?.snapshot;
      if (!snap || typeof snap !== 'object') {
        slot.hidden = true;
        slot.innerHTML = '';
        return;
      }
      slot.hidden = false;
      const blockers = Array.isArray(snap.blockers) ? snap.blockers : [];
      const agenda = Array.isArray(snap.agenda) ? snap.agenda : [];
      const emails = Array.isArray(snap.emails) ? snap.emails : [];
      const github = Array.isArray(snap.github) ? snap.github : [];
      const notion = Array.isArray(snap.notion) ? snap.notion : [];
      const urgentCount = emails.filter((e) => e.urgent).length;

      const linkIfSafe = (url, label) => isSafeHttpUrl(url)
        ? ' <a class="rundown-link" href="' + escapeHtml(url) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(label) + '</a>'
        : '';

      const nextHtml = snap.nextAction?.title
        ? '<div class="rundown-next-box">' +
            '<span class="rundown-next-label">Siguiente acción recomendada</span>' +
            '<strong>' + escapeHtml(snap.nextAction.title) + '</strong>' +
            (snap.nextAction.reason ? '<span class="rundown-meta">' + escapeHtml(snap.nextAction.reason) + '</span>' : '') +
          '</div>'
        : '';

      const diffHtml = r.diff && ((r.diff.newBlockers?.length || 0) > 0 || (r.diff.resolvedBlockers?.length || 0) > 0)
        ? '<div class="rundown-diff-line">' +
            '<strong>vs ' + escapeHtml(r.diff.previousDate) + ':</strong> ' +
            (r.diff.newBlockers?.length ? 'Nuevos: ' + escapeHtml(r.diff.newBlockers.join(', ')) + ' ' : '') +
            (r.diff.resolvedBlockers?.length ? 'Resueltos: ' + escapeHtml(r.diff.resolvedBlockers.join(', ')) : '') +
          '</div>'
        : '';

      const renderItems = (title, listHtml, count) => count > 0
        ? '<div class="rundown-mini-card"><div class="rundown-mini-head"><span>' + escapeHtml(title) + '</span><span class="badge badge-neutral">' + count + '</span></div><ul class="rundown-mini-list">' + listHtml + '</ul></div>'
        : '';

      const blockersHtml = renderItems(
        'Bloqueos',
        blockers.slice(0, 6).map((b) => '<li><strong>' + escapeHtml(b.title) + '</strong>' + (b.detail ? '<span class="rundown-meta"> · ' + escapeHtml(b.detail) + '</span>' : '') + linkIfSafe(b.url, 'Abrir') + '</li>').join(''),
        blockers.length
      );
      const agendaHtml = renderItems(
        'Agenda hoy',
        agenda.slice(0, 6).map((a) => '<li><code class="mono">' + escapeHtml(a.start || '') + '</code> ' + escapeHtml(a.title) + (a.clash ? ' <span class="badge badge-amber">Conflicto</span>' : '') + linkIfSafe(a.url, 'Abrir') + '</li>').join(''),
        agenda.length
      );
      const emailsHtml = renderItems(
        'Correos',
        emails.slice(0, 6).map((em) => '<li><strong>' + escapeHtml(em.subject) + '</strong> <span class="rundown-meta">(' + escapeHtml(em.from || '') + ')</span>' + (em.urgent ? ' <span class="badge badge-amber">Urgente</span>' : '') + linkIfSafe(em.url, 'Abrir') + '</li>').join(''),
        emails.length
      );
      const githubHtml = renderItems(
        'GitHub PRs / Issues',
        github.slice(0, 6).map((g) => '<li><code class="mono">' + escapeHtml((g.repo || '') + '#' + (g.number || '')) + '</code> ' + escapeHtml(g.title) + linkIfSafe(g.url, 'Abrir') + '</li>').join(''),
        github.length
      );
      const notionHtml = renderItems(
        'Notion',
        notion.slice(0, 6).map((n) => '<li>' + escapeHtml(n.title) + (n.due ? ' <span class="rundown-meta">(' + escapeHtml(n.due) + ')</span>' : '') + linkIfSafe(n.url, 'Abrir') + '</li>').join(''),
        notion.length
      );

      slot.innerHTML = \`
        <details class="rundown-panel" open>
          <summary class="rundown-summary-bar">
            <span class="rundown-title">☀️ Morning Rundown · <code class="mono">\${escapeHtml(snap.date)}</code></span>
            <span class="rundown-badges">
              <span class="badge \${blockers.length > 0 ? 'badge-amber' : 'badge-main'}">\${blockers.length} bloqueo(s)</span>
              <span class="badge badge-neutral">\${agenda.length} evento(s)</span>
              <span class="badge \${urgentCount > 0 ? 'badge-amber' : 'badge-neutral'}">\${urgentCount} correo(s) urg.</span>
              <span class="badge badge-codex">\${github.length} PR/issue</span>
            </span>
          </summary>
          <div class="rundown-body">
            \${nextHtml}
            \${snap.summary ? '<p class="rundown-summary-text">' + escapeHtml(snap.summary) + '</p>' : ''}
            \${diffHtml}
            <div class="rundown-mini-grid">
              \${blockersHtml}
              \${agendaHtml}
              \${emailsHtml}
              \${githubHtml}
              \${notionHtml}
            </div>
          </div>
        </details>
      \`;
    }

    function applyPortfolioPayload(fresh) {
      window.__PORTFOLIO_DATA__ = fresh;
      if (Array.isArray(fresh.roots)) window.__ROOTS_CONFIG__ = fresh.roots;
      if (fresh.activeRoot) window.__ACTIVE_ROOT__ = fresh.activeRoot;
      const syncEl = document.getElementById('last-sync-label');
      if (syncEl) syncEl.textContent = fresh.generatedAtLocal;
      const badgeCount = document.getElementById('nav-project-count');
      if (badgeCount) badgeCount.textContent = fresh.metrics.totalProjects + ' Proyectos';
      renderLegend(fresh);
      renderRootsControls();
      renderKpis(fresh);
      renderOptionalRundown(fresh);
      renderOverviewBars(fresh);
      renderProjects();
    }

    async function refreshFromApiOrReload(targetRoot = null) {
      const rootParam = targetRoot || window.__ACTIVE_ROOT__;
      const query = rootParam ? '?root=' + encodeURIComponent(rootParam) : '';
      try {
        const res = await fetch('/api/portfolio' + query, { cache: 'no-store' });
        if (res.ok) {
          const fresh = await res.json();
          applyPortfolioPayload(fresh);
          return;
        }
      } catch {
        // Modo file:// estático
      }
      window.location.reload();
    }

    async function runOnDemandWebProbes() {
      const btn = document.getElementById('btn-probe-web');
      if (btn) {
        btn.disabled = true;
        btn.textContent = '⏳ Sondeando…';
      }
      try {
        const res = await fetch('/api/probe?root=' + encodeURIComponent(window.__ACTIVE_ROOT__ || ''), {
          method: 'POST',
          cache: 'no-store'
        });
        if (res.ok) {
          const payload = await res.json();
          if (payload.portfolio) applyPortfolioPayload(payload.portfolio);
        }
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.textContent = '🌐 Sondear Web';
        }
      }
    }

    document.addEventListener('click', async (e) => {
      const scrollBtn = e.target.closest('[data-scroll-target]');
      if (scrollBtn) {
        document.getElementById(scrollBtn.getAttribute('data-scroll-target'))?.scrollIntoView({ behavior: 'smooth' });
        return;
      }

      const viewBtn = e.target.closest('[data-branch-view]');
      if (viewBtn) {
        setProjectBranchView(viewBtn.getAttribute('data-project-id'), viewBtn.getAttribute('data-branch-view'));
        return;
      }

      const globalBtn = e.target.closest('[data-global-branch-view]');
      if (globalBtn) {
        setGlobalBranchView(globalBtn.getAttribute('data-global-branch-view'));
        return;
      }

      const dagGroup = e.target.closest('[data-dag-hash]');
      if (dagGroup) {
        selectDagCommit(dagGroup.getAttribute('data-dag-project'), dagGroup.getAttribute('data-dag-hash'));
        return;
      }

      const activateBtn = e.target.closest('[data-activate-root]');
      if (activateBtn) {
        const nextPath = activateBtn.getAttribute('data-activate-root');
        await refreshFromApiOrReload(nextPath);
        document.getElementById('roots-dialog')?.close();
        return;
      }

      const deleteBtn = e.target.closest('[data-delete-root]');
      if (deleteBtn) {
        const rootId = deleteBtn.getAttribute('data-delete-root');
        const errEl = document.getElementById('root-form-error');
        if (errEl) errEl.textContent = '';
        const res = await fetch('/api/roots?id=' + encodeURIComponent(rootId), { method: 'DELETE' });
        const payload = await res.json();
        if (!res.ok) {
          if (errEl) errEl.textContent = payload.error || 'No se pudo eliminar la carpeta.';
          return;
        }
        window.__ROOTS_CONFIG__ = payload.roots;
        window.__ACTIVE_ROOT__ = payload.activeRoot;
        await refreshFromApiOrReload(payload.activeRoot);
      }
    });

    document.addEventListener('keydown', (e) => {
      const dagGroup = e.target.closest('[data-dag-hash]');
      if (dagGroup && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        selectDagCommit(dagGroup.getAttribute('data-dag-project'), dagGroup.getAttribute('data-dag-hash'));
      }
    });

    document.getElementById('root-selector')?.addEventListener('change', (e) => {
      refreshFromApiOrReload(e.target.value);
    });

    const rootsDialog = document.getElementById('roots-dialog');
    document.getElementById('btn-manage-roots')?.addEventListener('click', () => {
      renderRootsControls();
      rootsDialog?.showModal();
    });
    document.getElementById('btn-close-roots-dialog')?.addEventListener('click', () => rootsDialog?.close());
    document.getElementById('btn-probe-web')?.addEventListener('click', () => runOnDemandWebProbes());

    if (rootsDialog && !('closedBy' in HTMLDialogElement.prototype)) {
      const isOutside = (ev, dlg) => {
        const r = dlg.getBoundingClientRect();
        return ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom;
      };
      let pressedOut = false;
      rootsDialog.addEventListener('pointerdown', (ev) => { pressedOut = isOutside(ev, rootsDialog); });
      rootsDialog.addEventListener('pointerup', (ev) => { if (pressedOut && isOutside(ev, rootsDialog)) rootsDialog.close(); });
    }

    document.getElementById('add-root-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const pathInput = document.getElementById('new-root-path');
      const labelInput = document.getElementById('new-root-label');
      const errEl = document.getElementById('root-form-error');
      if (errEl) errEl.textContent = '';

      try {
        const res = await fetch('/api/roots', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            path: pathInput?.value || '',
            label: labelInput?.value || ''
          })
        });
        const payload = await res.json();
        if (!res.ok) {
          if (errEl) errEl.textContent = payload.error || 'Ruta inválida.';
          return;
        }
        window.__ROOTS_CONFIG__ = payload.roots;
        if (pathInput) pathInput.value = '';
        if (labelInput) labelInput.value = '';
        await refreshFromApiOrReload(payload.addedPath || payload.activeRoot);
        rootsDialog?.close();
      } catch {
        if (errEl) errEl.textContent = 'Esta función requiere el servidor local activo (npm start).';
      }
    });

    // Inicializar vista
    renderLegend(window.__PORTFOLIO_DATA__);
    renderRootsControls();
    renderKpis(window.__PORTFOLIO_DATA__);
    renderOptionalRundown(window.__PORTFOLIO_DATA__);
    renderOverviewBars(window.__PORTFOLIO_DATA__);
    renderProjects();

    if (window.location.protocol.startsWith('http')) {
      try {
        const evtSource = new EventSource('/api/events');
        evtSource.onmessage = (event) => {
          if (event.data === 'updated') {
            refreshFromApiOrReload();
          }
        };
      } catch {
        // Ignorar en modo estático
      }
    }
  `;
}
