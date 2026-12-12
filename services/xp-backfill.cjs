// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-12 the first experience settle over all of history (services/xp.cjs ready), in a worker thread with its own
   connection to the store, so the service thread keeps answering pages and reader lines while it runs. */
const {workerData,parentPort}=require('node:worker_threads');
const {openStore}=require('./store.cjs');
let ok=false;
try{const db=openStore(workerData.root);try{ok=require('./xp.cjs').settle(db,workerData.root)===true;}finally{db.close();}}
catch(error){console.warn('xp backfill',error.message);}
parentPort?.postMessage({ok});
