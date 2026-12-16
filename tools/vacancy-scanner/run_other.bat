@echo off
cd /d "%~dp0"
set PYTHONUTF8=1
set "PY="
for /f "delims=" %%i in ('where python 2^>nul ^| findstr /v /i "WindowsApps"') do if not defined PY set PY="%%i"
if not defined PY py -3 --version >nul 2>&1 && set "PY=py -3"
if not defined PY for /d %%d in ("%LOCALAPPDATA%\Programs\Python\Python3*" "%ProgramFiles%\Python3*" "C:\Python3*" "%USERPROFILE%\AppData\Local\Programs\Python\Python3*") do if not defined PY if exist "%%~d\python.exe" set PY="%%~d\python.exe"
if not defined PY goto nopython
echo Using Python: %PY%
if not exist "cache\setup_done.txt" echo Pehle setup_windows.bat ek baar chalao.& goto end
echo Other websites: freejobalert, govtjobsalert, linkingsky - each vacancy checked on its official notice. First run 30-90 min, later runs faster.
%PY% run.py other %*
if errorlevel 1 echo Scan me error aaya - upar ka message dekho / screenshot bhejo.& goto end
echo Finished. Result: results\latest_other.html
goto end
:nopython
echo Python nahi mila. CMD me ye chala ke output bhejo:  where python   aur   where py
:end
pause
