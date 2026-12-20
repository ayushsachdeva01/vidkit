@echo off
setlocal
cd /d "%~dp0"

echo ================================================
echo          VIDKIT - BUILD SCRIPT
echo ================================================
echo.

for %%F in (ffmpeg.exe ffprobe.exe ffplay.exe) do (
  if not exist "bin\%%F" (
    echo ERROR: bin\%%F is missing.
    echo Put all three FFmpeg executables into the bin folder.
    pause
    exit /b 1
  )
)

if not exist "web\assets\logo.png" (
  echo ERROR: web\assets\logo.png is missing.
  pause
  exit /b 1
)

py -m pip install -r requirements.txt
if errorlevel 1 (
  echo.
echo ERROR: Could not install Python requirements.
  pause
  exit /b 1
)

py -m PyInstaller --noconfirm --clean --onefile --windowed ^
  --name "VidKit" ^
  --add-data "web;web" ^
  --add-binary "bin\ffmpeg.exe;bin" ^
  --add-binary "bin\ffprobe.exe;bin" ^
  --add-binary "bin\ffplay.exe;bin" ^
  app.py

if errorlevel 1 (
  echo.
  echo BUILD FAILED.
  pause
  exit /b 1
)

echo.
echo ================================================
echo BUILD COMPLETE!
echo.
echo dist\VidKit.exe
echo ================================================
pause
