// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {prefixForGame, deploy, probe} = require('../../services/macos/bottle.cjs');
const [root, executable, runner, explicitPrefix] = process.argv.slice(2);
if (!root || !executable || !runner || process.argv.length > 6) {
  console.error('Usage: node prepare-bottle.cjs <verified application directory> <game.exe> <absolute Wine binary> [external game prefix]');
  process.exitCode = 2;
} else {
  async function prepare() {
    const prefix = prefixForGame(executable, explicitPrefix);
    const bridge = deploy(root, prefix);
    console.log(JSON.stringify({prefix, bridge, exports:await probe(prefix, bridge, runner)}));
  }
  prepare().catch(e => { console.error(e.message); process.exitCode = 1; });
}
