#!/bin/bash
# SPDX-License-Identifier: GPL-3.0-or-later
# Stage the platform-independent data from the same pinned base pack as Windows.
set -euo pipefail
runtime=${1:?Usage: stage-dictionaries.sh <new runtime directory>}
manifest=$(dirname "$0")/../../setup/runtime.json
mkdir -p "$runtime"
[[ ! -e "$runtime/dictionaries" && ! -L "$runtime/dictionaries" ]]
stage=$(mktemp -d "$runtime/.dictionary-stage.XXXXXXXX")
trap 'rm -rf -- "$stage"' EXIT
url=$(node -p 'require(require("node:path").resolve(process.argv[1])).packs.base.urls[0]' "$manifest")
curl --fail --silent --show-error --location "$url" -o "$stage/base.zip"
node - "$manifest" "$stage/base.zip" <<'NODE'
const fs = require('node:fs');
const {createHash} = require('node:crypto');
const [manifest, archive] = process.argv.slice(2);
const expected = JSON.parse(fs.readFileSync(manifest, 'utf8')).packs.base.sha256;
const actual = createHash('sha256').update(fs.readFileSync(archive)).digest('hex');
if (actual !== expected.toLowerCase()) throw Error('BASE_PACK_HASH_MISMATCH');
NODE
unzip -q "$stage/base.zip" 'runtime/dictionaries/*' -d "$stage"
if [[ ${2:-} == --wine ]]; then
  [[ ! -e "$runtime/megulithook" ]]
  unzip -q "$stage/base.zip" 'runtime/megulithook/*' -d "$stage"
  mv "$stage/runtime/megulithook" "$runtime/"
fi
test -s "$stage/runtime/dictionaries/jmdict.json"
mv "$stage/runtime/dictionaries" "$runtime/"
