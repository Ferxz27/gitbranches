@echo off
title GitBranches - Dashboard de Ramas y Worktrees Git
cd /d "%~dp0"
node src\index.mjs --serve --open --port 4320
