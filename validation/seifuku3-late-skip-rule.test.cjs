// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-01 制服カノジョ3（制服女友3）, test pack 1201a on a copy of the game: from the opening to the title the reader kept
   「0.330.111.51.50…」. HookBridge had taken the mscorlib String stream by the lone-stream shortcut at 05:43:17.19; the game profile with
   source.autoSelectSkip ["^String:"] (#1631) reached it at 17.51 and the choice was never undone. Now a list that arrives late leaves
   an automatic choice it names (HookBridge DropSkippedSelection, LateSkipSelfTest in --self-test: lone stream taken, profile
   arrives, stream left, the TMP dialogue stream chosen next) and the reader clears the line that stream gave.
   Here: the bridge's messages in that order through a real HookNative to what the reader is told. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {EventEmitter}=require('node:events'),{PassThrough}=require('node:stream');
const {HookNative}=require('../core/hook-native.cjs'),P=require('../core/profiles/index.cjs');
const SHA='6ea5057778ca3b2e1b87af7249a4ec18009726345d7398bc9f38959c5a359faf';
const S='HMF1@mscorlib:System:String:IndexOf:1:JIT:UNITY',SN='String:String:String:String:';
const GARBAGE='0.330.111.51.50.330.331.51.50.10.11.401298E-4510.10.11.401298E-4510.070.07';

function bridge(t){
 t.mock.timers.enable({apis:['setTimeout','Date'],now:100000});
 const root=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'seifuku3-late-skip-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const events=[],child=new EventEmitter();
 for(const name of ['HookBridge.exe','LunaHost64.dll','LunaHook32.dll','LunaHook64.dll'])fs.writeFileSync(path.join(root,name),'synthetic component, never executed');
 child.stdout=new PassThrough();child.stdin=new PassThrough();child.pid=undefined;
 const h=new HookNative({native:root,hook:root,logs:root},m=>events.push(m),()=>child,Date.now);
 h.trace=()=>{};h.drawSync=()=>{};
 t.mock.method(HookNative,'syncShippedHook',()=>{});t.mock.method(HookNative,'fetchRuntimeDump',()=>{});
 h.profile=P.profileFor({exe:'D:/games/seifuku3/SEIFUKU3.exe',exeSha256:SHA,engine:'unity',title:'制服カノジョ3'});h.preferences={hookProfile:'read'};h.wanted=true;
 h.start({pid:123,hwnd:'123',name:'SEIFUKU3.exe',started:'1796092190000'});
 t.after(async()=>{child.stdout.end();h.process=null;await h.stop();});
 const send=m=>child.stdout.write(JSON.stringify(m)+'\n');
 const advance=ms=>t.mock.timers.tick(ms);
 const shown=()=>{const s=events.filter(e=>typeof e?.hookSource==='string');return s.length?s.at(-1).hookSource:null;};
 return {send,advance,shown,h,root,events};}

const leave={type:'hookStreamLeft',id:'2a4a98447a0:4773:0',code:S,to:'',reason:'autoSelectSkip'};
const numbers={type:'hookSource',text:GARBAGE+GARBAGE,sourceName:SN,sourceCode:S,hookActive:true};
const dialogue={type:'hookSource',text:'「衣装おっけー！」',sourceName:'TMP_Text:TMP_Text:',
 sourceCode:'EXHMXF2@Unity.TextMeshPro:TMPro:TMP_Text:set_text:1:JIT:UNITY',hookActive:true};

test('制服カノジョ3: the WARNING-screen numbers leave the reader once the late profile rules their stream out',t=>{
 const {h,send,advance,shown}=bridge(t);
 const source={...numbers,text:GARBAGE};
 send(source);advance(400);
 assert.equal(shown(),source.text,'before the profile the lone stream is shown');
 send(leave);
 assert.equal(shown(),'','the line that stream gave is cleared');
 // A later manual selection may use the same hook code again.
 send({type:'hookThreads',hookThreads:[{id:leave.id,code:S,name:SN,selected:false}]});
 h.select(leave.id,true);send({...source,text:dialogue.text});advance(400);
 assert.equal(shown(),dialogue.text);});

for (const buffered of [false,true]) test('1203c title: withdraw numbers queued in '+(buffered?'the Unity box':'the script reader'),async t=>{
 const {h,root,events,send,advance,shown}=bridge(t);
 const dir=require('./helpers/utage-model.cjs').install(root);
 // 10:48:10.147 numbers, .463 profile, .546 withdrawal, 10:48:11.423 script replay.
 // Bridge stdout may be consumed after the initial profile, leaving the Unity box timer pending too.
 if (!buffered) send(numbers);
 advance(316);
 const ready=require('../services/script-model.cjs').bind(h,root,path.join(dir,'Demo.exe'),h.profile);
 if (buffered) send(numbers);
 advance(83);
 send(leave);
 advance(877);await ready;
 assert.deepEqual(events.filter(e=>e.hookSource).map(e=>e.hookSource),[],'withdrawn digits must never become a reader or dictionary target');
 send(dialogue);advance(1000);
 assert.equal(shown(),dialogue.text);
 send(leave);
 assert.equal(shown(),dialogue.text,'a late withdrawal for String leaves the TMP line on screen');
});

test('HookBridge applies a late autoSelectSkip to the stream already chosen, checked by --self-test',()=>{
 const cs=fs.readFileSync(path.join(__dirname,'..','native','HookBridge.cs'),'utf8');
 assert.match(cs,/ProfileAutoSelectSkip=d!=null&&d\.TryGetValue\("autoSelectSkip",out av\)\?AutoSelectSkipFrom\(av\):new System\.Text\.RegularExpressions\.Regex\[0\];DropSkippedSelection\(\);/);
 assert.match(cs,/static void DropSkippedSelection\(\)\{[^\n]*Selected==""\|\|ManualPick\|\|[^\n]*AutoSelectSkipped\(c\.name\)/);
 assert.match(cs,/if\(!LateSkipSelfTest\(\)\)return 3;/);});
