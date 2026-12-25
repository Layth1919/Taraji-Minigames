@echo off
cd /d "%~dp0"

set PY=
python --version >nul 2>&1 && set PY=python
if not defined PY py --version >nul 2>&1 && set PY=py
if not defined PY (
  echo Python mouch installe. Nazzlou men python.org w cocher "Add Python to PATH".
  pause
  exit /b 1
)

echo Site: http://localhost:8000
echo Khalli l fenetre hedhi ma7loula. Sakkerha bech twa9af l site.
start "" http://localhost:8000
%PY% -m http.server 8000
pause
