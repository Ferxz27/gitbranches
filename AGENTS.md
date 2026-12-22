# GitBranches — Guía Todo-en-Uno para Agentes IA y Contribuidores

Suite local descargable y configurable para visualizar y supervisar repositorios Git con **Dashboard Web independiente (cero dependencias)** + **una única MCP App unificada** (`mcp/`, entrypoint `open_gitbranches`) con 4 pestañas conectadas:

1. **Hoy (Morning Rundown):** bloqueos Git en vivo accionables (saltan directo a Worktrees/DAG o Pre-Merge), agenda, correos, GitHub PRs/issues, Notion y diff día a día.
2. **Portfolio:** diagrama gráfico SVG de carriles/worktrees, grafo DAG interactivo y badges cruzados de PRs/issues del snapshot.
3. **Worktrees y DAG:** inspector profundo (36 commits), archivos locales `dirty` con `file://` URI y preflight de solo lectura.
4. **Pre-Merge:** `git diff --stat`, archivos cambiados, revisores configurados y lanzamiento de revisión.

Los alias `open_portfolio`, `open_morning_rundown` y `save_rundown_snapshot` siguen disponibles apuntando al mismo recurso `ui://gitbranches/app.html` sin duplicar iconos en la barra lateral. El Dashboard Web lee `latest.json` opcionalmente en modo solo lectura si `rundown.enabled` no es `false`.

---

## Playbook de configuración automática para el agente del usuario

Si un usuario te pide **instalar, configurar GitBranches, conectar los MCP Apps o añadir el acceso directo a su Escritorio** (desde Antigravity, Claude Code, Cursor, Codex, GitHub Copilot, Windsurf, Aider u otro agente), sigue esta secuencia:

1. **Verificar requisitos del entorno:**
   - Comprobar `node -v` (`>= 20.0.0`) y `git --version`.
   - Detectar el sistema operativo (`win32`, `darwin` o `linux`) y el cliente MCP que usa el usuario.
2. **Recopilar preferencias mínimas del usuario (sin inventar rutas):**
   - **Carpeta(s) a monitorear (`roots` / `activeRoot`):** carpeta padre con múltiples repositorios o ruta directa de un único repositorio Git.
   - **Preset o agentes (`workflowPreset` / `agents`):** preguntar si desea usar un preset (`"default"`, `"claude"`, `"cursor"`, `"ecc"`, `"multi-agent"`) o agentes/prefijos personalizados (`claude/`, `cursor/`, `codex/`, `antigravity/`, `copilot/`, `windsurf/`, `aider/`, `feat/`, `fix/`).
   - **Morning Rundown opcional:** zona horaria IANA (por ejemplo `America/Mexico_City`, `Europe/Madrid`, `UTC`) y carpeta de snapshots (`rundown.dataDir`, por defecto `~/.gitbranches/rundown`).
   - **Puerto local y etiqueta opcional:** por defecto `4320` y `workspaceLabel: ""`.
3. **Generar `gitbranches.config.json` local:**
   - Crear o actualizar `gitbranches.config.json` en la raíz del repositorio (ignorado por Git; **nunca** commitearlo ni subir rutas privadas).
   - Validar que todas las rutas en `roots` existan realmente en el equipo del usuario.
4. **Instalar y conectar el servidor MCP unificado (opcional pero recomendado):**
   - Ejecutar `npm run setup:mcp` (acepta `--client antigravity|claude|cursor|codex|windsurf|vscode|print`, `--preset <id>`, `--agents <csv>`, `--root <ruta>`, `--timezone <IANA>`, `--data-dir <ruta>`, `--label <texto>`, `--no-rundown`, `--force-install`, `--dry-run`, `--help`):
     - **Antigravity:** instala dependencias en `mcp/` (`npm ci`), empaqueta la MCP App unificada (`mcp/dist/gitbranches-app.html`) y crea el plugin en `~/.gemini/config/plugins/gitbranches/` con el entrypoint único **`GitBranches`**.
     - **Claude / Cursor / Codex / Windsurf / VS Code / genérico:** instala, empaqueta y muestra la configuración exacta (`mcpServers`, TOML o `servers`) lista para pegar en el cliente correspondiente.
5. **Verificar funcionamiento real:**
   - Ejecutar `npm run verify:all` (comprueba sintaxis ESM del core, tests del core, build de las MCP Apps y tests del servidor MCP sobre `InMemoryTransport`).
   - Ejecutar `npm run build` para validar el escaneo del workspace del usuario.
6. **Anexar acceso directo del Dashboard Web al Escritorio:**
   - Ejecutar `npm run shortcut` (o `node scripts/create-desktop-shortcut.mjs --title "GitBranches" --port 4320`).
   - Confirmar al usuario la ruta del acceso directo creado y abrir con `npm run open` si lo desea.

---

## Reglas de desarrollo del repositorio

1. **Núcleo cero dependencias (`src/`):** mantener únicamente módulos estándar de Node.js (`node:http`, `node:fs`, `node:child_process`, `node:test`) en `src/` y `scripts/`. Las dependencias MCP y el empaquetador ligero (`esbuild`) viven aislados en `mcp/`.
2. **Única fuente de verdad visual (`src/ui/svg-graph.mjs`):** el diagrama SVG de carriles/worktrees y el grafo DAG interactivo viven en `src/ui/svg-graph.mjs` y se comparten entre el dashboard web y la MCP App Portfolio para garantizar paridad visual del 100%.
3. **Agnóstico de agentes y repositorios:** nunca hardcodear agentes concretos, zonas horarias fijas, rutas personales ni nombres de proyectos privados en `src/`, `mcp/` o `tests/`. Toda personalización local vive en `gitbranches.config.json` o `gitbranches.profiles.local.json` (ambos en `.gitignore`).
4. **Pruebas auto-contenidas:** todas las pruebas (`tests/*.test.mjs` y `mcp/tests/*.test.mjs`) deben usar directorios temporales (`os.tmpdir()`) y transportes/servidores efímeros.
5. **Seguridad:**
   - Invocar siempre `execFileSync` / `execFile` / `spawn` con arreglo de argumentos (nunca interpolación de shell) y operaciones Git estrictamente de solo lectura (`GIT_OPTIONAL_LOCKS=0`).
   - El servidor HTTP escucha exclusivamente en `127.0.0.1` y valida `Host`/`Origin` en endpoints mutables.
   - Validar fechas (`YYYY-MM-DD`) en Morning Rundown para impedir path traversal y escapar todo texto dinámico en HTML/SVG para prevenir XSS.

## Comandos principales

- `npm start` / `npm run open` — Levanta el dashboard web local + SSE en `http://127.0.0.1:4320`.
- `npm run shortcut` — Crea el acceso directo en el Escritorio (Windows, macOS o Linux).
- `npm run setup:mcp` — Instala, compila y configura el servidor MCP unificado (Hoy, Portfolio, Worktrees y Pre-Merge) para Antigravity, Claude, Cursor, Codex, Windsurf o VS Code.
- `npm run mcp:install` — Instala dependencias reproducibles en `mcp/` (`npm ci --no-audit --no-fund`).
- `npm run build` — Genera artefactos estáticos del dashboard web en `dist/`.
- `npm run check` / `npm test` — Verifica sintaxis y tests del core cero dependencias.
- `npm run mcp:build` / `npm run mcp:test` — Compila y verifica las MCP Apps y el servidor MCP.
- `npm run verify:all` — Ejecuta la batería completa (core + MCP).
