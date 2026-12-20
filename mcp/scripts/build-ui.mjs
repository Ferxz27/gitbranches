#!/usr/bin/env node
/**
 * Bundles both GitBranches MCP Apps (`portfolio-app.mjs` and `rundown-app.mjs`)
 * together with `@modelcontextprotocol/ext-apps` and the shared `src/ui/svg-graph.mjs`
 * into self-contained, CSP-compliant single-file HTML documents under `mcp/dist/`.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';
import { MCP_APP_SHARED_STYLES } from '../ui/shared-styles.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const MCP_ROOT = resolve(__dirname, '..');
const DIST_DIR = join(MCP_ROOT, 'dist');

const APPS = [
  {
    entry: join(MCP_ROOT, 'ui', 'portfolio-app.mjs'),
    outFile: join(DIST_DIR, 'portfolio-app.html'),
    title: 'GitBranches · Portfolio & Worktrees'
  },
  {
    entry: join(MCP_ROOT, 'ui', 'rundown-app.mjs'),
    outFile: join(DIST_DIR, 'rundown-app.html'),
    title: 'GitBranches · Morning Rundown'
  }
];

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

for (const appSpec of APPS) {
  const result = await esbuild.build({
    entryPoints: [appSpec.entry],
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: ['es2022'],
    minify: true,
    write: false
  });
  const bundledJs = result.outputFiles[0].text;
  const html = wrapSingleFileHtml({
    title: appSpec.title,
    css: MCP_APP_SHARED_STYLES,
    js: bundledJs
  });
  writeFileSync(appSpec.outFile, html, 'utf8');
  const kb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1);
  console.log(`[mcp:build-ui] ${appSpec.outFile} (${kb} KiB)`);
}
