'use strict';
const test=require('node:test'),assert=require('node:assert'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');

test('japanese restore refuses to write when the running-game check itself fails',()=>{
 const cp=require('node:child_process'),old=cp.execFileSync;cp.execFileSync=()=>{throw Error('timeout');};
 try{const jr=require('../core/japanese-restore.cjs');assert.throws(()=>jr._internal.gameRunning(os.tmpdir()),/PROCESS_QUERY_FAILED/);}
 finally{cp.execFileSync=old;}
});

test('marquee hover handlers are replaced, not stacked, on every setup',()=>{
 const s=read('web/grimoire.js');
 assert.match(s,/host\._mqAbort\?\.abort\(\);const life=host\._mqAbort=new AbortController\(\);/);
 assert.match(s,/a\.play\(\);\},\{signal:life\.signal\}\);/);
});
