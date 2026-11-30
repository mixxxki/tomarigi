@echo off
chcp 65001 > nul
cd /d %~dp0
where node > nul 2>&1 || (echo Node.js is not installed. Get it from https://nodejs.org/ & pause & exit /b)
start "" http://localhost:3000
node server.js
pause
