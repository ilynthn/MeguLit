// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 (owner: 「我不希望看到任何游戏原文在对话框，只希望看到我们 MeguLit 的」). Old Majiro: the engine's string draw keeps a
   glyph cache, so a character that was drawn once never reaches TextOutA again and the GDI layer's hide left every repeated
   character of a hidden line on the page. The interpreter's proc opcode (0x841) draws the message one character at a time
   through one call of the string draw; while the dialogue is hidden that call is handed blanks, before the cache.

   1. The message draw call (tools/engine-sigs/majiro-message.cjs, mirror of native/megulithook/MajiroMessageSig.h) on the real
      bytes of one old-Majiro program.
   2. The switch: draw.majiroMessage through the real profile layers, HookNative and the control file the hook reads. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const M=require('../tools/engine-sigs/majiro-message.cjs'),fx=require('./fixtures/engine-sigs/majiro-message.json');
const Profiles=require('../core/profiles/index.cjs'),D=require('../core/profiles/domains.cjs'),ED=require('../core/engine-draw.cjs'),{HookNative}=require('../core/hook-native.cjs');
const root=path.join(__dirname,'..');

function image(){const b=Buffer.alloc(fx.imageSize);for(const k of fx.blocks)Buffer.from(k.hex,'hex').copy(b,k.rva);return b;}
const build=(b,draw=fx.draw,size=fx.imageSize)=>M.build(b.subarray(0,size),fx.imageBase,fx.code[0],Math.min(fx.code[1],size),draw);
const entry=op=>fx.table+(op-M.FIRST)*4;

test('the message draw call of STARLESS 体験版: 0x841 is proc, and the call after the bracket check draws the message',()=>{
 const r=build(image());
 assert.deepEqual(r,{ok:true,why:'',table:fx.table,proc:fx.proc,text:fx.text,site:fx.site,ret:fx.site+5,slot:fx.slot});
 assert.equal(fx.slot,0x118190,'the message slot proc and the text opcode both read');
 assert.equal(fx.otherDrawCalls.length,2,'the string draw has other callers');
 for(const other of fx.otherDrawCalls)assert.ok(other<r.proc||other>=r.proc+0x2000,'text the scripts draw themselves reaches the string draw from outside proc');
});

test('a build that does not fit is left alone',()=>{
 const base=image();
 { const b=Buffer.from(base);b.writeUInt32LE(base.readUInt32LE(entry(M.TEXT)),entry(M.PROC));assert.deepEqual(build(b),{ok:false,why:'proc case'},'0x841 without its 「push 2; call」'); }
 { const b=Buffer.from(base);b.writeUInt32LE(0,entry(M.PROC));assert.equal(build(b).ok,false,'0x841 outside the code'); }
 { const b=Buffer.from(base);for(let p=fx.site-0x80;p<fx.site;p++)if(b[p]===0x68&&b[p+1]===0x75&&b[p+2]===0x81)b[p+1]=0x76;assert.equal(build(b).why,'message draw','no opening-bracket check before the call'); }
 assert.equal(build(base,fx.draw+0x10).why,'message draw','another function as the string draw');
 { const b=Buffer.from(base);for(let p=fx.code[0];p+6<fx.code[1];p++)if(b[p]===0x8d&&b.readUInt32LE(p+2)===0xfffff7ca)b[p+2]=0xcb;assert.deepEqual(build(b),{ok:false,why:'opcode table'}); }
 { const b=Buffer.from(base),at=fx.site+0x100;Buffer.from('6875810000','hex').copy(b,at-0x20);b[at]=0xe8;b.writeInt32LE(fx.draw-(at+5),at+1);assert.equal(build(b).why,'message draw','two candidate calls'); }
 assert.equal(build(base,fx.draw,fx.table+8).ok,false,'a table outside the image');
 assert.deepEqual(M.build(Buffer.alloc(0x2000),0x400000,0x1000,0x2000,0x1100),{ok:false,why:'opcode table'},'no Majiro code at all');
});

const sample=process.env.MEGULIT_MAJIRO_MESSAGE_SAMPLE||'H:/MeguLit-Work/samples/majiro-starless-trial/starless_trial2/starless体験版２.exe';
test('the original program: the fixture is its bytes, and the whole file gives the same call',{skip:!fs.existsSync(sample)&&'sample absent on this machine'},()=>{
 const raw=fs.readFileSync(sample);assert.equal(crypto.createHash('sha256').update(raw).digest('hex'),fx.sha256);assert.equal(raw.length,fx.fileBytes);
 const m=M.mapped(sample),table=fx.blocks.find(b=>b.rva===fx.table);
 for(const b of fx.blocks)if(b!==table)assert.equal(m.image.subarray(b.rva,b.rva+b.hex.length/2).toString('hex'),b.hex,'block '+b.rva.toString(16));
 const r=M.scanFile(sample);assert.equal(r.ok,true);assert.equal(r.draw,fx.draw);assert.equal(r.site,fx.site);assert.equal(r.proc,fx.proc);assert.equal(r.text,fx.text);
});

test('other engines\' programs have no Majiro message draw call',()=>{
 let inspected=0;
 for(const f of require('./fixtures/engine-sigs/draw-sites-files.json')){
  if(!fs.existsSync(f.path))continue;
  let r;try{r=M.scanFile(f.path);}catch{continue;}/* a 64-bit or packed file is no Majiro program */
  assert.equal(r.ok,false,f.path);inspected++;
 }
 console.log('# unrelated engine binaries inspected: '+inspected);
});

test('what the engine is handed: a blank of the same width for every character, nothing for a piece that is already blank',()=>{
 const sj=s=>Buffer.from(s,'latin1'),hex=b=>b&&b.toString('hex');
 assert.equal(hex(M.blank(sj('\x82\xdc'))),'8140');assert.equal(hex(M.blank(sj('\x81\x75'))),'8140','the bracket too');
 assert.equal(hex(M.blank(sj('A'))),'20');assert.equal(hex(M.blank(sj('\x82\xdc\x82\xb3a'))),'8140814020','a longer piece keeps its length');
 for(const same of ['\x81\x40',' ','','\x82'])assert.equal(M.blank(sj(same)),null,JSON.stringify(same));
});

/* not yet seen working in a full MeguLit: off everywhere until a game's diff (or the owner, testing) switches it on */
const {seededFor}=require('./helpers/kirikiri-seeded.cjs');
const onFor=p=>({...p,draw:{...p.draw,majiroMessage:true}});
test('the diff key: off in the kernel and the Majiro engine layer; switched on, one more token on the control file\'s first line',()=>{
 const base=Profiles.profileFor({});
 assert.equal(base.draw.majiroMessage,false);
 assert.deepEqual(D.clean({draw:{majiroMessage:true}}),{value:{draw:{majiroMessage:true}},rejected:[]});assert.deepEqual(D.clean({draw:{majiroMessage:1}}).rejected,['draw.majiroMessage']);
 assert.equal('majiroMessage' in ED.settings(base),false,'off: the settings as before');
 assert.doesNotMatch(ED.krkrControlText(ED.settings(base),new Map()),/majiro/);
 const majiro=seededFor('majiro',{exe:'X:/games/somewhere/game.exe',title:'ある作品',folder:'X:/games/somewhere'});
 assert.equal(majiro.draw.majiroMessage,false,'the engine layer leaves it off');
 assert.equal('majiroMessage' in ED.settings(majiro),false);
 assert.match(ED.krkrControlText(ED.settings(onFor(majiro)),new Map()),/^#cfg roles=0 embed=0 zh=1 majiroMessage=1\r\n/,'nothing else is granted');
 for(const engine of ['cmvs','softpal','kirikiri','unknown'])assert.equal(Profiles.profileFor({engine}).draw.majiroMessage,false,engine);
});

test('replay: a Majiro game\'s profile reaches the hook\'s control file as soon as the game is bound, and leaves it with the game',()=>{
 const majiro=onFor(seededFor('majiro',{exe:'X:/games/somewhere/game.exe',title:'ある作品',folder:'X:/games/somewhere'})),writes=[];
 const h=Object.create(HookNative.prototype);Object.assign(h,{profile:Profiles.profileFor({}),state:{gameProcessId:4282},trace(){},notify(){},emit(){}});
 const saved=ED.KrkrTransport.prototype.write,savedStop=ED.KrkrTransport.prototype.stop;ED.KrkrTransport.prototype.write=function(c){writes.push(ED.krkrControlText(c,new Map()));};ED.KrkrTransport.prototype.stop=function(){writes.push('stop');};
 try{
  h.drawSync();assert.equal(h.engineDraw,undefined,'the kernel profile writes no control file');
  h.setProfile(majiro);assert.equal(h.engineDraw.pid,4282);assert.match(writes.at(-1),/^#cfg roles=0 embed=0 zh=1 majiroMessage=1\r\n/);
  h.setProfile(Profiles.profileFor({engine:'cmvs'}));assert.equal(writes.at(-1),'stop','another game: the control file is taken back');
 }finally{h.engineDraw?.stop?.();ED.KrkrTransport.prototype.write=saved;ED.KrkrTransport.prototype.stop=savedStop;}
});

test('the hook side: off unless the control file asks, only the recognised call, the host still gets the piece, the backlog is not touched',()=>{
 const hook=fs.readFileSync(path.join(root,'native/megulithook/MajiroMessage.h'),'utf8'),engine=fs.readFileSync(path.join(root,'native/megulithook/Majiro.cpp'),'utf8');
 assert.match(hook,/if \(!InterlockedCompareExchange\(&Ready, 0, 0\) \|\| !InterlockedCompareExchange\(&On, 0, 0\)\)\s+return;/);
 assert.match(hook,/if \(!HideRequested\(\)\)\s+return;/,'only while the host hides');
 assert.match(hook,/if \(!piece \|\| \(\(std::uint32_t\)\(context->retaddr - Image\) != Message\.ret && !PartOfMessage\(piece\)\)\)\s+return;/,'the draw proc makes, or a piece of the message proc took (2026-12-08 live: STARLESS draws its rows through a text syscall)');
 assert.match(hook,/hp\.address = Image \+ Message\.proc;[\s\S]*hp\.text_fun = Remember;/,'a quiet hook at the entry of proc keeps the message');
 assert.match(hook,/if \(!ok\)\s+return;\s+InterlockedExchange\(&Ready, 1\);/,'an unrecognised build never arms');
 /* off: Piece changes nothing the engine reads and logs nothing (selftest/majiromessage-off.cpp) */
 assert.match(fs.readFileSync(path.join(root,'native/megulithook/selftest/run-majiro.cmd'),'utf8'),/majiromessage-off\.cpp[\s\S]*off32\.exe" \|\| exit \/b 1/);
 assert.match(hook,/if \(\(on \|\| body\) && !InterlockedCompareExchange\(&ProcHooked, 1, 0\)\)\s+\{\s+HookParam hp;\s+hp\.address = Image \+ Message\.proc;[\s\S]*?if \(!NewHook\(hp, "MajiroProc"\)\)\s+on = false/,'the quiet hook at proc goes in only once the switch is on; if it cannot, the switch stays off');
 assert.match(hook,/on = flags == 1;/,'exactly one majiroMessage=1 token');
 assert.match(hook,/Msg::Log\("MeguLit_GDIHIDE hit fn=majiromessage size=0 n=1"\);/,'the bridge is told the hide happened, as the GDI layer tells it');
 assert.match(engine,/buffer->from\(\(LPCSTR\)arg3\);[\s\S]*?if \(!hp->user_value\)\s+MajiroMessage::Piece\(context\);/,'the piece goes to the host before the engine is handed a blank; the old engine only');
 assert.match(engine,/bool hooked = NewHook\(hp, "Majiro"\);\s+if \(hooked\)\s+MajiroMessage::Arm\(addr\);/);
 assert.match(fs.readFileSync(path.join(root,'native/megulithook/build-x86.cmd'),'utf8'),/for %%F in \(Majiro\.cpp MajiroMessage\.h MajiroMessageSig\.h MajiroRows\.h\) do copy /);
 assert.match(fs.readFileSync(path.join(root,'native/megulithook/selftest/run-majiro.cmd'),'utf8'),/majiromessage\.cpp/);
});
