import { existsSync, readFileSync, writeFileSync, statSync, mkdirSync } from 'node:fs';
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

export const DEFAULT_PROBE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const DEPLOYED_WITNESS_STATUS_RE = /^(success|deployed|active|live|verified|published|ok)$/i;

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

export function readProbeCache(rootPath) {
  const cachePath = join(resolve(rootPath), 'dist', '.probe-cache.json');
  if (!existsSync(cachePath)) return {};
  try {
    return JSON.parse(readFileSync(cachePath, 'utf8')) || {};
  } catch {
    return {};
  }
}

export function writeProbeCache(rootPath, nextEntries) {
  try {
    const distDir = join(resolve(rootPath), 'dist');
    mkdirSync(distDir, { recursive: true });
    const cachePath = join(distDir, '.probe-cache.json');
    const prev = readProbeCache(rootPath);
    const merged = { ...prev, ...nextEntries };
    writeFileSync(cachePath, JSON.stringify(merged, null, 2), 'utf8');
  } catch {
    // Cache best-effort
  }
}

export function parseWranglerPagesContract(wranglerText) {
  if (!wranglerText || typeof wranglerText !== 'string') return null;
  let name = null;
  let outputDir = null;

  const trimmed = wranglerText.trim();
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (typeof parsed?.name === 'string') name = parsed.name.trim();
      if (typeof parsed?.pages_build_output_dir === 'string') outputDir = parsed.pages_build_output_dir.trim();
    } catch {
      return null;
    }
  } else {
    const nameMatch = wranglerText.match(/^\s*name\s*=\s*["']([^"']+)["']/m);
    const outMatch = wranglerText.match(/^\s*pages_build_output_dir\s*=\s*["']([^"']+)["']/m);
    if (nameMatch) name = nameMatch[1].trim();
    if (outMatch) outputDir = outMatch[1].trim();
  }

  if (!name || !outputDir) return null;
  const cleanDir = outputDir.replace(/^\.?\//, '').replace(/\/+$/, '');
  return {
    type: 'web',
    provider: 'Cloudflare Pages',
    projectName: name,
    url: `https://${name}.pages.dev`,
    bundleFile: cleanDir ? `${cleanDir}/index.html` : 'dist/index.html',
    expectedStatus: 200,
    witnessFile: '.deployment.json'
  };
}

export function resolveDeploymentContract(folder, proyectoJson, carteraEntry = null, extras = {}) {
  const { wranglerText = '', witnessData = null, profileDeployment = null } = extras || {};
  const wranglerPages = parseWranglerPagesContract(wranglerText);

  let baseContract =
    proyectoJson?.deployment ||
    carteraEntry?.deployment ||
    profileDeployment ||
    null;

  // Auto-detección genérica de Cloudflare Pages vía wrangler.toml/json cuando no hay URL pública declarada
  if (wranglerPages) {
    if (!baseContract || baseContract.type === 'none' || !baseContract.url) {
      baseContract = {
        ...(baseContract && baseContract.type !== 'none' ? baseContract : {}),
        type: 'web',
        provider: wranglerPages.provider,
        url: wranglerPages.url,
        bundleFile: baseContract?.bundleFile || wranglerPages.bundleFile,
        expectedStatus: baseContract?.expectedStatus || 200,
        witnessFile: baseContract?.witnessFile || '.deployment.json'
      };
    }
  }

  // Fallback genérico si existe .deployment.json con URL pública y estado exitoso aunque proyecto.json no tenga contrato
  if ((!baseContract || baseContract.type === 'none') && witnessData && DEPLOYED_WITNESS_STATUS_RE.test(String(witnessData.status || ''))) {
    if (witnessData.url) {
      baseContract = {
        type: 'web',
        provider: witnessData.provider || 'Producción',
        url: witnessData.url,
        expectedStatus: 200,
        witnessFile: '.deployment.json'
      };
    }
  }

  return baseContract;
}

/**
 * Estrategia B: Sonda de Verificación de Despliegue Offline-First
 */
export function verifyProjectDeploymentSync({
  projectPath,
  deploymentContract,
  rootCommit = null,
  extraPaths = [],
  cachedProbe = null
}) {
  if (!deploymentContract || deploymentContract.type === 'none') {
    return {
      verified: false,
      type: 'none',
      stateLabel: 'Sin contrato de despliegue definido en proyecto.json'
    };
  }

  const {
    type,
    url,
    witnessFile = '.deployment.json',
    targetPath,
    bundleFile,
    verifyCommit = false
  } = deploymentContract;

  let witnessData = null;
  const searchRoots = [
    { role: 'main', path: projectPath },
    ...extraPaths.filter((item) => item?.path && resolve(item.path) !== resolve(projectPath))
  ];
  for (const rootCand of searchRoots) {
    const witnessPath = join(rootCand.path, witnessFile);
    if (existsSync(witnessPath)) {
      try {
        witnessData = JSON.parse(readFileSync(witnessPath, 'utf8'));
        break;
      } catch {
        witnessData = null;
      }
    }
  }

  const hasSuccessWitness = Boolean(
    witnessData && DEPLOYED_WITNESS_STATUS_RE.test(String(witnessData.status || '').trim())
  );

  const commitMatchesWitness =
    !verifyCommit ||
    !rootCommit ||
    !witnessData?.deployedCommit ||
    rootCommit.startsWith(witnessData.deployedCommit) ||
    witnessData.deployedCommit.startsWith(rootCommit.slice(0, 7));

  const hasPostDeployCommits = Boolean(hasSuccessWitness && !commitMatchesWitness);

  const isCachedProbeValid = Boolean(
    cachedProbe?.verified === true &&
    (!url || !cachedProbe.url || cachedProbe.url === url) &&
    (() => {
      const checkedMs = Date.parse(cachedProbe.checkedAt || '');
      return !Number.isNaN(checkedMs) && Date.now() - checkedMs <= DEFAULT_PROBE_CACHE_TTL_MS;
    })()
  );

  if (type === 'web') {
    if (isCachedProbeValid) {
      return {
        ...cachedProbe,
        type: 'web',
        cached: true,
        hasPostDeployCommits
      };
    }
    if (hasSuccessWitness) {
      const provider = witnessData.provider || deploymentContract.provider || 'Cloudflare Pages';
      return {
        verified: true,
        type: 'web',
        method: 'witness_offline',
        url: url || witnessData.url,
        hasPostDeployCommits,
        stateLabel: hasPostDeployCommits
          ? `Desplegado en Producción (${provider}) · Commit ${witnessData.deployedCommit} (con cambios posteriores locales)`
          : `Desplegado en Producción (${provider}) · Testigo Local Verificado`,
        deployedCommit: witnessData.deployedCommit,
        deployedAt: witnessData.deployedAt
      };
    }
    return {
      verified: false,
      type: 'web',
      url,
      stateLabel: url
        ? `Web configurada (${url}) · Sonda HTTP en espera o bajo demanda`
        : 'Web en desarrollo local (Sin URL pública)'
    };
  }

  if (type === 'local_shortcut' || type === 'local_artifact') {
    let bundleExists = false;
    let foundBundlePath = null;
    let foundBundleRole = null;

    if (bundleFile) {
      for (const rootCand of searchRoots) {
        const candBundle = resolve(rootCand.path, bundleFile);
        if (existsSync(candBundle)) {
          try {
            if (statSync(candBundle).size > 0) {
              bundleExists = true;
              foundBundlePath = candBundle;
              foundBundleRole = rootCand.role || 'main';
              break;
            }
          } catch {
            // ignorar
          }
        }
      }
    }

    const resolvedTarget = targetPath ? resolve(targetPath) : null;
    const targetExists = resolvedTarget && existsSync(resolvedTarget);

    if (type === 'local_shortcut') {
      if (targetExists && bundleExists) {
        return {
          verified: true,
          type: 'local_shortcut',
          method: foundBundleRole && foundBundleRole !== 'main' ? `shortcut_and_bundle_${foundBundleRole}` : 'shortcut_and_bundle',
          targetPath,
          bundlePath: foundBundlePath,
          stateLabel:
            foundBundleRole && foundBundleRole !== 'main'
              ? `Entregado en Escritorio y Bundle en ${foundBundleRole} (100%)`
              : 'Entregado en Escritorio y Bundle Verificado (100%)'
        };
      }
      if (bundleExists && !targetExists) {
        return {
          verified: false,
          type: 'local_shortcut',
          method: 'bundle_only',
          bundleFile,
          bundlePath: foundBundlePath,
          stateLabel: 'Bundle local compilado · Pendiente de acceso en Escritorio'
        };
      }
    }

    if (type === 'local_artifact' && (bundleExists || targetExists)) {
      const viaWorktree = foundBundleRole && foundBundleRole !== 'main';
      return {
        verified: true,
        type: 'local_artifact',
        method: viaWorktree ? 'artifact_worktree' : 'artifact',
        targetPath: targetPath || bundleFile,
        bundlePath: foundBundlePath,
        stateLabel: viaWorktree
          ? `Artefacto Local Compilado en carril ${foundBundleRole} y Verificado (100%)`
          : 'Artefacto Local Compilado y Verificado (100%)'
      };
    }

    return {
      verified: false,
      type,
      stateLabel: 'Artefacto / Acceso local pendiente de compilar'
    };
  }

  if (type === 'service_api') {
    if (hasSuccessWitness) {
      return {
        verified: true,
        type: 'service_api',
        method: 'witness',
        hasPostDeployCommits,
        stateLabel: 'Servicio API desplegado y verificado'
      };
    }
    return {
      verified: false,
      type: 'service_api',
      stateLabel: 'Servicio API en desarrollo local'
    };
  }

  return {
    verified: false,
    type: type || 'desconocido',
    stateLabel: 'Pendiente de despliegue'
  };
}

/**
 * Estrategia A: Sonda HTTP bajo demanda con timeout corto (2.5s)
 */
export async function verifyProjectDeploymentAsync({
  projectPath,
  deploymentContract,
  rootCommit = null,
  extraPaths = [],
  cachedProbe = null,
  timeoutMs = 4000
}) {
  const syncResult = verifyProjectDeploymentSync({
    projectPath,
    deploymentContract,
    rootCommit,
    extraPaths,
    cachedProbe
  });

  if (deploymentContract?.type === 'web' && deploymentContract.url) {
    try {
      let res = await fetch(deploymentContract.url, {
        method: 'HEAD',
        signal: AbortSignal.timeout(timeoutMs)
      });
      if (res.status === 405) {
        res = await fetch(deploymentContract.url, {
          method: 'GET',
          signal: AbortSignal.timeout(timeoutMs)
        });
      }
      const okStatus = deploymentContract.expectedStatus || 200;
      const checkedAt = new Date().toISOString();
      if (res.status === okStatus) {
        return {
          ...syncResult,
          verified: true,
          liveStatus: res.status,
          method: 'live_http',
          url: deploymentContract.url,
          checkedAt,
          stateLabel: `Desplegado y Operativo en Producción (${deploymentContract.url}) · HTTP ${res.status} OK`
        };
      }
      return {
        ...syncResult,
        liveStatus: res.status,
        checkedAt
      };
    } catch {
      // Fallback determinista al estado offline
    }
  }

  return syncResult;
}

export function buildProjectEvaluation(folder, docs, gitInfo, carteraEntry) {
  const {
    briefText,
    planText,
    coordText,
    asignacionText,
    proyectoJson,
    wranglerText = '',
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
  const deployedOrDeliveredCount = projectsData.filter((p) => p.progressPercent >= 80).length;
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
