/**
 * Shared zero-dependency SVG visualization engine for GitBranches:
 * - Graphical Worktree & Agent Lane Topology SVG (`renderBranchTopologySvg`)
 * - Interactive Commit DAG SVG + Inspector (`renderBranchDagSvg`)
 *
 * Used identically by:
 * 1) GitBranches standalone Web Dashboard (`src/ui/client-script.mjs`)
 * 2) GitBranches MCP Apps (`mcp/ui/portfolio-app.mjs`)
 * 3) Node.js tests / SSR checks
 *
 * All functions are self-contained without module-scope imports so
 * `getBrowserSvgGraphBundle()` can embed the exact same implementation into
 * the zero-dependency standalone dashboard without duplicating code.
 */

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function truncateText(str, maxLen) {
  const s = String(str ?? '');
  return s.length > maxLen ? s.slice(0, Math.max(1, maxLen - 1)) + '…' : s;
}

export function hexToRgba(hex, alpha) {
  const clean = String(hex || '').replace('#', '');
  if (clean.length !== 6) return 'rgba(56, 189, 248, ' + alpha + ')';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
    return 'rgba(56, 189, 248, ' + alpha + ')';
  }
  return 'rgba(' + r + ', ' + g + ', ' + b + ', ' + alpha + ')';
}

export function resolveAgentStyle(agentLabelOrId, agents = [], fallbackColor = null) {
  const key = String(agentLabelOrId || '').toLowerCase();
  if (!key || key === 'main' || key === 'base' || key === 'compartido' || key === 'mixto') {
    return { color: '#34d399', bg: 'rgba(52, 211, 153, 0.12)', border: 'rgba(52, 211, 153, 0.38)' };
  }
  const list = Array.isArray(agents) ? agents : [];
  const match = list.find(
    (ag) => String(ag.id || '').toLowerCase() === key || String(ag.label || '').toLowerCase() === key
  );
  const color = match?.color || fallbackColor || '#94a3b8';
  return {
    color,
    bg: hexToRgba(color, 0.13),
    border: hexToRgba(color, 0.4)
  };
}

/**
 * Vista 1: Diagrama esquemático adaptable a N agentes/worktrees configurados + rama raíz.
 */
export function renderBranchTopologySvg(proj, options = {}) {
  const agents = Array.isArray(options.agents) ? options.agents : [];
  const mainTree = proj?.git?.agentTrees?.main || { branch: 'main', head: 'N/A', dirtyCount: 0 };
  const lanes = Array.isArray(proj?.git?.agentLanes) ? proj.git.agentLanes : [];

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
      const mainStroke = mainTree.dirtyCount > 0 ? 'var(--svg-warn, #fbbf24)' : 'var(--svg-main, #34d399)';
      return `
        <line x1="34" y1="${y}" x2="726" y2="${y}" stroke="rgba(52,211,153,0.48)" stroke-width="3" />
        <circle cx="110" cy="${y}" r="6.5" fill="var(--svg-main, #34d399)" />
        <text x="110" y="${y + 18}" fill="var(--svg-muted, #94a3b8)" font-size="10" text-anchor="middle" font-family="monospace">base</text>
        <circle cx="330" cy="${y}" r="8" fill="${mainStroke}" stroke="var(--svg-node-ring, #060a12)" stroke-width="2" />
        <text x="330" y="${y - 14}" fill="${mainStroke}" font-size="11" font-weight="bold" text-anchor="middle" font-family="monospace">
          ${escapeHtml(mainTree.branch)} (${escapeHtml(mainStatus)})
        </text>
      `;
    }

    const lane = entry.lane;
    const color = lane.color || '#38bdf8';
    const isActive = Boolean(lane.worktreePath || (lane.head && lane.branch && !String(lane.branch).startsWith('Sin rama')));
    const status = formatLaneStatus(lane, isActive);
    const label = truncateText(lane.label + ': ' + lane.branch + ' (' + (lane.head || '') + ' · ' + status + ')', 68);
    const nodeX = 530 + ((idx % 2) * 35);
    const labelY = y < mainY ? y - 12 : y + 18;

    return `
      <line x1="34" y1="${y}" x2="726" y2="${y}" stroke="${hexToRgba(color, 0.24)}" stroke-width="2" stroke-dasharray="5,5" />
      ${isActive ? `
        <path d="M 110 ${mainY} C 170 ${mainY}, 190 ${y}, 260 ${y} L ${nodeX} ${y}" fill="none" stroke="${escapeHtml(color)}" stroke-width="2.5" />
        ${lane.ahead === 0 && lane.behind === 0 ? `<path d="M ${nodeX} ${y} C ${nodeX + 35} ${y}, ${nodeX + 50} ${mainY}, ${nodeX + 95} ${mainY}" fill="none" stroke="${escapeHtml(color)}" stroke-width="1.8" stroke-dasharray="3,3" />` : ''}
        <circle cx="${nodeX}" cy="${y}" r="7.5" fill="${escapeHtml(color)}" stroke="var(--svg-node-ring, #060a12)" stroke-width="2" />
        <text x="485" y="${labelY}" fill="${escapeHtml(color)}" font-size="10.5" font-weight="bold" text-anchor="middle" font-family="monospace">${escapeHtml(label)}</text>
      ` : `
        <text x="485" y="${y + 4}" fill="var(--svg-muted, #8da2be)" font-size="10.5" text-anchor="middle" font-family="monospace">Carril ${escapeHtml(lane.label)}: Sin rama/worktree separado</text>
      `}
    `;
  }).join('');

  const allBranches = proj?.git?.branches || [];
  const showChips = options.showBranchChips !== false;
  const extraChips = showChips && allBranches.length > 0
    ? '<div class="extra-branches-strip">' +
        allBranches.map((b) => {
          const st = resolveAgentStyle(b.agent, agents, b.agentColor || '#fbbf24');
          const delta = (b.ahead > 0 ? ' +' + b.ahead : '') + (b.behind > 0 ? ' -' + b.behind : '');
          return '<span class="branch-chip mono" style="color:' + escapeHtml(st.color) + '; border-color:' + escapeHtml(st.border) + '; background:' + escapeHtml(st.bg) + ';">' + escapeHtml(b.name) + escapeHtml(delta) + '</span>';
        }).join('') +
      '</div>'
    : '';

  return `
    <div class="svg-tree-wrap">
      <svg viewBox="0 0 760 ${svgHeight}" width="100%" height="${svgHeight}" role="img" aria-label="Diagrama de carriles Git para ${escapeHtml(proj.shortName || proj.folder)}" xmlns="http://www.w3.org/2000/svg">
        ${laneSvgParts}
      </svg>
      ${extraChips}
    </div>
  `;
}

/**
 * Vista 2: Grafo DAG real interactivo de commits, bifurcaciones, merges y worktrees.
 */
export function renderBranchDagSvg(proj, options = {}) {
  const agents = Array.isArray(options.agents) ? options.agents : [];
  const dag = proj?.git?.dag;
  if (!dag || !Array.isArray(dag.nodes) || dag.nodes.length === 0) {
    return `
      <div class="dag-viewport">
        <div class="dag-empty">
          Sin commits registrados todavía para construir el grafo DAG.
        </div>
      </div>
    `;
  }

  const maxRows = Number.isInteger(options.maxRows) && options.maxRows > 0
    ? options.maxRows
    : dag.nodes.length;
  const nodes = dag.nodes.slice(0, maxRows);
  const visibleRowLimit = nodes.length;
  const edges = (dag.edges || []).filter((e) => e.fromRow < visibleRowLimit && e.toRow < visibleRowLimit);
  const laneCount = Math.max(1, dag.laneCount || 1);
  const rowH = options.compact ? 26 : 30;
  const padTop = 14;
  const laneSpacing = options.compact ? 18 : 22;
  const graphLeft = 18;
  const graphWidth = Math.max(72, graphLeft + laneCount * laneSpacing + 16);
  const svgWidth = Math.max(options.compact ? 640 : 720, graphWidth + (options.compact ? 540 : 620));
  const svgHeight = padTop + nodes.length * rowH + 14;
  const selectedHash = options.selectedHash || nodes[0]?.hash;

  const laneX = (lane) => graphLeft + lane * laneSpacing;
  const rowY = (row) => padTop + row * rowH + 10;

  const edgesSvg = edges.map((e) => {
    const x1 = laneX(e.fromLane);
    const y1 = rowY(e.fromRow);
    const x2 = laneX(e.toLane);
    const y2 = rowY(e.toRow);
    if (x1 === x2) {
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${escapeHtml(e.color)}" stroke-width="2.2" stroke-opacity="0.82" />`;
    }
    const midY = y1 + Math.min(24, (y2 - y1) * 0.5);
    return `<path d="M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${y1 + 6}, ${x2} ${y2}" fill="none" stroke="${escapeHtml(e.color)}" stroke-width="${e.isMerge ? '2' : '2.2'}" ${e.isMerge ? 'stroke-dasharray="4 3"' : ''} stroke-opacity="0.88" />`;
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
    const maxSubj = Math.max(22, (options.compact ? 54 : 66) - refPrefix.length);
    const subjText = truncateText(n.subject, maxSubj);

    return `
      <g class="dag-row-group ${isSelected ? 'is-selected' : ''}" role="button" tabindex="0" data-dag-project="${escapeHtml(proj.id || proj.folder)}" data-dag-hash="${escapeHtml(n.hash)}" aria-label="Commit ${escapeHtml(n.hash)}: ${escapeHtml(n.subject)}">
        <rect class="dag-row-btn" x="4" y="${cy - 12}" width="${svgWidth - 8}" height="${rowH - 4}" rx="6" />
        ${isSelected ? `<circle cx="${cx}" cy="${cy}" r="9" fill="none" stroke="${escapeHtml(n.color)}" stroke-width="1.5" stroke-opacity="0.6" />` : ''}
        <circle cx="${cx}" cy="${cy}" r="${n.isMerge ? 5.8 : 5}" fill="${n.isMerge ? 'var(--svg-node-ring, #060a12)' : escapeHtml(n.color)}" stroke="${escapeHtml(n.color)}" stroke-width="${n.isMerge ? 2.5 : 1.5}" />
        <text x="${textX}" y="${cy + 4}" fill="var(--svg-text-strong, #f8fafc)" font-size="11" font-weight="700" font-family="monospace">${escapeHtml(n.hash)}</text>
        ${refPrefix ? `<text x="${textX + 64}" y="${cy + 4}" fill="${escapeHtml(n.color)}" font-size="10.5" font-weight="700" font-family="monospace">${escapeHtml(truncateText(refPrefix, 34))}</text>` : ''}
        <text x="${textX + (refPrefix ? Math.min(265, 72 + refPrefix.length * 6.4) : 64)}" y="${cy + 4}" fill="var(--svg-text, #e2e8f0)" font-size="11.2" font-family="var(--font-sans, Inter, Segoe UI, sans-serif)">${escapeHtml(subjText)}</text>
        <text x="${svgWidth - 14}" y="${cy + 4}" fill="var(--svg-muted, #8da2be)" font-size="10.2" text-anchor="end" font-family="monospace">${escapeHtml(n.date)}</text>
      </g>
    `;
  }).join('');

  const showInspector = options.showInspector !== false;
  const selectedNode = nodes.find((n) => n.hash === selectedHash) || nodes[0];
  const selStyle = selectedNode ? resolveAgentStyle(selectedNode.agentId || selectedNode.agent, agents, selectedNode.color) : null;
  const inspectorHtml = showInspector && selectedNode ? `
    <div class="dag-inspector">
      <div class="dag-inspector-top">
        <div class="dag-inspector-badges">
          <span class="badge" style="background:${escapeHtml(selStyle.bg)}; color:${escapeHtml(selStyle.color)}; border:1px solid ${escapeHtml(selStyle.border)};">${escapeHtml(selectedNode.agent)}</span>
          <code class="mono dag-inspector-hash">${escapeHtml(selectedNode.hash)}</code>
          ${selectedNode.isMerge ? '<span class="badge badge-amber">Merge Commit</span>' : ''}
          ${selectedNode.taskId ? '<span class="badge badge-neutral mono">' + escapeHtml(selectedNode.taskId) + '</span>' : ''}
        </div>
        <span class="mono dag-inspector-lane">${escapeHtml(selectedNode.date)} · Carril #${selectedNode.lane + 1}</span>
      </div>
      <div class="dag-inspector-msg">${escapeHtml(selectedNode.subject)}</div>
      <div class="dag-inspector-meta">
        <span><strong>Padres:</strong> <code class="mono">${selectedNode.parents.length > 0 ? escapeHtml(selectedNode.parents.join(', ')) : 'Commit raíz'}</code></span>
        ${selectedNode.refs ? '<span><strong>Refs:</strong> <code class="mono">' + escapeHtml(selectedNode.refs) + '</code></span>' : ''}
        ${(selectedNode.worktreeBadges || []).length > 0 ? '<span><strong>Worktree:</strong> ' + selectedNode.worktreeBadges.map((w) => escapeHtml((w.roleLabel || w.role) + ' (' + w.branch + (w.dirtyCount > 0 ? ', ' + w.dirtyCount + ' mod.' : '') + ')')).join(', ') + '</span>' : ''}
      </div>
    </div>
  ` : '';

  return `
    <div class="dag-viewport">
      <div class="dag-header-bar">
        <span><strong>Grafo Real (DAG)</strong> · ${nodes.length} de ${dag.totalCommitsConsidered || nodes.length} commits · ${laneCount} carril(es)</span>
        <span>Clic o Enter en un commit para inspeccionarlo</span>
      </div>
      <div class="dag-scroll">
        <svg viewBox="0 0 ${svgWidth} ${svgHeight}" width="${svgWidth}" height="${svgHeight}" role="img" aria-label="Grafo DAG interactivo de commits para ${escapeHtml(proj.shortName || proj.folder)}" xmlns="http://www.w3.org/2000/svg">
          ${edgesSvg}
          ${rowsSvg}
        </svg>
      </div>
      ${inspectorHtml}
    </div>
  `;
}

/**
 * Serializes the shared pure SVG visualization helpers for inline inclusion in
 * the zero-dependency standalone dashboard HTML without duplicating code.
 */
export function getBrowserSvgGraphBundle() {
  return [
    escapeHtml,
    truncateText,
    hexToRgba,
    resolveAgentStyle,
    renderBranchTopologySvg,
    renderBranchDagSvg
  ]
    .map((fn) => fn.toString())
    .join('\n\n');
}
