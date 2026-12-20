import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  WORKFLOW_PRESETS,
  loadConfig,
  saveConfig,
  createDefaultConfig
} from '../src/config.mjs';
import { readLatestRundownSnapshot } from '../src/progress/rundown-reader.mjs';
import { renderDashboardHtml } from '../src/ui/render-html.mjs';
import {
  renderBranchTopologySvg,
  renderBranchDagSvg,
  getBrowserSvgGraphBundle
} from '../src/ui/svg-graph.mjs';

test('WORKFLOW_PRESETS y loadConfig soportan presets (default, ecc, multi-agent) y bloque rundown portable', () => {
  assert.ok(WORKFLOW_PRESETS.default);
  assert.ok(WORKFLOW_PRESETS.ecc);
  assert.ok(WORKFLOW_PRESETS.claude);
  assert.ok(WORKFLOW_PRESETS.cursor);

  const tmp = mkdtempSync(join(tmpdir(), 'gb-preset-cfg-'));
  try {
    const cfgPath = join(tmp, 'gitbranches.config.json');
    saveConfig(cfgPath, {
      ...createDefaultConfig(tmp),
      workflowPreset: 'ecc',
      agents: undefined,
      rundown: {
        dataDir: join(tmp, 'rundown-data'),
        timezone: 'America/Mexico_City',
        sources: ['github', 'notion']
      },
      reviewGate: {
        enabled: true,
        tools: ['qodo', 'coderabbit']
      }
    });

    const loaded = loadConfig(cfgPath, tmp);
    assert.equal(loaded.workflowPreset, 'ecc');
    assert.deepEqual(
      loaded.agents.map((a) => a.id),
      ['codex', 'antigravity']
    );
    assert.equal(loaded.rundown.timezone, 'America/Mexico_City');
    assert.deepEqual(loaded.rundown.sources, ['github', 'notion']);
    assert.deepEqual(loaded.reviewGate.tools, ['qodo', 'coderabbit']);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('renderBranchTopologySvg y renderBranchDagSvg generan SVG accesible, adaptativo y escapado contra XSS', () => {
  const agents = [
    { id: 'claude', label: 'Claude Code', color: '#fb923c', branchPrefixes: ['claude/'] },
    { id: 'cursor', label: 'Cursor', color: '#38bdf8', branchPrefixes: ['cursor/'] }
  ];

  const proj = {
    id: 'demo-app',
    folder: 'demo-app',
    shortName: 'Demo <script>alert(1)</script>',
    git: {
      agentTrees: {
        main: { branch: 'main', head: 'abc1234', dirtyCount: 0 }
      },
      agentLanes: [
        {
          id: 'claude',
          label: 'Claude Code',
          color: '#fb923c',
          branch: 'claude/feat-ui',
          head: 'def5678',
          worktreePath: '/tmp/wt-claude',
          ahead: 2,
          behind: 0,
          dirtyCount: 1,
          extraBranches: []
        },
        {
          id: 'cursor',
          label: 'Cursor',
          color: '#38bdf8',
          branch: 'Sin rama activa',
          head: '',
          worktreePath: null,
          ahead: 0,
          behind: 0,
          dirtyCount: 0,
          extraBranches: []
        }
      ],
      branches: [
        { name: 'main', agent: 'main', ahead: 0, behind: 0 },
        { name: 'claude/feat-ui', agent: 'claude', agentColor: '#fb923c', ahead: 2, behind: 0 }
      ],
      dag: {
        laneCount: 2,
        totalCommitsConsidered: 2,
        edges: [
          { fromLane: 1, fromRow: 0, toLane: 0, toRow: 1, color: '#fb923c', isMerge: false }
        ],
        nodes: [
          {
            hash: 'def5678',
            row: 0,
            lane: 1,
            color: '#fb923c',
            agent: 'Claude Code',
            agentId: 'claude',
            date: '2026-12-20',
            subject: 'feat(ui): render SVG worktree graph <img onerror=alert(1)>',
            parents: ['abc1234'],
            refs: 'claude/feat-ui',
            isMerge: false,
            taskId: 'UI-01',
            branchBadges: [{ name: 'claude/feat-ui', ahead: 2, behind: 0 }],
            worktreeBadges: [{ role: 'claude', roleLabel: 'Claude Code', branch: 'claude/feat-ui', dirtyCount: 1 }]
          },
          {
            hash: 'abc1234',
            row: 1,
            lane: 0,
            color: '#34d399',
            agent: 'Base',
            agentId: 'main',
            date: '2026-12-19',
            subject: 'chore: initial commit',
            parents: [],
            refs: 'main',
            isMerge: false,
            taskId: null,
            branchBadges: [{ name: 'main', ahead: 0, behind: 0 }],
            worktreeBadges: [{ role: 'shared_main', roleLabel: 'main', branch: 'main', dirtyCount: 0 }]
          }
        ]
      }
    }
  };

  const topoHtml = renderBranchTopologySvg(proj, { agents });
  assert.match(topoHtml, /<svg\s+viewBox="0 0 760 /);
  assert.match(topoHtml, /claude\/feat-ui/);
  assert.match(topoHtml, /\+2 ahead/);
  assert.ok(!topoHtml.includes('<script>alert(1)</script>'), 'Debe escapar etiquetas XSS');

  const dagHtml = renderBranchDagSvg(proj, { selectedHash: 'def5678', agents });
  assert.match(dagHtml, /Grafo Real \(DAG\)/);
  assert.match(dagHtml, /data-dag-hash="def5678"/);
  assert.match(dagHtml, /UI-01/);
  assert.ok(!dagHtml.includes('<img onerror=alert(1)>'), 'Debe escapar XSS en subject del DAG');

  const bundle = getBrowserSvgGraphBundle();
  assert.match(bundle, /function renderBranchTopologySvg/);
  assert.match(bundle, /function renderBranchDagSvg/);
});

test('readLatestRundownSnapshot y renderDashboardHtml manejan Morning Rundown opcional y diff', () => {
  assert.equal(readLatestRundownSnapshot(null), null);
  assert.equal(readLatestRundownSnapshot({ enabled: false, dataDir: tmpdir() }), null);

  const dir = mkdtempSync(join(tmpdir(), 'gb-web-rundown-'));
  try {
    assert.equal(readLatestRundownSnapshot({ enabled: true, dataDir: dir, timezone: 'UTC' }), null);

    writeFileSync(
      join(dir, '2026-12-19.json'),
      JSON.stringify({
        date: '2026-12-19',
        summary: 'Ayer',
        blockers: [{ title: 'CI caído', severity: 'high' }]
      }),
      'utf8'
    );
    const latest = {
      date: '2026-12-20',
      summary: 'Hoy enfoque en merge',
      blockers: [{ title: 'PR #12 abierto', severity: 'medium' }],
      agenda: [{ title: 'Sync equipo', start: '10:00' }],
      nextAction: { title: 'Revisar PR #12' }
    };
    writeFileSync(join(dir, '2026-12-20.json'), JSON.stringify(latest), 'utf8');
    writeFileSync(join(dir, 'latest.json'), JSON.stringify(latest), 'utf8');

    const loaded = readLatestRundownSnapshot({ enabled: true, dataDir: dir, timezone: 'America/Mexico_City' });
    assert.ok(loaded);
    assert.equal(loaded.date, '2026-12-20');
    assert.equal(loaded.availableDatesCount, 2);
    assert.deepEqual(loaded.diff.newBlockers, ['PR #12 abierto']);
    assert.deepEqual(loaded.diff.resolvedBlockers, ['CI caído']);

    const mockPortfolio = {
      rootPath: dir,
      generatedAtLocal: '2026-12-20 14:00',
      metrics: { totalProjects: 0, totalBranches: 0, activeProjects: 0, deployedOrDelivered: 0, averageProgress: 0 },
      projects: []
    };
    const htmlWithRundown = renderDashboardHtml(mockPortfolio, { rundown: loaded });
    assert.match(htmlWithRundown, /id="rundown-section"/);
    assert.match(htmlWithRundown, /Revisar PR #12/);
    assert.match(htmlWithRundown, /renderOptionalRundown/);

    const htmlWithoutRundown = renderDashboardHtml(mockPortfolio, { rundown: null });
    assert.match(htmlWithoutRundown, /id="rundown-section"[^>]*hidden/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
