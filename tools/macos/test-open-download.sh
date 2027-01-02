#!/bin/bash
# SPDX-License-Identifier: GPL-3.0-or-later
# Open a packaged ZIP the way a user does: marked as downloaded, unpacked by Archive Utility, opened through LaunchServices.
# Needs a logged-in desktop that may be clicked on, so it is for the GitHub runners. The app gets a home folder of its own.
#   test-open-download.sh <zip> <app name>
set -euo pipefail
zip=${1:?ZIP required} name=${2:?app name required}
repo=$(cd "$(dirname "$0")/../.." && pwd)
work=$(mktemp -d "${RUNNER_TEMP:-/tmp}/downloaded.XXXXXX")
home="$work/home" app="$work/$name.app"
profile="$home/Library/Application Support/$name" startup="$home/Library/Logs/MeguLit/startup.log"
mkdir "$home"
xcrun swiftc "$repo/desktop/macos/tests/UserView.swift" -o "$work/view"
failed=0
ok() { echo "ok - $1"; }
not_ok() { echo "not ok - $1"; failed=1; screencapture -x "$work/failed-$failed.png" || true; "$work/view" windows "$name"; cat "$startup" "$profile"/logs/yui/*.log 2>/dev/null || true; }
limit() { perl -e 'alarm shift; exec @ARGV' "$@"; }
# open waits for an answer while Gatekeeper asks, so it never gets to hold up the script.
open_app() { limit 8 open --env "HOME=$home" --env "MEGULIT_WORK=$work/work" "$app" || true; }
# A window belongs to the name of the bundle: "MeguLit" in a release, "MeguLit Dev" in every other build.
home_window() { "$work/view" windows "$name" | awk '$1 == 0 && $4 >= 600 && $5 >= 400' | grep -m1 .; }
alert_window() { "$work/view" windows "$name" | awk '$1 == 8' | grep -m1 .; }
until_seen() { local end=$((SECONDS + $1)); shift; until "$@" >/dev/null; do ((SECONDS < end)) || return 1; sleep 1; done; }
blocked() { limit 8 osascript -e 'tell application "System Events" to tell process "CoreServicesUIAgent" to get value of static texts of windows' 2>/dev/null | grep -i "$name.*Not Opened"; }
stop() { pkill -x MeguLit || true; for _ in 1 2 3 4 5; do pgrep -x MeguLit >/dev/null || return 0; sleep 1; done; pkill -9 -x MeguLit || true; }
trap 'stop; chmod -R u+w "$home"' EXIT

mark="$(printf %x "$(date +%s)");Safari;$(uuidgen)"
cp "$zip" "$work/download.zip"
xattr -w com.apple.quarantine "0081;$mark" "$work/download.zip"
open "$work/download.zip"
until_seen 90 test -d "$app"
# The folder is there long before its last file. The Intel runner needed over 30 s more.
until_seen 180 codesign --verify --deep --strict "$app" 2>/dev/null || { not_ok 'Archive Utility finishes unpacking an intact app'; exit 1; }
xattr -p com.apple.quarantine "$app/Contents/MacOS/MeguLit" | grep -q '^0081;' && ok 'Archive Utility unpacks an intact app and keeps the download mark'

# An ad hoc signature is stopped once. It has to be the alert the install guide describes, never "damaged".
spctl --status | grep -q enabled
open_app
# The Intel runner spends over 30 s on verifying.
if until_seen 90 blocked && ! home_window; then ok 'the first double click ends at the "Not Opened" alert of the install guide'
else not_ok 'the first double click ends at the "Not Opened" alert of the install guide'; fi
limit 8 osascript -e 'tell application "System Events" to tell process "CoreServicesUIAgent" to click button "Done" of window 1' >/dev/null || true

# Open Anyway asks for the password in a panel no script may touch. This is the mark macOS leaves after it, on a throwaway copy.
xattr -w com.apple.quarantine "00c1;$mark" "$app"
mkdir -p "$profile/data"
echo '{"schema":1,"language":"en","closeToTray":true,"closeAsk":false}' > "$profile/data/preferences.json"
open_app
if until_seen 60 home_window; then ok 'after Open Anyway a double click shows the home window'; else not_ok 'after Open Anyway a double click shows the home window'; fi

# Close it to the menu bar with its own button, which startup notices cover until Esc.
closed() { ! home_window; }
for _ in 1 2 3 4 5 6 7 8; do
  read -r _ x y width _ < <(home_window) || break
  "$work/view" escape; sleep 1
  "$work/view" click $((x + width - 22)) $((y + 16)); sleep 2
done
if closed && pgrep -x MeguLit >/dev/null; then
  open_app
  if until_seen 15 home_window; then ok 'a double click brings the closed window back'; else not_ok 'a double click brings the closed window back'; fi
else not_ok 'the close button puts the window in the menu bar'; fi
stop

# A start that cannot go on says so.
rm -rf "$profile"; mkdir "$profile"; chmod 500 "$profile"
open_app
if until_seen 20 alert_window; then ok 'a start that fails shows an alert'; else not_ok 'a start that fails shows an alert'; fi
if grep -qs 'failed profile folder' "$startup"; then ok 'and writes the reason to startup.log'; else not_ok 'and writes the reason to startup.log'; fi
exit "$failed"
