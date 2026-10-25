@echo off
setlocal
if not exist .venv\Scripts\python.exe (
  echo Creating Scrapling virtual environment...
  py -3 -m venv .venv || python -m venv .venv
  call .venv\Scripts\activate.bat
  python -m pip install --upgrade pip
  python -m pip install -r scrapling-service\requirements.txt
  scrapling install
) else (
  call .venv\Scripts\activate.bat
)
python scrapling-service\server.py
