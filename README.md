# GitBranches — All-in-One Git Worktrees Dashboard & MCP Apps

Suite local descargable y configurable para visualizar y coordinar cualquier carpeta de proyectos o repositorio Git único. Consolida en un solo repositorio:

1. **Dashboard Web Local (`src/`, cero dependencias):** grafo DAG interactivo, diagrama gráfico SVG de carriles/worktrees por agente, actualización en vivo por SSE, sondas de despliegue y acceso directo multiplataforma en el Escritorio.
2. **MCP App Unificada · GitBranches (`open_gitbranches`):** un único panel interactivo con **4 pestañas conectadas** dentro de tu editor/agente MCP (Antigravity, Claude, Cursor, Codex): **Hoy** (Morning Rundown + bloqueos accionables), **Portfolio** (carriles SVG + grafo DAG + badges cruzados de PRs), **Worktrees y DAG** (inspector profundo + archivos `dirty` clicables + preflight) y **Pre-Merge** (diff + revisores configurables).
3. **Lectura opcional del Morning Rundown en el Dashboard Web:** si existe `latest.json` en `rundown.dataDir` (y `rundown.enabled` no es `false`), el dashboard web muestra un resumen compacto desplegable del día junto a tus repositorios. Si no existe, permanece oculto.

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
│   ├── server/               # Servidor MCP único con 2 entrypoints + Morning Rundown store
│   ├── ui/                   # UIs ligeras HTML/SVG (sin React/Vite, empaquetadas con esbuild)
│   └── tests/                # Pruebas end-to-end sobre InMemoryTransport
└── scripts/
    ├── create-desktop-shortcut.mjs  # Acceso directo Windows / macOS / Linux
    └── setup-mcp.mjs                # Instalador MCP para Antigravity, Claude, Cursor y Codex
```

## Requisitos

- **Node.js** `>= 20.0.0`
- **Git** disponible en el `PATH` del sistema

## Configuración automática con tu agente IA (Recomendado)

Copia y pega esta indicación a tu agente (**Antigravity, Claude Code, Cursor, Codex, Copilot, Windsurf, Aider**, etc.):

> Clona `https://github.com/Ferxz27/gitbranches.git` (o usa esta carpeta), lee `AGENTS.md` y sigue el playbook de configuración: pregúntame qué carpeta(s) de proyectos o repositorio quiero analizar, qué preset o agentes IA uso y si quiero conectar el servidor MCP unificado (Portfolio + Morning Rundown). Crea mi `gitbranches.config.json` local, ejecuta `npm run setup:mcp`, verifica con `npm run verify:all`, crea el acceso directo en mi Escritorio con `npm run shortcut` y ábrelo si lo pido.

## Instalación y uso manual

### 1. Dashboard Web Local (cero dependencias)

```bash
git clone https://github.com/Ferxz27/gitbranches.git
cd gitbranches
npm run open
```

Opcionalmente, crea el acceso directo en el Escritorio (Windows `.lnk`, macOS `.command`, Linux `.desktop`):

```bash
npm run shortcut
```

### 2. Servidor MCP App Unificado (Portfolio SVG/DAG + Morning Rundown)

```bash
# Antigravity (instala dependencias en mcp/, empaqueta las UIs y crea el plugin en ~/.gemini/config/plugins/gitbranches/)
npm run setup:mcp -- --client antigravity --preset default --root /ruta/a/tus/proyectos

# Claude Code / Claude Desktop (imprime bloque mcpServers JSON)
npm run setup:mcp -- --client claude --preset claude --root /ruta/a/tus/proyectos

# Cursor (imprime .cursor/mcp.json)
npm run setup:mcp -- --client cursor --preset cursor --root /ruta/a/tus/proyectos

# Codex (imprime bloque TOML para ~/.codex/config.toml)
npm run setup:mcp -- --client codex --preset ecc --root /ruta/a/tus/proyectos
```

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

Copia [gitbranches.config.example.json](./gitbranches.config.example.json) como `gitbranches.config.json` (ignorado por Git):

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

## Comandos disponibles

| Comando | Descripción |
| --- | --- |
| `npm start` / `npm run open` | Inicia el dashboard web local (`http://127.0.0.1:4320`) con SSE |
| `npm run shortcut` | Crea el acceso directo en el Escritorio (Windows / macOS / Linux) |
| `npm run setup:mcp` | Instala, empaqueta y configura el servidor MCP unificado |
| `npm run build` / `npm run probe` | Genera artefactos estáticos en `dist/` (offline o con sondas HTTP) |
| `npm run check` / `npm test` | Verifica sintaxis y pruebas del core cero dependencias |
| `npm run mcp:build` / `npm run mcp:test` | Empaqueta y prueba el servidor MCP y las MCP Apps |
| `npm run verify:all` | Ejecuta la verificación completa del repositorio (core + MCP) |

## Seguridad y privacidad

- El servidor web escucha exclusivamente en `127.0.0.1` y valida `Host`/`Origin` en endpoints mutables.
- El servidor MCP opera en modo **estrictamente solo lectura** sobre Git (`GIT_OPTIONAL_LOCKS=0`, `execFileSync` con arreglos de argumentos, sin merges ni pushes automáticos).
- Las fechas de Morning Rundown se validan con `^\d{4}-\d{2}-\d{2}$` para impedir path traversal.
- Todo texto dinámico en HTML/SVG se escapa para prevenir XSS; `gitbranches.config.json` y `gitbranches.profiles.local.json` están en `.gitignore` para no exponer rutas locales.

## Licencia

Distribuido bajo licencia **MIT**. Consulta [LICENSE](./LICENSE).
