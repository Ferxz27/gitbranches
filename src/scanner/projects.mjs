import { readdirSync, statSync, existsSync, readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { DEFAULT_PROJECTS_ROOT } from '../config.mjs';
import { runGit } from './git-topology.mjs';

export const EXCLUDED_FOLDERS = new Set([
  '.worktrees',
  '.git',
  '.github',
  '.vscode',
  '.agents',
  'docs',
  'scripts',
  'dist',
  'node_modules',
  'tests',
  'assets'
]);

const TRACKED_DOC_PATHS = [
  'docs/BRIEF.md',
  'docs/PLAN.md',
  'docs/COORDINACION.md',
  'docs/ASIGNACION.md',
  'docs/RAMA-RAIZ.md',
  'README.md',
  'package.json',
  'proyecto.json',
  'wrangler.toml',
  'wrangler.json',
  '.deployment.json',
  '.github/workflows/deploy.yml'
];

export function safeReadText(filePath) {
  try {
    if (!existsSync(filePath)) return '';
    return readFileSync(filePath, 'utf8');
  } catch {
    return '';
  }
}

/**
 * Descubre carpetas de proyecto en la raíz indicada.
 * - Si la raíz misma es un repositorio Git (.git), la trata como proyecto directo único.
 * - En caso contrario, escanea las subcarpetas directas excluyendo directorios técnicos/auxiliares.
 */
export function discoverProjectFolders(rootPath = DEFAULT_PROJECTS_ROOT) {
  const normalizedRoot = resolve(rootPath);
  if (!existsSync(normalizedRoot)) {
    throw new Error(`La ruta de proyectos no existe: ${normalizedRoot}`);
  }

  // Soporte directo para apuntar a un único repositorio Git
  if (existsSync(join(normalizedRoot, '.git'))) {
    return [
      {
        folder: basename(normalizedRoot) || 'repositorio',
        fullPath: normalizedRoot,
        isDirectRoot: true
      }
    ];
  }

  const entries = readdirSync(normalizedRoot, { withFileTypes: true });
  const validFolders = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const name = entry.name;
    if (name.startsWith('.') || EXCLUDED_FOLDERS.has(name.toLowerCase())) continue;

    const fullPath = join(normalizedRoot, name);
    try {
      const st = statSync(fullPath);
      if (!st.isDirectory()) continue;
    } catch {
      continue;
    }

    const gitPath = join(fullPath, '.git');
    if (existsSync(gitPath)) {
      try {
        const gitStat = statSync(gitPath);
        if (gitStat.isFile()) continue;
      } catch {
        // continuar
      }
    }

    validFolders.push({
      folder: name,
      fullPath,
      isDirectRoot: false
    });
  }

  return validFolders.sort((a, b) => a.folder.localeCompare(b.folder, 'es'));
}

/**
 * Infiere nombre, categoría/stack técnico y descripción neutra para cualquier proyecto estándar
 * (Node.js, Python, Rust, Go, .NET, Java, Docker, README.md) sin requerir docs específicos.
 */
export function detectProjectMetadata(projectPath, folderName = '') {
  let readmeTitle = '';
  let readmeSummary = '';
  const readmeRaw = safeReadText(join(projectPath, 'README.md')) || safeReadText(join(projectPath, 'readme.md'));
  if (readmeRaw) {
    const lines = readmeRaw.split(/\r?\n/);
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      if (!readmeTitle && line.startsWith('# ')) {
        readmeTitle = line.replace(/^#\s+/, '').trim().slice(0, 90);
        continue;
      }
      if (
        !readmeSummary &&
        !line.startsWith('#') &&
        !line.startsWith('![') &&
        !line.startsWith('[![') &&
        !line.startsWith('<') &&
        !line.startsWith('```') &&
        !line.startsWith('|') &&
        !line.startsWith('---')
      ) {
        readmeSummary = line.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[*_`]/g, '').trim().slice(0, 220);
      }
      if (readmeTitle && readmeSummary) break;
    }
  }

  let pkgDescription = '';
  const stackTags = [];

  const pkgRaw = safeReadText(join(projectPath, 'package.json'));
  if (pkgRaw) {
    try {
      const pkg = JSON.parse(pkgRaw);
      if (typeof pkg.description === 'string' && pkg.description.trim()) {
        pkgDescription = pkg.description.trim();
      }
      const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
      if (deps.next) stackTags.push('Next.js');
      else if (deps.astro) stackTags.push('Astro');
      else if (deps.react) stackTags.push('React');
      else if (deps.vue) stackTags.push('Vue');
      else if (deps.svelte) stackTags.push('Svelte');
      else if (deps.electron) stackTags.push('Electron');
      if (deps.typescript) stackTags.push('TypeScript');
      if (stackTags.length === 0) stackTags.push('Node.js');
    } catch {
      stackTags.push('Node.js');
    }
  }

  if (existsSync(join(projectPath, 'pyproject.toml')) || existsSync(join(projectPath, 'requirements.txt'))) {
    stackTags.push('Python');
  }
  if (existsSync(join(projectPath, 'Cargo.toml'))) {
    stackTags.push('Rust');
  }
  if (existsSync(join(projectPath, 'go.mod'))) {
    stackTags.push('Go');
  }
  if (existsSync(join(projectPath, 'pom.xml')) || existsSync(join(projectPath, 'build.gradle'))) {
    stackTags.push('Java');
  }
  if (existsSync(join(projectPath, 'Dockerfile'))) {
    stackTags.push('Docker');
  }

  try {
    const topFiles = readdirSync(projectPath);
    if (topFiles.some((f) => /\.(csproj|sln)$/i.test(f))) {
      stackTags.push('.NET');
    }
  } catch {
    // ignorar
  }

  const uniqueStack = Array.from(new Set(stackTags)).slice(0, 3);
  const detectedCategory = uniqueStack.length > 0 ? uniqueStack.join(' · ') : '';

  return {
    title: readmeTitle || folderName,
    summary: readmeSummary || pkgDescription || '',
    category: detectedCategory
  };
}

export function buildWorktreeCandidates(normalizedRoot, folder, fullPath, gitInfo, agents = []) {
  const rawCandidates = [{ role: 'main', path: fullPath }];

  for (const wt of gitInfo?.worktrees || []) {
    if (wt?.path) {
      rawCandidates.push({ role: wt.role || 'worktree', path: wt.path });
    }
  }

  for (const ag of agents) {
    if (ag?.id) {
      rawCandidates.push({
        role: ag.id,
        path: join(normalizedRoot, '.worktrees', ag.id, folder)
      });
    }
  }

  const seen = new Set();
  const result = [];
  for (const cand of rawCandidates) {
    if (!cand?.path || !existsSync(cand.path)) continue;
    const norm = resolve(cand.path).toLowerCase();
    if (seen.has(norm)) continue;
    seen.add(norm);
    result.push(cand);
  }
  return result;
}

/**
 * Calcula en un único `git log` por worktree las marcas de frescura de archivos de proyecto.
 */
export function buildWorktreeFreshnessIndex(candidates, gitInfo, extraRelPaths = []) {
  const index = new Map();
  const dirtyMap = gitInfo?.dirtyFilesByWorktree || {};
  const relPathsToTrack = Array.from(new Set([...TRACKED_DOC_PATHS, ...extraRelPaths.filter(Boolean)]));

  for (const cand of candidates) {
    if (!cand?.path) continue;
    const normKey = resolve(cand.path).toLowerCase();
    const dirtySet = new Set((dirtyMap[normKey] || []).map((f) => f.toLowerCase()));
    const fileTimestamps = new Map();

    const existingCleanFiles = [];
    for (const rel of relPathsToTrack) {
      const absPath = join(cand.path, rel);
      if (!existsSync(absPath)) continue;
      const relNorm = rel.replace(/\\/g, '/').toLowerCase();
      if (dirtySet.has(relNorm)) {
        try {
          fileTimestamps.set(relNorm, Math.floor(statSync(absPath).mtimeMs) + 1000);
        } catch {
          fileTimestamps.set(relNorm, Date.now() + 1000);
        }
      } else {
        existingCleanFiles.push(rel);
      }
    }

    if (gitInfo?.hasGit && existingCleanFiles.length > 0) {
      const logOut = runGit(cand.path, [
        'log',
        '--format=__C__%ct',
        '--name-only',
        '-n',
        '40',
        '--',
        ...existingCleanFiles
      ]);
      if (logOut) {
        const touchCounts = new Map();
        const latestCommitTs = new Map();
        let currentTs = 0;
        for (const rawLine of logOut.split(/\r?\n/)) {
          const line = rawLine.trim();
          if (!line) continue;
          if (line.startsWith('__C__')) {
            currentTs = parseInt(line.slice(5), 10) || 0;
          } else {
            const relNorm = line.replace(/\\/g, '/').toLowerCase();
            touchCounts.set(relNorm, (touchCounts.get(relNorm) || 0) + 1);
            if (!latestCommitTs.has(relNorm) && currentTs > 0) {
              latestCommitTs.set(relNorm, currentTs);
            }
          }
        }
        for (const rel of existingCleanFiles) {
          const relNorm = rel.replace(/\\/g, '/').toLowerCase();
          const cTs = latestCommitTs.get(relNorm);
          if (cTs) {
            const touches = Math.min(touchCounts.get(relNorm) || 0, 999);
            fileTimestamps.set(relNorm, cTs * 1000 + touches);
          }
        }
      }
    }

    for (const rel of existingCleanFiles) {
      const relNorm = rel.replace(/\\/g, '/').toLowerCase();
      if (!fileTimestamps.has(relNorm)) {
        try {
          fileTimestamps.set(relNorm, Math.floor(statSync(join(cand.path, rel)).mtimeMs));
        } catch {
          fileTimestamps.set(relNorm, 0);
        }
      }
    }

    index.set(normKey, fileTimestamps);
  }

  return index;
}

export function selectFreshestWorktreeFile(candidates, relPath, freshnessIndex = null) {
  let best = { path: null, role: null, ts: -1, text: '' };
  const relNorm = relPath.replace(/\\/g, '/').toLowerCase();

  for (const cand of candidates) {
    if (!cand?.path) continue;
    const absPath = join(cand.path, relPath);
    if (!existsSync(absPath)) continue;

    let ts = -1;
    const normKey = resolve(cand.path).toLowerCase();
    if (freshnessIndex?.has(normKey) && freshnessIndex.get(normKey).has(relNorm)) {
      ts = freshnessIndex.get(normKey).get(relNorm);
    } else {
      try {
        ts = Math.floor(statSync(absPath).mtimeMs);
      } catch {
        ts = 0;
      }
    }

    if (ts > best.ts) {
      best = {
        path: absPath,
        role: cand.role,
        ts,
        text: safeReadText(absPath)
      };
    }
  }
  return best;
}

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Extrae las tareas de tablas Markdown en docs/PLAN.md y docs/COORDINACION.md
 * reconociendo dinámicamente cualquier ejecutor o agente configurado.
 */
export function parseMarkdownTasks(planText, coordText = '', agents = []) {
  const tasksMap = new Map();

  const parseTableLines = (text, defaultSource) => {
    const lines = text.split(/\r?\n/);
    let currentStatusColIndex = -1;
    let currentOwnerColIndex = -1;
    let currentTableColCount = 0;
    const explicitStatusCellRe =
      /^\s*(Completad[oa]|Verificad[oa]|Entregad[oa]|Configurad[oa]|Documentad[oa]|Preparad[oa]|Cerrad[oa]|Absorbid[oa]|Done|En curso|Activa|En progreso|In progress|Vista previa|Pendiente|En espera|Propuesta|Planificada|Todo|Cancelad[oa]|Sustituid[oa]|Reemplazad[oa]|Fuera de alcance)\b/i;

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith('|') || !line.endsWith('|')) {
        if (line && /^#{1,6}\s/.test(line)) {
          currentStatusColIndex = -1;
          currentOwnerColIndex = -1;
          currentTableColCount = 0;
        }
        continue;
      }
      const cells = line.split('|').slice(1, -1).map((c) => c.trim());
      if (cells.length < 3) continue;

      const firstCell = cells[0].replace(/\*\*/g, '').trim();
      if (/^(id|tarea|proyecto|estado|componente|etapa)$/i.test(firstCell)) {
        currentStatusColIndex = cells.findIndex((c) => /estado|status|dependencia/i.test(c));
        currentOwnerColIndex = cells.findIndex((c) => /ejecutor|agente|responsable|owner|assignee/i.test(c));
        currentTableColCount = cells.length;
        continue;
      }
      if (!firstCell || /^[-:]+$/.test(firstCell)) {
        continue;
      }
      if (!/^([A-Z]{2,6}-\d+[A-Z0-9.\s/,-]*|PENDIENTE|001|WT-\d+.*)$/i.test(firstCell)) {
        continue;
      }

      if (currentTableColCount > 0 && cells.length !== currentTableColCount) {
        currentStatusColIndex = -1;
        currentOwnerColIndex = -1;
        currentTableColCount = 0;
      }

      const id = firstCell;
      const fullRow = cells.join(' | ');
      const ownerCell =
        currentOwnerColIndex >= 0 && currentOwnerColIndex < cells.length
          ? cells[currentOwnerColIndex].replace(/\*\*/g, '').trim()
          : '';

      let agent = 'Sin asignar';
      if (/Mixto/i.test(ownerCell || fullRow)) {
        agent = 'Mixto';
      } else {
        const matchedAgents = agents.filter((ag) => {
          const target = ownerCell || fullRow;
          return (
            new RegExp(`\\b${escapeRegex(ag.label)}\\b`, 'i').test(target) ||
            new RegExp(`\\b${escapeRegex(ag.id)}\\b`, 'i').test(target)
          );
        });
        if (matchedAgents.length > 1) {
          agent = 'Mixto';
        } else if (matchedAgents.length === 1) {
          agent = matchedAgents[0].label;
        } else if (ownerCell && !/^[-—]+$/.test(ownerCell)) {
          agent = ownerCell;
        }
      }

      let statusCell = '';
      if (currentStatusColIndex >= 0 && currentStatusColIndex < cells.length) {
        statusCell = cells[currentStatusColIndex];
      } else {
        const inferredCell = cells
          .slice(2)
          .find((c) => explicitStatusCellRe.test(c.replace(/\*\*/g, '').trim()));
        statusCell = inferredCell || '';
      }

      const statusTarget = statusCell || fullRow;
      const cleanStatusTarget = statusTarget.replace(/\*\*/g, '').trim();

      let status = 'pendiente';
      if (/Cancelad[oa]|Fuera de alcance|Sustituid[oa]|Reemplazad[oa]/i.test(cleanStatusTarget)) {
        status = 'cancelada';
      } else if (/^Pendiente\b/i.test(cleanStatusTarget)) {
        status = 'pendiente';
      } else if (
        /Completad[oa]|Verificad[oa]|Entregad[oa]|Configurad[oa]|Documentad[oa]|Preparad[oa]|Cerrad[oa]|Absorbid[oa]|Done/i.test(
          cleanStatusTarget
        ) &&
        (statusCell
          ? !/^(Propuesta|En espera)\b/i.test(cleanStatusTarget)
          : !/Propuesta|En espera/i.test(cleanStatusTarget))
      ) {
        status = 'completada';
      } else if (/En curso|Activa|En progreso|In progress|Asignado\s*\/\s*Listo|Vista previa/i.test(cleanStatusTarget)) {
        status = 'en_curso';
      } else if (/En espera|Pendiente|Propuesta|Planificada|Todo/i.test(cleanStatusTarget)) {
        status = 'pendiente';
      }

      const description = cells[1] ? cells[1].replace(/\*\*/g, '').trim() : '';
      const rawStatusText =
        statusCell ||
        cells[cells.length - 1] ||
        cells[2] ||
        '';

      const existing = tasksMap.get(id);
      if (!existing || defaultSource === 'plan') {
        tasksMap.set(id, {
          id,
          description: description || existing?.description || id,
          agent: agent !== 'Sin asignar' ? agent : existing?.agent || 'Sin asignar',
          status,
          rawStatus: rawStatusText.replace(/\*\*/g, '').trim()
        });
      }
    }
  };

  parseTableLines(coordText, 'coord');
  parseTableLines(planText, 'plan');

  return Array.from(tasksMap.values());
}
