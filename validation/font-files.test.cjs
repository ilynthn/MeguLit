// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 the reader page stood still for seconds when a sentence brought characters whose part of a Windows font file was not in memory yet.
   The service reads those files from front to back when it starts, before any game asks for a line. */
const test=require('node:test'),assert=require('node:assert'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawn}=require('node:child_process');
const REPO=path.join(__dirname,'..');
/* notes how far each file under Fonts was read, through any of node's ways to read one */
const RECORDER=`const fs=require('node:fs'),path=require('node:path'),out=process.env.FONT_READS,add=(f,n)=>{if(/[\\\\/]Fonts[\\\\/]/.test(String(f)))fs.appendFileSync(out,path.basename(String(f))+' '+n+'\\n');};
const open=fs.promises.open;fs.promises.open=async function(f,...a){const h=await open.call(this,f,...a),read=h.read;h.read=async function(...b){const r=await read.apply(this,b);add(f,r.bytesRead);return r;};return h;};`;
test('the font files of the reader are read whole when the service starts, the picked ones too',async t=>{
 const work=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-font-files-')),root=path.join(work,'root'),fonts=path.join(work,'windows','Fonts'),reads=path.join(work,'reads.txt'),config=path.join(root,'data','config');
 fs.mkdirSync(fonts,{recursive:true});fs.mkdirSync(config,{recursive:true});fs.writeFileSync(reads,'');
 const size={'msyh.ttc':3<<20,'simsun.ttc':(2<<20)+7,'msgothic.ttc':1<<20,'yumin.ttf':1<<20,'simkai.ttf':(1<<20)+1,'meiryo.ttc':1<<20};
 for(const [name,n] of Object.entries(size))fs.writeFileSync(path.join(fonts,name),Buffer.alloc(n));
 fs.writeFileSync(path.join(config,'gal-preferences.json'),JSON.stringify({japaneseFont:'yuMincho',chineseFont:'notoSansSC'}));
 fs.writeFileSync(path.join(config,'game-style-profiles.json'),JSON.stringify({entries:{a:{prefs:{chineseFont:'kaiti',japaneseFont:'engine:明朝'}},b:null}}));
 const recorder=path.join(work,'recorder.cjs');fs.writeFileSync(recorder,RECORDER);
 const child=spawn(process.execPath,['--require',recorder,path.join(REPO,'services','server.cjs')],{env:{...Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^windir$/i.test(k))),MEGULIT_ROOT:root,MEGULIT_RELAY_BASE:'off',WINDIR:path.join(work,'windows'),FONT_READS:reads},stdio:['pipe','ignore','ignore'],windowsHide:true});
 const gone=new Promise(r=>child.once('exit',r));
 t.after(async()=>{child.stdin.end();const kill=setTimeout(()=>child.kill(),8000);await gone;clearTimeout(kill);fs.rmSync(work,{recursive:true,force:true,maxRetries:10});});
 const want=['msyh.ttc','simsun.ttc','msgothic.ttc','yumin.ttf','simkai.ttf'];
 const got=()=>{const sum={};for(const line of fs.readFileSync(reads,'utf8').split('\n')){const [name,n]=line.split(' ');if(name)sum[name]=(sum[name]||0)+Number(n);}return sum;};
 const until=Date.now()+15000;while(Date.now()<until&&!want.every(n=>got()[n]>=size[n]))await new Promise(r=>setTimeout(r,50));
 const sum=got();for(const name of want)assert.strictEqual(sum[name]||0,size[name],name+' is read from front to back');
 assert.strictEqual(sum['meiryo.ttc'],undefined,'a font nobody picked is left alone');
});
test('every font of the settings that comes with Windows has its file on the list',()=>{
 const {CHOICES}=require('../services/font-files.cjs'),options=require('../core/game-style.js').fontOptions;
 const covered=/^(noto|inherit$|originalGothic$|originalMincho$|gothic$|mincho$|yuGothic|ms[PU]|yahei|simsun$|nsimsun$)/;
 for(const key of ['japaneseFont','chineseFont','rubyFont'])for(const [id] of options[key])assert.ok(covered.test(id)||CHOICES[id],key+' '+id);
});
