#!/bin/bash

# register.sh
# This script automatically detects the project path and registers the 
# WiseAccess Native Messaging Host for macOS and Linux.

SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" &> /dev/null && pwd )"
MANIFEST_FILE="com.company.tls_agent.json"
AGENT_FILE="agent.cjs"

# Detect OS and set targets
if [[ "$OSTYPE" == "darwin"* ]]; then
    # macOS
    TARGET_DIRS=(
        "$HOME/Library/Application Support/Google/Chrome/NativeMessagingHosts"
        "$HOME/Library/Application Support/Microsoft Edge/NativeMessagingHosts"
    )
elif [[ "$OSTYPE" == "linux-gnu"* ]]; then
    # Linux
    TARGET_DIRS=(
        "$HOME/.config/google-chrome/NativeMessagingHosts"
        "$HOME/.config/microsoft-edge/NativeMessagingHosts"
    )
else
    echo "Unsupported OS: $OSTYPE"
    exit 1
fi

# 1. Update the JSON manifest with the absolute path
# We use a temp file to avoid issues with sed/json on different platforms
TEMP_JSON=$(mktemp)
sed "s|\"<REPLACE_WITH_ABSOLUTE_PATH_TO_AGENT_BAT_OR_CJS>\"|\"$SCRIPT_DIR/$AGENT_FILE\"|g" "$SCRIPT_DIR/$MANIFEST_FILE" > "$TEMP_JSON"
mv "$TEMP_JSON" "$SCRIPT_DIR/$MANIFEST_FILE"

# 2. Create target directories and symlinks
for DIR in "${TARGET_DIRS[@]}"; do
    mkdir -p "$DIR"
    ln -sf "$SCRIPT_DIR/$MANIFEST_FILE" "$DIR/$MANIFEST_FILE"
    echo "Registered in: $DIR"
done

echo "Success! Native host registered for macOS/Linux."
echo "Please restart your browser to apply changes."
