#!/bin/bash
# SPDX-License-Identifier: GPL-3.0-or-later
set -eu
[[ $# == 1 ]]
root=$(cd "$(dirname "$0")/../.." && pwd)
mkdir -p "$1"
xcrun swiftc -parse-as-library -O "$root/core/macos/KeyVault.swift" -o "$1/KeyVault"
