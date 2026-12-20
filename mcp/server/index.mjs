#!/usr/bin/env node
/**
 * Unified Single MCP App Server for GitBranches (SEP-1865 + Antigravity extensions).
 *
 * Exposes ONE visual MCP App (`ui://gitbranches/app.html`, entrypoint "GitBranches")
 * with 4 connected tabs:
 *   1. `rundown`   (Hoy — Morning Rundown + live actionable portfolio blockers)
 *   2. `portfolio` (Portfolio — SVG Worktree Lanes / Interactive DAG / cross PR badges)
 *   3. `worktrees` (Worktrees y DAG — deep inspector + clickable dirty files + Preflight)
 *   4. `review`    (Pre-Merge — diff stat + configurable reviewers + launch review)
 *
 * Backwards-compatible tools (`open_portfolio`, `open_morning_rundown`,
 * `save_rundown_snapshot`) point at the same `APP_URI` with NO duplicate entrypoints.
 */

import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { z } from 'zod';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  registerAppTool,
  registerAppResource,
  RESOURCE_MIME_TYPE
} from '@modelcontextprotocol/ext-apps/server';
import { DEFAULT_CONFIG_PATH, DEFAULT_PROJECTS_ROOT, loadConfig } from '../../src/config.mjs';
import {
  loadPortfolioPayload,
  loadProjectDetailPayload,
  runReadOnlyPreflight,
  buildReviewGateSnapshot
} from './portfolio-service.mjs';
import {
  DEFAULT_RUNDOWN_DIR,
  SnapshotInputSchema,
  buildRundownPayload,
  extractLiveBlockers,
  saveSnapshot
} from './rundown-store.mjs';

export const APP_URI = 'ui://gitbranches/app.html';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const DEFAULT_APP_HTML_PATH = resolve(__dirname, '..', 'dist', 'gitbranches-app.html');
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseCliFlag(argv, prefix) {
  const hit = argv.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : null;
}

export function resolveHtmlAsset(envKey, fallbackPath, title) {
  const envPath = process.env[envKey];
  const candidate = envPath && existsSync(envPath) ? resolve(envPath) : fallbackPath;
  if (!existsSync(candidate)) {
    return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="color-scheme" content="light dark"><title>${title}</title></head><body style="font-family:system-ui,sans-serif;padding:16px"><h1>${title}</h1><p>UI bundle no encontrado en <code>${candidate}</code>. Ejecuta <code>npm --prefix mcp run build:ui</code>.</p></body></html>`;
  }
  return readFileSync(candidate, 'utf8');
}

function summarizeUnifiedForModel({ portfolio, rundown, initialTab }) {
  const lines = [];
  if (portfolio?.metrics) {
    const m = portfolio.metrics;
    const header = portfolio.workspaceLabel ? `GitBranches (${portfolio.workspaceLabel})` : 'GitBranches';
    lines.push(
      `${header} [tab: ${initialTab}] — ${m.totalProjects} proyectos | ${m.totalBranches} ramas | ${m.totalWorktrees} worktrees | Divergentes: ${m.divergedProjects} | Cambios locales: ${m.dirtyProjects} | Avance: ${m.averageProgress}%.`
    );
  }
  if (rundown?.snapshot) {
    const s = rundown.snapshot;
    lines.push(
      `Morning Rundown (${s.date}) — Bloqueos: ${s.blockers.length} | Agenda: ${s.agenda.length} | Correos: ${s.emails.length} | GitHub: ${s.github.length} | Notion: ${s.notion.length}.`
    );
    if (s.nextAction?.title) {
      lines.push(`Siguiente acción: ${s.nextAction.title}`);
    }
  } else if (rundown?.enabled !== false) {
    lines.push(`Morning Rundown — Sin snapshot guardado aún (hoy ${rundown?.today || ''}).`);
  }
  if (portfolio?.projects?.length) {
    for (const p of portfolio.projects) {
      const gh = p.hasGithubRemote ? 'GitHub' : 'Local';
      const st = p.diverged ? 'DIVERGENTE' : p.totalDirty > 0 ? `${p.totalDirty} dirty` : 'limpio';
      lines.push(`- ${p.folder} [${gh}] (${p.primaryAgent}): ${p.rootBranch}@${p.rootCommit || '?'} | ${p.git.worktrees.length} wt | ${st} | ${p.progressPercent}%`);
    }
  }
  return lines.join('\n');
}

function normalizeLegacyTab(tab, hasProject) {
  if (hasProject && !tab) return 'worktrees';
  if (tab === 'detail') return 'worktrees';
  if (tab === 'rundown' || tab === 'portfolio' || tab === 'worktrees' || tab === 'review') return tab;
  return 'portfolio';
}

export function createGitBranchesMcpServer(options = {}) {
  const argv = options.argv ?? process.argv.slice(2);
  const configPath =
    options.configPath ||
    parseCliFlag(argv, '--config=') ||
    process.env.GITBRANCHES_CONFIG ||
    DEFAULT_CONFIG_PATH;
  const cliRoot =
    options.rootPath ||
    parseCliFlag(argv, '--root=') ||
    process.env.GITBRANCHES_ROOT ||
    null;
  const cliDataDir =
    options.dataDir ||
    parseCliFlag(argv, '--data-dir=') ||
    process.env.GITBRANCHES_RUNDOWN_DIR ||
    null;

  const getEffectiveConfig = () => loadConfig(configPath, cliRoot || DEFAULT_PROJECTS_ROOT);
  const getEffectiveDataDir = () => cliDataDir || getEffectiveConfig().rundown?.dataDir || DEFAULT_RUNDOWN_DIR;
  const resolveRootArg = (requestedRoot) => requestedRoot || cliRoot || getEffectiveConfig().activeRoot;

  const codexClient = options.codexClient ?? (process.env.GITBRANCHES_MCP_CLIENT === 'codex');
  const readOnlyAnnotations = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };
  const appOnlyMeta = { ui: { resourceUri: APP_URI, visibility: codexClient ? ['model'] : ['app'] } };
  const compatUiMeta = { ui: { resourceUri: APP_URI } };

  const server = new McpServer(
    { name: 'gitbranches', version: '2.0.0' },
    { capabilities: { resources: {}, tools: {} } }
  );

  // ── Shared payload builders ───────────────────────────────────────────────

  const loadCurrentPortfolio = (requestedRoot = null, dagMaxNodes = 12) => {
    if (typeof options.loadPortfolio === 'function') return options.loadPortfolio();
    return loadPortfolioPayload({
      configPath,
      rootPath: resolveRootArg(requestedRoot),
      profilesPath: options.profilesPath,
      pluginsDir: options.pluginsDir,
      dagMaxNodes
    });
  };

  const buildCurrentRundown = (date = null, portfolioRef = null) => {
    const cfg = getEffectiveConfig();
    const enabled = cfg.rundown?.enabled !== false;
    const base = buildRundownPayload({
      dataDir: getEffectiveDataDir(),
      date: date || null,
      timezone: cfg.rundown?.timezone,
      sources: cfg.rundown?.sources,
      workflowPreset: cfg.workflowPreset,
      workspaceLabel: cfg.workspaceLabel,
      loadPortfolio: null
    });
    return {
      ...base,
      enabled,
      liveBlockers: portfolioRef ? extractLiveBlockers(portfolioRef) : base.liveBlockers
    };
  };

  const buildUnifiedPayload = ({ root = null, project = null, date = null, tab = null, viewMode = null } = {}) => {
    const cfg = getEffectiveConfig();
    const rundownEnabled = cfg.rundown?.enabled !== false;
    const portfolio = loadCurrentPortfolio(root, 12);
    const rundown = buildCurrentRundown(date, portfolio);

    let initialTab = tab;
    if (!initialTab) {
      if (project) initialTab = 'worktrees';
      else if (rundownEnabled && rundown.availableDates.length > 0) initialTab = 'rundown';
      else initialTab = 'portfolio';
    }
    if (initialTab === 'rundown' && !rundownEnabled) {
      initialTab = 'portfolio';
    }

    return {
      initialTab,
      initialProject: project || null,
      initialViewMode: viewMode || 'lanes',
      rundownEnabled,
      portfolio,
      rundown
    };
  };

  // ── Single Unified UI Resource ────────────────────────────────────────────

  registerAppResource(
    server,
    'GitBranches Unified App',
    APP_URI,
    {
      description: 'App unificada GitBranches: Hoy (Morning Rundown), Portfolio SVG/DAG, Worktrees y DAG, y Compuerta Pre-Merge.',
      mimeType: RESOURCE_MIME_TYPE,
      _meta: { ui: { prefersBorder: false } }
    },
    async () => ({
      contents: [
        {
          uri: APP_URI,
          mimeType: RESOURCE_MIME_TYPE,
          text: options.appHtml ?? resolveHtmlAsset('GITBRANCHES_APP_HTML', DEFAULT_APP_HTML_PATH, 'GitBranches'),
          _meta: { ui: { prefersBorder: false } }
        }
      ]
    })
  );

  // ── Single Visual Entrypoint ──────────────────────────────────────────────

  registerAppTool(
    server,
    'open_gitbranches',
    {
      title: 'GitBranches',
      annotations: readOnlyAnnotations,
      description:
        'Abre la MCP App unificada GitBranches con 4 pestañas conectadas: Hoy (Morning Rundown), Portfolio (carriles SVG + DAG), Worktrees y DAG (archivos locales + preflight) y Pre-Merge.',
      inputSchema: z.object({
        tab: z.enum(['rundown', 'portfolio', 'worktrees', 'review']).optional().describe('Pestaña inicial (opcional).'),
        project: z.string().optional().describe('Carpeta de proyecto inicial a enfocar (opcional).'),
        root: z.string().optional().describe('Carpeta raíz de repositorios o repositorio único (opcional).'),
        date: z.string().regex(DATE_RE).optional().describe('Fecha YYYY-MM-DD del snapshot de Morning Rundown (opcional).'),
        viewMode: z.enum(['lanes', 'dag', 'compact']).optional().describe('Modo gráfico inicial de tarjetas en Portfolio (opcional).')
      }),
      _meta: {
        ui: { resourceUri: APP_URI },
        'com.google.antigravity/ui': {
          entrypoints: [
            { type: 'aux_pane', title: 'GitBranches' },
            { type: 'global', title: 'GitBranches' }
          ]
        }
      }
    },
    async (args = {}) => {
      const payload = buildUnifiedPayload(args);
      return {
        content: [{ type: 'text', text: summarizeUnifiedForModel(payload) }],
        structuredContent: payload
      };
    }
  );

  // ── Backwards-Compatible Model Tools (NO duplicate entrypoints) ──────────

  registerAppTool(
    server,
    'open_portfolio',
    {
      title: 'GitBranches Portfolio',
      annotations: readOnlyAnnotations,
      description:
        'Alias compatible: abre la app unificada GitBranches directamente en la pestaña Portfolio (o Worktrees si se especifica project).',
      inputSchema: z.object({
        root: z.string().optional(),
        project: z.string().optional(),
        tab: z.enum(['portfolio', 'detail', 'worktrees', 'review', 'rundown']).optional(),
        viewMode: z.enum(['lanes', 'dag', 'compact']).optional()
      }),
      _meta: compatUiMeta
    },
    async (args = {}) => {
      const payload = buildUnifiedPayload({
        root: args?.root,
        project: args?.project,
        tab: normalizeLegacyTab(args?.tab, Boolean(args?.project)),
        viewMode: args?.viewMode
      });
      return {
        content: [{ type: 'text', text: summarizeUnifiedForModel(payload) }],
        structuredContent: payload
      };
    }
  );

  registerAppTool(
    server,
    'open_morning_rundown',
    {
      title: 'Morning Rundown',
      annotations: readOnlyAnnotations,
      description:
        'Alias compatible: abre la app unificada GitBranches directamente en la pestaña Hoy (Morning Rundown).',
      inputSchema: z.object({
        date: z.string().regex(DATE_RE).optional()
      }),
      _meta: compatUiMeta
    },
    async (args = {}) => {
      const payload = buildUnifiedPayload({ date: args?.date, tab: 'rundown' });
      return {
        content: [{ type: 'text', text: summarizeUnifiedForModel(payload) }],
        structuredContent: payload
      };
    }
  );

  registerAppTool(
    server,
    'save_rundown_snapshot',
    {
      title: 'Guardar snapshot Morning Rundown',
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
      description:
        'Guarda un snapshot diario estructurado (bloqueos, agenda, correos urgentes, PRs/issues de GitHub, Notion y siguiente tarea recomendada) para la pestaña Hoy de GitBranches.',
      inputSchema: SnapshotInputSchema,
      _meta: compatUiMeta
    },
    async (args) => {
      const saved = saveSnapshot(getEffectiveDataDir(), args);
      const payload = buildUnifiedPayload({ date: saved.date, tab: 'rundown' });
      return {
        content: [
          {
            type: 'text',
            text: `Snapshot Morning Rundown guardado para ${saved.date}.\n${summarizeUnifiedForModel(payload)}`
          }
        ],
        structuredContent: payload
      };
    }
  );

  // ── App-Only Live Refresh & Action Tools (0 tokens) ──────────────────────

  registerAppTool(
    server,
    'portfolio_refresh',
    {
      title: 'Refrescar GitBranches Portfolio',
      description: 'Recarga el estado vivo de proyectos, worktrees SVG y grafo DAG sin consumir tokens del modelo.',
      inputSchema: z.object({ root: z.string().optional() }),
      annotations: readOnlyAnnotations,
      _meta: appOnlyMeta
    },
    async (args = {}) => {
      const portfolio = loadCurrentPortfolio(args?.root || null, 12);
      const rundown = buildCurrentRundown(null, portfolio);
      return {
        content: [{ type: 'text', text: `Actualizado (${portfolio.metrics.totalProjects} proyectos).` }],
        structuredContent: { portfolio, rundown }
      };
    }
  );

  registerAppTool(
    server,
    'portfolio_project_detail',
    {
      title: 'Inspector de Worktrees y DAG',
      description: 'Inspecciona worktrees, archivos dirty con file:// URI, grafo DAG de 36 commits y tareas de PLAN.md.',
      inputSchema: z.object({
        project: z.string().min(1),
        root: z.string().optional()
      }),
      annotations: readOnlyAnnotations,
      _meta: appOnlyMeta
    },
    async ({ project, root }) => {
      const detail = loadProjectDetailPayload({
        configPath,
        rootPath: resolveRootArg(root),
        project,
        profilesPath: options.profilesPath,
        pluginsDir: options.pluginsDir
      });
      return {
        content: [{ type: 'text', text: `Detalle solo lectura de ${detail.folder} (${detail.worktrees.length} worktree(s)).` }],
        structuredContent: { detail }
      };
    }
  );

  registerAppTool(
    server,
    'portfolio_preflight',
    {
      title: 'Preflight solo lectura de carril/worktree',
      description: 'Evalúa alineación de rama y archivos sin commit en un worktree sin mutar Git.',
      inputSchema: z.object({
        project: z.string().min(1),
        laneOrBranch: z.string().optional(),
        root: z.string().optional()
      }),
      annotations: readOnlyAnnotations,
      _meta: appOnlyMeta
    },
    async ({ project, laneOrBranch, root }) => {
      const preflight = runReadOnlyPreflight({
        configPath,
        rootPath: resolveRootArg(root),
        project,
        laneOrBranch,
        profilesPath: options.profilesPath,
        pluginsDir: options.pluginsDir
      });
      return {
        content: [{ type: 'text', text: preflight.summary }],
        structuredContent: { preflight }
      };
    }
  );

  registerAppTool(
    server,
    'portfolio_review_gate',
    {
      title: 'Compuerta de Revisión Pre-Merge',
      description: 'Genera diff stat contra la rama raíz y paquete de revisión pre-merge configurable.',
      inputSchema: z.object({
        project: z.string().min(1),
        sourceBranch: z.string().optional(),
        root: z.string().optional()
      }),
      annotations: readOnlyAnnotations,
      _meta: appOnlyMeta
    },
    async ({ project, sourceBranch, root }) => {
      const snapshot = buildReviewGateSnapshot({
        configPath,
        rootPath: resolveRootArg(root),
        project,
        sourceBranch: sourceBranch || null,
        profilesPath: options.profilesPath,
        pluginsDir: options.pluginsDir
      });
      return {
        content: [{ type: 'text', text: `Snapshot Pre-Merge listo para ${snapshot.projectFolder} (${snapshot.sourceBranch}).` }],
        structuredContent: { snapshot }
      };
    }
  );

  registerAppTool(
    server,
    'rundown_refresh',
    {
      title: 'Refrescar Morning Rundown',
      annotations: readOnlyAnnotations,
      description: 'Recarga el snapshot seleccionado y los bloqueos en vivo del portfolio sin consumir tokens del modelo.',
      inputSchema: z.object({
        date: z.string().regex(DATE_RE).optional(),
        root: z.string().optional()
      }),
      _meta: appOnlyMeta
    },
    async (args = {}) => {
      const portfolio = loadCurrentPortfolio(args?.root || null, 12);
      const rundown = buildCurrentRundown(args?.date || null, portfolio);
      return {
        content: [{ type: 'text', text: `Rundown actualizado (${rundown.selectedDate || rundown.today}).` }],
        structuredContent: { rundown, portfolio }
      };
    }
  );

  return server;
}

function isDirectEntry() {
  if (!process.argv[1]) return false;
  return import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
}

if (isDirectEntry()) {
  const server = createGitBranchesMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
