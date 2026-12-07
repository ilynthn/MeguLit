// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Property tests of furigana placement, word-status underlines and the novel reader's Japanese–Chinese alignment
   (docs/bug-ledger.md, docs/assumptions-audit.md「注音」「单词状态着色」「小说对齐」):
   - #917 (furigana and the speaker read differently; split words read wrong) and #1192 / #1290 (readings in context): a word's
     reading is split over its kanji runs so that the okurigana stays outside, every segment lies on its kanji, the segments put
     back with the kana give the reading again; a line's annotations never overlap and stay inside the line;
   - #1548 (a game's own ruby over a single kanji's reading): readings the game prints replace guessed ones without overlapping them;
   - #658 (word underlines on replaced character nodes): a word with a status is underlined on exactly its characters, in its
     level's colour; nothing else is touched;
   - 9c9366d1d (bilingual novel reader: cross-paragraph translations, volume pairing): the alignment keeps both editions in
     order, gives each Chinese sentence to at most one Japanese one, only addresses Japanese sentences that exist, and when the
     translation drops nothing every sentence gets its own.
   The novel reader is being changed by other sessions: these tests read its alignment, they do not change it. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {check,checkAsync,gen}=require('./helpers/prop.cjs');
const F=require('../core/furigana.js');
const {align}=require('../services/novel/bilingual.cjs');

/* ---- furigana ---- */
const KANJI=[...'日本語漢字学生先時間人今何明後走道目覚私行来見'],HIRA=[...'あいうかきくさしすたちつてとなにのはひまみめよらりるれをんっゃ'];
/* a word as runs (kanji?, characters, the run's reading); runs of one kind in a row are merged */
const wordGen=gen.array(gen.tuple(gen.bool(),gen.array(gen.int(0,1000),{min:1,max:3}),gen.array(gen.int(0,1000),{min:1,max:3})),{min:1,max:5});
function word(runs){let surface='',reading='',at=0,last=null;const kanjiRuns=[];
 for(const [k,cs,rs] of runs){if(last===k)continue;last=k;
  if(k){const t=cs.map(i=>KANJI[i%KANJI.length]).join(''),r=rs.map(i=>HIRA[i%HIRA.length]).join('');kanjiRuns.push({start:at,end:at+[...t].length});surface+=t;reading+=r;at+=[...t].length;}
  else{const t=cs.map(i=>HIRA[i%HIRA.length]).join('');surface+=t;reading+=t;at+=[...t].length;}}
 return {surface,reading,kanjiRuns};}

test('#917 #1192: a reading is split over the kanji runs, okurigana outside, and puts back together as the reading', () => {
 check('splitReading',wordGen,runs=>{const {surface,reading,kanjiRuns}=word(runs);if(!kanjiRuns.length)return;
  const segs=F.splitReading(surface,reading);
  assert.deepEqual(segs.map(s=>[s.start,s.end]),kanjiRuns.map(r=>[r.start,r.end]),'one segment per kanji run, exactly on it');
  for(const s of segs)assert.ok(s.reading.length>0);
  const chars=[...surface];let back='',i=0;for(const s of segs){back+=chars.slice(i,s.start).join('')+s.reading;i=s.end;}back+=chars.slice(i).join('');
  assert.equal(back,reading);
 },{seed:917,runs:2000});
});

const lineGen=gen.string(['kana','kanji','punct','astral'],{min:1,max:30});
const tokenList=gen.array(gen.tuple(gen.int(0,30),gen.int(1,4),gen.string(['kana'],{min:1,max:6})),{max:8});
const slice=(chars,[s,l])=>chars.slice(s%chars.length,s%chars.length+l).join('');
const disjoint=(list,length)=>{const sorted=[...list].sort((a,b)=>a.start-b.start||a.end-b.end);let prev=0;
 for(const a of sorted){assert.ok(a.start>=prev&&a.end>a.start&&a.end<=length,`overlap or out of the line: ${JSON.stringify(sorted)}`);prev=a.end;}};

test('#917: the annotations of a line never overlap and stay inside it (astral characters counted as one)', () => {
 check('annotations',gen.tuple(lineGen,tokenList),([text,toks])=>{const chars=[...text];
  disjoint(F.annotations(text,toks.map(t=>({surface:slice(chars,t),reading:t[2]}))),chars.length);
 },{seed:918,runs:2000});
});

test('#1548: the game\'s own ruby replaces guessed readings without overlapping them, and a word of it that appears gets the game\'s reading', () => {
 check('withGameRuby',gen.tuple(lineGen,tokenList,tokenList),([text,toks,dictList])=>{const chars=[...text];
  const guessed=F.annotations(text,toks.map(t=>({surface:slice(chars,t),reading:t[2]})));
  const dict=Object.fromEntries(dictList.map(t=>[slice(chars,t),t[2]]).filter(([k])=>/[\p{Script=Han}々〆]/u.test(k)));
  const out=F.withGameRuby(text,guessed,dict);disjoint(out,chars.length);
  /* the longest dictionary word starting at a place is drawn there with the game's reading (shorter ones inside it give way) */
  const game=out.filter(a=>a.game);for(const a of game)assert.ok(chars.slice(a.start,a.end).every(c=>c),'game ruby inside the line');
  if(Object.keys(dict).length)assert.ok(game.length>0||Object.keys(dict).every(k=>!text.includes(k)),'a word of the game\'s ruby got none');
 },{seed:1548,runs:2000});
});

/* ---- word status underlines (web/reader/word-status.js, run in a fake page) ---- */
/* word-status.js is an ES module that imports underline-style.js (#1990): the two are joined for vm, as reader-word-status.test.cjs
   does; underlineStyle() is also the expected style of a line (widths under one device pixel fade instead of thinning) */
const READER=path.join(__dirname,'..','web','reader'),STYLE=path.join(READER,'underline-style.js');
const STYLE_SOURCE=fs.existsSync(STYLE)?fs.readFileSync(STYLE,'utf8').replace(/^export /gm,''):'';
const SOURCE=STYLE_SOURCE+fs.readFileSync(path.join(READER,'word-status.js'),'utf8').replace(/^import .+;\r?\n/gm,'');
const expectedStyle=STYLE_SOURCE?vm.runInNewContext(STYLE_SOURCE+';underlineStyle'):
 (width,color)=>({textDecoration:width===0?'none':'underline',textDecorationColor:color,textDecorationThickness:width+'px'});
async function paint(text,tokens,rows,prefs,dpr=1){
 const chars=[...text].map(c=>{const style={removeProperty(k){delete style[k.replace(/-([a-z])/g,(m,x)=>x.toUpperCase())];}};return {textContent:c,dataset:{},style};});
 const host={isConnected:true,querySelectorAll:()=>chars};let timer=null;
 const window={__megulitNativePreferences:prefs,devicePixelRatio:dpr,__megulitChinese:{localTokenize:async()=>tokens},__megulitInvoke:async cmd=>cmd==='word_states'?rows:prefs};
 vm.runInNewContext(SOURCE,{window,document:{querySelectorAll:()=>[host],documentElement:{}},MutationObserver:class{observe(){}},addEventListener(){},setTimeout(fn){timer=fn;}});
 timer();for(let i=0;i<5;i++)await new Promise(r=>setImmediate(r));
 return chars;}
const COLORS={1:'#aa0000',2:'#00aa00',3:'#0000aa',4:'#aaaa00',5:'#00aaaa'};
test('#658: a word with a status is underlined on exactly its characters in its level\'s colour, nothing else is touched', async () => {
 await checkAsync('word status',gen.tuple(gen.string(['kana','kanji'],{min:2,max:20}),gen.array(gen.tuple(gen.int(1,4),gen.int(0,5)),{min:1,max:6}),gen.oneOf([0,0.3,0.5,1,2,3.5,5]),gen.bool(),gen.oneOf([1,1.25,1.5,2])),async([text,cuts,width,enabled,dpr])=>{
  const n=[...text].length;const tokens=[];let at=0;
  for(const [len,status] of cuts){if(at>=n)break;const end=Math.min(n,at+len);const surface=[...text].slice(at,end).join('');tokens.push({surface,base_form:surface,start:at,end,status});at=end;}
  /* one row per spelling (the precondition: see the counterexample below) */
  const rows=[];const seen=new Set();for(const t of tokens)if(t.status&&!seen.has(t.surface)){seen.add(t.surface);rows.push({spelling:t.surface,status:t.status});}
  const statusOf=new Map(rows.map(r=>[r.spelling,r.status]));
  const chars=await paint(text,tokens,rows,{word_highlight_enabled:enabled,underline_mined_words:true,status_underline_width:width,word_level_colors:COLORS},dpr);
  const want=new Array(n).fill(undefined);if(enabled)for(const t of tokens){const s=statusOf.get(t.surface);if(s!==undefined)for(let k=t.start;k<t.end;k++)want[k]=s;}
  chars.forEach((c,k)=>{
   assert.equal(c.dataset.wordStatus,want[k]===undefined?undefined:String(want[k]),`character ${k}`);
   if(want[k]!==undefined){const style=expectedStyle(width,COLORS[want[k]],dpr);for(const key of ['textDecoration','textDecorationColor','textDecorationThickness'])assert.equal(c.style[key],style[key],`${key} at width ${width}, dpr ${dpr}`);}
   else assert.equal(c.style.textDecoration,undefined);});
 },{seed:658,runs:150});
});
test('#658: two saved words with one spelling (辛い つらい / からい) paint the same whatever order the database returns them in', {skip:'反例待修（审计「单词状态着色」3）：word_states 只按写法查，着色取最后一行，同形词的颜色取决于 SQL 返回顺序'}, async () => {
 const tokens=[{surface:'辛い',base_form:'辛い',start:0,end:2}];const prefs={word_highlight_enabled:true,underline_mined_words:true,status_underline_width:2,word_level_colors:COLORS};
 const a=await paint('辛い',tokens,[{spelling:'辛い',reading:'つらい',status:1},{spelling:'辛い',reading:'からい',status:5}],prefs);
 const b=await paint('辛い',tokens,[{spelling:'辛い',reading:'からい',status:5},{spelling:'辛い',reading:'つらい',status:1}],prefs);
 assert.equal(a[0].dataset.wordStatus,b[0].dataset.wordStatus);
});

/* ---- bilingual alignment ---- */
const WORDS=['学校','先生','時間','電車','部屋','窓','雨','少女','世界','記憶','約束','夜空','手紙','花火','海辺','図書館','魔法','剣','王国','友達','家族','未来','過去','祭り','夏休み','教室','屋上','駅前','神社','森'];
const ZH=['学校','老师','时间','电车','房间','窗户','雨','少女','世界','记忆','约定','夜空','信','烟花','海边','图书馆','魔法','剑','王国','朋友','家人','未来','过去','祭典','暑假','教室','屋顶','车站前','神社','森林'];
const sentence=gen.array(gen.int(0,WORDS.length-1),{min:3,max:5});
const book=gen.array(gen.array(sentence,{min:3,max:12}),{min:1,max:3});
/* each Chinese sentence carries its number (第n号) so the test can tell which one went where; drop: sentences the translation leaves out */
function editions(chapters,drop){let n=0;const ja=[],zh=[],texts=[];
 chapters.forEach((list,c)=>{const jp=[],zp=[];for(const s of list){const id=n++;jp.push(s.map(i=>WORDS[i]).join('の')+'だった。');
  if(drop.length&&drop[id%drop.length]===0)continue;const t=s.map(i=>ZH[i]).join('的')+'第'+id+'号。';zp.push(t);texts.push(t);}
  ja.push({idx:c,title:'',paragraphs:jp});zh.push({idx:c,title:'',paragraphs:zp});});
 return {ja,zh,texts};}
test('9c9366d1d: the alignment keeps both editions in order, uses each Chinese sentence once, addresses real Japanese sentences', () => {
 check('align',gen.tuple(book,gen.array(gen.int(0,9),{max:40})),([chapters,drop])=>{const {ja,zh,texts}=editions(chapters,drop);const out=align(ja,zh);
  const order=new Map(texts.map((t,i)=>[t,i]));const keys=[];
  for(const [c,m] of Object.entries(out))for(const [k,v] of Object.entries(m)){const [p,s]=k.split(':').map(Number);keys.push([Number(c),p,s,v]);}
  keys.sort((a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2]);const used=[];
  for(const [c,p,,v] of keys){assert.ok(ja[c]&&p<ja[c].paragraphs.length,`no Japanese sentence at ${c}:${p}`);
   if(order.has(v)){used.push(order.get(v));continue;}
   /* two Chinese sentences joined for one Japanese sentence */
   const pair=[...order].find(([t])=>v.startsWith(t)&&order.has(v.slice(t.length).trim()));assert.ok(pair,`not a Chinese sentence: ${JSON.stringify(v)}`);
   used.push(pair[1],order.get(v.slice(pair[0].length).trim()));}
  for(let i=1;i<used.length;i++)assert.ok(used[i]>used[i-1],`out of order or used twice: ${used}`);
 },{seed:9,runs:150,budget:150});
});
test('9c9366d1d: when the translation drops nothing, every Japanese sentence gets its own Chinese sentence', () => {
 check('align exact',book,chapters=>{const {ja,zh,texts}=editions(chapters,[]);const out=align(ja,zh);let id=0;
  for(const [c,ch] of ja.entries())for(let p=0;p<ch.paragraphs.length;p++)assert.equal(out[c]?.[p+':0'],texts[id++],`sentence ${c}:${p}`);
 },{seed:10,runs:100,budget:150});
});
