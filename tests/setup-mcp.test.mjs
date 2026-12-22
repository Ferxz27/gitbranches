import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import {
  normalizePluginName,
  formatSetupHelp,
  buildAntigravityPluginFiles,
  buildClientMcpSnippet,
  installAntigravityPlugin,
  mergeSetupConfig
} from '../scripts/setup-mcp.mjs';

test('setup-mcp valida nombres de plugin y genera configuraciones portables para Antigravity, Claude, Cursor y Codex', () => {
  assert.equal(normalizePluginName('GitBranches'), 'gitbranches');
  assert.throws(() => normalizePluginName('../bad'), /Nombre de plugin inválido/);

  const tmp = mkdtempSync(join(tmpdir(), 'gb-setup-mcp-'));
  try {
    const cfgPath = join(tmp, 'gitbranches.config.json');
    const pluginsDir = join(tmp, 'plugins');

    const installed = installAntigravityPlugin({
      pluginsDir,
      pluginName: 'gitbranches',
      configPath: cfgPath,
      preset: 'ecc'
    });

    assert.ok(existsSync(installed.pluginJsonPath));
    assert.ok(existsSync(installed.mcpConfigPath));
    assert.ok(existsSync(join(installed.targetDir, 'assets', 'logo.svg')));

    const mcpCfg = JSON.parse(readFileSync(installed.mcpConfigPath, 'utf8'));
    assert.equal(mcpCfg.mcpServers.gitbranches.command, 'node');
    assert.ok(mcpCfg.mcpServers.gitbranches.args.some((a) => a.includes('mcp')));
    assert.ok(mcpCfg.mcpServers.gitbranches.args.some((a) => a.startsWith('--config=')));
    assert.ok(mcpCfg.mcpServers.gitbranches.args.includes('--data-dir=${PLUGIN_DATA}'));

    const claudeJson = JSON.parse(buildClientMcpSnippet({ client: 'claude', configPath: cfgPath }));
    assert.equal(claudeJson.mcpServers.gitbranches.command, 'node');

    const codexToml = buildClientMcpSnippet({ client: 'codex', configPath: cfgPath });
    assert.match(codexToml, /\[mcp_servers\.gitbranches\]/);
    assert.match(codexToml, /GITBRANCHES_MCP_CLIENT = "codex"/);

    const { pluginJson } = buildAntigravityPluginFiles({ preset: 'claude', configPath: cfgPath });
    assert.equal(pluginJson.metadata.workflowPreset, 'claude');
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('formatSetupHelp lista todas las banderas principales del instalador', () => {
  const help = formatSetupHelp();
  for (const flag of [
    '--client',
    '--preset',
    '--agents',
    '--root',
    '--timezone',
    '--data-dir',
    '--label',
    '--no-rundown',
    '--help'
  ]) {
    assert.ok(help.includes(flag), `Falta bandera ${flag} en la ayuda`);
  }
});

test('buildClientMcpSnippet soporta vscode (servers.stdio) y windsurf (mcpServers)', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'gb-setup-clients-'));
  try {
    const cfgPath = join(tmp, 'gitbranches.config.json');

    const vscodeJson = JSON.parse(buildClientMcpSnippet({ client: 'vscode', configPath: cfgPath }));
    assert.equal(vscodeJson.servers.gitbranches.type, 'stdio');
    assert.equal(vscodeJson.servers.gitbranches.command, 'node');
    assert.ok(vscodeJson.servers.gitbranches.args.some((a) => a.includes('mcp') && a.includes('index.mjs')));
    assert.ok(vscodeJson.servers.gitbranches.args.some((a) => a === `--config=${resolve(cfgPath)}`));

    const windsurfJson = JSON.parse(buildClientMcpSnippet({ client: 'windsurf', configPath: cfgPath }));
    assert.equal(windsurfJson.mcpServers.gitbranches.command, 'node');
    assert.ok(Array.isArray(windsurfJson.mcpServers.gitbranches.args));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('mergeSetupConfig crea config personalizada, respeta presets explícitos y valida timezone IANA', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'gb-setup-merge-'));
  try {
    const cfgPath = join(tmp, 'gitbranches.config.json');
    const customDataDir = join(tmp, 'rundown-data');

    const initial = mergeSetupConfig({
      configPath: cfgPath,
      rootArg: tmp,
      preset: 'multi-agent',
      hasExplicitPreset: true,
      agentsCsv: 'claude,copilot',
      timezone: 'Europe/Madrid',
      dataDir: customDataDir,
      workspaceLabel: 'Equipo Demo',
      disableRundown: true
    });

    assert.equal(initial.workspaceLabel, 'Equipo Demo');
    assert.equal(initial.workflowPreset, 'multi-agent');
    assert.deepEqual(initial.agents.map((a) => a.id), ['claude', 'copilot']);
    assert.equal(initial.rundown.enabled, false);
    assert.equal(initial.rundown.timezone, 'Europe/Madrid');
    assert.equal(resolve(initial.rundown.dataDir), resolve(customDataDir));

    // Persist config and verify update behavior
    writeFileSync(cfgPath, JSON.stringify(initial, null, 2) + '\n', 'utf8');

    // Without explicit preset or agentsCsv, existing agents are preserved
    const preserved = mergeSetupConfig({
      configPath: cfgPath,
      rootArg: tmp,
      preset: 'default',
      hasExplicitPreset: false,
      agentsCsv: null
    });
    assert.deepEqual(preserved.agents.map((a) => a.id), ['claude', 'copilot']);

    // With explicit preset, agents and reviewGate.tools update
    const updated = mergeSetupConfig({
      configPath: cfgPath,
      rootArg: tmp,
      preset: 'ecc',
      hasExplicitPreset: true,
      agentsCsv: null
    });
    assert.equal(updated.workflowPreset, 'ecc');
    assert.deepEqual(updated.agents.map((a) => a.id), ['codex', 'antigravity']);
    assert.deepEqual(updated.reviewGate.tools, ['qodo', 'coderabbit', 'thermos']);

    // Invalid IANA timezone throws clear error
    assert.throws(
      () => mergeSetupConfig({ configPath: cfgPath, rootArg: tmp, timezone: 'Mars/Olympus' }),
      /zona horaria|timezone/i
    );
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('CLI de setup-mcp soporta --help y --dry-run sin escribir archivos', () => {
  const scriptPath = resolve(import.meta.dirname, '..', 'scripts', 'setup-mcp.mjs');
  const helpOut = execFileSync(process.execPath, [scriptPath, '--help'], { encoding: 'utf8' });
  assert.ok(helpOut.includes('--client'));
  assert.ok(helpOut.includes('--preset'));

  const tmp = mkdtempSync(join(tmpdir(), 'gb-setup-cli-'));
  try {
    const tmpCfg = join(tmp, 'gitbranches.config.json');
    const out = execFileSync(
      process.execPath,
      [
        scriptPath,
        '--dry-run',
        '--client',
        'print',
        '--preset',
        'multi-agent',
        '--root',
        tmp,
        '--timezone',
        'UTC',
        '--config',
        tmpCfg
      ],
      { encoding: 'utf8' }
    );
    assert.equal(existsSync(tmpCfg), false, '--dry-run no debe crear el archivo de configuración');
    const jsonStart = out.indexOf('{');
    const jsonEnd = out.lastIndexOf('}');
    assert.ok(jsonStart !== -1 && jsonEnd > jsonStart, 'Debe imprimir bloque JSON');
    const snippet = JSON.parse(out.slice(jsonStart, jsonEnd + 1));
    assert.equal(snippet.mcpServers.gitbranches.command, 'node');
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
