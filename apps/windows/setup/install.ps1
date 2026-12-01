# Runs inside LuachSetup.exe (extracted to a temp folder). Installs for the current user, no admin needed:
#   %LOCALAPPDATA%\Programs\Luach\luach.exe + www\  ·  start at sign-in (Task Scheduler)  ·  screen never sleeps
#   shortcuts (desktop + Start)  ·  "Apps & features" entry  ·  optional firewall rule (one Windows prompt)
$ErrorActionPreference = 'Stop'
$src = $PSScriptRoot
$dest = Join-Path $env:LOCALAPPDATA 'Programs\Luach'
$exe = Join-Path $dest 'luach.exe'
$task = 'Luach Board'
Add-Type -AssemblyName PresentationFramework
function Say($t) { Write-Host "  $t" -ForegroundColor Cyan }

try {
  Write-Host "`n  לוח בית הכנסת - התקנה`n" -ForegroundColor Yellow

  Say 'עוצר גרסה קודמת, אם יש'
  if (Test-Path $exe) { & $exe --stop | Out-Null; Start-Sleep -Seconds 2 }

  Say 'מעתיק קבצים'
  New-Item -ItemType Directory -Force $dest | Out-Null
  Copy-Item (Join-Path $src 'luach.exe') $exe -Force
  Copy-Item (Join-Path $src 'uninstall.ps1') (Join-Path $dest 'uninstall.ps1') -Force
  $www = Join-Path $dest 'www'
  if (Test-Path $www) { Remove-Item -Recurse -Force $www }
  Expand-Archive (Join-Path $src 'www.zip') -DestinationPath $www -Force
  $apk = Join-Path $src 'luach-tv.apk'
  if (Test-Path $apk) { Copy-Item $apk (Join-Path $www 'tv.apk') -Force }

  Say 'הפעלה אוטומטית בכניסה ל-Windows'
  $action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -WindowStyle Hidden -Command `"& '$exe'`"" -WorkingDirectory $dest
  $trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
  $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
    -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -MultipleInstances IgnoreNew
  $principal = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Limited
  Register-ScheduledTask -TaskName $task -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force | Out-Null

  Say 'המסך והמחשב לא נכבים כשהמחשב מחובר לחשמל'
  foreach ($p in @(@('monitor-timeout-ac', 0), @('standby-timeout-ac', 0), @('hibernate-timeout-ac', 0))) { & powercfg /change $p[0] $p[1] 2>$null }

  Say 'קיצורי דרך'
  $ws = New-Object -ComObject WScript.Shell
  $desk = [Environment]::GetFolderPath('Desktop')
  $start = Join-Path ([Environment]::GetFolderPath('Programs')) 'לוח בית הכנסת'
  New-Item -ItemType Directory -Force $start | Out-Null
  function Link($path, $target, $arguments, $icon) { $l = $ws.CreateShortcut($path); $l.TargetPath = $target; $l.Arguments = $arguments; $l.WorkingDirectory = $dest; if ($icon) { $l.IconLocation = $icon }; $l.Save() }
  $startTask = "-NoProfile -WindowStyle Hidden -Command `"Start-ScheduledTask -TaskName '$task'`""
  Link (Join-Path $desk 'לוח בית הכנסת.lnk') 'powershell.exe' $startTask "$exe,0"
  Link (Join-Path $start 'לוח בית הכנסת.lnk') 'powershell.exe' $startTask "$exe,0"
  Link (Join-Path $start 'עצירת הלוח.lnk') $exe '--stop' "$exe,0"
  $u = $ws.CreateShortcut((Join-Path $start 'ניהול הלוח במחשב הזה.url')); $u.TargetPath = 'http://127.0.0.1:8770/admin.html'; $u.Save()
  Link (Join-Path $start 'הסרת הלוח.lnk') 'powershell.exe' "-NoProfile -ExecutionPolicy Bypass -File `"$dest\uninstall.ps1`"" $null

  Say 'רישום ב"אפליקציות" של Windows (להסרה)'
  $key = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\Luach'
  New-Item -Force $key | Out-Null
  Set-ItemProperty $key DisplayName 'לוח בית הכנסת'
  Set-ItemProperty $key DisplayVersion '0.1.0'
  Set-ItemProperty $key Publisher 'Luach (GPL)'
  Set-ItemProperty $key DisplayIcon $exe
  Set-ItemProperty $key InstallLocation $dest
  Set-ItemProperty $key UninstallString "powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$dest\uninstall.ps1`""
  Set-ItemProperty $key NoModify 1
  Set-ItemProperty $key NoRepair 1

  Say 'חומת האש: Windows יבקש אישור פעם אחת (כדי שהטלפונים יתחברו)'
  $rule = "if (-not (Get-NetFirewallRule -DisplayName 'Luach Board' -ErrorAction SilentlyContinue)) { New-NetFirewallRule -DisplayName 'Luach Board' -Direction Inbound -Program '$exe' -Action Allow -Profile Private,Domain | Out-Null }"
  $enc = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($rule))
  try { Start-Process powershell.exe -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList "-NoProfile -EncodedCommand $enc" } catch { Write-Host '  דילגנו. Windows ישאל שוב כשהטלפון יתחבר: בחרו "רשתות פרטיות".' -ForegroundColor Yellow }

  Say 'מפעיל את הלוח'
  Start-ScheduledTask -TaskName $task

  $ip = (Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -notmatch '^(127\.|169\.254\.)' -and $_.PrefixOrigin -ne 'WellKnown' } | Select-Object -First 1).IPAddress
  $tv = if ($ip) { "http://${ip}:8770/tv.apk" } else { 'http://<כתובת המחשב>:8770/tv.apk' }
  [System.Windows.MessageBox]::Show(
"הלוח הותקן ונפתח במסך מלא.

• בהתחלה מופיע על המסך קוד QR: סורקים אותו מהטלפון וממשיכים שם.
• הלוח עולה לבד בכל כניסה ל-Windows.
• עצירה: תפריט התחל > לוח בית הכנסת > עצירת הלוח.

להתקנה על סטרימר באותה רשת, באפליקציית Downloader:
$tv", 'לוח בית הכנסת', 'OK', 'Information') | Out-Null
} catch {
  [System.Windows.MessageBox]::Show("ההתקנה נכשלה:`n$($_.Exception.Message)", 'לוח בית הכנסת', 'OK', 'Error') | Out-Null
  exit 1
}
