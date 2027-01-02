// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-11-19 user (素晴らしき日々 BGI, 17:45): 「やっぱり……いい女には、たばこと屋上と……そしてヒラヒラ服だわね……」 is one sentence the game adds to
   its box one click at a time; the reader showed four sentences replacing each other and each its own translation piece.
   Not split by a commit: the reader never joined it (BGI sends no page reports; v1.4.16 left たばこと/屋上と to the game as
   labels). Replay of the live event order (hook-events 08:46:17-22Z, stream EmbedBGI, about 1.5 s apart) through
   HookNative.source with the game's real script and patch lines: the line grows, the next narration line is a new one, and
   every stage carries the translation of what is shown so far. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {EventEmitter}=require('node:events'),{PassThrough}=require('node:stream');
const {Matcher}=require('../services/original-text.cjs');
const {SentencePieces,joinRuns,unfinished,continues}=require('../core/sentence-pieces.cjs');
const JA=["打","か","変","　街の喧噪の中に立っている時とは打って変わって、ここはとても静かだ……。","　こんな時間にこんな場所で過ごしている人間がいたとしたら……、","　それは間違いなく、サボりか、ニートか……、私だ。","yuki_000001","由岐","「ふぅ……」","yuki_000002_a","由岐","「やっぱり……いい女には、","ev0001_l","yuki_000002_b","たばこと","ev0001_l","yuki_000002_c","屋上と","yuki_000002_d","……そして\n","ev0001_l","ヒラヒラ服だわね……」","ev0001_l","　たばこの銘柄はマイナーなもの……誰も吸ってない様なものが好ましい。","bgm017","ev0001"];
const ZH=["打","  ","变","  跟站在街上的喧嚣中时截然不同，这里非常安静……。","  如果说有什么人会在这种时间在这种地方闲晃的话……","  那肯定要么是逃课的，要么是NEET……要不然，就是我。 ","yuki_000001","由岐","「呼……」","yuki_000002_a","由岐","「果然……好女人要有的是， ","ev0001_l","yuki_000002_b","烟、 ","ev0001_l","yuki_000002_c","楼顶 ","yuki_000002_d","……还有\n ","ev0001_l","轻飘飘的衣服呀……」","ev0001_l","  烟的品牌是小众向的……但我很喜爱这种不会有人抽的烟。 ","bgm017","ev0001"];
const flat=s=>String(s||'').replace(/\s+/g,'');
const tmp=p=>fs.mkdtempSync(path.join(os.tmpdir(),p));

function rig(ja=JA,zh=ZH){
 const {HookNative}=require('../core/hook-native.cjs'),events=[];let clock=1795075577000;
 const out=new PassThrough(),child=Object.assign(new EventEmitter(),{stdout:out,stdin:{write:()=>true,on(){}},kill(){}});
 const native=tmp('n-'),hook=tmp('h-');fs.writeFileSync(path.join(native,'HookBridge.exe'),'');for(const n of ['LunaHost64.dll','LunaHook32.dll','LunaHook64.dll'])fs.writeFileSync(path.join(hook,n),'');
 const h=new HookNative({native,hook,logs:tmp('l-')},e=>events.push(e),()=>child,()=>clock);clearInterval(h.timer);
 h.start({pid:process.pid,hwnd:'1',name:'BGI',started:'1234567890123'});h.process=child;h.send=()=>{};
 const m=new Matcher(ja,zh);h.originalText={kind:'patch',resolve:(text,options)=>{const r=m.match(text,options);return r.japanese===undefined?r:{...r,translation:r.japanese,japanese:undefined};},near:()=>-1};
 const shown=[],translations=new Map(),raw=new Map();const notify=h.notify.bind(h);h.notify=s=>{if(typeof s.hookSource==='string'&&s.hookSource)shown.push(s.hookSource);return notify(s);};
 const emit=h.emit?.bind(h);h.emit=e=>{if(e?.type==='hookPatchTranslation'){translations.set(flat(e.japanese),flat(e.chinese));raw.set(flat(e.japanese),e.chinese);}return emit?.(e);};
 const feed=(text,gap=1500)=>{clock+=gap;h.source({type:'hookSource',text,sourceCode:'HS-1C@43B350:BGI.exe',sourceName:'EmbedBGI'},'EmbedBGI');};
 const hookName=(text,gap)=>{clock+=gap;out.write(JSON.stringify({type:'hookName',text})+'\n');};
 return {h,shown,translations,raw,feed,hookName};
}

test('the four pieces grow one line; the narration line after it is a new line; every stage has its translation',()=>{
 const {shown,translations,feed}=rig();
 for(const piece of ['「ふぅ……」','「やっぱり……いい女には、','たばこと','屋上と','……そして\nヒラヒラ服だわね……」','　たばこの銘柄はマイナーなもの……誰も吸ってない様なものが好ましい。'])feed(piece);
 assert.deepEqual(shown.map(flat),['「ふぅ……」','「やっぱり……いい女には、','「やっぱり……いい女には、たばこと','「やっぱり……いい女には、たばこと屋上と','「やっぱり……いい女には、たばこと屋上と……そしてヒラヒラ服だわね……」','たばこの銘柄はマイナーなもの……誰も吸ってない様なものが好ましい。']);
 assert.equal(translations.get('「やっぱり……いい女には、'),'「果然……好女人要有的是，');
 assert.equal(translations.get('「やっぱり……いい女には、たばこと'),'「果然……好女人要有的是，烟、');
 assert.equal(translations.get('「やっぱり……いい女には、たばこと屋上と'),'「果然……好女人要有的是，烟、楼顶');
 assert.equal(translations.get('「やっぱり……いい女には、たばこと屋上と……そしてヒラヒラ服だわね……」'),'「果然……好女人要有的是，烟、楼顶……还有轻飘飘的衣服呀……」','the whole sentence carries the whole translation');
 assert.equal(translations.get('たばこの銘柄はマイナーなもの……誰も吸ってない様なものが好ましい。'),'烟的品牌是小众向的……但我很喜爱这种不会有人抽的烟。');
});

test('the last two pieces may come as two lines (the bridge did not join the \\x05 part): the sentence still grows',()=>{
 const {shown,translations,feed}=rig();
 for(const piece of ['「やっぱり……いい女には、','たばこと','屋上と','……そして\n','ヒラヒラ服だわね……」'])feed(piece);
 assert.equal(flat(shown.at(-1)),'「やっぱり……いい女には、たばこと屋上と……そしてヒラヒラ服だわね……」');
 assert.equal(translations.get(flat(shown.at(-1))),'「果然……好女人要有的是，烟、楼顶……还有轻飘飘的衣服呀……」');
});

test('only an open quotation grows: closed lines, narration, a new quotation and a long pause start a new line',()=>{
 assert.equal(unfinished('「やっぱり……いい女には、'),true);assert.equal(unfinished('「ふぅ……」'),false);assert.equal(unfinished('　空は、'),false,'narration without a quotation');
 assert.equal(unfinished('「何それ。'),false,'a sentence end');assert.equal(continues('たばこと'),true);assert.equal(continues('「次の台詞」'),false);assert.equal(continues('　地の文。'),false);
 let t=0;const p=new SentencePieces(()=>t);
 assert.equal(p.take('s','「あのね、'),'「あのね、');t+=1000;assert.equal(p.take('s','明日は'),'「あのね、明日は');
 t+=1000;assert.equal(p.take('s','明日は'),'「あのね、明日は','a redraw of the last piece adds nothing');
 t+=1000;assert.equal(p.take('other','雨だよ」'),'雨だよ」','another stream is not this sentence');
 const q=new SentencePieces(()=>t);q.take('s','「あのね、');t+=61000;assert.equal(q.take('s','明日は'),'明日は','a minute later it is a new line');
 const r=new SentencePieces(()=>t);r.take('s','「あのね、');assert.equal(r.take('s','「あのね、明日は'),'「あのね、明日は','an engine that sends the grown line itself is left as it is');
 const s=new SentencePieces(()=>t);s.take('s','「あのね、');s.reset();assert.equal(s.take('s','明日は'),'明日は','a page reset ends the sentence');
});

test('counter-examples: narration without a full stop, a new speaker, a closed 」 then a new 「」 never join',()=>{
 {const {shown,feed}=rig();for(const piece of ['そこに覆い被さる重く真っ青な空は','いつでも当たり前の姿を私達に見せてくれる'])feed(piece);
  assert.deepEqual(shown.map(flat),['そこに覆い被さる重く真っ青な空は','いつでも当たり前の姿を私達に見せてくれる'],'two narration lines without 。 stay two lines');}
 {const {shown,feed}=rig();for(const piece of ['「ふぅ……」','「やっぱり……いい女には、'])feed(piece);
  assert.deepEqual(shown.map(flat),['「ふぅ……」','「やっぱり……いい女には、'],'a closed 」 then a new 「 is a new line');}
 {const {shown,feed,hookName}=rig();feed('「やっぱり……いい女には、');hookName('希実香',1200);feed('たばこと',300);
  assert.deepEqual(shown.map(flat),['「やっぱり……いい女には、','たばこと'],'a new speaker name before the piece starts a new line');}
 let t=0;const p=new SentencePieces(()=>t);
 assert.equal(p.take('s','「あのね、','由岐'),'「あのね、');t+=1000;assert.equal(p.take('s','明日は','希実香'),'明日は','another speaker');
 const q=new SentencePieces(()=>t);q.take('s','「あのね、','由岐');t+=1000;assert.equal(q.take('s','明日は','由岐'),'「あのね、明日は','the same speaker goes on');
 const r=new SentencePieces(()=>t);r.take('s','「あのね、');t+=1000;assert.equal(r.take('s','由岐「次の台詞」'),'由岐「次の台詞」','a name before a bracket opens a new line');
});

/* The same path for every engine: no engine or game name decides it (core/sentence-pieces.cjs is called from HookNative.source
   for every stream). Two other shapes: a KiriKiri-style stream sending each piece of a quotation, a Siglus-style stream that
   sends the grown sentence itself; and a KiriKiri counter-example. No script here: the translation is the reader's. */
function plain(sourceName,sourceCode){const r=rig();r.h.originalText=null;r.feed=(text,gap=1200)=>{r.h.now=(n=>()=>n)(r.h.now()+gap);r.h.source({type:'hookSource',text,sourceCode,sourceName},sourceName);};return r;}
test('any engine: KiriKiri-style pieces of one quotation grow one line, a Siglus-style grown line is kept as sent',()=>{
 {const {shown,feed}=plain('KiriKiri','HW-8@1E5C40:SenrenBanka.exe');for(const piece of ['「それでね、','明日の放課後、','屋上で待ってるから」','　芳乃はそう言って笑った。'])feed(piece);
  assert.deepEqual(shown.map(flat),['「それでね、','「それでね、明日の放課後、','「それでね、明日の放課後、屋上で待ってるから」','芳乃はそう言って笑った。']);}
 {const {shown,feed}=plain('SiglusEngine','HW-1C@5A1B20:SiglusEngine.exe');for(const piece of ['「ねえ、','「ねえ、聞いてる？」'])feed(piece);
  assert.deepEqual(shown.map(flat),['「ねえ、','「ねえ、聞いてる？」'],'the engine already sends the grown line: nothing is doubled');}
});
test('any engine, counter-example: two KiriKiri lines, each a closed quotation or narration, stay two lines',()=>{
 const {shown,feed}=plain('KiriKiri','HW-8@1E5C40:SenrenBanka.exe');
 for(const piece of ['「おはよう」','「今日もいい天気だね」','　空には雲ひとつない','　風が少し冷たい'])feed(piece);
 assert.deepEqual(shown.map(flat),['「おはよう」','「今日もいい天気だね」','空には雲ひとつない','風が少し冷たい']);
});

/* 2026-11-19 user test e6f5def8 (11:14Z): the live order has the embed request of each piece first (the game asks for the
   piece's replacement before the source line is flushed), so the script position already stood on the piece when the grown
   line was looked up: the grown line was taken for a repeated line and had no translation. And the bridge lost
   「……そして」 that time, so the last stage cannot be covered as a whole: its pieces' translations are put together. */
test('live order with the embed lookups first: five stages, each with a translation, the last the whole sentence',()=>{
 /* the real script holds this scene twice (lines 84-103 and 13703-13723, one narration line worded apart): only the reading position tells them apart */
 const early=JA.slice();early[4]='　こんな時にこんな場所で過ごしている人間がいたとしたら……、';
 for(const lost of [false,true]){const {h,shown,translations,feed}=rig(early.concat(JA),ZH.concat(ZH));feed(JA[4]);feed(JA[5]);shown.length=0;
  const pieces=lost?['「ふぅ……」','「やっぱり……いい女には、','たばこと','屋上と','ヒラヒラ服だわね……」']:['「ふぅ……」','「やっぱり……いい女には、','たばこと','屋上と','……そして\nヒラヒラ服だわね……」'];
  for(const piece of pieces){for(const part of piece.split(/(?<=\n)/))h.scriptTranslation(part);feed(piece);}
  const stages=shown.map(flat).slice(1);assert.equal(stages.length,4,JSON.stringify(shown));
  for(const s of stages)assert.ok(translations.get(s),(lost?'lost そして: ':'')+'no translation for '+s);
  assert.equal(translations.get(stages.at(-1)),lost?'「果然……好女人要有的是，烟、楼顶轻飘飘的衣服呀……」':'「果然……好女人要有的是，烟、楼顶……还有轻飘飘的衣服呀……」');}
});

/* 2026-11-19 installed 1.4.17 (素晴らしき日々, 13:03Z): the pieces came 1.8 s apart and the name stream flushed 由岐 just after the first
   piece; that name was still recent at the second piece and read as a new speaker, so nothing grew and every piece replaced the
   line (「挤牙膏」). In the test copy the pieces were 3.3 s apart and the stale name had expired. */
test('a name flushed just after its piece belongs to that piece: quick clicks still grow one sentence',()=>{
 const {h,shown,feed,hookName}=rig();
 feed('「やっぱり……いい女には、',1800);
 assert.equal(h.sentencePieces.last.speaker,'');
 hookName('由岐',200);
 assert.equal(h.sentencePieces.last.speaker,'由岐','the name handler attaches a late name to its line');
 assert.ok(h.knownSpeakers.has('由岐'),'the name stream teaches the bare-name filter');
 feed('たばこと',1600);
 assert.equal(shown.at(-1),'「やっぱり……いい女には、たばこと');
 assert.equal(h.state.hookSpeaker,'由岐');
 feed('屋上と',1150);feed('……そして\nヒラヒラ服だわね……」',1500);
 assert.equal(flat(shown.at(-1)),'「やっぱり……いい女には、たばこと屋上と……そしてヒラヒラ服だわね……」',JSON.stringify(shown));
 assert.equal(shown.length,4,'four stages of one line');
});
test('a name that comes well after the previous piece (another speaker) still starts a new line',()=>{
 let t=0;const p=new SentencePieces(()=>t);p.take('s','「あのね、');p.nameAfter('由岐',200);
 t=1800;assert.equal(p.take('s','明日は','由岐',200),'「あのね、明日は','the late name of the same speaker');
 t=3600;assert.equal(p.take('s','雨だよ','希実香',3000),'雨だよ','a new name after the previous piece');
});

/* サクラノ詩 -櫻の森の上を舞う-（樱之诗）, a BGI game nobody calibrated: the page's second sentence comes 0.4 s after the first, as a message of its own with
   the engine's \x05 before it. Hidden, the first one was gone from the screen before anybody could read it */
test('a calibrating game: what the engine adds to the page (\\x05) goes on under the line before it; the next page is a new line',()=>{
 const {h,shown,feed}=rig([],[]);const Profiles=require('../core/profiles/index.cjs');h.setProfile(Profiles.profileFor({engine:'bgi',exe:'BGI.exe'}));
 assert.ok(h.layoutFor(),'its layout is read off the picture');
 const laid=[];h.layoutLine=t=>laid.push(t);
 for(const [t,gap] of [['　桜の花が静かに散っていた、',4000],['\x05ただ、それだけだった。',400],['　彼は窓の外を見ている。',4000],['\x05返事はなかった。',400],['　時計の音だけが響いていた。',4000]])feed(t,gap);
 const want=['　桜の花が静かに散っていた、','　桜の花が静かに散っていた、\nただ、それだけだった。','　彼は窓の外を見ている。','　彼は窓の外を見ている。\n返事はなかった。','　時計の音だけが響いていた。'];
 assert.deepEqual(shown,want);assert.deepEqual(laid,want);
});
/* live 2026-12-25: with the game's script loaded, the lines it holds whole never reached the page's memory; the addition went under a line three pages back */
test('a calibrating game with its script loaded: an addition to the page goes under the line it follows, not under an earlier one',()=>{
 const {ScriptLineSync}=require('../core/script-line-sync.cjs'),Profiles=require('../core/profiles/index.cjs');
 const {h,shown,feed}=rig([],[]);h.setProfile(Profiles.profileFor({engine:'bgi',exe:'BGI.exe'}));h.layoutLine=()=>{};
 const script=['　雨の音が、昨日よりも近くに聞こえた。','　彼は窓の外を見ている。','返事はなかった。','　時計の音だけが響いていた。'];
 h.scriptSync=new ScriptLineSync([{records:script.map((text,index)=>({index,kind:'narration',text})),choices:[]}]);
 for(const [t,gap] of [['　風の匂いも変わっていて、俺には',4000],[script[0],4000],[script[1],4000],['\x05'+script[2],400],[script[3],4000],['\x05針は動かない。',400]])feed(t,gap);
 assert.deepEqual(shown.map(flat),['　風の匂いも変わっていて、俺には',script[0],script[1],script[1]+script[2],script[3],script[3]+'針は動かない。'].map(flat));
});

test('a game that does not draw the blank before a paragraph: the hidden line starts where the game starts it',()=>{
 const Profiles=require('../core/profiles/index.cjs'),{h,shown,feed}=rig([],[]);h.setProfile(Profiles.profileFor({engine:'bgi',exe:'BGI.exe'}));
 const laid=[];h.layoutLine=t=>laid.push(t);feed('　風が止んだ。',4000);h.layoutFor().layout={flush:true};feed('　桜の花が静かに散っていた、',4000);feed('\x05ただ、それだけだった。',400);
 assert.deepEqual(shown,['　風が止んだ。','桜の花が静かに散っていた、','桜の花が静かに散っていた、\nただ、それだけだった。']);assert.deepEqual(laid,shown);
});

test('a line the script holds is handed on without its blank: the picture is read knowing that it came with one',()=>{
 const Profiles=require('../core/profiles/index.cjs'),{ScriptLineSync}=require('../core/script-line-sync.cjs'),{h,feed}=rig([],[]);h.setProfile(Profiles.profileFor({engine:'bgi',exe:'BGI.exe'}));
 const text='　彼は窓の外を見ている。';h.scriptSync=new ScriptLineSync([{records:[{index:0,kind:'narration',text:text.trim()}],choices:[]}]);h.originalText=null;
 h.layoutClient=()=>[1280,720];const seen=[],learn=h.layoutFor(),line=learn.line.bind(learn);learn.line=(t,c)=>{seen.push([t,c.bare]);return line(t,c);};feed(text,4000);
 assert.deepEqual(seen,[[text.trim(),true]]);
});

/* 2027-01-01, the same scene with the game's own script read: it holds 「たばこと」 and 「屋上と」 as lines of their own, each with its voice, and the
   reader was back to four sentences that took each other's place, each translated alone */
test('the pieces grow one line also where the script holds each of them as a line',()=>{
 const {ScriptLineSync}=require('../core/script-line-sync.cjs'),{h,shown,feed}=rig();
 const script=['「ふぅ……」','「やっぱり……いい女には、','たばこと','屋上と','……そして','ヒラヒラ服だわね……」','　たばこの銘柄はマイナーなもの……','「あら、','「ごきげんよう」'];
 h.originalText=null;h.scriptSync=new ScriptLineSync([{records:script.map((text,index)=>({index,kind:/^　/.test(text)?'narration':'dialogue',text,voice:'yuki_'+index})),choices:[]}]);
 for(const t of script)feed(t);
 assert.deepEqual(shown.map(flat),[script[0],script[1],script[1]+'たばこと',script[1]+'たばこと屋上と',script[1]+'たばこと屋上と……そして',script[1]+'たばこと屋上と……そしてヒラヒラ服だわね……」',script[6],script[7],script[8]].map(flat));
});

test('the translation of a sentence that came in pieces is one running text, not one row per piece',()=>{
 const {raw,feed}=rig();
 for(const piece of ['「やっぱり……いい女には、','たばこと','屋上と','……そして\nヒラヒラ服だわね……」'])feed(piece);
 assert.equal(raw.get('「やっぱり……いい女には、たばこと屋上と……そしてヒラヒラ服だわね……」'),'「果然……好女人要有的是，烟、楼顶……还有轻飘飘的衣服呀……」');
 assert.equal(joinRuns(['"A good woman needs ','a smoke,','the rooftop…','and frills."']),'"A good woman needs a smoke, the rooftop… and frills."','words written with spaces keep them');
 let t=0;const p=new SentencePieces(()=>t);p.take('s','「あのね、');t+=400;p.take('s','明日は','',Infinity,false,true);
 assert.equal(p.inline('「あのね、\n明日は'),false,'pieces the engine puts on rows of their own keep the rows');
});
