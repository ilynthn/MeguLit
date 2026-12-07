// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* The backlog channel (docs/hide-layers.md「Backlog channel」, core/engine-log.cjs): while an engine says its backlog page is up, a live
   line of the dialogue stream is that page's text, never the story's, and is not read.
   Live 千恋＊万花（千恋万花）2026-12-08 22:43:25Z, KiriKiri with draw.backlogSignal (#2088): ToMe_ENGINE_LOG engine=krkr ev=open arrived,
   then the backlog page's decode of older entries came down the dialogue stream (EmbedKrkrZ, 664 characters, the last of them
   「志那都荘まで行って欲しいんですけど」) and was read as a new line, drawn over the page. The engine-log module leaves keeping those lines out
   to the engine hook, but KiriKiri's dialogue stream is a LunaHook string hook its TJS layer cannot stop; the kernel holds them back on
   the signal the engine already gave. A close pending (the page is going) lets a line through: it is the game coming back.
   Real HookNative fed the bridge's stdout; a controlled clock (the lines are seconds apart, as in the live log). */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {PassThrough}=require('node:stream'),{EventEmitter}=require('node:events');
const {HookNative}=require('../core/hook-native.cjs');

async function rig(t){
 const out=new PassThrough(),child=Object.assign(new EventEmitter(),{stdout:out,stdin:{write:()=>true,on(){}},kill(){}});
 const dirs=['n-','h-','l-'].map(x=>fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),x)));t.after(()=>{for(const d of dirs)fs.rmSync(d,{recursive:true,force:true});});
 fs.writeFileSync(path.join(dirs[0],'HookBridge.exe'),'');for(const n of ['LunaHost64.dll','LunaHook32.dll','LunaHook64.dll'])fs.writeFileSync(path.join(dirs[1],n),'');
 const clock={now:1796700000000},events=[];
 const h=new HookNative({native:dirs[0],hook:dirs[1],logs:dirs[2]},e=>events.push(e),()=>child,()=>clock.now);
 clearInterval(h.timer);t.after(()=>{clearInterval(h.timer);clearTimeout(h.engineLog?.timer);});
 h.start({pid:process.pid,hwnd:'1',name:'SenrenBanka.exe',started:'1234567890123'});h.process=child;h.send=()=>{};h.trace=()=>{};
 const say=async m=>{out.write(JSON.stringify(m)+'\n');for(let i=0;i<3;i++)await new Promise(r=>setImmediate(r));};
 const line=(text,stream='EmbedKrkrZ')=>h.source({type:'hookSource',text,sourceName:stream,origin:'live'},'');
 const read=()=>events.filter(e=>typeof e.hookSource==='string'&&e.hookSource).map(e=>e.hookSource);
 const log=ev=>say({type:'hookEngineLog',line:'ToMe_ENGINE_LOG engine=krkr ev='+ev});
 return {h,clock,events,line,read,log,settle:ms=>new Promise(r=>setTimeout(r,ms))};
}

test('backlog page open: the page\'s own line is not read; a close pending lets the game\'s next line through',async t=>{
 const r=await rig(t);
 r.line('それが顔に出ていたのか、運転手が愛想笑いを浮かべながら言葉を続ける。');
 r.clock.now+=4000;await r.log('open');
 r.clock.now+=300;r.line('「志那都荘まで行って欲しいんですけど」');
 r.clock.now+=1000;r.line('「お客さんってば」');
 assert.deepEqual(r.read(),['それが顔に出ていたのか、運転手が愛想笑いを浮かべながら言葉を続ける。'],'nothing of the backlog page is read');
 r.clock.now+=6000;await r.log('close');
 r.clock.now+=3000;r.line('「……わかりました。じゃあ、ここでいいです」');await r.settle(600);
 assert.equal(r.read().at(-1),'「……わかりました。じゃあ、ここでいいです」');
 r.clock.now+=3000;r.line('財布を取り出して、料金を支払う。');await r.settle(50);
 assert.equal(r.read().at(-1),'財布を取り出して、料金を支払う。','after the close settles every line is read again');
});

/* With no backlog signal the kernel does what it did before this rule: the same session (new lines, a repeated line, a page drawn again,
   a burst) is compared event by event with fixtures/backlog-open-no-read/no-signal.json, recorded from #2083's head 613f2f39b before the
   rule (MEGULIT_GOLDEN_WRITE=1 writes it again). */
const SESSION=[[0,'それが顔に出ていたのか、運転手が愛想笑いを浮かべながら言葉を続ける。'],[3000,'「ですからね……奥まで行くのは勘弁してください」'],
 [2500,'「（サービスの悪い運転手だ……）」'],[2500,'「ですからね……奥まで行くのは勘弁してください」'],[400,'「（サービスの悪い運転手だ……）」'],
 [3000,'「志那都荘まで行って欲しいんですけど」'],[200,'「志那都荘まで行って欲しいんですけど」「志那都荘まで行って欲しいんですけど」'],
 [3000,'「……わかりました。じゃあ、ここでいいです」'],[3000,'財布を取り出して、料金を支払う。']];
test('no backlog signal: every line, sequence and dialogue event is the one the kernel sent before the rule',async t=>{
 const r=await rig(t);
 for(const [dt,text] of SESSION){r.clock.now+=dt;r.line(text);await r.settle(20);}
 await r.settle(700);
 const got=r.events.filter(e=>typeof e.hookSource==='string'||e.type==='hookDialog').map(e=>e.type==='hookDialog'?['dialog',e.engine,e.visible]:['line',e.hookSource,e.hookSequence??null,e.hookSourceOrigin??null]);
 const fx=path.join(__dirname,'fixtures','backlog-open-no-read','no-signal.json');
 if(process.env.MEGULIT_GOLDEN_WRITE==='1'){fs.mkdirSync(path.dirname(fx),{recursive:true});fs.writeFileSync(fx,JSON.stringify(got,null,1)+'\n');}
 const want=JSON.parse(fs.readFileSync(fx,'utf8'));
 assert.ok(want.filter(e=>e[0]==='line'&&e[1]).length>=5,'the fixture holds a real session');
 assert.deepEqual(got,want);
});
