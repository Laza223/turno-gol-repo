#!/bin/sh
# Uso: sh shoot.sh <archivo.html> <id> [<id>...]  → <archivo>-<id>.png a 390 px (2x)
f="$1"; shift
dir="$(cd "$(dirname "$f")" && pwd -W)"
for id in "$@"; do
  "/c/Program Files/Google/Chrome/Application/chrome.exe" --headless=new --disable-gpu --allow-file-access-from-files --virtual-time-budget=4000 --hide-scrollbars \
    --force-device-scale-factor=2 --window-size=390,844 \
    --screenshot="$dir/${f%.html}-$id.png" "file:///$dir/$f?solo=$id" >/dev/null 2>&1
done
