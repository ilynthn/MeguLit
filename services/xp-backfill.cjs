// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-12 the first experience settle over all of history (services/xp.cjs ready → settleSnapshot), in a worker
   thread with its own connection. It opens the file itself rather than through openStore: the service thread has
   already opened and migrated the store, and openStore's migrations and duplicate scan would write from here too. */
const {workerData,parentPort}=require('node:worker_threads');
const {DatabaseSync}=require('node:sqlite');
let ok=false;
try{
 const db=new DatabaseSync(workerData.file);
 try{db.exec('PRAGMA busy_timeout=3000');ok=require('./xp.cjs').settleSnapshot(db,workerData.root)===true;}finally{db.close();}
}catch(error){console.warn('xp backfill',error.message);}
parentPort?.postMessage({ok});
