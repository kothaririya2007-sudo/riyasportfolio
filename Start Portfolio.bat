@echo off
title Riya Portfolio
cd /d "%~dp0"
if exist "%~dp0runtime\node.exe" (
  "%~dp0runtime\node.exe" "%~dp0scripts\serve.mjs" --open
) else (
  where node >nul 2>nul
  if errorlevel 1 (
    echo Please install Node.js LTS from https://nodejs.org and try again.
  ) else (
    node "%~dp0scripts\serve.mjs" --open
  )
)
pause
