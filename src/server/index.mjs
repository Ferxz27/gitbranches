import http from 'node:http';
import { existsSync, mkdirSync, writeFileSync, watch } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import {
  DEFAULT_PROJECTS_ROOT,
  DEFAULT_CONFIG_PATH,
  loadConfig,
  addRootPath,
  removeRootPath,
  setActiveRoot,
  validateDirectoryPath
} from '../config.mjs';
import {
  collectPortfolioData,
  collectPortfolioDataAsync,
  hasStaleWebProbes
} from '../progress/evaluator.mjs';
import { readLatestRundownSnapshot } from '../progress/rundown-reader.mjs';
import { renderDashboardHtml } from '../ui/render-html.mjs';

const MAX_BODY_BYTES = 16 * 1024;
const LOCAL_HOSTNAMES = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);

export function buildOpenBrowserCommand(url, platform = process.platform) {
  if (platform === 'win32') {
    return { command: 'cmd', args: ['/c', 'start', '', url] };
  }
  if (platform === 'darwin') {
    return { command: 'open', args: [url] };
  }
  return { command: 'xdg-open', args: [url] };
}

function openUrlInBrowser(url) {
  try {
    const { command, args } = buildOpenBrowserCommand(url);
    spawn(command, args, { detached: true, stdio: 'ignore' }).unref();
  } catch {
    // apertura de navegador best-effort
  }
}

export function isAllowedLocalRequest(req, { requireLocalOrigin = false } = {}) {
  const hostHeader = String(req.headers?.host || '').trim();
  if (hostHeader) {
    try {
      const hostUrl = new URL(`http://${hostHeader}`);
      if (!LOCAL_HOSTNAMES.has(hostUrl.hostname.toLowerCase())) {
        return false;
      }
    } catch {
      return false;
    }
  }

  const originHeader = String(req.headers?.origin || '').trim();
  if (originHeader) {
    try {
      const originUrl = new URL(originHeader);
      if (!LOCAL_HOSTNAMES.has(originUrl.hostname.toLowerCase())) {
        return false;
      }
    } catch {
      return false;
    }
  } else if (requireLocalOrigin && req.headers?.['sec-fetch-site']) {
    const fetchSite = String(req.headers['sec-fetch-site']).toLowerCase();
    if (fetchSite !== 'same-origin' && fetchSite !== 'same-site' && fetchSite !== 'none') {
      return false;
    }
  }

  return true;
}

function readJsonBody(req) {
  return new Promise((resolveBody, rejectBody) => {
    let raw = '';
    let byteLen = 0;
    req.on('data', (chunk) => {
      byteLen += chunk.length;
      if (byteLen > MAX_BODY_BYTES) {
        rejectBody(new Error('El cuerpo de la solicitud excede el límite permitido.'));
        req.destroy();
        return;
      }
      raw += chunk.toString('utf8');
    });
    req.on('end', () => {
      if (!raw.trim()) return resolveBody({});
      try {
        resolveBody(JSON.parse(raw));
      } catch {
        rejectBody(new Error('JSON inválido en la solicitud.'));
      }
    });
    req.on('error', rejectBody);
  });
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(payload));
}

export function writeDashboardArtifacts(rootPath = DEFAULT_PROJECTS_ROOT, customOutDir = null, uiOptions = {}) {
  const portfolio = collectPortfolioData(rootPath, {
    agents: uiOptions.agents,
    workspaceLabel: uiOptions.workspaceLabel
  });
  const outDir = customOutDir ? resolve(customOutDir) : join(resolve(rootPath), 'dist');
  mkdirSync(outDir, { recursive: true });

  const htmlPath = join(outDir, 'dashboard-cartera.html');
  const jsonPath = join(outDir, 'dashboard-cartera.json');

  writeFileSync(htmlPath, renderDashboardHtml(portfolio, uiOptions), 'utf8');
  writeFileSync(jsonPath, JSON.stringify(portfolio, null, 2), 'utf8');

  return { htmlPath, jsonPath, portfolio };
}

export async function writeDashboardArtifactsAsync(
  rootPath = DEFAULT_PROJECTS_ROOT,
  customOutDir = null,
  options = {}
) {
  const portfolio = await collectPortfolioDataAsync(rootPath, {
    ...options,
    agents: options.agents ?? options.uiOptions?.agents,
    workspaceLabel: options.workspaceLabel ?? options.uiOptions?.workspaceLabel
  });
  const outDir = customOutDir ? resolve(customOutDir) : join(resolve(rootPath), 'dist');
  mkdirSync(outDir, { recursive: true });

  const htmlPath = join(outDir, 'dashboard-cartera.html');
  const jsonPath = join(outDir, 'dashboard-cartera.json');

  writeFileSync(htmlPath, renderDashboardHtml(portfolio, options.uiOptions || {}), 'utf8');
  writeFileSync(jsonPath, JSON.stringify(portfolio, null, 2), 'utf8');

  return { htmlPath, jsonPath, portfolio };
}

export function startDashboardWatchServer({
  rootPath = null,
  configPath = DEFAULT_CONFIG_PATH,
  port = 4320,
  openBrowser = false,
  watchFiles = true,
  enableHttpProbes = false,
  artifactOutDir = null,
  reuseIfRunning = false,
  probeRevalidateIntervalMs = 15 * 60 * 1000,
  probeCooldownMs = 15 * 1000
} = {}) {
  let config = loadConfig(configPath, rootPath || DEFAULT_PROJECTS_ROOT);
  let activeRoot = rootPath ? resolve(rootPath) : config.activeRoot;

  if (!existsSync(activeRoot)) {
    if (rootPath) {
      throw new Error(`La carpeta raíz inicial no existe: ${activeRoot}`);
    }
    activeRoot = resolve(DEFAULT_PROJECTS_ROOT);
    if (!existsSync(activeRoot)) {
      throw new Error(`La carpeta raíz inicial no existe: ${activeRoot}`);
    }
  }

  const sseClients = new Set();
  const watchers = [];
  const probeInFlightByRoot = new Map();
  const lastProbeTriggerByRoot = new Map();
  let debounceTimer = null;
  let closed = false;

  const getUiMeta = () => ({
    roots: config.roots,
    activeRoot,
    agents: config.agents,
    workspaceLabel: config.workspaceLabel,
    rundown: readLatestRundownSnapshot(config.rundown)
  });

  const buildSnapshot = (targetRoot = activeRoot) => {
    const portfolio = collectPortfolioData(targetRoot, {
      agents: config.agents,
      workspaceLabel: config.workspaceLabel
    });
    return {
      ...portfolio,
      ...getUiMeta()
    };
  };

  let currentSnapshot = buildSnapshot(activeRoot);

  const broadcastUpdate = () => {
    for (const res of sseClients) {
      try {
        res.write('data: updated\n\n');
      } catch {
        sseClients.delete(res);
      }
    }
  };

  const triggerBackgroundProbeIfNeeded = (snapshot, targetRoot = activeRoot, { force = false } = {}) => {
    if (!enableHttpProbes || closed) return false;
    const resolvedTarget = resolve(targetRoot);
    const rootKey = resolvedTarget.toLowerCase();
    if (probeInFlightByRoot.get(rootKey)) return false;

    const now = Date.now();
    const lastTrigger = lastProbeTriggerByRoot.get(rootKey) || 0;
    if (!force && now - lastTrigger < probeCooldownMs) return false;
    if (!force && !hasStaleWebProbes(snapshot, probeRevalidateIntervalMs)) return false;

    probeInFlightByRoot.set(rootKey, true);
    lastProbeTriggerByRoot.set(rootKey, now);

    collectPortfolioDataAsync(resolvedTarget, {
      runHttpProbes: true,
      agents: config.agents,
      workspaceLabel: config.workspaceLabel
    })
      .then((probed) => {
        if (closed) return;
        if (resolve(activeRoot).toLowerCase() === rootKey) {
          currentSnapshot = { ...probed, ...getUiMeta() };
          broadcastUpdate();
        }
      })
      .catch(() => {})
      .finally(() => {
        probeInFlightByRoot.delete(rootKey);
      });

    return true;
  };

  const isIgnoredWatchPath = (filename) => {
    if (!filename) return true;
    const norm = String(filename).replace(/\\/g, '/').toLowerCase();
    return (
      norm.includes('node_modules/') ||
      norm.includes('/dist/') ||
      norm.startsWith('dist/') ||
      norm.endsWith('.probe-cache.json') ||
      norm.endsWith('.tmp')
    );
  };

  const attachWatchers = () => {
    while (watchers.length > 0) {
      try {
        watchers.pop().close();
      } catch {
        // ignorar
      }
    }
    if (!watchFiles || !existsSync(activeRoot)) return;
    try {
      const w = watch(activeRoot, { recursive: false, persistent: false }, (_evt, filename) => {
        if (isIgnoredWatchPath(filename)) return;
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          try {
            currentSnapshot = buildSnapshot(activeRoot);
            broadcastUpdate();
          } catch {
            // ignorar cambio transitorio
          }
        }, 500);
      });
      watchers.push(w);
    } catch {
      // watcher best-effort
    }
  };

  attachWatchers();

  const server = http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = reqUrl.pathname;
    const isMutableMethod = req.method === 'POST' || req.method === 'DELETE' || req.method === 'PUT' || req.method === 'PATCH';

    if (!isAllowedLocalRequest(req, { requireLocalOrigin: isMutableMethod })) {
      sendJson(res, 403, { error: 'Origen o Host no autorizado para el servidor local.' });
      return;
    }

    try {
      if (pathname === '/favicon.ico' && req.method === 'GET') {
        res.writeHead(204);
        res.end();
        return;
      }

      if (pathname === '/api/events' && req.method === 'GET') {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive'
        });
        res.write('data: connected\n\n');
        sseClients.add(res);
        req.on('close', () => sseClients.delete(res));
        return;
      }

      if (pathname === '/api/roots' && req.method === 'GET') {
        config = loadConfig(configPath, activeRoot);
        sendJson(res, 200, { activeRoot, roots: config.roots });
        return;
      }

      if (pathname === '/api/roots' && req.method === 'POST') {
        const body = await readJsonBody(req);
        try {
          config = addRootPath(configPath, {
            path: body.path,
            label: body.label,
            fallbackRoot: activeRoot
          });
          const resolvedAdded = validateDirectoryPath(body.path);
          activeRoot = resolvedAdded;
          config = setActiveRoot(configPath, activeRoot);
          currentSnapshot = buildSnapshot(activeRoot);
          attachWatchers();
          triggerBackgroundProbeIfNeeded(currentSnapshot, activeRoot);
          broadcastUpdate();
          sendJson(res, 201, { activeRoot, addedPath: resolvedAdded, roots: config.roots });
        } catch (err) {
          sendJson(res, 400, { error: err.message });
        }
        return;
      }

      if (pathname === '/api/roots' && req.method === 'DELETE') {
        const rootId = reqUrl.searchParams.get('id') || '';
        try {
          config = removeRootPath(configPath, rootId);
          activeRoot = config.activeRoot;
          currentSnapshot = buildSnapshot(activeRoot);
          attachWatchers();
          broadcastUpdate();
          sendJson(res, 200, { activeRoot, roots: config.roots });
        } catch (err) {
          sendJson(res, 400, { error: err.message });
        }
        return;
      }

      if (pathname === '/api/portfolio' && req.method === 'GET') {
        const requestedRoot = reqUrl.searchParams.get('root');
        if (requestedRoot) {
          try {
            const validRoot = validateDirectoryPath(requestedRoot);
            activeRoot = validRoot;
            attachWatchers();
          } catch (err) {
            sendJson(res, 400, { error: err.message });
            return;
          }
        }
        config = loadConfig(configPath, activeRoot);
        currentSnapshot = buildSnapshot(activeRoot);
        triggerBackgroundProbeIfNeeded(currentSnapshot, activeRoot);
        sendJson(res, 200, currentSnapshot);
        return;
      }

      if (pathname === '/api/probe' && req.method === 'POST') {
        const requestedRoot = reqUrl.searchParams.get('root');
        const probeRoot = requestedRoot ? validateDirectoryPath(requestedRoot) : activeRoot;
        config = loadConfig(configPath, activeRoot);
        lastProbeTriggerByRoot.set(resolve(probeRoot).toLowerCase(), Date.now());
        const freshPortfolio = await collectPortfolioDataAsync(probeRoot, {
          runHttpProbes: true,
          agents: config.agents,
          workspaceLabel: config.workspaceLabel
        });
        const enriched = { ...freshPortfolio, ...getUiMeta() };
        if (probeRoot.toLowerCase() === activeRoot.toLowerCase()) {
          currentSnapshot = enriched;
          broadcastUpdate();
        }
        sendJson(res, 200, { probed: true, portfolio: enriched });
        return;
      }

      if (pathname === '/' && req.method === 'GET') {
        config = loadConfig(configPath, activeRoot);
        currentSnapshot = buildSnapshot(activeRoot);
        triggerBackgroundProbeIfNeeded(currentSnapshot, activeRoot);
        const html = renderDashboardHtml(currentSnapshot, getUiMeta());
        if (artifactOutDir) {
          try {
            mkdirSync(resolve(artifactOutDir), { recursive: true });
            writeFileSync(join(resolve(artifactOutDir), 'dashboard-cartera.html'), html, 'utf8');
          } catch {
            // best-effort
          }
        }
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store'
        });
        res.end(html);
        return;
      }

      sendJson(res, 404, { error: 'Ruta no encontrada.' });
    } catch (err) {
      sendJson(res, 500, { error: err?.message || 'Error interno del servidor.' });
    }
  });

  return new Promise((resolveStart, rejectStart) => {
    server.on('error', (err) => {
      if (err?.code === 'EADDRINUSE') {
        while (watchers.length > 0) {
          try {
            watchers.pop().close();
          } catch {
            // ignorar
          }
        }
        if (reuseIfRunning) {
          const existingUrl = `http://127.0.0.1:${port}`;
          if (openBrowser) {
            openUrlInBrowser(existingUrl);
          }
          resolveStart({
            server: null,
            port,
            url: existingUrl,
            reused: true,
            close: async () => {}
          });
          return;
        }
        rejectStart(new Error(`El puerto ${port} ya está en uso en 127.0.0.1.`));
        return;
      }
      rejectStart(err);
    });

    server.listen(port, '127.0.0.1', () => {
      const addr = server.address();
      const boundPort = typeof addr === 'object' && addr ? addr.port : port;
      const targetUrl = `http://127.0.0.1:${boundPort}`;

      if (openBrowser) {
        openUrlInBrowser(targetUrl);
      }

      if (enableHttpProbes) {
        triggerBackgroundProbeIfNeeded(currentSnapshot, activeRoot, { force: true });
      }

      const close = () =>
        new Promise((resClose) => {
          closed = true;
          clearTimeout(debounceTimer);
          for (const client of sseClients) {
            try {
              client.end();
            } catch {
              // ignorar
            }
          }
          sseClients.clear();
          while (watchers.length > 0) {
            try {
              watchers.pop().close();
            } catch {
              // ignorar
            }
          }
          server.close(() => resClose());
        });

      resolveStart({ server, port: boundPort, url: targetUrl, close });
    });
  });
}
