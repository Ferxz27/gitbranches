# GitBranches Dashboard — Guía para Agentes IA y Contribuidores

Aplicación local independiente en Node.js ESM nativo (cero dependencias externas) para visualizar cualquier carpeta de proyectos o repositorio Git con **Grafo DAG interactivo**, **carriles configurables para cualquier agente IA o convención de ramas**, worktrees y seguimiento de avance.

---

## Playbook de configuración automática para el agente del usuario

Si un usuario te pide **instalar, configurar o añadir GitBranches a su Escritorio** (desde Claude Code, Codex, Cursor, Antigravity, GitHub Copilot, Windsurf, Aider o cualquier otro agente), sigue esta secuencia:

1. **Verificar requisitos del entorno:**
   - Comprobar `node -v` (`>= 20.0.0`) y `git --version`.
   - Detectar el sistema operativo (`win32`, `darwin` o `linux`).
2. **Recopilar preferencias mínimas del usuario (sin inventar rutas):**
   - **Carpeta(s) a monitorear (`roots` / `activeRoot`):** puede ser una carpeta padre con múltiples repositorios o la ruta directa de un único repositorio Git.
   - **Agentes o carriles de ramas (`agents`):** preguntar qué agente(s) IA o prefijos de rama utiliza (por ejemplo `claude/`, `cursor/`, `codex/`, `antigravity/`, `copilot/`, `windsurf/`, `aider/`, o ramas Git estándar `feat/` y `fix/`). También se puede dejar `agents: []` si solo desea ver `main` + grafo DAG.
   - **Puerto local y título opcional:** por defecto `4320` y `workspaceLabel: ""`.
3. **Generar la configuración local (`gitbranches.config.json`):**
   - Crear o actualizar `gitbranches.config.json` en la raíz de este repositorio (ya está en `.gitignore`; **nunca** commitearlo ni subir rutas privadas a Git).
   - Validar que todas las rutas en `roots` existan realmente en el equipo del usuario.
   - Formato de cada entrada en `agents` (o usar directamente el nombre de un preset como `"claude"`, `"cursor"`, `"codex"`, `"antigravity"`, `"copilot"`, `"windsurf"`, `"aider"`, `"feature"`, `"fix"`):
     ```json
     {
       "id": "claude",
       "label": "Claude Code",
       "color": "#fb923c",
       "branchPrefixes": ["claude/"],
       "worktreePatterns": [".claude/worktrees", ".worktrees/claude"],
       "commitTrailers": ["Claude", "Claude Code"]
     }
     ```
4. **Verificar funcionamiento real:**
   - Ejecutar `npm run check` y `npm test` (todos los tests son auto-contenidos y deben pasar).
   - Ejecutar `npm run build` para comprobar que los proyectos de la carpeta elegida por el usuario se analizan y representan correctamente.
5. **Anexar acceso directo al Escritorio del usuario:**
   - Ejecutar `npm run shortcut` (o `node scripts/create-desktop-shortcut.mjs --title "GitBranches" --port 4320`).
   - Esto crea automáticamente:
     - **Windows:** `GitBranches.lnk` en el Escritorio apuntando a `Iniciar-GitBranches.cmd` con el ícono `assets/git-branches.ico`.
     - **macOS:** `GitBranches.command` ejecutable en `~/Desktop`.
     - **Linux:** `gitbranches.desktop` ejecutable en `~/Desktop` (o `$XDG_DESKTOP_DIR`).
   - Confirmar al usuario la ruta del acceso directo creado y abrir el dashboard con `npm run open` si el usuario lo desea.

---

## Reglas de desarrollo del repositorio
1. **Cero dependencias externas:** mantener módulos estándar de Node.js (`node:http`, `node:fs`, `node:child_process`, `node:test`).
2. **Agnóstico de agentes y repositorios:** nunca hardcodear agentes concretos, rutas personales ni nombres de proyectos privados en `src/` o `tests/`. Toda personalización local vive en `gitbranches.config.json` o `gitbranches.profiles.local.json` (ambos en `.gitignore`).
3. **Pruebas auto-contenidas:** todas las pruebas en `tests/*.test.mjs` deben usar directorios temporales (`os.tmpdir()`) y servidores locales efímeros para pasar en cualquier equipo y en CI.
4. **Seguridad:**
   - Usar siempre `execFileSync` / `execFile` o `spawn` con arreglo de argumentos (nunca interpolación de shell).
   - El servidor HTTP escucha exclusivamente en `127.0.0.1` y valida `Host`/`Origin` en endpoints mutables.
   - Validar que toda ruta raíz agregada exista y sea un directorio real, y sanitizar colores hex de configuración.
   - Escapar todo texto dinámico en HTML/SVG y JSON embebido para prevenir XSS.

## Comandos principales
- `npm test` — Ejecuta la batería TDD (`node --test tests/*.test.mjs`).
- `npm run check` — Verifica sintaxis de todos los módulos ESM.
- `npm run build` — Genera `dist/dashboard-cartera.html` y `dist/dashboard-cartera.json`.
- `npm run shortcut` — Crea el acceso directo en el Escritorio (Windows, macOS o Linux).
- `npm start` / `npm run open` — Levanta el servidor local + SSE watcher en `http://127.0.0.1:4320`.
