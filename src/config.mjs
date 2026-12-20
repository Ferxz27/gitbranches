import { existsSync, readFileSync, writeFileSync, statSync, mkdirSync } from 'node:fs';
import { dirname, resolve, basename, join } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';

export const DEFAULT_PROJECTS_ROOT = resolve(process.cwd());
export const DEFAULT_RUNDOWN_DIR = join(homedir(), '.gitbranches', 'rundown');

const MODULE_DIR = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_CONFIG_PATH = resolve(MODULE_DIR, '..', 'gitbranches.config.json');
export const DEFAULT_PROFILES_PATH = resolve(MODULE_DIR, '..', 'gitbranches.profiles.local.json');

export const AGENT_COLOR_PALETTE = [
  '#38bdf8', // sky
  '#c084fc', // purple
  '#fbbf24', // amber
  '#2dd4bf', // teal
  '#f472b6', // pink
  '#fb923c', // orange
  '#60a5fa', // blue
  '#a3e635'  // lime
];

const SAFE_HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export const AGENT_PRESETS = {
  claude: {
    id: 'claude',
    label: 'Claude Code',
    color: '#fb923c',
    branchPrefixes: ['claude/'],
    worktreePatterns: ['.claude/worktrees', '.worktrees/claude'],
    commitTrailers: ['Claude', 'Claude Code']
  },
  cursor: {
    id: 'cursor',
    label: 'Cursor',
    color: '#38bdf8',
    branchPrefixes: ['cursor/'],
    worktreePatterns: ['.cursor/worktrees', '.worktrees/cursor'],
    commitTrailers: ['Cursor']
  },
  codex: {
    id: 'codex',
    label: 'Codex',
    color: '#38bdf8',
    branchPrefixes: ['codex/'],
    worktreePatterns: ['.codex/worktrees', '.codex-worktrees', '.worktrees/codex'],
    commitTrailers: ['Codex']
  },
  antigravity: {
    id: 'antigravity',
    label: 'Antigravity',
    color: '#c084fc',
    branchPrefixes: ['antigravity/'],
    worktreePatterns: ['.worktrees/antigravity'],
    commitTrailers: ['Antigravity']
  },
  copilot: {
    id: 'copilot',
    label: 'Copilot',
    color: '#a3e635',
    branchPrefixes: ['copilot/'],
    worktreePatterns: ['.worktrees/copilot'],
    commitTrailers: ['Copilot', 'GitHub Copilot']
  },
  windsurf: {
    id: 'windsurf',
    label: 'Windsurf',
    color: '#2dd4bf',
    branchPrefixes: ['windsurf/'],
    worktreePatterns: ['.worktrees/windsurf'],
    commitTrailers: ['Windsurf']
  },
  aider: {
    id: 'aider',
    label: 'Aider',
    color: '#f472b6',
    branchPrefixes: ['aider/'],
    worktreePatterns: ['.worktrees/aider'],
    commitTrailers: ['Aider']
  },
  feature: {
    id: 'feature',
    label: 'Features',
    color: '#38bdf8',
    branchPrefixes: ['feat/', 'feature/'],
    worktreePatterns: ['.worktrees/feature'],
    commitTrailers: []
  },
  fix: {
    id: 'fix',
    label: 'Fixes / Hotfix',
    color: '#c084fc',
    branchPrefixes: ['fix/', 'hotfix/', 'bugfix/'],
    worktreePatterns: ['.worktrees/fix'],
    commitTrailers: []
  }
};

export const DEFAULT_AGENTS = [AGENT_PRESETS.feature, AGENT_PRESETS.fix];

export const WORKFLOW_PRESETS = {
  default: {
    id: 'default',
    label: 'Standard Git',
    workspaceLabel: '',
    agents: ['feature', 'fix'],
    reviewTools: ['coderabbit', 'qodo', 'local-diff'],
    rundownSources: ['github', 'notion', 'gmail', 'calendar']
  },
  ecc: {
    id: 'ecc',
    label: 'ECC v2.2.3 (Codex + Antigravity)',
    workspaceLabel: 'ECC v2.2.3',
    agents: ['codex', 'antigravity'],
    reviewTools: ['qodo', 'coderabbit', 'thermos'],
    rundownSources: ['github', 'notion', 'gmail', 'calendar']
  },
  claude: {
    id: 'claude',
    label: 'Claude Code',
    workspaceLabel: '',
    agents: ['claude', 'feature'],
    reviewTools: ['coderabbit', 'local-diff'],
    rundownSources: ['github', 'notion', 'gmail', 'calendar']
  },
  cursor: {
    id: 'cursor',
    label: 'Cursor',
    workspaceLabel: '',
    agents: ['cursor', 'feature'],
    reviewTools: ['coderabbit', 'local-diff'],
    rundownSources: ['github', 'notion', 'gmail', 'calendar']
  },
  'multi-agent': {
    id: 'multi-agent',
    label: 'Multi-Agent AI',
    workspaceLabel: '',
    agents: ['claude', 'cursor', 'codex', 'antigravity'],
    reviewTools: ['coderabbit', 'qodo', 'local-diff'],
    rundownSources: ['github', 'notion', 'gmail', 'calendar']
  }
};

export function resolveWorkflowPreset(rawPreset) {
  const key = String(rawPreset || 'default').trim().toLowerCase();
  return WORKFLOW_PRESETS[key] || WORKFLOW_PRESETS.default;
}

function getSystemTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function isValidTimezone(tz) {
  if (typeof tz !== 'string' || !tz.trim()) return false;
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: tz.trim() }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export function normalizeRundownConfig(rawRundown, configBaseDir = null, preset = WORKFLOW_PRESETS.default) {
  const raw = rawRundown && typeof rawRundown === 'object' ? rawRundown : {};
  const enabled = raw.enabled === undefined ? true : Boolean(raw.enabled);
  let dataDir = DEFAULT_RUNDOWN_DIR;
  if (typeof raw.dataDir === 'string' && raw.dataDir.trim()) {
    const trimmed = raw.dataDir.trim();
    dataDir = configBaseDir ? resolve(configBaseDir, trimmed) : resolve(trimmed);
  }
  const timezone = isValidTimezone(raw.timezone) ? raw.timezone.trim() : getSystemTimezone();
  const sources = Array.isArray(raw.sources)
    ? raw.sources.map((s) => String(s || '').trim().toLowerCase()).filter(Boolean)
    : [...preset.rundownSources];

  return { enabled, dataDir, timezone, sources };
}

export function normalizeReviewGateConfig(rawReviewGate, preset = WORKFLOW_PRESETS.default) {
  const raw = rawReviewGate && typeof rawReviewGate === 'object' ? rawReviewGate : {};
  const enabled = raw.enabled === undefined ? true : Boolean(raw.enabled);
  const tools = Array.isArray(raw.tools) && raw.tools.length > 0
    ? raw.tools.map((t) => String(t || '').trim().toLowerCase()).filter(Boolean)
    : [...preset.reviewTools];
  return { enabled, tools };
}

export function normalizePathKey(targetPath) {
  return resolve(String(targetPath || '')).toLowerCase();
}

export function slugifyRootId(labelOrPath) {
  const base = String(labelOrPath || 'root')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || 'root';
}

export function normalizeAgentsConfig(rawAgents) {
  if (rawAgents === undefined || rawAgents === null) {
    return DEFAULT_AGENTS.map((a) => ({
      ...a,
      branchPrefixes: [...a.branchPrefixes],
      worktreePatterns: [...a.worktreePatterns],
      commitTrailers: [...a.commitTrailers]
    }));
  }
  if (!Array.isArray(rawAgents)) {
    return normalizeAgentsConfig(undefined);
  }

  const seenIds = new Set();
  const normalized = [];

  for (let i = 0; i < rawAgents.length; i += 1) {
    const item = rawAgents[i];
    if (typeof item === 'string') {
      const preset = AGENT_PRESETS[item.toLowerCase().trim()];
      if (preset && !seenIds.has(preset.id)) {
        seenIds.add(preset.id);
        normalized.push({
          ...preset,
          branchPrefixes: [...preset.branchPrefixes],
          worktreePatterns: [...preset.worktreePatterns],
          commitTrailers: [...preset.commitTrailers]
        });
      }
      continue;
    }

    if (!item || typeof item !== 'object') continue;
    const rawId = slugifyRootId(item.id || item.label || `agent-${i + 1}`);
    if (rawId === 'main' || seenIds.has(rawId)) continue;
    seenIds.add(rawId);

    const preset = AGENT_PRESETS[rawId] || null;
    const label = typeof item.label === 'string' && item.label.trim()
      ? item.label.trim().slice(0, 40)
      : preset?.label || rawId;

    const rawColor = typeof item.color === 'string' ? item.color.trim() : '';
    const color = SAFE_HEX_COLOR_RE.test(rawColor)
      ? rawColor
      : preset?.color || AGENT_COLOR_PALETTE[normalized.length % AGENT_COLOR_PALETTE.length];

    const branchPrefixes = Array.isArray(item.branchPrefixes)
      ? item.branchPrefixes.map((p) => String(p || '').trim()).filter(Boolean)
      : preset?.branchPrefixes
        ? [...preset.branchPrefixes]
        : [`${rawId}/`];

    const worktreePatterns = Array.isArray(item.worktreePatterns)
      ? item.worktreePatterns.map((p) => String(p || '').trim()).filter(Boolean)
      : preset?.worktreePatterns
        ? [...preset.worktreePatterns]
        : [`.worktrees/${rawId}`];

    const commitTrailers = Array.isArray(item.commitTrailers)
      ? item.commitTrailers.map((p) => String(p || '').trim()).filter(Boolean)
      : preset?.commitTrailers
        ? [...preset.commitTrailers]
        : [label];

    normalized.push({
      id: rawId,
      label,
      color,
      branchPrefixes,
      worktreePatterns,
      commitTrailers
    });
  }

  return normalized;
}

export function createDefaultConfig(initialRoot = DEFAULT_PROJECTS_ROOT, presetId = 'default') {
  const resolvedRoot = resolve(initialRoot);
  const preset = resolveWorkflowPreset(presetId);
  return {
    defaultPort: 4320,
    enableHttpProbesByDefault: false,
    workspaceLabel: preset.workspaceLabel,
    workflowPreset: preset.id,
    activeRoot: resolvedRoot,
    agents: normalizeAgentsConfig(preset.agents),
    roots: [
      {
        id: slugifyRootId(basename(resolvedRoot)),
        label: basename(resolvedRoot) || 'Proyectos',
        path: resolvedRoot
      }
    ],
    rundown: normalizeRundownConfig(null, null, preset),
    reviewGate: normalizeReviewGateConfig(null, preset)
  };
}

export function validateDirectoryPath(candidatePath) {
  if (typeof candidatePath !== 'string' || !candidatePath.trim()) {
    throw new Error('La ruta de la carpeta es obligatoria.');
  }
  const resolved = resolve(candidatePath.trim());
  if (!existsSync(resolved)) {
    throw new Error(`La carpeta especificada no existe: ${resolved}`);
  }
  const st = statSync(resolved);
  if (!st.isDirectory()) {
    throw new Error(`La ruta especificada no es un directorio válido: ${resolved}`);
  }
  return resolved;
}

export function loadConfig(configPath = DEFAULT_CONFIG_PATH, fallbackRoot = DEFAULT_PROJECTS_ROOT) {
  const resolvedCfg = resolve(configPath);
  if (!existsSync(resolvedCfg)) {
    return createDefaultConfig(fallbackRoot);
  }
  try {
    const raw = JSON.parse(readFileSync(resolvedCfg, 'utf8'));
    const preset = resolveWorkflowPreset(raw?.workflowPreset);
    const defaults = createDefaultConfig(fallbackRoot, preset.id);
    const configDir = dirname(resolvedCfg);
    const roots = Array.isArray(raw?.roots) && raw.roots.length > 0
      ? raw.roots
          .filter((r) => r && typeof r.path === 'string' && r.path.trim())
          .map((r) => ({
            id: String(r.id || slugifyRootId(r.label || basename(r.path))),
            label: String(r.label || basename(resolve(r.path)) || 'Proyectos').trim(),
            path: resolve(r.path)
          }))
      : defaults.roots;

    const activeRoot = typeof raw?.activeRoot === 'string' && raw.activeRoot.trim()
      ? resolve(raw.activeRoot)
      : roots[0]?.path || defaults.activeRoot;

    const workspaceLabel = typeof raw?.workspaceLabel === 'string'
      ? raw.workspaceLabel.trim().slice(0, 40)
      : preset.workspaceLabel;

    const rawAgents = raw?.agents === undefined ? preset.agents : raw.agents;

    return {
      defaultPort: Number.isInteger(raw?.defaultPort) && raw.defaultPort > 0 ? raw.defaultPort : defaults.defaultPort,
      enableHttpProbesByDefault: Boolean(raw?.enableHttpProbesByDefault),
      workspaceLabel,
      workflowPreset: preset.id,
      activeRoot,
      agents: normalizeAgentsConfig(rawAgents),
      roots,
      rundown: normalizeRundownConfig(raw?.rundown, configDir, preset),
      reviewGate: normalizeReviewGateConfig(raw?.reviewGate, preset)
    };
  } catch {
    return createDefaultConfig(fallbackRoot);
  }
}

export function saveConfig(configPath = DEFAULT_CONFIG_PATH, config) {
  const resolvedCfg = resolve(configPath);
  mkdirSync(dirname(resolvedCfg), { recursive: true });
  writeFileSync(resolvedCfg, JSON.stringify(config, null, 2) + '\n', 'utf8');
  return config;
}

export function addRootPath(configPath = DEFAULT_CONFIG_PATH, { path: targetPath, label, fallbackRoot } = {}) {
  const resolvedTarget = validateDirectoryPath(targetPath);
  const current = loadConfig(configPath, fallbackRoot || DEFAULT_PROJECTS_ROOT);
  const targetKey = normalizePathKey(resolvedTarget);

  const existing = current.roots.find((r) => normalizePathKey(r.path) === targetKey);
  if (existing) {
    const updated = {
      ...current,
      activeRoot: existing.path
    };
    return saveConfig(configPath, updated);
  }

  const cleanLabel = typeof label === 'string' && label.trim()
    ? label.trim().slice(0, 60)
    : basename(resolvedTarget) || 'Proyectos';

  const baseId = slugifyRootId(cleanLabel);
  let uniqueId = baseId;
  let counter = 2;
  while (current.roots.some((r) => r.id === uniqueId)) {
    uniqueId = `${baseId}-${counter}`;
    counter += 1;
  }

  const next = {
    ...current,
    roots: [
      ...current.roots,
      {
        id: uniqueId,
        label: cleanLabel,
        path: resolvedTarget
      }
    ]
  };
  return saveConfig(configPath, next);
}

export function removeRootPath(configPath = DEFAULT_CONFIG_PATH, rootIdOrPath) {
  const current = loadConfig(configPath);
  const needle = String(rootIdOrPath || '').trim();
  if (!needle) {
    throw new Error('Debes indicar el ID o ruta de la carpeta a eliminar.');
  }

  const needleKey = needle.includes('\\') || needle.includes('/') ? normalizePathKey(needle) : null;
  const remaining = current.roots.filter((r) => {
    if (r.id === needle) return false;
    if (needleKey && normalizePathKey(r.path) === needleKey) return false;
    return true;
  });

  if (remaining.length === 0) {
    throw new Error('Debe permanecer al menos una carpeta raíz configurada.');
  }

  const activeStillExists = remaining.some(
    (r) => normalizePathKey(r.path) === normalizePathKey(current.activeRoot)
  );
  const next = {
    ...current,
    activeRoot: activeStillExists ? current.activeRoot : remaining[0].path,
    roots: remaining
  };
  return saveConfig(configPath, next);
}

export function setActiveRoot(configPath = DEFAULT_CONFIG_PATH, rootPath) {
  const resolvedTarget = validateDirectoryPath(rootPath);
  const current = loadConfig(configPath);
  const targetKey = normalizePathKey(resolvedTarget);
  const existsInList = current.roots.some((r) => normalizePathKey(r.path) === targetKey);
  const nextRoots = existsInList
    ? current.roots
    : [
        ...current.roots,
        {
          id: slugifyRootId(basename(resolvedTarget)),
          label: basename(resolvedTarget) || 'Proyectos',
          path: resolvedTarget
        }
      ];

  return saveConfig(configPath, {
    ...current,
    activeRoot: resolvedTarget,
    roots: nextRoots
  });
}

export function resolveArtifactOutDir(rootPath, customOutDir = null) {
  if (customOutDir) return resolve(customOutDir);
  return join(resolve(rootPath), 'dist');
}
