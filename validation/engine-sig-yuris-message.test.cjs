// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* YU-RIS message write-back (docs/engine-yuris-embed.md): the WORD and RETURNCODE instruction handlers of a build.
   1. the reference matcher (tools/engine-sigs/yuris-message.cjs) on the fixture segments of the five builds seen (YU-RIS 0.450,
      0.474 twice, 0.500, 0.555): one WORD, one RETURNCODE, the fields the native matcher must also find
      (native/megulithook/selftest/yurismessage.cpp runs the same bytes);
   2. near misses never match, and a build with two candidates is not taken;
   3. the exes on this PC (matched by SHA-256, read only): the same result on the whole code section. Skipped when not here;
   4. the kernel side: draw.yurisMessage is off by default, a version-layer key, reaches the control file as "yurisMessage=1",
      and the message stream accepts only hide replies. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
/* the kernel side stands for a game a seed knows: a game nobody calibrated takes the engine file's advice (validation/yuris-uncalibrated.test.cjs) */
const {seededFor}=require('./helpers/kirikiri-seeded.cjs');
const Y=require('../tools/engine-sigs/yuris-message.cjs'),{textOf}=require('../tools/engine-sigs/yuris-draw.cjs');
const root=path.join(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');
const fx=JSON.parse(read('validation/fixtures/engine-sigs/yuris-message.json'));
const EXES={'josou-sanmyaku':'E:/GAL/女装山脉/女装山脈.exe','euphoria':'E:/GAL/euphoria/euphoria/euphoria.exe','euphoria-hd-1.474':'E:/GAL/euphoria/euphoriaHD/euphoriaHD.exe'};

/* the segments at their own addresses, zero between them */
function image(s){const segs=s.segments.map(x=>({va:parseInt(x.va,16),bytes:Buffer.from(x.hex,'hex')})),va=Math.min(...segs.map(x=>x.va))-0x40,end=Math.max(...segs.map(x=>x.va+x.bytes.length))+0x40;
 const code=Buffer.alloc(end-va);for(const x of segs)x.bytes.copy(code,x.va-va);return {code,va,segs};}

test('fixture segments: one WORD and one RETURNCODE handler each, with the message context fields',()=>{
 assert.deepEqual(Object.values(fx.snippets).map(s=>s.yuris).sort(),['0.450','0.474','0.474','0.500','0.555']);
 for(const [name,s] of Object.entries(fx.snippets)){
  const {code,va}=image(s),r=Y.find(code,va);
  assert.deepEqual([r.words,r.returns],[1,1],name);
  assert.deepEqual(Y.hex(r.hit),s.expect,name);
 }
 const old=fx.snippets['josou-sanmyaku'].expect,late=fx.snippets['monochrome-empire-trial'].expect;
 assert.deepEqual([old.textOff,old.sizesOff,old.lenOff,old.countOff],['0x38','0x3c','0x58','0x5c'],'0.450: the message context with its attribute arrays');
 assert.deepEqual([late.textOff,late.sizesOff,late.lenOff,late.countOff],['0x18','0x1c','0x20','0x24'],'0.555: the short message context, found by the same structure');
});

test('near misses never match; two candidates are not taken',()=>{
 const s=fx.snippets['josou-sanmyaku'],{code,va,segs}=image(s),hit=Y.find(code,va).hit,at=a=>a-va;
 const without=patch=>{const c=Buffer.from(code);patch(c);return Y.find(c,va);};
 /* the function is not a handler of the instruction table: its table store is gone */
 const store=segs.find(x=>x.bytes.length===10&&x.bytes.readUInt32LE(6)===hit.wordEntry);
 assert.equal(without(c=>c.fill(0x90,at(store.va),at(store.va)+10)).hit,null,'WORD without its table store');
 /* another message bound */
 const cmp=code.indexOf(Buffer.from([0x81,0xf9,0xfe,0x1f,0,0]));
 assert.equal(without(c=>{c[cmp+2]=0xff;}).words,0,'not the 0x1ffe bound');
 /* the prologue does something position dependent */
 assert.equal(without(c=>{c[at(hit.wordEntry)+1]=0xe8;}).words,0,'a call in the prologue');
 /* RETURNCODE stores another code than E */
 const e=code.indexOf(Buffer.from([0xc6,0x04,0x01,0x45]),at(hit.returnEntry));
 assert.equal(without(c=>{c[e+3]=0x43;}).returns,0,'not the E code');
 /* a second WORD handler: which one runs is unknown, nothing is hooked */
 const twice=Buffer.concat([code,Buffer.alloc(0x100)]),seg=segs.find(x=>x.va===hit.wordEntry-0x10),dupAt=code.length+0x40;
 seg.bytes.copy(twice,dupAt);const tableStore=Buffer.from(store.bytes);tableStore.writeUInt32LE(va+dupAt+0x10,6);tableStore.copy(twice,code.length+0x10);
 const two=Y.find(twice,va);assert.equal(two.words,2);assert.equal(two.hit,null);
});

test('choices: the call instruction and its argument tables, found in every build',()=>{
 for(const [name,s] of Object.entries(fx.snippets)){
  const {code,va}=image(s),c=Y.findCall(code,va);
  assert.equal(c.found,2,name+': GOSUB and RETURN read the tables');
  assert.deepEqual(Y.hex(c.hit),s.expectCall,name);
 }
 const old=fx.snippets['josou-sanmyaku'].expectCall,late=fx.snippets['monochrome-empire-trial'].expectCall;
 assert.equal(old.params,10,'0.450: ten parameters per kind (the strings are ids 21..30, as the script reader reads ES.SEL.SET)');
 assert.equal(late.params,16,'0.555: sixteen');
 /* one reader alone, or a handler that does not copy a string value: nothing is taken */
 const s=fx.snippets['josou-sanmyaku'],{code,va,segs}=image(s),hit=Y.findCall(code,va).hit;
 const ret=segs.find(x=>x.bytes.length===10&&![hit.entry,parseInt(s.expect.wordEntry,16),parseInt(s.expect.returnEntry,16)].includes(x.bytes.readUInt32LE(6)));
 const a=Buffer.from(code);a.fill(0x90,ret.va-va,ret.va-va+10);assert.deepEqual([Y.findCall(a,va).found,Y.findCall(a,va).hit],[1,null]);
 const b=Buffer.from(code),g=Buffer.alloc(4);g.writeUInt32LE(hit.valueTable);
 for(let i=b.indexOf(g,hit.entry-va);i>=0&&i<hit.entry-va+0x400;i=b.indexOf(g,i+1))b[i+4]=0x90;/* the call after the value load is gone */
 assert.equal(Y.findCall(b,va).hit,null);
});

test('a different or incomplete integer reader disables placement without losing choice text',()=>{
 for(const [name,s] of Object.entries(fx.snippets)){
  const {code,va}=image(s),hit=Y.findCall(code,va).hit;
  assert.ok(hit.intTable>0,name);
  const word=Buffer.alloc(4);word.writeUInt32LE(hit.intTable);
  const i=code.indexOf(word,hit.entry-va);
  assert.ok(i>=0&&i<hit.entry-va+0x400,name);
  for(const alter of [b=>{b[i+7]^=1;},b=>{b[i]^=8;b[i+7]^=8;},b=>{b[i-1]^=8;}]){
   const bad=Buffer.from(code);alter(bad);
   assert.deepEqual(Y.findCall(bad,va).hit,{...hit,intTable:0},name);
  }
 }
});

for(const [name,exe] of Object.entries(EXES)){
 const here=fs.existsSync(exe);
 test('exe on this PC, '+name+': the same handlers in the whole code section',{skip:!here&&'not on this PC'},()=>{
  const buf=fs.readFileSync(exe),sha=crypto.createHash('sha256').update(buf).digest('hex');
  const t=textOf(buf),r=Y.find(t.code,t.va);
  assert.deepEqual([r.words,r.returns],[1,1]);
  if(sha===fx.snippets[name].sha256)assert.deepEqual(Y.hex(r.hit),fx.snippets[name].expect);
  const c=Y.findCall(t.code,t.va);assert.equal(c.found,2);
  if(sha===fx.snippets[name].sha256)assert.deepEqual(Y.hex(c.hit),fx.snippets[name].expectCall);
 });
}

test('draw.yurisMessage: off by default, version layer, only a seed that sets it reaches the control file',()=>{
 const P=require('../core/profiles/index.cjs'),D=require('../core/profiles/domains.cjs'),ED=require('../core/engine-draw.cjs');
 assert.equal(P.profileFor({}).draw.yurisMessage,false);assert.equal(seededFor('yuris').draw.yurisMessage,false,'the engine layer leaves it off for a game a seed knows');
 assert.equal(D.layerOf('draw.yurisMessage'),'version');assert.deepEqual(D.clean({draw:{yurisMessage:'true'}}).rejected,['draw.yurisMessage']);
 const off=new ED.EngineDraw({profile:seededFor('yuris'),transport:{write:()=>assert.fail('nothing to write'),stop(){}}});
 assert.equal(off.active,false);assert.doesNotMatch(ED.krkrControlText(off.cfg,new Map()),/yurisMessage/);
 const profile=structuredClone(seededFor('yuris'));profile.draw.yurisMessage=true;const writes=[];
 const on=new ED.EngineDraw({profile,hiding:true,transport:{write:c=>writes.push(c),stop(){}}});
 assert.equal(on.active,true);assert.match(ED.krkrControlText(writes.at(-1),new Map()),/^#cfg roles=0 embed=0 zh=1 yurisMessage=1\r\n/);
});

/* A name plate that is a picture (女装山脈 0.450, native/megulithook/YurisNamePlate.h): the version's data travels as the engine
   table line of the control file, the line the hook parses. Nothing new in the kernel: draw.engineTable is the version
   layer's existing key, null by default. */
test('the name plate data of a version reaches the control file as the yuris table line',()=>{
 const P=require('../core/profiles/index.cjs'),D=require('../core/profiles/domains.cjs'),ED=require('../core/engine-draw.cjs');
 assert.equal(seededFor('yuris').draw.engineTable,null,'no YU-RIS game has a table unless its version diff gives one');
 const table={engine:'yuris',nameCg:1,nameLayer:'_NAMETMP',nameFile:29,nameAt:[168,403],nameSize:24,canvas:[800,600]};
 const cleaned=D.clean({draw:{yurisMessage:true,engineTable:table}});assert.deepEqual(cleaned.rejected,[]);
 assert.equal(D.layerOf('draw.engineTable'),'version');
 const profile=structuredClone(seededFor('yuris'));profile.draw.yurisMessage=true;profile.draw.engineTable=cleaned.value.draw.engineTable;const writes=[];
 new ED.EngineDraw({profile,hiding:true,transport:{write:c=>writes.push(c),stop(){}}});
 assert.equal(ED.krkrControlText(writes.at(-1),new Map()).split('\r\n').slice(0,2).join('\n'),
  '#cfg roles=0 embed=0 zh=1 yurisMessage=1\n#table yuris nameCg=1 nameLayer=_NAMETMP nameFile=29 nameAt=168,403 nameSize=24 canvas=800,600');
});

/* The game's backlog page (native/megulithook/YurisBacklog.h): the two labels ERIS's mode manager calls when the page comes up
   and goes away travel in the yuris table line, the line the hook parses. draw.engineTable is the version layer's existing key,
   null by default: nothing new in the kernel. */
test('the backlog labels of a version reach the control file as the yuris table line',()=>{
 const P=require('../core/profiles/index.cjs'),D=require('../core/profiles/domains.cjs'),ED=require('../core/engine-draw.cjs');
 assert.equal(seededFor('yuris').draw.engineTable,null,'no YU-RIS game has a table unless its version diff gives one');
 const cleaned=D.clean({draw:{yurisMessage:true,engineTable:{engine:'yuris',logOpen:'ES.LOG.INIT',logClose:'ES.LOG.END'}}});assert.deepEqual(cleaned.rejected,[]);
 const profile=structuredClone(seededFor('yuris'));profile.draw.yurisMessage=true;profile.draw.engineTable=cleaned.value.draw.engineTable;const writes=[];
 new ED.EngineDraw({profile,hiding:true,transport:{write:c=>writes.push(c),stop(){}}});
 assert.equal(ED.krkrControlText(writes.at(-1),new Map()).split('\r\n').slice(0,2).join('\n'),'#cfg roles=0 embed=0 zh=1 yurisMessage=1\n#table yuris logOpen=ES.LOG.INIT logClose=ES.LOG.END');
});

test('the control file is written for a game whose diff turns draw.yurisMessage on',()=>{
 const {HookNative}=require('../core/hook-native.cjs'),P=require('../core/profiles/index.cjs'),ED=require('../core/engine-draw.cjs');
 const h=Object.create(HookNative.prototype),writes=[];Object.assign(h,{emit(){},trace(){},notify(){},state:{gameProcessId:4322},profile:seededFor('yuris')});
 const old=ED.KrkrTransport.prototype.write;ED.KrkrTransport.prototype.write=function(c){writes.push(c);};
 try{h.drawSync();assert.equal(h.engineDraw,undefined,'nothing for a YU-RIS game without the key');
  const p=structuredClone(h.profile);p.draw.yurisMessage=true;h.setProfile(p);assert.equal(writes.at(-1).yurisMessage,true);}
 finally{ED.KrkrTransport.prototype.write=old;h.engineDraw?.stop();}
});

test('the hook: armed from Yuris.cpp, built with the DLL, quiet register streams while it owns the text',()=>{
 const src=read('native/megulithook/Yuris.cpp'),hook=read('native/megulithook/YurisMessage.h');
 assert.match(src,/YurisMessage::Arm\(processStartAddress, codepage, Yuris6Clean, &YurisDraw::Installed, &YurisDraw::HideWanted, &YurisDraw::Frame, YurisDraw::CallAt, YurisDraw::XSlot\)/);
 assert.match(src,/if \(ok && !exact474\)/,'the exact euphoria HD 0.474 draw adapter keeps its build');
 assert.equal((src.match(/YurisMessage::Owns\(\)/g)||[]).length,2,'YU-RIS6 and EmbedYURIS6 stay quiet');
 assert.match(hook,/yurisMessage=1/);assert.match(hook,/"EmbedYURISMessage"/);assert.match(hook,/if \(Roles & Body\) buffer->from\(c\.text, \*c\.length\);/,'only a dialogue grant exposes the message stream');
 assert.match(hook,/if \(!On \|\| \(Roles & Keep\) \|\| !\(Roles & Body\) \|\| !Append/,'a secondary role or keep request cannot blank dialogue');
 assert.match(read('native/megulithook/texthook.cc'),/else if \(hp\.embed_fun && MeguLitEmbedRefused\)\s+MeguLitEmbedRefused\(&hp, MeguLitEmbedLate\);/,'a line the bridge does not take goes back to a hook that hid it ahead (behaviour: selftest/yurismessage.cpp)');
 assert.match(read('native/megulithook/build-x86.cmd'),/YurisMessage\.h YurisMessageSig\.h YurisMessageHide\.h/);
 assert.match(read('native/megulithook/selftest/run.cmd'),/yurismessage\.cpp/);
});

test('the hide leaves the message to the backlog: the rasterizer hides glyphs, and WORD only rebuilds a blank answer',()=>{
 const src=read('native/megulithook/Yuris.cpp'),hook=read('native/megulithook/YurisMessage.h'),draw=read('native/megulithook/YurisDraw.h');
 assert.match(src,/YurisDraw::HideHook = YurisMessage::Glyph;/,'the glyph loop hook asks the message hook what to draw');
 /* the blank answer returns before anything is written into the message context */
 const embed=hook.slice(hook.indexOf('static void Embed('),hook.indexOf('static void *MakeAppend('));
 assert.match(embed,/!YurisMessageHide::OnlyBlank\([^\n]+\)\) \{ GiveBack\(\); return; \}\s+if \(DrawInstalled && \*DrawInstalled\) \{/,'reject text before choosing the hide path');
 assert.match(embed,/if \(DrawInstalled && \*DrawInstalled\) \{\s+HideMessage\(c, marks\);[^}]+return;\s+\}[^}]+\*c\.length = 0;/,'the rasterizer keeps the message intact; only the fallback rebuilds WORD');
 const hide=hook.slice(hook.indexOf('static void HideMessage('),hook.indexOf('static void Text('));
 assert.match(hide,/InterlockedExchange\(&Hiding, 1\);/);assert.doesNotMatch(hide,/c\.length = |c\.count = |memcpy|memset/,'hiding at the rasterizer writes nothing into the message');
 assert.match(hook,/InterlockedExchange\(&Hiding, 0\); \/\/ a new message/,'the next message starts unhidden');
 /* the gate hands the blitter the replacement character in EAX and stays out of the way without one */
 assert.match(draw,/test eax,eax[^\r\n]*\s+jz draw\s+mov \[ebx\+28\],eax/);
 assert.match(draw,/if\(!HideWanted\|\|!HideHook\)return nullptr;\s+ReadPen\(callerEsp\);\s+return HideSafe\(ch\);/,'nothing is asked, and no pen is read, unless the hide is wanted');
 assert.match(draw,/if\(HideWanted&&HideAsked\(\)\)Install\(\);/,'asked for apart from the roles observation, and only when the control file itself says yurisMessage=1');
 assert.match(draw,/HideAsked\(\)\{[^\n]*LoadKey\("yurisMessage"\)/,'the hide switch is read from the control file');
});
