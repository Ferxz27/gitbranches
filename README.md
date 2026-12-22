# GitBranches — All-in-One Git Worktrees Dashboard & MCP App

Suite local descargable y configurable para visualizar y coordinar cualquier carpeta de proyectos o repositorio Git único. Consolida en un solo repositorio:

1. **Dashboard Web Local (`src/`, cero dependencias):** grafo DAG interactivo, diagrama gráfico SVG de carriles/worktrees por agente, actualización en vivo por SSE, sondas de despliegue y acceso directo multiplataforma en el Escritorio.
2. **MCP App Unificada · GitBranches (`open_gitbranches`):** un único panel interactivo con **4 pestañas conectadas** dentro de tu editor/agente MCP (Antigravity, Claude, Cursor, Codex, Windsurf o VS Code): **Hoy** (Morning Rundown + bloqueos accionables), **Portfolio** (carriles SVG + grafo DAG + badges cruzados de PRs), **Worktrees y DAG** (inspector profundo + archivos `dirty` clicables + preflight) y **Pre-Merge** (diff + revisores configurables).
3. **Lectura opcional del Morning Rundown en el Dashboard Web:** si existe `latest.json` en `rundown.dataDir` (y `rundown.enabled` no es `false`), el dashboard web muestra un resumen compacto desplegable del día junto a tus repositorios. Si no existe, permanece oculto.

## Inicio rápido (3 pasos)

### 1. Clonar el repositorio

```bash
git clone https://github.com/Ferxz27/gitbranches.git
cd gitbranches
```

### 2. Instalar y configurar la MCP App unificada

```bash
# Ejemplo: Antigravity (instala dependencias con npm ci, compila la UI y registra el plugin local)
npm run setup:mcp -- --client antigravity --preset default --root /ruta/a/tus/proyectos

# Ejemplo: ver todas las opciones antes de escribir archivos
npm run setup:mcp -- --help
npm run setup:mcp -- --dry-run --client print --preset multi-agent --root /ruta/a/tus/proyectos --timezone UTC
```

### 3. Abrir tu entorno

- **En tu cliente MCP:** abre **GitBranches** (`open_gitbranches`) para usar las 4 pestañas (**Hoy**, **Portfolio**, **Worktrees y DAG**, **Pre-Merge**).
- **Dashboard Web independiente (cero dependencias):** ejecuta `npm run open` (y opcionalmente `npm run shortcut` para crear el acceso directo en el Escritorio).

## Clientes MCP soportados

| Cliente | Comando | Archivo / destino |
| --- | --- | --- |
| **Antigravity** | `npm run setup:mcp -- --client antigravity --root /ruta` | Crea plugin local en `~/.gemini/config/plugins/gitbranches/` |
| **Claude Code / Desktop** | `npm run setup:mcp -- --client claude --preset claude --root /ruta` | Imprime JSON `mcpServers` (`claude_desktop_config.json` o `claude mcp add-json`) |
| **Cursor** | `npm run setup:mcp -- --client cursor --preset cursor --root /ruta` | Imprime JSON para `.cursor/mcp.json` o `~/.cursor/mcp.json` |
| **Codex** | `npm run setup:mcp -- --client codex --preset ecc --root /ruta` | Imprime bloque TOML para `~/.codex/config.toml` |
| **Windsurf** | `npm run setup:mcp -- --client windsurf --preset default --root /ruta` | Imprime JSON para `~/.codeium/windsurf/mcp_config.json` |
| **VS Code** | `npm run setup:mcp -- --client vscode --preset default --root /ruta` | Imprime JSON `servers` (`type: "stdio"`) para `.vscode/mcp.json` |
| **Genérico MCP** | `npm run setup:mcp -- --client print --root /ruta` | Imprime bloque JSON `mcpServers` estándar |

### Banderas de `npm run setup:mcp`

| Bandera | Descripción |
| --- | --- |
| `--client <nombre>` | `antigravity`, `claude`, `cursor`, `codex`, `windsurf`, `vscode` o `print` |
| `--preset <id>` | `default`, `claude`, `cursor`, `ecc` o `multi-agent` |
| `--agents <csv>` | Lista de agentes/carriles personalizados (ej. `claude,cursor,copilot`) |
| `--root <ruta>` | Carpeta con múltiples repositorios o ruta a un único repositorio Git |
| `--timezone <IANA>` | Zona horaria para Morning Rundown (ej. `UTC`, `Europe/Madrid`, `America/Mexico_City`) |
| `--data-dir <ruta>` | Carpeta de snapshots diarios del Morning Rundown |
| `--label <texto>` | Etiqueta opcional del workspace (`workspaceLabel`) |
| `--no-rundown` | Desactiva la pestaña **Hoy** (Morning Rundown) |
| `--config <ruta>` | Ruta alternativa a `gitbranches.config.json` |
| `--plugin-name <nombre>` | Nombre del plugin local de Antigravity (defecto: `gitbranches`) |
| `--plugins-dir <ruta>` | Directorio alternativo de plugins de Antigravity |
| `--force-install` | Fuerza `npm ci` en `mcp/` aunque exista `mcp/node_modules` |
| `--skip-install` | Omite la instalación de dependencias en `mcp/` |
| `--skip-build` | Omite la compilación de `mcp/dist/gitbranches-app.html` |
| `--dry-run` | Muestra la configuración resultante sin escribir archivos ni instalar |
| `-h`, `--help` | Muestra la ayuda CLI |

## Configuración automática con tu agente IA

Copia y pega esta indicación a tu agente (**Antigravity, Claude Code, Cursor, Codex, Copilot, Windsurf, Aider**, etc.):

> Clona `https://github.com/Ferxz27/gitbranches.git` (o usa esta carpeta), lee `AGENTS.md` y sigue el playbook de configuración: pregúntame qué carpeta(s) de proyectos o repositorio quiero monitorear, qué preset o agentes IA uso, mi zona horaria (o si prefiero `--no-rundown`) y qué cliente MCP utilizo. Ejecuta `npm run setup:mcp` con mis opciones, verifica con `npm run verify:all`, crea el acceso directo en mi Escritorio con `npm run shortcut` si lo quiero y muéstrame los pasos para abrir GitBranches.

## Arquitectura Todo-en-Uno

```text
gitbranches/
├── src/                      # Core 100% Node.js ESM nativo (cero dependencias externas)
│   ├── config.mjs            # Config multi-raíz, agentes dinámicos, presets, rundown y reviewGate
│   ├── scanner/              # Escáner de proyectos, worktrees, ramas y constructor DAG
│   ├── progress/             # Evaluación de avance y sondas de despliegue web
│   ├── server/               # Servidor HTTP local (127.0.0.1) + SSE
│   └── ui/
│       └── svg-graph.mjs     # Motor SVG compartido (Worktrees/Carriles + DAG interactivo)
├── mcp/                      # Sub-paquete MCP App unificado (reutiliza src/ y svg-graph.mjs)
│   ├── server/               # Servidor MCP único: 1 entrypoint visual único + 4 pestañas + Morning Rundown store
│   ├── ui/                   # UIs ligeras HTML/SVG (sin React/Vite, empaquetadas con esbuild)
│   └── tests/                # Pruebas end-to-end sobre InMemoryTransport
└── scripts/
    ├── create-desktop-shortcut.mjs  # Acceso directo Windows / macOS / Linux
    └── setup-mcp.mjs                # Instalador MCP multi-cliente
```

## Requisitos

- **Node.js** `>= 20.0.0`
- **Git** disponible en el `PATH` del sistema

### Presets de flujo incluidos (`workflowPreset`)

| Preset | Agentes / carriles incluidos | Revisores pre-merge |
| --- | --- | --- |
| `default` | `feat/*`, `fix/*` | `coderabbit`, `qodo`, `local-diff` |
| `claude` | `claude/*`, `feat/*` | `coderabbit`, `local-diff` |
| `cursor` | `cursor/*`, `feat/*` | `coderabbit`, `local-diff` |
| `ecc` | `codex/*`, `antigravity/*` | `qodo`, `coderabbit`, `thermos` |
| `multi-agent` | `claude/*`, `cursor/*`, `codex/*`, `antigravity/*` | `coderabbit`, `qodo`, `local-diff` |

## Herramientas MCP expuestas

| Herramienta | Tipo | Descripción |
| --- | --- | --- |
| `open_gitbranches` | Entrypoint UI único (`aux_pane` + `global`) | Abre **GitBranches** (4 pestañas: **Hoy**, **Portfolio**, **Worktrees y DAG**, **Pre-Merge**) sin iconos duplicados |
| `open_portfolio` / `open_morning_rundown` | Alias compatibles (sin entrypoint extra) | Abren la misma app unificada enfocando la pestaña Portfolio o Hoy |
| `save_rundown_snapshot` | Tool | Persiste el snapshot diario validado (`YYYY-MM-DD.json` + `latest.json`) y actualiza la pestaña Hoy |
| `portfolio_refresh` / `portfolio_project_detail` / `portfolio_preflight` / `portfolio_review_gate` / `rundown_refresh` | App tools (0 tokens) | Interacción en vivo desde la MCP App sin consumir tokens del modelo |

## Configuración (`gitbranches.config.json`)

Copia [gitbranches.config.example.json](./gitbranches.config.example.json) como `gitbranches.config.json` (ignorado por Git) o deja que `npm run setup:mcp` lo cree automáticamente:

```json
{
  "defaultPort": 4320,
  "enableHttpProbesByDefault": false,
  "workspaceLabel": "",
  "workflowPreset": "default",
  "activeRoot": "/ruta/a/tus/proyectos",
  "agents": ["claude", "cursor"],
  "roots": [
    { "id": "mis-proyectos", "label": "Mis Proyectos", "path": "/ruta/a/tus/proyectos" }
  ],
  "rundown": {
    "enabled": true,
    "dataDir": ".gitbranches/rundown",
    "timezone": "UTC",
    "sources": ["github", "notion", "gmail", "calendar"]
  },
  "reviewGate": {
    "enabled": true,
    "tools": ["coderabbit", "qodo", "local-diff"]
  }
}
```

## Actualizar tras un `git pull`

```bash
git pull
npm run mcp:install
npm run mcp:build
npm run verify:all
```

Después recarga tu cliente MCP (o vuelve a ejecutar `npm run setup:mcp -- --client <tu-cliente>`) para tomar el bundle actualizado `mcp/dist/gitbranches-app.html`.

## Solución de problemas rápida

- **La MCP App muestra "UI bundle no encontrado":** ejecuta `npm run mcp:build` (o `npm run setup:mcp -- --skip-install`).
- **Error de versión de Node.js:** verifica `node -v` (`>= 20.0.0`).
- **Puerto `4320` ocupado en el Dashboard Web:** ejecuta `node src/index.mjs --serve --open --port 4399` o cambia `defaultPort` en `gitbranches.config.json`.
- **No aparece mi repositorio:** confirma que la carpeta indicada en `--root` contiene un repositorio Git (o subcarpetas con `.git`) y que existe en disco.
- **No necesitas Morning Rundown:** ejecuta `npm run setup:mcp -- --no-rundown` o fija `"rundown": { "enabled": false }` en `gitbranches.config.json`.

## Comandos disponibles

| Comando | Descripción |
| --- | --- |
| `npm start` / `npm run open` | Inicia el dashboard web local (`http://127.0.0.1:4320`) con SSE |
| `npm run shortcut` | Crea el acceso directo en el Escritorio (Windows / macOS / Linux) |
| `npm run setup:mcp` | Instala, empaqueta y configura el servidor MCP unificado |
| `npm run mcp:install` | Instala dependencias reproducibles en `mcp/` (`npm ci --no-audit --no-fund`) |
| `npm run mcp:build` / `npm run mcp:test` | Empaqueta y prueba el servidor MCP y la MCP App |
| `npm run build` / `npm run probe` | Genera artefactos estáticos en `dist/` (offline o con sondas HTTP) |
| `npm run check` / `npm test` | Verifica sintaxis y pruebas del core cero dependencias |
| `npm run verify:all` | Ejecuta la verificación completa del repositorio (core + MCP) |

## Seguridad y privacidad

- El servidor web escucha exclusivamente en `127.0.0.1` y valida `Host`/`Origin` en endpoints mutables.
- El servidor MCP opera en modo **estrictamente solo lectura** sobre Git (`GIT_OPTIONAL_LOCKS=0`, `execFileSync` con arreglos de argumentos, sin merges ni pushes automáticos).
- Las fechas de Morning Rundown se validan con `^\d{4}-\d{2}-\d{2}$` para impedir path traversal.
- Todo texto dinámico en HTML/SVG se escapa para prevenir XSS; `gitbranches.config.json` y `gitbranches.profiles.local.json` están en `.gitignore` para no exponer rutas locales.

## Licencia

Distribuido bajo licencia **MIT**. Consulta [LICENSE](./LICENSE).
