'use strict';
// Numbers with counters (user, 2026-11-23: 10分 was annotated 10ふん). SudachiDict reads each token on its own: 分 is
// always フン and digits are read one by one (10 イチレイ). The tokens below are SudachiDict Full 20261015 output.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createReadingResolver,settled}=require('../core/reading.cjs');
const {counterReading,readNumber,parseNumber,numberTokens}=require('../core/counter-reading.cjs');
const {annotations}=require('../core/furigana.js');
const {exampleSpans}=require('../core/example-ruby.cjs');

const tok=(surface,reading,grammar,start,end)=>({surface,reading,grammar:grammar.split(','),pos:grammar.split(',')[0],base_form:surface,start,end,pitch:[1]});
const NUM='名詞,数詞,*',COUNT='名詞,普通名詞,助数詞可能';
function resolver(entries=[]){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-counter-'));const file=path.join(dir,'jmdict.json');
 fs.writeFileSync(file,JSON.stringify(entries));test.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 return createReadingResolver(file);
}

test('a number and its counter are read as one word with the sound change',()=>{
 const r=resolver();
 const line='あと10分だけ';
 const out=r.resolve([tok('あと','アト','名詞,普通名詞,副詞可能',0,2),tok('10','イチレイ',NUM,2,4),tok('分','フン',COUNT,4,5),tok('だけ','ダケ','助詞,副助詞,*',5,7)]);
 const word=out.find(t=>t.surface==='10分');
 assert.equal(word.reading,'じゅっぷん');assert.equal(word.start,2);assert.equal(word.end,5);assert.ok(settled(word));
 assert.deepEqual(word.pitch,[],'the merged word has no UniDic accent of its own, so speech estimates it');
 assert.deepEqual(annotations(line,out).filter(a=>a.start===2),[{start:2,end:5,reading:'じゅっぷん'}]);
});

test('the counter takes the sound change of the number’s last part',()=>{
 const cases={'1分':'いっぷん','3分':'さんぷん','4分':'よんぷん','6分':'ろっぷん','8分':'はっぷん','20分':'にじゅっぷん','100分':'ひゃっぷん',
  '１０分':'じゅっぷん','三百本':'さんびゃっぽん','六百本':'ろっぴゃっぽん','4本':'よんほん','1000本':'せんぼん','三匹':'さんびき','1杯':'いっぱい',
  '3階':'さんがい','6個':'ろっこ','8歳':'はっさい','6歳':'ろくさい','20歳':'はたち','100点':'ひゃくてん','3ヶ月':'さんかげつ','6か月':'ろっかげつ',
  '4人':'よにん','1人':'ひとり','14人':'じゅうよにん','7時':'しちじ','9時':'くじ','4月':'しがつ','4円':'よえん','34日':'さんじゅうよっか','20日':'はつか',
  '1,000円':'せんえん','2万5千円':'にまんごせんえん','一万円':'いちまんえん','10秒':'じゅうびょう'};
 for(const [text,reading] of Object.entries(cases)){
  const counter=['ヶ月','か月'].find(c=>text.endsWith(c))||text.slice(-1);
  assert.equal(counterReading(text.slice(0,-counter.length),counter),reading,text);
 }
});

test('meaning-dependent or unknown combinations are left alone',()=>{
 assert.equal(counterReading('十','分'),'','十分 is usually じゅうぶん (enough)');
 assert.equal(counterReading('13','月'),'');
 assert.equal(counterReading('3','匹目'),'');
 assert.equal(parseNumber('3.5'),null);
 assert.equal(parseNumber('012'),null);
 const r=resolver([{spellings:['十分'],readings:['じゅうぶん','じっぷん']}]);
 const out=r.resolve([tok('十','ジュウ',NUM,0,1),tok('分','フン',COUNT,1,2),tok('待っ','マッ','動詞,一般,*',2,4)]);
 assert.equal(out[0].surface,'十分');assert.equal(out[0].reading,'じゅうぶん');assert.equal(out[0].readingSource,'dictionary');
});

test('a longer dictionary word that starts with the number wins',()=>{
 const r=resolver([{spellings:['一日中'],readings:['いちにちじゅう']}]);
 // 中 as ジュウ: the dictionary merge compares the tokenizer's reading, so this case needs it to match.
 const out=r.resolve([tok('一','イチ',NUM,0,1),tok('日','ニチ',COUNT,1,2),tok('中','ジュウ','接尾辞,名詞的,副詞可能',2,3)]);
 assert.equal(out[0].surface,'一日中');assert.equal(out[0].reading,'いちにちじゅう');
});

test('a number on its own is read by value, not digit by digit',()=>{
 const out=resolver().resolve([tok('34','サンヨン',NUM,0,2)]);
 assert.equal(out[0].reading,'さんじゅうよん');assert.ok(settled(out[0]));
 assert.equal(readNumber(2026),'にせんにじゅうろく');assert.equal(readNumber(10000),'いちまん');
});

test('example sentences and the daily page show the number reading',()=>{
 const r=resolver();const text='あと3本だけ';
 const out=r.resolve([tok('あと','アト','名詞,普通名詞,副詞可能',0,2),tok('3','サン',NUM,2,3),tok('本','ポン','接尾辞,名詞的,助数詞',3,4),tok('だけ','ダケ','助詞,副助詞,*',4,6)]);
 assert.deepEqual(exampleSpans(text,out,[]).map(s=>[s.start,s.end,s.reading]),[[2,4,'さんぼん']]);
 assert.match(fs.readFileSync(path.join(__dirname,'..','services','daily.cjs'),'utf8'),/settled\(t\)\?String\(t\.reading/);
});

/* 2026-11-23 (user: the speech button said something else than the furigana): furigana, the speech button and lookup all read
   LocalLearning.tokenize(). The worker is stubbed with the SudachiDict Full tokens of these lines; JMdict entries are real. */
const {LocalLearning}=require('../core/learning-native.cjs');
const {engineAccentKana}=require('../core/speech.cjs');
const LINES={
 'あと10分だけ':[tok('あと','アト','名詞,普通名詞,副詞可能',0,2),tok('10','イチレイ',NUM,2,4),tok('分','フン',COUNT,4,5),tok('だけ','ダケ','助詞,副助詞,*',5,7)],
 '3本のペン':[tok('3','サン',NUM,0,1),tok('本','ポン','接尾辞,名詞的,助数詞',1,2),tok('の','ノ','助詞,格助詞,*',2,3),tok('ペン','ペン','名詞,普通名詞,一般',3,5)],
 '私は行く':[{...tok('私','ワタクシ','代名詞,*,*',0,1),pitch:[0]},tok('は','ワ','助詞,係助詞,*',1,2),tok('行く','イク','動詞,非自立可能,*',2,4)],
};
const ENTRIES=[{id:1,spellings:['分'],readings:['ふん','ぶん','ぶ'],pos:['noun (common) (futsuumeishi)'],definitions:['minute']},{id:2,spellings:['分だけ'],readings:['ぶんだけ'],pos:['noun (common) (futsuumeishi)'],definitions:['to the extent']},
 {id:3,spellings:['本'],readings:['ほん'],pos:['noun (common) (futsuumeishi)'],definitions:['book']},{id:4,spellings:['本の'],readings:['ほんの'],pos:['noun (common) (futsuumeishi)'],definitions:['mere']},{id:5,spellings:['私'],readings:['わたし','わたくし'],pos:['noun (common) (futsuumeishi)'],definitions:['I']}];
function stubbed(){
 const L=new LocalLearning(path.join(os.tmpdir(),'megulit-counter-learning'));L.ready=async()=>{};
 L.worker={stdin:{write(line){const {id,text}=JSON.parse(line);const p=L.pending.get(id);clearTimeout(p.timer);L.pending.delete(id);p.resolve(JSON.parse(JSON.stringify(LINES[text])));}}};
 L.load=function(){if(this.index)return;this.index=new Map();this.byId=new Map();this.english=new Map();for(const e of ENTRIES){this.byId.set(e.id,e);for(const k of [...e.spellings,...e.readings]){const ids=this.index.get(k)||[];ids.push(e.id);this.index.set(k,ids);}}};
 return L;
}

test('the counter is read with its number before JMdict joins it with the next word (分だけ, 本の)',async()=>{
 const L=stubbed();
 assert.deepEqual((await L.tokenize('あと10分だけ')).map(t=>[t.surface,t.reading]),[['あと','アト'],['10分','じゅっぷん'],['だけ','ダケ']]);
 assert.deepEqual((await L.tokenize('3本のペン')).map(t=>[t.surface,t.reading]),[['3本','さんぼん'],['の','ノ'],['ペン','ペン']]);
});

test('the speech button says what the furigana shows',async()=>{
 const L=stubbed();
 const piece=await L.word({text:'あと10分だけ',start:4,end:5});
 assert.deepEqual(piece.spoken,{surface:'10分',reading:'じゅっぷん',pitch:[],ambiguous:false},'a click on 分 says the whole number word');
 assert.equal(piece.surface,'分','the card keeps the selected word');
 const me=await L.word({text:'私は行く',start:0,end:1});
 assert.equal(me.reading,'わたし');assert.deepEqual(me.pitch,[],'the accent of わたくし is not spoken for わたし');
 assert.match(fs.readFileSync(path.join(__dirname,'..','services','reader.cjs'),'utf8'),/synthesize\(word\.spoken\?\{\.\.\.word,\.\.\.word\.spoken\}:word/);
});

test('our reading keeps the engine phrases and accents when the morae line up',()=>{
 // AivisSpeech 1.2.0 reads 10分 as ジップン' (accent 4): sending ジュップン as plain text came back as ジュ'ッ/プ'ン.
 const phrase=(text,accent,pause=false)=>({moras:require('../core/speech.cjs').morae(text).map(m=>({text:m})),accent,...(pause?{pause_mora:{text:'、'}}:{})});
 assert.equal(engineAccentKana([phrase('ジップン',4)],'じゅっぷん'),"ジュップン'");
 assert.equal(engineAccentKana([phrase('コレハ',1,true),phrase('ジップン',4)],'これはじゅっぷん'),"コ'レハ、ジュップン'");
 assert.equal(engineAccentKana([phrase('ジップン',4)],'さんじゅっぷん'),'','different mora counts leave it to the old fallback');
});

test('month-count counters (1ヶ月1日, 三か月一日) keep 1日 as いちにち while real dates (4月1日, 四月一日) read ついたち',()=>{
 const monthAndDay=(n1,c1,n2,c2)=>{
  let pos=0;const mk=(s,r,g)=>{const start=pos;pos+=[...s].length;return tok(s,r,g,start,pos);};
  return numberTokens([mk(n1,'イチ',NUM),mk(c1,'カゲツ',COUNT),mk(n2,'イチ',NUM),mk(c2,'ニチ',COUNT)]).map(t=>[t.surface,t.reading]);
 };
 assert.deepEqual(monthAndDay('1','ヶ月','1','日'),[['1ヶ月','いっかげつ'],['1日','いちにち']]);
 assert.deepEqual(monthAndDay('三','か月','一','日'),[['三か月','さんかげつ'],['一日','いちにち']]);
 assert.deepEqual(monthAndDay('2','カ月','1','日'),[['2カ月','にかげつ'],['1日','いちにち']]);
 assert.deepEqual(monthAndDay('1','ケ月','1','日'),[['1ケ月','いっかげつ'],['1日','いちにち']]);
 assert.deepEqual(monthAndDay('1','箇月','1','日'),[['1箇月','いっかげつ'],['1日','いちにち']]);
 assert.deepEqual(monthAndDay('4','月','1','日'),[['4月','しがつ'],['1日','ついたち']]);
 assert.deepEqual(monthAndDay('四','月','一','日'),[['四月','しがつ'],['一日','ついたち']]);
 assert.deepEqual(monthAndDay('12','月','1','日'),[['12月','じゅうにがつ'],['1日','ついたち']]);
 const preMerged=[{...tok('1ヶ月','いっかげつ',NUM,0,3),readingSource:'number'},tok('1','イチ',NUM,3,4),tok('日','ニチ',COUNT,4,5)];
 assert.deepEqual(numberTokens(preMerged).map(t=>[t.surface,t.reading]),[['1ヶ月','いっかげつ'],['1日','いちにち']]);
 const preMergedSmallKa=[{...tok('1ヵ月','いっかげつ',NUM,0,3),readingSource:'number'},tok('1','イチ',NUM,3,4),tok('日','ニチ',COUNT,4,5)];
 assert.deepEqual(numberTokens(preMergedSmallKa).map(t=>[t.surface,t.reading]),[['1ヵ月','いっかげつ'],['1日','いちにち']]);
 const emptySubtokens=[{...tok('4月','しがつ',NUM,0,2),readingSource:'number',subtokens:[]},tok('1','イチ',NUM,2,3),tok('日','ニチ',COUNT,3,4)];
 assert.deepEqual(numberTokens(emptySubtokens).map(t=>[t.surface,t.reading]),[['4月','しがつ'],['1日','ついたち']]);
});

/* 2026-12-23: the counters below were read token by token on 308,573 real game lines: 一回 いちかい, 0時 ぜろじ, 9時半 きゅうじはん, 10分間 じゅうふんかん,
   2人組 ににんぐみ, 何匹 なんひき, 第一話 だいいちはなし. The tokens are SudachiDict Full 20261015 output. */
test('counters read after the JMdict words: half hours, minutes and years long, places, volumes',()=>{
 const cases={'0時':'れいじ','0点':'れいてん','0度':'れいど','10点':'じゅってん','四時半':'よじはん','7時半':'しちじはん','9時半':'くじはん','2時半':'にじはん','0時半':'れいじはん',
  '1分間':'いっぷんかん','三分間':'さんぷんかん','4分間':'よんぷんかん','5分間':'ごふんかん','十分間':'じゅっぷんかん','30分間':'さんじゅっぷんかん','四年間':'よねんかん','4年生':'よねんせい',
  '1ヵ月':'いっかげつ','一ヶ所':'いっかしょ','16カ所':'じゅうろっかしょ','2人組':'ふたりぐみ','四人組':'よにんぐみ','1回戦':'いっかいせん','31巻':'さんじゅういっかん','8巻':'はちかん',
  '一曲目':'いっきょくめ','三曲目':'さんきょくめ','一球':'いっきゅう','1級':'いっきゅう','1章':'いっしょう','1席':'いっせき','6席':'ろくせき','20食':'にじゅっしょく','20体':'にじゅったい','50周':'ごじゅっしゅう',
  '1着':'いっちゃく','一種類':'いっしゅるい','三羽':'さんわ','1票':'いっぴょう','3票':'さんびょう'};
 for(const [text,reading] of Object.entries(cases)){
  const [,number,counter]=text.match(/^([0-9一二三四十]+)(.+)$/);
  assert.equal(counterReading(number,counter),reading,text);
 }
});

const spread=(...list)=>{let pos=0;return list.map(([s,r,g])=>{const start=pos;pos+=[...s].length;return tok(s,r,g,start,pos);});};
const late=(...list)=>numberTokens(numberTokens(spread(...list)),true).map(t=>t.surface+':'+t.reading).join(' ');
const PRON='代名詞,*,*',HOW='名詞,数詞,*',N='名詞,普通名詞,一般',P='助詞,係助詞,*';
test('the late counters join only where the two readings after each other are wrong',()=>{
 assert.equal(late(['9','キュウ',NUM],['時半','ジハン',N]),'9時半:くじはん');
 assert.equal(late(['四','ヨン',NUM],['時半','ジハン',N]),'四時半:よじはん');
 assert.equal(late(['10','イチレイ',NUM],['分間','フンカン',N]),'10分間:じゅっぷんかん');
 assert.equal(late(['二','ニ',NUM],['時半','ジハン',N]),'二:ニ 時半:ジハン');
 assert.equal(late(['三','サン',NUM],['種類','シュルイ',COUNT]),'三:サン 種類:シュルイ');
 assert.equal(late(['十','ジュウ',NUM],['分間','フンカン',N],['の','ノ','助詞,格助詞,*']),'十分間:じゅっぷんかん の:ノ');
 assert.equal(late(['十','ジュウ',NUM],['分間','フンカン',N],['違い','チガイ',N]),'十:じゅう 分間:ぶんま 違い:チガイ','十分 間違い');
 assert.equal(late(['四','ヨン',NUM],['時半','ジハン',N],['に','ニ',P]),'四時半:よじはん に:ニ');
 assert.equal(late(['十','ジュウ',NUM],['分間','フンカン',N],['に','ニ','助詞,格助詞,*'],['合う','アウ','動詞,一般,*']),'十:じゅう 分間:ぶんま に:ニ 合う:アウ','十分 間に合う is enough time');
 assert.equal(numberTokens(spread(['一','イチ',NUM],['章','ショウ',COUNT])).map(t=>t.surface).join(' '),'一 章','left for JMdict (第一章) in the first run');
});

test('一回, an episode number and 何 before a counter take the sound of the counter',()=>{
 assert.equal(late(['一回','イチカイ',N],['目','メ','接尾辞,名詞的,*']),'一回:いっかい 目:メ');
 assert.equal(late(['第一','ダイイチ','副詞,*,*'],['話','ハナシ',N]),'第一:ダイイチ 話:わ');
 assert.equal(late(['唯一','ユイイツ','副詞,*,*'],['話','ハナシ',N]),'唯一:ユイイツ 話:ハナシ');
 assert.equal(late(['何','ナン',HOW],['匹','ヒキ',COUNT],['も','モ',P]),'何匹:なんびき も:モ');
 assert.equal(late(['何','ナン',PRON],['発','ハツ',COUNT],['も','モ',P]),'何発:なんぱつ も:モ');
 assert.equal(late(['何','ナン',PRON],['軒','ケン',COUNT],['も','モ',P]),'何軒:なんげん も:モ');
 assert.equal(late(['何','ナン',HOW],['足','ソク',COUNT],['か','カ',P]),'何足:なんぞく か:カ');
 assert.equal(late(['何','ナン',HOW],['杯','バイ',COUNT]),'何:ナン 杯:バイ','already right');
 assert.equal(late(['何','ナン',HOW],['台','ダイ',COUNT]),'何:ナン 台:ダイ');
});

test('何 before every counter with a sound change',()=>{
 for(const [c,said,want] of [['本','ホン','ぼん'],['杯','ハイ','ばい'],['泊','ハク','ぱく'],['歩','ホ','ぽ'],['階','カイ','がい'],['票','ヒョウ','びょう']])
  assert.equal(late(['何','ナン',HOW],[c,said,COUNT]),`何${c}:なん${want}`);
 for(const place of ['ヶ所','ヵ所','か所','カ所','ケ所','箇所'])assert.equal(counterReading('一',place),'いっかしょ',place);
 assert.equal(counterReading('1','曲'),'いっきょく');
});

test('a reading the game or a name gives, and words apart from each other, are left alone',()=>{
 const at=(list,edit)=>{const t=spread(...list);edit(t);return numberTokens(t,true).map(k=>k.surface+':'+k.reading).join(' ');};
 assert.equal(at([['一回','イチカイ',N]],t=>{t[0].readingSource='game';}),'一回:イチカイ');
 assert.equal(at([['何','ナン',HOW],['匹','ヒキ',COUNT]],t=>{t[1].readingSource='game';}),'何:ナン 匹:ヒキ');
 assert.equal(at([['何','ナン',HOW],['匹','ヒキ',COUNT]],t=>{t[1].start++;t[1].end++;}),'何:ナン 匹:ヒキ');
 assert.equal(at([['第一','ダイイチ','副詞,*,*'],['話','ハナシ',N]],t=>{t[1].start++;t[1].end++;}),'第一:ダイイチ 話:ハナシ');
 const once=numberTokens(spread(['3','サン',NUM],['本','ホン',COUNT],['半','ハン',N]));assert.deepEqual(numberTokens(once,true),once,'a joined word passes through the late run');
 assert.deepEqual(numberTokens([null],true),[null]);
});

test('第一話 is an episode, 第一話が違う is 第一 + 話, 第三者話 no number',()=>{
 const G='助詞,格助詞,*',FIRST=['第一','ダイイチ','副詞,*,*'],TALK=['話','ハナシ',N];
 assert.equal(late(FIRST,TALK,['が','ガ',G],['始まる','ハジマル','動詞,一般,*']),'第一:ダイイチ 話:わ が:ガ 始まる:ハジマル');
 assert.equal(late(FIRST,TALK,['が','ガ',G],['違う','チガウ','動詞,一般,*']),'第一:ダイイチ 話:ハナシ が:ガ 違う:チガウ');
 assert.equal(late(FIRST,TALK,['に','ニ',G],['なら','ナラ','動詞,非自立可能,*']),'第一:ダイイチ 話:ハナシ に:ニ なら:ナラ');
 assert.equal(late(['第三者','ダイサンシャ',N],TALK),'第三者:ダイサンシャ 話:ハナシ');
});

test('何分 is なんぷん as minutes, stays なにぶん as anyhow and ぶん in a fraction',()=>{
 const V='動詞,一般,*',MARK='補助記号,読点,*',END='補助記号,句点,*',G='助詞,格助詞,*',W=['何分','ナニブン',N],WHAT=['何','ナン',PRON],PART=['分','ブン',N];
 const first=(...list)=>late(...list).split(' ')[0];
 const verb=(s,r,base)=>{const t=spread(W,[s,r,V]);t[1].base_form=base;return numberTokens(t,true)[0].reading;};
 assert.equal(verb('耐え','タエ','耐える'),'なんぷん');assert.equal(verb('待っ','マッ','待つ'),'なんぷん');
 assert.equal(verb('急い','イソイ','急ぐ'),'ナニブン','何分急いでいたもので');assert.equal(verb('知ら','シラ','知る'),'ナニブン');
 for(const next of [['だ','ダ','助動詞,*,*'],['も','モ',P],['くらい','クライ','助詞,副助詞,*'],['後','ゴ','接尾辞,名詞的,*'],['前','マエ',N],['間','カン',N],['何','ナン',HOW],['？','？',END],['。','。',END]])
  for(const said of [[W],[WHAT,PART],[['何','ナン',HOW],['分','フン',COUNT]]])assert.equal(first(...said,next),'何分:なんぷん','何分'+next[0]);
 assert.equal(first(W),'何分:なんぷん','何分 alone');
 assert.equal(late(['あと','アト',N],W,['…','…',MARK]),'あと:アト 何分:なんぷん …:…');
 assert.equal(late(['後','アト',N],W,['…','…',MARK]),'後:アト 何分:なんぷん …:…');
 assert.equal(late(W,['、','、',MARK],['急','キュウ',N]),'何分:ナニブン 、:、 急:キュウ');
 assert.equal(late(W,['に','ニ',G],['も','モ',P]),'何分:ナニブン に:ニ も:モ');
 for(const please of ['どうぞ','なにとぞ','何卒']){
  const P=[please,'カナ','副詞,*,*'];
  assert.equal(late(P,W,['。','。',END]),please+':カナ 何分:ナニブン 。:。');assert.equal(late(P,W),please+':カナ 何分:ナニブン');assert.equal(late(P,['何','ナン',HOW],['分','フン',COUNT],['」','」','補助記号,括弧閉,*']),please+':カナ 何分:なにぶん 」:」');
  assert.equal(late(P,W,['でも','デモ','助詞,副助詞,*']),please+':カナ 何分:なんぷん でも:デモ');
 }
 assert.equal(late(W,['後ろ盾','ウシロダテ',N]),'何分:ナニブン 後ろ盾:ウシロダテ');
 assert.equal(late(WHAT,PART,['、','、',MARK]),'何:ナン 分:ブン 、:、');
 assert.equal(late(WHAT,PART,['の','ノ',G],['一','イチ',NUM]),'何:ナン 分:ブン の:ノ 一:イチ','何分の一');
 assert.equal(first(WHAT,PART,['の','ノ',G],['遅れ','オクレ',N]),'何分:なんぷん');
});

test('resolve reads the late counters too, for tokens that did not come through tokenize',()=>{
 assert.equal(resolver().resolve(spread(['9','キュウ',NUM],['時半','ジハン',N]))[0].reading,'くじはん');
});

test('tokenize joins the JMdict words first: もう一回 and 一球入魂 stay one word, 9時半 is read as a time',async()=>{
 LINES['もう一回']=spread(['もう','モウ','副詞,*,*'],['一回','イチカイ',N]);
 LINES['9時半だ']=spread(['9','キュウ',NUM],['時半','ジハン',N],['だ','ダ','助動詞,*,*']);
 LINES['一球入魂']=spread(['一','イチ',NUM],['球','キュウ',COUNT],['入魂','ニュウコン',N]);
 ENTRIES.push({id:6,spellings:['もう一回'],readings:['もういっかい'],pos:['expressions (phrases, clauses, etc.)'],definitions:['once more']},{id:7,spellings:['一球入魂'],readings:['いっきゅうにゅうこん'],pos:['noun (common) (futsuumeishi)'],definitions:['putting your heart into each ball']});
 const L=stubbed(),read=async t=>(await L.tokenize(t)).map(k=>k.surface+':'+k.reading).join(' ');
 assert.equal(await read('もう一回'),'もう一回:もういっかい');
 assert.equal(await read('一球入魂'),'一球入魂:いっきゅうにゅうこん');
 assert.equal(await read('9時半だ'),'9時半:くじはん だ:ダ');
});
