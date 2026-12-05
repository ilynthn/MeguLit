#!/bin/bash
# SPDX-License-Identifier: GPL-3.0-or-later
# Called inside package-dev-app's private staging directory.
set -euo pipefail
payload=${1:?application resources required}
pe=${2:?compiled Windows bridge directory required}
repo=$(cd "$(dirname "$0")/../.." && pwd)
node - "$repo" "$payload" "$pe" <<'JS'
const fs = require('node:fs'), path = require('node:path');
const [repo, root, builds] = process.argv.slice(2);
for (const name of require(path.join(repo,'services/macos/bottle.cjs')).payload) {
  const target = path.join(root, name);
  if (name.startsWith('native/')) {
    const source = path.join(builds, path.basename(name));
    const bytes = fs.readFileSync(source);
    if (bytes.toString('ascii', 0, 2) !== 'MZ' || bytes.toString('ascii',bytes.readUInt32LE(60),bytes.readUInt32LE(60)+4) !== 'PE\0\0')
      throw Error('Invalid PE: ' + name);
    fs.copyFileSync(source, target, fs.constants.COPYFILE_EXCL);
  }
  if (!fs.statSync(target).size) throw Error('Empty runtime component: ' + name);
}
JS
case "$(uname -m)" in
  arm64) arch=aarch64; sha=f0c9f1fd14eb4d934d5c7630a9003eabdcc6002ccaa82347709725ac0d7d10ed ;;
  x86_64) arch=x86_64; sha=eceae0dfd3afa9850bf90d31cf4b889a1d70222b83a57ec39f12fcd21014a993 ;;
  *) echo "Unsupported macOS architecture" >&2; exit 1 ;;
esac
stage=$(mktemp -d "$payload/runtime/.python.XXXXXXXX")
trap 'rm -rf -- "$stage"' EXIT
archive="$stage/python.tar.zst"
asset="cpython-3.13.18%2B20261201-$arch-apple-darwin-pgo%2Blto-full.tar.zst"
curl --fail --silent --show-error --location "https://github.com/astral-sh/python-build-standalone/releases/download/20261201/$asset" -o "$archive"
echo "$sha  $archive" | shasum -a 256 -c -
zstd -dc "$archive" | tar -xf - -C "$stage" python/install python/licenses
mv "$stage/python/install" "$payload/runtime/python"
mv "$stage/python/licenses" "$payload/runtime/python/licenses"
python="$payload/runtime/python/bin/python3"
packages="$payload/runtime/python/lib/python3.13/site-packages"
"$python" -m pip install --target "$packages" --no-compile --disable-pip-version-check \
  -r "$repo/preserved/app/reading-requirements.lock.txt"
test -s "$packages/sudachidict_full/resources/system.dic"
PYTHONDONTWRITEBYTECODE=1 "$python" -c 'import sudachipy, sudachidict_full, fugashi, unidic_lite'
