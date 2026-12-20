import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_PROJECTS_ROOT,
  DEFAULT_CONFIG_PATH,
  DEFAULT_PROFILES_PATH,
  DEFAULT_RUNDOWN_DIR,
  DEFAULT_AGENTS,
  AGENT_PRESETS,
  WORKFLOW_PRESETS,
  resolveWorkflowPreset,
  normalizeAgentsConfig,
  loadConfig,
  saveConfig,
  addRootPath,
  removeRootPath,
  setActiveRoot
} from './config.mjs';
import { inspectGitTopology, buildCommitDag } from './scanner/git-topology.mjs';
import {
  EXCLUDED_FOLDERS,
  discoverProjectFolders,
  detectProjectMetadata,
  parseMarkdownTasks
} from './scanner/projects.mjs';
import {
  DEFAULT_PROBE_CACHE_TTL_MS,
  loadLocalProfiles,
  verifyProjectDeploymentSync,
  verifyProjectDeploymentAsync,
  collectPortfolioData,
  collectPortfolioDataAsync
} from './progress/evaluator.mjs';
import { renderDashboardHtml } from './ui/render-html.mjs';
import { renderBranchTopologySvg, renderBranchDagSvg, getBrowserSvgGraphBundle } from './ui/svg-graph.mjs';
import { readLatestRundownSnapshot } from './progress/rundown-reader.mjs';
import {
  buildOpenBrowserCommand,
  isAllowedLocalRequest,
  writeDashboardArtifacts,
  writeDashboardArtifactsAsync,
  startDashboardWatchServer
} from './server/index.mjs';

export {
  DEFAULT_PROJECTS_ROOT,
  DEFAULT_CONFIG_PATH,
  DEFAULT_PROFILES_PATH,
  DEFAULT_RUNDOWN_DIR,
  DEFAULT_AGENTS,
  AGENT_PRESETS,
  WORKFLOW_PRESETS,
  EXCLUDED_FOLDERS,
  DEFAULT_PROBE_CACHE_TTL_MS,
  resolveWorkflowPreset,
  normalizeAgentsConfig,
  loadConfig,
  saveConfig,
  addRootPath,
  removeRootPath,
  setActiveRoot,
  loadLocalProfiles,
  discoverProjectFolders,
  detectProjectMetadata,
  parseMarkdownTasks,
  inspectGitTopology,
  buildCommitDag,
  verifyProjectDeploymentSync,
  verifyProjectDeploymentAsync,
  collectPortfolioData,
  collectPortfolioDataAsync,
  readLatestRundownSnapshot,
  renderDashboardHtml,
  renderBranchTopologySvg,
  renderBranchDagSvg,
  getBrowserSvgGraphBundle,
  buildOpenBrowserCommand,
  isAllowedLocalRequest,
  writeDashboardArtifacts,
  writeDashboardArtifactsAsync,
  startDashboardWatchServer
};

const MODULE_PATH = fileURLToPath(import.meta.url);
const APP_ROOT = resolve(dirname(MODULE_PATH), '..');

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(MODULE_PATH);
if (isMain) {
  const args = process.argv.slice(2);
  const serveMode = args.includes('--serve') || args.includes('--watch');
  const openBrowser = args.includes('--open');
  const probeFlag = args.includes('--probe');
  const noProbeFlag = args.includes('--no-probe');
  const portIdx = args.indexOf('--port');
  const rootIdx = args.indexOf('--root');

  const cfg = loadConfig(DEFAULT_CONFIG_PATH);
  const port = portIdx !== -1 ? parseInt(args[portIdx + 1], 10) || cfg.defaultPort : cfg.defaultPort;
  const targetRoot = rootIdx !== -1 && args[rootIdx + 1] ? resolve(args[rootIdx + 1]) : cfg.activeRoot;
  const shouldProbe = noProbeFlag ? false : (probeFlag || cfg.enableHttpProbesByDefault);

  if (serveMode) {
    startDashboardWatchServer({
      rootPath: targetRoot,
      configPath: DEFAULT_CONFIG_PATH,
      port,
      openBrowser,
      enableHttpProbes: shouldProbe,
      artifactOutDir: resolve(APP_ROOT, 'dist'),
      reuseIfRunning: true
    })
      .then(({ url, reused }) => {
        if (reused) {
          console.log(`[GitBranches] Servidor ya activo en ${url}. Navegador abierto.`);
          process.exit(0);
        }
        const agentsSummary = cfg.agents.length > 0
          ? cfg.agents.map((a) => `${a.label} (${a.branchPrefixes.join(', ')})`).join(' | ')
          : 'Solo rama principal / Git genérico';
        console.log('===================================================================');
        console.log(' GITBRANCHES — DASHBOARD LOCAL DE REPOSITORIOS Y RAMAS GIT        ');
        console.log(` Raiz activa     : ${targetRoot}`);
        console.log(` Agentes/Carriles: ${agentsSummary}`);
        console.log(` Servidor local  : ${url}`);
        console.log(` Sondas HTTP     : ${shouldProbe ? 'Activadas en segundo plano (sin bloquear)' : 'Bajo demanda (boton Sondear Web)'}`);
        console.log('===================================================================');
      })
      .catch((err) => {
        console.error('[ERR] No se pudo iniciar el servidor:', err.message);
        process.exit(1);
      });
  } else {
    const outDir = resolve(APP_ROOT, 'dist');
    const uiOptions = {
      roots: cfg.roots,
      activeRoot: targetRoot,
      agents: cfg.agents,
      workspaceLabel: cfg.workspaceLabel,
      rundown: readLatestRundownSnapshot(cfg.rundown)
    };
    const runner = shouldProbe
      ? writeDashboardArtifactsAsync(targetRoot, outDir, {
          runHttpProbes: true,
          uiOptions
        })
      : Promise.resolve(writeDashboardArtifacts(targetRoot, outDir, uiOptions));

    runner
      .then(({ htmlPath, portfolio }) => {
        console.log(
          `[OK] Dashboard generado con ${portfolio.metrics.totalProjects} proyectos (${portfolio.metrics.totalBranches} ramas) en: ${htmlPath}`
        );
      })
      .catch((err) => {
        console.error('[ERR] Error al generar dashboard:', err.message);
        process.exit(1);
      });
  }
}
