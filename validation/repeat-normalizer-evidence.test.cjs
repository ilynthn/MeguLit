// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Counterexamples the property tests of hook text de-duplication found (docs/assumptions-audit.md「hook 文本去重」6 and 7):
   1. a stream that draws every line once learned "every line ×3" from lines that repeat a stretch inside themselves, and then
      cut the next such line: 「ねえねえねえ」「ほらほらほら」「待って待って待って」 showed the third as 「待って」. A copy of the
      whole line starts the block; a stretch inside the line comes after its opening bracket or first words, and is no evidence.
   2. per-character doubling was compared by UTF-16 unit: a doubled line with a kanji outside the BMP (𠮷, 𩸽) was shown doubled.
   The streams that do repeat (E215 サノバウィッチ ×4, Krkr2wcs ×2, per-character doubling) still lose their copies. */
const test=require('node:test'),assert=require('node:assert/strict');
const {RepeatNormalizer,charFactor}=require('../core/repeat-normalizer.cjs');

function rng(seed){let s=seed>>>0;return()=>{s=(s+0x6D2B79F5)>>>0;let t=s;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296;};}
const LETTERS=[...'あいうかきくしたてなのはまやよらりるをんアイウカキクシタテナノハマヤラリル日本語漢字学生先時間人今何明後走道'];

test('a stream of lines that repeat a stretch inside them shows every line as written', () => {
 const n=new RepeatNormalizer();
 const lines=['「ねえねえねえ」','「ほらほらほら」','「待って待って待って」','「本当に本当に本当に？」','「ごめんごめんごめん」','そうだそうだそうだ、と皆が言った。'];
 assert.deepEqual(lines.map(l=>n.normalize('s',l)),lines);
});

test('generated: lines with an inner stretch drawn 2-4 times pass unchanged on a stream that draws each line once', () => {
 const r=rng(20261208);const pick=()=>LETTERS[Math.floor(r()*LETTERS.length)];
 for(let run=0;run<300;run++){
  const n=new RepeatNormalizer();const k=2+Math.floor(r()*3);
  for(let i=0;i<8;i++){
   const word=Array.from({length:2+Math.floor(r()*3)},pick).join('');const tail=Array.from({length:Math.floor(r()*4)},pick).join('');
   const line=(r()<.5?'「':'')+(r()<.5?pick():'')+word.repeat(k)+tail+(r()<.5?'」':'。');
   assert.equal(n.normalize('s',line),line,`run ${run}, line ${i}`);}}
});

test('streams that do repeat still lose their copies once learned (from the fourth line on)', () => {
 const n=new RepeatNormalizer();
 const lines=['だが、それは現れた。','唐突に出現して、人間の世界を全てひっくり返した。','そこには何もなかった。','誰もが信じていた。','今日も明日も明後日も、こんな日々が続く。'];
 const out=lines.map(l=>n.normalize('twice',l+'　'+l+'　'));
 assert.deepEqual(out.slice(3),lines.slice(3).map(l=>l+'　'));
 /* E215: Japanese ×4 (twice with the game's line breaks), then two language tracks ×2 */
 const four=new RepeatNormalizer();
 const block=l=>l.replace('、','、\n')+l.replace('、','、\n')+l+l+'但是，那个出现了。'.repeat(2)+'但是，那個出現了。'.repeat(2);
 const x4=['だが、それは現れた。','唐突に出現して、人間の世界を全てひっくり返した。','そこには、何もなかった。','きっと、明日は来る。'].map(l=>four.normalize('x4',block(l)));
 assert.equal(x4[3].replace(/\n/g,''),'きっと、明日は来る。');
 /* one block is enough when a long line is drawn 3+ times */
 const strong=new RepeatNormalizer();const long='唐突に出現して、人間の世界を全てひっくり返した。';
 assert.equal(strong.normalize('s',long.repeat(3)),long);
});

test('a doubled line with kanji outside the BMP is undone by character', () => {
 const doubled=s=>[...s].map(c=>c+c).join('');
 assert.equal(charFactor(doubled('𠮷野家の牛丼はうまい')),2);
 for(const line of ['𠮷野家の牛丼はうまいと思う','𩸽の干物を焼いて食べた','吉野家の牛丼はうまいと思う']){
  const n=new RepeatNormalizer();assert.equal(n.normalize('s',doubled(line)),line);}
 assert.equal(charFactor('𠮷𠮷野'),1);
});
