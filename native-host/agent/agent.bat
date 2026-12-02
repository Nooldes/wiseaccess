@echo off
:: Windows launcher for the Node.js agent.
:: This batch file is required because Windows cannot execute .cjs files directly via Native Messaging.
node "%~dp0agent.cjs" %*
