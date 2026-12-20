@echo off
setlocal EnableExtensions EnableDelayedExpansion
cd /d "%~dp0"
set "PYEXE="
for /f "delims=" %%P in ('py -c "import sys; print(sys.executable)" 2^>nul') do set "PYEXE=%%P"

title VidKit - Developer Console
color 0A

:menu
cls
echo.
echo  ============================================================
echo                 VIDKIT - DEV CONSOLE
echo  ============================================================
echo.
echo    [1]  Build Production EXE
echo    [2]  Launch Development App
echo    [3]  Build + Launch Production EXE
echo    [4]  Check Environment
echo    [5]  Test FFmpeg / FFprobe
echo    [6]  Clean Build Files
echo    [7]  Open Project Folder
echo    [8]  Open Output / Builds Folder
echo    [9]  Reinstall Python Dependencies
echo    [0]  Exit
echo.
echo  ------------------------------------------------------------
echo  Put ffmpeg.exe, ffprobe.exe and ffplay.exe in .\bin\
echo  ------------------------------------------------------------
echo.
choice /C 1234567890 /N /M "  Select an option: "

if errorlevel 10 goto :exit
if errorlevel 9 goto :deps
if errorlevel 8 goto :outputs
if errorlevel 7 goto :project
if errorlevel 6 goto :clean
if errorlevel 5 goto :ffmpeg
if errorlevel 4 goto :check
if errorlevel 3 goto :buildlaunch
if errorlevel 2 goto :devlaunch
if errorlevel 1 goto :build

:build
cls
echo.
echo  [ BUILD PRODUCTION EXE ]
echo  ------------------------------------------------------------
call :check_ffmpeg
if errorlevel 1 pause & goto menu

call :ensure_pyinstaller
if errorlevel 1 pause & goto menu
call :prepare_icon
if errorlevel 1 pause & goto menu

if exist "dist\VidKit.exe" (
    echo.
    echo  Existing EXE will be replaced.
)

echo.
echo  Building...
"!PYEXE!" -m PyInstaller --noconfirm --clean --onefile --windowed ^
  --name "VidKit" ^
  --icon "web\assets\logo.ico" ^
  --add-data "web;web" ^
  --add-binary "bin\ffmpeg.exe;bin" ^
  --add-binary "bin\ffprobe.exe;bin" ^
  --add-binary "bin\ffplay.exe;bin" ^
  app.py

if errorlevel 1 (
    echo.
    echo  [ERROR] Build failed.
    pause
    goto menu
)

echo.
echo  ============================================================
echo   BUILD SUCCESSFUL
echo.
echo   dist\VidKit.exe
echo  ============================================================
pause
goto menu

:devlaunch
cls
echo.
echo  [ LAUNCH DEVELOPMENT APP ]
echo  ------------------------------------------------------------
call :check_ffmpeg
if errorlevel 1 pause & goto menu
call :ensure_deps
if errorlevel 1 pause & goto menu

echo.
echo  Launching app without keeping this terminal attached...
echo.
if defined PYEXE (
    for %%P in ("!PYEXE!") do set "PYDIR=%%~dpP"
    if exist "!PYDIR!pythonw.exe" (
        start "" /b "!PYDIR!pythonw.exe" app.py
    ) else (
        start "" /b "!PYEXE!" app.py
    )
) else (
    echo  [ERROR] Python could not be located.
    pause
    goto menu
)
echo  App launched.
timeout /t 2 /nobreak >nul
goto menu

:buildlaunch
call :build_internal
if errorlevel 1 pause & goto menu
cls
echo.
echo  [ LAUNCHING PRODUCTION EXE ]
echo  ------------------------------------------------------------
start "" /b "dist\VidKit.exe"
echo  App launched.
timeout /t 2 /nobreak >nul
goto menu

:check
cls
echo.
echo  [ ENVIRONMENT CHECK ]
echo  ------------------------------------------------------------
echo.
where py >nul 2>&1
if errorlevel 1 (
    echo  [FAIL] Python launcher ^(py^) not found.
) else (
    echo  [ OK ] Python launcher found.
    if defined PYEXE (echo  [ OK ] Using: !PYEXE! & "!PYEXE!" --version) else py --version
)
echo.
if exist "app.py" (echo  [ OK ] app.py found.) else (echo  [FAIL] app.py missing.)
if exist "web\index.html" (echo  [ OK ] Web UI found.) else (echo  [FAIL] web\index.html missing.)
if exist "web\assets\logo.png" (echo  [ OK ] Logo found.) else (echo  [WARN] Logo missing.)
if exist "web\fonts\FiraSans-Regular.ttf" (echo  [ OK ] Fira Sans found.) else (echo  [WARN] Fira Sans missing.)
echo.
call :check_ffmpeg
echo.
if defined PYEXE ("!PYEXE!" -c "import webview; print('[ OK ] pywebview '+webview.__version__)" 2>nul) else (py -c "import webview; print('[ OK ] pywebview '+webview.__version__)" 2>nul)
if errorlevel 1 (
    echo  [WARN] pywebview is not installed in the selected Python environment.
    echo  Run option 9 to install/repair it.
)
echo.
echo  Press any key to return.
pause >nul
goto menu

:ffmpeg
cls
echo.
echo  [ FFMPEG CHECK ]
echo  ------------------------------------------------------------
call :check_ffmpeg
echo.
if exist "bin\ffmpeg.exe" (
    echo  FFmpeg version:
    "bin\ffmpeg.exe" -hide_banner -version 2>nul | findstr /B /C:"ffmpeg version"
)
echo.
if exist "bin\ffprobe.exe" (
    echo  FFprobe version:
    "bin\ffprobe.exe" -hide_banner -version 2>nul | findstr /B /C:"ffprobe version"
)
echo.
echo  All three binaries are bundled into the production EXE.
pause
goto menu

:clean
cls
echo.
echo  [ CLEAN BUILD FILES ]
echo  ------------------------------------------------------------
echo  This removes generated PyInstaller/build output.
echo.
choice /C YN /N /M "  Continue? [Y/N]: "
if errorlevel 2 goto menu
if exist "build" rmdir /s /q "build"
if exist "dist" rmdir /s /q "dist"
if exist "__pycache__" rmdir /s /q "__pycache__"
del /q "VidKit.spec" 2>nul
echo.
echo  Clean complete.
pause
goto menu

:project
start "" explorer.exe "%~dp0"
goto menu

:outputs
if not exist "dist" mkdir "dist"
start "" explorer.exe "%~dp0dist"
goto menu

:deps
cls
echo.
echo  [ INSTALL / REPAIR PYTHON DEPENDENCIES ]
echo  ------------------------------------------------------------
if not defined PYEXE goto :prepare_icon
if not exist "web\assets\logo.png" (
    echo.
    echo  [ERROR] web\assets\logo.png is missing.
    echo  Cannot set the EXE icon.
    exit /b 1
)
echo.
echo  Creating EXE icon from web\assets\logo.png...
"!PYEXE!" -c "import struct; from pathlib import Path; p=Path(r'web\assets\logo.png'); d=p.read_bytes(); w,h=struct.unpack('>II',d[16:24]); w=min(w,256); h=min(h,256); out=Path(r'web\assets\logo.ico'); out.write_bytes(struct.pack('<HHHBBBBHHII',0,1,1,0 if w>=256 else w,0 if h>=256 else h,0,0,1,32,len(d),22)+d)" 2>nul
if exist "web\assets\logo.ico" (
    echo  [ OK ] web\assets\logo.ico ready.
    exit /b 0
)
echo  [ERROR] Could not create web\assets\logo.ico.
exit /b 1

:no_python
"!PYEXE!" -m pip install --upgrade pip
if errorlevel 1 echo  [WARN] pip upgrade failed.
"!PYEXE!" -m pip install -r requirements.txt
if errorlevel 1 "!PYEXE!" -m pip install --user -r requirements.txt
if errorlevel 1 (
    echo.
    echo  [ERROR] Dependency installation failed.
) else (
    echo.
    echo  Dependencies are ready.
)
pause
goto menu

:check_ffmpeg
set "BAD=0"
if not exist "bin\ffmpeg.exe" (
    echo  [FAIL] bin\ffmpeg.exe missing.
    set "BAD=1"
) else echo  [ OK ] bin\ffmpeg.exe
if not exist "bin\ffprobe.exe" (
    echo  [FAIL] bin\ffprobe.exe missing.
    set "BAD=1"
) else echo  [ OK ] bin\ffprobe.exe
if not exist "bin\ffplay.exe" (
    echo  [FAIL] bin\ffplay.exe missing.
    set "BAD=1"
) else echo  [ OK ] bin\ffplay.exe
exit /b %BAD%

:ensure_deps
"!PYEXE!" -c "import webview" >nul 2>&1
if errorlevel 1 (
    echo  pywebview is missing in !PYEXE!. Installing requirements...
    "!PYEXE!" -m pip install -r requirements.txt
    if errorlevel 1 "!PYEXE!" -m pip install --user -r requirements.txt
    if errorlevel 1 exit /b 1
)
exit /b 0

:ensure_pyinstaller
"!PYEXE!" -c "import PyInstaller" >nul 2>&1
if errorlevel 1 (
    echo  PyInstaller is missing in !PYEXE!. Installing requirements...
    "!PYEXE!" -m pip install -r requirements.txt
    if errorlevel 1 "!PYEXE!" -m pip install --user -r requirements.txt
    if errorlevel 1 exit /b 1
)
exit /b 0

:build_internal
call :check_ffmpeg
if errorlevel 1 exit /b 1
call :ensure_pyinstaller
if errorlevel 1 exit /b 1
call :prepare_icon
if errorlevel 1 exit /b 1
"!PYEXE!" -m PyInstaller --noconfirm --clean --onefile --windowed ^
  --name "VidKit" ^
  --icon "web\assets\logo.ico" ^
  --add-data "web;web" ^
  --add-binary "bin\ffmpeg.exe;bin" ^
  --add-binary "bin\ffprobe.exe;bin" ^
  --add-binary "bin\ffplay.exe;bin" ^
  app.py
if errorlevel 1 exit /b 1
exit /b 0

:prepare_icon
if not exist "web\assets\logo.png" (
    echo.
    echo  [ERROR] web\assets\logo.png is missing.
    echo  Cannot set the EXE icon.
    exit /b 1
)
echo.
echo  Creating EXE icon from web\assets\logo.png...
"!PYEXE!" -c "import struct; from pathlib import Path; p=Path(r'web\assets\logo.png'); d=p.read_bytes(); w,h=struct.unpack('>II',d[16:24]); w=min(w,256); h=min(h,256); out=Path(r'web\assets\logo.ico'); out.write_bytes(struct.pack('<HHHBBBBHHII',0,1,1,0 if w>=256 else w,0 if h>=256 else h,0,0,1,32,len(d),22)+d)" 2>nul
if exist "web\assets\logo.ico" (
    echo  [ OK ] web\assets\logo.ico ready.
    exit /b 0
)
echo  [ERROR] Could not create web\assets\logo.ico.
exit /b 1

:no_python
echo.
echo  [ERROR] Could not locate a Python interpreter.
pause
goto menu

:exit
cls
echo.
echo  Goodbye.
echo.
endlocal
exit /b 0
