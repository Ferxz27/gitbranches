import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DEFAULT_PROJECTS_ROOT, DEFAULT_PROFILES_PATH, normalizeAgentsConfig } from '../config.mjs';
import { inspectGitTopology } from '../scanner/git-topology.mjs';
import {
  discoverProjectFolders,
  detectProjectMetadata,
  buildWorktreeCandidates,
  buildWorktreeFreshnessIndex,
  selectFreshestWorktreeFile,
  parseMarkdownTasks
} from '../scanner/projects.mjs';
import {
  DEFAULT_PROBE_CACHE_TTL_MS,
  readProbeCache,
  writeProbeCache,
  parseWranglerPagesContract,
  parseWorkflowPagesSites,
  resolveDeploymentContract,
  verifyProjectDeploymentSync,
  verifyProjectDeploymentAsync,
  hasStaleWebProbes
} from './deployment.mjs';

export {
  DEFAULT_PROBE_CACHE_TTL_MS,
  readProbeCache,
  writeProbeCache,
  parseWranglerPagesContract,
  parseWorkflowPagesSites,
  resolveDeploymentContract,
  verifyProjectDeploymentSync,
  verifyProjectDeploymentAsync,
  hasStaleWebProbes
};

/**
 * Carga perfiles opcionales desde un archivo local (ignorado por Git) para
 * personalizar descripciones u orden de carpetas sin acoplar proyectos al código.
 */
export function loadLocalProfiles(profilesPath = DEFAULT_PROFILES_PATH) {
  if (!profilesPath) return { profiles: {}, priorityOrder: [] };
  const resolvedPath = resolve(profilesPath);
  if (!existsSync(resolvedPath)) return { profiles: {}, priorityOrder: [] };
  try {
    const parsed = JSON.parse(readFileSync(resolvedPath, 'utf8'));
    const profiles = parsed && typeof parsed.profiles === 'object' && parsed.profiles !== null
      ? parsed.profiles
      : {};
    const priorityOrder = Array.isArray(parsed?.priorityOrder)
      ? parsed.priorityOrder.filter((item) => typeof item === 'string')
      : [];
    return { profiles, priorityOrder };
  } catch {
    return { profiles: {}, priorityOrder: [] };
  }
}

function readGlobalCoordStateSync(rootPath) {
  const file = join(resolve(rootPath), '.ecc-state.json');
  if (!existsSync(file)) return { projects: {} };
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8'));
    if (parsed?.projects) delete parsed.projects.undefined;
    return parsed || { projects: {} };
  } catch {
    return { projects: {} };
  }
}

export function buildProjectEvaluation(folder, docs, gitInfo, carteraEntry) {
  const {
    briefText,
    planText,
    coordText,
    asignacionText,
    proyectoJson,
    wranglerText = '',
    workflowText = '',
    witnessData = null,
    fullPath,
    probeResult,
    extraPaths = [],
    cachedProbe = null,
    rawCoordState = null,
    localProfile = null,
    hasLocalProfiles = false,
    detectedMeta = null,
    agents = []
  } = docs;

  const normalizedAgents = normalizeAgentsConfig(agents);
  const parsedTasks = parseMarkdownTasks(planText, coordText, normalizedAgents);
  const profile = localProfile || {};
  const deploymentContract = resolveDeploymentContract(folder, proyectoJson, carteraEntry, {
    wranglerText,
    workflowText,
    witnessData,
    profileDeployment: profile.deployment || null
  });

  const deployCheck =
    probeResult ||
    verifyProjectDeploymentSync({
      projectPath: fullPath || join(DEFAULT_PROJECTS_ROOT, folder),
      deploymentContract,
      rootCommit: gitInfo.rootCommit,
      extraPaths,
      cachedProbe
    });

  let primaryAgent =
    proyectoJson?.primaryAgent ||
    profile.primaryAgent ||
    carteraEntry?.primaryAgent ||
    '';
  const agLine = asignacionText.split(/\r?\n/).find((l) => /Agente principal|Primary agent/i.test(l));
  if (agLine) {
    const afterColon = agLine.split(':').slice(1).join(':').replace(/\*\*/g, '').trim();
    if (afterColon) primaryAgent = afterColon;
  }
  if (!primaryAgent) {
    const activeAgents = (gitInfo.agentLanes || []).filter((l) => l.commits.length > 0 || l.allBranches.length > 0);
    if (activeAgents.length > 1) {
      primaryAgent = `Mixto (${activeAgents.map((a) => a.label).join(' / ')})`;
    } else if (activeAgents.length === 1) {
      primaryAgent = activeAgents[0].label;
    } else {
      primaryAgent = 'Sin asignar';
    }
  }

  let finalObjective =
    profile.finalObjective ||
    detectedMeta?.summary ||
    (gitInfo.hasGit
      ? `Repositorio Git activo en rama ${gitInfo.rootBranch} con ${gitInfo.branches.length} rama(s) y ${gitInfo.commits.length} commit(s) recientes.`
      : 'Carpeta de proyecto detectada.');
  const objMatch = briefText.match(/##\s*Objetivo[^\r\n]*\r?\n+([^\r\n#]+)/i);
  if (objMatch && objMatch[1].trim()) {
    finalObjective = objMatch[1].trim();
  }

  const totalTasks = parsedTasks.filter((t) => t.status !== 'cancelada').length;
  const completedTasks = parsedTasks.filter((t) => t.status === 'completada').length;
  const inProgressTasks = parsedTasks.filter((t) => t.status === 'en_curso').length;

  let taskRatio = 0;
  if (totalTasks > 0) {
    taskRatio = (completedTasks + inProgressTasks * 0.5) / totalTasks;
  }

  let developmentProgress = 5;
  if (totalTasks > 0) {
    developmentProgress = Math.max(5, Math.min(90, Math.round(taskRatio * 90)));
  } else if (gitInfo.commits.length > 0) {
    developmentProgress = Math.min(60, 10 + gitInfo.commits.length * 5);
  }

  let progressPercent = developmentProgress;
  let deploymentState = deployCheck.stateLabel || 'En Desarrollo Local';
  let stageLabel =
    totalTasks > 0
      ? `Fase ${Math.min(4, Math.max(1, Math.ceil(progressPercent / 25)))}/5 · ${completedTasks}/${totalTasks} tareas completadas (${Math.round(taskRatio * 100)}%)`
      : gitInfo.hasGit
        ? `Repositorio Git activo · ${gitInfo.branches.length} rama(s), ${gitInfo.commits.length} commit(s)`
        : 'Fase Inicial · Pendiente de Brief y Plan';

  if (deployCheck.verified) {
    if (totalTasks === 0 || completedTasks >= totalTasks || taskRatio >= 0.98) {
      progressPercent = 100;
      deploymentState = deployCheck.stateLabel || 'Desplegado y Operativo en Producción (100%)';
      stageLabel = 'Fase 5/5 · Servicio Desplegado y Verificado en Producción';
    } else {
      progressPercent = Math.min(95, developmentProgress + 5);
      deploymentState = `${deployCheck.stateLabel} (Desarrollo en curso)`;
      stageLabel = `Fase 4/5 · Despliegue Preliminar Activo (${completedTasks}/${totalTasks} tareas completadas)`;
    }
  } else if (totalTasks > 0 && completedTasks >= totalTasks) {
    if (deployCheck.method === 'bundle_only') {
      progressPercent = 94;
      deploymentState = 'Bundle local compilado · Pendiente de acceso en Escritorio';
      stageLabel = 'Fase 4/5 · Bundle Compilado (Pendiente de Entrega en Escritorio)';
    } else {
      progressPercent = 90;
      deploymentState = deployCheck.stateLabel || 'Desarrollo Concluido al 100% · Pendiente de Verificación de Despliegue';
      stageLabel = 'Fase 4/5 · Desarrollo Concluido (Pendiente de Verificación de Despliegue)';
    }
  }

  let coordState = null;
  if (rawCoordState) {
    const reservedPairs = [
      { role: 'Codex', taskId: rawCoordState.activeTaskCodex },
      { role: 'Antigravity', taskId: rawCoordState.activeTaskAntigravity }
    ].filter((item) => item.taskId && !/sin reserva|ninguna/i.test(String(item.taskId)));

    const staleTasks = [];
    for (const { role, taskId } of reservedPairs) {
      const ids = String(taskId).match(/[A-Z]+-\d+[A-Z]?/gi) || [];
      if (ids.length > 0 && parsedTasks.length > 0) {
        const matched = ids
          .map((id) => parsedTasks.find((t) => t.id.toUpperCase() === id.toUpperCase()))
          .filter(Boolean);
        if (matched.length > 0 && matched.every((t) => t.status === 'completada' || t.status === 'cancelada')) {
          staleTasks.push({ role, taskId });
        }
      }
    }
    coordState = {
      ...rawCoordState,
      staleTasks,
      staleReservation: staleTasks.length > 0
    };
  }

  const agentSummaries = {};
  for (const ag of normalizedAgents) {
    const agCommits = gitInfo.commits.filter((c) => c.agentId === ag.id);
    const legacyProfileSummary =
      profile.agentSummaries?.[ag.id] ||
      (ag.id === 'codex' ? profile.codexSummary : null) ||
      (ag.id === 'antigravity' ? profile.antigravitySummary : null) ||
      null;
    agentSummaries[ag.id] =
      agCommits.length > 0
        ? `${agCommits.length} commit(s) en Git. Último: "${agCommits[0].subject}" (${agCommits[0].hash}).`
        : legacyProfileSummary || `Sin commits registrados aún en el carril de ${ag.label}.`;
  }

  const codexSummary = agentSummaries.codex || '';
  const antigravitySummary = agentSummaries.antigravity || '';

  const latestCommit = gitInfo.commits[0];
  const lastExecution = latestCommit
    ? `${latestCommit.date} · Commit ${latestCommit.hash} (${latestCommit.agent}): "${latestCommit.subject}".`
    : profile.lastExecution || 'Proyecto detectado en la carpeta activa; sin commits previos.';

  const nextPendingTask = parsedTasks.find((t) => t.status === 'en_curso' || t.status === 'pendiente');
  const aheadIssue = (gitInfo.coordHealth?.issues || []).find((msg) => msg.includes('sin integrar'));
  let nextStep;
  if (nextPendingTask) {
    nextStep = `Ejecutar tarea ${nextPendingTask.id}: ${nextPendingTask.description} (Responsable: ${nextPendingTask.agent}).`;
  } else if (aheadIssue) {
    nextStep = `Coordinar integración Git: ${aheadIssue}.`;
  } else if (totalTasks > 0 && completedTasks >= totalTasks && !deployCheck.verified) {
    if (deployCheck.method === 'bundle_only') {
      nextStep = `Bundle compilado; generar o validar acceso directo en Escritorio (${deploymentContract?.targetPath || 'Escritorio'}).`;
    } else if (deploymentContract?.type === 'web') {
      nextStep = `Desarrollo completado (${completedTasks}/${totalTasks}); confirmar despliegue web (${deploymentContract.url || 'URL pública'}) o pulsar "Sondear Web".`;
    } else if (deploymentContract?.type) {
      nextStep = `Desarrollo completado (${completedTasks}/${totalTasks}); compilar o verificar entrega final (${deploymentContract.bundleFile || deploymentContract.targetPath || deploymentContract.type}).`;
    } else {
      nextStep = `Tareas de docs/PLAN.md completadas (${completedTasks}/${totalTasks}); definir contrato de despliegue en proyecto.json si aplica.`;
    }
  } else if (gitInfo.coordHealth?.needsAttention) {
    nextStep = `Revisar estado Git: ${gitInfo.coordHealth.issues[0]}.`;
  } else if (profile.nextStep && deployCheck.verified) {
    nextStep = profile.nextStep;
  } else if (!gitInfo.hasGit) {
    nextStep = 'Inicializar repositorio Git (`git init -b main`) para visualizar ramas, worktrees y grafo DAG.';
  } else {
    nextStep = `Repositorio sincronizado en ${gitInfo.rootBranch} (${gitInfo.branches.length} rama(s) detectadas).`;
  }

  const deploymentTarget =
    deploymentContract?.url ||
    deploymentContract?.targetPath ||
    profile.deploymentTarget ||
    (proyectoJson?.devPort ? `Puerto local reservado ${proyectoJson.devPort}` : 'Repositorio local (sin destino de despliegue configurado)');

  return {
    shortName: proyectoJson?.productName || proyectoJson?.name || profile.shortName || folder,
    displayName: proyectoJson?.displayName || profile.displayName || detectedMeta?.title || folder,
    category: proyectoJson?.category || profile.category || detectedMeta?.category || (gitInfo.hasGit ? 'Repositorio Git Local' : 'Carpeta de Proyecto'),
    iconDataUri: docs.iconDataUri || null,
    primaryAgent,
    finalObjective,
    deploymentTarget,
    deploymentState,
    deploymentContract,
    deployCheck,
    progressPercent,
    stageLabel,
    coordState,
    agentSummaries,
    codexSummary,
    antigravitySummary,
    lastExecution,
    nextStep,
    tasks: parsedTasks,
    isAutoDetectedNew: Boolean(hasLocalProfiles && !localProfile)
  };
}

function loadCarteraJson(normalizedRoot) {
  const carteraPath = join(normalizedRoot, 'CARTERA.json');
  if (!existsSync(carteraPath)) return { projects: [] };
  try {
    return JSON.parse(readFileSync(carteraPath, 'utf8')) || { projects: [] };
  } catch {
    return { projects: [] };
  }
}

export function collectPortfolioData(rootPath = DEFAULT_PROJECTS_ROOT, options = {}) {
  const normalizedRoot = resolve(rootPath);
  const agents = normalizeAgentsConfig(options.agents);
  const folders = discoverProjectFolders(normalizedRoot);
  const globalCoordState = readGlobalCoordStateSync(normalizedRoot);
  const probeCache = readProbeCache(normalizedRoot);
  const carteraJson = loadCarteraJson(normalizedRoot);
  const localProfilesData = options.localProfiles || loadLocalProfiles(options.profilesPath ?? DEFAULT_PROFILES_PATH);
  const localProfilesMap = localProfilesData.profiles || {};
  const hasLocalProfiles = Object.keys(localProfilesMap).length > 0;

  const projectsData = folders.map(({ folder, fullPath }) => {
    const gitInfo = options.gitInfoCache?.[folder] || inspectGitTopology(fullPath, { agents });
    const wtCandidates = buildWorktreeCandidates(normalizedRoot, folder, fullPath, gitInfo, agents);
    const detectedMeta = detectProjectMetadata(fullPath, folder);
    const carteraEntry = (carteraJson.projects || []).find(
      (p) => p.folder?.toLowerCase() === folder.toLowerCase() || p.name?.toLowerCase() === folder.toLowerCase()
    );

    const freshnessIndex = buildWorktreeFreshnessIndex(wtCandidates, gitInfo, [carteraEntry?.iconSvg]);

    const briefText = selectFreshestWorktreeFile(wtCandidates, 'docs/BRIEF.md', freshnessIndex).text;
    const planText = selectFreshestWorktreeFile(wtCandidates, 'docs/PLAN.md', freshnessIndex).text;
    const coordText = selectFreshestWorktreeFile(wtCandidates, 'docs/COORDINACION.md', freshnessIndex).text;
    const asignacionText = selectFreshestWorktreeFile(wtCandidates, 'docs/ASIGNACION.md', freshnessIndex).text;
    const proyectoRaw = selectFreshestWorktreeFile(wtCandidates, 'proyecto.json', freshnessIndex).text;
    const wranglerText =
      selectFreshestWorktreeFile(wtCandidates, 'wrangler.toml', freshnessIndex).text ||
      selectFreshestWorktreeFile(wtCandidates, 'wrangler.json', freshnessIndex).text;
    const workflowText = selectFreshestWorktreeFile(wtCandidates, '.github/workflows/deploy.yml', freshnessIndex).text;
    const witnessRaw = selectFreshestWorktreeFile(wtCandidates, '.deployment.json', freshnessIndex).text;

    let proyectoJson = null;
    if (proyectoRaw) {
      try {
        proyectoJson = JSON.parse(proyectoRaw);
      } catch {
        proyectoJson = null;
      }
    }

    let witnessData = null;
    if (witnessRaw) {
      try {
        witnessData = JSON.parse(witnessRaw);
      } catch {
        witnessData = null;
      }
    }

    let iconDataUri = null;
    const relIconSvg = proyectoJson?.iconSvg || carteraEntry?.iconSvg || null;
    if (relIconSvg) {
      const iconPick = selectFreshestWorktreeFile(wtCandidates, relIconSvg, freshnessIndex);
      if (iconPick.text) {
        try {
          iconDataUri = `data:image/svg+xml;base64,${Buffer.from(iconPick.text, 'utf8').toString('base64')}`;
        } catch {
          iconDataUri = null;
        }
      }
    }

    const rawCoordState = globalCoordState?.projects?.[folder] || null;
    const evaluation = buildProjectEvaluation(
      folder,
      {
        briefText,
        planText,
        coordText,
        asignacionText,
        proyectoJson,
        wranglerText,
        workflowText,
        witnessData,
        iconDataUri,
        fullPath,
        extraPaths: wtCandidates.filter((c) => c.role !== 'main'),
        cachedProbe: probeCache[folder] || null,
        rawCoordState,
        localProfile: localProfilesMap[folder] || null,
        hasLocalProfiles,
        detectedMeta,
        agents,
        probeResult: options.probeResults?.[folder]
      },
      gitInfo,
      carteraEntry
    );

    // No exponer el mapa interno dirtyFilesByWorktree en el JSON público
    const { dirtyFilesByWorktree: _ignored, ...publicGitInfo } = gitInfo;

    return {
      id: folder.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      folder,
      fullPath,
      devPort: carteraEntry?.devPort || proyectoJson?.puerto || proyectoJson?.devPort || null,
      ...evaluation,
      git: publicGitInfo
    };
  });

  const priorityOrder = Array.isArray(localProfilesData.priorityOrder) ? localProfilesData.priorityOrder : [];
  projectsData.sort((a, b) => {
    const idxA = priorityOrder.indexOf(a.folder);
    const idxB = priorityOrder.indexOf(b.folder);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return a.folder.localeCompare(b.folder, 'es');
  });

  const avgProgress =
    projectsData.length > 0
      ? Math.round(projectsData.reduce((acc, p) => acc + p.progressPercent, 0) / projectsData.length)
      : 0;

  const activeProjectsCount = projectsData.filter((p) => p.progressPercent >= 25).length;
  const deployedOrDeliveredCount = projectsData.filter((p) => p.deployCheck?.verified === true).length;
  const readyForDeployCount = projectsData.filter((p) => !p.deployCheck?.verified && p.progressPercent >= 80).length;
  const attentionProjectsCount = projectsData.filter((p) => p.git.coordHealth?.needsAttention).length;
  const totalBranches = projectsData.reduce((acc, p) => acc + (p.git.branches?.length || 0), 0);

  return {
    generatedAt: new Date().toISOString(),
    generatedAtLocal: new Date().toLocaleTimeString('es-MX', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    }),
    rootPath: normalizedRoot,
    workspaceLabel: options.workspaceLabel || '',
    agents,
    probesMode: options.probesExecuted ? 'live_http' : 'offline_fast',
    metrics: {
      totalProjects: projectsData.length,
      activeProjects: activeProjectsCount,
      deployedOrDelivered: deployedOrDeliveredCount,
      readyForDeploy: readyForDeployCount,
      waitingProjects: projectsData.length - activeProjectsCount,
      attentionProjects: attentionProjectsCount,
      averageProgress: avgProgress,
      totalBranches
    },
    projects: projectsData
  };
}

/**
 * Recolección asíncrona con sondas HTTP opcionales en paralelo.
 * Por defecto `runHttpProbes: true` cuando se invoca explícitamente esta función,
 * o puede pasarse `{ runHttpProbes: false }` para modo instantáneo.
 */
export async function collectPortfolioDataAsync(rootPath = DEFAULT_PROJECTS_ROOT, options = {}) {
  const runHttpProbes = options.runHttpProbes !== false;
  if (!runHttpProbes) {
    return collectPortfolioData(rootPath, { ...options, probesExecuted: false });
  }

  const normalizedRoot = resolve(rootPath);
  const agents = normalizeAgentsConfig(options.agents);
  const folders = discoverProjectFolders(normalizedRoot);
  const probeCache = readProbeCache(normalizedRoot);
  const carteraJson = loadCarteraJson(normalizedRoot);
  const localProfilesData = options.localProfiles || loadLocalProfiles(options.profilesPath ?? DEFAULT_PROFILES_PATH);
  const localProfilesMap = localProfilesData.profiles || {};

  const probeResults = {};
  const cacheUpdates = {};
  const gitInfoCache = {};
  const probeJobs = [];

  for (const { folder, fullPath } of folders) {
    const gitInfo = inspectGitTopology(fullPath, { agents });
    gitInfoCache[folder] = gitInfo;
    const wtCandidates = buildWorktreeCandidates(normalizedRoot, folder, fullPath, gitInfo, agents);
    const freshnessIndex = buildWorktreeFreshnessIndex(wtCandidates, gitInfo);
    const proyectoRaw = selectFreshestWorktreeFile(wtCandidates, 'proyecto.json', freshnessIndex).text;
    const wranglerText =
      selectFreshestWorktreeFile(wtCandidates, 'wrangler.toml', freshnessIndex).text ||
      selectFreshestWorktreeFile(wtCandidates, 'wrangler.json', freshnessIndex).text;
    const workflowText = selectFreshestWorktreeFile(wtCandidates, '.github/workflows/deploy.yml', freshnessIndex).text;
    const witnessRaw = selectFreshestWorktreeFile(wtCandidates, '.deployment.json', freshnessIndex).text;
    let proyectoJson = null;
    if (proyectoRaw) {
      try {
        proyectoJson = JSON.parse(proyectoRaw);
      } catch {
        proyectoJson = null;
      }
    }
    let witnessData = null;
    if (witnessRaw) {
      try {
        witnessData = JSON.parse(witnessRaw);
      } catch {
        witnessData = null;
      }
    }
    const carteraEntry = (carteraJson.projects || []).find(
      (p) => p.folder?.toLowerCase() === folder.toLowerCase() || p.name?.toLowerCase() === folder.toLowerCase()
    );
    const deploymentContract = resolveDeploymentContract(folder, proyectoJson, carteraEntry, {
      wranglerText,
      workflowText,
      witnessData,
      profileDeployment: localProfilesMap[folder]?.deployment || null
    });

    if (deploymentContract) {
      probeJobs.push({
        folder,
        fullPath,
        gitInfo,
        wtCandidates,
        deploymentContract
      });
    }
  }

  // Fase 2: Ejecutar sondas HTTP en paralelo sin bloqueo del hilo principal
  await Promise.all(
    probeJobs.map(async ({ folder, fullPath, gitInfo, wtCandidates, deploymentContract }) => {
      const probeRes = await verifyProjectDeploymentAsync({
        projectPath: fullPath,
        deploymentContract,
        rootCommit: gitInfo.rootCommit,
        extraPaths: wtCandidates.filter((c) => c.role !== 'main'),
        cachedProbe: probeCache[folder] || null,
        timeoutMs: options.timeoutMs || 4000
      });
      probeResults[folder] = probeRes;
      if (probeRes?.method === 'live_http' || typeof probeRes?.liveStatus === 'number') {
        cacheUpdates[folder] = probeRes;
      }
    })
  );

  if (Object.keys(cacheUpdates).length > 0) {
    writeProbeCache(normalizedRoot, cacheUpdates);
  }

  return collectPortfolioData(rootPath, {
    ...options,
    probeResults,
    gitInfoCache,
    probesExecuted: true
  });
}
