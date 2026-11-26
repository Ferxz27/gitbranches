@echo off
title GitBranches - Dashboard de Cartera y Ramas Git (ECC)
cd /d "%~dp0"
node src\index.mjs --serve --open --port 4320
