// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-12 the first experience settle over all of history, computed in a worker thread (services/xp.cjs
   startBackfill → snapshotRows). The store is opened read-only: the worker never writes to it, so it never holds the
   write lock; it posts the rows to add and the new state back, and the service thread writes them in short batches
   (xp.writeSnapshotPaced). It opens the file itself rather than through openStore, whose migrations and duplicate scan
   write. */
const {workerData,parentPort}=require('node:worker_threads');
const {DatabaseSync}=require('node:sqlite');
let answer={ok:false};
try{
 const db=new DatabaseSync(workerData.file,{readOnly:true});
 try{db.exec('PRAGMA busy_timeout=3000');const data=require('./xp.cjs').snapshotRows(db,workerData.root);answer={ok:true,rows:data?.rows||null,state:data?.state||null};}
 finally{db.close();}
}catch(error){console.warn('xp backfill',error.message);}
parentPort?.postMessage(answer);
