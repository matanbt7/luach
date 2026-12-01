# Uninstalls the board for this user. Keeps settings and content (%LOCALAPPDATA%\Luach\data) so a reinstall continues.
$ErrorActionPreference = 'Continue'
Add-Type -AssemblyName PresentationFramework
$dest = Join-Path $env:LOCALAPPDATA 'Programs\Luach'
$exe = Join-Path $dest 'luach.exe'
$ok = [System.Windows.MessageBox]::Show('להסיר את לוח בית הכנסת מהמחשב? ההגדרות והתוכן יישמרו להתקנה הבאה.', 'לוח בית הכנסת', 'YesNo', 'Question')
if ($ok -ne 'Yes') { exit 0 }
if (Test-Path $exe) { & $exe --stop | Out-Null; Start-Sleep -Seconds 2 }
Unregister-ScheduledTask -TaskName 'Luach Board' -Confirm:$false -ErrorAction SilentlyContinue
Remove-Item (Join-Path ([Environment]::GetFolderPath('Desktop')) 'לוח בית הכנסת.lnk') -ErrorAction SilentlyContinue
Remove-Item -Recurse -Force (Join-Path ([Environment]::GetFolderPath('Programs')) 'לוח בית הכנסת') -ErrorAction SilentlyContinue
Remove-Item -Force 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\Luach' -ErrorAction SilentlyContinue
# the program folder holds this script: remove it after we exit
Start-Process cmd.exe -WindowStyle Hidden -ArgumentList '/c', "timeout /t 3 >nul & rmdir /s /q `"$dest`""
[System.Windows.MessageBox]::Show('הלוח הוסר. ההגדרות נשמרו ב-%LOCALAPPDATA%\Luach\data.', 'לוח בית הכנסת', 'OK', 'Information') | Out-Null
