// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Runs on a private desktop (validation/anki-window-flash.test.cjs): MeguLit's window watch, and the stand-in it watches. argv: exe */
const {spawn}=require('node:child_process'),fs=require('node:fs'),path=require('node:path');
const {AnkiProcess}=require('../../core/anki-process.cjs');
const exe=process.argv[2],folder=path.dirname(exe),sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const p=new AnkiProcess({config:()=>({})}),born=Date.now()-1,child=spawn(exe,[],{windowsHide:true,stdio:'ignore'});
 p.watchOwned(child.pid,born);
 await new Promise(ready=>{let text='';p.watcher.stdout.on('data',data=>{text+=data;if(/^ready/m.test(text))ready();});});
 await sleep(300); /* past the watch's first look, which finds the process tree */
 fs.writeFileSync(path.join(folder,'go'),'');
 while(!fs.existsSync(path.join(folder,'done')))await sleep(50);
 p.stopWatch();process.exit(0);
})().catch(error=>{console.error(error);process.exit(1);});
