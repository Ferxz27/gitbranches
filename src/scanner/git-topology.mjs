import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { normalizeAgentsConfig } from '../config.mjs';

const EXTRA_LANE_PALETTE = [
  '#fbbf24', // amber
  '#f472b6', // pink
  '#2dd4bf', // teal
  '#fb923c', // orange
  '#60a5fa', // blue
  '#a3e635'  // lime
];

export function runGit(cwd, args, timeoutMs = 6000) {
  try {
    const env = { ...process.env };
    delete env.GIT_DIR;
    delete env.GIT_WORK_TREE;
    delete env.GIT_INDEX_FILE;
    delete env.GIT_PREFIX;
    delete env.GIT_COMMON_DIR;
    return execFileSync('git', args, {
      cwd,
      env,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: timeoutMs
    }).trim();
  } catch {
    return '';
  }
}

export function classifyBranchAgent(branchName, agents = []) {
  if (!branchName) return 'main';
  const lower = String(branchName).toLowerCase();
  if (lower === 'main' || lower === 'master') return 'main';

  for (const ag of agents) {
    for (const prefix of ag.branchPrefixes || []) {
      if (prefix && lower.startsWith(prefix.toLowerCase())) {
        return ag.id;
      }
    }
  }
  return 'other';
}

function findAgentByKey(agentKey, agents = []) {
  if (!agentKey) return null;
  const lower = String(agentKey).toLowerCase();
  return agents.find(
    (ag) => ag.id.toLowerCase() === lower || ag.label.toLowerCase() === lower
  ) || null;
}

function colorForAgentOrLane(agentKey, laneIndex, agents = []) {
  if (!agentKey || agentKey === 'main' || agentKey === 'Base' || agentKey === 'Compartido') {
    return '#34d399';
  }
  const matched = findAgentByKey(agentKey, agents);
  if (matched?.color) return matched.color;
  return EXTRA_LANE_PALETTE[Math.max(0, laneIndex - 1) % EXTRA_LANE_PALETTE.length];
}

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Construye un grafo DAG determinista a partir de commits, ramas y worktrees
 * con asignación de carriles, aristas de fork/merge y badges visuales.
 */
export function buildCommitDag(
  commits = [],
  branches = [],
  worktrees = [],
  rootBranch = 'main',
  maxNodes = 36,
  agentsInput = undefined
) {
  const agents = normalizeAgentsConfig(agentsInput);

  if (!Array.isArray(commits) || commits.length === 0) {
    return {
      nodes: [],
      edges: [],
      laneCount: 1,
      totalCommitsConsidered: 0
    };
  }

  const slice = commits.slice(0, maxNodes);
  const hashToRow = new Map();
  slice.forEach((c, idx) => hashToRow.set(c.hash, idx));

  const branchesByCommit = new Map();
  for (const b of branches || []) {
    if (!b?.commit) continue;
    const key = b.commit.slice(0, 7);
    const list = branchesByCommit.get(key) || [];
    list.push({
      name: b.name,
      agent: b.agent || classifyBranchAgent(b.name, agents),
      ahead: b.ahead || 0,
      behind: b.behind || 0
    });
    branchesByCommit.set(key, list);
  }

  const worktreesByCommit = new Map();
  for (const wt of worktrees || []) {
    if (!wt?.head) continue;
    const key = wt.head.slice(0, 7);
    const list = worktreesByCommit.get(key) || [];
    list.push({
      role: wt.role || 'shared_main',
      roleLabel: wt.roleLabel || wt.role || 'main',
      branch: wt.branch || 'detached',
      dirtyCount: wt.dirtyCount || 0
    });
    worktreesByCommit.set(key, list);
  }

  const activeLanes = [];
  const nodes = [];
  const pendingEdges = [];
  let maxLaneUsed = 0;

  const findFreeLane = (startFrom = 0) => {
    for (let i = startFrom; i < activeLanes.length; i += 1) {
      if (activeLanes[i] === null) return i;
    }
    activeLanes.push(null);
    return activeLanes.length - 1;
  };

  for (let row = 0; row < slice.length; row += 1) {
    const commit = slice[row];
    const shortKey = commit.hash.slice(0, 7);
    const branchBadges = branchesByCommit.get(shortKey) || [];
    const worktreeBadges = worktreesByCommit.get(shortKey) || [];

    const hasMainRef =
      branchBadges.some((b) => b.name === rootBranch || b.name === 'main' || b.name === 'master') ||
      new RegExp(`\\b${escapeRegex(rootBranch)}\\b`).test(commit.refs || '');

    const matchingLanes = [];
    for (let i = 0; i < activeLanes.length; i += 1) {
      if (activeLanes[i]?.expectedHash === commit.hash) {
        matchingLanes.push(i);
      }
    }

    let lane;
    let laneColor;
    if (matchingLanes.length > 0) {
      lane = hasMainRef && matchingLanes.includes(0) ? 0 : matchingLanes[0];
      laneColor = activeLanes[lane].color;
      for (const otherLane of matchingLanes) {
        if (otherLane !== lane) {
          activeLanes[otherLane] = null;
        }
      }
    } else {
      lane = hasMainRef && (activeLanes.length === 0 || activeLanes[0] === null)
        ? (activeLanes.length === 0 ? (activeLanes.push(null), 0) : 0)
        : findFreeLane(hasMainRef ? 0 : (activeLanes.length > 0 && activeLanes[0] !== null ? 1 : 0));

      const primaryBadge = branchBadges[0];
      const semanticAgent = hasMainRef
        ? 'main'
        : primaryBadge?.agent || commit.agentId || commit.agent || 'other';
      laneColor = colorForAgentOrLane(semanticAgent, lane, agents);
    }

    if (lane > maxLaneUsed) maxLaneUsed = lane;

    const parents = Array.isArray(commit.parents) ? commit.parents.filter(Boolean) : [];
    const isMerge = parents.length > 1;

    nodes.push({
      row,
      lane,
      color: laneColor,
      hash: commit.hash,
      parents,
      date: commit.date,
      subject: commit.subject,
      refs: commit.refs,
      agent: commit.agent,
      agentId: commit.agentId || 'main',
      agentColor: commit.agentColor || laneColor,
      taskId: commit.taskId || null,
      isMerge,
      branchBadges,
      worktreeBadges
    });

    if (parents.length === 0) {
      activeLanes[lane] = null;
    } else {
      const firstParent = parents[0];
      const existingFirstLane = activeLanes.findIndex(
        (slot, idx) => idx !== lane && slot?.expectedHash === firstParent
      );

      if (existingFirstLane !== -1) {
        activeLanes[lane] = null;
        pendingEdges.push({
          fromRow: row,
          fromLane: lane,
          fromHash: commit.hash,
          toHash: firstParent,
          preferredToLane: existingFirstLane,
          color: laneColor,
          isMerge: false
        });
      } else {
        activeLanes[lane] = {
          expectedHash: firstParent,
          color: laneColor,
          agent: commit.agentId || commit.agent
        };
        pendingEdges.push({
          fromRow: row,
          fromLane: lane,
          fromHash: commit.hash,
          toHash: firstParent,
          preferredToLane: lane,
          color: laneColor,
          isMerge: false
        });
      }

      for (let pIdx = 1; pIdx < parents.length; pIdx += 1) {
        const parentHash = parents[pIdx];
        let targetLane = activeLanes.findIndex((slot) => slot?.expectedHash === parentHash);
        let edgeColor;
        if (targetLane === -1) {
          targetLane = findFreeLane(1);
          const parentCommit = slice[hashToRow.get(parentHash)];
          const parentAgent = parentCommit?.agentId || parentCommit?.agent || 'other';
          edgeColor = colorForAgentOrLane(parentAgent, targetLane, agents);
          activeLanes[targetLane] = {
            expectedHash: parentHash,
            color: edgeColor,
            agent: parentAgent
          };
          if (targetLane > maxLaneUsed) maxLaneUsed = targetLane;
        } else {
          edgeColor = activeLanes[targetLane].color;
        }

        pendingEdges.push({
          fromRow: row,
          fromLane: lane,
          fromHash: commit.hash,
          toHash: parentHash,
          preferredToLane: targetLane,
          color: edgeColor,
          isMerge: true
        });
      }
    }
  }

  const nodeByHash = new Map(nodes.map((n) => [n.hash, n]));
  const edges = [];
  for (const edge of pendingEdges) {
    const targetNode = nodeByHash.get(edge.toHash);
    if (!targetNode) continue;
    edges.push({
      fromRow: edge.fromRow,
      fromLane: edge.fromLane,
      toRow: targetNode.row,
      toLane: targetNode.lane,
      fromHash: edge.fromHash,
      toHash: edge.toHash,
      color: edge.isMerge ? targetNode.color : edge.color,
      isMerge: edge.isMerge
    });
  }

  return {
    nodes,
    edges,
    laneCount: Math.max(1, maxLaneUsed + 1),
    totalCommitsConsidered: commits.length
  };
}

function classifyWorktreeRole(nativePath, branch, agents = []) {
  const normPath = String(nativePath || '').replace(/\\/g, '/').toLowerCase();
  const branchLower = String(branch || '').toLowerCase();

  for (const ag of agents) {
    for (const prefix of ag.branchPrefixes || []) {
      if (prefix && branchLower.startsWith(prefix.toLowerCase())) {
        return { role: ag.id, roleLabel: ag.label };
      }
    }
    for (const pat of ag.worktreePatterns || []) {
      const normPat = String(pat || '').replace(/\\/g, '/').toLowerCase();
      if (normPat && normPath.includes(normPat)) {
        return { role: ag.id, roleLabel: ag.label };
      }
    }
  }

  return { role: 'shared_main', roleLabel: 'main' };
}

/**
 * Analiza un repositorio Git y sus worktrees de manera optimizada para N agentes configurables.
 */
export function inspectGitTopology(projectPath, options = {}) {
  const agents = normalizeAgentsConfig(options.agents);
  const gitDir = join(projectPath, '.git');

  if (!existsSync(gitDir)) {
    const emptyLanes = agents.map((ag) => ({
      id: ag.id,
      label: ag.label,
      color: ag.color,
      branchPrefixes: ag.branchPrefixes,
      branch: `Sin rama ${ag.label}`,
      head: null,
      worktreePath: null,
      ahead: 0,
      behind: 0,
      dirtyCount: 0,
      dirtySample: [],
      allBranches: [],
      extraBranches: [],
      commits: []
    }));
    const agentTrees = {
      main: { branch: 'N/A', head: null, status: 'Sin inicializar', dirtyCount: 0, commits: [] }
    };
    for (const lane of emptyLanes) {
      agentTrees[lane.id] = lane;
    }

    return {
      hasGit: false,
      rootBranch: 'sin-git',
      rootCommit: null,
      worktrees: [],
      branches: [],
      featureBranches: [],
      commits: [],
      dag: buildCommitDag([], [], [], 'sin-git', 36, agents),
      dirtyFilesByWorktree: {},
      coordHealth: {
        hasAhead: false,
        hasBehind: false,
        hasDirtyMain: false,
        hasDirtyWorktree: false,
        needsAttention: false,
        issues: []
      },
      agentLanes: emptyLanes,
      agentTrees
    };
  }

  const rootBranch = runGit(projectPath, ['branch', '--show-current']) || 'main';
  const rootCommit = runGit(projectPath, ['rev-parse', '--short', 'HEAD']) || null;
  const resolvedProjectPath = resolve(projectPath).toLowerCase();

  // Worktrees + único git status --porcelain por worktree
  const wtRaw = runGit(projectPath, ['worktree', 'list', '--porcelain']);
  const worktrees = [];
  const dirtyFilesByWorktree = {};
  if (wtRaw) {
    const blocks = wtRaw.split(/\r?\n\r?\n/);
    for (const block of blocks) {
      const lines = block.split(/\r?\n/);
      let wtPath = '';
      let head = '';
      let branch = 'detached';
      for (const l of lines) {
        if (l.startsWith('worktree ')) wtPath = l.slice(9).trim();
        else if (l.startsWith('HEAD ')) head = l.slice(5, 12).trim();
        else if (l.startsWith('branch refs/heads/')) branch = l.slice(18).trim();
      }
      if (wtPath) {
        const nativePath = resolve(wtPath);
        const statusLines = existsSync(nativePath)
          ? runGit(nativePath, ['status', '--porcelain']).split(/\r?\n/).filter(Boolean)
          : [];

        const dirtySet = [];
        for (const sl of statusLines) {
          const rawFile = sl.slice(3).trim();
          const normalized = rawFile.includes(' -> ') ? rawFile.split(' -> ').pop().trim() : rawFile;
          if (normalized) dirtySet.push(normalized.replace(/\\/g, '/').replace(/^"|"$/g, ''));
        }
        dirtyFilesByWorktree[nativePath.toLowerCase()] = dirtySet;

        const isRootCheckout = nativePath.toLowerCase() === resolvedProjectPath;
        const matched = classifyWorktreeRole(nativePath, branch, agents);
        const role = isRootCheckout && matched.role === 'shared_main'
          ? 'shared_main'
          : matched.role !== 'shared_main'
            ? matched.role
            : isRootCheckout
              ? 'shared_main'
              : 'worktree';
        const roleLabel = role === 'shared_main'
          ? 'main'
          : role === 'worktree'
            ? branch
            : matched.roleLabel;

        worktrees.push({
          path: nativePath,
          branch,
          head,
          role,
          roleLabel,
          dirtyCount: statusLines.length,
          dirtySample: statusLines.slice(0, 4)
        });
      }
    }
  }

  // Ramas locales (1 único comando)
  const branchRaw = runGit(projectPath, [
    'for-each-ref',
    '--format=%(refname:short)|%(objectname:short)|%(committerdate:short)|%(subject)',
    'refs/heads/'
  ]);
  const rawBranches = branchRaw
    ? branchRaw.split(/\r?\n/).filter(Boolean).map((line) => {
        const [name, commit, date, ...subjectParts] = line.split('|');
        const subject = subjectParts.join('|');
        const agent = classifyBranchAgent(name, agents);
        const matchedAgent = findAgentByKey(agent, agents);
        return {
          name,
          commit,
          date,
          subject,
          agent,
          agentColor: agent === 'main' ? '#34d399' : matchedAgent?.color || '#fbbf24'
        };
      })
    : [];

  const baseBranchObj = rawBranches.find((b) => b.name === 'main') || rawBranches.find((b) => b.name === rootBranch);
  const baseRef = baseBranchObj?.name || rootBranch;
  const baseCommit = baseBranchObj?.commit || rootCommit;

  const getAheadBehind = (branchObj) => {
    if (!branchObj?.name || branchObj.name === baseRef) return { ahead: 0, behind: 0 };
    if (baseCommit && branchObj.commit === baseCommit) return { ahead: 0, behind: 0 };
    const out = runGit(projectPath, ['rev-list', '--left-right', '--count', `${baseRef}...${branchObj.name}`]);
    if (!out) return { ahead: 0, behind: 0 };
    const [behindStr, aheadStr] = out.split(/\s+/);
    return {
      behind: parseInt(behindStr || '0', 10) || 0,
      ahead: parseInt(aheadStr || '0', 10) || 0
    };
  };

  const branches = rawBranches.map((b) => ({
    ...b,
    ...getAheadBehind(b)
  }));

  // Hashes exclusivos por agente configurado solo para ramas con ahead > 0
  const exclusiveHashesByAgent = new Map();
  for (const b of branches) {
    if (b.agent !== 'main' && b.agent !== 'other' && b.ahead > 0) {
      const onlyHashes = runGit(projectPath, ['log', '--format=%h', `${baseRef}..${b.name}`]);
      if (onlyHashes) {
        const set = exclusiveHashesByAgent.get(b.agent) || new Set();
        for (const h of onlyHashes.split(/\r?\n/).filter(Boolean)) set.add(h.trim());
        exclusiveHashesByAgent.set(b.agent, set);
      }
    }
  }

  const inferCommitAgent = ({ hash, refs, executedBy, coAuthoredBy }) => {
    const refsLower = String(refs || '').toLowerCase();

    const matchTrailerSource = (sourceText) => {
      if (!sourceText) return null;
      for (const ag of agents) {
        const trailerKeywords = Array.from(
          new Set([...(ag.commitTrailers || []), ag.label, ag.id].filter(Boolean))
        );
        if (trailerKeywords.some((kw) => new RegExp(`\\b${escapeRegex(kw)}\\b`, 'i').test(sourceText))) {
          return { agent: ag.label, agentId: ag.id, agentColor: ag.color };
        }
      }
      return null;
    };

    const byExecuted = matchTrailerSource(String(executedBy || ''));
    if (byExecuted) return byExecuted;

    const byCoAuthor = matchTrailerSource(String(coAuthoredBy || ''));
    if (byCoAuthor) return byCoAuthor;

    for (const ag of agents) {
      const hasRefPrefix = (ag.branchPrefixes || []).some((p) => p && refsLower.includes(p.toLowerCase()));
      const hasExclusive = exclusiveHashesByAgent.get(ag.id)?.has(hash);
      if (hasRefPrefix || hasExclusive) {
        return { agent: ag.label, agentId: ag.id, agentColor: ag.color };
      }
    }

    return { agent: 'Base', agentId: 'main', agentColor: '#34d399' };
  };

  const logRaw = runGit(projectPath, [
    'log',
    '--exclude=refs/stash',
    '--all',
    '--topo-order',
    '--date=short',
    '--pretty=format:%x1e%h%x1f%p%x1f%D%x1f%ad%x1f%s%x1f%(trailers:key=Executed-By,valueonly=true,separator=%x2C)%x1f%(trailers:key=Co-Authored-By,valueonly=true,separator=%x2C)',
    '-n',
    '80'
  ]);

  const commits = logRaw
    ? logRaw
        .split('\x1e')
        .map((record) => record.trim())
        .filter(Boolean)
        .map((record) => {
          const parts = record.split('\x1f');
          const hash = (parts[0] || '').trim();
          if (!/^[0-9a-f]{4,40}$/i.test(hash)) return null;
          const parents = (parts[1] || '').trim().split(/\s+/).filter(Boolean);
          const refs = (parts[2] || '').trim();
          const date = (parts[3] || '').trim();
          const subject = (parts[4] || '').trim();
          const executedBy = (parts[5] || '').replace(/\r?\n/g, ', ').trim();
          const coAuthoredBy = (parts[6] || '').replace(/\r?\n/g, ', ').trim();
          const attributed = inferCommitAgent({ hash, refs, executedBy, coAuthoredBy });
          const taskMatch = subject.match(/\(([a-zA-Z0-9_-]+)\):/);
          const taskId = taskMatch ? taskMatch[1].toUpperCase() : null;

          return {
            hash,
            parents,
            refs,
            date,
            subject,
            agent: attributed.agent,
            agentId: attributed.agentId,
            agentColor: attributed.agentColor,
            taskId
          };
        })
        .filter(Boolean)
    : [];

  const dag = buildCommitDag(commits, branches, worktrees, baseRef, 36, agents);

  const mainWt = worktrees.find((w) => w.role === 'shared_main') || worktrees[0];
  const featureBranches = branches.filter((b) => b.agent === 'other');

  const activeLaneBranches = new Set();
  const agentLanes = agents.map((ag) => {
    const wt = worktrees.find((w) => w.role === ag.id);
    const agBranches = branches.filter((b) => b.agent === ag.id);
    const primaryBranchObj =
      branches.find((b) => b.name === wt?.branch) ||
      agBranches.find((b) => b.ahead > 0 || b.behind > 0) ||
      agBranches[0];
    const branchName = wt?.branch || primaryBranchObj?.name || null;
    if (branchName) activeLaneBranches.add(branchName);

    const ahead = primaryBranchObj?.ahead || 0;
    const behind = primaryBranchObj?.behind || 0;
    const extraBranches = agBranches.filter((b) => b.name !== branchName);

    return {
      id: ag.id,
      label: ag.label,
      color: ag.color,
      branchPrefixes: ag.branchPrefixes,
      branch: branchName || 'Sin rama activa',
      head: wt?.head || primaryBranchObj?.commit || null,
      worktreePath: wt?.path || null,
      ahead,
      behind,
      dirtyCount: wt?.dirtyCount || 0,
      dirtySample: wt?.dirtySample || [],
      allBranches: agBranches.map((b) => b.name),
      extraBranches,
      commits: commits.filter((c) => c.agentId === ag.id).slice(0, 6)
    };
  });

  for (const wt of worktrees) {
    if (wt.branch && wt.branch !== 'detached' && wt.branch !== baseRef) {
      activeLaneBranches.add(wt.branch);
    }
  }

  const issues = [];
  for (const b of branches) {
    if (b.ahead > 0) issues.push(`Rama ${b.name} con ${b.ahead} commit(s) sin integrar a ${baseRef}`);
    if (b.behind > 0 && activeLaneBranches.has(b.name)) {
      issues.push(`Rama ${b.name} atrasada ${b.behind} commit(s) frente a ${baseRef}`);
    }
  }
  const hasDirtyMain = (mainWt?.dirtyCount || 0) > 0;
  if (hasDirtyMain) issues.push(`Worktree raíz (${rootBranch}) con ${mainWt.dirtyCount} archivo(s) sin commit`);

  let hasDirtyWorktree = false;
  for (const wt of worktrees) {
    if (wt === mainWt) continue;
    if (wt.dirtyCount > 0) {
      hasDirtyWorktree = true;
      issues.push(`Worktree ${wt.roleLabel || wt.branch} con ${wt.dirtyCount} cambio(s) sin commit`);
    }
  }

  const coordHealth = {
    hasAhead: branches.some((b) => b.ahead > 0),
    hasBehind: branches.some((b) => b.behind > 0 && activeLaneBranches.has(b.name)),
    hasDirtyMain,
    hasDirtyWorktree,
    needsAttention: issues.length > 0,
    issues
  };

  const agentTrees = {
    main: {
      branch: rootBranch,
      head: rootCommit,
      worktreePath: mainWt?.path || projectPath,
      dirtyCount: mainWt?.dirtyCount || 0,
      dirtySample: mainWt?.dirtySample || [],
      commits: commits.slice(0, 6)
    }
  };
  for (const lane of agentLanes) {
    agentTrees[lane.id] = lane;
  }

  return {
    hasGit: true,
    rootBranch,
    rootCommit,
    worktrees,
    branches,
    featureBranches,
    commits,
    dag,
    dirtyFilesByWorktree,
    coordHealth,
    agentLanes,
    agentTrees
  };
}
