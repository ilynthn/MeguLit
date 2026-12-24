// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 (owner: 「我不希望看到任何游戏原文在对话框，只希望看到我们 MeguLit 的」). Softpal ADV: the Pal hook's write-back blanked
   the line and nothing else, so with the line hidden the game still drew the speaker's name on its plate. The name is drawn by
   another call of the same host text routine, on its own sprite.

   1. The name and line calls (tools/engine-sigs/softpal-message.cjs, mirror of native/megulithook/PalMessageSig.h) on the real
      bytes of one Softpal program.
   2. The replay: the Softpal engine layer switches draw.softpalMessage on, the control file tells the hook, and what the hook
      says (native/megulithook/PalMessage.h: ToMe_ENGINE_TEXT, with the canvas) goes through the real HookNative reader and the
      real placement to what the reader is told to draw. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {PassThrough}=require('node:stream'),{EventEmitter}=require('node:events');
const M=require('../tools/engine-sigs/softpal-message.cjs'),fx=require('./fixtures/engine-sigs/softpal-message.json');
const {HookNative}=require('../core/hook-native.cjs'),{OverlayPlacement}=require('../core/overlay-placement.cjs');
const Profiles=require('../core/profiles/index.cjs'),D=require('../core/profiles/domains.cjs'),ED=require('../core/engine-draw.cjs'),Rows=require('../core/engine-text-rows.cjs');
const root=path.join(__dirname,'..');

function image(){const b=Buffer.alloc(fx.imageSize);for(const k of fx.blocks)Buffer.from(k.hex,'hex').copy(b,k.rva);return b;}
const build=(b,text=fx.text)=>M.build(b,fx.imageBase,fx.code[0],fx.code[1],text);

test('the name and line calls of 時計仕掛けのレイライン: the message function hands the name to one function, the text to the next',()=>{
 const r=build(image());
 assert.deepEqual(r,{ok:true,why:'',dir:fx.dir,table:fx.table,handler:fx.handler,nameFn:fx.nameFn,lineFn:fx.lineFn,name:fx.name,line:fx.line});
 assert.notEqual(r.nameFn,r.lineFn);assert.notEqual(r.name,r.line);
});

test('the roles follow the order of the handler\'s calls; a build that does not fit is left alone',()=>{
 const base=image(),calls=[];
 for(let p=fx.handler;p+5<=fx.handler+0x220;p++)if(base[p]===0xe8){const t=(p+5+base.readInt32LE(p+1))>>>0;if(t===fx.nameFn||t===fx.lineFn)calls.push([p,t]);}
 assert.deepEqual(calls.map(c=>c[1]),[fx.nameFn,fx.lineFn],'the name\'s function is called before the line\'s');
 { const b=Buffer.from(base);b.writeInt32LE(fx.lineFn-(calls[0][0]+5),calls[0][0]+1);b.writeInt32LE(fx.nameFn-(calls[1][0]+5),calls[1][0]+1);const r=build(b);assert.equal(r.ok,true);assert.equal(r.name,fx.line);assert.equal(r.line,fx.name,'exchanged calls: exchanged roles'); }
 { const b=Buffer.from(base);b.writeUInt32LE(fx.imageBase+fx.nameFn,fx.table+M.INDEX*4);assert.equal(build(b).why,'name and line','a message function that reaches the text routine once only'); }
 { const b=Buffer.from(base);b.writeUInt32LE(0,fx.dir+M.CATEGORY*4);assert.equal(build(b).why,'message table'); }
 { const b=Buffer.from(base);b.writeUInt32LE(fx.imageBase+fx.handler+3,fx.table+M.INDEX*4);assert.equal(build(b).why,'message handler','an entry that is no function start'); }
 assert.equal(build(base,fx.text+0x10).why,'name and line','another function as the text routine');
 { const b=Buffer.from(base);for(let p=fx.code[0];p+8<fx.code[1];p++)if(b[p]===0x8b&&b[p+1]===0x04&&b[p+3]===0xff&&b[p+4]===0xd0)b[p+4]=0xd1;assert.deepEqual(build(b),{ok:false,why:'directory'}); }
 assert.deepEqual(M.build(Buffer.alloc(0x2000),0x400000,0x1000,0x2000,0x1100),{ok:false,why:'directory'},'no Softpal code at all');
});

/* 2026-12-23 (ディメンション凸ラバース!! and 転性魔王さまは勇者に勝てない！, trial editions): this generation hands the text over in edx, ends its command
   lookup in a jump, and one instruction's operand ends in 0xcc right before a 16-byte boundary. Not recognised, the game kept its first line on the
   screen under MeguLit's, and got no text back after the hide went off. */
test('転性魔王さまは勇者に勝てない！（转性魔王大人赢不了勇者！）体验版：后一代程序也认得出名字和正文两处调用',()=>{
 const later=require('./fixtures/engine-sigs/softpal-message-later.json'),b=Buffer.alloc(later.imageSize);for(const k of later.blocks)Buffer.from(k.hex,'hex').copy(b,k.rva);
 const [lo,hi]=later.code;
 assert.deepEqual(M.build(b,later.imageBase,lo,hi,later.text),{ok:true,why:'',dir:later.dir,table:later.table,handler:later.handler,nameFn:later.nameFn,lineFn:later.lineFn,name:later.name,line:later.line});
 assert.equal(M.textRoutine(b,lo,hi),later.text);
});

const sample=process.env.MEGULIT_SOFTPAL_MESSAGE_SAMPLE||'H:/MeguLit-Work/samples/softpal-leyline/LeyLine.exe';
test('the original LeyLine.exe: the fixture is its bytes, and the whole file gives the same calls',{skip:!fs.existsSync(sample)&&'sample absent on this machine'},()=>{
 const raw=fs.readFileSync(sample);assert.equal(crypto.createHash('sha256').update(raw).digest('hex'),fx.sha256);assert.equal(raw.length,fx.fileBytes);
 const m=M.mapped(sample);
 for(const b of fx.blocks)assert.equal(m.image.subarray(b.rva,b.rva+b.hex.length/2).toString('hex'),b.hex,'block '+b.rva.toString(16));
 const r=M.scanFile(sample);assert.equal(r.ok,true);assert.equal(r.text,fx.text);assert.equal(r.name,fx.name);assert.equal(r.line,fx.line);assert.equal(r.handler,fx.handler);
});

test('other engines\' programs have no Softpal name and line calls',()=>{
 let inspected=0;
 for(const f of require('./fixtures/engine-sigs/draw-sites-files.json')){
  if(!fs.existsSync(f.path)||/^softpal/.test(f.id))continue;
  let r;try{r=M.scanFile(f.path);}catch{continue;}
  assert.equal(r.ok,false,f.path);inspected++;
 }
 console.log('# unrelated engine binaries inspected: '+inspected);
});

test('the diff key: off in the kernel and, for a game with a diff of its own, the Softpal engine layer; switched on, one more token on the control file\'s first line',()=>{
 const base=Profiles.profileFor({});
 assert.equal(base.draw.softpalMessage,false);
 assert.deepEqual(D.clean({draw:{softpalMessage:true}}),{value:{draw:{softpalMessage:true}},rejected:[]});assert.deepEqual(D.clean({draw:{softpalMessage:'yes'}}).rejected,['draw.softpalMessage']);
 assert.equal('softpalMessage' in ED.settings(base),false,'off: the settings as before');
 assert.doesNotMatch(ED.krkrControlText(ED.settings(base),new Map()),/softpal/);
 const softpal=require('./helpers/kirikiri-seeded.cjs').seededFor('softpal',{exe:'X:/games/somewhere/game.exe',title:'ある作品',folder:'X:/games/somewhere'});
 /* not yet seen working in a full MeguLit: off everywhere until a game's diff (or the owner, testing) switches it on */
 assert.equal(softpal.draw.softpalMessage,false,'the engine layer leaves it off');
 assert.equal('softpalMessage' in ED.settings(softpal),false);
 assert.match(ED.krkrControlText(ED.settings({...softpal,draw:{...softpal.draw,softpalMessage:true}}),new Map()),/^#cfg roles=0 embed=0 zh=1 softpalMessage=1\r\n/,'nothing else is granted');
 for(const engine of ['cmvs','majiro','kirikiri','unknown'])assert.equal(Profiles.profileFor({engine}).draw.softpalMessage,false,engine);
});

/* ---- the replay ---------------------------------------------------------------------------------------------------------- */
const T='ToMe_ENGINE_TEXT engine=softpal ';
const NAME=T+'ev=text role=name id=1 x=96 y=518 size=26 canvas=1280x720 hidden=1 text=憂緒';
const tmp=p=>fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),p));
async function rig(t,{client=[1280,720]}={}){
 const out=new PassThrough(),child=Object.assign(new EventEmitter(),{stdout:out,stdin:{write:()=>true,on(){}},kill(){}});
 const native=tmp('n-'),hook=tmp('h-'),logs=tmp('l-'),folder=tmp('softpal-game-');t.after(()=>{for(const d of [native,hook,logs,folder])fs.rmSync(d,{recursive:true,force:true});});
 fs.writeFileSync(path.join(native,'HookBridge.exe'),'');for(const n of ['LunaHost64.dll','LunaHook32.dll','LunaHook64.dll'])fs.writeFileSync(path.join(hook,n),'');
 const sent=[];let placement;
 const h=new HookNative({native,hook,logs},e=>{if(e.type==='hookGlyphExtra')placement.extras(h.state.hookGlyphExtras);},()=>child,()=>100000);
 clearInterval(h.timer);t.after(()=>clearInterval(h.timer));
 h.start({pid:process.pid,hwnd:'1',name:'LeyLine.exe',started:'1234567890123'});h.process=child;h.send=()=>{};h.trace=()=>{};
 h.profile=Profiles.profileFor({engine:'softpal'});h.profileInput={folder};
 placement=new OverlayPlacement({send:m=>sent.push(m)});
 placement.configure({},{bound:true,clientWidth:client[0],clientHeight:client[1]});
 const say=async(...lines)=>{for(const line of lines)out.write(JSON.stringify({type:'hookEngineText',line})+'\n');for(let i=0;i<3;i++)await new Promise(r=>setImmediate(r));};
 const drawn=()=>sent.filter(m=>m.type==='textPlaceExtra').at(-1)?.items||[];
 return {h,say,drawn,sent};
}
const round=r=>r.map(v=>Math.round(v));

test('replay: the name the engine was handed blanks for is drawn by the reader on the name plate, at the game\'s scale',async t=>{
 const r=await rig(t,{client:[1920,1080]});
 await r.say(NAME);
 const items=r.drawn();
 assert.equal(items.length,1);assert.equal(items[0].kind,'n');assert.equal(items[0].text,'憂緒');
 assert.deepEqual(items[0].rects.map(round),[[144,777,39,39],[183,777,39,39]],'the first glyph\'s place on the canvas the hook said, x1.5');
});

test('replay: several lines in a row: each speaker replaces the last, a line without a name takes it away, a name the game drew is not drawn twice',async t=>{
 const r=await rig(t);
 await r.say(NAME);assert.deepEqual(r.drawn().map(i=>i.text),['憂緒']);
 await r.say(T+'ev=text role=name id=1 x=96 y=518 size=26 canvas=1280x720 hidden=1 text=道久');
 assert.deepEqual(r.drawn().map(i=>[i.text,round(i.rects[0])]),[['道久',[96,518,26,26]]],'never two names');
 await r.say(T+'ev=gone id=1');assert.deepEqual(r.drawn(),[],'narration');
 await r.say(T+'ev=text role=name id=1 x=96 y=518 size=26 canvas=1280x720 hidden=0 text=憂緒');assert.deepEqual(r.drawn(),[],'the hide is off: the game shows this one');
 await r.say(NAME);assert.equal(r.drawn().length,1);
});

test('replay: a row without a canvas is not placed for Softpal; a damaged line is not a row',async t=>{
 const r=await rig(t);
 await r.say(T+'ev=text role=name id=1 x=96 y=518 size=26 hidden=1 text=憂緒',T+'ev=text role=name id=1 x=96 y=518 size=26 canvas=12x7 hidden=1 text=憂緒',T+'ev=text role=name id=1 x=96 y=518 size=26 canvas=1280x720 hidden=1 text=',
  'ToMe_ENGINE_TEXT engine=softpal message found handler=27e90 name=26173 line=26030','ToMe_ENGINE_TEXT engine=softpal on');
 assert.deepEqual(r.drawn(),[]);
 assert.deepEqual(Rows.parse(NAME),{engine:'softpal',ev:'text',role:'name',id:'1',x:96,y:518,size:26,canvas:[1280,720],hidden:true,text:'憂緒'});
});

test('the hook side: off unless the control file asks, only the recognised calls, the engine\'s own name buffer is not written',()=>{
 const hook=fs.readFileSync(path.join(root,'native/megulithook/PalMessage.h'),'utf8'),engine=fs.readFileSync(path.join(root,'native/megulithook/Pal.cpp'),'utf8');
 assert.match(hook,/if \(!InterlockedCompareExchange\(&Ready, 0, 0\) \|\| !InterlockedCompareExchange\(&On, 0, 0\)\)\s+return;/);
 assert.match(hook,/bool hidden = HideRequested\(\) && PalMessageSig::Blank\(text, blank, sizeof\(BlankRing\[0\]\)\);/,'only while the line is being hidden');
 assert.match(hook,/\*argument = \(uintptr_t\)blank;/,'the routine is given a pointer to a blank copy');
 assert.doesNotMatch(hook,/strcpy_s\(\(char \*\)text|memcpy\(\(void \*\)text/,'the engine\'s buffer is never written');
 assert.match(hook,/if \(!ok\)\s+return;\s+InterlockedExchange\(&Ready, 1\);/,'an unrecognised build never arms');
 assert.match(hook,/on = flags == 1 && names;/,'exactly one softpalMessage=1 token, and the user\'s 名字牌也换成 MeguLit 的字 (the control file\'s line #names)');
 assert.match(hook,/!strcmp\(other, "#names"\)/);
 assert.match(fs.readFileSync(path.join(root,'native/megulithook/selftest/palmessage-off.cpp'),'utf8'),/no #names: the engine draws its own name, nothing said/);
 assert.match(engine,/buffer->from\(Pending\.bytes \+ Pending\.slice\.prefix, \(int\)Pending\.slice\.body\);[\s\S]*?PalMessage::Row\(s, &s->stack\[2\]\);/,'the text goes to the host before the routine is handed a blank');
 assert.match(engine,/bool hooked = NewHook\(hp, "Pal"\);\s+if \(hooked\)\s+PalMessage::Arm\(addr\);/);
 assert.match(engine,/PalMessage::Placed\(px \+ g\.x, py \+ g\.y, g\.size \? g\.size : largest\);/,'the place is the text sprite\'s own transaction');
 assert.match(fs.readFileSync(path.join(root,'native/megulithook/build-x86.cmd'),'utf8'),/for %%F in \(PalMessage\.h PalMessageSig\.h\)/);
 assert.match(fs.readFileSync(path.join(root,'native/megulithook/selftest/run.cmd'),'utf8'),/run-palmessage\.cmd/);
 /* off: Row and Placed change nothing the engine reads and say nothing (selftest/palmessage-off.cpp) */
 assert.match(fs.readFileSync(path.join(root,'native/megulithook/selftest/run-palmessage.cmd'),'utf8'),/palmessage-off\.cpp[\s\S]*off32\.exe" \|\| exit \/b 1/);
});
