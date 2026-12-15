#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PLUGIN_TARGET="${HOME}/.gemini/config/plugins/unity-wireless-deployer"
IDE_EXT_DIR="${HOME}/.antigravity-ide/extensions"

echo "==> Universal Wireless Android Deployer Installer (macOS / Linux)"

# 1. Copy/sync plugin into ~/.gemini/config/plugins/unity-wireless-deployer if cloned elsewhere
if [ "${SCRIPT_DIR}" != "${PLUGIN_TARGET}" ]; then
  mkdir -p "$(dirname "${PLUGIN_TARGET}")"
  if command -v rsync >/dev/null 2>&1; then
    rsync -a --exclude node_modules --exclude .git --exclude PlatformTools~ "${SCRIPT_DIR}/" "${PLUGIN_TARGET}/"
  else
    rm -rf "${PLUGIN_TARGET}"
    mkdir -p "${PLUGIN_TARGET}"
    cp -R "${SCRIPT_DIR}/." "${PLUGIN_TARGET}/"
    rm -rf "${PLUGIN_TARGET}/.git" "${PLUGIN_TARGET}/mcp-server/node_modules"
  fi
  echo "[1/3] Installed Antigravity plugin -> ${PLUGIN_TARGET}"
else
  echo "[1/3] Plugin already at ${PLUGIN_TARGET}"
fi

# 2. Install MCP Server Node dependencies (and build dist if missing)
if ! command -v node >/dev/null 2>&1; then
  echo "ERROR: Node.js (>= 18) is required. Install it from https://nodejs.org or 'brew install node'." >&2
  exit 1
fi

cd "${PLUGIN_TARGET}/mcp-server"
if [ ! -f "dist/index.js" ] || [ ! -f "dist/ui/app.html" ]; then
  echo "[2/3] Installing full dependencies & building mcp-server..."
  npm ci
  npm run build
else
  echo "[2/3] Installing mcp-server runtime dependencies..."
  npm ci --omit=dev
fi

# 3. Install Antigravity IDE Left Activity Bar extension
EXT_SRC="${PLUGIN_TARGET}/vscode-extension"
if [ -f "${EXT_SRC}/package.json" ]; then
  EXT_META="$(node -e "const p=require('${EXT_SRC}/package.json'); console.log(p.publisher + '.' + p.name + '-' + p.version);")"
  EXT_DST="${IDE_EXT_DIR}/${EXT_META}"
  mkdir -p "${IDE_EXT_DIR}"
  rm -rf "${IDE_EXT_DIR}/bhavesh.unity-wireless-deployer-ide-"*
  cp -R "${EXT_SRC}" "${EXT_DST}"
  node -e "const fs=require('fs'); fs.writeFileSync('${EXT_DST}/plugin-root.json', JSON.stringify({pluginRoot:'${PLUGIN_TARGET}'}, null, 2));"
  echo "[3/3] Installed Antigravity IDE Activity Bar extension -> ${EXT_DST}"
fi

echo ""
echo "Done! Next steps:"
echo "  1. Reload Antigravity IDE (Cmd+Shift+P -> 'Developer: Reload Window') to see the left Activity Bar icon."
echo "  2. In Antigravity Chat, enable the plugin in Plugins/Customizations if needed, or ask: 'Open wireless deployer'."
