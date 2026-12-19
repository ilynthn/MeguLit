// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 emulators: a console game draws its text inside the emulated machine, so in hide mode the original stayed in the
   game's text box for every game but the two ときめきメモリアル4 setters of YuzuGuestText.h ("embed=False" on every other
   :JIT: stream). native/megulithook/GuestText.h writes the bridge's blanked line back into the guest string for every hook
   that reads one whole string (selftest/guesttext.cpp replays real rows on that code). This test checks the wiring the
   self-test cannot see: which hooks are armed, that the build ships the files, that the self-test runs on CI, and that the
   read-code table in docs/ is the one the tool prints for the same rule. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const blankReply=require('./helpers/blank-reply.cjs');
const tool=require('../tools/emu-readcode-table.cjs');

test('模拟器已接入的流跟随写回开关，撤销后迟到的答复放行原文，轮询和自带读法保持只读', () => {
 const text='「もう一度だよ」';
 const replay=(code,kind)=>blankReply(code,text,false,kind);
 for(const code of ['EXBSXFN932#1@80058544:JIT:YUZU','EXBSN1@8003EFBA:JIT:VITA3K','EXBSN0@2A7F28:JIT:PCSX2']){
  const r=replay(code,'writer');
  assert.deepEqual(r.allowed,[false,true,false,true,false],code);
  assert.deepEqual(r.native,[true,false,true,false],code+' sync the already selected stream');
  assert.deepEqual(r.repliesWhenRevoked,['','',''],code+' discard stale replies');
 }
 for(const code of ['RS932#@2A7F28:JIT:PCSX2','HSX1@8003EFBA:JIT:VITA3K','HSX1@80058544:JIT:YUZU']){
  const r=replay(code,'reader');
  assert.ok(!r.allowed.includes(true)&&!r.native.includes(true),code);
  assert.deepEqual(r.repliesWhenRevoked,['','','']);
 }
});

test('模拟器重连时旧记录不能让尚未确认的流在第一句写入空白', () => {
 for(const code of ['EXBSXFN932#1@80058544:JIT:YUZU','EXBSN1@8003EFBA:JIT:VITA3K','EXBSN0@2A7F28:JIT:PCSX2']){
  for(const on of [false,true]){
   const r=blankReply(code,'「どこに行くの？」',on,'resume');
   assert.deepEqual(r,{early:false,armed:false},code+' guest permission '+on);
  }
 }
});

test('yuzu 1.0.0 只对核实过的正文和名字修正读参，选项、其它版本和其它作品不变', () => {
 const row=(address,arg,version='1.0.0',title='01005F700DC56000',reader='0')=>
  ' {0x'+address+', {CODEC_UTF8, '+arg+', 0, '+reader+', 0, 0x'+title+'ull, "'+version+'"}},';
 const rows=tool.parse(['emfunctionhooks_1[] = {',
  row('800141d0',2),row('8004ce20',0),row('8002be90',0),
  row('800141d0',2,'1.0.1'),row('800141d0',2,undefined,'01005F700DC56001'),
  row('800141d0',2,undefined,undefined,'custom'),row('800141d0',1),'};'].join('\n'),
  tool.EMULATORS.yuzu,new Set());
 assert.deepEqual(rows.map(r=>r.arg),['x0','x2','x0','x2','x2','x2','x1']);
 assert.match(read('docs/engine-emulator-readcodes.md'),/01005F700DC56000 .*800141D0. UTF-8 x0 .*8004CE20. UTF-8 x2 /);
});

function switchPlacement(){
 const {HookNative}=require('../core/hook-native.cjs');
 const {OverlayPlacement}=require('../core/overlay-placement.cjs');
 const title='01005F700DC56000',draw={yuzuTextTitles:[title],yuzuNameTitles:[title]};
 const prefs={hookProfile:'embed',hookHide:true,hookHideNames:true},events=[];
 const place=new OverlayPlacement({send:m=>events.push(m)});
 const host=Object.create(HookNative.prototype);
 Object.assign(host,{profile:{draw},preferences:prefs,state:{},now:()=>0,ownTextFn:()=>true,hidingWanted:true,
  emit(m){if(m.type==='hookCharRects')place.hook(m);if(m.type==='hookGlyphExtra')place.extras(host.state.hookGlyphExtras);if(m.type==='hookDialog')events.push(m);}});
 return {host,title,prefs,place,events};
}
test('yuzu 位置和选项副本只跟随当前作品差分，未登记的标题不接管',t=>{
 const seed=require('../core/profiles/seed.cjs'),yuzu=require('../core/yuzu-placement.cjs');
 const {host,title}=switchPlacement(),alternate='0100000000000001';
 const fixture={games:[{engine:'yuzu',ext:{yuzuPlacement:{
  title:alternate,canvas:[640,360],text:[10,12,20,24],name:[5,6,16,16],choice:[320,150,50,20],
  choiceOffset:0.5,choiceSource:'EXBVXN0@80000001:JIT:YUZU'
 }}}]};
 t.mock.method(seed,'seeds',()=>fixture);
 assert.deepEqual(yuzu.options(title),[]);
 host.profile.draw={yuzuChoiceTitles:[title,alternate]};
 assert.deepEqual(host.bridgeProfile().yuzuTitles,{[alternate]:'o'});
 assert.deepEqual(host.bridgeProfile().yuzuChoiceSources,{[alternate]:'EXBVXN0@80000001:JIT:YUZU'});
 const box={title:alternate,role:'t',x:5,y:10,view:[1280,720,0,0,1280,720],text:'星',rows:[1,0,0]};
 assert.deepEqual(yuzu.measure(box).rects,[[30,44,40,40]]);
 assert.deepEqual(yuzu.measure({...box,role:'o',x:0,y:2}).rects,[[620,180,40,40]]);
 assert.equal(yuzu.measure({...box,title}),undefined);
});
test('yuzu 游戏位置来自当页的对白框，正文换行、名字换边并在下一页分别撤销',()=>{
 const {host,title,prefs,place,events}=switchPlacement();
 assert.deepEqual(host.bridgeProfile().yuzuTitles,{[title]:'tn'});
 const {receive}=require('../core/yuzu-placement.cjs');
 const box={type:'hookGuestPlace',title,y:352,view:[1280,720,0,22,1280,675]};
 const body={...box,x:40,role:'t',text:'空が青い空だ',rows:[2,3,1]};
 const name={...box,x:220,role:'n',text:'アヤ',rows:[2,0,0]};
 place.configure(prefs,{bound:true,clientWidth:1280,clientHeight:720});
 receive(host,body);
 let line=events.at(-1);
 assert.equal(line.type,'textPlace');
 assert.deepEqual(line.rects,[[150,530,32,32],[182,530,32,32],[150,570,32,32],[182,570,32,32],[214,570,32,32],[150,610,32,32]]);
 receive(host,name);
 assert.deepEqual(events.at(-1).items[0].rects,[[430,447,30,30],[460,447,30,30]]);
 const count=events.length;
 for(const input of [{...body,rows:[6,0,1]},{...body,x:950},{...body,view:[1280,720,10,0,1280,675]},{...body,title:'0100000000000000'}])receive(host,input);
 assert.equal(events.length,count);
 prefs.hookHideNames=false;
 assert.deepEqual(host.bridgeProfile().yuzuTitles,{[title]:'t'});
 receive(host,name);
 assert.equal(events.length,count);
 receive(host,{role:'n',clear:true});
 assert.deepEqual(events.at(-1).items,[]);
 receive(host,{role:'t',clear:true});
 assert.equal(events.at(-1).gone,true);
 place.configure(prefs,{bound:true,clientWidth:1920,clientHeight:1080});
 receive(host,{...body,x:220,view:[1920,1080,0,0,1920,1080]});
 assert.deepEqual(events.at(-1).rects[0],[536,812,51,51]);
 host.hidingWanted=false;
 assert.equal(host.bridgeProfile().yuzuTitles,undefined);
 host.hidingWanted=true;host.ownTextFn=()=>false;
 assert.equal(host.bridgeProfile().yuzuTitles,undefined);
});

test('yuzu 选项按按钮摆放，高亮不重复，进出回想保留同组，选择完成不残留',()=>{
 const {host,title,place,prefs,events}=switchPlacement();
 const view=[1280,720,0,22,1280,675];
 place.configure(prefs,{bound:true,clientWidth:view[0],clientHeight:view[1]});
 const send=m=>require('../core/yuzu-placement.cjs').receive(host,{type:'hookGuestPlace',title,view,...m});
 const label=(x,text,y=2)=>send({role:'o',text,x,y,rows:[text.length,0,0]});
 const buttons=()=>events.findLast(m=>m.type==='placeChoiceBoxes')?.items||[];
 const texts=()=>buttons().map(m=>m.text);
 assert.equal(host.bridgeProfile().yuzuTitles?.[title]?.includes('o')??false,false);
 host.profile.draw={yuzuChoiceTitles:[title]};
 assert.deepEqual(host.bridgeProfile().yuzuTitles,{[title]:'o'});
 assert.deepEqual(host.bridgeProfile().yuzuChoiceSources,{[title]:'EXBVXN0@8002BE90:JIT:YUZU'});
 host.profile.draw.yuzuChoiceTitles=[];
 label(0,'選ぶ');
 assert.deepEqual(buttons(),[]);
 host.profile.draw.yuzuChoiceTitles=[title];
 label(1,'…………');label(0,'先に行く');
 assert.deepEqual(texts(),['先に行く','…………']);
 const before=buttons();
 assert.equal(host.state.hookPlacedChoices,true);
 for(const [i,b] of buttons().entries()){
  assert.ok(Math.abs((b.x0+b.x1)/2-640)<2);
  assert.ok(Math.abs((b.y0+b.y1)/2-298-i*100)<2);
 }
 const count=events.length;
 label(0,'先に行く');
 assert.equal(events.length,count,'focus repaint reuses the button');
 send({optionVisible:false});send({history:true});
 assert.deepEqual(buttons(),[]);
 assert.equal(host.state.hookPlacedChoices,false);
 label(1,'…………');send({history:false});
 assert.deepEqual(buttons(),[],'buttons are still hidden by the game');
 send({optionVisible:true});
 assert.deepEqual(buttons(),before);
 send({role:'t',clear:true});send({role:'n',clear:true});
 assert.deepEqual(buttons(),before,'closing the message window leaves choices visible');
 send({history:true});send({role:'o',clear:true});send({history:false});
 assert.deepEqual(buttons(),[]);
 label(0,'長すぎる選択肢で折り返してしまう');label(0,'進む',5);label(2,'戻る');
 assert.deepEqual(buttons(),[]);
 label(0,'読み進む');label(1,'次へ');
 send({history:true});host.profile.draw={};send({history:false});
 assert.deepEqual(texts(),['読み進む','次へ'],'history still covers a cached, blanked menu on undo');
 label(0,'古い応答');
 assert.deepEqual(texts(),['読み進む','次へ'],'no new placement after undo');
 send({role:'o',clear:true,x:1,y:2});
 assert.deepEqual(texts(),['読み進む'],'only the repainted label goes back to the game');
 send({role:'o',clear:true,x:0,y:2});
 assert.deepEqual(buttons(),[]);
});

test('yuzu 进入回想时撤下对白和名字，退出恢复同一页，不复活已清空的旧名字',()=>{
 const {host,title,prefs:preferences,place,events}=switchPlacement();
 place.configure(preferences,{bound:true,clientWidth:1280,clientHeight:720});
 const send=m=>require('../core/yuzu-placement.cjs').receive(host,m);
 const box={type:'hookGuestPlace',title,x:40,y:352,view:[1280,720,0,22,1280,675]};
 const body={...box,role:'t',text:'冬の空。',rows:[4,0,0]};
 const name={...box,role:'n',text:'紅',rows:[1,0,0]};
 const history=open=>send({type:'hookGuestPlace',title,history:open});
 const last=type=>events.findLast(e=>e.type===type);
 send(body);send(name);
 const before=last('textPlace'),total=events.length;
 send({type:'hookGuestPlace',title:'0100000000000000',history:true});
 assert.equal(events.length,total);
 history(true);
 assert.equal(last('textPlace')?.gone,true);
 assert.equal(last('textPlace').clearedFallback,true);
 assert.deepEqual(last('textPlaceExtra').items,[]);
 assert.equal(last('hookDialog')?.visible,false);
 const hidden=events.length;
 history(true);assert.equal(events.length,hidden);
 history(false);
 assert.equal(last('hookDialog').visible,true);
 assert.equal(last('textPlace').text,body.text);
 assert.deepEqual(last('textPlace').rects,before.rects);
 assert.deepEqual(last('textPlaceExtra').items.map(x=>x.text),[name.text]);
 history(true);
 send({type:'hookGuestPlace',role:'n',clear:true});
 history(false);
 assert.deepEqual(last('textPlaceExtra').items,[]);
 assert.equal(last('textPlace').text,body.text);
 history(true);
 send({type:'hookGuestPlace',reset:true});
 history(false);
 assert.equal(last('hookDialog').visible,true);
 assert.equal(last('textPlace').gone,true);
});

test('yuzu 撤销后等待实际重画，旧页进出回想不空白，新页不再接管',()=>{
 const {host,title,place,prefs,events}=switchPlacement();
 place.configure(prefs,{bound:true,clientWidth:1280,clientHeight:720});
 assert.equal(host.bridgeProfile().yuzuTitles?.[title],'tn');
 const send=m=>require('../core/yuzu-placement.cjs').receive(host,{type:'hookGuestPlace',title,x:120,y:352,view:[1280,720,0,22,1280,675],...m});
 const last=type=>events.findLast(e=>e.type===type);
 const body={role:'t',text:'冬の空。',rows:[4,0,0]};
 send(body);send({role:'n',text:'紅',rows:[1,0,0]});
 const before=last('textPlace');
 host.profile.draw={};host.hidingWanted=false;
 assert.equal(host.bridgeProfile().yuzuTitles,undefined);
 send({history:true});
 assert.equal(last('textPlace').gone,true);
 send({history:false});
 assert.equal(last('textPlace').text,body.text);
 assert.deepEqual(last('textPlace').rects,before.rects);
 assert.deepEqual(last('textPlaceExtra').items.map(x=>x.text),['紅']);
 send({role:'t',clear:true});send({role:'n',clear:true});
 send(body);
 assert.equal(last('textPlace').gone,true);
 assert.deepEqual(last('textPlaceExtra').items,[]);
 place.configure({...prefs,hookHide:false},{bound:true,clientWidth:1280,clientHeight:720});
 send({role:'t',restored:true,text:'次の日。'});
 assert.deepEqual(last('textPlace'),{type:'textPlace',visible:true,hiding:true,text:'次の日。'});
});

test('yuzu 快速存读档确认框不留正文和名字热区，取消回原页，读档后不恢复旧页',()=>{
 const {host,title,place,prefs,events}=switchPlacement();
 assert.equal(host.bridgeProfile().yuzuTitles?.[title],'tn');
 place.configure(prefs,{bound:true,clientWidth:1280,clientHeight:720});
 const send=m=>require('../core/yuzu-placement.cjs').receive(host,{title,x:120,y:352,view:[1280,720,0,22,1280,675],...m});
 const body={role:'t',text:'春の空。',rows:[4,0,0]};
 const last=type=>events.findLast(e=>e.type===type);
 send(body);send({role:'n',text:'紅',rows:[1,0,0]});
 const before=last('textPlace');
 assert.equal(before.currentOnly,true,'intermediate pages do not remain as earlier untaken lines');
 send({confirmation:true});
 assert.equal(last('textPlace')?.clearedFallback,true);
 assert.deepEqual(last('textPlaceExtra').items,[]);
 const n=events.length;
 send({history:true});send({confirmation:false});
 assert.equal(events.length,n);
 send({history:false});
 assert.deepEqual(last('textPlace').rects,before.rects);
 assert.deepEqual(last('textPlaceExtra').items.map(x=>x.text),['紅']);
 send({confirmation:true});send({role:'t',clear:true});send({role:'n',clear:true});
 send({...body,text:'夏の海。'});
 send({confirmation:false});
 assert.equal(last('textPlace').text,'夏の海。');
 assert.deepEqual(last('textPlaceExtra').items,[]);
});

test('yuzu 同一页进出回想两次，旧句在回想中不可点击，回来时恢复字框',async()=>{
 const {host,title,prefs,place,events}=switchPlacement();
 const {receive}=require('../core/yuzu-placement.cjs');
 place.configure(prefs,{bound:true,clientWidth:1280,clientHeight:720});
 const body={title,role:'t',text:'今は冬。',x:40,y:352,rows:[4,0,0],view:[1280,720,0,22,1280,675]};
 receive(host,body);
 for(const history of [true,false,true,false])receive(host,{title,history});
 const browser=await require('../services/cardinal/cdp.cjs').launch({viewport:{width:1280,height:720}});
 try{
  const {page}=browser;
  await page.evaluate(text=>{
   document.body.innerHTML='<div class="sentence-window megulit-hook-reader" style="position:fixed"><div class="sentence-text"></div></div>';
   for(const c of text){
    const el=document.createElement('span');el.className='char-token';el.textContent=c;
    document.querySelector('.sentence-text').append(el);
   }
   window.__megulitChinese={};
  },body.text);
  await page.evaluate(read('web/reader/modules/text-place.js'));
  const result=await page.evaluate(async messages=>{
   const b=window.__megulitChinese,result=[];
   b.textPlaceAnchor(false);
   for(const m of messages){
    if(m.type==='textPlaceMode')b.textPlaceMode(m);
    if(m.type!=='textPlace')continue;
    b.textPlace(m);
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    const tokens=[...document.querySelectorAll('.char-token')];
    result.push(tokens.filter(t=>{
     const {left,top,width,height}=t.getBoundingClientRect();
     return document.elementFromPoint(left+width/2,top+height/2)?.closest('.char-token')===t;
    }).length);
   }
   return result;
  },events);
  assert.deepEqual(result,[4,0,4,0,4]);
 }finally{await browser.close();}
});

test('yuzu 仅在选项绘制授权期间忽略差分指定的重复命令',()=>{
 const seen=blankReply('EXBVXN0@800141D0:JIT:YUZU','「明日、出かけよう」',false,'choice-source');
 assert.deepEqual(seen,[false,true,true]);
});
test('yuzu 选项两路只接受显示副本，在首个按钮前单独授权，原命令和其它参数没有写权限',()=>{
 const {result,trace}=blankReply('EXBVXN0@800141D0:JIT:YUZU','台詞です。',false,'options');
 assert.deepEqual(result,['---','ab-','ab-','---','ab-']);
 const rows=trace.split('\n').filter(l=>l.trim()).map(l=>JSON.parse(l)).filter(m=>m.type==='hookGuestPlace');
 assert.deepEqual(rows.map(m=>m.clear?m.role:m.optionVisible??m.history),['o',false,true,false,true,'o']);
});

test('yuzu 回想保留上一页，旁白和过场分别清掉名字和整页，只处理当前标题',()=>{
 const trace=blankReply('EXBVXN0@800141D0:JIT:YUZU','台詞です。',false,'window');
 const rows=trace.split('\n').filter(l=>l.trim()).map(l=>JSON.parse(l)).filter(m=>m.type==='hookGuestPlace');
 assert.deepEqual(rows.map(m=>m.clear?m.role:m.history??m.confirmation),[true,false,true,false,'n','t','n']);
});

test('yuzu 首行前确认独立的正文和名字流，换游戏后旧标题不能继续留白',()=>{
 const replay=blankReply('EXBVXN0@800141D0:JIT:YUZU','明日、出かけよう。',false,'layout');
 assert.deepEqual(replay,['tn','tn','-n','t-','--','tn','--','--']);
});

function checkGuestReply(code){
 const line='「おはようございます」';
 assert.deepEqual(blankReply(code,line,true),{immediate:1,replies:['　'.repeat(line.length)]},code);
 assert.deepEqual(blankReply(code,line,false),{immediate:0,replies:[]},code+' read-only');
}

test('通用写回的自测进 CI，构建带上两份头文件', () => {
 const ci=JSON.parse(read('native/native-builds.json')).filter(b=>b.ci).flatMap(b=>b.selftests);
 assert.ok(ci.includes('native/megulithook/selftest/run-guesttext.cmd'),'the guest-string replay runs on CI');
 assert.match(read('native/megulithook/build-x64.cmd'),/for %%F in \(YuzuGuestText\.h GuestText\.h GuestTextHook\.h[^)]*\) do copy \/y "%~dp0%%F" "[^"]*\\emulators\\%%F"/);
});

test('只有整串直读的钩子和读 System.String 对象的两种读法可写回，而且要认得出标题', () => {
 const glue=read('native/megulithook/GuestTextHook.h');
 assert.match(glue,/return !reader && !\(type & ~\(uint64_t\)\(CODEC_UTF16 \| CODEC_UTF8 \| CODEC_UTF32 \| FULL_STRING \| USING_STRING\)\);/,'a direct row: no reader, no flag beyond encoding and whole-string');
 assert.equal((glue.match(/\|= EMBED_ABLE/g)||[]).length,1,'GuestArm is the one place that makes an emulator hook writable');
 const engine=read('native/megulithook/YuzuEngine.cpp');
 assert.match(engine,/if \(ObjectRow\(em_address\) \|\| GuestDirect\(op\.type, op\.hookfunc != nullptr\)\)\s*GuestArm\(hpinternal\);/);
 /* the title is asked per call (a hook made before the title is known, late attach with the emulator log written late, starts
    writing once it is known); an unknown title is asked again at most every 2 s */
 assert.match(engine,/bool GuestLocate\([^)]*\)\s*\{[\s\S]*?if \(row == emfunctionhooks\.end\(\) \|\| !RowOfRunningTitle\(row->second\)\)\s*return false;/);
 assert.match(engine,/if \(askedAt && now - askedAt < 2000\)\s*return 0;/);
 assert.match(engine,/uint64_t title = CurrentTitle\(\);\s*if \(!title\)\s*return false;/,'no title, no write-back');
 assert.equal((engine.match(/EMBED_ABLE|embed_fun =/g)||[]).length,1,'the engine file itself never sets the flag (the one mention is its header comment)');
 assert.match(engine,/return ReadsObject\(reader, &context, &hp, &buffer\) && buffer\.size == 3 \* sizeof\(wchar_t\) && !memcmp\(data\.data\(\), str\.chars, buffer\.size\);/,'a reader is proven on a made-up string before it is trusted');
 assert.match(engine,/if \(best && ProvesObject\(best\)\)\s*unityReader = best;/);
});

test('写回只写空白：答复先过 Substitution，再按原字节宽度落空白', () => {
 const core=read('native/megulithook/GuestText.h');
 assert.match(core,/if \(!MeguLitYuzu::Substitution\(line, reply\.data\(\), reply\.size\(\), marks\)\)\s*return false;/,'a translation is refused before anything is paired');
 assert.match(core,/return changed && out\.size\(\) == orig\.size\(\);/,'the string never changes length');
 assert.doesNotMatch(core,/new |malloc|VirtualAlloc/,'nothing is allocated in or for the guest');
});

test('同一次调用里的独立名字只在主动替换时隐藏，台词和名字走不同的流', () => {
 const {HookNative}=require('../core/hook-native.cjs'),ED=require('../core/engine-draw.cjs');
 const h=Object.assign(Object.create(HookNative.prototype),{
  profile:{source:{emulatorGuestWrite:true},draw:{}},preferences:{hookHideNames:false},enabled:true
 });
 let file='';
 const draw=new ED.EngineDraw({profile:h.engineDrawProfile(),hiding:true,
  transport:{write:cfg=>file=ED.krkrControlText(cfg),stop:()=>file=''}});
 assert.equal(file,'');
 assert.equal(h.speakerPlate('葵'),false);
 h.preferences.hookHideNames=true;
 draw.setProfile(h.engineDrawProfile());
 assert.match(file,/\r\n#names\r\n/);
 h.preferences.hookHideNames=false;
 draw.setProfile(h.engineDrawProfile());
 assert.equal(file,'');
 const engine=read('native/megulithook/YuzuEngine.cpp');
 assert.match(engine,/if \(CurrentTitle\(\) != 0x0100B0100E26C000ull \|\| hp->emu_addr != 0x817e7da8\)\s*return false;/,'only the setter LunaHook documents as name (x1) + dialogue (x2)');
 assert.match(engine,/\*\(uint64_t \*\)name != \*\(uint64_t \*\)text\)\s*return false;/,'the name must be an object of the same class as the line');
 const glue=read('native/megulithook/GuestTextHook.h');
 assert.match(glue,/if \(GuestBeside\(context, hp, s, beside\) && guestText\.Beside\(thread, hp->emu_addr, beside, &name\)\)\s*GuestSendName\(hp, name\);/,'the name goes out on a stream of its own, before the line');
 assert.match(glue,/out->type = hp->type & ~\(uint64_t\)EMBED_ABLE;\s*TextOutput\(ThreadParam\{GetCurrentProcessId\(\), hp->address, 0, GuestNameSplit\}, \*hp, out, \(int\)name\.size\(\)\);/,'a read-only stream of the same hook');
});

test('只留屏幕上那一句是空白：同一条流写下一句时上一句还原，关隐藏和断开全还原', () => {
 const core=read('native/megulithook/GuestText.h'),glue=read('native/megulithook/GuestTextHook.h');
 assert.match(core,/BackWhere\(false, h\.stream, h\.span\.p, beside \? h\.beside\.p : 0\); \/\/ the line before of this stream gets its text back/);
 assert.match(core,/return GuestSame\(p, k\.blank\.data\(\), k\.blank\.size\(\)\) && GuestWrite\(p, k\.orig\.data\(\), k\.orig\.size\(\)\);/,'text goes back only while the guest still holds what was written');
 assert.match(glue,/back \+= guestText\.Restore\(key\);/,'a stream the bridge switched off gets its text back');
 assert.match(glue,/void GuestBeforeDetach\(\)\s*\{[\s\S]*?guestText\.RestoreAll\(\)/,'MeguLit going away gives everything back');
});

test('读码表生成规则和钩子里的规则一致', () => {
 const emulator=tool.EMULATORS.yuzu;
 const source=['static const emfuncinfoX emfunctionhooks_1[] = {',
  '    // ハミダシクリエイティブ',
  '    {0x8003F6D4, {FULL_STRING | CODEC_UTF8, 1, 0, 0, 0, 0x01006FF014152000ull, "1.0.0"}},',
  '    // OZMAFIA!! VIVACE',
  '    {0x80058544, {FULL_STRING, 1, 0, 0, F0100509013040000, 0x01002BE0118AE000ull, nullptr}}, // 1.0.0 && 1.0.1',
  '    // 乙女ゲームの破滅フラグしかない悪役令嬢に転生してしまった… 〜波乱を呼ぶ海賊〜',
  '    {0x81e75940, {CODEC_UTF16, 1, 0, ReadUnityString, F0100982015606000, 0x0100982015606000ull, "1.0.0"}}, // Hamekai.TalkPresenter$$AddMessageBacklog',
  '    // CHAOS;CHILD',
  '    {0x80034450, {FULL_STRING | CODEC_UTF16, 0, 0, mages_readstring, 0, 0x01004620180D2000ull, "1.0.0"}},',
  '    // Clover Reset',
  '    {0x80046370, {USING_CHAR | DATA_INDIRECT | CODEC_UTF8, 1, 0, 0, 0, 0x0100C920270AA000ull, "1.0.0"}},',
  '    // ときめきメモリアル Girl\'s Side 4th Heart',
  '    {0x817e7da8, {CODEC_UTF16, 2, 0, T0100B0100E26C000, F0100982015606000, 0x0100B0100E26C000ull, "1.0.0"}},   // name (x1) + dialogue (x2)',
  '    {0x81429f54, {CODEC_UTF16, 0, 1, T0100B0100E26C000, F0100982015606000, 0x0100B0100E26C000ull, "1.0.0"}},   // choice (x0)',
  '};'].join('\n');
 const rows=tool.parse(source,emulator,tool.listedSetters(read('native/megulithook/YuzuGuestText.h')));
 assert.deepEqual(rows.map(r=>[r.address,r.codec,r.arg,r.write.replace(/（自带读法.*/,'')]),[
  ['8003F6D4','UTF-8','x1','写回'],
  ['80058544','Shift-JIS','x1','写回'],
  ['81E75940','UTF-16','x1','写回（IL2CPP 字符串对象）'],
  ['80034450','UTF-16','x0','只读'],
  ['80046370','UTF-8','x1','只读（逐字）'],
  ['817E7DA8','UTF-16','x2','写回（IL2CPP 字符串对象）'],
  ['81429F54','UTF-16','x0','写回（IL2CPP 字符串对象）']]);
 assert.equal(rows[1].version,'全部');assert.equal(rows[0].ids[0],'01006FF014152000');
});

test('文档里的读码表列出每个模拟器，并和状态说明对得上', () => {
 const table=read('docs/engine-emulator-readcodes.md'),doc=read('docs/engine-emulator-embed.md');
 assert.match(table,/^## yuzu \/ suyu \/ sudachi \/ sumi \/ citron \/ Eden（Switch）$/m);
 assert.match(table,/\| OZMAFIA!! VIVACE \| 01002BE0118AE000 \| 全部 `80058544` Shift-JIS x1 写回/);
 assert.match(table,/`817E7DA8` UTF-16 x2 写回（IL2CPP 字符串对象）/);
 assert.match(doc,/engine-emulator-readcodes\.md/);
 const coverage=read('docs/engine-coverage.md');
 assert.match(coverage,/engine-emulator-embed\.md/,'the coverage table points at the emulator page');
});

test('模拟器写回挂在 source.emulatorGuestWrite 上，默认关：关着时模拟器流只读，钩子按原来的读法和过滤走', () => {
 const {HookNative}=require('../core/hook-native.cjs'),P=require('../core/profiles/index.cjs'),D=require('../core/profiles/domains.cjs');
 assert.equal(require('../core/profiles/defaults.cjs').source.emulatorGuestWrite,false,'off by default');
 const off=P.profileFor({engine:'unknown',exe:'eden.exe'});
 assert.equal(HookNative.prototype.bridgeProfile.call({profile:off}).emulatorGuestWrite,undefined,'off: the bridge is not told anything');
 const on={...off,source:{...off.source,emulatorGuestWrite:true}};
 assert.equal(HookNative.prototype.bridgeProfile.call({profile:on}).emulatorGuestWrite,true);
 assert.deepEqual(D.clean({source:{emulatorGuestWrite:true}}).rejected||[],[],'a layer may turn it on');
 const bridge=read('native/HookBridge.cs');
 assert.match(bridge,/static bool EmulatorStream\(string code\)\{code=code\?\?"";foreach\(var em in new\[\]\{":JIT:YUZU",":JIT:PPSSPP",":JIT:VITA3K",":JIT:PCSX2"\}\)if\(code\.EndsWith\(em,StringComparison\.Ordinal\)\)return true;return false;\}/,'the console emulators only: a PC Unity game (:JIT:UNITY) is untouched');
 assert.match(bridge,/if\(guestWriter&&!GuestAllowed\(guestSite\)\)\{embed=false;/,'off: an emulator stream is created read-only, so the bridge never switches it to write-back');
 assert.match(bridge,/return site==null\?ProfileEmulatorGuestWrite:site\.title==GuestTitle&&GuestTitles\.TryGetValue\(site\.title,out roles\)&&\s*roles is string&&\(\(string\)roles\)\.Contains\(site\.role\);/,'a typed row requires both the running title and the explicit role even when generic write-back is on');
 assert.match(bridge,/ProfileEmulatorGuestWrite=d!=null&&d\.TryGetValue\("emulatorGuestWrite",out av\)&&true\.Equals\(av\);/);
 const glue=read('native/megulithook/GuestTextHook.h');
 /* a stream the bridge has not switched on reads and filters exactly as the row did before it was armed: no guest memory written,
    no original put back, no name stream, no line dropped */
 assert.match(glue,/guestPlain = !check_embed_able\(ThreadParam\{GetCurrentProcessId\(\), hp->address, 0, \*split\}\);\s*if \(guestPlain\)\s*\{\s*guestText\.Forget\(thread\);\s*GuestPlainRead\(context, hp, buffer, split\);\s*return;\s*\}/);
 assert.match(glue,/if \(guestPlain\)\s*\{\s*if \(row != emfunctionhooks\.end\(\) && row->second\.filterfun\)\s*row->second\.filterfun\(buffer, hp\);\s*return;\s*\}/);
 assert.match(glue,/void GuestPlainRead\([^)]*\)\s*\{\s*auto row = emfunctionhooks\.find\(hp->emu_addr\);\s*if \(row != emfunctionhooks\.end\(\) && row->second\.hookfunc\)\s*\{\s*row->second\.hookfunc\(context, hp, buffer, split\);\s*return;\s*\}/,'the row\'s own reader, as LunaHook calls it');
});
test('yuzu 上不在表里的 Unity 作品：从 IL2CPP 运行时记录里找文本 setter，只由 Switch 层的键打开', () => {
 const ci=JSON.parse(read('native/native-builds.json')).filter(b=>b.ci).flatMap(b=>b.selftests);
 assert.ok(ci.includes('native/megulithook/selftest/run-guestil2cpp.cmd'),'the discovery replay runs on CI');
 const core=read('native/megulithook/GuestIl2cpp.h');
 assert.match(core,/for \(const auto &r : UnityTextSetters::Rows\)[\s\S]{0,200}Names\(m, r\.name, names\);/,'setters are found by name (the PC Unity hook\'s list), not by a per-game address');
 assert.match(core,/for \(uint64_t before : \{\(uint64_t\)0x10, \(uint64_t\)0x18\}\)/,'both MethodInfo layouts (name at +0x10 up to metadata v27, +0x18 from v29)');
 assert.match(core,/s\.row = UnityTextSetters::Guest\(s\.space\.c_str\(\), s\.klass\.c_str\(\), s\.name\.c_str\(\)\)/,'a record counts only when its class and name are a row of UnityTextSetters.h');
 const engine=read('native/megulithook/YuzuEngine.cpp');
 assert.match(engine,/bool generic = !named && MeguLitYuzu::UnitySettersWanted\(control\) && !TitleHasRows\(title\);/,'the generic setters run only when the control file asks (#yuzuunity: source.yuzuUnitySetters, on in the Switch layer) and the table has no row for the title');
 assert.match(engine,/if \(!title\)\s*return;[\s\S]{0,700}?if \(!named && !generic\)\s*return;/,'nothing starts but for a title whose diff names its method or that the generic setters may read, and never for an unidentified title');
 assert.match(engine,/if \(GuestEngineWanted\(\)\)\s*for \(auto &setter : MeguLitGuestIl2cpp::TextSetters\(/,'the generic setters only when started for them');
 assert.match(engine,/if \(arg < 0 \|\| !GuestIsString\(context, YUZU::emu_arg\(context\)\[arg\]\)\)\s*return;/,'an overload whose argument is not a System.String sends nothing');
 assert.match(engine,/if \(!pages\[i\]\.VirtualAttributes\.Valid\)\s*continue;/,'only guest pages already in memory are read');
 assert.match(read('native/megulithook/build-x64.cmd'),/for %%F in \(GuestIl2cpp\.h UnityTextSetters\.h\) do copy \/y "%~dp0%%F" "[^"]*\\emulators\\%%F"/);
 assert.match(read('docs/engine-emulator-embed.md'),/source\.yuzuUnitySetters/);
});
test('PPSSPP：认得出光盘号的直读钩子可写回，32 位和 64 位构建都带上', () => {
 const engine=read('native/megulithook/PpssppEngine.cpp');
 assert.match(engine,/if \(game_info\.DISC_ID\.size\(\) && GuestDirect\(op\.type, op\.hookfunc != nullptr\)\)\s*GuestArm\(hpinternal\);/);
 assert.match(engine,/return PPSSPP::emu_arg\(context\)\[hp->offset\] \+ hp->padding;/,'the string is where the default reader reads it');
 assert.equal((engine.match(/EMBED_ABLE|embed_fun =/g)||[]).length,1,'the engine file itself never sets the flag (the one mention is its header comment)');
 for(const script of ['native/megulithook/build-x64.cmd','native/megulithook/build-x86.cmd']){
  const build=read(script);
  assert.match(build,/copy \/y "%~dp0PpssppEngine\.cpp" "[^"]*\\emulators\\ppsspp\.cpp"/,script);
  assert.match(build,/for %%F in \(YuzuGuestText\.h GuestText\.h GuestTextHook\.h[^)]*\) do copy \/y "%~dp0%%F" "[^"]*\\emulators\\%%F"/,script);
 }
 /* MeguLit going away gives PPSSPP's blanked strings their text back too (32-bit and 64-bit) */
 assert.match(engine,/void MeguLitPpssppBeforeDetach\(\)\s*\{\s*ppsspp::GuestBeforeDetach\(\);\s*\}/);
 assert.match(read('native/megulithook/main.cc'),/MeguLitYuzuBeforeDetach\(\);[\s\S]{0,400}?#endif\r?\n\s*MeguLitPpssppBeforeDetach\(\);/);
 checkGuestReply('EXBQXN0@880F240:JIT:PPSSPP');
 const table=read('docs/engine-emulator-readcodes.md');
 assert.match(table,/^## PPSSPP（PSP）$/m);
 assert.match(table,/\| CLANNAD \| ULJM05338<br>ULJM05339 \| `880F240` UTF-16 a0 写回 \|/);
});
test('Vita3K、PCSX2：直读整串的钩子可写回，轮询固定地址的不动', () => {
 const vita=read('native/megulithook/Vita3kEngine.cpp'),ps2=read('native/megulithook/Pcsx2Engine.cpp');
 assert.match(vita,/hpinternal\.jittype = JITTYPE::VITA3K;\s*if \(GuestDirect\(op\.type, op\.hookfunc != nullptr\)\) \/\* MeguLit \*\/\s*GuestArm\(hpinternal\);/);
 assert.match(vita,/return VITA3K::emu_arg\(context\)\[hp->offset\] \+ hp->padding;/);
 assert.match(ps2,/hpinternal\.jittype = JITTYPE::PCSX2;\s*if \(GuestDirect\(op\.type, op\.hookfunc != nullptr\)\)[^\n]*\s*GuestArm\(hpinternal\);/);
 assert.match(ps2,/return PCSX2Types::argsof\(hp->offset\) \+ hp->padding;/);
 assert.equal((ps2.match(/GuestArm\(/g)||[]).length,1,'the polled-address path (DIRECT_READ) never arms');
 const build=read('native/megulithook/build-x64.cmd');
 assert.match(build,/copy \/y "%~dp0Vita3kEngine\.cpp" "[^"]*\\emulators\\vita3k\.cpp"/);
 assert.match(build,/copy \/y "%~dp0Pcsx2Engine\.cpp" "[^"]*\\emulators\\PCSX2\.cpp"/);
 /* MeguLit going away gives their blanked strings their text back */
 assert.match(read('native/megulithook/main.cc'),/MeguLitYuzuBeforeDetach\(\);[^\n]*\r?\n\s*MeguLitVita3kBeforeDetach\(\);\r?\n\s*MeguLitPcsx2BeforeDetach\(\);/);
 checkGuestReply('EXBSN1@8003EFBA:JIT:VITA3K');
 checkGuestReply('EXBSN0@2A7F28:JIT:PCSX2');
 const table=read('docs/engine-emulator-readcodes.md');
 assert.match(table,/^## Vita3K（PS Vita）$/m);assert.match(table,/^## PCSX2（PS2）$/m);
 assert.match(table,/只读（轮询固定地址）/);
});
test('yuzu 系没有已知签名的构建：按 Dynarmic 起名函数的格式串在运行时找块注册函数', () => {
 const engine=read('native/megulithook/YuzuEngine.cpp');
 assert.match(engine,/for \(auto format : \{"a64_\{:016X\}_fpcr", "a32_\{\}\{:08X\}"\}\)/,'the naming function is found by its format string, the same in every build');
 assert.match(engine,/auto caller = FunctionAround\(context->retaddr, &size\);\s*if \(!caller \|\| size > 0x400\)[^\n]*\s*return;/,'the caller of the naming function is the block registration; a large caller means it was inlined and is left alone');
 assert.match(engine,/return RegisterBlock \? HookRegisterBlock\(RegisterBlock, this\) : FindRegisterBlockAtRunTime\(this\);/,'a known signature still wins');
 assert.match(engine,/if \(!LOG_INFO\(\) && RegisterBlock\)\s*return false;/,'without a signature the title may come from the emulator log instead of the boot call');
 /* Eden: a hook that came in after the game booted cannot know the code offset; it says so and hooks nothing instead of guessing */
 assert.match(engine,/game_info\.eden_start = \(em_address & 0xfff\) \? -1 : 1;\s*if \(game_info\.eden_start < 0\)\s*Msg::Log\("MeguLit_YUZU late:/);
 assert.match(engine,/if \(game_info\.eden_start < 0\)\s*return;/);
 assert.match(read('docs/engine-emulator-embed.md'),/没有已知签名的构建/);
 /* which title the emulator hook recognised (the boot log call) goes into the diagnostics: without it a run where no text hook
    went in cannot tell "title not recognised" from "the text function has not run yet" */
 const bridge=read('native/HookBridge.cs');
 assert.match(bridge,/GameEvent game=GuestGame;/);
 assert.match(bridge,/static void GuestGame\(string id,string title,string version\)\{\s*Diagnostic\("game "\+id\+" \| "\+title\+" \| "\+version\);/);
});
