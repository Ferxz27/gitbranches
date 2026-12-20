#!/usr/bin/env node
/**
 * Bundles the single unified GitBranches MCP App (`mcp/ui/app.mjs`) together with
 * `@modelcontextprotocol/ext-apps` and the shared `src/ui/svg-graph.mjs` into one
 * CSP-compliant self-contained HTML document: `mcp/dist/gitbranches-app.html`.
 */

import { existsSync, mkdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';
import { MCP_APP_SHARED_STYLES } from '../ui/shared-styles.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const MCP_ROOT = resolve(__dirname, '..');
const DIST_DIR = join(MCP_ROOT, 'dist');
const ENTRY = join(MCP_ROOT, 'ui', 'app.mjs');
const OUT_FILE = join(DIST_DIR, 'gitbranches-app.html');

function escapeInlineScript(js) {
  return js.replace(/<\/script/gi, '<\\/script');
}

function wrapSingleFileHtml({ title, css, js }) {
  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="light dark" />
  <title>${title}</title>
  <style>${css}</style>
</head>
<body>
  <div id="app"></div>
  <script type="module">${escapeInlineScript(js)}</script>
</body>
</html>
`;
}

mkdirSync(DIST_DIR, { recursive: true });

// Remove legacy split HTML bundles if present
for (const legacy of ['portfolio-app.html', 'rundown-app.html']) {
  const legacyPath = join(DIST_DIR, legacy);
  if (existsSync(legacyPath)) {
    unlinkSync(legacyPath);
  }
}

const result = await esbuild.build({
  entryPoints: [ENTRY],
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: ['es2022'],
  minify: true,
  write: false
});

const html = wrapSingleFileHtml({
  title: 'GitBranches',
  css: MCP_APP_SHARED_STYLES,
  js: result.outputFiles[0].text
});

writeFileSync(OUT_FILE, html, 'utf8');
const kb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1);
console.log(`[mcp:build-ui] ${OUT_FILE} (${kb} KiB)`);
