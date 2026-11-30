// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Profiles = require('../core/profiles/index.cjs');
const Draw = require('../core/engine-draw.cjs');
const { UnityTextPath } = require('../core/text-paths-unity.cjs');

test('the Japanese disc asks Unity for choice and menu labels alongside the dialogue', () => {
 const exeSha256 = '6ea5057778ca3b2e1b87af7249a4ec18009726345d7398bc9f38959c5a359faf';
 const profile = Profiles.profileFor({exe:'SEIFUKU3.exe', exeSha256});
 const writes = [];
 const unity = new UnityTextPath({});
 unity.sock = {write:line => writes.push(line)};
 unity.drawConfig(Draw.settings(profile));
 assert.equal(profile.gameKey, 'seifuku-kanojo-3');
 assert.deepEqual(writes, ['DRAW roles=1 embed=0 zh=1\n']);
 assert.equal(Profiles.forLang(profile, 'ja').annotation, 'ruby');
 assert.equal(Profiles.forLang(profile, 'ja').pairing, 'machine');
});
