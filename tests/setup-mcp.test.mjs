import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  normalizePluginName,
  buildAntigravityPluginFiles,
  buildClientMcpSnippet,
  installAntigravityPlugin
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
