import http from 'node:http';
import https from 'node:https';
import { existsSync, readFileSync, writeFileSync, statSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const DEFAULT_PROBE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const DEPLOYED_WITNESS_STATUS_RE = /^(success|deployed|active|live|verified|published|ok)$/i;
const COMMIT_HASH_RE = /^[0-9a-f]{6,40}$/i;
const MAX_META_BYTES = 64 * 1024;

function httpRequest(rawUrl, { method = 'HEAD', timeoutMs = 4000, followRedirects = true, headers = {}, maxRedirects = 3 } = {}) {
  return new Promise((resolveReq, rejectReq) => {
    let parsed;
    try {
      parsed = new URL(rawUrl);
    } catch (err) {
      rejectReq(err);
      return;
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      rejectReq(new Error('Protocolo no permitido'));
      return;
    }

    const client = parsed.protocol === 'https:' ? https : http;
    const req = client.request(
      parsed,
      {
        method,
        headers,
        timeout: timeoutMs,
        autoSelectFamily: true,
        autoSelectFamilyAttemptTimeout: 300
      },
      (res) => {
        const status = res.statusCode || 0;
        const loc = res.headers?.location;
        if (followRedirects && maxRedirects > 0 && loc && status >= 300 && status < 400) {
          res.resume();
          try {
            const nextUrl = new URL(loc, parsed).href;
            httpRequest(nextUrl, {
              method,
              timeoutMs,
              followRedirects,
              headers,
              maxRedirects: maxRedirects - 1
            })
              .then(resolveReq)
              .catch(rejectReq);
          } catch (err) {
            rejectReq(err);
          }
          return;
        }

        if (method === 'HEAD') {
          res.resume();
          resolveReq({ status, headers: res.headers || {}, body: '' });
          return;
        }

        let body = '';
        let bytes = 0;
        res.on('data', (chunk) => {
          bytes += chunk.length;
          if (bytes <= MAX_META_BYTES) {
            body += chunk.toString('utf8');
          }
        });
        res.on('end', () => {
          resolveReq({ status, headers: res.headers || {}, body });
        });
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error('Timeout de solicitud HTTP'));
    });
    req.on('error', rejectReq);
    req.end();
  });
}

export function isSafeHttpUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function normalizeUrlKey(rawUrl) {
  return String(rawUrl || '').trim().replace(/\/+$/, '').toLowerCase();
}

export function commitsMatch(commitA, commitB) {
  const a = String(commitA || '').trim().toLowerCase();
  const b = String(commitB || '').trim().toLowerCase();
  if (a.length < 6 || b.length < 6) return false;
  return a.startsWith(b) || b.startsWith(a);
}

export function readProbeCache(rootPath) {
  const cachePath = join(resolve(rootPath), 'dist', '.probe-cache.json');
  if (!existsSync(cachePath)) return {};
  try {
    return JSON.parse(readFileSync(cachePath, 'utf8')) || {};
  } catch {
    return {};
  }
}

export function writeProbeCache(rootPath, nextEntries) {
  try {
    const distDir = join(resolve(rootPath), 'dist');
    mkdirSync(distDir, { recursive: true });
    const cachePath = join(distDir, '.probe-cache.json');
    const prev = readProbeCache(rootPath);
    const merged = { ...prev, ...nextEntries };
    writeFileSync(cachePath, JSON.stringify(merged, null, 2), 'utf8');
  } catch {
    // Cache best-effort
  }
}

export function parseWranglerPagesContract(wranglerText) {
  if (!wranglerText || typeof wranglerText !== 'string') return null;
  let name = null;
  let outputDir = null;

  const trimmed = wranglerText.trim();
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (typeof parsed?.name === 'string') name = parsed.name.trim();
      if (typeof parsed?.pages_build_output_dir === 'string') outputDir = parsed.pages_build_output_dir.trim();
    } catch {
      return null;
    }
  } else {
    const nameMatch = wranglerText.match(/^\s*name\s*=\s*["']([^"']+)["']/m);
    const outMatch = wranglerText.match(/^\s*pages_build_output_dir\s*=\s*["']([^"']+)["']/m);
    if (nameMatch) name = nameMatch[1].trim();
    if (outMatch) outputDir = outMatch[1].trim();
  }

  if (!name || !outputDir) return null;
  const cleanDir = outputDir.replace(/^\.?\//, '').replace(/\/+$/, '');
  return {
    type: 'web',
    provider: 'Cloudflare Pages',
    projectName: name,
    url: `https://${name}.pages.dev`,
    bundleFile: cleanDir ? `${cleanDir}/index.html` : 'dist/index.html',
    expectedStatus: 200,
    witnessFile: '.deployment.json'
  };
}

/**
 * Extrae nombres de proyectos desplegados con `wrangler pages deploy ... --project-name=...`
 * desde workflows CI/CD (ej. .github/workflows/deploy.yml) para descubrir sitios público + admin.
 */
export function parseWorkflowPagesSites(workflowText) {
  if (!workflowText || typeof workflowText !== 'string') return [];
  const joined = workflowText.replace(/\\\r?\n/g, ' ');
  const sites = [];
  const seenNames = new Set();

  for (const rawLine of joined.split(/\r?\n/)) {
    if (!/\bpages\s+deploy\b/i.test(rawLine)) continue;
    const match = rawLine.match(/--project-name(?:=|\s+)["']?([a-z0-9][a-z0-9-_]{1,62})["']?/i);
    if (!match) continue;
    const projectName = match[1].trim().toLowerCase();
    if (!projectName || seenNames.has(projectName)) continue;
    seenNames.add(projectName);

    const isAdmin = /(?:^|[-_])admin$/i.test(projectName);
    sites.push({
      role: isAdmin ? 'admin' : 'public',
      label: isAdmin ? 'Admin (Access)' : 'Público',
      projectName,
      url: `https://${projectName}.pages.dev`,
      expectedStatuses: isAdmin ? [200, 302, 401, 403] : [200]
    });
  }

  return sites;
}

function normalizeSiteEntry(entry, fallbackExpectedStatus = 200) {
  if (!entry || !isSafeHttpUrl(entry.url)) return null;
  const role = String(entry.role || 'public').trim().toLowerCase() || 'public';
  const isAdmin = role === 'admin';
  const defaultStatuses = isAdmin ? [200, 302, 401, 403] : [fallbackExpectedStatus || 200];
  const rawStatuses = Array.isArray(entry.expectedStatuses)
    ? entry.expectedStatuses.filter((n) => Number.isInteger(n) && n >= 100 && n <= 599)
    : Number.isInteger(entry.expectedStatus)
      ? [entry.expectedStatus]
      : defaultStatuses;

  return {
    role,
    label: String(entry.label || (isAdmin ? 'Admin (Access)' : 'Público')).trim(),
    url: entry.url.trim(),
    expectedStatuses: rawStatuses.length > 0 ? rawStatuses : defaultStatuses
  };
}

export function resolveDeploymentContract(folder, proyectoJson, carteraEntry = null, extras = {}) {
  const {
    wranglerText = '',
    workflowText = '',
    witnessData = null,
    profileDeployment = null
  } = extras || {};
  const wranglerPages = parseWranglerPagesContract(wranglerText);
  const workflowSites = parseWorkflowPagesSites(workflowText);

  let baseContract =
    proyectoJson?.deployment ||
    carteraEntry?.deployment ||
    profileDeployment ||
    null;

  if (baseContract && profileDeployment && baseContract !== profileDeployment && baseContract.type !== 'none') {
    baseContract = {
      ...baseContract,
      ...(baseContract.url ? {} : profileDeployment.url ? { url: profileDeployment.url } : {}),
      ...(baseContract.sites ? {} : Array.isArray(profileDeployment.sites) ? { sites: profileDeployment.sites } : {}),
      ...(baseContract.metaPath ? {} : profileDeployment.metaPath ? { metaPath: profileDeployment.metaPath } : {}),
      ...(typeof baseContract.verifyCommit === 'boolean'
        ? {}
        : typeof profileDeployment.verifyCommit === 'boolean'
          ? { verifyCommit: profileDeployment.verifyCommit }
          : {})
    };
  }

  // Auto-detección genérica de Cloudflare Pages vía wrangler.toml/json cuando no hay URL pública declarada
  if (wranglerPages) {
    if (!baseContract || baseContract.type === 'none' || !baseContract.url) {
      baseContract = {
        ...(baseContract && baseContract.type !== 'none' ? baseContract : {}),
        type: 'web',
        provider: wranglerPages.provider,
        url: wranglerPages.url,
        bundleFile: baseContract?.bundleFile || wranglerPages.bundleFile,
        expectedStatus: baseContract?.expectedStatus || 200,
        witnessFile: baseContract?.witnessFile || '.deployment.json'
      };
    }
  }

  // Fallback genérico si existe .deployment.json con URL pública y estado exitoso aunque proyecto.json no tenga contrato
  if (
    (!baseContract || baseContract.type === 'none') &&
    witnessData &&
    DEPLOYED_WITNESS_STATUS_RE.test(String(witnessData.status || ''))
  ) {
    if (isSafeHttpUrl(witnessData.url)) {
      baseContract = {
        type: 'web',
        provider: witnessData.provider || 'Producción',
        url: witnessData.url,
        expectedStatus: 200,
        witnessFile: '.deployment.json'
      };
    }
  }

  // Fallback desde workflow si no hubo wrangler ni contrato previo
  if ((!baseContract || baseContract.type === 'none') && workflowSites.length > 0) {
    const firstPublic = workflowSites.find((s) => s.role === 'public') || workflowSites[0];
    baseContract = {
      type: 'web',
      provider: 'Cloudflare Pages',
      url: firstPublic.url,
      expectedStatus: 200,
      witnessFile: '.deployment.json'
    };
  }

  if (baseContract && baseContract.type === 'web') {
    const expectedStatus = baseContract.expectedStatus || 200;
    const normalizedSites = [];
    const seenUrls = new Set();
    const seenRoles = new Set();

    const addSiteIfNew = (siteObj, { requireUniqueRole = false } = {}) => {
      const norm = normalizeSiteEntry(siteObj, expectedStatus);
      if (!norm) return;
      const key = normalizeUrlKey(norm.url);
      if (seenUrls.has(key)) return;
      if (requireUniqueRole && seenRoles.has(norm.role)) return;
      seenUrls.add(key);
      seenRoles.add(norm.role);
      normalizedSites.push(norm);
    };

    if (Array.isArray(baseContract.sites)) {
      for (const s of baseContract.sites) {
        addSiteIfNew(s);
      }
    }

    if (isSafeHttpUrl(baseContract.url)) {
      const primaryKey = normalizeUrlKey(baseContract.url);
      if (!seenUrls.has(primaryKey)) {
        seenUrls.add(primaryKey);
        seenRoles.add('public');
        normalizedSites.unshift({
          role: 'public',
          label: 'Público',
          url: baseContract.url.trim(),
          expectedStatuses: [expectedStatus]
        });
      }
    }

    if (isSafeHttpUrl(witnessData?.adminUrl)) {
      addSiteIfNew(
        {
          role: 'admin',
          label: 'Admin (Access)',
          url: witnessData.adminUrl,
          expectedStatuses: [200, 302, 401, 403]
        },
        { requireUniqueRole: true }
      );
    }

    for (const wfSite of workflowSites) {
      addSiteIfNew(wfSite, { requireUniqueRole: true });
    }

    const primaryUrl = isSafeHttpUrl(baseContract.url)
      ? baseContract.url.trim()
      : normalizedSites[0]?.url || null;

    return {
      ...baseContract,
      url: primaryUrl,
      ...(normalizedSites.length > 0 ? { sites: normalizedSites } : {})
    };
  }

  return baseContract;
}

function buildLiveWebStateLabel({ url, status, hasPostDeployCommits, deployedCommit }) {
  const base = `Desplegado y Operativo en Producción (${url}) · HTTP ${status} OK`;
  if (hasPostDeployCommits) {
    const shortCommit = deployedCommit ? String(deployedCommit).slice(0, 7) : 'anterior';
    return `${base} · Cambios locales posteriores a ${shortCommit}`;
  }
  return base;
}

/**
 * Estrategia B: Sonda de Verificación de Despliegue Offline-First
 */
export function verifyProjectDeploymentSync({
  projectPath,
  deploymentContract,
  rootCommit = null,
  extraPaths = [],
  cachedProbe = null,
  probeCacheTtlMs = DEFAULT_PROBE_CACHE_TTL_MS
}) {
  if (!deploymentContract || deploymentContract.type === 'none') {
    return {
      verified: false,
      type: 'none',
      stateLabel: 'Sin contrato de despliegue definido en proyecto.json'
    };
  }

  const {
    type,
    url,
    witnessFile = '.deployment.json',
    targetPath,
    bundleFile,
    verifyCommit = false
  } = deploymentContract;

  let witnessData = null;
  const searchRoots = [
    { role: 'main', path: projectPath },
    ...extraPaths.filter((item) => item?.path && resolve(item.path) !== resolve(projectPath))
  ];
  for (const rootCand of searchRoots) {
    const witnessPath = join(rootCand.path, witnessFile);
    if (existsSync(witnessPath)) {
      try {
        witnessData = JSON.parse(readFileSync(witnessPath, 'utf8'));
        break;
      } catch {
        witnessData = null;
      }
    }
  }

  const hasSuccessWitness = Boolean(
    witnessData && DEPLOYED_WITNESS_STATUS_RE.test(String(witnessData.status || '').trim())
  );

  const witnessCommit = witnessData?.deployedCommit || null;
  const commitMatchesWitness =
    !verifyCommit ||
    !rootCommit ||
    !witnessCommit ||
    commitsMatch(rootCommit, witnessCommit);

  const hasPostDeployCommits = Boolean(hasSuccessWitness && !commitMatchesWitness);

  const cachedProbeMatchesUrl = Boolean(
    cachedProbe?.verified === true &&
    (!url || !cachedProbe.url || normalizeUrlKey(cachedProbe.url) === normalizeUrlKey(url))
  );
  const cachedCheckedMs = Date.parse(cachedProbe?.checkedAt || '');
  const isCachedProbeFresh = Boolean(
    cachedProbeMatchesUrl &&
    !Number.isNaN(cachedCheckedMs) &&
    Date.now() - cachedCheckedMs <= probeCacheTtlMs
  );
  const isCachedProbeStale = Boolean(cachedProbeMatchesUrl && !isCachedProbeFresh);

  if (type === 'web') {
    if (cachedProbeMatchesUrl) {
      const effectiveCommit = cachedProbe.remoteCommit || witnessCommit || cachedProbe.deployedCommit || null;
      const cachedHasDrift = Boolean(
        rootCommit && effectiveCommit && !commitsMatch(rootCommit, effectiveCommit)
      );
      const effectiveDrift = effectiveCommit ? cachedHasDrift : Boolean(cachedProbe.hasPostDeployCommits || hasPostDeployCommits);
      const commitParity = effectiveCommit && rootCommit
        ? (commitsMatch(rootCommit, effectiveCommit) ? 'matched' : 'behind')
        : (cachedProbe.commitParity || 'unknown');
      const liveStatus = cachedProbe.liveStatus || 200;
      const effectiveUrl = cachedProbe.url || url;

      return {
        ...cachedProbe,
        type: 'web',
        cached: true,
        staleCache: isCachedProbeStale,
        deployedCommit: effectiveCommit || undefined,
        commitParity,
        hasPostDeployCommits: effectiveDrift,
        stateLabel: buildLiveWebStateLabel({
          url: effectiveUrl,
          status: liveStatus,
          hasPostDeployCommits: effectiveDrift,
          deployedCommit: effectiveCommit
        })
      };
    }
    if (hasSuccessWitness) {
      const provider = witnessData.provider || deploymentContract.provider || 'Cloudflare Pages';
      const commitParity = witnessCommit && rootCommit
        ? (commitsMatch(rootCommit, witnessCommit) ? 'matched' : 'behind')
        : 'unknown';
      return {
        verified: true,
        type: 'web',
        method: 'witness_offline',
        url: url || witnessData.url,
        hasPostDeployCommits,
        commitParity,
        stateLabel: hasPostDeployCommits
          ? `Desplegado en Producción (${provider}) · Commit ${witnessCommit} (con cambios posteriores locales)`
          : `Desplegado en Producción (${provider}) · Testigo Local Verificado`,
        deployedCommit: witnessCommit,
        deployedAt: witnessData.deployedAt
      };
    }
    return {
      verified: false,
      type: 'web',
      url,
      stateLabel: url
        ? `Web configurada (${url}) · Sonda HTTP en espera o bajo demanda`
        : 'Web en desarrollo local (Sin URL pública)'
    };
  }

  if (type === 'local_shortcut' || type === 'local_artifact') {
    let bundleExists = false;
    let foundBundlePath = null;
    let foundBundleRole = null;

    if (bundleFile) {
      for (const rootCand of searchRoots) {
        const candBundle = resolve(rootCand.path, bundleFile);
        if (existsSync(candBundle)) {
          try {
            if (statSync(candBundle).size > 0) {
              bundleExists = true;
              foundBundlePath = candBundle;
              foundBundleRole = rootCand.role || 'main';
              break;
            }
          } catch {
            // ignorar
          }
        }
      }
    }

    const resolvedTarget = targetPath ? resolve(targetPath) : null;
    const targetExists = resolvedTarget && existsSync(resolvedTarget);

    if (type === 'local_shortcut') {
      if (targetExists && bundleExists) {
        return {
          verified: true,
          type: 'local_shortcut',
          method: foundBundleRole && foundBundleRole !== 'main' ? `shortcut_and_bundle_${foundBundleRole}` : 'shortcut_and_bundle',
          targetPath,
          bundlePath: foundBundlePath,
          stateLabel:
            foundBundleRole && foundBundleRole !== 'main'
              ? `Entregado en Escritorio y Bundle en ${foundBundleRole} (100%)`
              : 'Entregado en Escritorio y Bundle Verificado (100%)'
        };
      }
      if (bundleExists && !targetExists) {
        return {
          verified: false,
          type: 'local_shortcut',
          method: 'bundle_only',
          bundleFile,
          bundlePath: foundBundlePath,
          stateLabel: 'Bundle local compilado · Pendiente de acceso en Escritorio'
        };
      }
    }

    if (type === 'local_artifact' && (bundleExists || targetExists)) {
      const viaWorktree = foundBundleRole && foundBundleRole !== 'main';
      return {
        verified: true,
        type: 'local_artifact',
        method: viaWorktree ? 'artifact_worktree' : 'artifact',
        targetPath: targetPath || bundleFile,
        bundlePath: foundBundlePath,
        stateLabel: viaWorktree
          ? `Artefacto Local Compilado en carril ${foundBundleRole} y Verificado (100%)`
          : 'Artefacto Local Compilado y Verificado (100%)'
      };
    }

    return {
      verified: false,
      type,
      stateLabel: 'Artefacto / Acceso local pendiente de compilar'
    };
  }

  if (type === 'service_api') {
    if (hasSuccessWitness) {
      return {
        verified: true,
        type: 'service_api',
        method: 'witness',
        hasPostDeployCommits,
        stateLabel: 'Servicio API desplegado y verificado'
      };
    }
    return {
      verified: false,
      type: 'service_api',
      stateLabel: 'Servicio API en desarrollo local'
    };
  }

  return {
    verified: false,
    type: type || 'desconocido',
    stateLabel: 'Pendiente de despliegue'
  };
}

async function probeSingleSite(site, timeoutMs) {
  const checkedAt = new Date().toISOString();
  if (!isSafeHttpUrl(site?.url)) {
    return {
      role: site?.role || 'public',
      label: site?.label || 'Sitio',
      url: site?.url || '',
      ok: false,
      status: null,
      protectedByAccess: false,
      checkedAt
    };
  }

  const expectsRedirect = site.expectedStatuses.includes(302) || site.role === 'admin';
  const reqOpts = {
    method: 'HEAD',
    followRedirects: !expectsRedirect,
    timeoutMs
  };

  try {
    let res = await httpRequest(site.url, reqOpts);
    if (res.status === 405 || res.status === 501) {
      res = await httpRequest(site.url, { ...reqOpts, method: 'GET' });
    }
    const locationHeader = String(res.headers?.location || '').toLowerCase();
    const authHeader = String(res.headers?.['www-authenticate'] || '').toLowerCase();
    const ok = site.expectedStatuses.includes(res.status);
    const protectedByAccess = Boolean(
      (site.role === 'admin' && (res.status === 302 || res.status === 401 || res.status === 403)) ||
      locationHeader.includes('cloudflareaccess.com') ||
      authHeader.includes('cloudflare-access')
    );

    return {
      role: site.role,
      label: site.label,
      url: site.url,
      ok,
      status: res.status,
      protectedByAccess,
      checkedAt: new Date().toISOString()
    };
  } catch {
    return {
      role: site.role,
      label: site.label,
      url: site.url,
      ok: false,
      status: null,
      protectedByAccess: false,
      checkedAt: new Date().toISOString()
    };
  }
}

async function probeRemoteDeployMeta(primaryUrl, metaPath, timeoutMs) {
  if (!isSafeHttpUrl(primaryUrl) || !metaPath) return null;
  try {
    const targetUrl = new URL(metaPath, primaryUrl);
    if (!isSafeHttpUrl(targetUrl.href)) return null;
    const res = await httpRequest(targetUrl.href, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      timeoutMs: Math.min(timeoutMs, 2500)
    });
    if (res.status < 200 || res.status >= 300) return null;
    const contentType = String(res.headers?.['content-type'] || '').toLowerCase();
    if (contentType && !contentType.includes('json') && !contentType.includes('text/plain')) {
      return null;
    }
    const payload = JSON.parse(res.body || '{}');
    const rawCommit = payload?.commit || payload?.deployedCommit || payload?.sha || '';
    const commit = String(rawCommit).trim();
    if (!COMMIT_HASH_RE.test(commit)) return null;
    return {
      commit,
      deployedAt: typeof payload?.deployedAt === 'string' ? payload.deployedAt : null
    };
  } catch {
    return null;
  }
}

/**
 * Estrategia A: Sonda HTTP asíncrona multi-sitio con verificación opcional de /deploy-meta.json
 */
export async function verifyProjectDeploymentAsync({
  projectPath,
  deploymentContract,
  rootCommit = null,
  extraPaths = [],
  cachedProbe = null,
  timeoutMs = 4000
}) {
  const syncResult = verifyProjectDeploymentSync({
    projectPath,
    deploymentContract,
    rootCommit,
    extraPaths,
    cachedProbe
  });

  const sites = Array.isArray(deploymentContract?.sites) && deploymentContract.sites.length > 0
    ? deploymentContract.sites
    : deploymentContract?.type === 'web' && isSafeHttpUrl(deploymentContract.url)
      ? [{
          role: 'public',
          label: 'Público',
          url: deploymentContract.url,
          expectedStatuses: [deploymentContract.expectedStatus || 200]
        }]
      : [];

  if (deploymentContract?.type === 'web' && sites.length > 0) {
    const primarySite = sites.find((s) => s.role === 'public') || sites[0];
    const shouldCheckMeta = Boolean(deploymentContract.metaPath || deploymentContract.verifyCommit);
    const metaPath = deploymentContract.metaPath || '/deploy-meta.json';

    const [siteResults, remoteMeta] = await Promise.all([
      Promise.all(sites.map((site) => probeSingleSite(site, timeoutMs))),
      shouldCheckMeta ? probeRemoteDeployMeta(primarySite.url, metaPath, timeoutMs) : Promise.resolve(null)
    ]);

    const primaryRes = siteResults.find((r) => r.url === primarySite.url) || siteResults[0];
    const checkedAt = primaryRes?.checkedAt || new Date().toISOString();

    const remoteCommit = remoteMeta?.commit || null;
    const effectiveCommit = remoteCommit || syncResult.deployedCommit || null;
    const deployedAt = remoteMeta?.deployedAt || syncResult.deployedAt || undefined;

    let commitParity = 'unknown';
    let hasPostDeployCommits = Boolean(syncResult.hasPostDeployCommits);
    if (effectiveCommit && rootCommit) {
      const matches = commitsMatch(rootCommit, effectiveCommit);
      commitParity = matches ? 'matched' : 'behind';
      hasPostDeployCommits = !matches;
    }

    if (primaryRes?.ok) {
      return {
        ...syncResult,
        verified: true,
        cached: false,
        staleCache: false,
        liveStatus: primaryRes.status,
        method: 'live_http',
        url: primarySite.url,
        checkedAt,
        remoteCommit: remoteCommit || undefined,
        deployedCommit: effectiveCommit || undefined,
        deployedAt,
        commitParity,
        hasPostDeployCommits,
        siteResults,
        stateLabel: buildLiveWebStateLabel({
          url: primarySite.url,
          status: primaryRes.status,
          hasPostDeployCommits,
          deployedCommit: effectiveCommit
        })
      };
    }

    if (typeof primaryRes?.status === 'number') {
      return {
        ...syncResult,
        verified: false,
        cached: false,
        staleCache: false,
        liveStatus: primaryRes.status,
        checkedAt,
        remoteCommit: remoteCommit || undefined,
        commitParity,
        hasPostDeployCommits,
        siteResults,
        stateLabel: `Web con respuesta HTTP ${primaryRes.status} (${primarySite.url})`
      };
    }

    const anySiteResponded = siteResults.some((r) => typeof r.status === 'number');
    return anySiteResponded
      ? { ...syncResult, siteResults }
      : syncResult;
  }

  return syncResult;
}

export function hasStaleWebProbes(portfolio, maxAgeMs = 15 * 60 * 1000) {
  const projects = Array.isArray(portfolio?.projects) ? portfolio.projects : [];
  const now = Date.now();
  return projects.some((p) => {
    const contract = p?.deploymentContract;
    if (!contract || contract.type !== 'web') return false;
    const hasWebUrl = isSafeHttpUrl(contract.url) || (Array.isArray(contract.sites) && contract.sites.length > 0);
    if (!hasWebUrl) return false;
    const checkedAt = p?.deployCheck?.checkedAt;
    if (!checkedAt) return true;
    const parsedMs = Date.parse(checkedAt);
    if (Number.isNaN(parsedMs)) return true;
    return now - parsedMs > maxAgeMs;
  });
}
