@echo off
title CampusConnect AI Project Starter
echo ==============================================
echo   Starting CampusConnect Full Stack Servers
echo ==============================================

echo [1/2] Starting Django Backend on http://127.0.0.1:8001 ...
start "CampusConnect Backend (Django)" cmd /k "cd /d %~dp0backend && venv\Scripts\python.exe manage.py runserver 127.0.0.1:8001"

echo [2/2] Starting Vite Frontend on http://localhost:5173 ...
start "CampusConnect Frontend (Vite)" cmd /k "cd /d %~dp0frontend && npm run dev"

echo.
echo ==============================================
echo   Both services are now running!
echo   Frontend URL: http://localhost:5173/
echo   Backend API:  http://127.0.0.1:8001/api/lost-found/items/
echo ==============================================
timeout /t 5

