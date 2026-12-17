// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-18 薄桜鬼異聞 ベレジンスキーの魔女（薄樱鬼异闻 贝雷津斯基的魔女）, Switch, Eden, base 1.0.0 (01007FF023A0E000). A Unity 6
   IL2CPP game LunaHook's yuzu table does not list: the :JIT:YUZU streams it offered were garbage and the reader got no line.
   The game hands every line to its own App.TMPRuby.SetTextAndExpandRuby, once for the name box and once for the text box
   (two components, so two streams), before TextMeshPro sees an expanded copy with per-glyph colours and <voffset> ruby.
   CALLS is that method's argument, in order, read at a breakpoint in the prologue (n = name box, t = text box; calls that
   clear a box are left out). The hook finds the method by name (YuzuGuestText.h GuestMethods); this replays what it sends. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {HookNative}=require('../core/hook-native.cjs'),P=require('../core/profiles/index.cjs');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const CALLS=[["t","私は願っている"],["t","彼らの身体に流れる\n呪わしくも愛しい血の一雫が"],["t","道半ばに倒れてしまう人の\n願い叶わず敗れてしまう人の"],["t","遠い遠い――どこかの誰かの"],["t","小さな救いになりますように、と――"],["n","サラ"],["t","「…………」"],["n","御者"],["t","「……あんたを届けられるのはここまでだ。\n　どうか神のご加護があらんことを」"],["n","サラ"],["t","「ええ……ありがとうございました。\n　あなたにも神のご加護があらんことを」"],["t","去っていく馬車を見送りながら、\n懐の<color=#db6464>ロザリオ</color>を握り締める。"],["n","サラ"],["t","「天にまします、我らの主よ」"],["n","サラ"],["t","「どうか我が身を――いいえ、\n　<color=#db6464>ヴィスニュル</color>の皆をお守りください」"],["t","母が遺してくれた唯一の形見から、\nなけなしの勇気を絞り出すと――。"],["t","私は目の前の深い森の中に、\nゆっくりと足を踏み入れていく。"],["n","サラ"],["t","「ここが、<color=#db6464>ベレジンスキー辺境伯領</color>……」"],["t","<color=#db6464>帝国</color>の西部に位置している、\nベレジンスキー<color=#db6464>辺境伯</color>領。"],["t","ほとんどが平地であるこの領の中央には、\n昼でもなお光を通さないような深い森がある。"],["t","その森の奥にあると言われているのが\n領を治める<color=#db6464>領主</color>様が住むという\n――<color=#db6464>プルガトリウムの館</color>。"],["t","闇の中に佇む<r=そうごん>荘厳</r>な館は、\nどこかの国の宮殿と言われても\n違和感がないほど<r=ごうしゃ>豪奢</r>な造り。"]];
const CODE='HQX1@81ECEC40:JIT:YUZU',TITLE='01007FF023A0E000';

function replay(){
 let clock=1000;const out=[];const h=Object.create(HookNative.prototype);
 Object.assign(h,{profile:P.profileFor({exe:'eden.exe',engine:'yuzu'}),preferences:{},state:{hookSequence:0},now:()=>clock,trace(){},
  clearChoices(){},emit(){},palFlush(){},artCandidate(){},textEffectsFrame(){},recoverPageAside(){return false;},requestChoices(){},
  notify(p){h.state={...h.state,...p};out.push(p);}});
 /* the name box is drawn in the same frame as the text box, just before it; the player reads each line for a few seconds */
 CALLS.forEach(([box,text],i)=>{
  clock+=CALLS[i-1]?.[0]==='n'?2:3000;
  if(box==='n')h.auxText({sourceName:TITLE,sourceCode:CODE,role:0,text});
  else h.source({text,sourceCode:CODE,sourceName:TITLE});
 });
 return out.filter(p=>typeof p.hookSource==='string').map(p=>({text:p.hookSource,speaker:p.hookSpeaker||'',ruby:p.hookSourceRuby||[]}));
}

test('薄桜鬼異聞：每句台词按游戏原文进阅读层，字典词的颜色标签去掉，<r=读音>汉字</r> 成为注音而不是正文',()=>{
 const lines=replay();
 const plain=CALLS.filter(c=>c[0]==='t').map(c=>c[1].replace(/<\/?color[^>]*>/g,'').replace(/<r=([^>]*)>([^<]*)<\/r>/g,'$2'));
 assert.deepEqual(lines.map(l=>l.text),plain,'every text-box call is one line, in order, with nothing else in between');
 assert.ok(!lines.some(l=>/^(サラ|御者)$/.test(l.text)),'the name box never becomes a line');
 assert.ok(!lines.some(l=>/[<>]/.test(l.text)),'no markup reaches the reader');
 assert.deepEqual(lines.at(-1).ruby,[['荘厳','そうごん'],['豪奢','ごうしゃ']],'the game\'s own readings, without the = of the markup');
 assert.ok(lines.slice(0,-1).every(l=>!l.ruby.length));
});

test('薄桜鬼異聞：名字框是单独的流，第二次出现起成为说话人，旁白不带名字',()=>{
 const lines=replay(),who=re=>lines.filter(l=>re.test(l.text)).map(l=>l.speaker);
 assert.deepEqual(who(/^「(ええ|天に|どうか我が身|ここが)/),['サラ','サラ','サラ','サラ']);
 assert.deepEqual(who(/^「…………」$/),[''],'first sighting: not yet a known name');
 assert.ok(lines.filter(l=>!/^「/.test(l.text)).every(l=>!l.speaker),'narration has no speaker');
});

test('薄桜鬼異聞：钩子按类名和方法名找 SetTextAndExpandRuby，不依赖版本地址，也不用开通用 Unity 扫描',()=>{
 const table=read('native/megulithook/YuzuGuestText.h'),engine=read('native/megulithook/YuzuEngine.cpp');
 assert.match(table,/\{0x01007FF023A0E000ull, "App", "TMPRuby", "SetTextAndExpandRuby", 1\}/,'the string is x1, after `this`');
 assert.match(engine,/if \(!title \|\| !\(GuestEngineWanted\(\) \|\| MeguLitYuzu::GuestMethodTitle\(title\)\) \|\| guestScanning\.exchange\(true\)\)\s*return;/,'a listed title starts the scan by itself');
 assert.match(engine,/if \(GuestEngineWanted\(\)\)\s*for \(auto &setter : MeguLitGuestIl2cpp::TextSetters\(/,'the generic setters still need MEGULIT_GUEST_ENGINE=1');
 assert.match(engine,/if \(!missing && \(\(added < 0 && round >= 6\) \|\| !GuestEngineWanted\(\) \|\| round >= 119\)\)\s*break;/,'the listed method is looked for until the record exists');
 assert.match(engine,/\*split = YUZU::emu_arg\(context\)\.value\(0\); \/\/ `this`: each text component is its own stream/,'name box and text box are separate streams');
 assert.match(read('native/megulithook/selftest/guestil2cpp.cpp'),/App\.TMPRuby\.SetTextAndExpandRuby and nothing else/);
});

test('yuzu 只读流读到字符串本身，别的作品的表行不再挂进来',()=>{
 const engine=read('native/megulithook/YuzuEngine.cpp');
 /* live (Eden clang-pgo, 1.0.0, write-back off): the found method sent 「䷡\u0011」, the bytes of the System.String object's own
    header, because the read-only path read the argument as a zero-terminated string; the characters start at +0x14 */
 assert.match(engine,/uintptr_t GuestPointer\(hook_context \*context, HookParam \*hp\)\s*\{[\s\S]{0,400}?int setter = SetterArg\(hp->emu_addr\);\s*if \(setter >= 0\)\s*return YUZU::emu_arg\(context\)\[setter\] \+ MeguLitYuzu::CharsAt;/);
 /* live: the hook came in after the boot call, so LunaHook's check let every row of the table in; four rows of other titles
    hooked unrelated functions of this game and the bridge picked one of them (EXBVXN0@805F0340, 010055D009F78000) as the
    dialogue. The emulator log already named the title */
 assert.match(engine,/uint64_t title = CurrentTitle\(\);\s*if \(!title\)\s*return true;\s*if \(auto one = std::get_if<uint64_t>\(&em\._id\)\)\s*return \*one == title;/);
});
