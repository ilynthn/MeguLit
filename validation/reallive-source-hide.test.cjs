// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 RealLive，智代アフター（智代After）1.3.5.4 实机：LunaHook 的 RealLive 钩子只读，不能写回，正文、名字一直是游戏原文；
   通用 GDI 隐藏探测也藏不住（引擎把字形缓存在自己手里，"hide probe off"）。另外引擎按调用点和栈深度把同一个对话框拆成好几条流，
   回想页、读档后重画的整页走的是另一条流，到不了阅读层。
   改法：引擎层在唯一的画字例程（RealliveDrawSig.h，1.3.5.4 / 1.4.8.8 都对得上）按调用方认出消息窗（逐字打字、整页重画）和名字窗，
   draw.sourceHide 3 让这两种字画成全角空格；第一字隐藏时报 MeguLit_SRCHIDE hit，HookBridge 把消息窗那条流变成隐藏专用，阅读层接手画。
   这条流本来只读，所以隐藏探测期间（draw.sourceHideProbe）也要下发 srcHide，第一句留空就是证明。
   原生一侧由 native/megulithook/selftest/reallivedraw.cpp 回放（签名、隐藏闸门、文本流、控制文件）。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const ED=require('../core/engine-draw.cjs'),Profiles=require('../core/profiles/index.cjs');
const S=require('../tools/engine-sigs/reallive-draw.cjs'),F=require('../tools/engine-sigs/reallive-draw-fixture.cjs');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const fx=JSON.parse(read('validation/fixtures/engine-sigs/reallive-draw.json'));
const segsOf=g=>g.segments.map(s=>({va:parseInt(s.va,16),code:Buffer.from(s.hex,'hex')}));
/* 有自己种子的游戏；没人校准过的走未校准层（validation/reallive-uncalibrated.test.cjs） */
const reallive=extra=>{const p=require('./helpers/kirikiri-seeded.cjs').seededFor('reallive',{exe:'RealLive.exe'});return extra?Profiles.apply(p,extra,'test'):p;};

test('RealLive fast-forward keeps the final hidden page, indent and glyph boxes across chunks',()=>{
 const tp=require('../core/text-paths.cjs');
 const full=tp.formatChars({engine:'reallive',line:1,hidden:true,sw:800,sh:600,rects:[[64,484,25,25]],text:'次'});
 assert.equal(tp.parseChars(full)?.text,'次','a measured RealLive page must reach the reader');
 const D=require('../core/reallive-draw.cjs');
 const profile=Profiles.profileFor({engine:'reallive',exeSha256:'0075c027058b0c2f68d486e730fb5fe7948f979452518cc13d28b2b860364f9a',user:{draw:{sourceHide:1}}});
 let now=100;const placed=[];
 const h={profile,hidingWanted:true,now:()=>now,charRects:s=>placed.push(tp.parseChars(s))};
 const run=(at,pens,text)=>D.receive(h,'ToMe_DRAWRUN engine=reallive line=8 at='+at+' n=5 pen='+pens+' text='+text);
 const source={text:'「前のページ」次の行です'};
 run(0,'0,0;25,0','次の');
 run(3,'25,32;50,32','です');
 run(2,'0,32;25,32;999,32','行です');
 assert.equal(placed.length,0);
 assert.equal(D.current(h,source),source,'a partial page cannot trim a stream');
 run(2,'25,32;50,32;75,32','行です');
 assert.equal(placed.length,1);
 const page=placed[0];assert.equal(page.hidden,true);
 assert.equal(page.text,'次の行です');
 assert.deepEqual(tp.toClient(page,800,600),[[64,484,25,25],[89,484,25,25],[89,516,25,25],[114,516,25,25],[139,516,25,25]]);
 assert.deepEqual(tp.toClient(page,1920,1080)[0],[355.2,871.2,45,45]);
 assert.equal(D.current(h,{text:'別のページ'}).text,'別のページ');
 assert.equal(D.current(h,{...source,origin:'history'}).text,source.text);
 assert.equal(D.current(h,source).text,'次の行です');
 assert.equal(D.current(h,source),source,'a previous line is not reused');
 run(0,'0,0;25,0;50,0;75,0;100,0','次の行です');
 now+=3000;assert.equal(D.current(h,source),source);
 h.hidingWanted=false;
 run(0,'0,0;25,0;50,0;75,0;100,0','次の行です');
 assert.equal(placed.length,2,'no placement while reading the original');
});

test('签名：两个版本的画字例程、钩子位置、11 个调用点和每个调用点的种类（打字 / 整页重画 / 字串 / 名字窗 / 整页的名字）',()=>{
 assert.deepEqual(Object.keys(fx.games).sort(),['kichiku-megane','tomoyo-after']);
 for(const [name,g] of Object.entries(fx.games)){
  const r=S.find(segsOf(g));assert.equal(r.ok,true,name+': '+r.why);assert.deepEqual(S.describe(r),g.expect,name);
  const e=g.expect;assert.deepEqual([e.type,e.page,e.string,e.name,e.pgname,e.none].map(v=>v.length),[1,1,1,2,2,4],name);
  /* 只有逐字打字是正文、名字窗的实时名字是名字；整页重画和它的名字也画回想页，回想通道接上之前从不留空（#2075 审查） */
  assert.deepEqual(Object.entries(r.roles).map(([s,v])=>[Number(s),v]).sort((a,b)=>a[0]-b[0]),[...e.type.map(v=>[parseInt(v,16),'line']),...e.name.map(v=>[parseInt(v,16),'name'])].sort((a,b)=>a[0]-b[0]),name);
 }
 /* 实机标注（1.3.5.4，2026-12-08）：9a590 逐字打字、c2972 回想页 / 关回想后恢复的整页、993b3 实时名字、c2c27 回想页和恢复页的名字 */
 const t=fx.games['tomoyo-after'].expect;
 assert.deepEqual([t.type,t.page],[['0x49a590'],['0x4c2972']]);assert.ok(t.name.includes('0x4993b3')&&t.pgname.includes('0x4c2c27'));
});

test('签名：差一点的不认（例程头差一个字节、没有逐字打字的调用方）',()=>{
 const g=fx.games['tomoyo-after'],draw=parseInt(g.expect.draw,16);
 const off=segsOf(g);for(const s of off)if(draw>=s.va&&draw<s.va+s.code.length)s.code[draw-s.va+0x31]^=1;
 assert.deepEqual(S.describe(S.find(off)),{ok:false,why:'no character routine'});
 const type=parseInt(g.expect.type[0],16),noPen=segsOf(g);let n=0;
 for(const s of noPen)for(let k=0;k+6<=s.code.length;k++){const at=s.va+k;if(at<type&&at+72>=type&&s.code[k]===0x8b&&(s.code[k+1]&0xc0)===0x80&&s.code[k+2]===0x90&&!s.code[k+3]){s.code[k+2]=0x98;n++;}}
 assert.equal(n,1);assert.deepEqual(S.describe(S.find(noPen)),{ok:false,why:'no typewriter caller'});
});

test('原生自检的头文件和夹具同步',()=>{
 assert.equal(read('native/megulithook/selftest/reallivedraw-snippets.h'),F.header(fx));
});

/* 2026-12-08 转正合并（统筹）：完整 MeguLit 实机没全过之前，引擎层不默认打开，版本差分手动开 */
const ON={draw:{sourceHide:3,sourceHideProbe:true}};
test('引擎层默认不开：RealLive 的键都是默认值，所有引擎的 draw 设置与 base 相同',()=>{
 for(const p of [reallive(),Profiles.profileFor({}),require('./helpers/kirikiri-seeded.cjs').seededFor('siglus',{exe:'SiglusEngine.exe'}),require('./helpers/kirikiri-seeded.cjs').seeded({exe:'Neutral.exe'})]){
  assert.equal(Profiles.get(p,'draw.sourceHide',null),0);assert.equal(Profiles.get(p,'draw.sourceHideProbe',null),false);
  assert.deepEqual(ED.settings(p),{clear:false,choiceFrames:[],roles:false,...(p.engine==='kirikiri'?{nameEdge:true}:{})});
 }
 assert.deepEqual(Profiles.loadEngine('reallive').settings,{source:{scriptSemantics:true}});
});

/* a HookNative whose control file goes to a folder of this test */
/* names: the user's 名字牌也换成 MeguLit 的字 (gal preference hookHideNames, core/name-plate.cjs): only with it on does the name bit (2) reach the engine */
function hookIn(t,profile,{names=false}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-reallive-hide-')),keep={TEMP:process.env.TEMP,TMP:process.env.TMP};
 process.env.TEMP=process.env.TMP=dir;
 const {HookNative}=require('../core/hook-native.cjs'),hook=new HookNative({native:dir,hook:dir,logs:dir},()=>{},()=>{throw Error('native helper forbidden in replay');});
 clearInterval(hook.timer);hook.trace=()=>{};hook.target={pid:525252,started:'1234567890123'};hook.profile=profile;hook.process={stdin:{writable:false}};hook.preferences={...(hook.preferences||{}),hookHideNames:names};
 t.after(()=>{clearInterval(hook.timer);try{hook.engineDraw?.stop();}catch{}for(const k of ['TEMP','TMP'])if(keep[k]===undefined)delete process.env[k];else process.env[k]=keep[k];fs.rmSync(dir,{recursive:true,force:true});});
 const file=path.join(dir,'MeguLit','draw','525252.txt');
 return {hook,text:()=>{if(!fs.existsSync(file))return null;const b=fs.readFileSync(file);return b.subarray(2).toString('utf16le');}};
}

test('不开键：隐藏开着、探测开着都不写控制文件（原生一侧不装画字钩子，和 base 一样）',async t=>{
 const {hook,text}=hookIn(t,reallive());
 hook.probeHide(true);await wait(120);assert.equal(text(),null);
 hook.enabled=true;hook.syncSourceHide();hook.drawSync();await wait(120);assert.equal(text(),null);
});

test('版本差分开键后：只读的台词流在隐藏探测期间就下发 srcHide=3（第一句留空才能证明能藏），探测停了就撤；SiglusEngine 不受影响',async t=>{
 const {hook,text}=hookIn(t,reallive(ON),{names:true});
 hook.enabled=false;hook.drawSync();await wait(120);
 assert.equal(text(),null,'没在隐藏、也没在探测：游戏照常画');
 /* 「隐藏游戏原文」开着，选中的流只读：hook-control 打开探测 */
 hook.probeHide(true);await wait(120);
 assert.equal(text(),'#cfg roles=0 embed=0 zh=1 srcHide=3\r\n#names\r\n','探测期间引擎层就把正文和名字画成空白');
 /* 校准要看原文：探测期间也不藏 */
 hook._preflight=true;hook.calibrating=true;hook.syncSourceHide();await wait(120);
 assert.equal(text(),null);hook._preflight=false;hook.calibrating=false;hook.syncSourceHide();await wait(120);
 assert.equal(text(),'#cfg roles=0 embed=0 zh=1 srcHide=3\r\n#names\r\n');
 /* 用户关掉隐藏：探测停，控制文件撤 */
 hook.probeHide(false);await wait(120);
 assert.equal(text(),null);
 /* 流变成隐藏专用、阅读层开始隐藏（enabled）以后照常下发 */
 hook.enabled=true;hook.syncSourceHide();await wait(120);
 assert.equal(text(),'#cfg roles=0 embed=0 zh=1 srcHide=3\r\n#names\r\n');
 /* SiglusEngine 的流能写回，不靠探测：探测期间不下发 */
 hook.profile=Profiles.profileFor({engine:'siglus',exe:'SiglusEngine.exe'});hook.enabled=false;hook.probing=true;
 assert.equal(hook.sourceHideWanted(),0);
});

test('版本差分开键、「名字牌也换成 MeguLit 的字」关着（默认）：探测期间只下发正文位（core/name-plate.cjs）',async t=>{
 const {hook,text}=hookIn(t,reallive(ON));
 hook.probeHide(true);await wait(120);
 assert.equal(text(),'#cfg roles=0 embed=0 zh=1 srcHide=1\r\n');
});

test('桥接：MeguLit_SRCHIDE hit 点名的是上游文本流本身；不开键时 RealLive 的文本流划分和上游逐条相同（#2075 审查）',()=>{
 const b=read('native/HookBridge.cs');
 assert.ok(b.includes('if((s??"").StartsWith("MeguLit_SRCHIDE hit",StringComparison.Ordinal))SourceHideHit(s);'),'the hit report is routed');
 assert.ok(b.includes('if(!SourceHideSelfTest())throw new Exception("engine source hide hit mismatch");'),'covered by HookBridge --self-test');
 assert.ok(b.includes('if(SourceHideEarly.Remove(tp.Key())&&SourceHideApply(Candidates[tp.Key()]))'),'a hit before the stream existed is applied when it appears');
 /* 上游的流：地址 = 例程入口，上下文 = 返回地址 - 模块基址，split = 入口处的 esp。2026-12-08 实机（1.3.5.4，HookBridge 直连）选中的台词流就是
    415b00:9a595:19fd80：9a595 = 打字调用点 9a590 的返回地址。回报行用同一种写法（原生自检核对 esp） */
 const draw=parseInt(fx.games['tomoyo-after'].expect.draw,16),type=parseInt(fx.games['tomoyo-after'].expect.type[0],16);
 assert.equal([draw.toString(16),(type+5-0x400000).toString(16),'19fd80'].join(':'),'415b00:9a595:19fd80');
 assert.match(read('native/megulithook/RealliveDraw.h'),/"MeguLit_SRCHIDE hit engine=reallive stream=%x:%x:%x n=%ld", \(unsigned\)Sig\.draw, \(unsigned\)\(ret - \(DWORD\)ImageBase\), \(unsigned\)split, n\)/);
 /* 2026-12-08 实机（1.3.5.4）：上游的 split 是钩子处 esp + 0Ch。按入口处 esp（+10h）报成 19fd84，桥接对不上上游流 19fd80，台词流一直只读 */
 assert.match(read('native/megulithook/RealliveDraw.h'),/ReportHit\(\*\(const DWORD \*\)\(esp \+ RealliveDrawSig::RetAtHook\), \(DWORD\)\(uintptr_t\)\(esp \+ RealliveDrawSig::RetAtHook - 4\)\)/);
 /* Reallive.cpp 只多两行：引入 RealliveDraw.h、attach 时先读镜像；"RealLive" 钩子的参数和上游一样，不加 text_fun、不改 split / 上下文 */
 const cpp=read('native/megulithook/Reallive.cpp');
 assert.equal((cpp.match(/RealliveDraw/g)||[]).length,2);
 assert.match(cpp,/if \(!RealliveDraw::Arm\(processStartAddress\)\) RealliveMaxBody::Arm\(\);/);
 assert.match(cpp,/hp\.address = j;\s*hp\.offset = stackoffset\(5\);\s*hp\.split = regoffset\(esp\);\s*hp\.type = CODEC_ANSI_BE \| USING_SPLIT;\s*\/\/ GROWL_DWORD\(hp\.address\);\s*return NewHook\(hp, "RealLive"\);/);
 assert.doesNotMatch(cpp.slice(cpp.indexOf('static bool InsertRealliveDynamicHook'),cpp.indexOf('void InsertRealliveHook')),/NO_CONTEXT|StreamOf|text_fun/);
 assert.match(read('native/megulithook/build-x86.cmd'),/Reallive\.cpp RealliveDraw\.h RealliveDrawSig\.h/);
});
