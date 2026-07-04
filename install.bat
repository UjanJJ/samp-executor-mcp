@echo off
REM ============================================================
REM  samp-mcp — One-click installer for Windows
REM  - Auto-finds GTA SA install path
REM  - Verifies moonloader/ folder exists
REM  - Clones repo, runs npm install + build
REM  - Copies connector.lua + ws-client.lua to moonloader/
REM  - Offers to set up Claude Code MCP config
REM ============================================================

setlocal enabledelayedexpansion
title samp-mcp installer

echo.
echo ============================================================
echo   samp-mcp installer
echo   MCP server bridging AI clients to SAMP 0.3.7 R3
echo ============================================================
echo.

REM ---- Step 1: find GTA SA install path ----
echo [1/6] Searching for GTA San Andreas install path...
set "GTA_DIR="

REM Try common locations
for %%P in (
  "C:\Program Files\GTA San Andreas"
  "C:\Program Files (x86)\GTA San Andreas"
  "D:\Games\GTA San Andreas"
  "D:\GTA San Andreas"
  "E:\GTA San Andreas"
  "C:\Games\GTA San Andreas"
) do (
  if exist "%%~P\gta_sa.exe" (
    set "GTA_DIR=%%~P"
    echo       Found: !GTA_DIR!
    goto :found_gta
  )
)

REM Try registry
for /f "tokens=2,*" %%A in ('reg query "HKLM\SOFTWARE\Rockstar Games\GTA San Andreas" /v "Installation Directory" 2^>nul') do set "GTA_DIR=%%B"
if not defined GTA_DIR (
  for /f "tokens=2,*" %%A in ('reg query "HKLM\SOFTWARE\WOW6432Node\Rockstar Games\GTA San Andreas" /v "Installation Directory" 2^>nul') do set "GTA_DIR=%%B"
)

:found_gta
if not defined GTA_DIR (
  echo.
  echo [!] Could not auto-detect GTA San Andreas install path.
  echo     Please enter the full path manually:
  set /p "GTA_DIR=GTA SA path: "
)

if not exist "%GTA_DIR%\gta_sa.exe" (
  echo [!] gta_sa.exe not found in %GTA_DIR%
  echo     Make sure this is your GTA San Andreas install folder.
  pause
  exit /b 1
)

echo     Using: %GTA_DIR%

REM ---- Step 2: verify moonloader ----
echo.
echo [2/6] Checking for moonloader/ folder...
if not exist "%GTA_DIR%\moonloader" (
  echo [!] moonloader folder not found at %GTA_DIR%\moonloader
  echo     Make sure Moonloader is installed: https://gtaforums.com/topic/890552-moonloader/
  echo.
  set /p "CONT=Continue anyway? (y/n): "
  if /i not "!CONT!"=="y" exit /b 1
) else (
  echo     moonloader/ found at %GTA_DIR%\moonloader
)

REM ---- Step 3: check Node.js ----
echo.
echo [3/6] Checking Node.js...
where node >nul 2>nul
if errorlevel 1 (
  echo [!] Node.js not found. Install Node.js 18+ from https://nodejs.org/
  pause
  exit /b 1
)
for /f "tokens=*" %%V in ('node --version') do set "NODE_VER=%%V"
echo     Node.js version: %NODE_VER%

REM ---- Step 4: clone or update samp-mcp ----
echo.
echo [4/6] Cloning samp-mcp repo...
set "INSTALL_DIR=%USERPROFILE%\samp-mcp"
if exist "%INSTALL_DIR%" (
  echo     Already exists at %INSTALL_DIR%, pulling latest...
  cd /d "%INSTALL_DIR%"
  git pull
) else (
  git clone https://github.com/UjanJJ/samp-executor-mcp.git "%INSTALL_DIR%"
  cd /d "%INSTALL_DIR%"
)

REM ---- Step 5: install deps + build ----
echo.
echo [5/6] Installing dependencies and building...
call npm install
if errorlevel 1 (
  echo [!] npm install failed
  pause
  exit /b 1
)
call npm run build
if errorlevel 1 (
  echo [!] npm run build failed
  pause
  exit /b 1
)
echo     Build complete.

REM ---- Step 6: copy connector to moonloader ----
echo.
echo [6/6] Copying connector.lua to moonloader/...
if not exist "%GTA_DIR%\moonloader" mkdir "%GTA_DIR%\moonloader"
copy /Y "%INSTALL_DIR%\connector\connector.lua" "%GTA_DIR%\moonloader\connector.lua" >nul
copy /Y "%INSTALL_DIR%\connector\ws-client.lua" "%GTA_DIR%\moonloader\ws-client.lua" >nul
echo     Copied connector.lua and ws-client.lua to %GTA_DIR%\moonloader\

REM ---- Save GTA_DIR for connector ----
setx GTA_SA_DIR "%GTA_DIR%" >nul
echo     Set GTA_SA_DIR env var to %GTA_DIR%

REM ---- Optional: configure Claude Code ----
echo.
echo ============================================================
echo   Installation complete!
echo ============================================================
echo.
echo   MCP server path: %INSTALL_DIR%\dist\index.js
echo   Connector path:  %GTA_DIR%\moonloader\connector.lua
echo.
echo   Next steps:
echo   1. Run the MCP server: cd %INSTALL_DIR% ^&^& node dist\index.js
echo   2. Add this snippet to your AI client's MCP config:
echo.
echo      {
echo        "mcpServers": {
echo          "samp-mcp": {
echo            "command": "node",
echo            "args": ["%INSTALL_DIR%\dist\index.js"]
echo          }
echo        }
echo      }
echo.
echo   3. Launch GTA SA + SAMP — connector auto-connects.
echo   4. Open http://127.0.0.1:16385/ for the live dashboard.
echo.
set /p "CONFIG_CLAUDE=Configure Claude Code .mcp.json automatically? (y/n): "
if /i "!CONFIG_CLAUDE!"=="y" (
  if exist "%USERPROFILE%\.claude.json" (
    echo     ~/.claude.json already exists — edit it manually to add samp-mcp.
  ) else (
    (
      echo {
      echo   "mcpServers": {
      echo     "samp-mcp": {
      echo       "command": "node",
      echo       "args": ["%INSTALL_DIR%\dist\index.js"]
      echo     }
      echo   }
      echo }
    ) > "%USERPROFILE%\.claude.json"
    echo     Created %USERPROFILE%\.claude.json with samp-mcp config.
  )
)
echo.
pause
