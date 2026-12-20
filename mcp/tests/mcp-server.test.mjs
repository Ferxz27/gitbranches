import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import {
  createGitBranchesMcpServer,
  APP_URI
} from '../server/index.mjs';
import {
  saveSnapshot,
  loadSnapshotByDate,
  listSnapshotDates,
  buildRundownPayload
} from '../server/rundown-store.mjs';
import {
  loadPortfolioPayload,
  loadProjectDetailPayload,
  runReadOnlyPreflight,
  buildReviewGateSnapshot
} from '../server/portfolio-service.mjs';

function git(cwd, args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function createFixtureWorkspace() {
  const root = mkdtempSync(join(tmpdir(), 'gb-mcp-ws-'));
  const repoDir = join(root, 'demo-service');
  mkdirSync(join(repoDir, 'docs'), { recursive: true });
  writeFileSync(join(repoDir, 'README.md'), '# Demo Service\n\nServicio de prueba para MCP unificado.\n', 'utf8');
  writeFileSync(
    join(repoDir, 'docs', 'PLAN.md'),
    '| ID | Tarea | Ejecutor | Estado |\n| --- | --- | --- | --- |\n| DM-01 | Inicializar API | Claude Code | Completada |\n| DM-02 | Añadir tests | Cursor | En curso |\n',
    'utf8'
  );

  git(repoDir, ['init', '-b', 'main']);
  git(repoDir, ['config', 'user.email', 'test@example.com']);
  git(repoDir, ['config', 'user.name', 'Test User']);
  git(repoDir, ['add', '.']);
  git(repoDir, ['commit', '-m', 'chore: initial commit']);

  // Create a worktree on a feature agent branch
  const wtDir = join(root, '.worktrees', 'claude-dm02');
  mkdirSync(join(root, '.worktrees'), { recursive: true });
  git(repoDir, ['worktree', 'add', '-b', 'claude/dm-02', wtDir, 'main']);
  writeFileSync(join(wtDir, 'feature.txt'), 'hello worktree\n', 'utf8');
  git(wtDir, ['add', 'feature.txt']);
  git(wtDir, ['commit', '-m', 'feat(DM-02): add feature\n\nExecuted-By: Claude Code']);
  // Add an uncommitted dirty file in the worktree
  writeFileSync(join(wtDir, 'draft.txt'), 'uncommitted change\n', 'utf8');

  const configPath = join(root, 'gitbranches.config.json');
  writeFileSync(
    configPath,
    JSON.stringify(
      {
        defaultPort: 4320,
        workspaceLabel: 'Test Studio',
        workflowPreset: 'claude',
        activeRoot: root,
        agents: ['claude', 'cursor'],
        roots: [{ id: 'test-ws', label: 'Test Workspace', path: root }],
        rundown: {
          dataDir: join(root, '.gitbranches', 'rundown'),
          timezone: 'UTC',
          sources: ['github', 'notion']
        },
        reviewGate: {
          enabled: true,
          tools: ['coderabbit', 'local-diff']
        }
      },
      null,
      2
    ),
    'utf8'
  );

  return { root, repoDir, wtDir, configPath, dataDir: join(root, '.gitbranches', 'rundown') };
}

test('portfolio-service escanea worktrees, DAG, archivos dirty, preflight y review gate sin rutas privadas', () => {
  const fx = createFixtureWorkspace();
  try {
    const portfolio = loadPortfolioPayload({ configPath: fx.configPath, rootPath: fx.root, pluginsDir: join(fx.root, 'no-plugins') });
    assert.equal(portfolio.metrics.totalProjects, 1);
    assert.equal(portfolio.metrics.totalWorktrees, 2);
    assert.equal(portfolio.metrics.divergedProjects, 1);
    assert.equal(portfolio.metrics.dirtyProjects, 1);

    const proj = portfolio.projects[0];
    assert.equal(proj.folder, 'demo-service');
    assert.ok(proj.git.dag.nodes.length >= 2, 'Debe incluir grafo DAG con nodos reales');
    assert.equal(proj.git.agentLanes.length, 2, 'Debe respetar agentes configurados (claude, cursor)');
    assert.equal(proj.git.agentLanes[0].ahead, 1);
    assert.equal(proj.git.agentLanes[0].dirtyCount, 1);

    const detail = loadProjectDetailPayload({ configPath: fx.configPath, rootPath: fx.root, project: 'demo-service' });
    assert.equal(detail.worktrees.length, 2);
    const claudeWt = detail.worktrees.find((w) => w.branch === 'claude/dm-02');
    assert.ok(claudeWt);
    assert.equal(claudeWt.dirtyCount, 1);
    assert.equal(claudeWt.dirtyFiles[0].relPath, 'draft.txt');
    assert.match(claudeWt.dirtyFiles[0].fileUri, /^file:\/\//);

    const preflight = runReadOnlyPreflight({
      configPath: fx.configPath,
      rootPath: fx.root,
      project: 'demo-service',
      laneOrBranch: 'claude/dm-02'
    });
    assert.equal(preflight.readOnly, true);
    assert.equal(preflight.ahead, 1);
    assert.equal(preflight.dirtyCount, 1);

    const review = buildReviewGateSnapshot({
      configPath: fx.configPath,
      rootPath: fx.root,
      project: 'demo-service',
      sourceBranch: 'claude/dm-02',
      pluginsDir: join(fx.root, 'no-plugins')
    });
    assert.equal(review.sourceBranch, 'claude/dm-02');
    assert.equal(review.changedFilesCount, 1);
    assert.deepEqual(review.changedFiles, ['feature.txt']);
    assert.match(review.diffStat, /feature\.txt/);
    assert.equal(review.recommendedReviewers.length, 2);
  } finally {
    rmSync(fx.root, { recursive: true, force: true });
  }
});

test('rundown-store valida fechas, evita path traversal y calcula diff día a día', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gb-rundown-'));
  try {
    assert.throws(() => loadSnapshotByDate(dir, '../escape'), /Fecha inválida/);

    saveSnapshot(dir, {
      date: '2026-12-19',
      summary: 'Ayer',
      blockers: [{ title: 'CI roto', severity: 'high', source: 'github' }]
    });
    saveSnapshot(dir, {
      date: '2026-12-20',
      summary: 'Hoy',
      blockers: [{ title: 'PR pendiente', severity: 'medium', source: 'github' }],
      nextAction: { title: 'Revisar PR #42' }
    });

    assert.deepEqual(listSnapshotDates(dir), ['2026-12-20', '2026-12-19']);
    const payload = buildRundownPayload({
      dataDir: dir,
      timezone: 'UTC',
      loadPortfolio: () => ({
        metrics: { totalProjects: 1, totalWorktrees: 2, divergedProjects: 1, dirtyProjects: 0, cleanProjects: 0, averageProgress: 75 },
        projects: [{ folder: 'app', shortName: 'app', rootBranch: 'main', primaryAgent: 'Claude Code', progressPercent: 75, diverged: true, totalDirty: 0 }]
      })
    });
    assert.equal(payload.selectedDate, '2026-12-20');
    assert.deepEqual(payload.diff.newBlockers, ['PR pendiente']);
    assert.deepEqual(payload.diff.resolvedBlockers, ['CI roto']);
    assert.equal(payload.liveBlockers.length, 1);
    assert.match(payload.liveBlockers[0].title, /divergentes/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('MCP server unificado expone 1 recurso ui://, 1 único entrypoint visual y responde todas las herramientas sobre InMemoryTransport', async () => {
  const fx = createFixtureWorkspace();
  const server = createGitBranchesMcpServer({
    configPath: fx.configPath,
    rootPath: fx.root,
    dataDir: fx.dataDir,
    pluginsDir: join(fx.root, 'no-plugins')
  });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test-client', version: '2.0.0' });

  try {
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

    const { resources } = await client.listResources();
    const uris = resources.map((r) => r.uri);
    assert.deepEqual(uris, [APP_URI], 'Debe exponer únicamente 1 recurso UI unificado');

    const { tools } = await client.listTools();
    const toolNames = tools.map((t) => t.name);
    for (const expected of [
      'open_gitbranches',
      'open_portfolio',
      'portfolio_refresh',
      'portfolio_project_detail',
      'portfolio_preflight',
      'portfolio_review_gate',
      'open_morning_rundown',
      'save_rundown_snapshot',
      'rundown_refresh'
    ]) {
      assert.ok(toolNames.includes(expected), `Falta herramienta MCP: ${expected}`);
    }

    // Verify ONLY open_gitbranches declares sidebar/aux_pane entrypoints
    const toolsWithEntrypoints = tools.filter((t) => t._meta?.['com.google.antigravity/ui']?.entrypoints?.length > 0);
    assert.deepEqual(
      toolsWithEntrypoints.map((t) => t.name),
      ['open_gitbranches'],
      'Solo open_gitbranches debe exponer entrypoints visuales para evitar iconos duplicados'
    );

    const unifiedRes = await client.callTool({ name: 'open_gitbranches', arguments: {} });
    assert.equal(unifiedRes.structuredContent.portfolio.metrics.totalProjects, 1);
    assert.ok(unifiedRes.structuredContent.portfolio.projects[0].git.dag.nodes.length >= 2);
    assert.equal(unifiedRes.structuredContent.initialTab, 'portfolio');
    assert.equal(unifiedRes.structuredContent.rundown.liveBlockers.length, 1);

    const portfolioAlias = await client.callTool({ name: 'open_portfolio', arguments: {} });
    assert.equal(portfolioAlias.structuredContent.initialTab, 'portfolio');
    assert.equal(portfolioAlias.structuredContent.portfolio.metrics.totalProjects, 1);

    const saveRes = await client.callTool({
      name: 'save_rundown_snapshot',
      arguments: {
        date: '2026-12-20',
        summary: 'Resumen de prueba',
        nextAction: { title: 'Mergear claude/dm-02', project: 'demo-service' }
      }
    });
    assert.equal(saveRes.structuredContent.rundown.snapshot.date, '2026-12-20');
    assert.equal(saveRes.structuredContent.portfolio.metrics.totalProjects, 1);

    const rundownAlias = await client.callTool({ name: 'open_morning_rundown', arguments: {} });
    assert.equal(rundownAlias.structuredContent.initialTab, 'rundown');
    assert.equal(rundownAlias.structuredContent.rundown.snapshot.nextAction.title, 'Mergear claude/dm-02');

    // Verify single bundled HTML artifact exists and legacy split bundles are absent
    const appHtmlPath = resolve(import.meta.dirname, '..', 'dist', 'gitbranches-app.html');
    const legacyPortfolioPath = resolve(import.meta.dirname, '..', 'dist', 'portfolio-app.html');
    const legacyRundownPath = resolve(import.meta.dirname, '..', 'dist', 'rundown-app.html');
    assert.ok(existsSync(appHtmlPath), 'Debe existir mcp/dist/gitbranches-app.html');
    assert.ok(!existsSync(legacyPortfolioPath), 'No debe quedar mcp/dist/portfolio-app.html');
    assert.ok(!existsSync(legacyRundownPath), 'No debe quedar mcp/dist/rundown-app.html');
    const appHtml = readFileSync(appHtmlPath, 'utf8');
    assert.match(appHtml, /color-scheme/);
    assert.match(appHtml, /Grafo Real \(DAG\)/);
    assert.match(appHtml, /Resumen ejecutivo y foco del d(?:í|\\xED)a/);
  } finally {
    await client.close();
    await server.close();
    rmSync(fx.root, { recursive: true, force: true });
  }
});
