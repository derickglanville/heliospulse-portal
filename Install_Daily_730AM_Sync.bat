@echo off
setlocal
set "SCRIPT_PATH=%~dp0scripts\daily-sync-and-push.ps1"

echo Registering Windows Scheduled Task: HeliosPulse_Daily_730AM_CSV_Sync (Daily at 7:30 AM + 8:35 AM catch-up)...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$t1 = New-ScheduledTaskTrigger -Daily -At '07:30'; $t2 = New-ScheduledTaskTrigger -Daily -At '08:35'; $a = New-ScheduledTaskAction -Execute 'pwsh.exe' -Argument '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File \"%SCRIPT_PATH%\"'; $s = New-ScheduledTaskSettingsSet -StartWhenAvailable -WakeToRun -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew; Register-ScheduledTask -TaskName 'HeliosPulse_Daily_730AM_CSV_Sync' -Action $a -Trigger @($t1,$t2) -Settings $s -Force | Out-Null"
if errorlevel 1 (
    echo Falling back to basic schtasks registration...
    schtasks /Create /F /SC DAILY /ST 07:30 /TN "HeliosPulse_Daily_730AM_CSV_Sync" /TR "powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File \"%SCRIPT_PATH%\""
)

echo.
echo Scheduled task HeliosPulse_Daily_730AM_CSV_Sync configured for 7:30 AM (plus 8:35 AM catch-up, StartWhenAvailable enabled).
exit /b 0
