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

function replay(input={}){
 let clock=1000;const out=[];const h=Object.create(HookNative.prototype);
 Object.assign(h,{profile:P.profileFor({exe:'eden.exe',engine:'yuzu',...input}),preferences:{},state:{hookSequence:0},now:()=>clock,trace(){},
  clearChoices(){},emit(){},palFlush(){},artCandidate(){},textEffectsFrame(){},recoverPageAside(){return false;},requestChoices(){},
  notify(p){h.state={...h.state,...p};out.push(p);}});
 /* the name box is drawn in the same frame as the text box, just before it; the player reads each line for a few seconds */
 CALLS.forEach(([box,text],i)=>{
  clock+=CALLS[i-1]?.[0]==='n'?2:3000;
  if(box==='n')h.auxText({sourceName:TITLE,sourceCode:CODE,role:0,text});
  else h.source({text,sourceCode:CODE,sourceName:TITLE});
 });
 return out.filter(p=>typeof p.hookSource==='string').map(p=>({text:p.hookSource,speaker:p.hookSpeaker||'',ruby:p.hookSourceRuby||[],colors:p.hookSourceColors||[]}));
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

test('薄桜鬼異聞：字典词的红字（<color=#db6464>）作为阅读层颜色带到原句的同一个词上，内嵌和遮盖都用这一份；别的 Switch 游戏不取颜色',()=>{
 /* live 2026-12-18 (Eden, hidden desktop): the hook's string for this line was exactly the CALLS entry, the red word in TextMeshPro <color> */
 const lines=replay({title:'薄桜鬼異聞 ベレジンスキーの魔女'}),colored=lines.filter(l=>l.colors.length);
 const words=l=>l.colors.map(c=>[l.text.slice(c.start,c.end),c.color]);
 const rosary=lines.find(l=>l.text==='去っていく馬車を見送りながら、\n懐のロザリオを握り締める。');
 assert.ok(rosary,'the line reaches the reader without markup');
 assert.deepEqual(words(rosary),[['ロザリオ','#db6464']],'ロザリオ is red, nothing else on the line is');
 const tagged=CALLS.filter(c=>c[0]==='t'&&/<color=/.test(c[1])).length;
 assert.equal(colored.length,tagged,'every line the game colours, and only those, carries colours');
 for(const l of colored)for(const [word,color] of words(l))assert.ok(word&&color==='#db6464'&&!/[<>]/.test(word),JSON.stringify(l.text));
 assert.ok(lines.filter(l=>!l.colors.length).every(l=>!CALLS.some(c=>c[1].includes('<color=')&&c[1].replace(/<[^>]*>/g,'')===l.text)));
 /* the kernel default and other Switch titles keep the plain line (source.inlineColors is this title's own diff) */
 assert.ok(replay().every(l=>!l.colors.length),'without the diff no colours');
 assert.equal(P.get(P.profileFor({exe:'eden.exe',engine:'yuzu'}),'source.inlineColors'),false);
 assert.equal(P.get(P.profileFor({exe:'eden.exe',engine:'yuzu',title:'薄桜鬼異聞 ベレジンスキーの魔女'}),'source.inlineColors'),true);
});

test('薄桜鬼異聞：名字框是单独的流，第二次出现起成为说话人，旁白不带名字',()=>{
 const lines=replay(),who=re=>lines.filter(l=>re.test(l.text)).map(l=>l.speaker);
 assert.deepEqual(who(/^「(ええ|天に|どうか我が身|ここが)/),['サラ','サラ','サラ','サラ']);
 assert.deepEqual(who(/^「…………」$/),[''],'first sighting: not yet a known name');
 assert.ok(lines.filter(l=>!/^「/.test(l.text)).every(l=>!l.speaker),'narration has no speaker');
});

test('薄桜鬼異聞：方法名写在本作的差分里，经控制文件交给钩子；别的游戏和全局默认不挂任何作品自己的方法',()=>{
 const P=require('../core/profiles/index.cjs'),ED=require('../core/engine-draw.cjs');
 const control=input=>ED.krkrControlText(ED.settings(P.profileFor({exe:'eden.exe',engine:'yuzu',...input})));
 const line='#yuzumethod 01007FF023A0E000:App.TMPRuby.SetTextAndExpandRuby@1/center';
 /* the library row of an Eden game carries the name from the emulator's window title; a row linked to VNDB carries v56767 */
 for(const input of [{title:'薄桜鬼異聞 ベレジンスキーの魔女'},{vndb:'v56767'}])
  assert.ok(control(input).split('\r\n').includes(line),'the title\'s own method (x1 holds the System.String, x0 is the TextMeshPro component whose alignment says centred) reaches the hook: '+JSON.stringify(input));
 assert.ok(!control({title:'ピオフィオーレの晩鐘 -ricordo-'}).includes('#yuzumethod'),'another Switch game hooks no method of this title');
 assert.ok(!control({}).includes('#yuzumethod'),'the kernel default names no method');
 assert.deepEqual(P.get(P.profileFor({exe:'eden.exe',engine:'yuzu'}),'draw.yuzuGuestMethods',null),[]);
 /* the shared native component holds no title, class or method of a single game: it only reads the #yuzumethod lines */
 for(const f of ['YuzuGuestText.h','YuzuEngine.cpp','GuestIl2cpp.h'])
  assert.doesNotMatch(read('native/megulithook/'+f),/TMPRuby|SetTextAndExpandRuby|0x01007FF023A0E000/,f+' names no single game');
 const engine=read('native/megulithook/YuzuEngine.cpp');
 assert.match(engine,/auto methods = GuestMethodsWanted\(CurrentTitle\(\)\);/,'each pass reads the methods the control file names');
 assert.match(engine,/if \(GuestEngineWanted\(\)\)\s*for \(auto &setter : MeguLitGuestIl2cpp::TextSetters\(/,'the generic setters only when started for them (#yuzuunity, a title the table has no row for)');
 assert.match(engine,/if \(guestWanting \|\| \(fresh && GuestEngineWanted\(\)\)\)\s*SetEvent\(guestWake\);/,'a named method is looked for until the record exists: while it is missing, every new JIT block wakes a pass');
 assert.match(engine,/GuestRead\(context, hp, buffer, split\);[\s\S]{0,900}?u'\\x1e';[\s\S]{0,200}?return;\s*\}\s*\*split = GuestBoxStream\(context, hp, component\);/,'name box and text box are separate streams (one per component; the generic setters\' own split returns before it)');
 assert.match(read('native/megulithook/selftest/yuzuguest.cpp'),/#yuzumethod: the title's one method, namespace, class, name and register, once/);
 assert.match(read('native/megulithook/selftest/guestil2cpp.cpp'),/App\.TMPRuby\.SetTextAndExpandRuby and nothing else/);
});

test('薄桜鬼異聞：找到方法后本次启动不再重扫，注册新的 JIT 块不会再起扫描线程',()=>{
 const engine=read('native/megulithook/YuzuEngine.cpp');
 const start=engine.slice(engine.indexOf('void GuestEngineStart('),engine.indexOf('void GuestEngineReset('));
 assert.match(start,/^void GuestEngineStart\(uint32_t em_address, uintptr_t entrypoint\)\s*\{\s*if \(guestScanning\)\s*return;/,'one scanner per boot: a running one returns before anything else');
 assert.match(start,/if \(at && now - at < 2000\)\s*return;/,'the control file is read at most every 2 s while nothing is named yet');
 /* the scanner waits for an event, with no timeout and no cap (docs/engine-emulator-embed.md). Once every named method is found
    and the generic setters are off (the default), no JIT block wakes it again this boot */
 const note=engine.slice(engine.indexOf('void GuestEngineNote('),engine.indexOf('DWORD WINAPI GuestScanner'));
 assert.match(note,/if \(guestWanting \|\| \(fresh && GuestEngineWanted\(\)\)\)\s*SetEvent\(guestWake\);/,'with nothing missing and the generic scan off, nothing wakes a pass');
 assert.match(engine.slice(engine.indexOf('void GuestEngineReset(')),/^void GuestEngineReset\(\)\s*\{[\s\S]{0,400}?guestGeneration\+\+;[\s\S]{0,600}?guestWanting = false;/,'the next boot starts a scanner of its own and searches again');
 /* a pass that guest memory moved under (GuestScanGuarded's __except) has not looked at every named method, so it must not clear
    guestWanting. Live: the pass broke on the load screen right after TMP_Text.set_text was found and SetTextAndExpandRuby was
    never hooked that boot */
 const scan=engine.slice(engine.indexOf('int GuestScan(uintptr_t base)'),engine.indexOf('int GuestScanGuarded('));
 assert.match(scan,/^int GuestScan\(uintptr_t base\)\s*\{\s*auto methods = GuestMethodsWanted\(CurrentTitle\(\)\);\s*guestWanting = !methods\.empty\(\);/,'until a pass reads to its end, every named method counts as missing');
 assert.equal((scan.match(/\bguestWanting = /g)||[]).length,2,'guestWanting is set at the start and once more at the very end, never part-way');
 assert.match(scan,/guestWanting = lack;\s*return added;\s*\}\s*$/,'only a finished pass clears it');
});

test('薄桜鬼異聞：隐藏时游戏原文写空，阅读层按游戏的位置画：对话框逐格、居中句居中；不隐藏或关掉原位显示时不接管',()=>{
 const {HookNative}=require('../core/hook-native.cjs'),{OverlayPlacement}=require('../core/overlay-placement.cjs');
 const P=require('../core/profiles/index.cjs'),Y=require('../core/yuzu-placement.cjs');
 const profile=P.profileFor({exe:'eden.exe',engine:'yuzu',title:'薄桜鬼異聞 ベレジンスキーの魔女'});
 assert.equal(P.get(profile,'source.emulatorGuestWrite'),true,'the bridge may write the blanked line into the guest string');
 const title='01007FF023A0E000',prefs={hookProfile:'embed',hookHide:true,hookHideNames:true},events=[];
 const place=new OverlayPlacement({send:m=>events.push(m)});
 place.configure(prefs,{bound:true,clientWidth:1280,clientHeight:720});
 const host=Object.assign(Object.create(HookNative.prototype),{profile,preferences:prefs,state:{},now:()=>0,ownTextFn:()=>true,hidingWanted:true,
  emit(m){if(m.type==='hookCharRects')place.hook(m);}});
 assert.deepEqual(host.bridgeProfile().yuzuTitles,{[title]:'t'});
 /* live (Eden 1280x720 client, render child below the 22 px menu bar, 1.0.0): the boxes drawn over the game's own glyphs of these
    two lines matched them cell for cell */
 const view=[1280,720,0,22,1280,675],box={type:'hookGuestPlace',title,role:'t',line:true,center:false,view};
 Y.receive(host,{...box,text:'去っていく馬車を見送りながら、\n懐の<color=#db6464>ロザリオ</color>を握り締める。'});
 let line=events.at(-1);
 assert.equal(line.type,'textPlace');
 assert.equal(line.rects.length,28,'one cell per character the game draws: the colour tags are no characters');
 assert.deepEqual([line.rects[0],line.rects[14],line.rects[15],line.rects[27]],[[339,534,28,28],[726,534,28,28],[339,579,28,28],[671,579,28,28]]);
 Y.receive(host,{...box,center:true,text:'私は願っている'});
 line=events.at(-1);
 assert.deepEqual([line.rects[0],line.rects[6]],[[538,345,29,29],[713,345,29,29]],'a centred line is centred on the screen');
 assert.equal(Y.lineLayout({...box,text:'闇の中に佇む<r=そうごん>荘厳</r>な館は、'}).text,'闇の中に佇む荘厳な館は、','ruby markup: the base is drawn');
 const count=events.length;
 host.hidingWanted=false;
 Y.receive(host,{...box,text:'「…………」'});
 host.hidingWanted=true;host.profile=P.apply(profile,{draw:{yuzuTextTitles:[]}},'test');
 Y.receive(host,{...box,text:'「…………」'});
 assert.equal(events.length,count,'shown original or 原位显示 off: the reader does not take the line over');
 assert.equal(Y.measure({...box,x:0,y:0,rows:[1,0,0],text:'星'}),undefined,'the Ricordo cell protocol is not this table');
 /* the native line comes right after its centre flag; the bridge sends the place with the line's write-back. Live (1.0.0, Chapter
    Select > Prologue): the centred prologue and the dialogue box are one TextMeshPro component, x2 (isCenter) was 0 on every centred
    line, and the component's m_HorizontalAlignment was Center (2) for the prologue and Left (1) for the box: the flag is that field */
 const engine=read('native/megulithook/YuzuEngine.cpp'),bridge=read('native/HookBridge.cs');
 assert.match(engine,/uintptr_t object = context->r13 \+ component;\s*if \(center && at > 0 && MeguLitGuest::Extent\(object \+ at, 4\) >= 4\)\s*\{\s*int32_t align = \*\(int32_t \*\)\(object \+ at\);\s*Msg::Log\("MeguLit_YUZU center %d", align == 2 \|\| align == 32 \? 1 : 0\);\s*\}\s*GuestRead\(context, hp, buffer, split\);/);
 assert.match(engine,/guestAlignAt = MeguLitGuestIl2cpp::Field\(memory, "TMPro", "TMP_Text", "m_HorizontalAlignment"\);\s*lack = lack \|\| \(row\.center && guestAlignAt < 0\);/,'the field is found by name, and looked for until found');
 assert.match(bridge,/if\(a\[0\]=="center"\)\{GuestCenter=a\.Length==2&&a\[1\]=="1";return true;\}/);
 assert.match(bridge,/Emit\(new\{type="hookGuestPlace",title=GuestTitle,role="t",line=true,text=text,center=GuestCenter,view\}\)/);
 /* live: the hook came in after Eden's boot call, so LunaHook never reported the game; the bridge takes the title from the hook's
    emulator-log line, or GuestTitle stays empty and no line is ever placed */
 assert.match(engine,/Msg::Log\("MeguLit_YUZU title %016llX from the emulator log/);
 assert.match(bridge,/if\(a\[0\]=="title"&&a\.Length>=2&&[^\n]*\^\[0-9A-F\]\{16\}\$[^\n]*\{\s*bool known;lock\(Gate\)known=GuestTitle==a\[1\];\s*if\(!known\)GuestGame\(a\[1\],"",""\);\s*return true;/);
 assert.match(read('native/megulithook/selftest/yuzuguest.cpp'),/#yuzumethod: the optional \/center/);
 assert.match(read('native/megulithook/selftest/guestil2cpp.cpp'),/TMPro\.TMP_Text\.m_HorizontalAlignment lies at \+0x294/);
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

/* 2026-12-18 (Eden, hidden desktop): a load or a chapter start builds the dialogue box again. The new component was a stream the
   bridge had not switched on, so the first lines after the load showed the game's own text until the bridge followed (run7: two
   lines, then hookStreamLeft). Name box and dialogue box are set from the same call site (x30 and the two callers above it are the
   same), so the caller cannot tell them apart; what does is that the old box is destroyed (m_CachedPtr 0) and the new one has its
   size (dialogue 1200x250, name 500x80). After the fix: the rebuilt dialogue box keeps the stream, its first line is written blank
   (replaced:true, no hookStreamLeft), the name 「サラ」 still comes as a name. */
test('薄桜鬼異聞：读档或换章节后重建的对话框沿用原来的流，第一句就隐藏；名字框仍是自己的流',()=>{
 const engine=read('native/megulithook/YuzuEngine.cpp'),il2cpp=read('native/megulithook/GuestIl2cpp.h');
 assert.match(il2cpp,/class Boxes[\s\S]*if \(!gone\.alive && now\.alive && now\.width == armedBox\.width && now\.height == armedBox\.height\)\s*stream = armedStream;/,'a new box of the destroyed box\'s size keeps its stream');
 assert.match(engine,/\*split = GuestBoxStream\(context, hp, component\);[\s\S]*?GuestRead\(context, hp, buffer, split\);\s*if \(!guestPlain\)\s*GuestBoxArmed\(context, hp, component, \*split\);/,'the box written back into is remembered after each line');
 for(const [space,klass,field] of [['UnityEngine','Object','m_CachedPtr'],['TMPro','TMP_Text','m_marginWidth'],['TMPro','TMP_Text','m_marginHeight']])
  assert.ok(engine.includes(`MeguLitGuestIl2cpp::Field(memory, "${space}", "${klass}", "${field}")`),field+' is found by name');
 assert.match(engine,/guestLiveAt = guestWidthAt = guestHeightAt = -1;\s*\{\s*std::lock_guard<std::mutex> b\(guestBoxLock\);\s*guestBoxes\.clear\(\);/,'a new boot forgets the boxes');
 const selftest=read('native/megulithook/selftest/guestil2cpp.cpp');
 for(const check of ['the rebuilt name box, called first, stays a stream of its own','the rebuilt dialogue box keeps the hidden stream: its first line after the load is hidden like the ones before','a box of the same size while the dialogue box still lives is a stream of its own','without the fields (no size known) nothing takes over a stream'])
  assert.ok(selftest.includes(check),check);
});
