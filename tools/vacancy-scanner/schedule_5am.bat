@echo off
cd /d "%~dp0"
echo Creating a Windows scheduled task "VacancyScan" that runs every day at 05:00.
schtasks /Create /F /SC DAILY /ST 05:00 /TN VacancyScan /TR "cmd /c cd /d \"%~dp0.\" && set PYTHONUTF8=1 && py -3 run.py all --no-open > results\last_run.log 2>&1"
echo.
echo Done. The PC must be switched on (not sleeping) at 5 AM.
echo To remove it later:  schtasks /Delete /TN VacancyScan /F
pause
