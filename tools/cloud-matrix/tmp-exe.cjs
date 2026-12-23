// SPDX-License-Identifier: GPL-3.0-or-later
// temporary: the program and the small script files of one sample, sealed (no name is printed)
'use strict';
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const id=process.argv[2],S=require('./samples.cjs').samples().find(s=>s.id===id);
const curl=a=>cp.execFileSync('curl',['-sSfL','--retry','2','-A','Mozilla/5.0 (Windows NT 10.0; Win64; x64)','-b','jar','-c','jar',...a],{maxBuffer:1<<26});
const m=new RegExp(S.link).exec(curl([S.page]).toString('utf8'));if(!m)throw Error('no link');
curl(['-e',S.page,'-o','s.bin',new URL(m[1].replace(/&amp;/g,'&'),S.page).href]);
const r=cp.spawnSync('7z',['x','-y','-bso0','-bsp0','-ogame','s.bin']);console.log('7z',r.status);
let n=0;fs.mkdirSync('out');const names=[];
for(const e of fs.readdirSync('game',{recursive:true,withFileTypes:true})){if(!e.isFile())continue;const f=path.join(e.parentPath||e.path,e.name),size=fs.statSync(f).size;names.push(size+'\t'+path.relative('game',f));
 if(size<16e6&&(/\.(exe|dll|xml|dat|ini)$/i.test(e.name)||/^(config|kcs|fes|scene|mot|kx2)\.int$/i.test(e.name)||/^(ysbin|bn)\.ypf$/i.test(e.name))){fs.copyFileSync(f,path.join('out',(n++)+'-'+e.name.replace(/[^\w.-]/g,'_')));}}
fs.writeFileSync('out/names.txt',names.join('\n'));console.log('files',n);
