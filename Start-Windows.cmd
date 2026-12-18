@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
    where py >nul 2>nul
    if errorlevel 1 (
        python -m venv .venv
    ) else (
        py -3 -m venv .venv
    )
)
if not exist ".venv\Scripts\python.exe" goto failed
set "PY=.venv\Scripts\python.exe"
"%PY%" -c "import sys; assert sys.version_info >= (3,11)" 2>nul
if errorlevel 1 goto failed
"%PY%" -c "import torch, sklearn, pandas, scipy, streamlit, plotly" 2>nul
if errorlevel 1 (
    echo Installing dependencies in .venv. Internet is needed on first use.
    "%PY%" -m pip install -r requirements.txt
    if errorlevel 1 goto failed
)
"%PY%" -m streamlit run app.py --server.address 127.0.0.1 --browser.gatherUsageStats false
if errorlevel 1 goto failed
exit /b 0
:failed
echo Setup failed. Check the message above and follow README.md with 64-bit Python 3.12.
pause
exit /b 1
