// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-12 the first experience settle over all of history (services/xp.cjs ready → settleSnapshot), in a worker
   thread with its own connection. It opens the file itself rather than through openStore: the service thread has
   already opened and migrated the store, and openStore's migrations and duplicate scan would write from here too.
   synchronous=NORMAL on this connection only: in WAL a commit then does not wait for the disk, so each short batch
   holds the store only for its writes (a slow disk had stretched one batch past 100 ms). A run lost to a power cut
   is safe: the state is written with the last batch, and the next run finishes what is there without counting twice. */
const {workerData,parentPort}=require('node:worker_threads');
const {DatabaseSync}=require('node:sqlite');
let ok=false,stats=null;
try{
 const db=new DatabaseSync(workerData.file);
 try{
  db.exec('PRAGMA busy_timeout=3000;PRAGMA synchronous=NORMAL');
  const xp=require('./xp.cjs');ok=xp.settleSnapshot(db,workerData.root)===true;stats=xp.snapshotStats();
 }finally{db.close();}
}catch(error){console.warn('xp backfill',error.message);}
parentPort?.postMessage({ok,stats});
