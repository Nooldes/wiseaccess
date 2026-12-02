@echo off
SETLOCAL EnableDelayedExpansion

:: Setup script for Chrome native messaging host
:: Registers absolute paths and whitelists extension IDs

echo [WiseAccess] Starting setup...

:: Get absolute path of the agent script
set "BASE_DIR=%~dp0"
set "HOST_PATH=%BASE_DIR%agent\agent.bat"
:: Escape backslashes for JSON
set "JSON_PATH=!HOST_PATH:\=\\!"

echo [WiseAccess] Host Path: %HOST_PATH%

:: Update manifest path in agent subfolder
set "MANIFEST=%BASE_DIR%agent\com.company.tls_agent.json"
if not exist "%MANIFEST%" (
    echo [ERROR] Manifest not found at: %MANIFEST%
    exit /b 1
)

:: Inject absolute path into manifest JSON
powershell -Command "$json = Get-Content '%MANIFEST%' | ConvertFrom-Json; $json.path = '%JSON_PATH%'; $json | ConvertTo-Json | Set-Content '%MANIFEST%'"

:: Register for Chromium browsers in Registry
set "REG_KEY=com.company.tls_agent"

:: Chrome
REG ADD "HKCU\Software\Google\Chrome\NativeMessagingHosts\%REG_KEY%" /ve /t REG_SZ /d "%MANIFEST%" /f >nul
:: Edge
REG ADD "HKCU\Software\Microsoft\Edge\NativeMessagingHosts\%REG_KEY%" /ve /t REG_SZ /d "%MANIFEST%" /f >nul
:: Brave
REG ADD "HKCU\Software\BraveSoftware\Brave-Browser\NativeMessagingHosts\%REG_KEY%" /ve /t REG_SZ /d "%MANIFEST%" /f >nul
:: Vivaldi
REG ADD "HKCU\Software\Vivaldi\NativeMessagingHosts\%REG_KEY%" /ve /t REG_SZ /d "%MANIFEST%" /f >nul

echo [WiseAccess] Registered for Chrome, Edge, Brave, and Vivaldi.
echo [WiseAccess] Done.
pause
