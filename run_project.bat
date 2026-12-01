@echo off
title CampusConnect AI Project Starter
echo ==============================================
echo   Starting CampusConnect Full Stack Servers
echo ==============================================

set "BACKEND_PYTHON=%~dp0backend\venv\Scripts\python.exe"
if not exist "%BACKEND_PYTHON%" set "BACKEND_PYTHON=python"

echo [1/2] Starting Django Backend on http://127.0.0.1:8001 ...
start "CampusConnect Backend (Django)" powershell -NoExit -Command "$backend = '%~dp0backend'; $python = '%BACKEND_PYTHON%'; Set-Location $backend; & $python manage.py migrate --noinput; if ($?) { & $python manage.py runserver 127.0.0.1:8001 }"

echo [2/2] Starting Vite Frontend on http://localhost:5174 ...
start "CampusConnect Frontend (Vite)" powershell -NoExit -Command "Set-Location '%~dp0frontend'; npm.cmd run dev"

echo.
echo ==============================================
echo   Both services are now running!
echo   Frontend URL: http://localhost:5174/
echo   Backend API:  http://127.0.0.1:8001/api/lost-found/items/
echo ==============================================
timeout /t 5

