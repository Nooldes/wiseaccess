#!/bin/bash

# WiseAccess Universal Sensor Installer (macOS/Linux)
# Automates absolute path injection and multi-browser registration.

echo "[WiseAccess] Starting Universal Sensor Setup..."

# 1. Get the absolute path of this directory
BASE_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" &> /dev/null && pwd )"
HOST_PATH="$BASE_DIR/tls_agent"
MANIFEST="$BASE_DIR/com.company.tls_agent.json"

echo "[WiseAccess] Host Path: $HOST_PATH"

# 2. Update the Manifest Path
if [[ ! -f "$MANIFEST" ]]; then
    echo "[ERROR] Manifest file not found!"
    exit 1
fi

# Use sed to update the path in the JSON
sed -i '' "s|\"path\": \".*\"|\"path\": \"$HOST_PATH\"|" "$MANIFEST"
echo "[WiseAccess] Manifest updated with absolute path."

# 3. Register for Browsers (macOS standard paths)
echo "[WiseAccess] Registering for Chromium Browsers..."

REG_NAME="com.company.tls_agent.json"
TARGET_DIRS=(
    "$HOME/Library/Application Support/Google/Chrome/NativeMessagingHosts"
    "$HOME/Library/Application Support/Microsoft Edge/NativeMessagingHosts"
    "$HOME/Library/Application Support/BraveSoftware/Brave-Browser/NativeMessagingHosts"
    "$HOME/Library/Application Support/Vivaldi/NativeMessagingHosts"
)

for dir in "${TARGET_DIRS[@]}"; do
    mkdir -p "$dir"
    ln -sf "$MANIFEST" "$dir/$REG_NAME"
    echo "[WiseAccess] Registered for: $(basename "$(dirname "$dir")")"
done

echo "[WiseAccess] Setup Complete! You can now enable the extension in your browser."
