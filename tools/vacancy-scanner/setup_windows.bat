@echo off
cd /d "%~dp0"
set PYTHONUTF8=1
set "PY="
for /f "delims=" %%i in ('where python 2^>nul ^| findstr /v /i "WindowsApps"') do if not defined PY set PY="%%i"
if not defined PY py -3 --version >nul 2>&1 && set "PY=py -3"
if not defined PY for /d %%d in ("%LOCALAPPDATA%\Programs\Python\Python3*" "%ProgramFiles%\Python3*" "C:\Python3*" "%USERPROFILE%\AppData\Local\Programs\Python\Python3*") do if not defined PY if exist "%%~d\python.exe" set PY="%%~d\python.exe"
if not defined PY goto nopython
echo Using Python: %PY%
echo === Installing Python packages ===
%PY% -m pip install --upgrade pip
%PY% -m pip install -r requirements.txt
echo.
echo === Installing the browser for JavaScript websites - about 150 MB, one time ===
%PY% -m playwright install chromium
echo.
echo === Checking OCR - Tesseract - for scanned Hindi/English PDFs ===
if exist "C:\Program Files\Tesseract-OCR\tesseract.exe" echo Tesseract found.
if not exist "C:\Program Files\Tesseract-OCR\tesseract.exe" echo Tesseract NOT found. Install from https://github.com/UB-Mannheim/tesseract/wiki - tick "Hindi" in Additional language data, keep default folder.
echo.
echo === Downloading the UGC university list ===
%PY% run.py update-sources
if not exist cache mkdir cache
echo done> cache\setup_done.txt
echo.
echo Setup finished. Now double-click run_psc.bat or run_all.bat
goto end
:nopython
echo Python nahi mila. CMD me ye chala ke output bhejo:  where python   aur   where py
:end
pause
