// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// One clip asked for while the game runs: does the folder really hold it in a playable form? Off the main thread, as listing
// the archives takes a while. The scan of a whole game is game-voice-scan.cjs.
const {workerData,parentPort}=require('node:worker_threads');
const gv=require('./game-voice.cjs');
let msg={};
try{msg={ok:!!gv.kind(gv.catalog(workerData.dir,true).get(workerData.ref)?.())};}catch{}
parentPort.postMessage(msg);
