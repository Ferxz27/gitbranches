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
  loadConfig,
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
    displayName: 'GitBranches · Portfolio, Worktrees & Morning Rundown',
    version: '1.0.0',
    description:
      'MCP App todo-en-uno de GitBranches: visualización gráfica SVG de worktrees y carriles por agente, grafo DAG interactivo, compuerta de revisión pre-merge y Morning Rundown configurable.',
    logo: 'assets/logo.svg',
    suggestedPrompts: [
      'Abre GitBranches Portfolio y revisa el diagrama de worktrees y grafo DAG de mis repositorios',
      'Prepara la compuerta de revisión pre-merge de mi rama activa sin modificar Git',
      'Abre Morning Rundown y actualiza el snapshot diario con mis fuentes conectadas'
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
  const client =
    parseArg(argv, '--client') ||
    (existsSync(DEFAULT_ANTIGRAVITY_PLUGINS_DIR) ? 'antigravity' : 'print');
  const preset = parseArg(argv, '--preset') || 'default';
  const rootArg = parseArg(argv, '--root');
  const configPath = resolve(parseArg(argv, '--config') || DEFAULT_CONFIG_PATH);
  const pluginName = parseArg(argv, '--plugin-name') || 'gitbranches';
  const dataDir = parseArg(argv, '--data-dir');
  const pluginsDir = parseArg(argv, '--plugins-dir') || DEFAULT_ANTIGRAVITY_PLUGINS_DIR;
  const skipInstall = argv.includes('--skip-install');
  const skipBuild = argv.includes('--skip-build');
  const dryRun = argv.includes('--dry-run');

  if (rootArg) {
    const validatedRoot = validateDirectoryPath(rootArg);
    const baseCfg = existsSync(configPath)
      ? loadConfig(configPath, validatedRoot)
      : createDefaultConfig(validatedRoot, preset);
    const presetCfg = createDefaultConfig(validatedRoot, preset);
    const merged = {
      ...baseCfg,
      workflowPreset: presetCfg.workflowPreset,
      workspaceLabel: baseCfg.workspaceLabel || presetCfg.workspaceLabel,
      activeRoot: validatedRoot,
      agents: existsSync(configPath) ? baseCfg.agents : presetCfg.agents,
      roots: baseCfg.roots.some((r) => resolve(r.path).toLowerCase() === validatedRoot.toLowerCase())
        ? baseCfg.roots
        : [...baseCfg.roots, presetCfg.roots[0]]
    };
    if (!dryRun) {
      saveConfig(configPath, merged);
      console.log(`[setup:mcp] Configuración actualizada en ${configPath}`);
    }
  } else if (!existsSync(configPath) && !dryRun) {
    const cfg = createDefaultConfig(REPO_ROOT, preset);
    saveConfig(configPath, cfg);
    console.log(`[setup:mcp] Configuración inicial creada en ${configPath} (preset: ${preset})`);
  }

  if (!dryRun) {
    if (!skipInstall && !existsSync(join(REPO_ROOT, 'mcp', 'node_modules'))) {
      console.log('[setup:mcp] Instalando dependencias MCP en mcp/...');
      runNpmInMcp(['install', '--no-audit', '--no-fund']);
    }
    if (!skipBuild) {
      console.log('[setup:mcp] Empaquetando MCP Apps (Portfolio & Worktrees + Morning Rundown)...');
      runMcpUiBuild();
    }
  }

  if (client.toLowerCase() === 'antigravity') {
    const installed = installAntigravityPlugin({
      pluginsDir,
      pluginName,
      repoRoot: REPO_ROOT,
      configPath,
      dataDir,
      preset,
      dryRun
    });
    console.log(`[setup:mcp] Plugin Antigravity ${dryRun ? '(dry-run) ' : ''}listo en: ${installed.targetDir}`);
    console.log(`[setup:mcp] Entrypoints: "GitBranches Portfolio" y "Morning Rundown"`);
  } else {
    console.log(`\n=== Configuración MCP para ${client} ===\n`);
    console.log(
      buildClientMcpSnippet({
        client,
        repoRoot: REPO_ROOT,
        configPath,
        dataDir
      })
    );
    console.log('');
  }
}
