// SPDX-License-Identifier: GPL-3.0-or-later
// temporary: the program and the small script files of one sample, sealed (no name is printed)
'use strict';
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const id=process.argv[2],S=require('./samples.cjs').samples().find(s=>s.id===id);
const curl=a=>cp.execFileSync('curl',['-sSfL','--retry','2','-A','Mozilla/5.0 (Windows NT 10.0; Win64; x64)','-b','jar','-c','jar',...a],{maxBuffer:1<<26});
const m=new RegExp(S.link).exec(curl([S.page]).toString('utf8'));if(!m)throw Error('no link');
curl(['-e',S.page,'-o','s.bin',new URL(m[1].replace(/&amp;/g,'&'),S.page).href]);
const r=cp.spawnSync('7z',['x','-y','-bso0','-bsp0','-ogame','s.bin']);console.log('7z',r.status);
fs.mkdirSync('out');
const {kif,gameKey}=require('../../services/original-engines/catsystem2.cjs')._internal;
for(const e of fs.readdirSync('game',{recursive:true,withFileTypes:true})){if(!e.isFile()||!/^image\d*\.int$/i.test(e.name))continue;
 const dir=e.parentPath||e.path,rows=kif(path.join(dir,e.name),gameKey(dir)).filter(x=>/meswnd/i.test(x.name));
 for(const x of rows)fs.writeFileSync(path.join('out',e.name+'-'+x.name.replace(/[^\w.-]/g,'_')),x.read().subarray(0,4<<20));console.log('entries',rows.length);}
