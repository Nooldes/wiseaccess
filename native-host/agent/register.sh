#!/bin/bash

# register.sh
# This script automatically detects the project path and registers the
# WiseAccess Native Messaging Host for macOS and Linux.

SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" &> /dev/null && pwd )"
MANIFEST_FILE="com.company.tls_agent.json"

# Detect OS and set targets
if [[ "$OSTYPE" == "darwin"* ]]; then
    # macOS
    INSTALL_DIR="$HOME/Library/Application Support/WiseAccess/native-host"
    mkdir -p "$INSTALL_DIR"

    NODE_PATH="$(command -v node)"

    if [ -z "$NODE_PATH" ]; then
        echo "Node not found. Install Node before registering native host."
        exit 1
    fi

    sed -i '' "s|NODE_PATH_HERE|$NODE_PATH|" agent.sh > "$INSTALL_DIR/agent.sh"

    cp "$SCRIPT_DIR/agent.sh" "$INSTALL_DIR/"
    cp "$SCRIPT_DIR/agent.cjs" "$INSTALL_DIR/"
    cp "$SCRIPT_DIR/$MANIFEST_FILE" "$INSTALL_DIR/"
    cp "$SCRIPT_DIR/user_config.json" "$INSTALL_DIR/"

    chmod +x "$INSTALL_DIR/agent.sh"

    TARGET_AGENT="$INSTALL_DIR/agent.sh"
    MANIFEST_PATH="$INSTALL_DIR/$MANIFEST_FILE"


    TARGET_DIRS=(
        "$HOME/Library/Application Support/Google/Chrome/NativeMessagingHosts"
        "$HOME/Library/Application Support/Microsoft Edge/NativeMessagingHosts"
    )
else
    echo "Unsupported OS: $OSTYPE"
    exit 1
fi

# 1. Update the JSON manifest with the absolute path
# We use a temp file to avoid issues with sed/json on different platforms
TEMP_JSON=$(mktemp)
sed "s|\"<REPLACE_WITH_ABSOLUTE_PATH_TO_AGENT_BAT_OR_SH>\"|\"$TARGET_AGENT\"|g" "$MANIFEST_PATH" > "$TEMP_JSON"
mv "$TEMP_JSON" "$MANIFEST_PATH"

# 2. Create target directories and symlinks
for DIR in "${TARGET_DIRS[@]}"; do
    mkdir -p "$DIR"
    ln -sf "$MANIFEST_PATH" "$DIR/$MANIFEST_FILE"
    echo "Registered in: $DIR"
done

echo "Success! Native host registered for macOS/Linux."
echo "Please restart your browser to apply changes."
