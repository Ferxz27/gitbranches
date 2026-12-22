import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import {
  discoverProjectFolders,
  collectPortfolioData,
  collectPortfolioDataAsync,
  writeDashboardArtifacts
} from '../src/index.mjs';

function git(cwd, args) {
  execFileSync('git', args, {
    cwd,
    stdio: 'ignore',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Test User',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Test User',
      GIT_COMMITTER_EMAIL: 'test@example.com'
    }
  });
}

test('Escanea workspace multi-proyecto con agentes arbitrarios configurados por el usuario (Claude + Cursor + Copilot)', () => {
  const tempRoot = mkdtempSync(join(tmpdir(), 'gb-workspace-test-'));
  const customAgents = [
    { id: 'claude', label: 'Claude Code', color: '#f97316', branchPrefixes: ['claude/'], commitTrailers: ['Claude'] },
    { id: 'cursor', label: 'Cursor', color: '#38bdf8', branchPrefixes: ['cursor/'], commitTrailers: ['Cursor'] },
    { id: 'copilot', label: 'Copilot', color: '#a3e635', branchPrefixes: ['copilot/'], commitTrailers: ['Copilot'] }
  ];
  try {
    mkdirSync(join(tempRoot, 'scripts'), { recursive: true });
    mkdirSync(join(tempRoot, 'dist'), { recursive: true });

    const alphaDir = join(tempRoot, 'Alpha-App');
    mkdirSync(join(alphaDir, 'docs'), { recursive: true });
    git(alphaDir, ['init', '-b', 'main']);
    writeFileSync(
      join(alphaDir, 'docs', 'PLAN.md'),
      '| ID | Tarea | Ejecutor | Estado |\n| --- | --- | --- | --- |\n| AL-001 | Base | Claude Code | Completada |\n| AL-002 | UI | Cursor | Completada |\n',
      'utf8'
    );
    git(alphaDir, ['add', '.']);
    git(alphaDir, ['commit', '-m', 'chore: init alpha']);

    git(alphaDir, ['checkout', '-b', 'claude/core']);
    writeFileSync(join(alphaDir, 'core.js'), 'export const v = 1;\n', 'utf8');
    git(alphaDir, ['add', 'core.js']);
    git(alphaDir, ['commit', '-m', 'feat(AL-001): core module']);

    git(alphaDir, ['checkout', 'main']);
    git(alphaDir, ['checkout', '-b', 'cursor/ui']);
    writeFileSync(join(alphaDir, 'ui.js'), 'export const ui = true;\n', 'utf8');
    git(alphaDir, ['add', 'ui.js']);
    git(alphaDir, ['commit', '-m', 'feat(AL-002): ui view']);

    git(alphaDir, ['checkout', 'main']);
    git(alphaDir, ['checkout', '-b', 'copilot/tests']);
    writeFileSync(join(alphaDir, 'tests.js'), 'export const ok = true;\n', 'utf8');
    git(alphaDir, ['add', 'tests.js']);
    git(alphaDir, ['commit', '-m', 'test(AL-003): add tests']);

    git(alphaDir, ['checkout', 'main']);

    const betaDir = join(tempRoot, 'Beta-Python');
    mkdirSync(betaDir, { recursive: true });
    writeFileSync(join(betaDir, 'pyproject.toml'), '[project]\nname = "beta-python"\n', 'utf8');
    writeFileSync(join(betaDir, 'README.md'), '# Beta Python API\n\nServicio de automatización en Python para pipelines de datos.\n', 'utf8');

    const folders = discoverProjectFolders(tempRoot);
    const names = folders.map((f) => f.folder).sort();
    assert.deepEqual(names, ['Alpha-App', 'Beta-Python']);

    const portfolio = collectPortfolioData(tempRoot, {
      profilesPath: join(tempRoot, 'no-local-profiles.json'),
      agents: customAgents
    });

    assert.equal(portfolio.metrics.totalProjects, 2);
    assert.equal(portfolio.agents.length, 3);

    const alpha = portfolio.projects.find((p) => p.folder === 'Alpha-App');
    assert.ok(alpha);
    assert.equal(alpha.progressPercent, 90);
    assert.equal(alpha.git.dag.nodes.length, 4);
    assert.equal(alpha.git.agentLanes.length, 3);
    assert.equal(alpha.git.agentTrees.claude.branch, 'claude/core');
    assert.equal(alpha.git.agentTrees.cursor.branch, 'cursor/ui');
    assert.equal(alpha.git.agentTrees.copilot.branch, 'copilot/tests');
    assert.equal(alpha.tasks[0].agent, 'Claude Code');
    assert.equal(alpha.tasks[1].agent, 'Cursor');

    // Análisis neutro de proyecto estándar sin docs/BRIEF.md ni docs/PLAN.md
    const beta = portfolio.projects.find((p) => p.folder === 'Beta-Python');
    assert.ok(beta);
    assert.equal(beta.displayName, 'Beta Python API');
    assert.ok(beta.category.includes('Python'));
    assert.ok(beta.finalObjective.includes('automatización en Python'));
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
});

test('Soporta apuntar directamente a un repositorio Git único como carpeta raíz', () => {
  const singleRepo = mkdtempSync(join(tmpdir(), 'gb-single-repo-'));
  try {
    git(singleRepo, ['init', '-b', 'main']);
    writeFileSync(
      join(singleRepo, 'package.json'),
      JSON.stringify({ name: 'solo-repo', description: 'API ligera en Node.js.' }),
      'utf8'
    );
    writeFileSync(join(singleRepo, 'README.md'), '# Solo Repo\n\nRepositorio único monitoreado directamente.\n', 'utf8');
    git(singleRepo, ['add', '.']);
    git(singleRepo, ['commit', '-m', 'chore: initial commit']);

    git(singleRepo, ['checkout', '-b', 'feat/nueva-vista']);
    writeFileSync(join(singleRepo, 'view.js'), 'export const x = 1;\n', 'utf8');
    git(singleRepo, ['add', 'view.js']);
    git(singleRepo, ['commit', '-m', 'feat: nueva vista']);
    git(singleRepo, ['checkout', 'main']);

    const folders = discoverProjectFolders(singleRepo);
    assert.equal(folders.length, 1);
    assert.equal(folders[0].isDirectRoot, true);

    const portfolio = collectPortfolioData(singleRepo, {
      profilesPath: join(singleRepo, 'none.json')
    });
    assert.equal(portfolio.metrics.totalProjects, 1);
    const p = portfolio.projects[0];
    assert.equal(p.displayName, 'Solo Repo');
    assert.ok(p.category.includes('Node.js'));
    assert.equal(p.git.branches.length, 2);
    assert.equal(p.git.dag.nodes.length, 2);
  } finally {
    rmSync(singleRepo, { recursive: true, force: true });
  }
});

test('Perfiles locales opcionales: aplica overrides desde gitbranches.profiles.local.json sin hardcodear proyectos en el código', () => {
  const tempRoot = mkdtempSync(join(tmpdir(), 'gb-profiles-test-'));
  try {
    const projA = join(tempRoot, 'Zeta-Core');
    const projB = join(tempRoot, 'Alpha-Extra');
    mkdirSync(join(projA, 'docs'), { recursive: true });
    mkdirSync(join(projB, 'docs'), { recursive: true });

    const profilesPath = join(tempRoot, 'gitbranches.profiles.local.json');
    writeFileSync(
      profilesPath,
      JSON.stringify({
        priorityOrder: ['Zeta-Core'],
        profiles: {
          'Zeta-Core': {
            shortName: 'Zeta',
            displayName: 'Zeta — Plataforma Personalizada',
            category: 'SaaS Local',
            finalObjective: 'Objetivo personalizado desde archivo local ignorado.'
          }
        }
      }),
      'utf8'
    );

    const withLocal = collectPortfolioData(tempRoot, { profilesPath });
    assert.equal(withLocal.projects[0].folder, 'Zeta-Core');
    assert.equal(withLocal.projects[0].displayName, 'Zeta — Plataforma Personalizada');
    assert.equal(withLocal.projects[0].isAutoDetectedNew, false);
    assert.equal(withLocal.projects[1].folder, 'Alpha-Extra');
    assert.equal(withLocal.projects[1].isAutoDetectedNew, true);

    const withoutLocal = collectPortfolioData(tempRoot, { profilesPath: join(tempRoot, 'missing.json') });
    assert.equal(withoutLocal.projects[0].folder, 'Alpha-Extra');
    assert.equal(withoutLocal.projects[1].folder, 'Zeta-Core');
    assert.equal(withoutLocal.projects[1].displayName, 'Zeta-Core');
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
});

test('Auto-detección y compuertas de progreso (0-90% plan, 90% compuerta, 100% testigo) en carpeta aislada', () => {
  const tempRoot = mkdtempSync(join(tmpdir(), 'gb-progress-test-'));
  const noProfiles = join(tempRoot, 'none.json');
  try {
    mkdirSync(join(tempRoot, '.worktrees'), { recursive: true });
    mkdirSync(join(tempRoot, 'scripts'), { recursive: true });

    const projDir = join(tempRoot, 'Proyecto-Sonda');
    mkdirSync(join(projDir, 'docs'), { recursive: true });
    writeFileSync(
      join(projDir, 'docs', 'BRIEF.md'),
      '# Proyecto Sonda\n\n## Objetivo\nServicio web verificado.\n',
      'utf8'
    );
    writeFileSync(
      join(projDir, 'docs', 'PLAN.md'),
      '| ID | Tarea | Ejecutor | Estado |\n| --- | --- | --- | --- |\n| SN-001 | Core | Claude | Completada |\n| SN-002 | UI | Cursor | Pendiente |\n',
      'utf8'
    );

    let portfolio = collectPortfolioData(tempRoot, { profilesPath: noProfiles });
    assert.equal(portfolio.metrics.totalProjects, 1);
    let p = portfolio.projects[0];
    assert.equal(p.progressPercent, 45);
    assert.ok(p.nextStep.includes('SN-002'));

    writeFileSync(
      join(projDir, 'docs', 'PLAN.md'),
      '| ID | Tarea | Ejecutor | Estado |\n| --- | --- | --- | --- |\n| SN-001 | Core | Claude | Completada |\n| SN-002 | UI | Cursor | Completada |\n',
      'utf8'
    );
    writeFileSync(
      join(projDir, 'proyecto.json'),
      JSON.stringify({ name: 'Proyecto Sonda', deployment: { type: 'web', url: 'https://ejemplo.test', witnessFile: '.deployment.json' } }),
      'utf8'
    );

    portfolio = collectPortfolioData(tempRoot, { profilesPath: noProfiles });
    p = portfolio.projects[0];
    assert.equal(p.progressPercent, 90);

    writeFileSync(
      join(projDir, '.deployment.json'),
      JSON.stringify({ status: 'success', deployedAt: '2026-11-23T12:00:00Z' }),
      'utf8'
    );
    portfolio = collectPortfolioData(tempRoot, { profilesPath: noProfiles });
    p = portfolio.projects[0];
    assert.equal(p.progressPercent, 100);
    assert.equal(p.deployCheck.verified, true);
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
});

test('Soporta repositorios Git genéricos sin docs y genera su grafo real de ramas + artefactos', () => {
  const tempRoot = mkdtempSync(join(tmpdir(), 'gb-generic-git-'));
  const repoDir = join(tempRoot, 'App-Generica');
  try {
    mkdirSync(repoDir, { recursive: true });
    git(repoDir, ['init', '-b', 'main']);
    writeFileSync(join(repoDir, 'README.md'), '# App Generica\n', 'utf8');
    git(repoDir, ['add', 'README.md']);
    git(repoDir, ['commit', '-m', 'chore: initial commit']);

    git(repoDir, ['checkout', '-b', 'feature/grafico-dag']);
    writeFileSync(join(repoDir, 'dag.js'), 'export const ok = true;\n', 'utf8');
    git(repoDir, ['add', 'dag.js']);
    git(repoDir, ['commit', '-m', 'feat(DAG-01): add graph renderer']);

    git(repoDir, ['checkout', 'main']);
    writeFileSync(join(repoDir, 'notes.txt'), 'dirty\n', 'utf8');

    const { htmlPath, portfolio } = writeDashboardArtifacts(tempRoot, join(tempRoot, 'out'));
    assert.ok(existsSync(htmlPath));
    assert.equal(portfolio.metrics.totalProjects, 1);

    const proj = portfolio.projects[0];
    assert.equal(proj.folder, 'App-Generica');
    assert.equal(proj.git.hasGit, true);
    assert.equal(proj.git.branches.length, 2);
    assert.equal(proj.git.coordHealth.hasAhead, true);
    assert.equal(proj.git.coordHealth.hasDirtyMain, true);
    assert.equal(proj.git.dag.nodes.length, 2);
    assert.ok(proj.git.dag.laneCount >= 1);
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
});

test('Parser de git log no crea nodos fantasma con trailers Executed-By / Co-Authored-By ni con | en el asunto', () => {
  const tempRoot = mkdtempSync(join(tmpdir(), 'gb-trailer-dag-'));
  const repoDir = join(tempRoot, 'Repo-Trailers');
  const agents = [
    { id: 'claude', label: 'Claude Code', color: '#fb923c', branchPrefixes: ['claude/'], commitTrailers: ['Claude'] },
    { id: 'antigravity', label: 'Antigravity', color: '#c084fc', branchPrefixes: ['antigravity/'], commitTrailers: ['Antigravity'] }
  ];
  try {
    mkdirSync(repoDir, { recursive: true });
    git(repoDir, ['init', '-b', 'main']);

    writeFileSync(join(repoDir, 'a.txt'), '1\n', 'utf8');
    git(repoDir, ['add', 'a.txt']);
    git(repoDir, ['commit', '-m', 'chore: init | base', '-m', 'Executed-By: Antigravity (ECC)']);

    writeFileSync(join(repoDir, 'b.txt'), '2\n', 'utf8');
    git(repoDir, ['add', 'b.txt']);
    git(repoDir, [
      'commit',
      '-m',
      'feat: add feature | pipe-safe',
      '-m',
      'Executed-By: Antigravity (ECC)\nCo-Authored-By: Claude <claude@example.com>'
    ]);

    writeFileSync(join(repoDir, 'c.txt'), '3\n', 'utf8');
    git(repoDir, ['add', 'c.txt']);
    git(repoDir, ['commit', '-m', 'fix: claude trailer only', '-m', 'Co-Authored-By: Claude <claude@example.com>']);

    const portfolio = collectPortfolioData(repoDir, {
      profilesPath: join(tempRoot, 'none.json'),
      agents
    });
    const proj = portfolio.projects[0];
    const { commits, dag } = proj.git;

    assert.equal(commits.length, 3, `Debe haber exactamente 3 commits reales (obtenido: ${commits.length})`);
    assert.equal(dag.nodes.length, 3);
    assert.equal(dag.edges.length, 2, 'Los 3 commits lineales deben estar unidos por exactamente 2 aristas');

    for (const c of commits) {
      assert.match(c.hash, /^[0-9a-f]{4,40}$/i);
      assert.ok(c.subject.length > 0);
    }

    assert.equal(commits[0].agentId, 'claude');
    assert.equal(commits[1].subject, 'feat: add feature | pipe-safe');
    assert.equal(commits[1].agentId, 'antigravity');
    assert.equal(commits[2].subject, 'chore: init | base');
    assert.equal(commits[2].agentId, 'antigravity');
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
});

test('Despliegues reales: preserva 100% con .deployment.json tras commits posteriores y auto-detecta Cloudflare Pages desde wrangler.toml', () => {
  const tempRoot = mkdtempSync(join(tmpdir(), 'gb-deploy-detect-'));
  const noProfiles = join(tempRoot, 'none.json');
  try {
    const webDir = join(tempRoot, 'Web-PostCommit');
    mkdirSync(join(webDir, 'docs'), { recursive: true });
    git(webDir, ['init', '-b', 'main']);
    writeFileSync(
      join(webDir, 'docs', 'PLAN.md'),
      '| ID | Tarea | Ejecutor | Estado |\n| --- | --- | --- | --- |\n| WB-001 | Deploy | Agente | Completada |\n',
      'utf8'
    );
    writeFileSync(
      join(webDir, 'proyecto.json'),
      JSON.stringify({
        name: 'Web PostCommit',
        deployment: {
          type: 'web',
          url: 'https://web-postcommit.pages.dev',
          verifyCommit: true,
          witnessFile: '.deployment.json'
        }
      }),
      'utf8'
    );
    writeFileSync(
      join(webDir, '.deployment.json'),
      JSON.stringify({
        status: 'success',
        provider: 'Cloudflare Pages',
        url: 'https://web-postcommit.pages.dev',
        deployedCommit: '0000000',
        deployedAt: '2026-11-16T18:00:00Z'
      }),
      'utf8'
    );
    git(webDir, ['add', '.']);
    git(webDir, ['commit', '-m', 'docs(W-001): post-deploy docs']);

    const cfDir = join(tempRoot, 'Pages-AutoDetect');
    mkdirSync(join(cfDir, 'docs'), { recursive: true });
    mkdirSync(join(cfDir, 'dist'), { recursive: true });
    writeFileSync(join(cfDir, 'dist', 'index.html'), '<html>ok</html>', 'utf8');
    writeFileSync(
      join(cfDir, 'docs', 'PLAN.md'),
      '| ID | Tarea | Ejecutor | Estado |\n| --- | --- | --- | --- |\n| PG-001 | Publicar | Agente | Completada |\n',
      'utf8'
    );
    writeFileSync(
      join(cfDir, 'proyecto.json'),
      JSON.stringify({
        name: 'Pages AutoDetect',
        deployment: {
          type: 'local_shortcut',
          targetPath: join(tempRoot, 'no-existe.lnk'),
          bundleFile: 'dist/index.html'
        }
      }),
      'utf8'
    );
    writeFileSync(
      join(cfDir, 'wrangler.toml'),
      'name = "demo-pages-auto"\ncompatibility_date = "2026-11-11"\npages_build_output_dir = "dist"\n',
      'utf8'
    );

    mkdirSync(join(tempRoot, 'dist'), { recursive: true });
    writeFileSync(
      join(tempRoot, 'dist', '.probe-cache.json'),
      JSON.stringify({
        'Pages-AutoDetect': {
          verified: true,
          type: 'web',
          url: 'https://demo-pages-auto.pages.dev',
          liveStatus: 200,
          method: 'live_http',
          stateLabel: 'Desplegado y Operativo en Producción (https://demo-pages-auto.pages.dev) · HTTP 200 OK',
          checkedAt: new Date().toISOString()
        }
      }),
      'utf8'
    );

    const localOnlyDir = join(tempRoot, 'Solo-Local');
    mkdirSync(join(localOnlyDir, 'docs'), { recursive: true });
    writeFileSync(
      join(localOnlyDir, 'docs', 'PLAN.md'),
      '| ID | Tarea | Ejecutor | Estado |\n| --- | --- | --- | --- |\n| LC-001 | Dev | Agente | Completada |\n',
      'utf8'
    );
    writeFileSync(
      join(localOnlyDir, 'proyecto.json'),
      JSON.stringify({ name: 'Solo Local', deployment: { type: 'web', url: null } }),
      'utf8'
    );

    const portfolio = collectPortfolioData(tempRoot, { profilesPath: noProfiles });

    const webProj = portfolio.projects.find((p) => p.folder === 'Web-PostCommit');
    assert.equal(webProj.progressPercent, 100);
    assert.equal(webProj.deployCheck.verified, true);
    assert.equal(webProj.deployCheck.hasPostDeployCommits, true);

    const cfProj = portfolio.projects.find((p) => p.folder === 'Pages-AutoDetect');
    assert.equal(cfProj.deploymentContract.url, 'https://demo-pages-auto.pages.dev');
    assert.equal(cfProj.progressPercent, 100);
    assert.equal(cfProj.deployCheck.verified, true);

    const localProj = portfolio.projects.find((p) => p.folder === 'Solo-Local');
    assert.equal(localProj.progressPercent, 90);
    assert.equal(localProj.deployCheck.verified, false);
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
});

test('Sonda HTTP asíncrona en vivo contra servidor local efímero: verifica HTTP 200 (100%) y retiene 90% en error/local', async () => {
  const tempRoot = mkdtempSync(join(tmpdir(), 'gb-http-probe-'));
  const noProfiles = join(tempRoot, 'none.json');

  const mockServer = http.createServer((req, res) => {
    if (req.url === '/ok') {
      res.writeHead(200);
      res.end('ok');
      return;
    }
    res.writeHead(503);
    res.end('down');
  });

  await new Promise((resolveListen) => mockServer.listen(0, '127.0.0.1', resolveListen));
  const { port } = mockServer.address();

  try {
    const liveDir = join(tempRoot, 'Web-Live');
    mkdirSync(join(liveDir, 'docs'), { recursive: true });
    writeFileSync(
      join(liveDir, 'docs', 'PLAN.md'),
      '| ID | Tarea | Ejecutor | Estado |\n| --- | --- | --- | --- |\n| WL-001 | Release | Agente | Completada |\n',
      'utf8'
    );
    writeFileSync(
      join(liveDir, 'proyecto.json'),
      JSON.stringify({ name: 'Web Live', deployment: { type: 'web', url: `http://127.0.0.1:${port}/ok`, expectedStatus: 200 } }),
      'utf8'
    );

    const downDir = join(tempRoot, 'Web-Down');
    mkdirSync(join(downDir, 'docs'), { recursive: true });
    writeFileSync(
      join(downDir, 'docs', 'PLAN.md'),
      '| ID | Tarea | Ejecutor | Estado |\n| --- | --- | --- | --- |\n| WD-001 | Build | Agente | Completada |\n',
      'utf8'
    );
    writeFileSync(
      join(downDir, 'proyecto.json'),
      JSON.stringify({ name: 'Web Down', deployment: { type: 'web', url: `http://127.0.0.1:${port}/down`, expectedStatus: 200 } }),
      'utf8'
    );

    const portfolio = await collectPortfolioDataAsync(tempRoot, {
      runHttpProbes: true,
      profilesPath: noProfiles
    });

    const liveProj = portfolio.projects.find((p) => p.folder === 'Web-Live');
    const downProj = portfolio.projects.find((p) => p.folder === 'Web-Down');

    assert.equal(liveProj.progressPercent, 100);
    assert.equal(liveProj.deployCheck.verified, true);
    assert.equal(liveProj.deployCheck.liveStatus, 200);

    assert.equal(downProj.progressPercent, 90);
    assert.equal(downProj.deployCheck.verified, false);
    assert.equal(downProj.deployCheck.liveStatus, 503);
  } finally {
    await new Promise((resolveClose) => mockServer.close(resolveClose));
    rmSync(tempRoot, { recursive: true, force: true });
  }
});

test('Parser de docs/PLAN.md conserva columnas tras líneas en blanco y no marca pendiente por "Propuesta" en la descripción', () => {
  const tempRoot = mkdtempSync(join(tmpdir(), 'gb-plan-blankline-'));
  const projDir = join(tempRoot, 'App-Plan');
  try {
    mkdirSync(join(projDir, 'docs'), { recursive: true });
    writeFileSync(
      join(projDir, 'docs', 'PLAN.md'),
      [
        '| ID | Tarea | Ejecutor | Rama/Worktree | Estado | Criterio |',
        '| --- | --- | --- | --- | --- | --- |',
        '| AP-001 | Base inicial | Codex | `main` | Completada | OK |',
        '',
        '| AP-002 | Actualizar tarjeta con la Propuesta 2 y arte En espera de revisión externa | Antigravity | `main` | Completada | `vitest run` PASS |',
        ''
      ].join('\n'),
      'utf8'
    );

    const portfolio = collectPortfolioData(tempRoot, {
      profilesPath: join(tempRoot, 'none.json')
    });
    const proj = portfolio.projects[0];
    assert.equal(proj.tasks.length, 2);
    assert.equal(proj.tasks[1].id, 'AP-002');
    assert.equal(proj.tasks[1].status, 'completada');
    assert.equal(proj.tasks[1].rawStatus, 'Completada');
    assert.equal(proj.progressPercent, 90);
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
});

test('KPI deployedOrDelivered cuenta únicamente proyectos con deployCheck.verified === true y separa listos sin desplegar', () => {
  const tempRoot = mkdtempSync(join(tmpdir(), 'gb-kpi-verified-'));
  try {
    const apiLocal = join(tempRoot, 'Api-Local');
    mkdirSync(join(apiLocal, 'docs'), { recursive: true });
    writeFileSync(
      join(apiLocal, 'docs', 'PLAN.md'),
      '| ID | Tarea | Ejecutor | Estado |\n| --- | --- | --- | --- |\n| AL-001 | Core | Codex | Completada |\n',
      'utf8'
    );
    writeFileSync(
      join(apiLocal, 'proyecto.json'),
      JSON.stringify({
        name: 'Api Local',
        deployment: { type: 'service_api', url: 'http://localhost:4399/health' }
      }),
      'utf8'
    );

    const webLive = join(tempRoot, 'Web-Verified');
    mkdirSync(join(webLive, 'docs'), { recursive: true });
    writeFileSync(
      join(webLive, 'docs', 'PLAN.md'),
      '| ID | Tarea | Ejecutor | Estado |\n| --- | --- | --- | --- |\n| WV-001 | Deploy | Codex | Completada |\n',
      'utf8'
    );
    writeFileSync(
      join(webLive, 'proyecto.json'),
      JSON.stringify({
        name: 'Web Verified',
        deployment: { type: 'web', url: 'https://verified.example', witnessFile: '.deployment.json' }
      }),
      'utf8'
    );
    writeFileSync(
      join(webLive, '.deployment.json'),
      JSON.stringify({ status: 'success', url: 'https://verified.example', deployedCommit: 'abc1234' }),
      'utf8'
    );

    const portfolio = collectPortfolioData(tempRoot, { profilesPath: join(tempRoot, 'none.json') });
    assert.equal(portfolio.metrics.deployedOrDelivered, 1);
    assert.equal(portfolio.metrics.readyForDeploy, 1);
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
});

test('Detección multi-sitio (público + admin Access) desde workflow y paridad real de commit con /deploy-meta.json', async () => {
  const tempRoot = mkdtempSync(join(tmpdir(), 'gb-multisite-meta-'));
  const noProfiles = join(tempRoot, 'none.json');
  let servedCommit = '0000001';

  const mockServer = http.createServer((req, res) => {
    if (req.url === '/public' || req.url === '/public/') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('ok');
      return;
    }
    if (req.url === '/public/deploy-meta.json' || req.url === '/deploy-meta.json') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ commit: servedCommit, deployedAt: '2026-11-29T12:00:00Z' }));
      return;
    }
    if (req.url === '/admin') {
      res.writeHead(302, { Location: 'https://team.cloudflareaccess.com/cdn-cgi/access/login' });
      res.end();
      return;
    }
    res.writeHead(404);
    res.end('not found');
  });

  await new Promise((resolveListen) => mockServer.listen(0, '127.0.0.1', resolveListen));
  const { port } = mockServer.address();

  try {
    // Caso 1: Auto-detección de sitios desde wrangler.toml + deploy.yml
    const wfDir = join(tempRoot, 'Dual-Workflow');
    mkdirSync(join(wfDir, 'docs'), { recursive: true });
    mkdirSync(join(wfDir, '.github', 'workflows'), { recursive: true });
    writeFileSync(
      join(wfDir, 'wrangler.toml'),
      'name = "demo-public"\npages_build_output_dir = "dist"\n',
      'utf8'
    );
    writeFileSync(
      join(wfDir, '.github', 'workflows', 'deploy.yml'),
      [
        'jobs:',
        '  deploy:',
        '    steps:',
        '      - run: |',
        '          wrangler pages deploy dist --project-name=demo-public --branch=main',
        '          wrangler pages deploy dist-admin --project-name=demo-admin --branch=main'
      ].join('\n'),
      'utf8'
    );

    const offlinePortfolio = collectPortfolioData(tempRoot, { profilesPath: noProfiles });
    const wfProj = offlinePortfolio.projects.find((p) => p.folder === 'Dual-Workflow');
    assert.equal(wfProj.deploymentContract.url, 'https://demo-public.pages.dev');
    assert.equal(wfProj.deploymentContract.sites.length, 2);
    assert.equal(wfProj.deploymentContract.sites[0].role, 'public');
    assert.equal(wfProj.deploymentContract.sites[1].role, 'admin');
    assert.equal(wfProj.deploymentContract.sites[1].url, 'https://demo-admin.pages.dev');

    // Caso 2: Sonda dual-site (200 público + 302 Access admin) + paridad de commit vía /deploy-meta.json
    const liveDir = join(tempRoot, 'Dual-Live');
    mkdirSync(join(liveDir, 'docs'), { recursive: true });
    git(liveDir, ['init', '-b', 'main']);
    writeFileSync(
      join(liveDir, 'docs', 'PLAN.md'),
      '| ID | Tarea | Ejecutor | Estado |\n| --- | --- | --- | --- |\n| DL-001 | Release | Agente | Completada |\n',
      'utf8'
    );
    writeFileSync(
      join(liveDir, 'proyecto.json'),
      JSON.stringify({
        name: 'Dual Live',
        deployment: {
          type: 'web',
          url: `http://127.0.0.1:${port}/public`,
          verifyCommit: true,
          metaPath: '/deploy-meta.json',
          sites: [
            { role: 'public', label: 'Público', url: `http://127.0.0.1:${port}/public`, expectedStatuses: [200] },
            { role: 'admin', label: 'Admin (Access)', url: `http://127.0.0.1:${port}/admin`, expectedStatuses: [200, 302, 403] }
          ]
        }
      }),
      'utf8'
    );
    git(liveDir, ['add', '.']);
    git(liveDir, ['commit', '-m', 'feat(DL-001): release dual site']);

    const behindPortfolio = await collectPortfolioDataAsync(tempRoot, {
      runHttpProbes: true,
      profilesPath: noProfiles
    });
    const liveBehind = behindPortfolio.projects.find((p) => p.folder === 'Dual-Live');
    assert.equal(liveBehind.deployCheck.verified, true);
    assert.equal(liveBehind.deployCheck.hasPostDeployCommits, true);
    assert.equal(liveBehind.deployCheck.commitParity, 'behind');
    assert.equal(liveBehind.deployCheck.remoteCommit, '0000001');
    assert.match(liveBehind.deployCheck.stateLabel, /cambios locales|posterior/i);
    assert.equal(liveBehind.deployCheck.siteResults.length, 2);
    assert.equal(liveBehind.deployCheck.siteResults[0].ok, true);
    assert.equal(liveBehind.deployCheck.siteResults[1].ok, true);
    assert.equal(liveBehind.deployCheck.siteResults[1].status, 302);
    assert.equal(liveBehind.deployCheck.siteResults[1].protectedByAccess, true);

    // Ahora producción coincide con HEAD
    servedCommit = liveBehind.git.rootCommit;
    const syncedPortfolio = await collectPortfolioDataAsync(tempRoot, {
      runHttpProbes: true,
      profilesPath: noProfiles
    });
    const liveSynced = syncedPortfolio.projects.find((p) => p.folder === 'Dual-Live');
    assert.equal(liveSynced.deployCheck.commitParity, 'matched');
    assert.equal(liveSynced.deployCheck.hasPostDeployCommits, false);
  } finally {
    await new Promise((resolveClose) => mockServer.close(resolveClose));
    rmSync(tempRoot, { recursive: true, force: true });
  }
});

test('Caché HTTP vencida (>24 h) en modo offline mantiene verified: true con staleCache: true hasta que falle sonda o cambie URL', () => {
  const tempRoot = mkdtempSync(join(tmpdir(), 'gb-stale-cache-'));
  const noProfiles = join(tempRoot, 'none.json');
  try {
    const staleDir = join(tempRoot, 'Web-Stale');
    mkdirSync(join(staleDir, 'docs'), { recursive: true });
    writeFileSync(
      join(staleDir, 'docs', 'PLAN.md'),
      '| ID | Tarea | Ejecutor | Estado |\n| --- | --- | --- | --- |\n| WS-001 | Deploy | Agente | Completada |\n',
      'utf8'
    );
    writeFileSync(
      join(staleDir, 'proyecto.json'),
      JSON.stringify({ name: 'Web Stale', deployment: { type: 'web', url: 'https://stale.example.dev' } }),
      'utf8'
    );

    const freshDir = join(tempRoot, 'Web-Fresh');
    mkdirSync(join(freshDir, 'docs'), { recursive: true });
    writeFileSync(
      join(freshDir, 'docs', 'PLAN.md'),
      '| ID | Tarea | Ejecutor | Estado |\n| --- | --- | --- | --- |\n| WF-001 | Deploy | Agente | Completada |\n',
      'utf8'
    );
    writeFileSync(
      join(freshDir, 'proyecto.json'),
      JSON.stringify({ name: 'Web Fresh', deployment: { type: 'web', url: 'https://fresh.example.dev' } }),
      'utf8'
    );

    const urlChangedDir = join(tempRoot, 'Web-UrlChanged');
    mkdirSync(join(urlChangedDir, 'docs'), { recursive: true });
    writeFileSync(
      join(urlChangedDir, 'docs', 'PLAN.md'),
      '| ID | Tarea | Ejecutor | Estado |\n| --- | --- | --- | --- |\n| WU-001 | Deploy | Agente | Completada |\n',
      'utf8'
    );
    writeFileSync(
      join(urlChangedDir, 'proyecto.json'),
      JSON.stringify({ name: 'Web UrlChanged', deployment: { type: 'web', url: 'https://new-url.example.dev' } }),
      'utf8'
    );

    const failedDir = join(tempRoot, 'Web-Failed');
    mkdirSync(join(failedDir, 'docs'), { recursive: true });
    writeFileSync(
      join(failedDir, 'docs', 'PLAN.md'),
      '| ID | Tarea | Ejecutor | Estado |\n| --- | --- | --- | --- |\n| WL-001 | Deploy | Agente | Completada |\n',
      'utf8'
    );
    writeFileSync(
      join(failedDir, 'proyecto.json'),
      JSON.stringify({ name: 'Web Failed', deployment: { type: 'web', url: 'https://failed.example.dev' } }),
      'utf8'
    );

    const oldCheckedAt = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
    const recentCheckedAt = new Date().toISOString();

    mkdirSync(join(tempRoot, 'dist'), { recursive: true });
    writeFileSync(
      join(tempRoot, 'dist', '.probe-cache.json'),
      JSON.stringify({
        'Web-Stale': {
          verified: true,
          type: 'web',
          url: 'https://stale.example.dev',
          liveStatus: 200,
          method: 'live_http',
          checkedAt: oldCheckedAt
        },
        'Web-Fresh': {
          verified: true,
          type: 'web',
          url: 'https://fresh.example.dev',
          liveStatus: 200,
          method: 'live_http',
          checkedAt: recentCheckedAt
        },
        'Web-UrlChanged': {
          verified: true,
          type: 'web',
          url: 'https://old-url.example.dev',
          liveStatus: 200,
          method: 'live_http',
          checkedAt: oldCheckedAt
        },
        'Web-Failed': {
          verified: false,
          type: 'web',
          url: 'https://failed.example.dev',
          liveStatus: 503,
          checkedAt: recentCheckedAt
        }
      }),
      'utf8'
    );

    const portfolio = collectPortfolioData(tempRoot, { profilesPath: noProfiles });

    const staleProj = portfolio.projects.find((p) => p.folder === 'Web-Stale');
    assert.equal(staleProj.deployCheck.verified, true);
    assert.equal(staleProj.deployCheck.cached, true);
    assert.equal(staleProj.deployCheck.staleCache, true);
    assert.equal(staleProj.progressPercent, 100);

    const freshProj = portfolio.projects.find((p) => p.folder === 'Web-Fresh');
    assert.equal(freshProj.deployCheck.verified, true);
    assert.equal(freshProj.deployCheck.cached, true);
    assert.equal(freshProj.deployCheck.staleCache, false);
    assert.equal(freshProj.progressPercent, 100);

    const changedProj = portfolio.projects.find((p) => p.folder === 'Web-UrlChanged');
    assert.equal(changedProj.deployCheck.verified, false);

    const failedProj = portfolio.projects.find((p) => p.folder === 'Web-Failed');
    assert.equal(failedProj.deployCheck.verified, false);
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
});

test('Proyecto desplegado en producción mantiene 100% y stageLabel de iteración con tareas post-despliegue pendientes/en curso', () => {
  const tempRoot = mkdtempSync(join(tmpdir(), 'gb-prod-stable-'));
  const noProfiles = join(tempRoot, 'none.json');
  try {
    const iterDir = join(tempRoot, 'Prod-Iter');
    mkdirSync(join(iterDir, 'docs'), { recursive: true });
    writeFileSync(
      join(iterDir, 'docs', 'PLAN.md'),
      [
        '| ID | Tarea | Ejecutor | Estado |',
        '| --- | --- | --- | --- |',
        '| PI-001 | Base | Codex | Completada |',
        '| PI-002 | Deploy | Codex | Completada |',
        '| PI-003 | SEO | Codex | Completada |',
        '| PI-004 | Experimento UI | Codex | En curso |',
        '| PI-005 | Ajuste copy | Codex | Pendiente |'
      ].join('\n'),
      'utf8'
    );
    writeFileSync(
      join(iterDir, 'proyecto.json'),
      JSON.stringify({ name: 'Prod Iter', deployment: { type: 'web', url: 'https://prod-iter.example.dev', witnessFile: '.deployment.json' } }),
      'utf8'
    );
    writeFileSync(
      join(iterDir, '.deployment.json'),
      JSON.stringify({ status: 'success', url: 'https://prod-iter.example.dev', deployedAt: '2026-12-01T12:00:00Z' }),
      'utf8'
    );

    const doneDir = join(tempRoot, 'Prod-Done');
    mkdirSync(join(doneDir, 'docs'), { recursive: true });
    writeFileSync(
      join(doneDir, 'docs', 'PLAN.md'),
      [
        '| ID | Tarea | Ejecutor | Estado |',
        '| --- | --- | --- | --- |',
        '| PD-001 | Base | Codex | Completada |',
        '| PD-002 | Antigua | Codex | Cancelada |'
      ].join('\n'),
      'utf8'
    );
    writeFileSync(
      join(doneDir, 'proyecto.json'),
      JSON.stringify({ name: 'Prod Done', deployment: { type: 'web', url: 'https://prod-done.example.dev', witnessFile: '.deployment.json' } }),
      'utf8'
    );
    writeFileSync(
      join(doneDir, '.deployment.json'),
      JSON.stringify({ status: 'success', url: 'https://prod-done.example.dev', deployedAt: '2026-12-01T12:00:00Z' }),
      'utf8'
    );

    const portfolio = collectPortfolioData(tempRoot, { profilesPath: noProfiles });

    const iterProj = portfolio.projects.find((p) => p.folder === 'Prod-Iter');
    assert.equal(iterProj.deployCheck.verified, true);
    assert.equal(iterProj.progressPercent, 100);
    assert.equal(iterProj.stageLabel, 'Fase 5/5 · En Producción · 2 tarea(s) en iteración');
    assert.doesNotMatch(iterProj.stageLabel, /Despliegue Preliminar Activo/i);
    assert.equal(iterProj.deploymentState, iterProj.deployCheck.stateLabel);

    const doneProj = portfolio.projects.find((p) => p.folder === 'Prod-Done');
    assert.equal(doneProj.deployCheck.verified, true);
    assert.equal(doneProj.progressPercent, 100);
    assert.equal(doneProj.stageLabel, 'Fase 5/5 · Servicio Desplegado y Verificado en Producción');
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
});

test('Parser Markdown clasifica Sustituid[oa]/Reemplazad[oa] como cancelada y Vista previa como en_curso', () => {
  const tempRoot = mkdtempSync(join(tmpdir(), 'gb-plan-statuses-'));
  const projDir = join(tempRoot, 'App-Statuses');
  try {
    mkdirSync(join(projDir, 'docs'), { recursive: true });
    writeFileSync(
      join(projDir, 'docs', 'PLAN.md'),
      [
        '| ID | Tarea | Ejecutor | Estado | Notas |',
        '| --- | --- | --- | --- | --- |',
        '| SU-045 | Tipografía legible | Codex | Vista previa local. Cierre pendiente de auditoría | OK |',
        '| SU-046 | Pista temporal | Codex | Sustituida por SU-047 | Reemplazada |',
        '| SU-047 | Variante antigua | Codex | Sustituido | Histórico |',
        '| SU-048 | Flujo previo | Codex | Reemplazada por SU-050 | Histórico |',
        '| SU-049 | Ajuste previo | Codex | Reemplazado | Histórico |',
        '| SU-050 | Base | Codex | Completada | Listo |'
      ].join('\n'),
      'utf8'
    );

    const portfolio = collectPortfolioData(tempRoot, { profilesPath: join(tempRoot, 'none.json') });
    const proj = portfolio.projects[0];
    const byId = Object.fromEntries(proj.tasks.map((t) => [t.id, t]));

    assert.equal(byId['SU-045'].status, 'en_curso');
    assert.equal(byId['SU-046'].status, 'cancelada');
    assert.equal(byId['SU-047'].status, 'cancelada');
    assert.equal(byId['SU-048'].status, 'cancelada');
    assert.equal(byId['SU-049'].status, 'cancelada');
    assert.equal(byId['SU-050'].status, 'completada');
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
});
