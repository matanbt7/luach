# Installs the shul board on this Windows PC (current user, no admin needed except the optional firewall step).
#  1. builds the board            2. registers "Luach Board" to start at sign-in (Task Scheduler)
#  3. screen and PC never sleep (power plan)   4. desktop shortcuts   5. (optional) firewall rule for phones
# Run: install-windows.cmd (double-click), or:  powershell -ExecutionPolicy Bypass -File apps\windows\install.ps1
$ErrorActionPreference = 'Stop'
$Root = Resolve-Path (Join-Path $PSScriptRoot '..\..')
$Service = Join-Path $Root 'apps\windows\board-service.mjs'
$TaskName = 'Luach Board'
function Say($t) { Write-Host "`n== $t" -ForegroundColor Cyan }

Say 'Checking Node.js'
$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) { throw 'Node.js 22 or newer is required: https://nodejs.org (install, then run this again).' }
$major = [int]((& node --version).TrimStart('v').Split('.')[0])
if ($major -lt 22) { throw "Node.js $major found; version 22 or newer is required." }

Say 'Installing packages and building the board'
Push-Location $Root
try {
  if (-not (Test-Path (Join-Path $Root 'node_modules'))) { & npm install; if ($LASTEXITCODE) { throw 'npm install failed' } }
  & npm run build -w '@luach/web'; if ($LASTEXITCODE) { throw 'build failed' }
} finally { Pop-Location }

Say 'Registering the board to start when this user signs in'
# hidden window: PowerShell starts node without a console
$arg = "-NoProfile -WindowStyle Hidden -Command `"& '$node' '$Service'`""
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $arg -WorkingDirectory $Root
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
  -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -MultipleInstances IgnoreNew
$principal = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -Principal $principal `
  -Description 'לוח בית הכנסת: שרת מקומי ומסך מלא' -Force | Out-Null

Say 'Power: the screen and the computer never sleep while plugged in'
foreach ($a in @('monitor-timeout-ac 0', 'standby-timeout-ac 0', 'hibernate-timeout-ac 0', 'disk-timeout-ac 0')) {
  & powercfg /change $a.Split(' ')[0] $a.Split(' ')[1] 2>$null
  if ($LASTEXITCODE) { Write-Host "  could not set $a (set it in Settings > System > Power)" -ForegroundColor Yellow }
}

Say 'Desktop shortcuts'
$desk = [Environment]::GetFolderPath('Desktop')
$ws = New-Object -ComObject WScript.Shell
$s1 = $ws.CreateShortcut((Join-Path $desk 'לוח בית הכנסת - הפעלה.lnk'))
$s1.TargetPath = 'powershell.exe'; $s1.Arguments = "-NoProfile -WindowStyle Hidden -Command `"Start-ScheduledTask -TaskName '$TaskName'`""; $s1.Save()
$s2 = $ws.CreateShortcut((Join-Path $desk 'לוח בית הכנסת - עצירה.lnk'))
$s2.TargetPath = $node; $s2.Arguments = "`"$Service`" --stop"; $s2.WorkingDirectory = "$Root"; $s2.Save()

Say 'Phones on the network (optional)'
Write-Host '  Phones connect to this PC on port 8770. Windows may ask once "Allow access?" for Node.js: choose Private networks.'
$fw = Read-Host '  Add a firewall rule now? It opens a Windows administrator prompt (y/N)'
if ($fw -match '^[yY]') {
  Start-Process powershell.exe -Verb RunAs -Wait -ArgumentList '-NoProfile', '-Command',
    "New-NetFirewallRule -DisplayName 'Luach Board (port 8770)' -Direction Inbound -Protocol TCP -LocalPort 8770 -Profile Private -Action Allow | Out-Null"
}

Say 'Starting the board now'
Start-ScheduledTask -TaskName $TaskName
Write-Host @"

The board is installed.
 - It starts by itself when this user signs in to Windows.
   For a PC that boots straight to the board, turn on automatic sign-in for this user (see the guide).
 - Phones: scan the QR on the screen (press Enter on the keyboard or OK on the remote to show it).
 - Stop: the desktop shortcut "עצירה". Uninstall: uninstall-windows.cmd
 - Data and log: $env:LOCALAPPDATA\Luach
"@ -ForegroundColor Green
