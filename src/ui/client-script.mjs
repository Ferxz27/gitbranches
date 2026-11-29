export function buildClientScript({ safeJson, safeRootsJson, safeActiveRootJson }) {
  return `
    window.__PORTFOLIO_DATA__ = ${safeJson};
    window.__ROOTS_CONFIG__ = ${safeRootsJson};
    window.__ACTIVE_ROOT__ = ${safeActiveRootJson};

    let currentFilter = 'all';
    let globalBranchViewMode = 'dag';
    const branchViewByProject = new Map();
    const selectedCommitByProject = new Map();

    function escapeHtml(str) {
      return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }

    function truncateText(str, maxLen) {
      const s = String(str ?? '');
      return s.length > maxLen ? s.slice(0, maxLen - 1) + '…' : s;
    }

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

    function hexToRgba(hex, alpha) {
      const clean = String(hex || '').replace('#', '');
      if (clean.length !== 6) return 'rgba(56, 189, 248, ' + alpha + ')';
      const r = parseInt(clean.slice(0, 2), 16);
      const g = parseInt(clean.slice(2, 4), 16);
      const b = parseInt(clean.slice(4, 6), 16);
      return 'rgba(' + r + ', ' + g + ', ' + b + ', ' + alpha + ')';
    }

    function getConfiguredAgents() {
      return Array.isArray(window.__PORTFOLIO_DATA__?.agents) ? window.__PORTFOLIO_DATA__.agents : [];
    }

    function resolveAgentStyle(agentLabelOrId, fallbackColor = null) {
      const key = String(agentLabelOrId || '').toLowerCase();
      if (!key || key === 'main' || key === 'base' || key === 'compartido' || key === 'mixto') {
        return { color: '#34d399', bg: 'rgba(52, 211, 153, 0.12)', border: 'rgba(52, 211, 153, 0.38)' };
      }
      const match = getConfiguredAgents().find(
        (ag) => ag.id.toLowerCase() === key || ag.label.toLowerCase() === key
      );
      const color = match?.color || fallbackColor || '#94a3b8';
      return {
        color,
        bg: hexToRgba(color, 0.13),
        border: hexToRgba(color, 0.4)
      };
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

    /**
     * Vista 1: Diagrama esquemático adaptable a N agentes configurados + rama raíz.
     */
    function renderBranchTopologySvg(proj) {
      const mainTree = proj.git.agentTrees.main;
      const lanes = Array.isArray(proj.git.agentLanes) ? proj.git.agentLanes : [];

      const formatLaneStatus = (lane, isActive) => {
        if (!isActive) return 'sin rama/worktree activo';
        const parts = [];
        if (lane.ahead > 0) parts.push('+' + lane.ahead + ' ahead');
        if (lane.behind > 0) parts.push('-' + lane.behind + ' behind');
        if (lane.ahead === 0 && lane.behind === 0) parts.push('al día con main');
        if (lane.dirtyCount > 0) parts.push(lane.dirtyCount + ' mod.');
        if ((lane.extraBranches?.length || 0) > 0) parts.push('+' + lane.extraBranches.length + ' extra');
        return parts.join(' · ');
      };

      const mainStatus = mainTree.dirtyCount > 0
        ? (mainTree.head || 'N/A') + ' · ' + mainTree.dirtyCount + ' mod.'
        : (mainTree.head || 'N/A');

      const rowHeight = 42;
      const topPad = 30;
      const mainIdx = Math.floor(lanes.length / 2);
      const orderedRows = [];
      for (let i = 0; i < lanes.length; i += 1) {
        if (i === mainIdx) orderedRows.push({ kind: 'main' });
        orderedRows.push({ kind: 'agent', lane: lanes[i] });
      }
      if (lanes.length === 0) orderedRows.push({ kind: 'main' });

      const svgHeight = Math.max(96, topPad + orderedRows.length * rowHeight + 12);
      const mainRowPos = orderedRows.findIndex((r) => r.kind === 'main');
      const mainY = topPad + mainRowPos * rowHeight;

      const laneSvgParts = orderedRows.map((entry, idx) => {
        const y = topPad + idx * rowHeight;
        if (entry.kind === 'main') {
          return \`
            <line x1="34" y1="\${y}" x2="726" y2="\${y}" stroke="rgba(52,211,153,0.48)" stroke-width="3" />
            <circle cx="110" cy="\${y}" r="6.5" fill="#34d399" />
            <text x="110" y="\${y + 18}" fill="#94a3b8" font-size="10" text-anchor="middle" font-family="monospace">base</text>
            <circle cx="330" cy="\${y}" r="8" fill="\${mainTree.dirtyCount > 0 ? '#fbbf24' : '#34d399'}" stroke="#060a12" stroke-width="2" />
            <text x="330" y="\${y - 14}" fill="\${mainTree.dirtyCount > 0 ? '#fbbf24' : '#34d399'}" font-size="11" font-weight="bold" text-anchor="middle" font-family="monospace">
              \${escapeHtml(mainTree.branch)} (\${escapeHtml(mainStatus)})
            </text>
          \`;
        }

        const lane = entry.lane;
        const color = lane.color || '#38bdf8';
        const isActive = Boolean(lane.worktreePath || (lane.head && lane.branch && !lane.branch.startsWith('Sin rama')));
        const status = formatLaneStatus(lane, isActive);
        const label = truncateText(lane.label + ': ' + lane.branch + ' (' + (lane.head || '') + ' · ' + status + ')', 68);
        const nodeX = 530 + ((idx % 2) * 35);
        const labelY = y < mainY ? y - 12 : y + 18;

        return \`
          <line x1="34" y1="\${y}" x2="726" y2="\${y}" stroke="\${hexToRgba(color, 0.24)}" stroke-width="2" stroke-dasharray="5,5" />
          \${isActive ? \`
            <path d="M 110 \${mainY} C 170 \${mainY}, 190 \${y}, 260 \${y} L \${nodeX} \${y}" fill="none" stroke="\${color}" stroke-width="2.5" />
            \${lane.ahead === 0 && lane.behind === 0 ? \`<path d="M \${nodeX} \${y} C \${nodeX + 35} \${y}, \${nodeX + 50} \${mainY}, \${nodeX + 95} \${mainY}" fill="none" stroke="\${color}" stroke-width="1.8" stroke-dasharray="3,3" />\` : ''}
            <circle cx="\${nodeX}" cy="\${y}" r="7.5" fill="\${color}" stroke="#060a12" stroke-width="2" />
            <text x="485" y="\${labelY}" fill="\${color}" font-size="10.5" font-weight="bold" text-anchor="middle" font-family="monospace">\${escapeHtml(label)}</text>
          \` : \`
            <text x="485" y="\${y + 4}" fill="#8da2be" font-size="10.5" text-anchor="middle" font-family="monospace">Carril \${escapeHtml(lane.label)}: Sin rama/worktree separado</text>
          \`}
        \`;
      }).join('');

      const allBranches = proj.git.branches || [];
      const extraChips = allBranches.length > 0
        ? '<div class="extra-branches-strip">' +
            allBranches.map((b) => {
              const st = resolveAgentStyle(b.agent, b.agentColor || '#fbbf24');
              const delta = (b.ahead > 0 ? ' +' + b.ahead : '') + (b.behind > 0 ? ' -' + b.behind : '');
              return '<span class="branch-chip mono" style="color:' + st.color + '; border-color:' + st.border + '; background:' + st.bg + ';">' + escapeHtml(b.name) + escapeHtml(delta) + '</span>';
            }).join('') +
          '</div>'
        : '';

      return \`
        <div class="svg-tree-wrap">
          <svg viewBox="0 0 760 \${svgHeight}" width="100%" height="\${svgHeight}" role="img" aria-label="Diagrama de carriles Git para \${escapeHtml(proj.shortName || proj.folder)}" xmlns="http://www.w3.org/2000/svg">
            \${laneSvgParts}
          </svg>
          \${extraChips}
        </div>
      \`;
    }

    /**
     * Vista 2: Grafo DAG real interactivo de commits, bifurcaciones, merges y worktrees.
     */
    function renderBranchDagSvg(proj) {
      const dag = proj.git.dag;
      if (!dag || !Array.isArray(dag.nodes) || dag.nodes.length === 0) {
        return \`
          <div class="dag-viewport">
            <div style="padding: 1.25rem; color: var(--text-muted); font-size: 0.82rem; text-align: center;">
              Sin commits registrados todavía para construir el grafo DAG.
            </div>
          </div>
        \`;
      }

      const nodes = dag.nodes;
      const edges = dag.edges || [];
      const laneCount = Math.max(1, dag.laneCount || 1);
      const rowH = 30;
      const padTop = 16;
      const laneSpacing = 22;
      const graphLeft = 20;
      const graphWidth = Math.max(76, graphLeft + laneCount * laneSpacing + 18);
      const svgWidth = Math.max(720, graphWidth + 620);
      const svgHeight = padTop + nodes.length * rowH + 14;
      const selectedHash = selectedCommitByProject.get(proj.id) || nodes[0]?.hash;

      const laneX = (lane) => graphLeft + lane * laneSpacing;
      const rowY = (row) => padTop + row * rowH + 10;

      const edgesSvg = edges.map((e) => {
        const x1 = laneX(e.fromLane);
        const y1 = rowY(e.fromRow);
        const x2 = laneX(e.toLane);
        const y2 = rowY(e.toRow);
        if (x1 === x2) {
          return \`<line x1="\${x1}" y1="\${y1}" x2="\${x2}" y2="\${y2}" stroke="\${e.color}" stroke-width="2.2" stroke-opacity="0.82" />\`;
        }
        const midY = y1 + Math.min(24, (y2 - y1) * 0.5);
        return \`<path d="M \${x1} \${y1} C \${x1} \${midY}, \${x2} \${y1 + 6}, \${x2} \${y2}" fill="none" stroke="\${e.color}" stroke-width="\${e.isMerge ? '2' : '2.2'}" \${e.isMerge ? 'stroke-dasharray="4 3"' : ''} stroke-opacity="0.88" />\`;
      }).join('');

      const rowsSvg = nodes.map((n) => {
        const cx = laneX(n.lane);
        const cy = rowY(n.row);
        const isSelected = selectedHash === n.hash;
        const textX = graphWidth + 8;

        const branchTags = (n.branchBadges || []).slice(0, 3).map((b) => {
          const delta = (b.ahead > 0 ? ' +' + b.ahead : '') + (b.behind > 0 ? ' -' + b.behind : '');
          return '[' + b.name + delta + ']';
        }).join(' ');

        const wtTag = (n.worktreeBadges || []).length > 0
          ? ' ⚙' + n.worktreeBadges.map((w) => w.roleLabel || (w.role === 'shared_main' ? 'main' : w.role)).join('+')
          : '';

        const refPrefix = branchTags ? branchTags + wtTag + ' ' : (wtTag ? wtTag.trim() + ' ' : '');
        const maxSubj = Math.max(24, 66 - refPrefix.length);
        const subjText = truncateText(n.subject, maxSubj);

        return \`
          <g class="dag-row-group \${isSelected ? 'is-selected' : ''}" role="button" tabindex="0" data-dag-project="\${escapeHtml(proj.id)}" data-dag-hash="\${escapeHtml(n.hash)}" aria-label="Commit \${escapeHtml(n.hash)}: \${escapeHtml(n.subject)}">
            <rect class="dag-row-btn" x="4" y="\${cy - 13}" width="\${svgWidth - 8}" height="26" rx="6" />
            \${isSelected ? \`<circle cx="\${cx}" cy="\${cy}" r="9" fill="none" stroke="\${n.color}" stroke-width="1.5" stroke-opacity="0.6" />\` : ''}
            <circle cx="\${cx}" cy="\${cy}" r="\${n.isMerge ? 5.8 : 5}" fill="\${n.isMerge ? '#060a12' : n.color}" stroke="\${n.color}" stroke-width="\${n.isMerge ? 2.5 : 1.5}" />
            <text x="\${textX}" y="\${cy + 4}" fill="#f8fafc" font-size="11" font-weight="700" font-family="monospace">\${escapeHtml(n.hash)}</text>
            \${refPrefix ? \`<text x="\${textX + 66}" y="\${cy + 4}" fill="\${n.color}" font-size="10.5" font-weight="700" font-family="monospace">\${escapeHtml(truncateText(refPrefix, 34))}</text>\` : ''}
            <text x="\${textX + (refPrefix ? Math.min(265, 74 + refPrefix.length * 6.4) : 66)}" y="\${cy + 4}" fill="#e2e8f0" font-size="11.2" font-family="Inter, Segoe UI, sans-serif">\${escapeHtml(subjText)}</text>
            <text x="\${svgWidth - 14}" y="\${cy + 4}" fill="#8da2be" font-size="10.2" text-anchor="end" font-family="monospace">\${escapeHtml(n.date)}</text>
          </g>
        \`;
      }).join('');

      const selectedNode = nodes.find((n) => n.hash === selectedHash) || nodes[0];
      const selStyle = selectedNode ? resolveAgentStyle(selectedNode.agentId || selectedNode.agent, selectedNode.color) : null;
      const inspectorHtml = selectedNode ? \`
        <div class="dag-inspector">
          <div class="dag-inspector-top">
            <div style="display:flex; align-items:center; gap:0.45rem; flex-wrap:wrap;">
              <span class="badge" style="background:\${selStyle.bg}; color:\${selStyle.color}; border:1px solid \${selStyle.border};">\${escapeHtml(selectedNode.agent)}</span>
              <code class="mono" style="color:#fff; font-weight:800;">\${escapeHtml(selectedNode.hash)}</code>
              \${selectedNode.isMerge ? '<span class="badge badge-amber">Merge Commit</span>' : ''}
              \${selectedNode.taskId ? '<span class="badge badge-neutral mono">' + escapeHtml(selectedNode.taskId) + '</span>' : ''}
            </div>
            <span class="mono" style="color:var(--text-dim); font-size:0.74rem;">\${escapeHtml(selectedNode.date)} · Carril #\${selectedNode.lane + 1}</span>
          </div>
          <div class="dag-inspector-msg">\${escapeHtml(selectedNode.subject)}</div>
          <div class="dag-inspector-meta">
            <span><strong>Padres:</strong> <code class="mono">\${selectedNode.parents.length > 0 ? escapeHtml(selectedNode.parents.join(', ')) : 'Commit raíz'}</code></span>
            \${selectedNode.refs ? '<span><strong>Refs:</strong> <code class="mono">' + escapeHtml(selectedNode.refs) + '</code></span>' : ''}
            \${(selectedNode.worktreeBadges || []).length > 0 ? '<span><strong>Worktree:</strong> ' + selectedNode.worktreeBadges.map((w) => escapeHtml((w.roleLabel || w.role) + ' (' + w.branch + (w.dirtyCount > 0 ? ', ' + w.dirtyCount + ' mod.' : '') + ')')).join(', ') + '</span>' : ''}
          </div>
        </div>
      \` : '';

      return \`
        <div class="dag-viewport">
          <div class="dag-header-bar">
            <span><strong>Grafo Real (DAG)</strong> · \${nodes.length} de \${dag.totalCommitsConsidered || nodes.length} commits · \${laneCount} carril(es)</span>
            <span>Haz clic o usa Enter en un commit para inspeccionarlo</span>
          </div>
          <div class="dag-scroll">
            <svg viewBox="0 0 \${svgWidth} \${svgHeight}" width="\${svgWidth}" height="\${svgHeight}" role="img" aria-label="Grafo DAG interactivo de commits para \${escapeHtml(proj.shortName || proj.folder)}" xmlns="http://www.w3.org/2000/svg">
              \${edgesSvg}
              \${rowsSvg}
            </svg>
          </div>
          \${inspectorHtml}
        </div>
      \`;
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

                \${viewMode === 'dag' ? renderBranchDagSvg(p) : renderBranchTopologySvg(p)}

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
                      const st = resolveAgentStyle(c.agentId || c.agent, c.agentColor);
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
                    const st = resolveAgentStyle(t.agent);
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
