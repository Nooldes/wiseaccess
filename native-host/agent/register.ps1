# register.ps1
# This script automatically detects the project path and registers the 
# WiseAccess Native Messaging Host in the Windows Registry.

$scriptPath = $PSScriptRoot
$batchPath = Join-Path $scriptPath "agent.bat"
$manifestPath = Join-Path $scriptPath "com.company.tls_agent.json"

# 1. Update the JSON manifest with the correct absolute path
$manifest = Get-Content $manifestPath | ConvertFrom-Json
$manifest.path = $batchPath.Replace("\", "\\")
$manifest | ConvertTo-Json | Set-Content $manifestPath

# 2. Register in Windows Registry
$registryPath = "HKCU:\Software\Google\Chrome\NativeMessagingHosts\com.company.tls_agent"
if (!(Test-Path $registryPath)) {
    New-Item -Path $registryPath -Force
}
Set-ItemProperty -Path $registryPath -Name "(Default)" -Value $manifestPath

Write-Host "Success! Native host registered at: $batchPath" -ForegroundColor Green
Write-Host "Please restart Chrome to apply changes." -ForegroundColor Yellow
