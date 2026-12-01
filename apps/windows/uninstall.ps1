# Removes the board's start-at-sign-in task and shortcuts. Keeps the data (%LOCALAPPDATA%\Luach\data)
# unless -RemoveData is given. Power settings are left as they are (change them in Settings > Power).
param([switch]$RemoveData)
$ErrorActionPreference = 'Continue'
$Root = Resolve-Path (Join-Path $PSScriptRoot '..\..')
& node (Join-Path $Root 'apps\windows\board-service.mjs') --stop
Unregister-ScheduledTask -TaskName 'Luach Board' -Confirm:$false -ErrorAction SilentlyContinue
$desk = [Environment]::GetFolderPath('Desktop')
Remove-Item (Join-Path $desk 'לוח בית הכנסת - הפעלה.lnk'), (Join-Path $desk 'לוח בית הכנסת - עצירה.lnk') -ErrorAction SilentlyContinue
if ($RemoveData) { Remove-Item -Recurse -Force (Join-Path $env:LOCALAPPDATA 'Luach') -ErrorAction SilentlyContinue }
Write-Host 'The board was removed from startup.' -ForegroundColor Green
if (-not $RemoveData) { Write-Host "Settings were kept in $env:LOCALAPPDATA\Luach\data (a new install will use them)." }
