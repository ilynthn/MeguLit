// SPDX-License-Identifier: GPL-3.0-or-later
/* 不许盲操 (docs/settings-design.md, 2026-12-07; owner: 「好多东西都是盲操」「能配和确实需要真实可互动可视化即时反馈更好的地方就都加上」).
   A small stage on top of each page whose settings show somewhere else: it is drawn from the form's own controls and redrawn on
   every input, nothing is saved by it. Pointing at a setting lights the part of the stage it changes ([data-part].is-hot).
   查词与单词高亮 follows web/reader/word-status.js: a collected word is underlined in its level colour at the set width (web/reader/underline-style.js), and only
   while 词汇高亮 and 标记已收录单词 are both on. The words and definitions on the stages are samples, marked as such. */
import {underlineStyle} from './reader/underline-style.js';
import {reviewCardHTML,definitions} from './review-card.js';
import {messages} from './i18n.js';
const T=(zh,en,ja)=>({zh,en,ja});
const W={
 sample:T('示意','Sample','サンプル'),
 lookup:T('游戏里的一句台词','A line in the game','ゲーム内の台詞'),click:T('单击词语打开点读卡','Click a word to open its card','単語をクリックでカードを開く'),hover:T('鼠标停在词上打开点读卡','Rest the pointer on a word to open its card','単語にポインターを置くとカードを開く'),
 levels:[T('新收录','New','新規'),T('学习中','Learning','学習中'),T('熟悉','Familiar','なじみ'),T('掌握','Known','習得'),T('精通','Mastered','熟達')],off:T('单词标记已关','Word marks are off','単語の印はオフ'),
 log:T('「历史」里的对话记录','The dialogue log in History','「履歴」の会話ログ'),paused:T('不再保存新读的台词','New lines are not kept','新しい台詞は保存されません'),
 card:T('新做的一张卡','A new card','新しいカード'),front:T('正面','Front','表'),back:T('背面','Back','裏'),deck:T('存进单词本','Goes into word book','入れる単語帳'),game:T('游戏','Games','ゲーム'),gameTitle:T('作品名','Work title','作品名'),
 voice:T('游戏原声','Game voice','ゲーム音声'),tts:T('朗读','Read aloud','読み上げ'),isolated:T('已去背景音乐','Music removed','BGM 除去済み'),shot:T('游戏截图','Game picture','ゲーム画像'),noAudio:T('不带语音','No audio','音声なし'),
 library:T('库里的卡片','Cards in the library','ライブラリのカード'),adult:T('成人向封面已遮住','Adult cover hidden','成人向け表紙は隠しています'),spoiler:T('剧透','spoiler','ネタバレ'),
 hiddenTags:T('+{n} 个剧透标签已藏','+{n} spoiler tags hidden','ネタバレタグ {n} 件を非表示'),series:T('系列 · 4 部','Series · 4','シリーズ · 4 作'),apart:T('4 部分开显示','4 shown apart','4 作を別々に表示'),
 shots:T('卡背：截下的场景','Card back: saved scenes','カード裏：保存した場面'),only:T('只管理和启动，不开伴读','Manage and launch only, no reader','管理と起動のみ（読書なし）'),
 card2:T('点一个词弹出的点读卡','The card a clicked word opens','単語をクリックで開くカード'),source:T('释义','Definition','語義'),context:T('这句里','In this line','この文では'),
 auto:T('改语速、音量后自动试听一句','Changing speed or volume plays a line','速さ・音量を変えると 1 文試聴します')
};
const pick=(w,l)=>w[l]||w.zh;
const fill=(s,n)=>s.replace('{n}',n);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function valueOf(form,key){const e=form.elements.namedItem(key);if(!e)return undefined;return e.type==='checkbox'?e.checked:e.value;}
function stage(caption,locale,body,extra=''){const box=document.createElement('figure');box.className='sc-stage';
 box.innerHTML=`<figcaption class="sc-stage-cap"><span>${esc(pick(caption,locale))} <small>· ${esc(pick(W.sample,locale))}</small></span>${extra}</figcaption>${body}`;return box;}
/* pointing at (or tabbing into) a setting lights the parts of the stage it changes */
function hover(form,box,map){for(const [key,parts] of Object.entries(map)){const row=form.elements.namedItem(key)?.closest('.settings-row');if(!row)continue;
 const light=on=>box.querySelectorAll(parts.map(p=>`[data-part~="${p}"]`).join(',')).forEach(e=>e.classList.toggle('is-hot',on));
 row.addEventListener('pointerenter',()=>light(true));row.addEventListener('pointerleave',()=>light(false));row.addEventListener('focusin',()=>light(true));row.addEventListener('focusout',()=>light(false));}}
function live(form,paint){form.addEventListener('input',paint);form.addEventListener('change',paint);paint();}
function place(form,box,before){const row=before&&form.elements.namedItem(before)?.closest('.settings-row');if(row){row.before(box);return box;}const panel=form.querySelector('[data-page-panel]');(panel||form).prepend(box);return box;}

/* 查词与单词高亮 */
function lookup(form,l){
 const words=[['漆黒',0],['の',-1],['闇',2],['より',-1],['暗き',1],['深紅',4],['の',-1],['混淆',-1],['を',-1],['望み',3],['たもう',-1]];
 const box=place(form,stage(W.lookup,l,`<p class="pv-line" data-part="w">「${words.map(([w,n])=>n<0?esc(w):`<span class="pv-w" data-level="${n}" data-part="w c${n}">${esc(w)}</span>`).join('')}」</p>
  <p class="pv-legend">${W.levels.map((name,n)=>`<span class="pv-chip" data-part="c${n}"><i data-level="${n}"></i>${esc(pick(name,l))}</span>`).join('')}<span class="pv-note" data-part="w" hidden>${esc(pick(W.off,l))}</span></p>`,
  `<span class="pv-mode" data-part="mode"></span>`));
 box.classList.add('pv-lookup');
 live(form,()=>{const on=valueOf(form,'word_highlight_enabled')&&valueOf(form,'underline_mined_words'),width=Math.max(0,Math.min(5,Number(valueOf(form,'status_underline_width'))||0));
  for(const n of [0,1,2,3,4]){const color=valueOf(form,`word_level_colors.${n}`)||'';box.querySelectorAll(`[data-level="${n}"]`).forEach(e=>{if(e.tagName==='I'){e.style.background=color;return;}
   Object.assign(e.style,underlineStyle(on?width:0,color,window.devicePixelRatio));});}
  box.querySelector('.pv-note').hidden=!!on;box.querySelector('.pv-mode').textContent=pick(valueOf(form,'lookup_mode')==='hover'?W.hover:W.click,l);});
 hover(form,box,{lookup_mode:['mode'],word_highlight_enabled:['w'],underline_mined_words:['w'],status_underline_width:['w'],...Object.fromEntries([0,1,2,3,4].map(n=>[`word_level_colors.${n}`,[`c${n}`]]))});
 return box;
}
/* 复习: what 学习 → 复习 really does (2026-12-08, owner: 「看不懂这边设置到底是干啥的 我知道是 anki 但是我也不知道 这东西到底咋设置好有啥用」).
   Its two sources (web/app.js review): Anki 复习 drives Anki's own review through AnkiConnect (services/anki-review.cjs
   guiDeckReview), so Anki schedules it and its daily limits are set on the review page; 本地复习 (web/app.js localReview) goes
   through every saved word, newest first, with no schedule. The 本地复习 card is drawn by the page's own template. */
const R={
 anki:T('Anki 复习','Anki review','Anki 復習'),local:T('本地复习','Local review','ローカル復習'),
 default:T('默认','Default','既定'),noAnki:T('不用 Anki','No Anki needed','Anki 不要'),
 what:T('复习什么','What','内容'),when:T('多久一次','How often','間隔'),needs:T('需要','Needs','必要'),record:T('记录','Records','記録'),
 ankiRecord:T('答卡直接记进 Anki，和在 Anki 里复习一样','Answers go straight into Anki, the same as reviewing in Anki','答えはそのまま Anki に記録され、Anki で復習したのと同じです'),
 localRecord:T('每过一个词记一次复习，算进你的复习次数','Each word you pass counts as one review in your totals','1 語進むごとに復習 1 回として記録されます'),
 ankiWhat:T('你选的 Anki 牌组里今天到期的卡；默认就是「Anki 制卡」存卡的牌组','Cards due today in the Anki deck you pick; by default the deck your Anki cards are saved to','選んだ Anki デッキで今日が期限のカード。既定は「Anki カード」の保存先デッキです'),
 ankiWhen:T('Anki 自己的间隔重复：答得越顺，下次隔得越久，点「重来」很快再出。每天出多少张，在复习页点「每日上限」改','Anki\'s own spaced repetition: the easier a card, the longer until it returns; Again brings it back soon. How many a day: Daily limits on the review page','Anki 自身の間隔反復：よく覚えているほど次は先に、「もう一度」ならすぐまた出ます。1 日の枚数は復習ページの「1日の上限」で変更'),
 ankiNeeds:T('电脑上装了 Anki 和 AnkiConnect 插件，连接在「Anki 制卡」里设置','Anki and its AnkiConnect add-on on this PC; the connection is set in Anki cards','この PC の Anki と AnkiConnect アドオン。接続は「Anki カード」で設定'),
 localWhat:T('你在 MeguLit 收藏的单词（「学习 → 单词」里的），新收的在前','The words you saved in MeguLit (Study → Words), newest first','MeguLit で登録した単語（「学習 → 単語」）、新しい順'),
 localWhen:T('不排期：每次打开都从第一个过到最后一个','No schedule: each time it goes from the first word to the last','スケジュールなし：開くたびに最初の単語から最後まで'),
 caption:T('「学习 → 复习」里的两种复习','The two kinds of review in Study → Review','「学習 → 復習」の 2 種類の復習'),
 open:T('打开复习','Open review','復習を開く'),ankiSettings:T('Anki 制卡设置','Anki card settings','Anki カードの設定'),
 word:{spelling:'漆黒',reading:'しっこく',definition:T('漆黑，乌黑','jet black, pitch dark','真っ黒でつやのあること')},
 mine:T('你的单词本里最新的一个，共 {n} 个','Your newest saved word, {n} in all','登録単語の最新 1 語（全 {n} 語）'),
 example:T('示例：你还没有收藏单词','Example: you have no saved words yet','例：まだ登録単語がありません')
};
function study(form,l,content,api){
 const labels=messages[l]||messages.zh,fact=(k,v)=>`<div><dt>${esc(pick(R[k],l))}</dt><dd>${esc(pick(v,l))}</dd></div>`;
 /* the card 本地复习 opens on: the newest saved word and the real count (the same api('vocabulary') list), or a marked example */
 const draw=(word,total)=>{const real=!!word;word=word||{spelling:R.word.spelling,reading:R.word.reading,definition:pick(R.word.definition,l)};
  return `<small class="pv-real-note" data-real="${real}">${esc(real?fill(pick(R.mine,l),total):pick(R.example,l))}</small><div class="pv-real" inert aria-hidden="true">${reviewCardHTML({spelling:word.spelling,reading:word.reading,definition:word.definition,index:0,total:total||1,revealed:true,labels,esc})}</div>`;};
 const box=place(form,stage(R.caption,l,`<div class="pv-modes">
  <section class="pv-mode" data-mode="anki"><header class="pv-mode-head"><b>${esc(pick(R.anki,l))}</b><em class="pv-tag">${esc(pick(R.default,l))}</em></header>
   <dl class="pv-facts">${fact('what',R.ankiWhat)}${fact('when',R.ankiWhen)}${fact('record',R.ankiRecord)}${fact('needs',R.ankiNeeds)}</dl>
   <p class="pv-mode-foot"><button type="button" class="gm-link" data-open="anki">${esc(pick(R.ankiSettings,l))} →</button></p></section>
  <section class="pv-mode" data-mode="local"><header class="pv-mode-head"><b>${esc(pick(R.local,l))}</b><em class="pv-tag is-quiet">${esc(pick(R.noAnki,l))}</em></header>
   <div class="pv-mode-body"><div class="pv-real-wrap">${draw(null,1)}</div>
   <dl class="pv-facts">${fact('what',R.localWhat)}${fact('when',R.localWhen)}${fact('record',R.localRecord)}</dl></div></section></div>`,
  `<button type="button" class="gm-link" data-open="review">${esc(pick(R.open,l))} →</button>`));
 box.classList.add('pv-review');
 api?.('vocabulary').then(words=>{const w=Array.isArray(words)&&words[0];if(w&&box.isConnected)box.querySelector('.pv-real-wrap').innerHTML=draw({spelling:w.spelling,reading:w.reading,definition:definitions(w.definitions)},words.length);}).catch(()=>{});
 box.querySelector('[data-open=review]').addEventListener('click',()=>dispatchEvent(new CustomEvent('megulit-open-route',{detail:{route:'learning',tab:'review'}})));
 box.querySelector('[data-open=anki]').addEventListener('click',()=>(content?.closest('.main')||document).querySelector('.settings-nav [data-section="anki"]')?.click());
 return box;
}
/* 阅读历史 */
function reader(form,l){
 const lines=[['めぐみん','黒より黒く、闇より暗き漆黒に','比黑色更黑，比黑暗更暗的漆黑'],['カズマ','おい、ここで撃つなよ！','喂，别在这儿放啊！']];
 const box=place(form,stage(W.log,l,`<div class="pv-log" data-part="log">${lines.map(([who,ja,zh])=>`<div class="pv-entry"><small>${esc(who)}</small><p class="pv-ja">${esc(ja)}</p><p class="pv-tr" data-part="order">${esc(zh)}</p></div>`).join('')}<span class="pv-paused" data-part="save">${esc(pick(W.paused,l))}</span></div>`));
 box.classList.add('pv-reader');
 live(form,()=>{const log=box.querySelector('.pv-log');log.style.fontFamily=`"${String(valueOf(form,'history_font_family')||'Yu Gothic').replace(/["\\]/g,'')}",sans-serif`;
  log.style.fontSize=(Number(valueOf(form,'history_font_size'))||16)+'px';log.style.lineHeight=String(Number(valueOf(form,'history_line_height'))||1.9);
  log.classList.toggle('is-inverted',!!valueOf(form,'sentence_window_inverted'));box.querySelector('.pv-paused').hidden=valueOf(form,'history_enabled')!==false;});
 hover(form,box,{history_font_family:['log'],history_font_size:['log'],history_line_height:['log'],sentence_window_inverted:['order'],history_enabled:['save']});
 return box;
}
/* Anki 制卡 */
function anki(form,l){
 const box=place(form,stage(W.card,l,`<div class="pv-anki"><div class="pv-face" data-part="front"><small>${esc(pick(W.front,l))}</small><b class="pv-term">漆黒</b></div>
  <div class="pv-face" data-part="back"><small>${esc(pick(W.back,l))}</small><b class="pv-term">漆黒 <em>しっこく</em></b><p>漆黑，乌黑</p><p class="pv-ex">「黒より黒く、闇より暗き漆黒に」</p>
   <p class="pv-media"><span class="pv-audio" data-part="audio"></span><span class="pv-shot" data-part="shot">${esc(pick(W.shot,l))}</span></p></div></div>`,
  `<span class="pv-deck-name" data-part="deck"></span>`));
 box.classList.add('pv-ankistage');
 live(form,()=>{const audio=!!valueOf(form,'ankiAudio'),game=!!valueOf(form,'ankiGameMedia'),isolate=!!valueOf(form,'ankiVoiceIsolate');
  const split=valueOf(form,'ankiDeckSplit');
  box.querySelector('.pv-deck-name').textContent=`${pick(W.deck,l)}「${[...String(valueOf(form,'ankiDeck')||'MeguLit').split('::'),...(split==='none'?[]:[pick(W.game,l)]),...(split==='work'?[pick(W.gameTitle,l)]:[])].join(' › ')}」`;
  const a=box.querySelector('.pv-audio');a.textContent=audio?`♪ ${pick(game?W.voice:W.tts,l)}${game&&isolate?' · '+pick(W.isolated,l):''}`:pick(W.noAudio,l);a.classList.toggle('is-off',!audio);
  box.querySelector('.pv-shot').hidden=!game;});
 hover(form,box,{ankiDeck:['deck'],ankiDeckSplit:['deck'],ankiModel:['deck','back'],ankiAudio:['audio'],ankiGameMedia:['audio','shot'],ankiVoiceIsolate:['audio']});
 return box;
}
/* 游戏库 */
function library(form,l){
 const box=place(form,stage(W.library,l,`<div class="pv-shelf"><div class="pv-cover" data-part="tags"><span class="pv-art" style="--pv-a:#5a2434;--pv-b:#23304a"></span><b>恋×シンアイ彼女</b><p class="pv-tags"><span>纯爱</span><span>校园</span><span class="pv-spoil">${esc(pick(W.spoiler,l))}</span><small class="pv-hidden-tags"></small></p></div>
  <div class="pv-cover" data-part="adult"><span class="pv-art is-adult" style="--pv-a:#6b2a45;--pv-b:#2a1a30"></span><b>18+</b><small class="pv-adult-note">${esc(pick(W.adult,l))}</small></div>
  <div class="pv-cover" data-part="series"><span class="pv-art pv-series" style="--pv-a:#7a4a2a;--pv-b:#2a3a4a"></span><b>NEKOPARA</b><small class="pv-series-note"></small></div>
  <div class="pv-cover" data-part="shots"><span class="pv-art" style="--pv-a:#2a4a4a;--pv-b:#3a2440"></span><b>${esc(pick(W.shots,l))}</b><span class="pv-strip"><i></i><i></i><i></i></span></div></div>
  <p class="pv-mode-note" data-part="mode">${esc(pick(W.only,l))}</p>`));
 box.classList.add('pv-library');
 live(form,()=>{const spoil=!!valueOf(form,'spoilerTags');box.querySelector('.pv-spoil').hidden=!spoil;box.querySelector('.pv-hidden-tags').textContent=spoil?'':fill(pick(W.hiddenTags,l),1);
  const adult=!!valueOf(form,'nsfw');box.querySelector('.is-adult').classList.toggle('is-shown',adult);box.querySelector('.pv-adult-note').hidden=adult;
  const series=!!valueOf(form,'autoSeries');box.querySelector('.pv-series').classList.toggle('is-stacked',series);box.querySelector('.pv-series-note').textContent=pick(series?W.series:W.apart,l);
  box.querySelector('[data-part=shots]').classList.toggle('is-off',!valueOf(form,'sceneShots'));box.querySelector('.pv-mode-note').hidden=!valueOf(form,'libraryOnly');});
 hover(form,box,{nsfw:['adult'],spoilerTags:['tags'],autoSeries:['series'],sceneShots:['shots'],libraryOnly:['mode']});
 return box;
}
/* 辞典与分词: what the chosen sources put on the card */
const DEFS={local:T('〔名·形动〕漆黑，乌黑。','[n./adj.] jet black, pitch dark.','〔名・形動〕真っ黒。'),moji:T('【名·形动】漆黑；乌黑发亮。','[n./adj.] jet black; glossy black.','【名・形動】真っ黒でつやのあること。'),
 weblio:T('漆を塗ったように黒くてつやのあること。','漆を塗ったように黒くてつやのあること。','漆を塗ったように黒くてつやのあること。'),ai:T('漆黑。这里用来形容黑暗之深，带中二咏唱的夸张语气。','Jet black. Here it stresses how deep the darkness is, in a grandiose chanting tone.','漆黒。ここでは闇の深さを大げさな詠唱口調で強調しています。')};
function dictionary(form,l){
 const box=place(form,stage(W.card2,l,`<div class="pv-lookcard"><b class="pv-term">漆黒 <em>しっこく</em></b><p data-part="def"><small class="pv-src" data-src="def"></small><span class="pv-def"></span></p>
  <p data-part="ctx"><small class="pv-src" data-src="ctx"></small><span>${esc(pick(T('形容黑暗深到极点，是咏唱里的夸张说法。','The darkness at its deepest; a grandiose chant.','闇の深さを極端に言う、詠唱の誇張表現です。'),l))}</span></p></div>`),'contextProvider');
 box.classList.add('pv-dict');
 const label=key=>{const s=form.elements.namedItem(key);return s?.selectedOptions?.[0]?.textContent.replace(/\s*[（(][^（()）]*[)）]\s*$/,'')||'';};
 live(form,()=>{const p=valueOf(form,'lookupProvider')||'local';box.querySelector('.pv-def').textContent=pick(DEFS[['local','moji','weblio'].includes(p)?p:'ai'],l);
  box.querySelector('[data-src=def]').textContent=`${pick(W.source,l)} · ${label('lookupProvider')}`;box.querySelector('[data-src=ctx]').textContent=`${pick(W.context,l)} · ${label('contextProvider')}`;});
 hover(form,box,{lookupProvider:['def'],contextProvider:['ctx']});
 return box;
}
/* 朗读语音: a changed speed or volume is heard at once, through the page's own 试听 (web/speech-settings.js), once voices are loaded */
function speech(form,l,content){
 const choices=content.querySelector('.speech-choices'),preview=choices?.querySelector('[data-preview]'),voice=choices?.querySelector('[data-voice]');if(!preview)return null;
 const idle=preview.textContent;
 const note=document.createElement('small');note.className='sc-sub pv-auto';note.textContent=pick(W.auto,l);preview.closest('.speech-preview-actions')?.append(note);
 for(const key of ['aivisSpeed','aivisVolume'])form.elements.namedItem(key)?.addEventListener('change',()=>{if(voice&&!voice.disabled&&!preview.disabled&&preview.textContent===idle)preview.click();});
 return note;
}
const PAGES={lookup,study,reader,anki,library,dictionary};
export function mountPreviews({form,section,locale='zh',content,api}){
 const l=['zh','en','ja'].includes(locale)?locale:'zh';
 if(section==='speech')return speech(form,l,content);
 return form&&PAGES[section]?PAGES[section](form,l,content,api):null;
}
