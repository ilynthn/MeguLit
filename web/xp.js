/* SPDX-License-Identifier: GPL-3.0-or-later */
/* 2026-12-12 经验 in the interface. One level everywhere (owner: the profile's Lv and the grammar page's RANK did not
   agree, and the 红魔族 titles were a dropped plan): the numbers come from services/xp.cjs (bridge xp_state), the level
   and the rank names from reader-class.js, the same as the profile card.
   The learning pages share one meter on the Growth tab. Gains float up where they
   were earned; a level-up gets a short card (the class change at Lv.20 a larger one), which 设置 → 特效 can turn off. */
import {rankTitle,SCHOOLS,elementName,SCHOOL_LEVEL,classWords} from './reader-class.js';
import {fxPref} from './fx-prefs.js';

const W={
 zh:{xp:'经验',today:'今日',sectionToday:'本页今日',full:'今日已到上限',growth:'成长',toNext:n=>`离 Lv.${n} 还差`,levelUp:'升级',classUp:'可以转职了',classGo:'去转职',close:'继续',gain:n=>`+${n} 经验`,streak:n=>`连对 +${n}`,
  ctx:{reviewed:n=>`今日复习 ${n} 张`,kana:(h,k,of)=>`平假名 ${h} / ${of} · 片假名 ${k} / ${of}`,learned:n=>`已掌握 ${n} 课`,mastered:n=>`已掌握 ${n} 词`,steps:n=>`今日升级 ${n} 档`,collected:n=>`从阅读收录 ${n} 词`,sentences:n=>`已收藏 ${n} 句`,lookups:n=>`今日查词 ${n}`,trash:'恢复的词不会重复计经验'},
  sec:{read:'阅读',review:'复习',kana:'五十音',grammar:'语法',words:'单词',insights:'读过的词',sentences:'句子',dictionary:'词典',bonus:'奖励'},
  moment:{reached:n=>`到达 Lv.${n}`,next:(n,x)=>`下一级 Lv.${n} · 还差 ${x} 经验`}},
 ja:{xp:'経験値',today:'今日',sectionToday:'このページ 今日',full:'今日の上限に到達',growth:'成長',toNext:n=>`Lv.${n} まで`,levelUp:'レベルアップ',classUp:'転職できます',classGo:'転職する',close:'続ける',gain:n=>`+${n} 経験値`,streak:n=>`連続正解 +${n}`,
  ctx:{reviewed:n=>`今日の復習 ${n} 枚`,kana:(h,k,of)=>`ひらがな ${h} / ${of} · カタカナ ${k} / ${of}`,learned:n=>`習得 ${n} 課`,mastered:n=>`習得 ${n} 語`,steps:n=>`今日のランクアップ ${n}`,collected:n=>`読書から登録 ${n} 語`,sentences:n=>`保存 ${n} 文`,lookups:n=>`今日の検索 ${n}`,trash:'復元した語に経験値は重複して付きません'},
  sec:{read:'読書',review:'復習',kana:'五十音',grammar:'文法',words:'単語',insights:'読んだ語彙',sentences:'文',dictionary:'辞書',bonus:'ボーナス'},
  moment:{reached:n=>`Lv.${n} に到達`,next:(n,x)=>`次は Lv.${n} · あと ${x} 経験値`}},
 en:{xp:'XP',today:'Today',sectionToday:'Here today',full:'Daily limit reached',growth:'Growth',toNext:n=>`to Lv.${n}`,levelUp:'Level up',classUp:'Class change unlocked',classGo:'Change class',close:'Continue',gain:n=>`+${n} XP`,streak:n=>`streak +${n}`,
  ctx:{reviewed:n=>`${n} cards today`,kana:(h,k,of)=>`Hiragana ${h} / ${of} · Katakana ${k} / ${of}`,learned:n=>`${n} lessons mastered`,mastered:n=>`${n} words mastered`,steps:n=>`${n} steps up today`,collected:n=>`${n} words from reading`,sentences:n=>`${n} sentences saved`,lookups:n=>`${n} lookups today`,trash:'Restored words do not earn XP again'},
  sec:{read:'Reading',review:'Review',kana:'Kana',grammar:'Grammar',words:'Words',insights:'From reading',sentences:'Sentences',dictionary:'Dictionary',bonus:'Bonus'},
  moment:{reached:n=>`Lv.${n} reached`,next:(n,x)=>`Next: Lv.${n} · ${x} XP to go`}}};
const lang=l=>l==='ja'||l==='en'?l:'zh';
export const xpWords=locale=>W[lang(locale)];
const nf=locale=>new Intl.NumberFormat({zh:'zh-CN',ja:'ja-JP',en:'en-US'}[lang(locale)]);
/* the detail pages: what one game or book has brought, from its reading, lookups, chapters and finish (xp_works) */
const WORK={zh:{game:'这部作品带来',book:'这本书带来'},ja:{game:'この作品で獲得',book:'この本で獲得'},en:{game:'Earned from this game',book:'Earned from this book'}};
export function xpWorkHTML(n,{locale='zh',esc=plain,kind='game'}={}){const w=xpWords(locale),t=WORK[lang(locale)];return `<span class="xp-work" data-xp-growth role="link" tabindex="0" title="${esc(w.growth)}"><span>${esc(t[kind]||t.game)}</span><b>+${nf(locale).format(Math.max(0,Number(n)||0))}</b><span>${esc(w.xp)}</span></span>`;}
const plain=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

/* the tab's own progress line */
function contextText(sec,w,f){
 if(!sec)return '';const c=w.ctx,parts=[];
 if(sec.id==='review'&&sec.reviewed!=null)parts.push(c.reviewed(f.format(sec.reviewed)));
 if(sec.id==='kana'&&sec.of)parts.push(c.kana(sec.hira||0,sec.kata||0,sec.of));
 if(sec.id==='grammar'&&sec.learned!=null)parts.push(c.learned(f.format(sec.learned)));
 if(sec.id==='words'){if(sec.mastered!=null)parts.push(c.mastered(f.format(sec.mastered)));if(sec.steps)parts.push(c.steps(sec.steps));}
 if(sec.id==='insights'&&sec.collected!=null)parts.push(c.collected(f.format(sec.collected)));
 if(sec.id==='sentences'&&sec.sentences!=null)parts.push(c.sentences(f.format(sec.sentences)));
 if(sec.id==='dictionary'&&sec.lookups!=null)parts.push(c.lookups(f.format(sec.lookups)));
 if(sec.id==='trash')parts.push(c.trash);
 return parts.join(' · ');
}
/* the bar: s is xp_state (level, into, need, locked, element, today, section) */
export function xpBarHTML(s,{locale='zh',esc=plain,section='',extra='',compact=false}={}){
 /* Grammar still supplies its collection button here. Only the tab draws the shared meter. */
 if(section==='grammar')return extra?`<div class="gm-album-row">${extra}</div>`:'';
 if(!s||!(s.level>0))return '';
 const w=xpWords(locale),f=nf(locale),l=lang(locale),el=SCHOOLS[s.element]?s.element:'',sec=s.section&&(!section||s.section.id===section)?s.section:section?{id:section}:null;
 const pct=s.locked?100:Math.max(0,Math.min(100,(s.into||0)/(s.need||1)*100));
 const today=sec&&sec.id!=='trash'?(sec.today||0):s.today||0,todayLabel=sec&&sec.id!=='trash'?w.sectionToday:w.today;
 const ctx=contextText(sec,w,f);
 return `<div class="xp-bar${compact?' is-compact':''}" data-xp-bar data-section="${esc(sec?.id||'')}" role="group" aria-label="Lv.${s.level} ${esc(rankTitle(s.level,l,el))}">
<span class="xp-lv">Lv.<b data-xp-level>${s.level}</b></span><span class="xp-rank">${el?`<i class="xp-el" style="--c:${SCHOOLS[el].color}">${esc(elementName(el,l))}</i>`:''}<span data-xp-rank>${esc(rankTitle(s.level,l,el))}</span></span>
<span class="xp-meter" role="progressbar" aria-valuemin="0" aria-valuemax="${s.need||0}" aria-valuenow="${s.into||0}" aria-label="${esc(w.xp)}"><i data-xp-fill style="--p:${pct.toFixed(1)}%"></i></span>
<span class="xp-num" data-xp-num>${s.locked?`<em class="xp-due">${esc(classWords(l).due)}</em>`:`${f.format(s.into||0)} / ${f.format(s.need||0)} ${esc(w.xp)}`}</span>
${compact?'':`<span class="xp-today"><small>${esc(todayLabel)}</small> <b data-xp-today>+${f.format(today)}</b>${sec?.capped?` <small class="xp-full">${esc(w.full)}</small>`:''}</span>`}
${ctx&&!compact?`<span class="xp-ctx" data-xp-ctx>${esc(ctx)}</span>`:''}${extra}${compact?'':`<button type="button" class="xp-more" data-xp-growth>${esc(w.growth)}</button>`}</div>`;
}
/* 2026-12-14 owner (这个学习界面常驻的成长窗口也不该一直这样在哪都挂最上面 非常丑): on the learning tabs the level no longer
   hangs over every tab as a full-width bar. It sits on the 成长 tab itself, Lv and a hairline to the next level, the numbers
   in its tooltip; a gain still floats up where it was earned and a new level still gets its moment (applyXp updates it as a bar). */
const tabTitle=(s,l,el,f,w)=>`Lv.${s.level} ${el?elementName(el,l)+' · ':''}${rankTitle(s.level,l,el)} · ${s.locked?classWords(l).due:`${f.format(s.into||0)} / ${f.format(s.need||0)} ${w.xp}`} · ${w.today} +${f.format(s.today||0)}`;
export function xpTabHTML(s,{locale='zh',esc=plain}={}){
 if(!s||!(s.level>0))return '';const w=xpWords(locale),f=nf(locale),l=lang(locale),el=SCHOOLS[s.element]?s.element:'',pct=s.locked?100:Math.max(0,Math.min(100,(s.into||0)/(s.need||1)*100));
 return `<span class="xp-tab" data-xp-bar data-xp-tab data-section="" title="${esc(tabTitle(s,l,el,f,w))}"><b>Lv.<span data-xp-level>${s.level}</span></b><i class="xp-tab-meter" aria-hidden="true"><i data-xp-fill style="--p:${pct.toFixed(1)}%"></i></i></span>`;
}
/* fetch and draw the bar into a holder element; returns the state */
export async function mountXpBar(holder,{api,locale,esc,section='',extra='',compact=false}={}){
 if(!holder)return null;let s=null;try{s=await api('xp_state',{section});}catch{return null;}
 /* drawn even before the tab is attached: the holder goes in with the tab's content (app.js commit) */holder.innerHTML=xpBarHTML(s,{locale,esc,section,extra,compact});lastState=s;return s;
}
let lastState=null;
/* after an action: every bar on the page takes the new numbers, the gain floats up from where it was earned, and a
   new level gets its moment */
export function applyXp(r,{locale='zh',anchor=null,openProfile=null}={}){
 if(!r||!(r.level>0))return;const f=nf(locale),w=xpWords(locale);
 document.querySelectorAll('[data-xp-bar]').forEach(bar=>{
  const lv=bar.querySelector('[data-xp-level]');if(lv)lv.textContent=r.level;
  const rk=bar.querySelector('[data-xp-rank]');if(rk)rk.textContent=rankTitle(r.level,lang(locale),SCHOOLS[r.element]?r.element:'');
  const fill=bar.querySelector('[data-xp-fill]');if(fill)fill.style.setProperty('--p',(r.locked?100:Math.min(100,(r.into||0)/(r.need||1)*100)).toFixed(1)+'%');
  const num=bar.querySelector('[data-xp-num]');if(num&&!r.locked)num.textContent=`${f.format(r.into||0)} / ${f.format(r.need||0)} ${w.xp}`;
  if(bar.hasAttribute('data-xp-tab'))bar.title=tabTitle(r,lang(locale),SCHOOLS[r.element]?r.element:'',f,w);
  const td=bar.querySelector('[data-xp-today]'),sec=bar.dataset.section;if(td)td.textContent='+'+f.format(sec&&sec!=='trash'?(r.todayBy?.[sec]??r.section?.today??0):r.today||0);
 });
 if(anchor&&r.gained>0)floatXp(anchor,r.gained,{locale,bonus:r.bonus});
 if(r.levelUp)levelMoment(r,{locale,openProfile});
 lastState=r;
}
/* a small "+N 经验" rising from where it was earned */
const calm=()=>typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
export function floatXp(anchor,gained,{locale='zh',bonus=0}={}){
 if(!anchor?.getBoundingClientRect||!(gained>0))return;const w=xpWords(locale),box=anchor.getBoundingClientRect(),el=document.createElement('span');
 el.className='xp-float';el.textContent=w.gain(gained)+(bonus?` · ${w.streak(bonus)}`:'');el.style.left=`${box.left+box.width/2}px`;el.style.top=`${box.top}px`;document.body.appendChild(el);
 if(calm()){setTimeout(()=>el.remove(),900);return;}
 el.animate([{opacity:0,transform:'translate(-50%,4px)'},{opacity:1,transform:'translate(-50%,-10px)',offset:.25},{opacity:0,transform:'translate(-50%,-34px)'}],{duration:1100,easing:'cubic-bezier(.16,1,.3,1)'}).finished.then(()=>el.remove(),()=>el.remove());
}
/* the level-up moment: a small card in the window's top-right corner (xp.css). It covers nothing and dims nothing,
   takes no focus, and closes by itself (a class change, which carries the way to 转职, stays a little longer and waits
   while the pointer is on it); a click on the card closes it sooner. */
export function levelMoment(r,{locale='zh',openProfile=null}={}){
 /* 设置 → 特效 → 升级与转职动画 (the class change's own switch, now also the level-up card's) */if(!fxPref('rite').on||document.querySelector('.xp-moment'))return;
 const w=xpWords(locale),l=lang(locale),el=SCHOOLS[r.element]?r.element:'',big=r.level===SCHOOL_LEVEL&&!el,f=nf(locale);
 const card=document.createElement('div');card.className='xp-moment'+(big?' is-class':'');card.setAttribute('role','status');card.setAttribute('aria-live','polite');
 card.innerHTML=`<div class="xp-moment-card"><span class="xp-moment-kicker">${plain(big?w.classUp:w.levelUp)}</span><b class="xp-moment-lv">Lv.<span>${r.level}</span></b><span class="xp-moment-rank">${plain(rankTitle(r.level,l,el))}</span><i class="xp-moment-rule" aria-hidden="true"></i>
<small class="xp-moment-next">${r.locked?plain(classWords(l).due):plain(w.moment.next(r.level+1,f.format(Math.max(0,(r.need||0)-(r.into||0)))))}</small>${big&&openProfile?`<button type="button" class="primary xp-moment-go" tabindex="-1">${plain(w.classGo)}</button>`:''}</div>`;
 document.body.append(card);
 let hover=false,due=false;
 const close=()=>{if(!card.isConnected)return;if(calm()){card.remove();return;}card.animate([{opacity:1,transform:'none'},{opacity:0,transform:'translateY(-6px)'}],{duration:240,easing:'ease-in'}).finished.then(()=>card.remove(),()=>card.remove());};
 card.addEventListener('pointerenter',()=>{hover=true;});card.addEventListener('pointerleave',()=>{hover=false;if(due)close();});
 card.addEventListener('click',e=>{if(e.target.closest('.xp-moment-go')){close();openProfile?.();return;}close();});
 setTimeout(()=>{due=true;if(!hover)close();},big?6000:3200);
 if(calm())return;
 card.querySelector('.xp-moment-card').animate([{opacity:0,transform:'translateY(-8px)'},{opacity:1,transform:'none'}],{duration:420,easing:'cubic-bezier(.16,1,.3,1)',fill:'backwards'});
 card.querySelector('.xp-moment-lv span').animate([{opacity:0,transform:'translateY(60%)'},{opacity:1,transform:'none'}],{duration:520,delay:120,easing:'cubic-bezier(.16,1,.3,1)',fill:'backwards'});
 card.querySelector('.xp-moment-rule').animate([{transform:'scaleX(0)'},{transform:'scaleX(1)'}],{duration:600,delay:200,easing:'cubic-bezier(.16,1,.3,1)',fill:'backwards'});
}
export const lastXp=()=>lastState;
/* after an action whose experience is settled on the service side (an Anki grade, a kana run, a review): read the
   state again and show the difference */
export async function refreshXp(api,{section='',locale='zh',anchor=null,openProfile=null}={}){
 const before=lastState;let s;try{s=await api('xp_state',{section});}catch{return null;}
 const r={...s,gained:before?Math.max(0,(s.total||0)-(before.total||0)):0,levelUp:!!before&&s.level>before.level};applyXp(r,{locale,anchor,openProfile});return r;
}
/* the anchor of a button that is about to be replaced: where it was when clicked */
export const spot=el=>{const r=el?.getBoundingClientRect?.();return r?{getBoundingClientRect:()=>r}:null;};
/* the end of a review round: cards, how many were remembered, experience, and the way to the next level */
const R={zh:{title:'这一轮复习完成',cards:'张卡',good:'记住了',xp:'经验',next:(n,x)=>`离 Lv.${n} 还差 ${x} 经验`},ja:{title:'今回の復習が終わりました',cards:'枚',good:'覚えていた',xp:'経験値',next:(n,x)=>`Lv.${n} まであと ${x} 経験値`},
 en:{title:'Round complete',cards:'cards',good:'remembered',xp:'XP',next:(n,x)=>`${x} XP to Lv.${n}`}};
export function roundSummaryHTML({cards=0,good=0,gained=0}={},s=null,{locale='zh',esc=plain}={}){
 const t=R[lang(locale)],f=nf(locale);
 return `<section class="xp-summary" data-xp-summary><h3>${esc(t.title)}</h3><dl><dt>${esc(t.cards)}</dt><dd>${f.format(cards)}</dd><dt>${esc(t.good)}</dt><dd>${cards?Math.round(good/cards*100):0}%</dd><dt>${esc(t.xp)}</dt><dd>+${f.format(gained)}</dd></dl>${s&&s.level>0&&!s.locked?`<p>Lv.${s.level} · ${esc(t.next(s.level+1,f.format(Math.max(0,(s.need||0)-(s.into||0)))))}</p>`:''}</section>`;
}

/* the 成长 page: where today's and this week's experience came from, the last level-ups, the two weeks, and how to earn */
const KINDS={
 zh:{read:'阅读字数与时长',lookup:'点读查词',dict:'词典查词',word:'加词',insight:'从阅读收录',reveal:'看译文',chapter:'读完一章',bookDone:'读完一本书',gameDone:'通关一部作品',anki:'Anki 复习',ankiSync:'Anki 同步来的复习',review:'单词复习',kana:'五十音答题',kanaMastered:'掌握假名',kanaRow:'掌握一整行',kanaLesson:'五十音课程',grammar:'语法练习',grammarLearned:'掌握语法',grammarClear:'语法阶段全通',album:'台词收藏',wordStatus:'单词升档',sentence:'收藏句子',first:'第一次',streak:'连续学习',carry:'旧进度结转'},
 ja:{read:'読んだ文字数と時間',lookup:'タップ検索',dict:'辞書検索',word:'単語登録',insight:'読書から登録',reveal:'訳文を見る',chapter:'章を読了',bookDone:'本を読了',gameDone:'作品を読了',anki:'Anki 復習',ankiSync:'Anki から同期した復習',review:'単語の復習',kana:'五十音の解答',kanaMastered:'仮名の習得',kanaRow:'一行習得',kanaLesson:'五十音レッスン',grammar:'文法練習',grammarLearned:'文法の習得',grammarClear:'文法ステージ達成',album:'セリフ収集',wordStatus:'単語ランクアップ',sentence:'文の保存',first:'はじめて',streak:'連続学習',carry:'これまでの進度'},
 en:{read:'Characters and time read',lookup:'Tap lookups',dict:'Dictionary lookups',word:'Words saved',insight:'Saved from reading',reveal:'Translations opened',chapter:'Chapters finished',bookDone:'Books finished',gameDone:'Games read through',anki:'Anki reviews',ankiSync:'Anki reviews synced in',review:'Word reviews',kana:'Kana answers',kanaMastered:'Kana mastered',kanaRow:'Kana rows mastered',kanaLesson:'Kana lessons',grammar:'Grammar practice',grammarLearned:'Grammar mastered',grammarClear:'Grammar stages cleared',album:'Lines collected',wordStatus:'Words stepping up',sentence:'Sentences saved',first:'First times',streak:'Study streak',carry:'Earlier progress'}};
const G={
 zh:{title:'成长',lead:'所有学习都算经验：读游戏和书、查词加词、复习、五十音、语法。每一种来源每天有上限，刷不动，慢慢读就好。',today:'今天',week:'本周',none:'还没有',ups:'最近升级',noUps:'升级记录会出现在这里',days:'最近两周',how:'怎么获得经验',per:'每天上限',once:'每项一次',
  rows:r=>[['阅读',`每 ${r.read.charsPerXp} 字 1 · 每分钟 ${r.read.xpPerMinute}`,'每句最多算 90 秒；一天读满 4 小时后减半'],['点读查词 / 词典',`每个词 ${r.lookup.xp}（当天第一次）`,r.lookup.daily],['加词',`${r.word.xp}（同时建 Anki 卡 +${r.word.ankiCard}）`,r.word.daily],['看译文',`${r.reveal.xp}`,r.reveal.daily],['Anki 复习',`困难 ${r.anki.ease[2]} · 良好 ${r.anki.ease[3]} · 简单 ${r.anki.ease[4]} · 重来 0`,r.anki.daily],['单词复习',`${r.review.xp}`,r.review.daily],['五十音',`答对 ${r.kana.xp}（连对 ${r.kana.streakFrom} 题起 +${r.kana.streakXp}）· 掌握一个假名 ${r.kana.mastered} · 一行 ${r.kana.row} · 一课 ${r.kana.lesson}`,r.kana.daily],['语法',`答对 ${r.grammar.answer}（连对加成）· 掌握一课 ${r.grammar.learned} · 一阶段 ${r.grammar.clear}`,r.grammar.daily],['台词收藏',`${r.album.xp}`,r.album.daily],['单词升档',`${r.wordStatus.xp}`,r.wordStatus.daily],['收藏句子',`${r.sentence.xp}`,r.sentence.daily],['读完一章 / 一本 / 通关',`${r.chapter.xp} / ${r.bookDone.xp} / ${r.gameDone.xp}`,'once'],['连续学习',`每天 ${r.streak.base} + 连续天数 × ${r.streak.perDay}，最多 ${r.streak.max}`,'每天读 10 分钟或学习 30 经验']]},
 ja:{title:'成長',lead:'学びはすべて経験値に：ゲームや本を読む、調べて登録する、復習、五十音、文法。どの種類も一日の上限があるので、急がずに読めば大丈夫。',today:'今日',week:'今週',none:'まだありません',ups:'最近のレベルアップ',noUps:'レベルアップの記録がここに出ます',days:'この二週間',how:'経験値のもらい方',per:'一日の上限',once:'各一回',
  rows:r=>[['読書',`${r.read.charsPerXp} 字ごとに 1 · 1 分ごとに ${r.read.xpPerMinute}`,'一文は最大 90 秒；一日 4 時間を超えると半分'],['タップ検索 / 辞書',`一語 ${r.lookup.xp}（その日初回）`,r.lookup.daily],['単語登録',`${r.word.xp}（Anki カード作成で +${r.word.ankiCard}）`,r.word.daily],['訳文を見る',`${r.reveal.xp}`,r.reveal.daily],['Anki 復習',`難しい ${r.anki.ease[2]} · 正解 ${r.anki.ease[3]} · 簡単 ${r.anki.ease[4]} · もう一度 0`,r.anki.daily],['単語の復習',`${r.review.xp}`,r.review.daily],['五十音',`正解 ${r.kana.xp}（${r.kana.streakFrom} 連続から +${r.kana.streakXp}）· 仮名習得 ${r.kana.mastered} · 一行 ${r.kana.row} · 一課 ${r.kana.lesson}`,r.kana.daily],['文法',`正解 ${r.grammar.answer}（連続ボーナス）· 一課習得 ${r.grammar.learned} · ステージ ${r.grammar.clear}`,r.grammar.daily],['セリフ収集',`${r.album.xp}`,r.album.daily],['単語ランクアップ',`${r.wordStatus.xp}`,r.wordStatus.daily],['文の保存',`${r.sentence.xp}`,r.sentence.daily],['章 / 本 / 作品の読了',`${r.chapter.xp} / ${r.bookDone.xp} / ${r.gameDone.xp}`,'once'],['連続学習',`毎日 ${r.streak.base} + 連続日数 × ${r.streak.perDay}、最大 ${r.streak.max}`,'一日 10 分読むか学習 30 経験値']]},
 en:{title:'Growth',lead:'Every kind of learning is XP: reading games and books, looking words up and saving them, reviews, kana, grammar. Each source has a daily limit, so there is nothing to grind; just keep reading.',today:'Today',week:'This week',none:'Nothing yet',ups:'Recent level-ups',noUps:'Your level-ups will show here',days:'Last two weeks',how:'How to earn XP',per:'Daily limit',once:'Once each',
  rows:r=>[['Reading',`1 per ${r.read.charsPerXp} characters · ${r.read.xpPerMinute} per minute`,'A line counts at most 90 s; past 4 h a day it counts half'],['Tap lookups / dictionary',`${r.lookup.xp} per word (first time that day)`,r.lookup.daily],['Saving words',`${r.word.xp} (+${r.word.ankiCard} with an Anki card)`,r.word.daily],['Opening a translation',`${r.reveal.xp}`,r.reveal.daily],['Anki reviews',`Hard ${r.anki.ease[2]} · Good ${r.anki.ease[3]} · Easy ${r.anki.ease[4]} · Again 0`,r.anki.daily],['Word reviews',`${r.review.xp}`,r.review.daily],['Kana',`${r.kana.xp} a right answer (+${r.kana.streakXp} from a streak of ${r.kana.streakFrom}) · a kana mastered ${r.kana.mastered} · a row ${r.kana.row} · a lesson ${r.kana.lesson}`,r.kana.daily],['Grammar',`${r.grammar.answer} a right answer (streak bonus) · a lesson ${r.grammar.learned} · a stage ${r.grammar.clear}`,r.grammar.daily],['Lines collected',`${r.album.xp}`,r.album.daily],['A word stepping up',`${r.wordStatus.xp}`,r.wordStatus.daily],['Saving a sentence',`${r.sentence.xp}`,r.sentence.daily],['A chapter / a book / a game finished',`${r.chapter.xp} / ${r.bookDone.xp} / ${r.gameDone.xp}`,'once'],['Study streak',`${r.streak.base} + ${r.streak.perDay} × days in a row, up to ${r.streak.max}`,'10 min of reading or 30 XP of study a day']]}};
export function growthHTML(g,{locale='zh',esc=plain,datetime=null}={}){
 const l=lang(locale),t=G[l],k=KINDS[l],f=nf(locale);
 const summary=g.level>0?tabTitle(g,l,SCHOOLS[g.element]?g.element:'',f,xpWords(locale)):'';
 const list=rows=>rows.length?`<ol class="xp-src">${rows.slice(0,8).map(r=>`<li><span>${esc(k[r.kind]||r.kind)}</span><b>+${f.format(r.n)}</b></li>`).join('')}</ol>`:`<p class="xp-none">${esc(t.none)}</p>`;
 const max=Math.max(1,...(g.days||[]).map(d=>d.xp));
 const when=at=>datetime?datetime(at*1000):new Date(at*1000).toLocaleDateString();
 const rules=g.rules?t.rows(g.rules):[];
 const meter=summary&&!g.locked&&g.need>0?`<div class="xp-growth-meter" role="progressbar" aria-valuemin="0" aria-valuemax="${g.need}" aria-valuenow="${Math.min(g.into||0,g.need)}" aria-label="${esc(summary)}"><i style="--p:${Math.min(100,(g.into||0)/g.need*100).toFixed(1)}%"></i></div>`:'';
 return `<section class="xp-growth"><header class="xp-growth-head"><h2>${esc(t.title)}</h2>${summary?`<p>${esc(summary)}</p>`:''}${meter}<p>${esc(t.lead)}</p></header>
<div class="xp-growth-grid"><section class="xp-card"><h3>${esc(t.today)} <b>+${f.format(g.today||0)}</b></h3>${list(g.todayRows||[])}</section>
<section class="xp-card"><h3>${esc(t.week)} <b>+${f.format((g.weekRows||[]).reduce((n,r)=>n+r.n,0))}</b></h3>${list(g.weekRows||[])}</section>
<section class="xp-card xp-days"><h3>${esc(t.days)}</h3><div class="xp-spark" role="img" aria-label="${esc(t.days)}">${(g.days||[]).map(d=>`<i style="--h:${(d.xp/max*100).toFixed(1)}%" title="${esc(d.day)} · +${f.format(d.xp)}"></i>`).join('')}</div></section>
<section class="xp-card"><h3>${esc(t.ups)}</h3>${(g.levelUps||[]).length?`<ol class="xp-ups">${g.levelUps.map(u=>`<li><b>Lv.${u.level}</b><span>${esc(rankTitle(u.level,l,SCHOOLS[g.element]?g.element:''))}</span><small>${esc(when(u.at))}</small></li>`).join('')}</ol>`:`<p class="xp-none">${esc(t.noUps)}</p>`}</section></div>
<section class="xp-card xp-how"><h3>${esc(t.how)}</h3><table><thead><tr><th></th><th>${esc(locale==='en'?'XP':w0(l))}</th><th>${esc(t.per)}</th></tr></thead><tbody>${rules.map(([a,b,c])=>`<tr><th>${esc(a)}</th><td>${esc(b)}</td><td>${esc(c==='once'?t.once:typeof c==='number'?f.format(c):c)}</td></tr>`).join('')}</tbody></table></section></section>`;
}
const w0=l=>W[l].xp;
