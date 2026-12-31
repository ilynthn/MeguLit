// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 NScripter (the original nscr.exe builds; うみねこのなく頃に（海猫鸣泣之时）EP1 and ほたるゆき -SnowSky Edition-):
   the dialogue used to reach MeguLit only through the generic Windows text hooks, one glyph call at a time, and was hidden by
   guessing those glyph calls. Now the interpreter's own text routine is read (tools/engine-sigs/nscripter-text.cjs =
   native/megulithook/NScripterTextSig.h, found by structure in each build) and a hidden line is not drawn at that source
   (native/megulithook/NScripterText.h), switched on by draw.nscripterText in the control file. This test pins:
   - the signature on the fixture windows of both builds, near misses refused, the local exes when present;
   - the grammar of one text piece: what the player reads, with commands and ruby readings left out;
   - the key: off in the kernel, on for NScripter, written to the control file as nscripterText=1; every other engine's
     control file as before;
   - the native side: nothing hooked before the control file asks, the log and the lookback untouched. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const T=require('../tools/engine-sigs/nscripter-text.cjs'),X=require('../tools/engine-sigs/x86-flow.cjs'),ED=require('../core/engine-draw.cjs'),Profiles=require('../core/profiles/index.cjs');
/* these tests pin the keys one by one: they start from an NScripter game whose seed decides (2026-12-22: a game no seed knows gets the
   reader from the engine file, validation/nscripter-uncalibrated.test.cjs) */
const seededNs=input=>require('./helpers/kirikiri-seeded.cjs').seededFor('nscripter',input);
const root=path.join(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');
const fixture=JSON.parse(read('validation/fixtures/engine-sigs/nscripter-text.json')).files;
const image=(f,windows=f.windows)=>T.windowsImage(f.base,f.slots,windows);
const sjis=s=>new TextDecoder('shift_jis').decode(s);
/* a piece as the script holds it: Shift-JIS, written here as hex of the two-byte characters between ASCII commands */
const piece=(...parts)=>Buffer.concat(parts.map(p=>typeof p==='string'?Buffer.from(p,'latin1'):Buffer.from(p)));
const J={open:[0x81,0x75],u:[0x82,0xa4],bar:[0x81,0x5b],bang:[0x81,0x49],sp:[0x81,0x40],kan:[0x8a,0xbf],ji:[0x8e,0x9a],ka:[0x82,0xa9],n:[0x82,0xf1],zi:[0x82,0xb6],close:[0x81,0x76]};

/* 2026-12-23: 3.05 to 3.07, the 2015 and 2018 builds of the official site and the 2001 to 2006 ones answered "no text switch"
   (hiding on, the game still drew its text): one fixture per compiler generation, all found by the same code */
const LTCG=['build-2015','build-2018'],NO_RUBY=['build-2001'];
const windowOf=(f,kind)=>f.windows.find(w=>w.kind===kind);
test('签名：2001 到 2026 年九个构建的夹具里各找到一处正文例程，偏移与夹具一致', () => {
 assert.deepEqual(fixture.map(f=>f.name),['umineko-ep1','hotaruyuki-snowsky','build-2001','build-2002','build-2006','build-2015','build-2018','build-3.05','build-3.07']);
 for(const f of fixture){const img=image(f),r=T.find(img);
  assert.equal(r.ok,true,f.name+': '+r.reason);assert.deepEqual(T.rva(img,r),f.expect,f.name);
  assert.ok(T.CORE.every(c=>r.controls.includes(c))&&r.controls.every(c=>T.CONTROLS.includes(c)),f.name);assert.equal(r.show,windowOf(f,'show').va,'the routine starts its window');
  assert.equal(r.pieceInEcx,LTCG.includes(f.name),f.name+': where the piece comes in');
  assert.ok(r.draws.length>=1&&r.draws.every(g=>g.at>r.show&&g.at<r.end));
  assert.equal(!r.ruby,NO_RUBY.includes(f.name),f.name);
  if(r.ruby)assert.ok(r.ruby.calls.length>=1&&r.ruby.calls.every(c=>c>r.show&&c<r.end),'the ruby routine is called from the text routine');}
 /* every register the compilers keep TextOutA in, and the direct call */
 assert.deepEqual([...new Set(fixture.flatMap(f=>f.expect.draws.map(d=>d[1])))].sort(),[-1,3,6,7]);
 /* the two builds are different code: nothing here is an address */
 assert.notDeepEqual(fixture[0].expect,fixture[1].expect);assert.notEqual(fixture[0].expect.glyphReg,fixture[1].expect.glyphReg);
});

test('签名：差一点的字节都不认，不会半认半挂', () => {
 for(const f of fixture){
  const mutate=fn=>{const w=f.windows.map(x=>({va:x.va,hex:x.hex}));const b=Buffer.from(w[0].hex,'hex');fn(b);w[0].hex=b.toString('hex');return T.find(image(f,w));};
  const sw=Buffer.from(f.windows[0].hex,'hex').indexOf(Buffer.from([0x83,0xf8,f.expect.range-1]));assert.ok(sw>0);
  assert.equal(T.find(T.windowsImage(f.base,[f.base],f.windows)).ok,false,'another import slot is not TextOutA');
  assert.equal(T.find(image(f,[f.windows[0]])).ok,NO_RUBY.includes(f.name),'a build whose text has ruby commands: without the ruby routine nothing is found');
  assert.equal(mutate(b=>{b[sw+2]--;}).ok,false,'a switch over another range');
  assert.equal(mutate(b=>{b[0]=0x90;}).ok,false,'no prologue');
  /* the class table: after the jump table, found through the fixture's own switch */
  const good=T.find(image(f)),at=good.classes-f.windows[0].va;assert.ok(at>0&&f.base+f.expect.end<=good.classes);
  /* one return that does not match the way the piece came in: not this routine */
  const w0=f.windows[0].va,body=Buffer.from(f.windows[0].hex,'hex');let ret=-1;for(let k=0;k<good.end-w0;){const d=X.decode(body,k);if(X.isRet(d))ret=k;k+=d.n;}
  assert.ok(ret>0);assert.match(mutate(b=>{b[ret+1]=0x0c;}).reason,/calling convention/);
  assert.match(mutate(b=>{b[at+0x40]=b[at+0x41];}).reason,/command set/,'@ no longer a command: another grammar');
  assert.match(mutate(b=>{b[at+0x5e]=b[at+0x40];}).reason,/command set/,'one command more (^): another grammar');
  assert.equal(T.find(image(f,[...f.windows,f.windows[0]])).ok,false,'two text routines');
  assert.equal(T.find(image(f,[{va:f.windows[0].va,hex:f.windows[0].hex.slice(0,f.windows[0].hex.length-2*f.expect.range)},...f.windows.slice(1)])).ok,false,'class table cut off');
 }
});

test('本机有这两个 exe 时：整个文件里也只有这一处，位置同夹具', {skip:!process.env.MEGULIT_NSCRIPTER_EXES&&'set MEGULIT_NSCRIPTER_EXES to a ;-separated list of nscr.exe builds'}, () => {
 let seen=0;
 for(const file of String(process.env.MEGULIT_NSCRIPTER_EXES||'').split(';').filter(Boolean)){
  const buf=fs.readFileSync(file),sha=crypto.createHash('sha256').update(buf).digest('hex'),f=fixture.find(x=>x.sha256===sha);if(!f)continue;
  const r=T.scanFile(file);assert.equal(r.ok,true,r.reason);const {ok,base,choice,...rest}=r;assert.equal(base,f.base);assert.deepEqual(rest,f.expect);assert.deepEqual(choice,f.choice);seen++;}
 assert.ok(seen>0,'none of the listed files is a fixture build');
});

test('一段正文：玩家读到的字，不含文本行指令和注音读音', () => {
 /* #ff0000「うー！@!w300　(漢字/かんじ)」_\!sd\ */
 const p=piece('#ff0000',J.open,J.u,J.bar,J.bang,'@!w300',J.sp,'(',J.kan,J.ji,'/',J.ka,J.n,J.zi,')',J.close,'_\\!sd\\');
 assert.equal(sjis(T.textOf(p)),'「うー！　漢字」');
 const toks=T.tokens(p);
 assert.equal(toks.filter(t=>t.t==='c'&&!t.reading).length,8);assert.equal(toks.filter(t=>t.reading).length,3);
 assert.deepEqual(toks.filter(t=>t.t==='x').map(t=>p.subarray(t.at,t.at+t.n).toString('latin1')),['#ff0000','@','!w300','(','/',')','_\\','!sd','\\']);
 /* a click wait or a page break alone is no text; a text button <12...> keeps its characters; {…} is a command */
 assert.equal(T.textOf(piece('@')).length,0);assert.equal(T.textOf(piece('\\')).length,0);
 assert.equal(sjis(T.textOf(piece('<12',J.u,J.u,'>'))),'うう');
 assert.equal(sjis(T.textOf(piece(J.u,'{1,2,3}',J.u,'/'))),'うう');
 assert.equal(sjis(T.textOf(piece(J.u,'!d200',J.u,'!s50',J.u,'&3',J.u))),'うううう');
});

test('JS 与原生是同一套：指令集、表长、注音例程范围', () => {
 const h=read('native/megulithook/NScripterTextSig.h');
 const controls=h.match(/Controls\[\] = \{([^}]*)\}/)[1].split(',').map(s=>parseInt(s,16));
 assert.deepEqual(controls,T.CONTROLS);
 assert.match(h,new RegExp('Table = 0x'+T.TABLE.toString(16)+','));assert.match(h,new RegExp('RubySpan = 0x'+T.RUBY_SPAN.toString(16)+','));
 /* the selftest runs the same fixture bytes through the native matcher */
 const snippets=read('native/megulithook/selftest/nscriptertext-snippets.h');
 for(const f of fixture){assert.ok(snippets.includes('"'+f.name+'", 0x'+f.base.toString(16)+', 0x'+f.slots[0].toString(16)+', 0x'+f.expect.show.toString(16)+','),f.name);assert.ok(f.windows.every(w=>snippets.includes(w.hex.slice(0,64))));}
 assert.match(read('native/megulithook/selftest/run.cmd'),/run-nscripter\.cmd/);
});

test('NScripter logsp requires an explicit role and a usable sprite. The old grant never hides the backlog',()=>{
 const t={"engine":"nscripter","show":"29880","glyph":"2a4b6","ruby":"20e20","rubyGlyph":"2121e","logSprite":301};
 const cfg=(draw,engineTable=t)=>ED.settings(seededNs({official:{draw:{engineTable,...draw}}}));
 assert.equal(require('../core/profiles/defaults.cjs').draw.nscripterBacklog,false);
 assert.equal(cfg({nscripterText:true}).nscripterRoles,undefined);
 assert.equal(cfg({nscripterText:true,nscripterBacklog:true}).nscripterRoles,7);
 assert.equal(cfg({nscripterBody:true,nscripterBacklog:true}).nscripterRoles,5);
 assert.equal(cfg({nscripterChoice:true,nscripterBacklog:true}).nscripterRoles,6);
 for(const patch of [{logSprite:-1},{logSprite:1000},{logSprite:'301'},{glyph:'?'},{show:'26340'},{engine:'other'}])
  assert.equal(cfg({nscripterBacklog:true},{...t,...patch}).nscripterText,undefined);
});

function recorder(){const t={writes:[],stops:0,write(cfg,entries){this.writes.push(ED.krkrControlText(cfg,entries));},stop(){this.stops++;}};return t;}
/* not live-checked in the full app for every build yet: off in the kernel and in the NScripter engine layer; the owner switches it
   on per game (the game's diff: draw.nscripterText) for the live test */
const nsOn=()=>seededNs({exe:'Neutral.exe',official:{draw:{nscripterText:true}}});
test('NScripter 阅读窗口只隐藏已接管的正文，切换绘制模式时选项和回想跟随原位绘制',t=>{
 const {HookNative}=require('../core/hook-native.cjs');
 const tmp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'ns-window-'));
 t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
 const h=new HookNative(tmp,()=>{}),wire=recorder();
 clearInterval(h.timer);
 const profile=draw=>seededNs({official:{draw}});
 h.profile=nsOn();
 const state={gameProcessId:42,gameHwnd:'1',bound:true};
 Object.assign(h,{pid:42,started:'',drawPid:42,process:{},send(){},trace(){},ownTextFn:()=>h.preferences.textRenderer==='compositor'});
 t.mock.method(ED,'KrkrTransport',function(){return wire;});
 h.ensureEngineDraw(42);
 const render=(prefs={},extra={})=>{
  h.configure({textRenderer:'overlay',hookProfile:'embed',hookHide:true,bindEnabled:true,hookAutoStart:true,...prefs},{...state,...extra});
  return wire.writes.at(-1);
 };
 assert.match(render(),/ nscripterRoles=1 nscripterHide=1/);
 assert.match(render({textRenderer:'compositor'}),/ nscripterText=1 nscripterHide=1/);
 const engineTable={engine:'nscripter',show:'29880',glyph:'2a4b6',ruby:'20e20',rubyGlyph:'2121e',logSprite:301};
 h.profile=profile({nscripterBody:true,nscripterChoice:true,nscripterBacklog:true,engineTable});
 h.engineDraw.setProfile(h.profile);
 assert.match(wire.writes.at(-1),/ nscripterRoles=7 nscripterHide=1/);
 assert.match(render(),/ nscripterRoles=1 nscripterHide=1/);
 h.ensureEngineDraw(43);
 assert.match(wire.writes.at(-1),/ nscripterRoles=1 nscripterHide=1/);
 for(const [prefs,extra] of [[{hookHide:false}],[{hookProfile:'read'}],[{},{bound:false}],[{},{coverEnabled:false}]])
  assert.doesNotMatch(render(prefs,extra),/nscripterHide/);
 h.preflight=true;
 assert.doesNotMatch(render(),/nscripterHide/);
 h.preflight=false;
 h.profile=profile({nscripterChoice:true});
 h.engineDraw.setProfile(h.profile);
 assert.doesNotMatch(render(),/nscripterHide/);
 assert.match(render({textRenderer:'compositor'}),/ nscripterRoles=2 nscripterHide=1/);
});
test('NScripter 正文开启时菜单先到不抢正文，快进停下仍由阅读层显示。选项转码副本不当成一句正文',()=>{
 const {HookNative}=require('../core/hook-native.cjs');
 const settings=draw=>HookNative.prototype.bridgeProfile.call({profile:seededNs({user:{draw}})});
 const matches=(rules,name)=>rules?.some(rule=>new RegExp(rule).test(name))===true;
 // A real 2009-05 startup sends a window menu as the sole stream first,
 // then the text conversion calls, then NScripter's first dialogue piece.
 const order=['DrawTextExW','TextOutA','MultiByteToWideChar','WideCharToMultiByte','NScripter'];
 for(const draw of [{nscripterText:true},{nscripterBody:true}]){
  const cfg=settings(draw);
  assert.equal(order.find(name=>!matches(cfg.autoSelectSkip,name)),'NScripter');
  assert.ok(matches(cfg.keepStream,'NScripter'));
  assert.ok(matches(cfg.skipHidden,'NScripter'));
  assert.equal(matches(cfg.skipHidden,'ONScripter'),false);
  assert.equal(matches(cfg.autoSelectSkip,'DrawingText'),false);
 }
 for(const draw of [{},{nscripterChoice:true}]){
  const cfg=settings(draw);
  assert.equal(matches(cfg.autoSelectSkip,'DrawTextExW'),false);
  assert.equal(matches(cfg.autoSelectSkip,'WideCharToMultiByte'),!!draw.nscripterChoice);
  assert.equal(matches(cfg.autoSelectSkip,'MultiByteToWideChar'),!!draw.nscripterChoice);
  assert.equal(matches(cfg.skipHidden,'NScripter'),false);
 }
});
test('不开键时与 base 一致：NScripter 引擎层默认也关，不写控制文件、不装钩子', () => {
 const ns=seededNs({exe:'Neutral.exe'});
 assert.equal(Profiles.get(ns,'draw.nscripterText',false),false);
 assert.equal('nscripterText' in ED.settings(ns),false);
 const t=recorder(),draw=new ED.EngineDraw({profile:ns,transport:t,hiding:true});
 /* base cd6c4e30b gave {active:false, writes:[], stops:1} for the same profile */
 assert.equal(draw.active,false);assert.deepEqual(t.writes,[]);assert.equal(t.stops,1);
 assert.equal(require('../core/profiles/engines/nscripter.cjs').settings.draw,undefined,'the engine layer turns nothing on');
 assert.match(read('native/megulithook/NScripterText.h'),/bool want = ReadControl\(&on, &pin, &hide, &roles, &placed\) && on;/,'no control file line, no hook');
});

test('开关：内核默认关；打开 draw.nscripterText 后控制文件写 nscripterText=1；别的引擎一字不变', () => {
 assert.equal(require('../core/profiles/defaults.cjs').draw.nscripterText,false);
 const ns=nsOn();
 assert.equal(Profiles.get(ns,'draw.nscripterText',false),true);
 const t=recorder(),draw=new ED.EngineDraw({profile:ns,transport:t});
 assert.equal(draw.active,true);assert.deepEqual(t.writes,['#cfg roles=0 embed=0 zh=1 nscripterText=1\r\n']);assert.equal(t.stops,0);
 /* roles and embed stay off: the GDI draw sites and the replacement table are not part of this */
 assert.equal(Profiles.get(ns,'draw.roles',false),false);assert.equal(Profiles.get(ns,'draw.embed',false),false);
 for(const engine of ['kirikiri','unity','siglus','bgi','yuris','']){
  const p=Profiles.profileFor({engine,exe:'Neutral.exe'});
  assert.equal(Profiles.get(p,'draw.nscripterText',false),false,engine);
  assert.equal('nscripterText' in ED.settings(p),false,engine);
  assert.doesNotMatch(ED.krkrControlText(ED.settings(p),new Map()),/nscripterText/);}
 assert.equal(ED.krkrControlText({roles:true,embed:false,zh:true},new Map()),'#cfg roles=1 embed=0 zh=1\r\n');
 /* a game's own diff can switch it off again */
 assert.equal(require('../core/profiles/domains.cjs').DOMAINS['draw.nscripterText']?.bool,true);
});

test('原生：控制文件没要之前不装钩子；只在显示这一段时不画，日志和回想不动', () => {
 const src=read('native/megulithook/NScripterText.h'),control=read('native/megulithook/enginecontrol.cpp');
 assert.match(control,/#include "NScripterText\.h"/);assert.match(control,/NScripterText::Arm\(\);/);
 /* hooks are created in Install() only, Install() only from the watcher once the control file asked and the table agrees */
 const install=src.slice(src.indexOf('inline bool Install()'),src.indexOf('inline DWORD WINAPI Watch'));
 assert.equal([...src.matchAll(/\bNewHook\s*\(/g)].length,[...install.matchAll(/\bNewHook\s*\(/g)].length,'NewHook only in Install()');
 assert.equal([...src.matchAll(/\bInstall\s*\(\)/g)].length,2,'declared once, called once');
 assert.match(src,/bool want = ReadControl\(&on, &pin, &hide, &roles, &placed\) && on;[\s\S]*?Agrees\(pin, F, Base\)[\s\S]*?if \(want && !installed && !failed\)\s*\{\s*installed = Install\(\);/);
 const arm=src.slice(src.indexOf('inline void Arm()',src.indexOf('#else')));
 assert.doesNotMatch(arm,/NewHook|Install\(/,'Arm() (every game) only looks');
 /* a hidden piece is left byte for byte (log, click waits); only a reply with text of its own replaces it */
 const answer=src.slice(src.indexOf('inline void Answer('),src.indexOf('// at one of the text routine'));
 const blank=answer.slice(answer.indexOf('if (NScripterTextSig::Blank(buffer.data, buffer.size) && MayHide())'),answer.indexOf('// anything but blanks'));
 assert.match(blank,/InterlockedExchange\(&Hidden, 1\)/);assert.doesNotMatch(blank,/s->stack\[1\]\s*=/,'hiding never rewrites the piece');assert.match(blank,/return;\s*\}\s*$/);
 assert.match(src,/InterlockedExchange\(&Hidden, 0\);\s*Placed = false;\s*const bool body = InterlockedCompareExchange\(&On, 0, 0\) != 0;\s*if \(!body && !InterlockedCompareExchange\(&LogRead, 0, 0\)\) return;/,'every piece starts visible');
 assert.match(src,/if \(body\)\s*\{[^}]*Placed = Position\([^;]*;\s*if \(InterlockedCompareExchange\(&SourceHide, 0, 0\) && MayHide\(\)\)/,'history alone must never suppress a dialogue glyph');
 assert.match(src,/const bool observe = want && installed && pin\.logSprite >= 0 && LogSites\.draw;\s*if \(observe && !logTried\)[\s\S]*?logInstalled = InstallLog\(\);/);
 assert.match(read('native/megulithook/build-x86.cmd'),/NScripterLog\.h NScripterGive\.h NScripterBody\.h/);
 /* the ruby routine is shared with the lookback: hidden only when the text routine called it */
 assert.match(src,/from >= F\.show && from < F\.end/);
 assert.match(src,/const bool body = want && installed && \(roles & NScripterTextSig::Body\);/);
 assert.match(src,/if \(\(!body \|\| !hide\) && !Placed\) \{ InterlockedExchange\(&Hidden, 0\); InterlockedExchange\(&RubyHidden, 0\); \}/,'switched off: drawn again, but for a piece on its way whose characters are kept and given back');
 for(const b of ['build-x86.cmd','build-x64.cmd'])assert.match(read('native/megulithook/'+b),/\((?=[^)]*X86Flow\.h)[^)]*NScripterText\.h NScripterTextSig\.h/);
});

test('笔位：每个构建都找到「列×横距+原点、行×纵距+原点」和画面、字号的全局量；找不到时照样读和隐藏，只是没有位置', () => {
 for(const f of fixture){const img=T.windowsImage(f.base,f.slots,f.windows),r=T.find(img);
  assert.ok(r.pen,f.name);assert.deepEqual(T.rva(img,r).pen,f.expect.pen,f.name);
  assert.deepEqual(Object.keys(f.expect.pen),T.PEN_KEYS);
  /* a column origin that is another global in one place: the place is not certain, so there is none; text and hiding stay */
  const w=f.windows.map(x=>({va:x.va,hex:x.hex})),b=Buffer.from(w[0].hex,'hex'),origin=f.base+f.expect.pen.originX;
  let n=0;for(let i=0;i+4<=r.end-w[0].va;i++)if(b.readUInt32LE(i)===origin){b.writeUInt32LE(f.base+f.expect.pen.originY,i);n++;}
  assert.ok(n>0,f.name);w[0].hex=b.toString('hex');
  const g=T.find(T.windowsImage(f.base,f.slots,w));assert.equal(g.ok,true);assert.equal(g.show,r.show);assert.equal(g.pen,null,f.name);}
 /* the canvas height is a global of its own: 4 bytes after the width in the old builds, before it or elsewhere in later ones */
 const gap=n=>{const p=fixture.find(f=>f.name===n).expect.pen;return p.canvasH-p.canvasW;};
 assert.deepEqual(['umineko-ep1','build-3.07','build-2018'].map(gap),[4,-4,516]);
 assert.equal(fixture.find(f=>f.name==='build-2001').expect.pen.tate,0,'no vertical text in the 2001 build');
 /* 2007 build: the globals the decompiled routine reads (x = [5c34b8] * [4adde8] + [4ed5bc], y = [5dbc80] * [56838c] + [4f2a44]) */
 const u=fixture.find(f=>f.name==='umineko-ep1').expect.pen,abs=k=>(u[k]+0x400000).toString(16);
 assert.deepEqual(['col','pitchX','originX','row','pitchY','originY','canvasW','fontH','tate'].map(abs),['5c34b8','4adde8','4ed5bc','5dbc80','56838c','4f2a44','46a348','567e58','7a99fc']);
});

test('脚本留了注音行距（rubyon）时字落在行底：每个构建都找到那条「行高减字高」；做法认不出就不给位置，不猜', () => {
 const want={'build-2001':[0,0],'build-2002':[1,0],'build-2006':[1,0]};
 for(const f of fixture){const img=T.windowsImage(f.base,f.slots,f.windows),r=T.find(img),e=T.rva(img,r);
  assert.deepEqual([e.raise,e.grow],[f.expect.raise,f.expect.grow],f.name);
  assert.deepEqual([+!!e.raise,+!!e.grow],want[f.name]||[1,1],f.name);
  if(!e.raise)continue;
  const w=f.windows.map(x=>({va:x.va,hex:x.hex})),b=Buffer.from(w[0].hex,'hex'),at=r.raise-w[0].va;
  assert.equal(b[at],0x2b,f.name);assert.equal(b.readUInt32LE(at+2),r.pen.fontH,f.name);
  assert.equal(b[at-2],0x74);b[at-2]=0x75;w[0].hex=b.toString('hex');
  const g=T.find(T.windowsImage(f.base,f.slots,w));assert.equal(g.ok,true);assert.equal(g.pen,null,f.name);}
});

test('笔位进内核：变成阅读层不用校准就能放的画布位置（nscripter_adv_v1，带画面尺寸）；乱的行不认', () => {
 const {HookNative}=require('../core/hook-native.cjs');
 assert.deepEqual(HookNative.nscripterPos('ToMe_NSCRIPTER_POS line=3 x0=26 y0=50 x1=390 y1=76 size=24 n=14 canvas=640x480'),{line:3,x0:26,y0:50,x1:390,y1:76,size:24,n:14,sw:640,sh:480});
 for(const bad of ['ToMe_NSCRIPTER_POS line=3 x0=400 y0=50 x1=390 y1=76 size=24 n=14 canvas=640x480','ToMe_NSCRIPTER_POS line=3 x0=26 y0=50 x1=700 y1=76 size=24 n=14 canvas=640x480',
  'ToMe_NSCRIPTER_POS line=3 x0=26 y0=500 x1=390 y1=526 size=24 n=14 canvas=640x480','ToMe_NSCRIPTER_POS line=0 x0=26 y0=50 x1=390 y1=76 size=24 n=14 canvas=640x480',
  'ToMe_NSCRIPTER_POS line=3 x0=26 y0=50 x1=390 y1=76 size=0 n=14 canvas=640x480','ToMe_NSCRIPTER_POS line=3 x0=-1 y0=50 x1=390 y1=76 size=24 n=14 canvas=640x480','x','',null])
  assert.equal(HookNative.nscripterPos(bad),null,String(bad));
 const src=read('core/hook-native.cjs');
 assert.match(src,/if\(m\.type==='hookNscripterPos'\)\{[^]*?const p=HookNative\.nscripterPos\(m\.line\);if\(p\)this\.emit\(\{type:'hookTextPos',engine:'nscripter_adv_v1',line:p\.line,token:p\.line,phase:'begin',x0:p\.x0,y0:p\.y0,x1:p\.x1,y1:p\.y1,size:p\.size,sw:p\.sw,sh:p\.sh,count:p\.n,/);
 /* the reader maps a canvas-sized _adv_v1 line onto the client without calibration */
 assert.match(read('web/reader/modules/text-position.js'),/const canvasMap=\(m,layout,ink\)=>\{if\(!\/_adv_v1\$\|\^cs2_screen_v3\$\/\.test/);
 assert.match(read('native/HookBridge.cs'),/StartsWith\("ToMe_NSCRIPTER_POS ",StringComparison\.Ordinal\)\)return s\.Length<=200\?new\{type="hookNscripterPos",line=s\}:null;/);
 const rt=read('native/megulithook/NScripterText.h');
 assert.match(rt,/if \(p\.tate && Int\(p\.tate\)\) return false;/,'vertical text says nothing');
 assert.match(rt,/if \(body\)\s*\{[^]*?Placed = Position\(\(long\)\(t \/ 2\), piece, n\);[^]*?\}\s*buffer->from/,'the dialogue grant sends its place before the text');
});

/* 2026-12-08 live (うみねこのなく頃に（海猫鸣泣之时）EP1, first round): the first piece 「…………また。」 was drawn by the game. It made the
   NScripter stream in the bridge, and a stream the bridge has not selected is never waited for, so nothing blanked it. The source
   no-draw does not wait for the bridge any more: while the reader hides the game's text the control file says nscripterHide=1 and
   the routine leaves every piece undrawn from the first one; the user's hide switch takes it away again. */
test('第一段也不画：读者在隐藏时控制文件带 nscripterHide=1，跟着隐藏开关走；别的引擎没有这一项', () => {
 const ns=nsOn();
 const t=recorder(),draw=new ED.EngineDraw({profile:ns,transport:t,hiding:true});
 assert.deepEqual(t.writes,['#cfg roles=0 embed=0 zh=1 nscripterText=1 nscripterHide=1\r\n'],'hiding from the first line of the process');
 draw.setHiding(false);draw.setHiding(false);draw.setHiding(true);
 assert.deepEqual(t.writes.slice(1),['#cfg roles=0 embed=0 zh=1 nscripterText=1\r\n','#cfg roles=0 embed=0 zh=1 nscripterText=1 nscripterHide=1\r\n'],'Alt+H off: the game draws again; on: undrawn again');
 for(const engine of ['kirikiri','unity','siglus']){const r=recorder(),d=new ED.EngineDraw({profile:require('./helpers/kirikiri-seeded.cjs').seededInput({engine,exe:'Neutral.exe'}),transport:r,hiding:true});/* KiriKiri asks for the name's lower edge (draw.krkrNameEdge) */const own=engine==='kirikiri';assert.deepEqual(r.writes,own?['#cfg roles=0 embed=0 zh=1\r\n#nameedge\r\n']:[],engine);assert.equal(r.stops,own?0:1,engine);d.setHiding(false);}
 assert.equal(ED.krkrControlText({roles:false,embed:false,zh:true,nscripterHide:true},new Map()),'#cfg roles=0 embed=0 zh=1\r\n','never without nscripterText');
 /* the routine: hidden at entry when asked, before any answer of the bridge; a translation written back is drawn */
 const rt=read('native/megulithook/NScripterText.h');
 assert.match(rt,/if \(InterlockedCompareExchange\(&SourceHide, 0, 0\) && MayHide\(\)\) \{ InterlockedExchange\(&Hidden, 1\);/);
 assert.ok(rt.indexOf('InterlockedCompareExchange(&SourceHide, 0, 0)')<rt.indexOf('buffer->from(std::string((const char *)text, t));'),'before the text goes to the bridge');
 assert.match(rt,/\/\/ anything but blanks[^\n]*\n[^\n]*\n\s*InterlockedExchange\(&Hidden, 0\);/,'an answer that is not blanks gives the piece back to the game');
 assert.match(rt,/InterlockedExchange\(&SourceHide, want && installed && hide\);/);
});

/* review 2026-12-08 (#2045), P1: with draw.nscripterText on and 隐藏游戏原文 off, allowEmbed still made the bridge's `enabled` true,
   so the control file said nscripterHide=1 and the game's text stayed undrawn although the user wanted to see it. The source
   no-draw now follows the user's hide switch only; and any answer of the bridge but blanks gives the piece back to the game. */
test('关掉「隐藏游戏原文」：控制文件不带 nscripterHide=1，这一段由游戏画；读模式、校准看原文时也一样', () => {
 const {HookNative}=require('../core/hook-native.cjs');
 assert.equal(HookNative.nscripterHiding({enabled:true,hookHide:true,hookProfile:'embed',showOriginal:false}),true);
 assert.equal(HookNative.nscripterHiding({enabled:true,hookHide:false,hookProfile:'embed',showOriginal:false}),false,'隐藏游戏原文 off');
 assert.equal(HookNative.nscripterHiding({enabled:true,hookHide:true,hookProfile:'read',showOriginal:false}),false,'read mode');
 assert.equal(HookNative.nscripterHiding({enabled:true,hookHide:true,hookProfile:'embed',showOriginal:true}),false,'a calibration measures the original');
 assert.equal(HookNative.nscripterHiding({enabled:false,hookHide:true}),false,'not bound / not replacing');
 assert.equal(HookNative.nscripterHiding({enabled:true,hookHide:true,rendererReady:false}),false,'no renderer available for this page');
 const t=recorder(),draw=new ED.EngineDraw({profile:nsOn(),transport:t,hiding:HookNative.nscripterHiding({enabled:true,hookHide:false})});
 assert.deepEqual(t.writes,['#cfg roles=0 embed=0 zh=1 nscripterText=1\r\n'],'the routine draws: no nscripterHide');draw.stop();
 /* native: an answer that is not blanks hands the piece back to the game */
 const rt=read('native/megulithook/NScripterText.h'),answer=rt.slice(rt.indexOf('inline void Answer('),rt.indexOf('// at one of the text routine'));
 assert.match(answer.slice(0,answer.indexOf('NScripterTextSig::Blank')),/if \(!InterlockedCompareExchange\(&SourceHide, 0, 0\)\)\s*\{\s*InterlockedExchange\(&Hidden, 0\);\s*return;/,'a late blank answer after undo is ignored');
 assert.match(answer,/return;\s*\}\s*(\/\/[^\n]*\n\s*)*InterlockedExchange\(&Hidden, 0\);\s*\}\s*$/);
});

/* review 2026-12-08 (#2045), P2 x2: the piece was rewritten for a translation (NScripterTextSig::Rebuild). A piece of more than 1024
   tokens was rebuilt from a prefix and lost its closing page break; a Chinese build's (936 / 950) reply went into a Shift-JIS-only
   rebuild. The piece is never rewritten now: the routine only draws it or does not. */
test('这一段从不改写：没有 Rebuild，答复不进任何重建，长段和中文构建原样交给游戏', () => {
 const sig=read('native/megulithook/NScripterTextSig.h'),rt=read('native/megulithook/NScripterText.h');
 assert.doesNotMatch(sig,/\bRebuild\b/);assert.doesNotMatch(rt,/\bRebuild\b|\bOut\[/);
 const answer=rt.slice(rt.indexOf('inline void Answer('),rt.indexOf('// at one of the text routine'));
 assert.doesNotMatch(answer,/s->stack\[1\]\s*=|codepage/,'no answer rewrites the piece, whatever the code page');
 assert.doesNotMatch(rt.slice(rt.indexOf('inline void Show('),rt.indexOf('// at one of the text routine')),/s->stack\[1\]\s*=/,'the text routine\'s piece argument is never replaced');
 /* a piece far longer than the token table: its text is still what the reader gets, the game gets the piece itself */
 const long=Buffer.concat([...Array(1100).fill(Buffer.from([0x82,0xa0])),Buffer.from([0x5c])]);
 assert.ok(T.tokens(long).length>1024);assert.equal(T.textOf(long).length,2200);
});
