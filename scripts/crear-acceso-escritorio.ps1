<#
.SYNOPSIS
    Crea el acceso directo 'Git branches.lnk' en el Escritorio apuntando a Iniciar-GitBranches.cmd
    con el icono pixel art git-branches.ico para abrir y ejecutar el dashboard en vivo.
#>

param(
    [string]$AppRoot = (Split-Path -Parent $PSScriptRoot),
    [string]$DesktopPath = [Environment]::GetFolderPath('Desktop'),
    [string]$Title = "Git branches"
)

$targetCmd = Join-Path $AppRoot "Iniciar-GitBranches.cmd"
$icoPath = Join-Path $AppRoot "assets\git-branches.ico"

if (-not (Test-Path $targetCmd)) {
    throw "No se encontro el lanzador: $targetCmd"
}
if (-not (Test-Path $icoPath)) {
    throw "No se encontro el icono: $icoPath"
}

$shortcutPath = Join-Path $DesktopPath "$Title.lnk"
$wsh = New-Object -ComObject WScript.Shell
$sc = $wsh.CreateShortcut($shortcutPath)
$sc.TargetPath = $targetCmd
$sc.WorkingDirectory = $AppRoot
$sc.Description = "GitBranches - Dashboard de Cartera, Progreso y Ramas Git (ECC)"
$sc.IconLocation = "$icoPath,0"
$sc.WindowStyle = 7  # Minimizado para abrir el navegador limpiamente
$sc.Save()

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class GitBranchesShellNotify {
    [DllImport("shell32.dll")]
    public static extern void SHChangeNotify(int wEventId, uint uFlags, IntPtr dwItem1, IntPtr dwItem2);
}
"@
[GitBranchesShellNotify]::SHChangeNotify(0x08000000, 0, [IntPtr]::Zero, [IntPtr]::Zero)

Write-Output "Acceso directo creado en: $shortcutPath"
Write-Output "Destino: $targetCmd"
Write-Output "Icono: $icoPath,0"
