#!/usr/bin/env bash
# Install node deps OFF Google Drive and symlink them into app/ (Drive must not hold node_modules / .svelte-kit).
set -euo pipefail
APP="$(cd "$(dirname "$0")/../app" && pwd)"
CACHE="$HOME/.cache/sporcle-dailies/node/worldplay-ru"
mkdir -p "$CACHE/svelte-kit" "$CACHE/node_modules"
[ -e "$APP/node_modules" ] || ln -s "$CACHE/node_modules" "$APP/node_modules"
[ -e "$APP/.svelte-kit" ] || ln -s "$CACHE/svelte-kit" "$APP/.svelte-kit"
cd "$APP" && npm install
