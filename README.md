# GitBranches Dashboard

Dashboard local independiente para visualizar la topología real de ramas Git de **cualquier carpeta de proyectos o repositorio único**, con **vista dual (Grafo DAG interactivo + Carriles configurables para cualquier agente IA)**, detección de worktrees, actualización en vivo por SSE y seguimiento opcional de avance.

Construido con **Node.js ESM nativo y cero dependencias externas**.

## Características principales

- **Compatible con cualquier agente IA (o Git estándar):** configura 1, 2 o N agentes en `gitbranches.config.json` (Claude Code, Cursor, Codex, Antigravity, GitHub Copilot, Windsurf, Aider o ramas estándar `feat/*` y `fix/*`) con prefijos de rama, colores, worktrees y trailers de commit propios.
- **Analiza cualquier carpeta o repositorio único:** apunta a una carpeta padre con múltiples proyectos o directamente a un solo repositorio Git. Detecta automáticamente stack (`Node.js`, `React`, `Next.js`, `Astro`, `Python`, `Rust`, `Go`, `.NET`, `Java`, `Docker`), descripción desde `README.md` / `package.json`, ramas, commits y worktrees.
- **Grafo real de commits (DAG):** carriles por rama, curvas de fork y merge, badges de ramas/worktrees e inspector interactivo por clic o teclado (`Enter` / `Espacio`).
- **Vista esquemática por carriles:** diagrama adaptable a tus agentes configurados junto a la rama raíz (`main`/`master`) con estado `ahead`, `behind` y cambios locales sin commit.
- **Soporte multi-carpeta y actualización en vivo (SSE):** cambia entre workspaces desde CLI (`--root`) o desde el diálogo modal nativo (`+ Carpetas`).
- **Sondas de despliegue bajo demanda:** arranca en modo rápido offline y verifica despliegues web (`.deployment.json`, `proyecto.json` o `wrangler.toml`) con el botón **Sondear Web** o `--probe`.

## Requisitos

- **Node.js** `>= 20.0.0`
- **Git** disponible en el `PATH` del sistema

## Configuración automática con tu agente IA (Recomendado)

Puedes pedirle directamente a tu agente de programación favorito (**Claude Code, Cursor, Codex, Antigravity, Copilot, Windsurf, Aider**, etc.) que instale, configure y cree el acceso directo en tu Escritorio leyendo [AGENTS.md](./AGENTS.md). Solo copia y pega esta indicación:

> Clona `https://github.com/Ferxz27/gitbranches.git` (o usa esta carpeta), lee `AGENTS.md` y sigue el playbook de configuración: pregúntame qué carpeta(s) de proyectos o repositorio quiero analizar y qué agente(s) IA o prefijos de rama uso, crea mi `gitbranches.config.json` local, verifica con `npm run check` y `npm test`, anexa el acceso directo a mi Escritorio ejecutando `npm run shortcut` y ábrelo en el navegador.

## Instalación y uso manual

```bash
git clone https://github.com/Ferxz27/gitbranches.git
cd gitbranches
npm run open
```

El servidor abrirá `http://127.0.0.1:4320` en tu navegador predeterminado (Windows, macOS y Linux).

Si aún no creaste `gitbranches.config.json`, arrancará usando la carpeta actual y podrás añadir tus directorios de proyectos con el botón **+ Carpetas**.

### Crear acceso directo en el Escritorio (Windows, macOS y Linux)

```bash
npm run shortcut
```

- **Windows:** crea `GitBranches.lnk` en el Escritorio apuntando a `Iniciar-GitBranches.cmd` con el ícono `assets/git-branches.ico`.
- **macOS:** crea `GitBranches.command` ejecutable en `~/Desktop`.
- **Linux:** crea `gitbranches.desktop` ejecutable en `~/Desktop` (o `$XDG_DESKTOP_DIR`).

Puedes personalizar título y puerto:

```bash
node scripts/create-desktop-shortcut.mjs --title "GitBranches" --port 4320
```

### Comandos disponibles

| Comando | Descripción |
| --- | --- |
| `npm start` | Inicia el servidor local en `http://127.0.0.1:4320` con SSE |
| `npm run open` | Inicia el servidor local y abre el navegador automáticamente |
| `npm run shortcut` | Crea el acceso directo en el Escritorio (Windows / macOS / Linux) |
| `npm run build` | Genera artefactos estáticos en `dist/dashboard-cartera.html` y `dist/dashboard-cartera.json` |
| `npm run probe` | Genera el dashboard ejecutando sondas HTTP de despliegue |
| `npm run check` | Verifica la sintaxis ESM de todos los módulos y scripts |
| `npm test` | Ejecuta la batería completa de pruebas (`node --test`) |

### Opciones de CLI

```bash
# Escanear una carpeta específica o un repositorio Git único en otro puerto
node src/index.mjs --serve --root /ruta/a/tus/proyectos --port 4325 --open

# Generar reporte HTML/JSON estático de una carpeta concreta
node src/index.mjs --root /ruta/a/tus/proyectos
```

## Configurar tus agentes y carpetas (`gitbranches.config.json`)

Copia [gitbranches.config.example.json](./gitbranches.config.example.json) como `gitbranches.config.json` (ignorado por Git). Puedes declarar cualquier cantidad de agentes (o usar presets por nombre: `"claude"`, `"cursor"`, `"codex"`, `"antigravity"`, `"copilot"`, `"windsurf"`, `"aider"`, `"feature"`, `"fix"`):

```json
{
  "defaultPort": 4320,
  "enableHttpProbesByDefault": false,
  "workspaceLabel": "",
  "activeRoot": "/ruta/a/tus/proyectos",
  "agents": [
    "claude",
    "cursor",
    {
      "id": "mi-agente",
      "label": "Mi Agente",
      "color": "#2dd4bf",
      "branchPrefixes": ["bot/", "mi-agente/"],
      "worktreePatterns": [".worktrees/mi-agente"],
      "commitTrailers": ["Mi Agente"]
    }
  ],
  "roots": [
    {
      "id": "mis-proyectos",
      "label": "Mis Proyectos",
      "path": "/ruta/a/tus/proyectos"
    }
  ]
}
```

### Perfiles locales opcionales (`gitbranches.profiles.local.json`)

Si deseas definir orden personalizado o descripciones propias por carpeta sin tocar el código ni el repositorio de cada proyecto, crea `gitbranches.profiles.local.json` (también ignorado por Git):

```json
{
  "priorityOrder": ["Proyecto-A", "Proyecto-B"],
  "profiles": {
    "Proyecto-A": {
      "displayName": "Proyecto A — Web App",
      "category": "Aplicación Web",
      "finalObjective": "Descripción breve del proyecto."
    }
  }
}
```

## Archivos opcionales dentro de cada proyecto

GitBranches analiza **cualquier repositorio Git estándar** sin configuración adicional (usando `README.md`, `package.json`, `pyproject.toml`, `Cargo.toml`, `go.mod`, `*.csproj`, etc.). Si además un proyecto contiene estos archivos opcionales, enriquece el seguimiento automáticamente:

- `docs/BRIEF.md` — extrae el resumen de la sección `## Objetivo`.
- `docs/PLAN.md` — lee tablas Markdown (`ID | Tarea | Ejecutor | Estado`) para calcular avance (`0–90%`).
- `proyecto.json` — nombre visible, categoría, puerto (`devPort`) y contrato de despliegue (`deployment`).
- `.deployment.json` o `wrangler.toml` — confirman despliegues verificados para completar la etapa final (`100%`).

## Seguridad y arquitectura local

- El servidor HTTP escucha exclusivamente en `127.0.0.1`.
- Todos los comandos `git` se invocan mediante `execFileSync('git', args)` con arreglos de argumentos (sin interpolación de shell).
- Los endpoints mutables (`/api/roots`, `/api/probe`) validan las cabeceras `Host` y `Origin` locales para mitigar CSRF y DNS rebinding.
- Los colores configurables en `agents` se validan como hex estricto y todo texto dinámico embebido en HTML/SVG se escapa para prevenir XSS.

## Licencia

Distribuido bajo licencia **MIT**. Consulta [LICENSE](./LICENSE).
