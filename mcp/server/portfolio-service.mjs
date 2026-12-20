/**
 * Strictly READ-ONLY portfolio, worktree, DAG, preflight, and pre-merge review
 * service for the unified GitBranches MCP server.
 *
 * Uses GitBranches' own zero-dependency core (`../../src/`) directly — no
 * hardcoded personal paths, no external private scripts, works for any user
 * workspace, any single repo or multi-repo folder, and any configured agents.
 */

import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import {
  DEFAULT_CONFIG_PATH,
  DEFAULT_PROJECTS_ROOT,
  loadConfig
} from '../../src/config.mjs';
import { collectPortfolioData } from '../../src/progress/evaluator.mjs';
import { discoverProjectFolders } from '../../src/scanner/projects.mjs';

const DEFAULT_ANTIGRAVITY_PLUGINS_DIR = join(homedir(), '.gemini', 'config', 'plugins');

export function runGitReadOnly(cwd, args, { trim = true } = {}) {
  if (!cwd || !existsSync(cwd)) return '';
  try {
    const env = { ...process.env };
    delete env.GIT_DIR;
    delete env.GIT_WORK_TREE;
    delete env.GIT_INDEX_FILE;
    delete env.GIT_PREFIX;
    delete env.GIT_COMMON_DIR;
    env.GIT_OPTIONAL_LOCKS = '0';
    env.GIT_NO_LAZY_FETCH = '1';
    const output = execFileSync('git', ['-c', 'core.fsmonitor=false', ...args], {
      cwd,
      env,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 5000
    });
    return trim ? output.trim() : output;
  } catch {
    return '';
  }
}

export function toFileUri(absPath) {
  if (!absPath) return '';
  try {
    return pathToFileURL(resolve(absPath)).href;
  } catch {
    return '';
  }
}

export function listInstalledPlugins(pluginsDir = DEFAULT_ANTIGRAVITY_PLUGINS_DIR) {
  try {
    if (!pluginsDir || !existsSync(pluginsDir)) return [];
    return readdirSync(pluginsDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name.toLowerCase());
  } catch {
    return [];
  }
}

export function getRemoteInfo(projectPath) {
  const remote = runGitReadOnly(projectPath, ['remote', 'get-url', 'origin']);
  const scpGithub = remote.match(/^(?:git@)?github\.com:([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)$/i);
  if (scpGithub) {
    return {
      remoteUrl: 'https://github.com/' + scpGithub[1].replace(/\.git$/i, ''),
      hasGithubRemote: true
    };
  }
  try {
    const url = new URL(remote);
    if (url.hostname.toLowerCase() === 'github.com' && /^\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/?$/.test(url.pathname)) {
      return {
        remoteUrl: 'https://github.com' + url.pathname.replace(/\.git$/i, ''),
        hasGithubRemote: true
      };
    }
  } catch {
    // Non-GitHub or local remote
  }
  return { remoteUrl: null, hasGithubRemote: false };
}

export function getDirtyEntries(wtPath, limit = 80) {
  const raw = runGitReadOnly(wtPath, ['status', '--porcelain=v1', '--untracked-files=all', '-z'], { trim: false });
  if (!raw) return { count: 0, files: [] };
  const entries = raw.split('\0');
  const files = [];
  let count = 0;
  for (let i = 0; i < entries.length - 1; i += 1) {
    const entry = entries[i];
    if (!entry) continue;
    const status = entry.slice(0, 2);
    const relPath = entry.slice(3);
    if (/[RC]/.test(status)) i += 1;
    count += 1;
    if (files.length >= limit) continue;
    const absPath = join(wtPath, relPath);
    files.push({
      status: status.trim() || '??',
      relPath,
      absPath,
      fileUri: toFileUri(absPath)
    });
  }
  return { count, files };
}

function getAheadBehindAgainstRoot(wtPath, branch, rootBranch) {
  if (!branch || branch === rootBranch || branch === 'detached') {
    return { ahead: 0, behind: 0 };
  }
  const out = runGitReadOnly(wtPath, ['rev-list', '--left-right', '--count', `${rootBranch}...${branch}`]);
  if (!out) return { ahead: 0, behind: 0 };
  const [behindStr, aheadStr] = out.split(/\s+/);
  return {
    behind: parseInt(behindStr || '0', 10) || 0,
    ahead: parseInt(aheadStr || '0', 10) || 0
  };
}

function trimDagForPayload(dag, maxNodes = 16) {
  if (!dag || !Array.isArray(dag.nodes)) {
    return { nodes: [], edges: [], laneCount: 1, totalCommitsConsidered: 0 };
  }
  const nodes = dag.nodes.slice(0, maxNodes);
  const limit = nodes.length;
  const edges = (dag.edges || []).filter((e) => e.fromRow < limit && e.toRow < limit);
  return {
    nodes,
    edges,
    laneCount: dag.laneCount || 1,
    totalCommitsConsidered: dag.totalCommitsConsidered || dag.nodes.length
  };
}

function resolveRuntimeContext(options = {}) {
  const configPath = options.configPath || process.env.GITBRANCHES_CONFIG || DEFAULT_CONFIG_PATH;
  const fallbackRoot = options.rootPath || process.env.GITBRANCHES_ROOT || DEFAULT_PROJECTS_ROOT;
  const cfg = loadConfig(configPath, fallbackRoot);
  const activeRoot = options.rootPath ? resolve(options.rootPath) : cfg.activeRoot;
  return { cfg, activeRoot, configPath };
}

function buildCompactProject(p, { dagMaxNodes = 16 } = {}) {
  const remote = getRemoteInfo(p.fullPath);
  const worktrees = Array.isArray(p.git?.worktrees) ? p.git.worktrees : [];
  const agentLanes = Array.isArray(p.git?.agentLanes) ? p.git.agentLanes : [];
  const mainTree = p.git?.agentTrees?.main || {
    branch: p.git?.rootBranch || 'main',
    head: p.git?.rootCommit || '',
    dirtyCount: 0,
    worktreePath: p.fullPath
  };

  const totalDirty = worktrees.length > 0
    ? worktrees.reduce((acc, w) => acc + (w.dirtyCount || 0), 0)
    : (mainTree.dirtyCount || 0) + agentLanes.reduce((acc, l) => acc + (l.dirtyCount || 0), 0);

  const diverged = agentLanes.some((l) => (l.ahead || 0) > 0 || (l.behind || 0) > 0)
    || (p.git?.branches || []).some((b) => (b.ahead || 0) > 0 || (b.behind || 0) > 0);

  const planPath = join(p.fullPath, 'docs', 'PLAN.md');
  const activeTasks = (p.tasks || []).filter((t) => t.status !== 'cancelada');
  const completedTasks = activeTasks.filter((t) => t.status === 'completada').length;

  return {
    id: p.id,
    folder: p.folder,
    shortName: p.shortName || p.folder,
    displayName: p.displayName || p.folder,
    category: p.category || '',
    primaryAgent: p.primaryAgent || 'Sin asignar',
    devPort: p.devPort || null,
    progressPercent: p.progressPercent,
    stageLabel: p.stageLabel,
    deploymentState: p.deploymentState,
    deployVerified: Boolean(p.deployCheck?.verified),
    hasPostDeployCommits: Boolean(p.deployCheck?.hasPostDeployCommits),
    tasksTotal: activeTasks.length,
    tasksCompleted: completedTasks,
    hasGithubRemote: remote.hasGithubRemote,
    remoteUrl: remote.remoteUrl,
    rootBranch: p.git?.rootBranch || 'main',
    rootCommit: p.git?.rootCommit || '',
    lastCommit: p.git?.commits?.[0] ? `${p.git.commits[0].hash} ${p.git.commits[0].subject}` : '',
    diverged,
    totalDirty,
    needsAttention: Boolean(diverged || totalDirty > 0 || p.git?.coordHealth?.needsAttention),
    coordIssues: p.git?.coordHealth?.issues || [],
    planFileUri: existsSync(planPath) ? toFileUri(planPath) : '',
    folderUri: toFileUri(p.fullPath),
    git: {
      rootBranch: p.git?.rootBranch || 'main',
      rootCommit: p.git?.rootCommit || '',
      agentTrees: { main: mainTree },
      agentLanes,
      branches: p.git?.branches || [],
      worktrees: worktrees.map((w) => ({
        role: w.role,
        roleLabel: w.roleLabel || w.role,
        color: w.color || '#38bdf8',
        branch: w.branch,
        head: w.head,
        path: w.path,
        fileUri: toFileUri(w.path),
        dirtyCount: w.dirtyCount || 0
      })),
      dag: trimDagForPayload(p.git?.dag, dagMaxNodes)
    }
  };
}

export function loadPortfolioPayload(options = {}) {
  const { cfg, activeRoot } = resolveRuntimeContext(options);
  const raw = collectPortfolioData(activeRoot, {
    agents: cfg.agents,
    workspaceLabel: cfg.workspaceLabel,
    profilesPath: options.profilesPath
  });

  const installedPlugins = listInstalledPlugins(options.pluginsDir);
  const projects = raw.projects.map((p) => buildCompactProject(p, { dagMaxNodes: options.dagMaxNodes || 16 }));
  const totalWorktrees = projects.reduce((acc, p) => acc + p.git.worktrees.length, 0);
  const githubConnected = projects.filter((p) => p.hasGithubRemote).length;
  const divergedProjects = projects.filter((p) => p.diverged).length;
  const dirtyProjects = projects.filter((p) => p.totalDirty > 0).length;
  const cleanProjects = projects.filter((p) => !p.diverged && p.totalDirty === 0).length;

  return {
    generatedAt: raw.generatedAt,
    generatedAtLocal: raw.generatedAtLocal,
    rootPath: raw.rootPath,
    roots: cfg.roots,
    activeRoot,
    workflowPreset: cfg.workflowPreset,
    workspaceLabel: cfg.workspaceLabel,
    agents: cfg.agents,
    reviewGate: {
      ...cfg.reviewGate,
      detectedPlugins: installedPlugins
    },
    metrics: {
      totalProjects: projects.length,
      totalBranches: raw.metrics.totalBranches || 0,
      totalWorktrees,
      githubConnected,
      divergedProjects,
      dirtyProjects,
      cleanProjects,
      deployedOrDelivered: raw.metrics.deployedOrDelivered || 0,
      averageProgress: raw.metrics.averageProgress || 0
    },
    projects
  };
}

function findProjectInPortfolio(portfolio, projectIdentifier) {
  const needle = String(projectIdentifier || '').trim().toLowerCase();
  if (!needle) throw new Error('Debes indicar el nombre o carpeta del proyecto.');
  const match = portfolio.projects.find(
    (p) => p.folder.toLowerCase() === needle || p.id.toLowerCase() === needle
  );
  if (!match) {
    throw new Error(`Proyecto "${projectIdentifier}" no encontrado en la raíz activa.`);
  }
  return match;
}

export function loadProjectDetailPayload(options = {}) {
  const { cfg, activeRoot } = resolveRuntimeContext(options);
  const raw = collectPortfolioData(activeRoot, {
    agents: cfg.agents,
    workspaceLabel: cfg.workspaceLabel,
    profilesPath: options.profilesPath
  });

  const target = findProjectInPortfolio(raw, options.project);
  const compact = buildCompactProject(target, { dagMaxNodes: 36 });
  const rootBranch = compact.rootBranch || 'main';

  const enrichedWorktrees = compact.git.worktrees.map((wt) => {
    const dirty = getDirtyEntries(wt.path);
    const rev = getAheadBehindAgainstRoot(wt.path, wt.branch, rootBranch);
    return {
      ...wt,
      dirtyCount: dirty.count,
      dirtyFiles: dirty.files,
      ahead: rev.ahead,
      behind: rev.behind
    };
  });

  // Fallback if repository has no porcelain worktree entries (e.g. non-git folder)
  if (enrichedWorktrees.length === 0 && existsSync(target.fullPath)) {
    const dirty = getDirtyEntries(target.fullPath);
    enrichedWorktrees.push({
      role: 'shared_main',
      roleLabel: rootBranch,
      color: '#34d399',
      branch: rootBranch,
      head: compact.rootCommit,
      path: target.fullPath,
      fileUri: toFileUri(target.fullPath),
      dirtyCount: dirty.count,
      dirtyFiles: dirty.files,
      ahead: 0,
      behind: 0
    });
  }

  const activeTasks = (target.tasks || []).filter((t) => t.status !== 'cancelada');
  const recentCommits = (target.git?.commits || []).slice(0, 12).map((c) => ({
    hash: c.hash,
    date: c.date,
    subject: c.subject,
    agent: c.agent,
    refs: c.refs || ''
  }));

  return {
    ...compact,
    fullPath: target.fullPath,
    finalObjective: target.finalObjective,
    nextStep: target.nextStep,
    agents: cfg.agents,
    worktrees: enrichedWorktrees,
    recentCommits,
    tasksSummary: {
      total: activeTasks.length,
      completed: activeTasks.filter((t) => t.status === 'completada').length,
      inProgress: activeTasks.filter((t) => t.status === 'en_curso').length,
      pending: activeTasks.filter((t) => t.status === 'pendiente').length,
      items: (target.tasks || []).slice(-16).map((t) => ({
        id: t.id,
        title: t.description,
        agent: t.agent,
        status: t.status
      }))
    }
  };
}

export function runReadOnlyPreflight(options = {}) {
  const detail = loadProjectDetailPayload(options);
  const needle = String(options.laneOrBranch || '').trim().toLowerCase();
  const rootBranch = detail.rootBranch || 'main';

  let lane = null;
  if (needle) {
    lane = detail.worktrees.find(
      (w) =>
        String(w.branch || '').toLowerCase() === needle ||
        String(w.role || '').toLowerCase() === needle ||
        String(w.roleLabel || '').toLowerCase() === needle
    );
  } else {
    lane = detail.worktrees.find((w) => w.role !== 'shared_main' && w.branch !== rootBranch)
      || detail.worktrees[0];
  }

  if (!lane) {
    throw new Error(`No se encontró un worktree o carril "${options.laneOrBranch}" en ${detail.folder}.`);
  }

  const isRootBranch = lane.branch === rootBranch || lane.role === 'shared_main';
  const warnings = [];
  if (isRootBranch) {
    warnings.push(`Estás inspeccionando la rama raíz (${lane.branch}): evita commits directos sin revisión.`);
  }
  if (lane.behind > 0) {
    warnings.push(`La rama '${lane.branch}' está ${lane.behind} commit(s) detrás de ${rootBranch}.`);
  }
  if (lane.dirtyCount > 0) {
    warnings.push(`Existen ${lane.dirtyCount} ruta(s) con cambios locales sin commit.`);
  }

  const readyForDev = !isRootBranch && lane.behind === 0;
  return {
    readOnly: true,
    projectFolder: detail.folder,
    role: lane.role,
    roleLabel: lane.roleLabel,
    branch: lane.branch,
    head: lane.head,
    path: lane.path,
    ahead: lane.ahead,
    behind: lane.behind,
    dirtyCount: lane.dirtyCount,
    readyForDev,
    warnings,
    summary:
      warnings.length === 0
        ? `[Preflight Solo Lectura OK] ${detail.folder} (${lane.branch} @ ${lane.head}) alineado y limpio.`
        : `[Preflight Solo Lectura] ${detail.folder} (${lane.branch} @ ${lane.head}): ${warnings.join(' ')}`
  };
}

export function buildReviewGateSnapshot(options = {}) {
  const { cfg } = resolveRuntimeContext(options);
  const detail = loadProjectDetailPayload(options);
  const rootBranch = detail.rootBranch || 'main';
  const requestedBranch = String(options.sourceBranch || '').trim();

  const nonMainWorktrees = detail.worktrees.filter(
    (w) => w.branch && w.branch !== rootBranch && w.branch !== 'detached'
  );
  const nonMainBranches = (detail.git?.branches || []).filter(
    (b) => b.name && b.name !== rootBranch
  );

  let targetBranch = requestedBranch;
  let targetWorktree = null;

  if (targetBranch) {
    targetWorktree = detail.worktrees.find((w) => w.branch === targetBranch) || null;
  } else if (nonMainWorktrees.length > 0) {
    targetWorktree = nonMainWorktrees[0];
    targetBranch = targetWorktree.branch;
  } else if (nonMainBranches.length > 0) {
    targetBranch = nonMainBranches[0].name;
  } else {
    targetBranch = rootBranch;
    targetWorktree = detail.worktrees[0] || null;
  }

  const commitSha = runGitReadOnly(detail.fullPath, ['rev-parse', '--verify', `${targetBranch}^{commit}`]);
  if (!commitSha) {
    throw new Error(`No se pudo resolver la rama "${targetBranch}" en ${detail.folder}.`);
  }

  const range = `refs/heads/${rootBranch}...${commitSha}`;
  const diffStat = targetBranch === rootBranch
    ? runGitReadOnly(detail.fullPath, ['status', '--short'])
    : runGitReadOnly(detail.fullPath, ['diff', '--no-ext-diff', '--no-textconv', '--stat', range, '--']);

  const changedFilesRaw = targetBranch === rootBranch
    ? ''
    : runGitReadOnly(detail.fullPath, ['diff', '--no-ext-diff', '--no-textconv', '--name-only', range, '--']);
  const changedFiles = changedFilesRaw ? changedFilesRaw.split(/\r?\n/).filter(Boolean).slice(0, 60) : [];

  const installed = listInstalledPlugins(options.pluginsDir);
  const configuredTools = cfg.reviewGate?.tools || ['coderabbit', 'qodo', 'local-diff'];

  const toolCatalog = {
    coderabbit: {
      id: 'coderabbit',
      name: 'CodeRabbit (PR & Security Review)',
      installed: installed.includes('coderabbit'),
      scope: 'Revisión de seguridad, PR y calidad sobre el diff contra la rama raíz.'
    },
    qodo: {
      id: 'qodo',
      name: 'Qodo (Local Session Review)',
      installed: installed.includes('qodo'),
      scope: 'Inspección interactiva archivo por archivo antes de integrar.'
    },
    thermos: {
      id: 'thermos',
      name: 'Thermos (Parallel ECC Audit)',
      installed: installed.includes('cursor-plugins-ecc'),
      scope: 'Auditoría paralela de seguridad, correctitud y mantenibilidad.'
    },
    'local-diff': {
      id: 'local-diff',
      name: 'Local Git Diff & Test Verification',
      installed: true,
      scope: 'Revisión de diff, pruebas unitarias y verificación sin mutar ramas.'
    }
  };

  const recommendedReviewers = configuredTools.map(
    (toolId) =>
      toolCatalog[toolId] || {
        id: toolId,
        name: toolId,
        installed: installed.includes(toolId),
        scope: 'Herramienta de revisión configurada en gitbranches.config.json.'
      }
  );

  const reviewerNames = recommendedReviewers.map((r) => r.name).join(' + ');
  const revCounts = targetWorktree
    ? { ahead: targetWorktree.ahead, behind: targetWorktree.behind, dirtyCount: targetWorktree.dirtyCount }
    : getAheadBehindAgainstRoot(detail.fullPath, targetBranch, rootBranch);

  const reviewPrompt = [
    `Ejecuta una revisión previa al merge para el proyecto ${detail.folder} comparando \`${targetBranch}\` contra \`${rootBranch}\`.`,
    `Ruta: ${targetWorktree?.path || detail.fullPath}. SHA objetivo: ${commitSha.slice(0, 12)}.`,
    `Revisores recomendados: ${reviewerNames}.`,
    detail.hasGithubRemote
      ? `Remoto GitHub detectado (${detail.remoteUrl}).`
      : 'Repositorio local sin remoto GitHub.',
    `Presenta hallazgos de seguridad, regresiones y pruebas faltantes en modo solo lectura sin ejecutar git merge ni git push automáticamente.`
  ].join('\n');

  const availableBranches = Array.from(
    new Set([
      ...nonMainWorktrees.map((w) => w.branch),
      ...nonMainBranches.map((b) => b.name)
    ])
  );

  return {
    projectFolder: detail.folder,
    rootBranch,
    sourceBranch: targetBranch,
    sourceCommit: commitSha,
    worktreePath: targetWorktree?.path || detail.fullPath,
    availableBranches,
    hasGithubRemote: detail.hasGithubRemote,
    remoteUrl: detail.remoteUrl,
    ahead: revCounts.ahead || 0,
    behind: revCounts.behind || 0,
    dirtyCount: revCounts.dirtyCount || 0,
    changedFilesCount: changedFiles.length,
    changedFiles,
    diffStat: diffStat || `(Sin commits adelantados respecto a ${rootBranch}; revisa cambios locales pendientes si aplica)`,
    recommendedReviewers,
    reviewPrompt
  };
}

export function listDiscoveredFolders(rootPath) {
  return discoverProjectFolders(resolve(rootPath));
}
