// SPDX-License-Identifier: GPL-3.0-or-later
/* 1.4.32 the profile card (店主: 参考 Discord 的个人资料卡): a banner across the top, the avatar sitting on its lower
   edge, name, level and title, the signature, the reading figures and the favourite games as cover cards. One renderer
   for both places a card appears, so they look the same: your own 个人主页 page (profile-page.js, editable) and another
   reader's 个人主页 page opened from the 社区 page (leaderboard-social.js, only what they made public).
   Covers come from bridge profile_covers (your own library cover first, then VNDB's safe cover; services/leaderboard.cjs
   featureCover owns that lookup). Pictures are data URLs from the local service; anything else is ignored.
   1.4.33 (店主: 右上角空着、编辑入口两套、签名直接点就能改): the banner without a picture is a textured invitation, the
   figures are one even row, the favourite games fill the row whatever their number, and your own card is edited where
   it shows (profile-page.js) instead of in a form below it. */
const W={
 zh:{favorites:'最喜欢的游戏',mostRead:'读得最多',recent:'最近在玩',chars:'读过的字',time:'累计阅读',words:'不重复的词',streak:'最长连续',days:'天',h:'小时',m:'分',charsUnit:'字',
  addBanner:'添加背景图',changeBanner:'更换背景',removeBanner:'移除背景',bannerBusy:'正在上传…',bannerHint:'3:1 横图，显示在资料卡顶部'},
 ja:{favorites:'好きなゲーム',mostRead:'よく読んだゲーム',recent:'最近読んでいる',chars:'読んだ文字',time:'累計読書',words:'異なる単語',streak:'最長連続',days:'日',h:'時間',m:'分',charsUnit:'字',
  addBanner:'背景画像を追加',changeBanner:'背景を変更',removeBanner:'背景を削除',bannerBusy:'アップロード中…',bannerHint:'3:1 の横長画像。カードの上部に表示されます'},
 en:{favorites:'Favourite games',mostRead:'Most read',recent:'Reading lately',chars:'Characters read',time:'Time read',words:'Different words',streak:'Best streak',days:'days',h:'h',m:'min',charsUnit:'chars',
  addBanner:'Add a banner',changeBanner:'Change banner',removeBanner:'Remove banner',bannerBusy:'Uploading…',bannerHint:'A 3:1 picture across the top of your card'}
};
export const cardWords=locale=>W[locale]||W.zh;
const numbers=locale=>new Intl.NumberFormat({zh:'zh-CN',ja:'ja-JP',en:'en-US'}[locale]||'zh-CN');
/* a library cover VNDB rates adult keeps its #r18 tag (services/store.cjs imageData) so web/nsfw.js veils it on every card */
const PICTURE=/^data:image\/(?:webp|png|jpeg|gif);base64,[A-Za-z0-9+/=]+(?:#r18)?$/;
export const safePicture=src=>typeof src==='string'&&PICTURE.test(src)?src:'';

/* the banner. On your own card (editable) the whole banner is a button that picks a picture: empty, it says so; with
   a picture, the words show on hover and remove sits in the top-right corner. Another reader's card shows only the picture. */
const PICTURE_ICON='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16a1 1 0 011 1v12a1 1 0 01-1 1H4a1 1 0 01-1-1V6a1 1 0 011-1zm1 2v8.6l4.2-4.2a1 1 0 011.4 0l3.1 3.1 1.6-1.6a1 1 0 011.4 0L19 15.2V7H5zm10.5 1.5a1.75 1.75 0 110 3.5 1.75 1.75 0 010-3.5z"/></svg>';
export function bannerHTML(image,{locale,editable=false}={}){
 const w=cardWords(locale),src=safePicture(image);
 const tools=!editable?'':`<button type="button" class="pcard-banner-invite${src?' is-change':''}" data-banner-pick>${PICTURE_ICON}<b>${src?w.changeBanner:w.addBanner}</b>${src?'':`<small>${w.bannerHint}</small>`}</button>${src?`<button type="button" class="pcard-banner-button pcard-banner-remove" data-banner-remove>${w.removeBanner}</button>`:''}`;
 return `<div class="pcard-banner${src?' has-image':''}" data-pcard-banner>${src?`<img src="${src}" alt="" decoding="async">`:''}${tools}</div>`;
}

/* reading time as 145 小时 16 分 (or 16 分 under an hour) */
export function timeHTML(seconds,locale){
 const w=cardWords(locale),sec=Math.max(0,Number(seconds)||0);
 return sec>=3600?`${Math.floor(sec/3600)}<small>${w.h}</small>${Math.floor(sec%3600/60)}<small>${w.m}</small>`:`${Math.floor(sec/60)}<small>${w.m}</small>`;
}
/* the figures: characters read large on the left (the number the app is about), the other three beside it as an even
   row, each number over its label (profile-card.css stacks the main one on top when the card is narrow) */
export function figuresHTML(stats,locale){
 const w=cardWords(locale),nf=numbers(locale),st=stats||{};
 return `<div class="pcard-figs"><div class="pcard-fig-main"><b>${nf.format(Number(st.characters)||0)}</b><span>${w.chars}</span></div>
<dl class="pcard-fig-list"><div><dt>${w.time}</dt><dd>${timeHTML(st.seconds,locale)}</dd></div><div><dt>${w.words}</dt><dd>${nf.format(Number(st.words)||0)}</dd></div><div><dt>${w.streak}</dt><dd>${nf.format(Number(st.streak)||0)}<small>${w.days}</small></dd></div></dl></div>`;
}

/* a quiet stand-in until (or unless) a cover arrives: the first character over a warm tone picked from the title */
const TONES=[352,8,22,334,38,300];
const toneOf=title=>{let h=0;for(const ch of String(title))h=(h*31+ch.codePointAt(0))>>>0;return TONES[h%TONES.length];};
/* the favourite games. The list carries its length (data-count) so one or two games show as wide cards with the title
   beside the cover and three to five as a row of covers, never one cover and an empty row. edit (your own card) adds a
   remove button to each and the + slot (its markup from the caller) at the end. */
export function favoritesHTML(list,{locale,esc,edit=null}){
 const w=cardWords(locale),games=(list||[]).map(f=>String(f?.title||f||'')).filter(Boolean);
 if(!games.length&&!edit)return '';
 const items=games.map((title,i)=>`<li data-cover-title="${esc(title)}" title="${esc(title)}"><span class="pcard-cover" style="--tone:${toneOf(title)}"><i aria-hidden="true">${esc([...title][0]||'?')}</i></span><span class="pcard-cover-title">${esc(title)}</span>${edit?`<button type="button" class="pcard-cover-remove" data-remove-favorite="${i}" aria-label="${esc(edit.remove)}: ${esc(title)}">×</button>`:''}</li>`);
 if(edit?.add)items.push(`<li class="pcard-cover-add">${edit.add}</li>`);
 return `<section class="pcard-section pcard-favs" data-pcard-favorites><h4>${w.favorites}</h4><ol class="pcard-covers" data-count="${items.length}">${items.join('')}</ol></section>`;
}
/* another reader's most-read shared games, each with a bar against the first */
export function gamesHTML(games,{locale,esc}){
 const w=cardWords(locale),nf=numbers(locale),list=(games||[]).filter(g=>g?.title);if(!list.length)return '';
 const top=Math.max(1,...list.map(g=>Number(g.characters)||0));
 return `<section class="pcard-section"><h4>${w.mostRead}</h4><ol class="pcard-games">${list.map(g=>`<li><span class="pcard-game-title">${esc(g.title)}</span><span class="pcard-game-bar" aria-hidden="true"><i style="--p:${Math.max(3,(Number(g.characters)||0)/top*100).toFixed(1)}%"></i></span><span class="pcard-game-n">${nf.format(Number(g.characters)||0)}<small>${w.charsUnit}</small></span></li>`).join('')}</ol></section>`;
}
/* fills the cover cards once the service answers; a title without a cover keeps its stand-in. The cover also becomes
   --cover, the blurred backdrop of a wide card (one or two games); an adult cover (#r18) keeps no backdrop, only its veil. */
export async function fillCovers(root,api){
 /* a cover already shown (carried over when the list is drawn again) is left as it is */
 const items=[...root.querySelectorAll('[data-cover-title]')].filter(li=>!li.querySelector('.pcard-cover.has-image'));if(!items.length)return;
 let covers={};try{covers=(await api('profile_covers',{titles:items.map(li=>li.dataset.coverTitle)}))?.covers||{};}catch{return;}
 for(const li of items){const src=safePicture(covers[li.dataset.coverTitle]);if(!src||!li.isConnected)continue;
  const img=new Image();img.alt='';img.decoding='async';img.src=src;img.onload=()=>{li.querySelector('.pcard-cover')?.classList.add('has-image');if(!src.endsWith('#r18'))li.style.setProperty('--cover',`url("${src}")`);};li.querySelector('.pcard-cover')?.append(img);}
}
