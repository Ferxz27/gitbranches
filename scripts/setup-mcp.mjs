#!/usr/bin/env node
/**
 * Cross-client installer & configurator for the unified GitBranches MCP App server
 * (Portfolio & Worktrees SVG/DAG + Pre-Merge Review Gate + Morning Rundown).
 *
 * Supports:
 * - Antigravity (generates plugin bundle in ~/.gemini/config/plugins/<name>/)
 * - Claude Code / Claude Desktop (prints ready-to-paste mcpServers JSON)
 * - Cursor (prints .cursor/mcp.json snippet)
 * - Codex (prints ~/.codex/config.toml snippet)
 * - Windsurf (prints mcp_config.json snippet)
 * - VS Code (prints .vscode/mcp.json snippet with servers.gitbranches.type="stdio")
 * - Any MCP-compatible client (--client print)
 */

import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_CONFIG_PATH,
  WORKFLOW_PRESETS,
  createDefaultConfig,
  isValidTimezone,
  loadConfig,
  normalizeAgentsConfig,
  saveConfig,
  validateDirectoryPath
} from '../src/config.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
export const REPO_ROOT = resolve(__dirname, '..');
export const DEFAULT_ANTIGRAVITY_PLUGINS_DIR = join(homedir(), '.gemini', 'config', 'plugins');

const SAFE_PLUGIN_NAME_RE = /^[a-z0-9][a-z0-9_-]{0,40}$/;

export function normalizePluginName(rawName = 'gitbranches') {
  const clean = String(rawName || 'gitbranches').trim().toLowerCase();
  if (!SAFE_PLUGIN_NAME_RE.test(clean)) {
    throw new Error(`Nombre de plugin inválido "${rawName}". Usa solo minúsculas, números, guiones o guion bajo.`);
  }
  return clean;
}

export function formatSetupHelp() {
  return [
    'Uso: npm run setup:mcp -- [opciones]',
    '',
    'Instala dependencias de mcp/, compila la MCP App unificada (mcp/dist/gitbranches-app.html)',
    'y genera la configuración para tu cliente MCP y tu entorno local (gitbranches.config.json).',
    '',
    'Opciones:',
    '  --client <nombre>      antigravity | claude | cursor | codex | windsurf | vscode | print',
    '  --preset <id>          default | claude | cursor | ecc | multi-agent',
    '  --agents <csv>         Lista de agentes/carriles (ej. claude,cursor,copilot)',
    '  --root <ruta>          Carpeta con repositorios o repositorio Git único',
    '  --timezone <IANA>      Zona horaria del Morning Rundown (ej. UTC, Europe/Madrid)',
    '  --data-dir <ruta>      Carpeta de snapshots diarios del Morning Rundown',
    '  --label <texto>        Etiqueta opcional del workspace (workspaceLabel)',
    '  --no-rundown           Desactiva la pestaña Hoy (Morning Rundown)',
    '  --config <ruta>        Ruta alternativa a gitbranches.config.json',
    '  --plugin-name <nombre> Nombre del plugin local de Antigravity (defecto: gitbranches)',
    '  --plugins-dir <ruta>   Carpeta de plugins de Antigravity',
    '  --force-install        Fuerza la reinstalación de dependencias en mcp/',
    '  --skip-install         Omite la instalación de dependencias en mcp/',
    '  --skip-build           Omite el empaquetado de mcp/dist/gitbranches-app.html',
    '  --dry-run              Muestra la configuración sin escribir archivos ni instalar',
    '  -h, --help             Muestra esta ayuda y sale',
    ''
  ].join('\n');
}

export function parseAgentsCsv(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const ids = raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  if (ids.length === 0) return null;
  return normalizeAgentsConfig(ids);
}

export function getClientTargetHint(client = 'print') {
  const key = String(client || 'print').trim().toLowerCase();
  const hints = {
    antigravity: 'Reinicia o recarga los plugins en Antigravity para abrir "GitBranches" desde la barra lateral o el panel auxiliar.',
    claude: 'Copia el JSON en tu config de Claude Desktop (claude_desktop_config.json) o ejecuta `claude mcp add-json gitbranches ...` en Claude Code.',
    cursor: 'Guarda el bloque JSON en .cursor/mcp.json (proyecto) o ~/.cursor/mcp.json (global) y recarga MCP en Cursor.',
    codex: 'Añade el bloque TOML a ~/.codex/config.toml y reinicia Codex.',
    windsurf: 'Copia el bloque JSON en ~/.codeium/windsurf/mcp_config.json y recarga los servidores MCP en Windsurf.',
    vscode: 'Guarda el bloque JSON en .vscode/mcp.json de tu workspace (o en la configuración MCP de usuario) en VS Code.',
    print: 'Pega el bloque JSON en la sección mcpServers de tu cliente MCP.'
  };
  return hints[key] || hints.print;
}

export function mergeSetupConfig({
  configPath = DEFAULT_CONFIG_PATH,
  rootArg = null,
  preset = 'default',
  hasExplicitPreset = false,
  agentsCsv = null,
  timezone = null,
  dataDir = null,
  workspaceLabel = null,
  disableRundown = false
} = {}) {
  const hasTimezone = timezone !== null && timezone !== undefined && String(timezone).trim() !== '';
  if (hasTimezone && !isValidTimezone(String(timezone).trim())) {
    throw new Error(`Zona horaria IANA inválida "${timezone}". Ejemplo válido: UTC, Europe/Madrid, America/Mexico_City.`);
  }

  const resolvedConfigPath = resolve(configPath);
  const configExists = existsSync(resolvedConfigPath);
  const validatedRoot = rootArg ? validateDirectoryPath(rootArg) : null;
  const existingCfg = configExists ? loadConfig(resolvedConfigPath) : null;
  const effectiveRoot = validatedRoot || existingCfg?.activeRoot || REPO_ROOT;
  const presetCfg = createDefaultConfig(effectiveRoot, preset);
  const baseCfg = configExists ? loadConfig(resolvedConfigPath, effectiveRoot) : presetCfg;

  const parsedAgents = parseAgentsCsv(agentsCsv);
  const nextAgents = parsedAgents
    ? parsedAgents
    : hasExplicitPreset || !configExists
      ? presetCfg.agents
      : baseCfg.agents;

  const nextWorkflowPreset = hasExplicitPreset || !configExists
    ? presetCfg.workflowPreset
    : baseCfg.workflowPreset;

  const nextReviewGate = hasExplicitPreset || !configExists
    ? presetCfg.reviewGate
    : baseCfg.reviewGate;

  let nextRoots = baseCfg.roots;
  if (validatedRoot) {
    const existsInRoots = baseCfg.roots.some(
      (r) => resolve(r.path).toLowerCase() === validatedRoot.toLowerCase()
    );
    nextRoots = existsInRoots ? baseCfg.roots : [...baseCfg.roots, presetCfg.roots[0]];
  }

  const nextRundown = {
    ...(configExists ? baseCfg.rundown : presetCfg.rundown)
  };
  if (disableRundown) {
    nextRundown.enabled = false;
  }
  if (hasTimezone) {
    nextRundown.timezone = String(timezone).trim();
  }
  if (dataDir && String(dataDir).trim()) {
    nextRundown.dataDir = resolve(String(dataDir).trim());
  }

  let nextWorkspaceLabel = baseCfg.workspaceLabel;
  if (workspaceLabel !== null && workspaceLabel !== undefined) {
    nextWorkspaceLabel = String(workspaceLabel).trim().slice(0, 40);
  } else if (hasExplicitPreset && !baseCfg.workspaceLabel) {
    nextWorkspaceLabel = presetCfg.workspaceLabel;
  }

  return {
    ...baseCfg,
    workflowPreset: nextWorkflowPreset,
    workspaceLabel: nextWorkspaceLabel,
    activeRoot: validatedRoot || baseCfg.activeRoot,
    agents: nextAgents,
    roots: nextRoots,
    rundown: nextRundown,
    reviewGate: nextReviewGate
  };
}

export function buildServerArgs({ repoRoot = REPO_ROOT, configPath = DEFAULT_CONFIG_PATH, dataDir = null } = {}) {
  const serverEntry = resolve(repoRoot, 'mcp', 'server', 'index.mjs');
  const args = [serverEntry, `--config=${resolve(configPath)}`];
  if (dataDir) {
    args.push(`--data-dir=${dataDir}`);
  }
  return args;
}

export function buildAntigravityPluginFiles({
  repoRoot = REPO_ROOT,
  pluginName = 'gitbranches',
  configPath = DEFAULT_CONFIG_PATH,
  dataDir = null,
  preset = 'default'
} = {}) {
  const safeName = normalizePluginName(pluginName);
  const presetInfo = WORKFLOW_PRESETS[preset] || WORKFLOW_PRESETS.default;

  const pluginJson = {
    name: safeName,
    displayName: 'GitBranches',
    version: '2.0.0',
    description:
      'MCP App unificada todo-en-uno de GitBranches (4 pestañas: Hoy / Morning Rundown, Portfolio SVG/DAG, Worktrees y DAG, y Pre-Merge).',
    logo: 'assets/logo.svg',
    suggestedPrompts: [
      'Abre GitBranches en la pestaña Portfolio y revisa el diagrama de worktrees y grafo DAG',
      'Abre GitBranches en Hoy para revisar bloqueos activos, agenda y Morning Rundown',
      'Prepara la compuerta Pre-Merge de mi rama activa en GitBranches sin modificar Git'
    ],
    metadata: {
      workflowPreset: presetInfo.id
    }
  };

  const mcpConfig = {
    mcpServers: {
      gitbranches: {
        command: 'node',
        args: buildServerArgs({
          repoRoot,
          configPath,
          dataDir: dataDir || '${PLUGIN_DATA}'
        })
      }
    }
  };

  return { safeName, pluginJson, mcpConfig };
}

export function buildClientMcpSnippet({
  client = 'claude',
  repoRoot = REPO_ROOT,
  configPath = DEFAULT_CONFIG_PATH,
  dataDir = null
} = {}) {
  const args = buildServerArgs({ repoRoot, configPath, dataDir });
  const normalizedClient = String(client || 'print').trim().toLowerCase();

  if (normalizedClient === 'codex') {
    const escapedArgs = args.map((a) => JSON.stringify(a)).join(', ');
    return [
      '# ~/.codex/config.toml',
      '[mcp_servers.gitbranches]',
      'command = "node"',
      `args = [${escapedArgs}]`,
      'env = { GITBRANCHES_MCP_CLIENT = "codex" }'
    ].join('\n');
  }

  if (normalizedClient === 'vscode') {
    return JSON.stringify(
      {
        servers: {
          gitbranches: {
            type: 'stdio',
            command: 'node',
            args
          }
        }
      },
      null,
      2
    );
  }

  return JSON.stringify(
    {
      mcpServers: {
        gitbranches: {
          command: 'node',
          args
        }
      }
    },
    null,
    2
  );
}

export function installAntigravityPlugin({
  pluginsDir = DEFAULT_ANTIGRAVITY_PLUGINS_DIR,
  pluginName = 'gitbranches',
  repoRoot = REPO_ROOT,
  configPath = DEFAULT_CONFIG_PATH,
  dataDir = null,
  preset = 'default',
  dryRun = false
} = {}) {
  const { safeName, pluginJson, mcpConfig } = buildAntigravityPluginFiles({
    repoRoot,
    pluginName,
    configPath,
    dataDir,
    preset
  });
  const targetDir = join(resolve(pluginsDir), safeName);
  const assetsDir = join(targetDir, 'assets');
  const sourceLogo = join(resolve(repoRoot), 'assets', 'logo.svg');

  if (!dryRun) {
    mkdirSync(assetsDir, { recursive: true });
    writeFileSync(join(targetDir, 'plugin.json'), JSON.stringify(pluginJson, null, 2) + '\n', 'utf8');
    writeFileSync(join(targetDir, 'mcp_config.json'), JSON.stringify(mcpConfig, null, 2) + '\n', 'utf8');
    if (existsSync(sourceLogo)) {
      copyFileSync(sourceLogo, join(assetsDir, 'logo.svg'));
    }
  }

  return {
    targetDir,
    pluginJsonPath: join(targetDir, 'plugin.json'),
    mcpConfigPath: join(targetDir, 'mcp_config.json'),
    pluginJson,
    mcpConfig
  };
}

function parseArg(argv, flag) {
  const eq = argv.find((a) => a.startsWith(`${flag}=`));
  if (eq) return eq.slice(flag.length + 1);
  const idx = argv.indexOf(flag);
  if (idx !== -1 && argv[idx + 1] && !argv[idx + 1].startsWith('--')) {
    return argv[idx + 1];
  }
  return null;
}

function runNpmInMcp(args) {
  const cwd = join(REPO_ROOT, 'mcp');
  if (process.platform === 'win32') {
    const npmCli = join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
    if (existsSync(npmCli)) {
      execFileSync(process.execPath, [npmCli, ...args], { cwd, stdio: 'inherit' });
      return;
    }
    execFileSync('cmd.exe', ['/d', '/s', '/c', 'npm.cmd', ...args], { cwd, stdio: 'inherit' });
    return;
  }
  execFileSync('npm', args, { cwd, stdio: 'inherit' });
}

function runMcpUiBuild() {
  execFileSync(process.execPath, [join(REPO_ROOT, 'mcp', 'scripts', 'build-ui.mjs')], {
    cwd: join(REPO_ROOT, 'mcp'),
    stdio: 'inherit'
  });
}

function isDirectEntry() {
  return Boolean(process.argv[1] && resolve(process.argv[1]) === resolve(__filename));
}

if (isDirectEntry()) {
  const argv = process.argv.slice(2);
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(formatSetupHelp());
    process.exit(0);
  }

  const client =
    parseArg(argv, '--client') ||
    (existsSync(DEFAULT_ANTIGRAVITY_PLUGINS_DIR) ? 'antigravity' : 'print');
  const hasExplicitPreset = argv.some((a) => a === '--preset' || a.startsWith('--preset='));
  const preset = parseArg(argv, '--preset') || 'default';
  const agentsCsv = parseArg(argv, '--agents');
  const rootArg = parseArg(argv, '--root');
  const configPath = resolve(parseArg(argv, '--config') || DEFAULT_CONFIG_PATH);
  const pluginName = parseArg(argv, '--plugin-name') || 'gitbranches';
  const timezone = parseArg(argv, '--timezone');
  const dataDir = parseArg(argv, '--data-dir');
  const workspaceLabel = parseArg(argv, '--label');
  const pluginsDir = parseArg(argv, '--plugins-dir') || DEFAULT_ANTIGRAVITY_PLUGINS_DIR;
  const disableRundown = argv.includes('--no-rundown');
  const forceInstall = argv.includes('--force-install');
  const skipInstall = argv.includes('--skip-install');
  const skipBuild = argv.includes('--skip-build');
  const dryRun = argv.includes('--dry-run');

  const configExists = existsSync(configPath);
  const hasConfigFlags = Boolean(
    rootArg ||
    hasExplicitPreset ||
    agentsCsv ||
    timezone ||
    dataDir ||
    workspaceLabel !== null ||
    disableRundown
  );

  const mergedConfig = mergeSetupConfig({
    configPath,
    rootArg,
    preset,
    hasExplicitPreset,
    agentsCsv,
    timezone,
    dataDir,
    workspaceLabel,
    disableRundown
  });

  if (!dryRun && (!configExists || hasConfigFlags)) {
    saveConfig(configPath, mergedConfig);
    console.log(`[setup:mcp] Configuración ${configExists ? 'actualizada' : 'creada'} en ${configPath}`);
  }

  const mcpNodeModules = join(REPO_ROOT, 'mcp', 'node_modules');
  const mcpLockfile = join(REPO_ROOT, 'mcp', 'package-lock.json');
  if (!dryRun) {
    if (!skipInstall && (forceInstall || !existsSync(mcpNodeModules))) {
      const npmArgs = existsSync(mcpLockfile)
        ? ['ci', '--no-audit', '--no-fund']
        : ['install', '--no-audit', '--no-fund'];
      console.log(`[setup:mcp] Instalando dependencias MCP en mcp/ (npm ${npmArgs[0]})...`);
      runNpmInMcp(npmArgs);
    }
    if (!skipBuild) {
      console.log('[setup:mcp] Empaquetando MCP App unificada (GitBranches)...');
      runMcpUiBuild();
    }
  }

  const normalizedClient = client.toLowerCase();
  if (normalizedClient === 'antigravity') {
    const installed = installAntigravityPlugin({
      pluginsDir,
      pluginName,
      repoRoot: REPO_ROOT,
      configPath,
      dataDir,
      preset: mergedConfig.workflowPreset,
      dryRun
    });
    console.log(`[setup:mcp] Plugin Antigravity ${dryRun ? '(dry-run) ' : ''}listo en: ${installed.targetDir}`);
    console.log(`[setup:mcp] Entrypoint único: "GitBranches" (4 pestañas: Hoy, Portfolio, Worktrees y DAG, Pre-Merge)`);
  } else {
    console.log(`\n=== Configuración MCP para ${normalizedClient} ===\n`);
    console.log(
      buildClientMcpSnippet({
        client: normalizedClient,
        repoRoot: REPO_ROOT,
        configPath,
        dataDir
      })
    );
    console.log('');
  }

  const bundlePath = join(REPO_ROOT, 'mcp', 'dist', 'gitbranches-app.html');
  const bundleStatus = existsSync(bundlePath) ? bundlePath : 'pendiente de compilar (ejecuta sin --skip-build/--dry-run)';
  const agentIds = mergedConfig.agents.map((a) => a.id).join(', ') || 'ninguno';

  console.log('[setup:mcp] Resumen:');
  console.log(`  - Config:     ${configPath}${dryRun ? ' (sin escribir: --dry-run)' : ''}`);
  console.log(`  - Root:       ${mergedConfig.activeRoot}`);
  console.log(`  - Preset:     ${mergedConfig.workflowPreset} (agentes: ${agentIds})`);
  console.log(`  - Rundown:    ${mergedConfig.rundown.enabled ? `activo (${mergedConfig.rundown.timezone})` : 'desactivado'}`);
  console.log(`  - UI bundle:  ${bundleStatus}`);
  console.log(`  - Siguiente:  ${getClientTargetHint(normalizedClient)}`);
}
