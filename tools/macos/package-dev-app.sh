#!/bin/bash
# SPDX-License-Identifier: GPL-3.0-or-later
# Run with the official native Node distribution on PATH and its original LICENSE.
set -euo pipefail
if [[ $(uname -s) != Darwin || $# -lt 2 || $# -gt 3 || $1 != *.app || ! -s $2 ]]; then
  echo "Usage on macOS: package-dev-app.sh <new .app path> <Node distribution LICENSE> [compiled PE directory]" >&2
  exit 2
fi
umask 077
repo=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
parent=$(cd "$(dirname "$1")" && pwd)
out="$parent/$(basename "$1")"
[[ ! -e "$out" && ! -L "$out" ]] || { echo "Destination already exists" >&2; exit 1; }
node_license=$(cd "$(dirname "$2")" && pwd)/$(basename "$2")
pe=$(cd "${3:-$repo/native}" && pwd)
stage=$(mktemp -d "$parent/.megulit-build.XXXXXXXX")
trap 'rm -rf -- "$stage"' EXIT
mkdir "$stage/source"
# Archive a single commit. Untracked files and local edits in the frontend can
# otherwise end up embedded in the executable as well as in the resource tree.
git -C "$repo" archive --format=tar HEAD | tar -xf - -C "$stage/source"
source_dir="$stage/source"
export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$stage/target}"
# Without it a helper only starts on the macOS of the machine that built it. Info.plist names the same version, so an older
# system says what it needs.
export MACOSX_DEPLOYMENT_TARGET=12.0
features=custom-protocol
name='MeguLit Dev'
identifier=app.megulit.developer
if [[ ${MEGULIT_MACOS_RELEASE:-0} == 1 ]]; then
  features+=,macos-release
  name=MeguLit
  identifier=app.megulit
fi
(cd "$source_dir/desktop" && cargo build --release --locked --features "$features" --bin megulit)
app="$stage/MeguLit.app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
payload="$app/Contents/Resources/MeguLit"
bash "$source_dir/tools/macos/stage-shell.sh" "$CARGO_TARGET_DIR/release/megulit" "$payload" --wine
bash "$source_dir/tools/macos/stage-dev-runtime.sh" "$payload" "$pe"
cp "$source_dir/docs/macos-wine.md" "$app/Contents/Resources/"
if [[ "$name" == MeguLit ]]; then
  cp "$source_dir/tools/macos/MeguLit-macOS-Install.md" "$app/Contents/Resources/"
fi
mv "$payload/megulit" "$app/Contents/MacOS/MeguLit"
rmdir "$payload/validation"
cp "$node_license" "$payload/runtime/NODE-LICENSE.txt"
cp "$source_dir/LICENSE" "$source_dir/THIRD-PARTY.md" "$app/Contents/Resources/"
version=$(node -p 'require(process.argv[1]).version' "$source_dir/desktop/tauri.conf.json")
plist="$app/Contents/Info.plist"
plutil -create xml1 "$plist"
plutil -insert CFBundlePackageType -string APPL "$plist"
plutil -insert CFBundleInfoDictionaryVersion -string 6.0 "$plist"
plutil -insert CFBundleIdentifier -string "$identifier" "$plist"
plutil -insert CFBundleName -string "$name" "$plist"
plutil -insert CFBundleExecutable -string MeguLit "$plist"
plutil -insert CFBundleShortVersionString -string "$version" "$plist"
plutil -insert CFBundleVersion -string "$version" "$plist"
plutil -insert LSMinimumSystemVersion -string "$MACOSX_DEPLOYMENT_TARGET" "$plist"
plutil -insert NSHighResolutionCapable -bool YES "$plist"
plutil -lint "$plist"
# mkdir reserves a fresh name even if two builders used the same destination.
mkdir "$out"
mv "$app/Contents" "$out/"
codesign --force --deep --sign - "$out"
echo "Built $name: $out"
