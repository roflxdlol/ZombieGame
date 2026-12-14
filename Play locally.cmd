@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>nul
if not errorlevel 1 (
  node.exe play.cjs --open
  goto end
)
if exist "C:\Program Files\WindowsApps\OpenAI.Codex_26.1212.2500.0_x64__2p2nqsd0c76g0\app\resources\cua_node\bin\node.exe" (
  "C:\Program Files\WindowsApps\OpenAI.Codex_26.1212.2500.0_x64__2p2nqsd0c76g0\app\resources\cua_node\bin\node.exe" play.cjs --open
  goto end
)
for /f "usebackq delims=" %%D in (`powershell.exe -NoProfile -Command "Get-AppxPackage -Name OpenAI.Codex | Select-Object -First 1 -ExpandProperty InstallLocation"`) do (
  if exist "%%D\app\resources\cua_node\bin\node.exe" (
    "%%D\app\resources\cua_node\bin\node.exe" play.cjs --open
    goto end
  )
)
echo Node.js was not found. See README.md for alternative local servers.
:end
pause
