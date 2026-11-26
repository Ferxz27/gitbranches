import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  collectPortfolioData,
  renderDashboardHtml,
  startDashboardWatchServer
} from '../src/index.mjs';

test('renderDashboardHtml: renderiza marca neutra, leyenda dinámica de N agentes, vista dual DAG + Carriles y primitivas modernas', () => {
  const tempRoot = mkdtempSync(join(tmpdir(), 'gb-html-test-'));
  const customAgents = [
    { id: 'claude', label: 'Claude Code', color: '#f97316', branchPrefixes: ['claude/'] },
    { id: 'cursor', label: 'Cursor', color: '#38bdf8', branchPrefixes: ['cursor/'] },
    { id: 'windsurf', label: 'Windsurf', color: '#2dd4bf', branchPrefixes: ['windsurf/'] }
  ];
  try {
    const projDir = join(tempRoot, 'Demo-Project');
    mkdirSync(join(projDir, 'docs'), { recursive: true });
    writeFileSync(
      join(projDir, 'docs', 'BRIEF.md'),
      '# Demo\n\n## Objetivo\nObjetivo con <script>alert(1)</script> sanitizado.\n',
      'utf8'
    );
    writeFileSync(
      join(projDir, 'docs', 'PLAN.md'),
      '| ID | Tarea | Ejecutor | Estado |\n| --- | --- | --- | --- |\n| DM-001 | Base | Claude Code | Completada |\n',
      'utf8'
    );

    const portfolio = collectPortfolioData(tempRoot, {
      profilesPath: join(tempRoot, 'none.json'),
      agents: customAgents
    });
    const html = renderDashboardHtml(portfolio, {
      roots: [{ id: 'demo', label: 'Demo Root', path: tempRoot }],
      activeRoot: tempRoot,
      agents: customAgents
    });

    // Marca neutra por defecto (sin acoplamiento a ECC v2.2.3 ni pestaña Arquitectura)
    assert.ok(html.includes('dashboard-navbar'));
    assert.equal(html.includes('ECC v2.2.3'), false);
    assert.equal(html.includes('tab-panel-architecture'), false);
    assert.equal(html.includes('switchMainTab'), false);
    assert.equal(html.includes('placeholder="C:\\\\Users\\\\'), false);

    // Leyenda dinámica con los agentes configurados por el usuario
    assert.ok(html.includes('Claude Code'));
    assert.ok(html.includes('Cursor'));
    assert.ok(html.includes('Windsurf'));

    // Selector dual de visualización de ramas (Carriles dinámicos + DAG)
    assert.ok(html.includes('renderBranchTopologySvg'));
    assert.ok(html.includes('renderBranchDagSvg'));
    assert.ok(html.includes('data-branch-view="dag"'));
    assert.ok(html.includes('data-branch-view="lanes"'));

    // Modern Web Guidance primitives, accesibilidad y fallbacks
    assert.ok(html.includes('<meta name="color-scheme" content="dark"'));
    assert.ok(html.includes('<dialog id="roots-dialog"'));
    assert.ok(html.includes('closedby="any"'));
    assert.ok(html.includes('<search class="toolbar"'));
    assert.ok(html.includes('<label for="new-root-path"'));
    assert.ok(html.includes('scrollbar-color:'));
    assert.ok(html.includes('@supports not (scrollbar-color: auto)'));

    // Sanitización de JSON embebido contra XSS
    assert.equal(html.includes('<script>alert(1)</script>'), false);
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
});

test('Servidor HTTP: sirve /, API multi-raíz con agentes configurados, bloquea Origin externo y cae a fallback limpio', async () => {
  const tempRoot = mkdtempSync(join(tmpdir(), 'gb-srv-root-'));
  const extraRoot = mkdtempSync(join(tmpdir(), 'gb-srv-extra-'));
  const configPath = join(tempRoot, 'gitbranches.config.json');
  mkdirSync(join(tempRoot, 'Proj-One', 'docs'), { recursive: true });
  mkdirSync(join(extraRoot, 'Proj-Two', 'docs'), { recursive: true });

  const instance = await startDashboardWatchServer({
    rootPath: tempRoot,
    configPath,
    port: 0,
    openBrowser: false,
    watchFiles: false
  });

  try {
    const baseUrl = instance.url;
    assert.ok(baseUrl.startsWith('http://127.0.0.1:'));

    const htmlRes = await fetch(`${baseUrl}/`);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.ok(html.includes('Proj-One'));

    const portRes = await fetch(`${baseUrl}/api/portfolio`);
    assert.equal(portRes.status, 200);
    const portData = await portRes.json();
    assert.equal(portData.metrics.totalProjects, 1);
    assert.ok(Array.isArray(portData.agents));

    // Bloquear Origin externo en endpoints mutables (protección CSRF local)
    const csrfAdd = await fetch(`${baseUrl}/api/roots`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://evil.example'
      },
      body: JSON.stringify({ path: extraRoot, label: 'Malicioso' })
    });
    assert.equal(csrfAdd.status, 403);

    const csrfProbe = await fetch(`${baseUrl}/api/probe`, {
      method: 'POST',
      headers: { Origin: 'https://evil.example' }
    });
    assert.equal(csrfProbe.status, 403);

    // Agregar carpeta extra vía POST /api/roots con Origin local válido
    const addRes = await fetch(`${baseUrl}/api/roots`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl
      },
      body: JSON.stringify({ path: extraRoot, label: 'Extra Workspace' })
    });
    assert.equal(addRes.status, 201);
    const addedData = await addRes.json();
    const addedRoot = addedData.roots.find((r) => r.label === 'Extra Workspace');
    assert.ok(addedRoot);

    // Bloquear DELETE con Origin externo
    const csrfDel = await fetch(`${baseUrl}/api/roots?id=${encodeURIComponent(addedRoot.id)}`, {
      method: 'DELETE',
      headers: { Origin: 'https://evil.example' }
    });
    assert.equal(csrfDel.status, 403);

    // Consultar portafolio de la carpeta extra
    const extraPortRes = await fetch(`${baseUrl}/api/portfolio?root=${encodeURIComponent(extraRoot)}`);
    assert.equal(extraPortRes.status, 200);
    const extraPort = await extraPortRes.json();
    assert.equal(extraPort.projects[0].folder, 'Proj-Two');

    // Rechazar ruta inexistente con 400
    const badRes = await fetch(`${baseUrl}/api/roots`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({ path: join(tempRoot, 'ruta-falsa-404') })
    });
    assert.equal(badRes.status, 400);

    // Ejecutar sonda bajo demanda con Origin local válido
    const probeRes = await fetch(`${baseUrl}/api/probe`, {
      method: 'POST',
      headers: { Origin: baseUrl }
    });
    assert.equal(probeRes.status, 200);
    const probeJson = await probeRes.json();
    assert.equal(probeJson.probed, true);

    // Eliminar carpeta extra con Origin local válido
    const delRes = await fetch(`${baseUrl}/api/roots?id=${encodeURIComponent(addedRoot.id)}`, {
      method: 'DELETE',
      headers: { Origin: baseUrl }
    });
    assert.equal(delRes.status, 200);

    // Reutilización limpia ante EADDRINUSE
    const reused = await startDashboardWatchServer({
      rootPath: tempRoot,
      configPath,
      port: instance.port,
      openBrowser: false,
      watchFiles: false,
      reuseIfRunning: true
    });
    assert.equal(reused.reused, true);
    assert.equal(reused.url, baseUrl);
  } finally {
    await instance.close();
  }

  // Fallback limpio cuando config.activeRoot apunta a un directorio inexistente
  const brokenCfgPath = join(tempRoot, 'broken.config.json');
  writeFileSync(
    brokenCfgPath,
    JSON.stringify({
      defaultPort: 4320,
      enableHttpProbesByDefault: false,
      activeRoot: join(tempRoot, 'carpeta-borrada'),
      roots: [{ id: 'old', label: 'Vieja', path: join(tempRoot, 'carpeta-borrada') }]
    }),
    'utf8'
  );
  const fallbackSrv = await startDashboardWatchServer({
    configPath: brokenCfgPath,
    port: 0,
    openBrowser: false,
    watchFiles: false
  });
  try {
    const res = await fetch(`${fallbackSrv.url}/`);
    assert.equal(res.status, 200);
  } finally {
    await fallbackSrv.close();
    rmSync(tempRoot, { recursive: true, force: true });
    rmSync(extraRoot, { recursive: true, force: true });
  }
});
