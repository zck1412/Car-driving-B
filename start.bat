@echo off
cd /d "%~dp0"
echo Starting 600 Cau Hoi Sat Hach Lai Xe Quizizz at http://localhost:8766 ...
python server.py --port 8766 --open
pause
