// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Property tests of hook text de-duplication (docs/bug-ledger.md, docs/assumptions-audit.md「hook 文本去重」). The fixes behind
   them each pinned one frame; these hold the invariant over generated frames:
   - 782ae48b2 (千恋＊万花: one KiriKiri frame held the sentence six times) and #1128 (死に逝く君、館に芽吹く憎悪（濒死之君、馆中萌芽的憎恶）:
     「……焼き過ぎたか」 twice inside a longer frame): a whole sentence drawn k times is drawn once — replaying a frame is stable;
   - E215 (サノバウィッチ（魔女的夜宴）: EmbedKrkrZ sent every line ×4): a stream that repeats every line by the same factor
     gives each line back once, after the stream has shown it does so;
   - 66c95bd37 (「今日も明日も明後日も」 lost 「日も明」) and the 2026-11-15 fix (「そして――殺人――――。」): what the line itself
     repeats inside it is kept on such a stream;
   - nothing is removed on string equality alone: a stream of different lines passes unchanged, and collapse never
     returns more text than it was given, nor changes its answer when run on its own output.
   Seeds and counts are fixed; MEGULIT_PROP_SEED / MEGULIT_PROP_RUNS change them for a local hunt. */
const test=require('node:test'),assert=require('node:assert/strict');
const {check,gen}=require('./helpers/prop.cjs');
const {collapse,variant,key}=require('../core/line-once.js');
const {RepeatNormalizer,runs}=require('../core/repeat-normalizer.cjs');

const STOPS=['。','！','？','……。','」'];
/* letters only (no ー, which line-once does not count as a letter: a sentence needs 3 letters to count as a repeat) */
const LETTERS=[...'あいうかきくしたてなのはまやよらりるをんっアイウカキクシタテナノハマヤラリル日本語漢字学生先時間人今何明後殺志那都荘行欲車内走道靴男遅'];
/* a sentence: 3+ letters (kana / kanji), maybe an inner stretch the line repeats itself (日も明日も明), then a stop or a quote */
const sentenceGen=gen.tuple(gen.string(LETTERS,{min:3,max:10}),gen.string(LETTERS,{min:2,max:3}),gen.int(0,3),gen.oneOf(STOPS));
const sentence=([body,inner,times,stop])=>{const mid=inner.repeat(times);const text=body.slice(0,2)+mid+body.slice(2);return stop==='」'?'「'+text+'」':text+stop;};

test('782ae48b2 #1128: a whole sentence drawn 2-6 times in one frame is drawn once', () => {
 check('collapse(s^k)=s',gen.tuple(sentenceGen,gen.int(2,6)),([s,k])=>{
  const line=sentence(s);const out=collapse(line.repeat(k));
  assert.equal(out.text,line);assert.equal(out.collapsed,true);
 },{seed:20261119,runs:400});
});

test('782ae48b2: collapse never returns more text than the frame and is stable on its own output', () => {
 check('collapse shrinks and is idempotent',gen.string(['kana','kanji','punct','ascii'],{max:36}),text=>{
  const once=collapse(text).text;
  assert.ok([...key(once)].length<=[...key(text)].length,`grew: ${JSON.stringify(once)}`);
  assert.equal(collapse(once).text,once);
 },{seed:7,runs:1500,budget:400});
});

test('782ae48b2: a frame of different sentences is drawn as it came', () => {
 check('distinct sentences unchanged',gen.array(sentenceGen,{min:1,max:5}),list=>{
  const lines=list.map(sentence);
  /* the precondition: no two of them are the same sentence in kanji / kana form, and none is the start of a later one */
  for(let i=0;i<lines.length;i++)for(let j=0;j<lines.length;j++)if(i!==j&&(variant(lines[i],lines[j])||key(lines[j]).startsWith(key(lines[i]).slice(0,-1))))return;
  const frame=lines.join('');assert.equal(collapse(frame).text,frame);
 },{seed:11,runs:600,budget:400});
});

test('variant() is symmetric', () => {
 check('variant(a,b)=variant(b,a)',gen.tuple(gen.string(['kana','kanji','punct'],{max:10}),gen.string(['kana','kanji','punct'],{max:10})),([a,b])=>{
  assert.equal(variant(a,b),variant(b,a));
 },{seed:3,runs:2000});
});

test('E215: runs() covers the block: its runs put back together are the text (line breaks aside)', () => {
 const flat=s=>s.replace(/[\r\n]+/g,'');
 check('runs cover',gen.string(['ascii','kana','kanji','control'],{max:40}),text=>{
  assert.equal(flat(runs(text).map(r=>r.raw.repeat(r.count)).join('')),flat(text));
 },{seed:5,runs:2000});
});

test('E215 66c95bd37: a stream drawing every line k times gives every line once, its own inner repeats kept', () => {
 check('repeating stream',gen.tuple(gen.array(sentenceGen,{min:6,max:10}),gen.int(2,4)),([list,k])=>{
  const n=new RepeatNormalizer();const lines=list.map(sentence);
  const out=lines.map(line=>n.normalize('stream',line.repeat(k)));
  /* the first `need` (3) lines are the evidence; from then on every line comes back once */
  for(let i=3;i<lines.length;i++)assert.equal(out[i],lines[i],`line ${i} of a ×${k} stream`);
 },{seed:215,runs:300,budget:300});
});

test('E215: a stream that does not repeat passes through unchanged (no removal on equality alone)', () => {
 check('plain stream unchanged',gen.array(sentenceGen,{min:1,max:12}),list=>{
  const n=new RepeatNormalizer();
  /* lines without a stretch repeated inside them; with one, see prop-repeat-inner.test.cjs */
  for(const line of list.map(([body,inner,,stop])=>sentence([body,inner,0,stop])))assert.equal(n.normalize('stream',line),line);
 },{seed:216,runs:400,budget:300});
});

test('782ae48b2 E215: well-formed text in, well-formed text out (no surrogate half cut off), and the empty frame stays empty', () => {
 check('well formed',gen.array(gen.tuple(gen.string(['astral','kana','kanji','punct','ascii'],{min:0,max:10}),gen.int(1,3)),{min:1,max:8}),list=>{
  const n=new RepeatNormalizer();
  for(const [s,k] of list){const frame=s.repeat(k);
   for(const out of [collapse(frame).text,n.normalize('stream',frame),...runs(frame).map(r=>r.raw)])assert.ok(out.isWellFormed(),`broken text ${JSON.stringify(out)} from ${JSON.stringify(frame)}`);}
 },{seed:17,runs:1500,budget:400});
 assert.equal(collapse('').text,'');assert.equal(collapse(null).text,'');
 const n=new RepeatNormalizer();assert.equal(n.normalize('stream',''),'');assert.equal(n.normalize('stream',undefined),undefined);
});

test('E215: the normalizer keeps a bounded memory, however many streams come and go', () => {
 const n=new RepeatNormalizer();
 for(let i=0;i<500;i++)n.normalize('stream '+i,'あいうえお');
 assert.ok(n.streams.size<=65,`${n.streams.size} streams remembered`);
 for(const st of n.streams.values())assert.ok(st.length<=n.window);
});
