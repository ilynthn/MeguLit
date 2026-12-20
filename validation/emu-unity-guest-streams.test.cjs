// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-18 Switch Unity games on yuzu / Eden without a row of their own. The emulator hook finds the text setters of the Unity UI
   libraries in the guest's IL2CPP records (native/megulithook/GuestIl2cpp.h) and hooks them in the JIT. Those streams carry the very
   text a PC Unity game's setters carry (TextMeshPro rich text, ruby, typewriter steps), but their code is the emulator's …:JIT:YUZU,
   so the reader treated them as plain emulator text: a typewriter box reached the reader once per step. The hook now names each
   stream "Unity:<class>.<method>" and the reader gives it the PC Unity clean-up (core/unity-source.cjs). The setter list is one
   list, UnityTextSetters.h, used by the PC hook (UnityEngine.cpp) and by the guest scan alike. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {HookNative,unityStream}=require('../core/hook-native.cjs'),P=require('../core/profiles/index.cjs');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const CODE='EXBQXN1@84B59470:JIT:YUZU',NAME='Unity:TMP_Text.set_text';

function rig(t){
 t.mock.timers.enable({apis:['setTimeout']});
 let clock=1000;const out=[];const h=Object.create(HookNative.prototype);
 Object.assign(h,{profile:P.profileFor({exe:'eden.exe',engine:'yuzu'}),preferences:{},state:{hookSequence:0},now:()=>clock,trace(){},
  clearChoices(){},emit(){},palFlush(){},artCandidate(){},textEffectsFrame(){},recoverPageAside(){return false;},requestChoices(){},
  notify(p){h.state={...h.state,...p};out.push(p);}});
 const set=(text,sourceName=NAME,ms=80)=>{clock+=ms;t.mock.timers.tick(ms);h.source({text,sourceCode:CODE,sourceName},'eden.exe');};
 const lines=()=>out.filter(p=>typeof p.hookSource==='string'&&p.hookSource).map(p=>p.hookSource);
 /* a side line of a stream (another context of a hook, what the bridge sends as hookAuxText) and what the choice detector holds */
 const asked=[];h.requestChoices=()=>asked.push(h.choice?.options()||null);/* what a request would place */
 const aux=(text,sourceName=NAME,ms=40)=>{clock+=ms;t.mock.timers.tick(ms);h.auxText({type:'hookAuxText',text,sourceName,role:0});};
 const options=()=>h.choice?.options()||null;
 return {h,set,lines,aux,options,asked,wait:ms=>{clock+=ms;t.mock.timers.tick(ms);}};
}
// a TextMeshPro box typing one line a few characters at a time, as a typewriter effect does through set_text
const LINE='闇の中に佇む荘厳な館は、どこかの国の宮殿と言われても違和感がないほど豪奢な造り。';
const STEPS=[6,12,20,30,LINE.length].map(n=>LINE.slice(0,n));

test('Switch 上的 Unity setter 流按 Unity 处理：打字机逐步设置的一句只进阅读层一次，是完整的那句',t=>{
 const r=rig(t);
 for(const s of STEPS)r.set('<line-height=2em>'+s);
 r.wait(4000);
 assert.deepEqual(r.lines(),[LINE],'one line, typed out; no half line in the reader');
});

test('没有 Unity 名字的模拟器流照旧：表里的作品不受影响',t=>{
 const r=rig(t);
 for(const s of STEPS)r.set(s,'01007FF023A0E000',3000);
 assert.equal(r.lines().at(-1),LINE);
 assert.ok(r.lines().length>1,'a table row\'s stream is delivered as it comes, as before');
});

/* 薄桜鬼異聞 ベレジンスキーの魔女（薄樱鬼异闻 贝雷津斯基的魔女）1.0.0 on Eden: what TMPro.TMP_Text.set_text (84B59470) got for the
   prologue's text box, read at a breakpoint in its prologue (2026-12-18): the game's ruby laid out as <voffset><size=55%>, one
   <color> per glyph, <line-height>. The reader gets the line the player reads. */
const TMP=[
 ['<line-height=2em><color=#db6464>帝</color><color=#db6464>国</color>の西部に位置している、\nベレジンスキー<color=#db6464>辺</color><color=#db6464>境</color><color=#db6464>伯</color>領。','帝国の西部に位置している、\nベレジンスキー辺境伯領。'],
 ['<line-height=2em>ほとんどが平地であるこの領の中央には、\n昼でもなお光を通さないような深い森がある。','ほとんどが平地であるこの領の中央には、\n昼でもなお光を通さないような深い森がある。'],
 ['<line-height=2em>闇の中に佇む荘厳<space=-2.08em><voffset=1.00em><size=55%>そうごん</size></voffset><space=-0.06000006em>な館は、\nどこかの国の宮殿と言われても\n違和感がないほど豪奢<space=-2.08em><voffset=1.00em><size=55%>ごうしゃ</size></voffset><space=-0.06000006em>な造り。','闇の中に佇む荘厳な館は、\nどこかの国の宮殿と言われても\n違和感がないほど豪奢な造り。'],
];
test('薄桜鬼異聞：TMP_Text.set_text 收到的展开副本（逐字上色、<voffset> 注音）进阅读层时是玩家读到的那句',t=>{
 const r=rig(t);
 for(const [raw] of TMP){r.set(raw,NAME,3000);}
 r.wait(4000);
 const got=r.lines().map(s=>s.replace(/\n/g,''));
 for(const [,want] of TMP)assert.ok(got.includes(want.replace(/\n/g,'')),'missing: '+want);
 assert.ok(!got.some(l=>/[<>]|そうごん|ごうしゃ/.test(l)),'no markup and no ruby text in the line');
});

/* 薄桜鬼異聞 1.0.0 on Eden, its first choice (2026-12-18): the line stays in the box, each button is another context of the same
   TMP_Text.set_text hook. The reader dropped every side line of the dialogue's hook (the 沙耶の唄 rule), so the options never
   reached the choice detector. */
const BEFORE='<line-height=2em>ふむ、と考え込むマインスターさんに、\n私は――。';
test('薄桜鬼異聞：第一个选项的两个按钮和台词同一个 setter，也被认成选项',t=>{
 const r=rig(t);
 r.set(BEFORE,NAME,3000);r.wait(4000);
 r.aux('館の１階を案内してもらう');r.aux('館の２階を案内してもらう');r.wait(600);
 assert.deepEqual(r.options(),['館の１階を案内してもらう','館の２階を案内してもらう']);
 assert.deepEqual(r.asked.at(-1),['館の１階を案内してもらう','館の２階を案内してもらう'],'the choice reader is asked to place them');
});

test('同样条件下菜单、界面上的零散文字不当选项：名字牌、按钮字、和台词重复的一句',t=>{
 const r=rig(t);
 r.set(BEFORE,NAME,3000);r.wait(4000);
 r.aux('サラ');r.wait(2000);r.aux('Back log');r.wait(2000);r.aux('Menu');r.wait(2000);
 r.aux('ふむ、と考え込むマインスターさんに、私は――。');r.wait(2000);r.aux('12');r.wait(600);
 assert.equal(r.options(),null,'no two option-like lines in one burst: nothing to place');
 assert.ok(r.asked.every(o=>o===null),'a request finds too few: nothing is placed');
});

test('沙耶の唄 那条规则照旧：PC 游戏和表里作品的流，同一钩子的旁支文字不进选项',t=>{
 for(const [name,code] of [['NitroPlus','HS-14@0:nitroplus.exe'],['01007FF023A0E000','EXBQXN1@84B59470:JIT:YUZU'],['TMP_Text','EXHMXF2@Unity.TextMeshPro:TMPro:TMP_Text:set_text:1:JIT:UNITY']]){
  const r=rig(t);
  r.h.source({text:'「まだ……終わってない」',sourceCode:code,sourceName:name},'game.exe');r.wait(4000);
  r.aux('館の１階を案内してもらう',name);r.aux('館の２階を案内してもらう',name);r.wait(600);
  assert.equal(r.options(),null,name);assert.ok(r.asked.every(o=>o===null),name);
  t.mock.timers.reset();
 }
});

test('Unity 流的认法：只认原生钩子起的 Unity:<类>.<方法> 名字',()=>{
 assert.equal(unityStream('Unity:TMP_Text.set_text','EXBQXN1@84B59470:JIT:YUZU'),true);
 assert.equal(unityStream('Unity:UILabel.set_text','HQXN1@80001000:JIT:YUZU'),true);
 assert.equal(unityStream('01007FF023A0E000','EXBQXN1@84B59470:JIT:YUZU'),false,'a table row is named after its title');
 assert.equal(unityStream('TMP_Text','EXHMXF2@Unity.TextMeshPro:TMPro:TMP_Text:set_text:1:JIT:UNITY'),true,'PC Unity as before');
 assert.equal(unityStream('Unity:TMP_Text.set_text','HS0@0:JIT:PPSSPP'),false);
 const yuzu=read('native/megulithook/YuzuEngine.cpp');
 assert.match(yuzu,/std::string name = generic \? "Unity:" \+ setter\.klass \+ "\." \+ setter\.name : ull2hex\(CurrentTitle\(\)\);\s*NewHook\(hp, name\.c_str\(\)\);/,'the guest hook names a generic setter\'s stream so; a method the title\'s diff names keeps the title\'s name');
 assert.match(yuzu,/added \+= GuestHook\(setter, 1, false, true\);/,'the generic scan hooks its setters as generic');
});

test('setter 列表只有一份：PC 的 Unity 钩子和 Switch 客体扫描都读 UnityTextSetters.h',()=>{
 const pc=read('native/megulithook/UnityEngine.cpp'),guest=read('native/megulithook/GuestIl2cpp.h'),list=read('native/megulithook/UnityTextSetters.h');
 assert.match(pc,/#include "UnityTextSetters\.h"/);assert.match(pc,/for \(const auto &r : UnityTextSetters::Rows\)/);
 assert.doesNotMatch(pc,/\{"Unity\.TextMeshPro", "TMPro", "TMP_Text", "set_text"/,'no second copy of the rows in the PC hook');
 assert.match(guest,/#include "UnityTextSetters\.h"/);assert.match(guest,/UnityTextSetters::Guest\(/);
 assert.doesNotMatch(guest,/klass == "TMP_Text"/,'no list of its own in the guest scan');
 for(const row of ['"TMPro", "TMP_Text", "set_text"','"TMPro", "TextMeshProUGUI", "SetText"','"UnityEngine.UI", "Text", "set_text"','"UGUI", "", "UILabel", "set_text"'])
  assert.ok(list.includes(row),row);
 for(const f of ['build-x86.cmd','build-x64.cmd'])assert.match(read('native/megulithook/'+f),/UnityTextSetters\.h[^\n]*engines\\unity\\/,f+' copies the list next to the PC Unity engine');
 assert.match(read('native/megulithook/build-x64.cmd'),/\(GuestIl2cpp\.h UnityTextSetters\.h\)[^\n]*emulators\\/,'and next to the emulator engine');
});

/* Substitute verification (docs/dev-rules.md): the scanner is C++ inside the emulator. It scans when the game has new code (a JIT
   block on a page of the module no block was on), waits with no timeout otherwise, and has no time limit that gives up on a
   setter loaded late; CI compiles megulithook. */
test('客体扫描按新代码页触发：没有新内容不扫，也没有到点就停的上限',()=>{
 const y=read('native/megulithook/YuzuEngine.cpp');
 const scanner=y.slice(y.indexOf('DWORD WINAPI GuestScanner'),y.indexOf('void GuestEngineStart'));
 assert.match(scanner,/WaitForSingleObject\(guestWake, INFINITE\)/,'a pass waits for new code');
 assert.doesNotMatch(scanner,/600000|120000|quietMs|round >= 6/,'no cap that stops looking');
 assert.match(y,/GuestEngineStart\(em_address, entrypoint\); \/\* MeguLit \*\/\s*GuestEngineNote\(em_address\);/,'every registered block is noted');
 assert.match(y,/bool fresh = !\(guestPages\[page >> 6\]\.fetch_or\(bit\) & bit\);\s*if \(guestWanting \|\| \(fresh && GuestEngineWanted\(\)\)\)\s*SetEvent\(guestWake\);/,'for the generic setters only a page seen for the first time wakes it');
});

/* ときめきメモリアル Girl's Side 4th Heart 1.0.0 on Eden (2026-12-18): every generic setter stream read 「䀀肙\u0011」. A read-only stream
   (write-back off, the default) went the plain way, GuestPointer, which read the argument from the object's start: the String's
   class pointer. A found setter's text starts at +0x14 (LengthAt +0x10). Substitute verification: C++ inside the emulator. */
test('只读流读通用 setter 的字符串时从字符处读，不把 String 对象头当文字',()=>{
 const y=read('native/megulithook/YuzuEngine.cpp');
 const fn=y.slice(y.search(/uintptr_t GuestPointer\(hook_context \*context, HookParam \*hp\)\r?\n/),y.indexOf('bool RowOfRunningTitle(const emfuncinfo &op);'));
 assert.match(fn,/int setter = SetterArg\(hp->emu_addr\);\s*if \(setter >= 0\)\s*return YUZU::emu_arg\(context\)\[setter\] \+ MeguLitYuzu::CharsAt;/);
 assert.ok(fn.indexOf('SetterArg')<fn.indexOf('hp->padding'),'before the table rows\' own reading');
});
