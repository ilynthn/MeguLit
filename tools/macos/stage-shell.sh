#!/bin/bash
# SPDX-License-Identifier: GPL-3.0-or-later
# Stage the unsigned developer shell in a new directory with its own empty data root.
set -euo pipefail
if [[ $(uname -s) != Darwin || $# -lt 2 || $# -gt 3 || ($# == 3 && $3 != --wine) ]]; then
  echo "Usage on macOS: stage-shell.sh <compiled megulit> <new directory>" >&2
  exit 2
fi
repo=$(cd "$(dirname "$0")/../.." && pwd)
node_bin=$(node -p 'process.execPath')
node -e "require('node:sqlite')"
[[ -x "$1" ]]
umask 077
mkdir "$2"
dest=$(cd "$2" && pwd)
mkdir "$dest/runtime" "$dest/validation"
xcrun swiftc -target "$(uname -m)-apple-macos12.0" -parse-as-library -O "$repo/desktop/macos/Capture.swift" -o "$dest/runtime/megulit-capture"
cp "$node_bin" "$dest/runtime/node"
cp "$1" "$dest/megulit"
bash "$repo/tools/macos/stage-dictionaries.sh" "$dest/runtime" "${3:-}"
for tree in core services web "The Seed"; do
  ditto "$repo/$tree" "$dest/$tree"
done
bash "$repo/tools/macos/build-key-vault.sh" "$dest/native"
echo "Staged macOS shell: $dest/megulit"
