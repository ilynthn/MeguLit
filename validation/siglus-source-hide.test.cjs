// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 SiglusEngine, CLANNAD（CLANNAD）1.1.134.0 实机：写回隐藏晚到一句（「そう、雪だ。」留在对话框），名字窗、选项、回想页
   一直是游戏原文，而且 SiglusDraw 的画字钩子在真实进程里从没装上（LunaHook 先在 add_msg 的括号判断上打了内联钩子，签名报
   "no bracket check"）。draw.sourceHide（版本层，默认 0）让引擎层在画字函数 push_back 处按角色把字码换成空白：
   控制文件 `#cfg … srcHide=<位>`，只在 MeguLit 正在隐藏原文时写，读模式、暂停隐藏、MeguLit 退出都没有这个键。
   原生一侧的同一行由 native/megulithook/selftest/siglusdraw-hide.cpp 回放（真实 gate + MinHook）。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const ED=require('../core/engine-draw.cjs'),Profiles=require('../core/profiles/index.cjs'),Domains=require('../core/profiles/domains.cjs');
const {seededFor}=require('./helpers/kirikiri-seeded.cjs');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
/* a game a seed knows; what the engine file advises for a game nobody calibrated is engine-body-siglus.test.cjs */
const siglus=(extra)=>{const p=seededFor('siglus',{exe:'SiglusEngine.exe'});return extra?Profiles.apply(p,extra,'test'):p;};
const other=()=>require('./helpers/kirikiri-seeded.cjs').seeded({exe:'Neutral.exe'});
function recorder(){const t={writes:[],stops:0,write(cfg,entries){this.writes.push(ED.krkrControlText(cfg,entries));},stop(){this.stops++;}};return t;}
/* a HookNative whose control file goes to a folder of this test (KrkrTransport reads os.tmpdir() when it is made) */
/* names: the user's 名字牌也换成 MeguLit 的字 (gal preference hookHideNames, core/name-plate.cjs): only with it on does the name bit (2) reach the engine */
function hookIn(t,profile,{names=false}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-source-hide-')),keep={TEMP:process.env.TEMP,TMP:process.env.TMP};
 process.env.TEMP=process.env.TMP=dir;
 const {HookNative}=require('../core/hook-native.cjs'),hook=new HookNative({native:dir,hook:dir,logs:dir},()=>{},()=>{throw Error('native helper forbidden in replay');});
 hook.trace=()=>{};hook.target={pid:424242,started:'1234567890123'};hook.profile=profile;hook.preferences={...(hook.preferences||{}),hookHideNames:names};
 t.after(()=>{try{hook.engineDraw?.stop();}catch{}for(const k of ['TEMP','TMP'])if(keep[k]===undefined)delete process.env[k];else process.env[k]=keep[k];fs.rmSync(dir,{recursive:true,force:true});});
 const file=path.join(dir,'MeguLit','draw','424242.txt');
 return {hook,file,text:()=>{if(!fs.existsSync(file))return null;const b=fs.readFileSync(file);assert.deepEqual([b[0],b[1]],[0xff,0xfe],'UTF-16LE with BOM');return b.subarray(2).toString('utf16le');}};
}

test('内核默认不要求源头隐藏：键是 0，设置和控制文件与原来逐字节相同',()=>{
 /* draw.krkrNameEdge is KiriKiri's own (validation/krkr-name-edge.test.cjs) */
 for(const profile of [Profiles.profileFor({}),other(),require('./helpers/kirikiri-seeded.cjs').seededFor('yuris',{exe:'Neutral.exe'}),siglus({draw:{sourceHide:0}})].map(p=>({...p,draw:{...p.draw,krkrNameEdge:false}}))){
  assert.equal(Profiles.get(profile,'draw.sourceHide',null),0);
  assert.deepEqual(ED.settings(profile),{clear:false,choiceFrames:[],roles:false});
  const t=recorder(),draw=new ED.EngineDraw({profile,transport:t});
  assert.equal(draw.active,false);assert.deepEqual(t.writes,[]);assert.equal(t.stops,1);
 }
 assert.equal(ED.krkrControlText({roles:true}),'#cfg roles=1 embed=0 zh=1\r\n');
});

test('键的值域：0–15 的整数，版本层；别的值整层不用',()=>{
 assert.equal(Domains.layerOf('draw.sourceHide'),'version');
 for(const v of [0,1,3,15])assert.deepEqual(Domains.clean({draw:{sourceHide:v}}),{value:{draw:{sourceHide:v}},rejected:[]});
 for(const v of [16,-1,1.5,'3',true,null,[1]])assert.equal(Domains.clean({draw:{sourceHide:v}}).rejected.length,1,JSON.stringify(v));
 /* a value that got past the domain (a repository file) still asks for nothing */
 for(const v of [16,-1,1.5,'3',0])assert.equal('sourceHide' in ED.settings({draw:{sourceHide:v}}),false,JSON.stringify(v));
});

test('CLANNAD（克兰娜德）Steam 版藏正文时游戏保留名牌，暂停隐藏也把正文还给游戏',async t=>{
 const profile=Profiles.profileFor({engine:'siglus',exe:'SiglusEngine_Steam.exe',title:'CLANNAD',exeSha256:'116a1b6ab5902bb6dc49e25086b1ef6f07d941dbb090b497fb7a158e997dea2d'});
 const {hook,text}=hookIn(t,profile);
 hook.route='embed';
 for(const enabled of [true,false,true]){
  hook.enabled=enabled;hook.drawSync();await wait(120);
  assert.equal(text(),enabled?'#cfg roles=0 embed=0 zh=1 srcHide=1\r\n':null);
  assert.equal(hook.speakerPlate('春原'),false,'阅读层不遮盖游戏名牌');
 }
});

test('Siglus 引擎层默认不开，名称相同但未经验证的版本也不隐藏任何角色',async t=>{
 for(const profile of [siglus(),seededFor('siglus',{exe:'SiglusEngine_Steam.exe'}),
  Profiles.profileFor({engine:'siglus',exe:'SiglusEngine_Steam.exe',title:'CLANNAD',exeSha256:'a'.repeat(64)})]){
  assert.equal(Profiles.get(profile,'draw.sourceHide',null),0);
  assert.deepEqual(ED.settings(profile),{clear:false,choiceFrames:[],roles:false});
  const t=recorder(),draw=new ED.EngineDraw({profile,transport:t});assert.equal(draw.active,false);assert.deepEqual(t.writes,[]);
 }
 assert.equal(Profiles.loadEngine('siglus').settings?.draw,undefined,'引擎的通用设置不开画字隐藏');
 const {hook,text}=hookIn(t,siglus());hook.enabled=true;hook.ownTextFn=()=>true;hook.syncSourceHide();hook.drawSync();await wait(120);
 assert.equal(text(),null,'隐藏开着、阅读层在原位画：没开键就不写控制文件，原生一侧不装画字钩子');
 assert.equal(hook.speakerPlate('朋也'),false,'普通隐藏时仍由游戏画名牌');
});

test('选项和回想页只有 MeguLit 画得出来时才隐藏：阅读层不在游戏原位画字、或读不到游戏画面尺寸时只隐藏正文和名字',async t=>{
 const S=require('../core/siglus-draw.cjs');
const on=siglus({draw:{sourceHide:7}});
 const {hook,text}=hookIn(t,on,{names:true});
 const canvas=c=>{hook.siglusDraw={pid:hook.gamePid(),folder:null,tracker:new S.SiglusTracker({canvas:c})};};
 hook.profileInput={folder:null};hook.enabled=true;
 /* 画面尺寸读到了，但用户选了别的「文字显示」（阅读层不在原位画） */
 canvas([1280,960]);hook.ownTextFn=()=>false;hook.syncSourceHide();await wait(120);
 assert.equal(text(),'#cfg roles=0 embed=0 zh=1 srcHide=3\r\n#names\r\n');
 /* 阅读层在原位画：正文、名字、选项 */
 hook.ownTextFn=()=>true;hook.syncSourceHide();await wait(120);
 assert.equal(text(),'#cfg roles=0 embed=0 zh=1 srcHide=7\r\n#names\r\n');
 /* 版本差分要了回想页（8）：阅读层画得出来时下发（回想行经回想共用通道画，#2083 / #2115） */
 hook.profile=siglus({draw:{sourceHide:15}});hook.syncSourceHide();await wait(120);
 assert.equal(text(),'#cfg roles=0 embed=0 zh=1 srcHide=15\r\n#names\r\n');hook.profile=on;
 /* 读不到 Gameexe #SCREEN_SIZE：选项、回想放不了位置，留给游戏自己画 */
 canvas(null);hook.syncSourceHide();await wait(120);
 assert.equal(text(),'#cfg roles=0 embed=0 zh=1 srcHide=3\r\n#names\r\n');
 /* 隐藏关掉：什么都不要求 */
 canvas([1280,960]);hook.enabled=false;hook.syncSourceHide();await wait(120);
 assert.equal(text(),null);
 assert.equal(hook.sourceHideWanted(Profiles.apply(siglus(),{draw:{sourceHide:12}},'t')),0,'隐藏没开');
 hook.enabled=true;assert.equal(hook.sourceHideWanted(Profiles.apply(Profiles.profileFor({engine:'reallive',exe:'RealLive.exe'}),{draw:{sourceHide:15}},'t')),3,'别的引擎没有原位绘制的接线时不隐藏选项和回想');
});

test('开了键：控制文件带 srcHide=<位>，只有这一个键也会写控制文件',()=>{
 for(const mask of [1,3,15]){
  const t=recorder(),draw=new ED.EngineDraw({profile:siglus({draw:{sourceHide:mask}}),transport:t});
  assert.equal(draw.active,true);assert.deepEqual(t.writes,['#cfg roles=0 embed=0 zh=1 srcHide='+mask+'\r\n']);assert.equal(t.stops,0);
 }
 const t=recorder();new ED.EngineDraw({profile:siglus({draw:{roles:true,sourceHide:3}}),transport:t});
 assert.deepEqual(t.writes,['#cfg roles=1 embed=0 zh=1 srcHide=3\r\n']);
});

test('「名字牌也换成 MeguLit 的字」关着（默认）：名字位不下发，正文位照常（core/name-plate.cjs）',async t=>{
 const {hook,text}=hookIn(t,siglus({draw:{sourceHide:7}}));
 hook.enabled=true;hook.ownTextFn=()=>false;hook.syncSourceHide();await wait(120);
 assert.equal(text(),'#cfg roles=0 embed=0 zh=1 srcHide=1\r\n');
});

test('完整链路：只有 MeguLit 正在隐藏原文时控制文件才带 srcHide，暂停隐藏立刻撤掉',async t=>{
 const {hook,file,text}=hookIn(t,siglus({draw:{sourceHide:3}}),{names:true});
 /* 游戏刚绑定、隐藏还没开（读模式、校准基线、未绑定都是 enabled 不为 true） */
 hook.enabled=false;hook.drawSync();await wait(120);
 assert.equal(text(),null,'隐藏没开：不写控制文件，游戏照常画自己的字');
 /* 隐藏打开（configure 把 enabled 置 true 后调 syncSourceHide） */
 hook.enabled=true;hook.syncSourceHide();await wait(120);
 assert.equal(text(),'#cfg roles=0 embed=0 zh=1 srcHide=3\r\n#names\r\n');
 /* 同一状态再同步不重写 */
 const stamp=fs.statSync(file).mtimeMs;hook.syncSourceHide();await wait(120);assert.equal(fs.statSync(file).mtimeMs,stamp);
 /* 用户关掉「隐藏游戏原文」/ 进读模式 / 校准要看原文 */
 hook.enabled=false;hook.syncSourceHide();await wait(120);
 assert.equal(text(),null,'暂停隐藏：控制文件删除，原生一侧读不到 srcHide 就不再换字');
 hook.enabled=true;hook.syncSourceHide();await wait(120);
 assert.equal(text(),'#cfg roles=0 embed=0 zh=1 srcHide=3\r\n#names\r\n','再打开立刻恢复');
 /* 游戏进程启动时第一次 drawSync 早于 enabled 赋值：之后的 configure 也要补上 */
 hook.engineDraw.stop();hook.engineDraw=null;hook.enabled=false;hook.drawSync();await wait(120);assert.equal(text(),null);
 hook.enabled=true;hook.syncSourceHide();await wait(120);assert.equal(text(),'#cfg roles=0 embed=0 zh=1 srcHide=3\r\n#names\r\n');
});

test('名字也由引擎层隐藏时（位 2），写回路线上也由 MeguLit 的名牌显示说话人；没开键照旧留给游戏自己的名字窗',t=>{
 const {hook}=hookIn(t,other(),{names:true}),plate=(profile,route,enabled=true)=>{hook.profile=profile;hook.enabled=enabled;hook.route=route;return hook.speakerPlate('朋也');};
 assert.equal(plate(other(),'embed'),false,'默认：写回路线保留游戏名字窗，不画名牌');
 assert.equal(plate(siglus({draw:{sourceHide:1}}),'embed'),false,'只隐藏正文：名字窗还是游戏的');
 assert.equal(plate(siglus({draw:{sourceHide:3}}),'embed'),true,'名字也隐藏：名牌接替');
 assert.equal(plate(siglus({draw:{sourceHide:3}}),'embed',false),false,'隐藏没开：不画名牌');
 assert.equal(plate(other(),'custom'),true,'非写回路线的原有行为不变');
 /* 「名字牌也换成 MeguLit 的字」关着（默认）：内核把名字位清掉、游戏自己画名字，阅读层不再画名牌，不会两个名字（统筹 #2025 合并前复核） */
 hook.preferences={...hook.preferences,hookHideNames:false};
 assert.equal(plate(siglus({draw:{sourceHide:3}}),'embed'),false,'开关关：游戏画名字，阅读层不叠名牌');
 assert.equal(plate(other(),'custom'),false,'开关关时普通隐藏路线也交给游戏画名牌');
 hook.preferences={...hook.preferences,hookHideNames:true};
 assert.equal(plate(siglus({draw:{sourceHide:3}}),'embed'),true,'开关开：按原逻辑由名牌接替');
});

test('没开键的游戏：隐藏开关怎么变都不写控制文件',async t=>{
 const {hook,text}=hookIn(t,other());
 hook.drawSync=()=>{throw Error('drawSync must not run for a game without draw.sourceHide');};
 hook.enabled=true;hook.syncSourceHide();hook.enabled=false;hook.syncSourceHide();await wait(80);
 assert.equal(text(),null);
});

test('原生：先扫描再让 LunaHook 插钩；隐藏只换这一次 push 的字码并在返回后还原；回想页不再当新台词',()=>{
 const cpp=read('native/megulithook/Siglus.cpp'),draw=read('native/megulithook/SiglusDraw.h');
 /* Prepare 在 attach_function 的第一句，早于任何 NewHook / Insert…Hook */
 const attach=cpp.slice(cpp.indexOf('bool Siglus::attach_function()'));
 assert.match(attach,/^bool Siglus::attach_function\(\)\s*\{\s*SiglusDraw::Prepare\(processStartAddress\);/);
 assert.ok(attach.indexOf('SiglusDraw::Prepare(')<attach.indexOf('ScenarioHook::attach(')&&attach.indexOf('SiglusDraw::Prepare(')<attach.indexOf('InsertSiglusHook()'));
 assert.match(draw,/static void Arm\(uintptr_t imageBase, bool lines = false\) \{\s*Prepare\(imageBase\);[^\n]*\n[^\n]*\n?\s*if \(Prepared != 1 \|\| InterlockedExchange\(&Armed, 1\)\) return;/,'签名没对上就不起监视线程');
 /* 换字只在 HideUnsafe 里、只换成 U+3000，返回后由 OnPushAfter 写回原码 */
 assert.equal([...draw.matchAll(/\*\(unsigned short \*\)\(moji\+4\)=0x3000/g)].length,1);
 assert.match(draw,/static DWORD __cdecl OnPushAfter\(\)\{[\s\S]{0,200}\*\(unsigned short \*\)\(slot->moji\+4\)=slot->code;/);
 assert.match(draw,/test eax,eax\s*\n\s*jz pass\s*\n\s*mov dword ptr \[ebx\+36\],offset PushAfter/,'只有要隐藏的这一次调用改返回地址');
 assert.match(draw,/LONG mask=HideMask;return mask\?HideSafe\(ret,moji,vec,ebp,mask\):0;/,'没有掩码时 push 原样通过');
 /* add_msg 的三种调用方：回想页不上报，消息内名字走名字流，台词流的身份不变 */
 assert.match(cpp,/int role = SiglusDraw::StreamRole\(\(DWORD\)s->stack\[0\]\);\s*if \(role == 3\)\s*return;\s*if \(role == 2\)\s*\*split = Engine::NameRole;/);
 assert.match(draw,/static int StreamRole\(DWORD ret\) \{\s*if \(!Installed \|\| !HideMask\) return 0;/,'隐藏没在生效时（没开键、读模式、只要 roles 记录，钩子装着也一样）台词钩子的分流和上游相同（#2075 审查）');
 /* 正文在画字处隐藏时不再把空白写进引擎的字符串（回想记录保持原文）；MeguLit 写回的可见文字照写、那一行不隐藏 */
 assert.match(cpp,/auto reply = buffer\.viewW\(\);\s*if \(type_ == Type2 && SiglusDraw::KeepLine\(s->ecx, reply\.data\(\), reply\.size\(\)\)\)\s*return;\s*arg->setText\(reply\);/);
 assert.match(draw,/static bool KeepLine\(uintptr_t msg, const wchar_t \*text, size_t length\) \{\s*if \(!Installed\) return false;\s*if \(!\(HideMask & HIDE_LINE\)\) return EngineBody::Waits && BlankReply\(text, length\);/,'没开正文位时写回和原来一样');
 assert.match(draw,/if\(role==R_LINE&&ReplyArea&&vec==ReplyArea\)return 0;/);
 assert.match(read('native/megulithook/selftest/run-siglus-permission.cmd'),/siglusdraw-hide\.cpp[\s\S]*hide32\.exe" \|\| exit \/b 1/);
});

test('Siglus 1280×720 replay: skip, save/load, clear and revoke individual roles without retiring siblings',async t=>{
 const S=require('../core/siglus-draw.cjs'),{OverlayPlacement}=require('../core/overlay-placement.cjs');
 const {hook,file,text}=hookIn(t,siglus({draw:{sourceHide:15}}),{names:true});
 const sent=[],placement=new OverlayPlacement({send:m=>sent.push(m)});
 placement.configure({},{bound:true,clientWidth:1280,clientHeight:720});
 hook.emit=m=>{if(m.type==='hookGlyphExtra')placement.extras(hook.state.hookGlyphExtras);};
 hook.enabled=true;hook.ownTextFn=()=>true;hook.profileInput={folder:null};
 hook.siglusDraw={pid:hook.gamePid(),folder:null,tracker:new S.SiglusTracker({canvas:[1280,720]})};
 const show=mask=>{
  hook.profile=siglus({draw:{sourceHide:mask}});hook.drawSync();
  const draw=hook.engineDraw;if(draw?.active)draw.transport.flush(draw.cfg);
  assert.equal(Number(/srcHide=(\d+)/.exec(text()||'')?.[1]||0),mask);
 };
 const rows=()=>sent.filter(m=>m.type==='textPlaceExtra').at(-1)?.items||[];
 const labels=()=>rows().map(r=>r.kind+':'+r.text).sort();
 const feed=s=>S.receive(hook,'ToMe_DRAWRUN engine=siglus '+s);
 let serial=0;
 const run=(role,id,body)=>feed('run='+(++serial)+' role='+role+' id='+id+' n='+body.length+
  ' x0=0 y0=0 x1='+body.length*24+' y1=24 size=24 color=0 ox=40 oy=462 hid=1 text='+body);
 t.mock.timers.enable({apis:['setTimeout','Date'],now:1000000});
 hook.now=()=>Date.now();
 const page=({speaker,body})=>{
  feed('clear id=aa');
  if(speaker)run('name','name:bb',speaker);
  run('line','print:aa',body);
  hook.source({text:body,sourceName:'EmbedSiglus',origin:'live'},'');
  t.mock.timers.tick(hook.skipKey?20:500);
  if(!hook.skipKey)assert.equal(hook.lastSource,body);
  assert.deepEqual(labels(),speaker?['n:'+speaker]:[]);
 };
 show(15);
 const saved={speaker:'春子',body:'「雪が降っているね」'};
 page(saved);
 const sequence=hook.state.hookSequence;
 assert.ok(sequence>0);
 run('system','print:dd','前の頁');feed('origin id=dd ox=40 oy=220');
 t.mock.timers.tick(5000);feed('clear id=dd');
 page(saved);
 assert.equal(hook.state.hookSequence,sequence,'closing the backlog must not repeat the current line');
 t.mock.timers.tick(5000);page(saved);
 assert.equal(hook.state.hookSequence,sequence,'menu redraw must not repeat the current line');
 hook.skipHeld(true);
 for(let i=0;i<24;i++)page({speaker:i%2?'夏子':'',body:'駅まであと'+(i+1)+'分です。'});
 hook.skipHeld(false);t.mock.timers.tick(500);
 assert.equal(hook.lastSource,'駅まであと24分です。');
 t.mock.timers.tick(5000);
 page(JSON.parse(JSON.stringify(saved)));
 run('choice','msgsel:cc','駅へ');feed('sel id=01 n=2 box=200,300,400,340 ox=212 oy=308');
 run('choice','msgsel:cc','家へ');feed('sel id=02 n=2 box=200,360,400,400 ox=212 oy=368');
 assert.deepEqual(sent.filter(m=>m.type==='placeChoiceBoxes').at(-1).items.map(m=>m.text),['駅へ','家へ']);
 run('system','print:dd','前の頁');feed('origin id=dd ox=40 oy=220');
 assert.equal(rows().find(r=>r.kind==='b').rects[0][1],220);
 assert.equal(hook.lastSource,saved.body,'history must not replace dialogue');
 assert.deepEqual(labels(),['b:前の頁','n:春子','o:家へ','o:駅へ'].sort());
 show(11);assert.deepEqual(labels(),['b:前の頁','n:春子'],'choice off clears both click targets');
 assert.deepEqual(sent.filter(m=>m.type==='placeChoiceBoxes').at(-1).items,[]);
 show(3);assert.deepEqual(labels(),['n:春子'],'history off');
 show(0);assert.deepEqual(labels(),[],'last switch off');
 show(15);page({speaker:'夏子',body:'明日も会おうね。'});
 await hook.stop();assert.equal(fs.existsSync(file),false,'exit while hiding revokes the control file');
});
