import { existsSync, mkdirSync, writeFileSync, chmodSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const MODULE_PATH = fileURLToPath(import.meta.url);
const DEFAULT_APP_ROOT = resolve(dirname(MODULE_PATH), '..');

function shellSingleQuote(str) {
  return `'${String(str).replace(/'/g, "'\\''")}'`;
}

export function resolveDesktopDir(platform = process.platform, env = process.env) {
  if (platform === 'linux' && env.XDG_DESKTOP_DIR) {
    return resolve(env.XDG_DESKTOP_DIR);
  }
  return join(homedir(), 'Desktop');
}

export function buildShortcutPlan({
  platform = process.platform,
  appRoot = DEFAULT_APP_ROOT,
  desktopDir = resolveDesktopDir(platform),
  title = 'GitBranches',
  port = 4320
} = {}) {
  const cleanTitle = String(title || 'GitBranches').replace(/[<>:"/\\|?*]+/g, '').trim() || 'GitBranches';
  const cleanPort = Number.isInteger(port) && port > 0 ? port : 4320;
  const resolvedAppRoot = resolve(appRoot);
  const resolvedDesktop = resolve(desktopDir);

  if (platform === 'win32') {
    return {
      kind: 'windows_lnk',
      shortcutPath: join(resolvedDesktop, `${cleanTitle}.lnk`),
      scriptPath: join(resolvedAppRoot, 'scripts', 'crear-acceso-escritorio.ps1'),
      appRoot: resolvedAppRoot,
      desktopDir: resolvedDesktop,
      title: cleanTitle,
      port: cleanPort
    };
  }

  if (platform === 'darwin') {
    const commandScript = [
      '#!/bin/bash',
      `cd ${shellSingleQuote(resolvedAppRoot)} || exit 1`,
      `node src/index.mjs --serve --open --port ${cleanPort}`,
      ''
    ].join('\n');

    return {
      kind: 'macos_command',
      shortcutPath: join(resolvedDesktop, `${cleanTitle}.command`),
      content: commandScript,
      appRoot: resolvedAppRoot,
      desktopDir: resolvedDesktop,
      title: cleanTitle,
      port: cleanPort
    };
  }

  const slug = cleanTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'gitbranches';
  const posixAppRoot = resolvedAppRoot.replace(/\\/g, '/').replace(/\/+$/, '');
  const desktopEntry = [
    '[Desktop Entry]',
    'Version=1.0',
    'Type=Application',
    `Name=${cleanTitle}`,
    'Comment=Dashboard local de repositorios y ramas Git (DAG + Carriles)',
    `Path=${posixAppRoot}`,
    `Exec=node "${posixAppRoot}/src/index.mjs" --serve --open --port ${cleanPort}`,
    'Terminal=false',
    'Categories=Development;RevisionControl;',
    ''
  ].join('\n');

  return {
    kind: 'linux_desktop',
    shortcutPath: join(resolvedDesktop, `${slug}.desktop`),
    content: desktopEntry,
    appRoot: resolvedAppRoot,
    desktopDir: resolvedDesktop,
    title: cleanTitle,
    port: cleanPort
  };
}

export function createDesktopShortcut(options = {}) {
  const plan = buildShortcutPlan(options);
  mkdirSync(plan.desktopDir, { recursive: true });

  if (plan.kind === 'windows_lnk') {
    if (!existsSync(plan.scriptPath)) {
      throw new Error(`No se encontró el script de Windows: ${plan.scriptPath}`);
    }
    execFileSync(
      'powershell',
      [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        plan.scriptPath,
        '-AppRoot',
        plan.appRoot,
        '-DesktopPath',
        plan.desktopDir,
        '-Title',
        plan.title
      ],
      { stdio: 'inherit' }
    );
    return plan;
  }

  writeFileSync(plan.shortcutPath, plan.content, 'utf8');
  try {
    chmodSync(plan.shortcutPath, 0o755);
  } catch {
    // chmod best-effort en sistemas de archivos sin bits POSIX
  }
  return plan;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(MODULE_PATH);
if (isMain) {
  const args = process.argv.slice(2);
  const titleIdx = args.indexOf('--title');
  const portIdx = args.indexOf('--port');
  const desktopIdx = args.indexOf('--desktop');

  const title = titleIdx !== -1 && args[titleIdx + 1] ? args[titleIdx + 1] : 'GitBranches';
  const port = portIdx !== -1 ? parseInt(args[portIdx + 1], 10) || 4320 : 4320;
  const desktopDir = desktopIdx !== -1 && args[desktopIdx + 1] ? resolve(args[desktopIdx + 1]) : undefined;

  try {
    const result = createDesktopShortcut({ title, port, desktopDir });
    console.log(`[OK] Acceso directo (${result.kind}) creado en: ${result.shortcutPath}`);
  } catch (err) {
    console.error('[ERR] No se pudo crear el acceso directo:', err.message);
    process.exit(1);
  }
}
