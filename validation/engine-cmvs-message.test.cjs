// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 (owner: 「我不希望看到任何游戏原文在对话框，只希望看到我们 MeguLit 的」). CMVS (Purple software): the dialogue stream's
   write-back blanked the line and nothing else, so with the line hidden the game still drew the speaker's name beside it and
   every option of a choice. The name row is another script command into the same message window (0x2154), a choice label is a
   row on a script text object (0x210b); both reach the same two text functions as the line.

   1. The command roles (tools/engine-sigs/cmvs-message.cjs, mirror of native/megulithook/CmvsMessageSig.h) on the real bytes of
      one cmvs32.exe: which call of a text function is the line, the name row, a text object row.
   2. The replay: the game's diff switches draw.cmvsMessage on, the control file tells the hook, and what the hook says
      (native/megulithook/CmvsMessage.h: ToMe_ENGINE_TEXT) goes through the real HookNative reader and the real placement to what
      the reader is told to draw. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {PassThrough}=require('node:stream'),{EventEmitter}=require('node:events');
const M=require('../tools/engine-sigs/cmvs-message.cjs'),fx=require('./fixtures/engine-sigs/cmvs-message.json');
const {HookNative}=require('../core/hook-native.cjs'),{OverlayPlacement}=require('../core/overlay-placement.cjs');
const Profiles=require('../core/profiles/index.cjs'),D=require('../core/profiles/domains.cjs'),ED=require('../core/engine-draw.cjs'),Rows=require('../core/engine-text-rows.cjs');
const root=path.join(__dirname,'..'),R=M.ROLE;

function image(){const b=Buffer.alloc(fx.imageSize);for(const k of fx.blocks)Buffer.from(k.hex,'hex').copy(b,k.rva);return b;}
const build=(b,size=fx.imageSize)=>M.build(b.subarray(0,size),fx.imageBase,fx.code[0],Math.min(fx.code[1],size),fx.typed,fx.immediate);
const entry=command=>fx.table+(command-0x2000)*4;
const roles=r=>r.sites.map(s=>[s.ret,s.draw,s.role,s.index]);

test('command roles: the line, the name row and the text object rows of ハピメア are told apart by the command that draws them',()=>{
 const r=build(image());
 assert.equal(r.ok,true);assert.equal(r.table,fx.table);assert.equal(r.count,fx.count);
 assert.deepEqual(roles(r),fx.sites.map(s=>[s.ret,s.draw,s.role,s.index]));
 const by=role=>r.sites.filter(s=>s.role===role);
 assert.deepEqual(by(R.body).map(s=>[s.draw,s.commands]),[[0,[0x2152,0x215c]]],'the line: the typed draw, through the message window');
 assert.deepEqual(by(R.name).map(s=>[s.draw,s.commands]),[[1,[0x2154]]],'the name row: drawn at once into the message window, by 0x2154 alone');
 assert.deepEqual(by(R.object).map(s=>[s.draw,s.commands,s.index]),[[0,[0x210a],7],[1,[0x210b],7]],'script text objects: typed and at once, the object index in edi');
 assert.deepEqual(by(R.other).map(s=>s.commands),[[0x2157,0x2159]],'other message commands (the settings page\'s sample) are neither');
});

test('command roles follow the command numbers; a build that does not fit is left alone',()=>{
 const base=image(),word=(b,at)=>b.readUInt32LE(at);
 { const b=Buffer.from(base);b.writeUInt32LE(word(base,entry(0x2154)),entry(0x2152));b.writeUInt32LE(word(base,entry(0x2152)),entry(0x2154));const r=build(b);
   assert.equal(r.ok,false,'0x2152 and 0x2154 exchanged: no known build');
   assert.ok(r.sites.some(s=>s.role===R.body&&s.draw===1));assert.equal(r.sites.some(s=>s.role===R.name),false,'a wrapper another message command shares is never a name row'); }
 for(const command of [0x2152,0x2154]){const b=Buffer.from(base);b.writeUInt32LE(word(base,entry(0x2153)),entry(command));assert.equal(build(b).ok,false,'0x'+command.toString(16)+' reaches no text function');}
 { const b=Buffer.from(base);b.writeUInt32LE(word(base,entry(0x2154)),entry(0x2153));const r=build(b);assert.equal(r.ok,false);assert.equal(r.sites.some(s=>s.role===R.name),false,'0x2154\'s handler shared with another command'); }
 { const b=Buffer.from(base);b.writeUInt32LE(word(base,entry(0x2153)),entry(0x210b));const r=build(b);assert.equal(r.ok,true);assert.equal(r.sites.filter(s=>s.role===R.object).length,1,'the message roles do not depend on the text objects'); }
 { const b=Buffer.from(base);for(let p=fx.code[0];p+4<fx.code[1];p++)if(b[p]===0x0f&&b[p+1]===0xb7&&b[p+2]===0x45&&b[p+3]===0x08)b[p+3]=0x0c;assert.deepEqual(build(b),{ok:false,why:'dispatcher'}); }
 assert.equal(build(base,fx.table+64).ok,false,'a table outside the image');
 assert.deepEqual(M.build(Buffer.alloc(0x2000),0x400000,0x1000,0x2000,0x1100,0x1200),{ok:false,why:'dispatcher'},'no CMVS code at all');
});

const sample=process.env.MEGULIT_CMVS_MESSAGE_SAMPLE||'H:/MeguLit-Copies/cmvs-hapymaher/cmvs32.exe';
test('the original cmvs32.exe: the fixture is its bytes, and the whole file gives the same roles',{skip:!fs.existsSync(sample)&&'sample absent on this machine'},()=>{
 const raw=fs.readFileSync(sample);assert.equal(crypto.createHash('sha256').update(raw).digest('hex'),fx.sha256);assert.equal(raw.length,fx.fileBytes);
 const m=M.mapped(sample),table=fx.blocks.find(b=>b.rva===fx.table);
 for(const b of fx.blocks)if(b!==table)assert.equal(m.image.subarray(b.rva,b.rva+b.hex.length/2).toString('hex'),b.hex,'block '+b.rva.toString(16));
 const kept=require('../tools/engine-sigs/cmvs-message-fixture.cjs').KEEP,t=Buffer.from(table.hex,'hex');
 for(let i=0;i<fx.count;i++)assert.equal(t.readUInt32LE(i*4),kept.includes(0x2000+i)?m.image.readUInt32LE(fx.table+i*4):0,'table entry '+i);
 const r=M.scanFile(sample);assert.equal(r.ok,true);assert.equal(r.typed,fx.typed);assert.equal(r.immediate,fx.immediate);
 assert.deepEqual(r.sites.map(s=>[s.ret,s.draw,s.role,s.index,s.commands]),fx.sites.map(s=>[s.ret,s.draw,s.role,s.index,s.commands]),'every command of the full table, not only the kept ones');
});

test('other engines\' programs have no CMVS command roles',()=>{
 let inspected=0;
 for(const f of require('./fixtures/engine-sigs/draw-sites-files.json')){
  if(!fs.existsSync(f.path)||f.id==='cmvs')continue;
  let r;try{r=M.scanFile(f.path);}catch{continue;}/* a 64-bit or packed file is no cmvs32.exe */
  assert.equal(r.ok,false,f.path);inspected++;
 }
 console.log('# unrelated engine binaries inspected: '+inspected);
});

test('the diff keys: off in the kernel, data in the hook\'s grammar, and one more token on the control file\'s first line',()=>{
 const base=Profiles.profileFor({});
 assert.equal(base.draw.cmvsMessage,false);assert.equal(base.draw.cmvsChoiceText,null);
 assert.deepEqual(D.clean({draw:{cmvsMessage:true,cmvsChoiceText:1}}),{value:{draw:{cmvsMessage:true,cmvsChoiceText:1}},rejected:[]});
 for(const bad of [{cmvsMessage:'true'},{cmvsChoiceText:12},{cmvsChoiceText:-1},{cmvsChoiceText:1.5},{cmvsChoiceText:'1'}])assert.deepEqual(D.clean({draw:bad}).rejected,['draw.'+Object.keys(bad)[0]],JSON.stringify(bad));
 assert.equal('cmvsMessage' in ED.settings(base),false,'off: the settings as before');
 assert.doesNotMatch(ED.krkrControlText(ED.settings(base),new Map()),/cmvs/);
 const on=ED.settings({...base,draw:{...base.draw,cmvsMessage:true,cmvsChoiceText:1}});
 assert.match(ED.krkrControlText(on,new Map()),/^#cfg roles=0 embed=0 zh=1 cmvsMessage=1 cmvsChoiceText=1\r\n/,'nothing else is granted');
 assert.match(ED.krkrControlText(ED.settings({...base,draw:{...base.draw,cmvsMessage:true}}),new Map()),/^#cfg roles=0 embed=0 zh=1 cmvsMessage=1\r\n/,'the name row alone');
 assert.doesNotMatch(ED.krkrControlText(ED.settings({...base,draw:{...base.draw,cmvsChoiceText:1}}),new Map()),/cmvs/,'a text object without the switch asks for nothing');
 const written=[];const d=new ED.EngineDraw({profile:{...base,draw:{...base.draw,cmvsMessage:true}},transport:{write:c=>written.push(c),stop(){}}});
 assert.equal(d.active,true,'the switch alone keeps the control file');assert.equal(written[0].cmvsMessage,true);assert.equal(written[0].roles,false);assert.equal(written[0].embed,undefined);
});

test('only ハピメア\'s diff switches it on; the engine layer and every other seed leave the kernel',()=>{
 const seed=JSON.parse(fs.readFileSync(path.join(root,'The Seed/cmvs/hapymaher/game.json'),'utf8'));
 assert.equal(seed.settings.draw.cmvsMessage,true);assert.equal(seed.settings.draw.cmvsChoiceText,1);
 assert.deepEqual(D.clean({draw:{cmvsMessage:seed.settings.draw.cmvsMessage,cmvsChoiceText:seed.settings.draw.cmvsChoiceText}}).rejected,[]);
 assert.equal(Profiles.profileFor({engine:'cmvs'}).draw.cmvsMessage,false,'the engine layer');
 const others=[];(function walk(dir){for(const f of fs.readdirSync(dir,{withFileTypes:true})){const p=path.join(dir,f.name);if(f.isDirectory())walk(p);else if(f.name.endsWith('.json')&&/"cmvsMessage"\s*:\s*true/.test(fs.readFileSync(p,'utf8')))others.push(path.relative(root,p).replaceAll('\\','/'));}})(path.join(root,'The Seed'));
 assert.deepEqual(others,['The Seed/cmvs/hapymaher/game.json']);
});

test('cmvs32.exe is every CMVS game\'s program: it names no game, so ハピメア gets its own diff and an unknown work gets none',()=>{
 /* as services/reader.cjs applyGameProfile asks: the library title, the program, the detected engine. cmvs32.exe counted as a
    distinctive name, so the first seed that lists it (another work's) tied with the title match and won */
 const ask=(title,exe='cmvs32.exe')=>Profiles.profileFor({engine:'cmvs',exe:'X:/games/somewhere/'+exe,title,folder:'X:/games/somewhere'});
 for(const exe of ['cmvs32.exe','cmvs64.exe']){const p=ask('ハピメア',exe);assert.equal(p.gameKey,'hapymaher',exe);assert.equal(p.draw.cmvsMessage,true);assert.equal(p.draw.cmvsChoiceText,1);}
 assert.equal(ask('アマツツミ').gameKey,'amatsutsumi','a work is still found by its title');assert.equal(ask('アマツツミ').draw.cmvsMessage,false);
 const unknown=ask('まだ適配していない作品');assert.match(unknown.gameKey,/^auto-/,'no seed of another work');assert.equal(unknown.draw.cmvsMessage,false);
 assert.ok(['cmvs32.exe','cmvs64.exe','cmvs.exe'].every(n=>Profiles.GENERIC_EXE.has(n)));
});

/* ---- the replay ---------------------------------------------------------------------------------------------------------- */
const T='ToMe_ENGINE_TEXT engine=cmvs ';
const NAME=T+'ev=text role=name id=1 x=258 y=578 size=28 canvas=1280x720 hidden=1 text=咲';
const tmp=p=>fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),p));
async function rig(t,{client=[1280,720]}={}){
 const out=new PassThrough(),child=Object.assign(new EventEmitter(),{stdout:out,stdin:{write:()=>true,on(){}},kill(){}});
 const native=tmp('n-'),hook=tmp('h-'),logs=tmp('l-'),folder=tmp('cmvs-game-');t.after(()=>{for(const d of [native,hook,logs,folder])fs.rmSync(d,{recursive:true,force:true});});
 fs.writeFileSync(path.join(native,'HookBridge.exe'),'');for(const n of ['LunaHost64.dll','LunaHook32.dll','LunaHook64.dll'])fs.writeFileSync(path.join(hook,n),'');
 const sent=[];let placement;
 const h=new HookNative({native,hook,logs},e=>{if(e.type==='hookGlyphExtra')placement.extras(h.state.hookGlyphExtras);},()=>child,()=>100000);
 clearInterval(h.timer);t.after(()=>clearInterval(h.timer));
 h.start({pid:process.pid,hwnd:'1',name:'cmvs32.exe',started:'1234567890123'});h.process=child;h.send=()=>{};h.trace=()=>{};
 h.profile=Profiles.profileFor({engine:'cmvs'});h.profileInput={folder};
 placement=new OverlayPlacement({send:m=>sent.push(m)});
 placement.configure({},{bound:true,clientWidth:client[0],clientHeight:client[1]});
 const say=async(...lines)=>{for(const line of lines)out.write(JSON.stringify({type:'hookEngineText',line})+'\n');for(let i=0;i<3;i++)await new Promise(r=>setImmediate(r));};
 const drawn=()=>sent.filter(m=>m.type==='textPlaceExtra').at(-1)?.items||[];
 const choices=()=>sent.filter(m=>m.type==='placeChoiceBoxes').at(-1)?.items||[];
 return {h,say,drawn,choices,sent};
}
const round=r=>r.map(v=>Math.round(v));

test('replay: the name the engine was handed blanks for is drawn by the reader beside the line, at the game\'s scale',async t=>{
 const r=await rig(t,{client:[1920,1080]});
 await r.say(NAME);
 const items=r.drawn();
 assert.equal(items.length,1);assert.equal(items[0].kind,'n');assert.equal(items[0].text,'咲');
 assert.deepEqual(items[0].rects.map(round),[[387,867,42,42]],'the row\'s place on the 1280x720 canvas, x1.5');
 assert.deepEqual(r.choices(),[],'a name is no option');
});

test('replay: several lines in a row: each speaker replaces the last, a line without a name row takes the name away',async t=>{
 const r=await rig(t);
 await r.say(NAME);assert.deepEqual(r.drawn().map(i=>i.text),['咲']);
 await r.say(T+'ev=text role=name id=1 x=230 y=578 size=28 canvas=1280x720 hidden=1 text=有栖');
 assert.deepEqual(r.drawn().map(i=>[i.text,round(i.rects[0])]),[['有栖',[230,578,28,28]]],'never two names');
 await r.say(T+'ev=gone id=1');assert.deepEqual(r.drawn(),[],'narration: no name left on the page');
 await r.say(T+'ev=gone id=1');assert.deepEqual(r.drawn(),[],'said twice: still nothing');
 await r.say(NAME);assert.deepEqual(r.drawn().map(i=>i.text),['咲']);
});

test('replay: the options of a choice are drawn on their labels and given to the choice overlay; the next line takes them away',async t=>{
 const r=await rig(t);
 await r.say(NAME,T+'ev=text role=choice id=100 x=584 y=240 size=28 canvas=1280x720 hidden=1 text=我慢する',T+'ev=text role=choice id=101 x=556 y=312 size=28 canvas=1280x720 hidden=1 text=我慢出来ない');
 assert.deepEqual(r.drawn().map(i=>[i.kind,i.text]),[['n','咲'],['o','我慢する'],['o','我慢出来ない']]);
 assert.deepEqual(round(r.drawn()[1].rects[0]),[584,240,28,28]);assert.equal(r.drawn()[2].rects.length,6,'one box per character');
 assert.deepEqual(r.choices().map(c=>c.text),['我慢する','我慢出来ない']);
 await r.say(T+'ev=gone id=100',T+'ev=gone id=101');
 assert.deepEqual(r.drawn().map(i=>i.text),['咲']);assert.deepEqual(r.choices(),[]);
});

test('replay: a row the game drew itself (the hide is off, a skip) is never drawn a second time, and takes back one that was',async t=>{
 const r=await rig(t);
 await r.say(T+'ev=text role=name id=1 x=258 y=578 size=28 canvas=1280x720 hidden=0 text=咲');assert.deepEqual(r.drawn(),[]);
 await r.say(NAME);assert.equal(r.drawn().length,1);
 await r.say(T+'ev=text role=name id=1 x=258 y=578 size=28 canvas=1280x720 hidden=0 text=咲');assert.deepEqual(r.drawn(),[],'the game shows this one');
});

test('replay: a row without the game\'s canvas is not placed; a damaged line is not a row; another process leaves no row',async t=>{
 const r=await rig(t);
 await r.say(T+'ev=text role=name id=1 x=258 y=578 size=28 hidden=1 text=咲',T+'ev=text role=name id=1 x=258 y=578 size=28 canvas=12x7 hidden=1 text=咲');
 assert.deepEqual(r.drawn(),[],'no canvas, or one that is no screen');
 await r.say(T+'ev=text role=line id=1 x=1 y=1 size=28 canvas=1280x720 hidden=1 text=a',T+'ev=text role=name id=1 x=1 y=1 size=28 canvas=1280x720 hidden=2 text=a',T+'ev=text role=name id=1 x=1 y=1 size=28 canvas=1280x720 hidden=1 text=',
  'ToMe_ENGINE_TEXT engine=cmvs commands found table=6b030 count=928 body=1 name=1 object=2 canvas=1280x720','ToMe_ENGINE_TEXT engine=cmvs on choiceText=1',T+'ev=text role=name id=1 x=1 y=1 size=28 canvas=1280x720 hidden=1 text='+'あ'.repeat(201));
 assert.deepEqual(r.drawn(),[]);
 await r.say(NAME);assert.equal(r.drawn().length,1);
 Rows.reset(r.h);for(let i=0;i<3;i++)await new Promise(s=>setImmediate(s));
 assert.deepEqual(r.drawn(),[],'reset: the next game does not start under this name');
 assert.deepEqual(Rows.parse(NAME),{engine:'cmvs',ev:'text',role:'name',id:'1',x:258,y:578,size:28,canvas:[1280,720],hidden:true,text:'咲'});
});

test('the hook side: off unless the control file asks, the two text functions keep upstream\'s text, and the build lists the files',()=>{
 const hook=fs.readFileSync(path.join(root,'native/megulithook/CmvsMessage.h'),'utf8'),engine=fs.readFileSync(path.join(root,'native/megulithook/CMVS.cpp'),'utf8');
 assert.match(hook,/if \(!InterlockedCompareExchange\(&Ready, 0, 0\) \|\| \(!messages && !mode && !LogOpen\) \|\| !\*text\)\s+return;/,'off: the text is sent as upstream sends it and nothing else happens');
 assert.match(hook,/buffer->from\(text\);\s+const LONG mode = InterlockedCompareExchange\(&LogMode, 0, 0\);\s+const bool messages = InterlockedCompareExchange\(&On, 0, 0\) != 0;\s+if \(!InterlockedCompareExchange\(&Ready/,'the host receives the original text whatever the engine is handed');
 assert.match(hook,/bool hidden = object == BodyObject && HideRequested\(\) && Hand\(context, text\);/,'a name row is blanked only in the window whose line is being hidden');
 assert.match(hook,/if \(!ok \|\| !canvas\)\s+return;\s+const CmvsMessageSig::View view\{[^}]+\};[\s\S]*?InterlockedExchange\(&Ready, 1\);/,'an unrecognised build, or a game whose canvas is not known, never arms');
 assert.match(hook,/on = flags == 1;/,'exactly one cmvsMessage=1 token');
 /* the user's 名字牌也换成 MeguLit 的字 (core/name-plate.cjs): the name row is blanked and said only while the control file has
    the line #names; without it the engine draws its own name (selftest/cmvsmessage-off.cpp runs both) */
 assert.match(hook,/\*split = Engine::NameRole;\s+\/\/[^\n]*\n\s+if \(!InterlockedCompareExchange\(&Names, 0, 0\)\)\s+\{[^}]*return;\s+\}\s+bool hidden/,'no #names: the name row is the engine\'s');
 assert.match(hook,/!strcmp\(other, "#names"\)/);
 assert.match(fs.readFileSync(path.join(root,'native/megulithook/selftest/cmvsmessage-off.cpp'),'utf8'),/no #names: the name row's bytes reach the engine unchanged/);
 assert.match(engine,/hp\.text_fun = CmvsMessage::Text;/);assert.match(engine,/CmvsMessage::Arm\(TextFunction\[0\], TextFunction\[1\]\);/);
 assert.match(fs.readFileSync(path.join(root,'native/megulithook/build-x86.cmd'),'utf8'),/for %%F in \(CMVS\.cpp CmvsMessage\.h CmvsMessageSig\.h CmvsLog\.h\) do copy /);
 assert.match(fs.readFileSync(path.join(root,'native/megulithook/selftest/run-cmvs.cmd'),'utf8'),/cmvsmessage\.cpp/);
 /* off: the two EmbedCMVS hooks read exactly what upstream's USING_STRING read did (selftest/cmvsmessage-off.cpp runs CmvsMessage::Text against it) */
 assert.match(fs.readFileSync(path.join(root,'native/megulithook/selftest/run-cmvs.cmd'),'utf8'),/cmvsmessage-off\.cpp[\s\S]*off32\.exe" \|\| exit \/b 1/);
 assert.match(hook,/static void Text\(hook_context \*context, HookParam \*hp, TextBuffer \*buffer, uintptr_t \*split\)\s+\{\s+auto text = \(const char \*\)context->stack\[1\];\s+if \(!text\)\s+return;\s+buffer->from\(text\);/,'the text is read before anything else, as upstream reads arg1');
 const bridge=fs.readFileSync(path.join(root,'native/HookBridge.cs'),'utf8');assert.match(bridge,/StartsWith\("ToMe_ENGINE_TEXT engine=",StringComparison\.Ordinal\)&&s\.IndexOf\(" ev=",StringComparison\.Ordinal\)>0\)return s\.Length<=400\?new\{type="hookEngineText",line=s\}:null;/);
});
