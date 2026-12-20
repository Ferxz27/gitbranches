#!/usr/bin/env node
/**
 * Unified MCP App Server for GitBranches (SEP-1865 + Antigravity extensions).
 *
 * Exposes two interactive MCP App entrypoints from a single configurable server:
 * 1. `open_portfolio`       -> `ui://gitbranches/portfolio.html`
 *    Live read-only Git portfolio with graphical SVG Worktree Lanes, Interactive
 *    Commit DAG, Worktree & Dirty-file Inspector, and Pre-Merge Review Gate.
 * 2. `open_morning_rundown` -> `ui://gitbranches/rundown.html`
 *    Daily executive briefing combining live GitBranches portfolio blockers with
 *    persisted daily snapshots (GitHub, Notion, Gmail, Calendar, next action).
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
  saveSnapshot
} from './rundown-store.mjs';

export const PORTFOLIO_APP_URI = 'ui://gitbranches/portfolio.html';
export const RUNDOWN_APP_URI = 'ui://gitbranches/rundown.html';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const DEFAULT_PORTFOLIO_HTML_PATH = resolve(__dirname, '..', 'dist', 'portfolio-app.html');
const DEFAULT_RUNDOWN_HTML_PATH = resolve(__dirname, '..', 'dist', 'rundown-app.html');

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

function summarizePortfolioForModel(summary) {
  const m = summary.metrics;
  const header = summary.workspaceLabel
    ? `GitBranches Portfolio (${summary.workspaceLabel})`
    : 'GitBranches Portfolio';
  const lines = [
    `${header} — ${m.totalProjects} proyectos | ${m.totalBranches} ramas | ${m.totalWorktrees} worktrees | Divergentes: ${m.divergedProjects} | Con cambios locales: ${m.dirtyProjects} | Avance promedio: ${m.averageProgress}%.`,
    ...summary.projects.map((p) => {
      const gh = p.hasGithubRemote ? 'GitHub' : 'Local';
      const status = p.diverged ? 'DIVERGENTE' : p.totalDirty > 0 ? `${p.totalDirty} dirty` : 'limpio';
      return `- ${p.folder} [${gh}] (${p.primaryAgent}): ${p.rootBranch}@${p.rootCommit || '?'} | ${p.git.worktrees.length} wt | ${status} | ${p.progressPercent}%`;
    })
  ];
  return lines.join('\n');
}

function summarizeRundownForModel(payload) {
  const lines = [];
  if (payload.snapshot) {
    const s = payload.snapshot;
    lines.push(
      `Morning Rundown (${s.date}) — Bloqueos: ${s.blockers.length} | Agenda: ${s.agenda.length} | Correos: ${s.emails.length} | GitHub: ${s.github.length} | Notion: ${s.notion.length}.`
    );
    if (s.nextAction?.title) {
      lines.push(`Siguiente acción recomendada: ${s.nextAction.title}`);
    }
  } else {
    lines.push(
      `Morning Rundown — Sin snapshot guardado aún (hoy ${payload.today}). Usa save_rundown_snapshot para guardar el resumen diario.`
    );
  }
  if (payload.livePortfolio?.metrics) {
    const m = payload.livePortfolio.metrics;
    lines.push(
      `Portfolio en vivo: ${m.totalProjects} proyectos | ${m.totalWorktrees} worktrees | Divergentes: ${m.divergedProjects} | Con cambios locales: ${m.dirtyProjects} | Limpios: ${m.cleanProjects}.`
    );
  }
  return lines.join('\n');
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
  const portfolioAppOnlyMeta = { ui: { resourceUri: PORTFOLIO_APP_URI, visibility: codexClient ? ['model'] : ['app'] } };
  const rundownAppOnlyMeta = { ui: { resourceUri: RUNDOWN_APP_URI, visibility: codexClient ? ['model'] : ['app'] } };

  const server = new McpServer(
    { name: 'gitbranches', version: '1.0.0' },
    { capabilities: { resources: {}, tools: {} } }
  );

  // ── UI Resources ──────────────────────────────────────────────────────────

  registerAppResource(
    server,
    'GitBranches Portfolio & Worktrees App',
    PORTFOLIO_APP_URI,
    {
      description: 'Interfaz gráfica interactiva de repositorios, carriles de worktrees SVG, grafo DAG y compuerta pre-merge.',
      mimeType: RESOURCE_MIME_TYPE,
      _meta: { ui: { prefersBorder: false } }
    },
    async () => ({
      contents: [
        {
          uri: PORTFOLIO_APP_URI,
          mimeType: RESOURCE_MIME_TYPE,
          text: options.portfolioHtml ?? resolveHtmlAsset('GITBRANCHES_PORTFOLIO_HTML', DEFAULT_PORTFOLIO_HTML_PATH, 'GitBranches Portfolio'),
          _meta: { ui: { prefersBorder: false } }
        }
      ]
    })
  );

  registerAppResource(
    server,
    'GitBranches Morning Rundown App',
    RUNDOWN_APP_URI,
    {
      description: 'Dashboard matutino híbrido: salud en vivo de worktrees/repositorios + snapshots diarios de GitHub, Notion, Gmail y Calendar.',
      mimeType: RESOURCE_MIME_TYPE,
      _meta: { ui: { prefersBorder: false } }
    },
    async () => ({
      contents: [
        {
          uri: RUNDOWN_APP_URI,
          mimeType: RESOURCE_MIME_TYPE,
          text: options.rundownHtml ?? resolveHtmlAsset('GITBRANCHES_RUNDOWN_HTML', DEFAULT_RUNDOWN_HTML_PATH, 'GitBranches Morning Rundown'),
          _meta: { ui: { prefersBorder: false } }
        }
      ]
    })
  );

  // ── Entrypoint 1: Portfolio, Graphical Worktrees & DAG ───────────────────

  registerAppTool(
    server,
    'open_portfolio',
    {
      title: 'GitBranches Portfolio',
      annotations: readOnlyAnnotations,
      description:
        'Abre la MCP App interactiva GitBranches Portfolio con diagrama SVG de worktrees/carriles, grafo DAG de commits, inspector de archivos locales y compuerta de revisión pre-merge en modo solo lectura.',
      inputSchema: z.object({
        root: z.string().optional().describe('Ruta de carpeta de proyectos o repositorio único a inspeccionar (opcional).'),
        project: z.string().optional().describe('Carpeta de proyecto inicial a enfocar (opcional).'),
        tab: z.enum(['portfolio', 'detail', 'review']).optional().describe('Vista inicial (opcional).'),
        viewMode: z.enum(['lanes', 'dag', 'compact']).optional().describe('Modo gráfico inicial de tarjetas (opcional).')
      }),
      _meta: {
        ui: { resourceUri: PORTFOLIO_APP_URI },
        'com.google.antigravity/ui': {
          entrypoints: [
            { type: 'aux_pane', title: 'GitBranches Portfolio' },
            { type: 'global', title: 'GitBranches Portfolio' }
          ]
        }
      }
    },
    async (args = {}) => {
      const summary = loadPortfolioPayload({
        configPath,
        rootPath: resolveRootArg(args?.root),
        profilesPath: options.profilesPath,
        pluginsDir: options.pluginsDir
      });
      const initialProject = args?.project || null;
      const initialTab = args?.tab || (initialProject ? 'detail' : 'portfolio');
      return {
        content: [{ type: 'text', text: summarizePortfolioForModel(summary) }],
        structuredContent: {
          initialProject,
          initialTab,
          initialViewMode: args?.viewMode || 'lanes',
          portfolio: summary
        }
      };
    }
  );

  registerAppTool(
    server,
    'portfolio_refresh',
    {
      title: 'Refrescar GitBranches Portfolio',
      description: 'Recarga el estado vivo de proyectos, worktrees SVG y grafo DAG sin consumir tokens del modelo.',
      inputSchema: z.object({
        root: z.string().optional()
      }),
      annotations: readOnlyAnnotations,
      _meta: portfolioAppOnlyMeta
    },
    async (args = {}) => {
      const summary = loadPortfolioPayload({
        configPath,
        rootPath: resolveRootArg(args?.root),
        profilesPath: options.profilesPath,
        pluginsDir: options.pluginsDir
      });
      return {
        content: [{ type: 'text', text: `Actualizado (${summary.metrics.totalProjects} proyectos).` }],
        structuredContent: { portfolio: summary }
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
      _meta: portfolioAppOnlyMeta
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
      _meta: portfolioAppOnlyMeta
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
      description: 'Genera diff stat contra la rama raíz y paquete de revisión pre-merge configurable (CodeRabbit / Qodo / Thermos / Local Diff).',
      inputSchema: z.object({
        project: z.string().min(1),
        sourceBranch: z.string().optional(),
        root: z.string().optional()
      }),
      annotations: readOnlyAnnotations,
      _meta: portfolioAppOnlyMeta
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

  // ── Entrypoint 2: Morning Rundown ────────────────────────────────────────

  const loadPortfolioForRundown = () => {
    if (typeof options.loadPortfolio === 'function') return options.loadPortfolio();
    return loadPortfolioPayload({
      configPath,
      rootPath: resolveRootArg(null),
      profilesPath: options.profilesPath,
      pluginsDir: options.pluginsDir,
      dagMaxNodes: 6
    });
  };

  const buildCurrentRundown = (date) => {
    const cfg = getEffectiveConfig();
    return buildRundownPayload({
      dataDir: getEffectiveDataDir(),
      date: date || null,
      timezone: cfg.rundown?.timezone,
      sources: cfg.rundown?.sources,
      workflowPreset: cfg.workflowPreset,
      workspaceLabel: cfg.workspaceLabel,
      loadPortfolio: loadPortfolioForRundown
    });
  };

  registerAppTool(
    server,
    'open_morning_rundown',
    {
      title: 'Morning Rundown',
      annotations: readOnlyAnnotations,
      description:
        'Abre el dashboard interactivo Morning Rundown con la salud en vivo de los repositorios/worktrees y el snapshot diario (bloqueos, agenda, correos, GitHub y Notion).',
      inputSchema: z.object({
        date: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional()
          .describe('Fecha del snapshot a mostrar en formato YYYY-MM-DD (opcional).')
      }),
      _meta: {
        ui: { resourceUri: RUNDOWN_APP_URI },
        'com.google.antigravity/ui': {
          entrypoints: [
            { type: 'aux_pane', title: 'Morning Rundown' },
            { type: 'global', title: 'Morning Rundown' }
          ]
        }
      }
    },
    async (args = {}) => {
      const payload = buildCurrentRundown(args?.date || null);
      return {
        content: [{ type: 'text', text: summarizeRundownForModel(payload) }],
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
        'Guarda un snapshot diario estructurado (bloqueos, agenda, correos urgentes, PRs/issues de GitHub, Notion y siguiente tarea recomendada) para el dashboard Morning Rundown.',
      inputSchema: SnapshotInputSchema,
      _meta: { ui: { resourceUri: RUNDOWN_APP_URI } }
    },
    async (args) => {
      const saved = saveSnapshot(getEffectiveDataDir(), args);
      const payload = buildCurrentRundown(saved.date);
      return {
        content: [
          {
            type: 'text',
            text: `Snapshot Morning Rundown guardado para ${saved.date}.\n${summarizeRundownForModel(payload)}`
          }
        ],
        structuredContent: payload
      };
    }
  );

  registerAppTool(
    server,
    'rundown_refresh',
    {
      title: 'Refrescar Morning Rundown',
      annotations: readOnlyAnnotations,
      description: 'Recarga la salud en vivo del portfolio y el snapshot seleccionado sin consumir tokens del modelo.',
      inputSchema: z.object({
        date: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional()
      }),
      _meta: rundownAppOnlyMeta
    },
    async (args = {}) => {
      const payload = buildCurrentRundown(args?.date || null);
      return {
        content: [{ type: 'text', text: summarizeRundownForModel(payload) }],
        structuredContent: payload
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
