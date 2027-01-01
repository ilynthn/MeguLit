#!/bin/bash
# SPDX-License-Identifier: GPL-3.0-or-later
# Opens a packaged MeguLit with a new profile and clicks every button of its top bar with a real mouse.
# For CI machines only: it takes the mouse, and closes the MeguLit it opened.
set -euo pipefail
if [[ $(uname -s) != Darwin || $# -ne 2 || ! -d $1 ]]; then
  echo "Usage on macOS: test-top-bar.sh <MeguLit.app> <new folder for screenshots>" >&2
  exit 2
fi
[[ ${CI:-} == true ]] || { echo "This test takes over the mouse; it runs on CI machines" >&2; exit 2; }
repo=$(cd "$(dirname "$0")/../.." && pwd)
app=$(cd "$1" && pwd)
mkdir "$2"
shots=$(cd "$2" && pwd)
work=$(mktemp -d)
mkdir "$work/home"
pid=
trap '[[ -z $pid ]] || kill "$pid" 2>/dev/null || true' EXIT
swiftc "$repo/desktop/macos/tests/TopBarClicks.swift" -o "$work/clicks"
open -n --env "HOME=$work/home" --env "MEGULIT_ROOT=$work/home/MeguLit" --env "MEGULIT_WORK=$work/work" "$app"
for _ in $(seq 40); do
  pid=$(pgrep -nf "^$app/Contents/MacOS/MeguLit" || true)
  [[ -n $pid ]] && break
  sleep 0.5
done
[[ -n $pid ]] || { echo "not ok  MeguLit did not start"; exit 1; }
"$work/clicks" "$pid" "$shots"
