// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25: closing a web engine's game (RPG Maker MZ) as the reader lets go of it ended MeguLit's service: the order to show the
   original again was refused by the closed page, and nobody was there to take the refusal. The page path runs
   in a process of its own here, ordered as core/hook-native.cjs orders it, with a page that closes before it answers. */
const test=require('node:test'),assert=require('node:assert/strict'),{spawnSync}=require('node:child_process'),path=require('node:path');
const script=String.raw`
const {WebTextPath}=require('./core/text-paths-web.cjs'),said=[];
const w=new WebTextPath({port:1,onStatus:s=>said.push(s)}),told=[];
const page=(id,closes)=>({send:(method,p)=>closes?new Promise((_,no)=>setTimeout(()=>no(Error('CDP_CLOSED')),20)):(told.push(p.expression),Promise.resolve({}))});
w.pages.set('gone',page('gone',true));w.pages.set('open',page('open',false));
/* as core/hook-native.cjs gives them: inside a try, not waited for */
try{w[process.argv[1]](...JSON.parse(process.argv[2]));}catch{}
setTimeout(()=>{console.log(JSON.stringify({alive:true,said,told:told.length}));},120);
`;
const run=(order,...args)=>spawnSync(process.execPath,['-e',script,order,JSON.stringify(args)],{cwd:path.join(__dirname,'..'),encoding:'utf8',windowsHide:true,timeout:20000});
for(const [order,...args] of [['hide',false],['want','こんにちは'],['drawConfig',{roles:true}]])test('the game closes while its page is told ('+order+'): the service lives on, the other page is told',()=>{
 const r=run(order,...args);
 assert.equal(r.status,0,'the service ended: '+String(r.stderr).split('\n').find(l=>/Error/.test(l)));
 assert.deepEqual(JSON.parse(r.stdout),{alive:true,said:['web control failed: CDP_CLOSED'],told:1});
});
/* a page that is still there and refuses (it is loading another scene) is told to whoever waits; the kernel does not wait, and goes on */
test('a page that refuses an order of the kernel does not end the service',()=>{
 const r=spawnSync(process.execPath,['-e',`const {HookNative}=require('./core/hook-native.cjs'),h=Object.create(HookNative.prototype);let asked=0;
  h.textPath={hide(){asked++;return Promise.reject(Error('CDP_SCRIPT_REJECTED'));}};h.send({type:'disable'});h.send({type:'enable'});setTimeout(()=>console.log('alive '+asked),60);`],{cwd:path.join(__dirname,'..'),encoding:'utf8',windowsHide:true,timeout:20000});
 assert.equal(r.status,0,String(r.stderr).split('\n').find(l=>/Error/.test(l)));assert.match(r.stdout,/alive 2/);
});
