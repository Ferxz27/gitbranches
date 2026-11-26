import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import {
  DEFAULT_PROJECTS_ROOT,
  DEFAULT_AGENTS,
  normalizeAgentsConfig,
  loadConfig,
  addRootPath,
  removeRootPath
} from '../src/config.mjs';
import { buildCommitDag } from '../src/scanner/git-topology.mjs';
import { buildOpenBrowserCommand } from '../src/server/index.mjs';
import { buildShortcutPlan, createDesktopShortcut } from '../scripts/create-desktop-shortcut.mjs';

test('DEFAULT_PROJECTS_ROOT es portable y la configuración normaliza N agentes dinámicos', () => {
  assert.equal(DEFAULT_PROJECTS_ROOT, resolve(process.cwd()));
  const configSource = readFileSync(resolve('src/config.mjs'), 'utf8');
  assert.equal(/[A-Z]:\\\\Users\\\\/i.test(configSource), false);
  assert.ok(Array.isArray(DEFAULT_AGENTS) && DEFAULT_AGENTS.length >= 1);

  const normalized = normalizeAgentsConfig([
    { id: 'Claude Code', label: 'Claude Code', branchPrefixes: ['claude/'], color: '#f97316' },
    { id: 'cursor', label: 'Cursor', branchPrefixes: ['cursor/'], color: 'javascript:alert(1)' },
    { id: 'copilot', label: 'Copilot', branchPrefixes: ['copilot/'] }
  ]);
  assert.equal(normalized.length, 3);
  assert.equal(normalized[0].id, 'claude-code');
  assert.equal(normalized[0].color, '#f97316');
  // Color inválido debe sanitizarse a un hex seguro de la paleta
  assert.match(normalized[1].color, /^#[0-9a-fA-F]{6}$/);
  assert.match(normalized[2].color, /^#[0-9a-fA-F]{6}$/);
});

test('buildOpenBrowserCommand soporta Windows, macOS y Linux', () => {
  const url = 'http://127.0.0.1:4320';
  const win = buildOpenBrowserCommand(url, 'win32');
  assert.equal(win.command, 'cmd');
  assert.deepEqual(win.args, ['/c', 'start', '', url]);

  const mac = buildOpenBrowserCommand(url, 'darwin');
  assert.equal(mac.command, 'open');
  assert.deepEqual(mac.args, [url]);

  const linux = buildOpenBrowserCommand(url, 'linux');
  assert.equal(linux.command, 'xdg-open');
  assert.deepEqual(linux.args, [url]);
});

test('create-desktop-shortcut: genera planes portables para Windows, macOS y Linux y escribe lanzadores POSIX', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'gb-shortcut-test-'));
  const desktopDir = join(tmp, 'Desktop');
  mkdirSync(desktopDir, { recursive: true });

  try {
    const winPlan = buildShortcutPlan({ platform: 'win32', appRoot: 'C:\\apps\\gitbranches', desktopDir, title: 'GitBranches', port: 4320 });
    assert.equal(winPlan.kind, 'windows_lnk');
    assert.ok(winPlan.shortcutPath.endsWith('GitBranches.lnk'));

    const macPlan = buildShortcutPlan({ platform: 'darwin', appRoot: '/Users/dev/gitbranches', desktopDir, title: 'GitBranches', port: 4325 });
    assert.equal(macPlan.kind, 'macos_command');
    assert.ok(macPlan.shortcutPath.endsWith('GitBranches.command'));
    assert.ok(macPlan.content.includes('--port 4325'));

    const linuxPlan = buildShortcutPlan({ platform: 'linux', appRoot: '/home/dev/gitbranches', desktopDir, title: 'GitBranches', port: 4320 });
    assert.equal(linuxPlan.kind, 'linux_desktop');
    assert.ok(linuxPlan.shortcutPath.endsWith('gitbranches.desktop'));
    assert.ok(linuxPlan.content.includes('[Desktop Entry]'));

    // Escritura real simulada para macOS y Linux en tmpdir
    const createdLinux = createDesktopShortcut({ platform: 'linux', appRoot: tmp, desktopDir, title: 'GitBranches', port: 4320 });
    const desktopContent = readFileSync(createdLinux.shortcutPath, 'utf8');
    assert.ok(desktopContent.includes('[Desktop Entry]'));
    assert.ok(desktopContent.includes('src/index.mjs'));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('Config multi-raíz: carga defaults, preserva agents personalizados, agrega/elimina carpetas', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'gb-config-test-'));
  const configPath = join(tmp, 'gitbranches.config.json');
  const validRepoDir = join(tmp, 'repos-extra');
  mkdirSync(validRepoDir, { recursive: true });

  try {
    const initial = loadConfig(configPath, tmp);
    assert.equal(initial.defaultPort, 4320);
    assert.equal(initial.enableHttpProbesByDefault, false);
    assert.ok(Array.isArray(initial.roots) && initial.roots.length >= 1);
    assert.ok(Array.isArray(initial.agents) && initial.agents.length >= 1);

    // Guardar agents personalizados y comprobar que se cargan intactos
    writeFileSync(
      configPath,
      JSON.stringify({
        defaultPort: 4320,
        workspaceLabel: 'Mi Equipo IA',
        activeRoot: tmp,
        agents: [
          { id: 'claude', label: 'Claude Code', color: '#f97316', branchPrefixes: ['claude/'] },
          { id: 'cursor', label: 'Cursor', color: '#38bdf8', branchPrefixes: ['cursor/'] }
        ],
        roots: [{ id: 'tmp', label: 'Temp', path: tmp }]
      }),
      'utf8'
    );
    const custom = loadConfig(configPath, tmp);
    assert.equal(custom.workspaceLabel, 'Mi Equipo IA');
    assert.equal(custom.agents.length, 2);
    assert.equal(custom.agents[0].id, 'claude');

    const added = addRootPath(configPath, { path: validRepoDir, label: 'Repos Extra', fallbackRoot: tmp });
    assert.equal(added.roots.some((r) => resolve(r.path) === resolve(validRepoDir)), true);
    assert.equal(added.agents.length, 2);
    const addedEntry = added.roots.find((r) => resolve(r.path) === resolve(validRepoDir));
    assert.equal(addedEntry.label, 'Repos Extra');

    // No duplicar la misma carpeta
    const dup = addRootPath(configPath, { path: validRepoDir, label: 'Duplicado', fallbackRoot: tmp });
    assert.equal(
      dup.roots.filter((r) => resolve(r.path) === resolve(validRepoDir)).length,
      1
    );

    // Rechazar ruta inexistente
    assert.throws(
      () => addRootPath(configPath, { path: join(tmp, 'no-existe-jamas'), fallbackRoot: tmp }),
      /no existe|directorio/i
    );

    // Eliminar raíz agregada
    const removed = removeRootPath(configPath, addedEntry.id);
    assert.equal(removed.roots.some((r) => r.id === addedEntry.id), false);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('buildCommitDag: construye carriles, aristas de fork/merge y colores dinámicos según agentes configurados', () => {
  const customAgents = [
    { id: 'claude', label: 'Claude', color: '#f97316', branchPrefixes: ['claude/'] },
    { id: 'cursor', label: 'Cursor', color: '#06b6d4', branchPrefixes: ['cursor/'] }
  ];
  const commits = [
    { hash: 'c5merge', parents: ['c4main', 'c3cur'], refs: 'HEAD -> main', date: '2026-11-23', subject: 'merge: integrate ui', agent: 'Base', agentId: 'main', taskId: null },
    { hash: 'c4main', parents: ['c2cla'], refs: '', date: '2026-11-22', subject: 'feat(GB-002): scanner', agent: 'Claude', agentId: 'claude', taskId: 'GB-002' },
    { hash: 'c3cur', parents: ['c1base'], refs: 'cursor/ui', date: '2026-11-22', subject: 'feat(GB-004): dag svg', agent: 'Cursor', agentId: 'cursor', taskId: 'GB-004' },
    { hash: 'c2cla', parents: ['c1base'], refs: 'claude/core', date: '2026-11-21', subject: 'feat(GB-001): core', agent: 'Claude', agentId: 'claude', taskId: 'GB-001' },
    { hash: 'c1base', parents: [], refs: '', date: '2026-11-20', subject: 'chore: init', agent: 'Base', agentId: 'main', taskId: null }
  ];
  const branches = [
    { name: 'main', commit: 'c5merge', date: '2026-11-23', subject: 'merge: integrate ui', agent: 'main', ahead: 0, behind: 0 },
    { name: 'claude/core', commit: 'c2cla', date: '2026-11-21', subject: 'feat(GB-001): core', agent: 'claude', ahead: 0, behind: 2 },
    { name: 'cursor/ui', commit: 'c3cur', date: '2026-11-22', subject: 'feat(GB-004): dag svg', agent: 'cursor', ahead: 0, behind: 1 }
  ];
  const worktrees = [
    { path: '/repo', branch: 'main', head: 'c5merge', role: 'shared_main', dirtyCount: 0 },
    { path: '/wt/cursor', branch: 'cursor/ui', head: 'c3cur', role: 'cursor', dirtyCount: 1 }
  ];

  const dag = buildCommitDag(commits, branches, worktrees, 'main', 36, customAgents);
  assert.equal(dag.nodes.length, 5);
  assert.ok(dag.laneCount >= 2);
  assert.ok(dag.edges.length >= 5);

  const cursorNode = dag.nodes.find((n) => n.hash === 'c3cur');
  assert.ok(cursorNode.lane > 0);
  assert.equal(cursorNode.color, '#06b6d4');
  assert.ok(cursorNode.worktreeBadges.some((w) => w.role === 'cursor'));
});

test('buildCommitDag: maneja repositorios vacíos sin commits sin lanzar error', () => {
  const dag = buildCommitDag([], [], [], 'main');
  assert.deepEqual(dag.nodes, []);
  assert.deepEqual(dag.edges, []);
  assert.equal(dag.laneCount, 1);
});
