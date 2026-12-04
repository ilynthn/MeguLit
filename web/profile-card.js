// SPDX-License-Identifier: GPL-3.0-or-later
/* 1.4.32 the profile card (店主: 参考 Discord 的个人资料卡): a banner across the top, the avatar sitting on its lower
   edge, name, level and title, the signature, the reading figures and the favourite games as cover cards. One renderer
   for both places a card appears, so they look the same: your own 个人主页 drawer (profile-panel.js, editable) and another
   reader's card opened from the 排行榜 (leaderboard-social.js, only what they made public).
   Covers come from bridge profile_covers (your own library cover first, then VNDB's safe cover; services/leaderboard.cjs
   featureCover owns that lookup). Pictures are data URLs from the local service; anything else is ignored. */
const W={
 zh:{favorites:'最喜欢的游戏',mostRead:'读得最多',recent:'最近在玩',chars:'读过的字',time:'累计阅读',words:'收录单词',streak:'最长连续',days:'天',h:'小时',m:'分',charsUnit:'字',
  addBanner:'添加背景图',changeBanner:'更换背景',removeBanner:'移除背景',bannerBusy:'正在上传…'},
 ja:{favorites:'好きなゲーム',mostRead:'よく読んだゲーム',recent:'最近読んでいる',chars:'読んだ文字',time:'累計読書',words:'登録単語',streak:'最長連続',days:'日',h:'時間',m:'分',charsUnit:'字',
  addBanner:'背景画像を追加',changeBanner:'背景を変更',removeBanner:'背景を削除',bannerBusy:'アップロード中…'},
 en:{favorites:'Favourite games',mostRead:'Most read',recent:'Reading lately',chars:'Characters read',time:'Time read',words:'Words saved',streak:'Best streak',days:'days',h:'h',m:'min',charsUnit:'chars',
  addBanner:'Add a banner',changeBanner:'Change banner',removeBanner:'Remove banner',bannerBusy:'Uploading…'}
};
export const cardWords=locale=>W[locale]||W.zh;
const numbers=locale=>new Intl.NumberFormat({zh:'zh-CN',ja:'ja-JP',en:'en-US'}[locale]||'zh-CN');
/* a library cover VNDB rates adult keeps its #r18 tag (services/store.cjs imageData) so web/nsfw.js veils it on every card */
const PICTURE=/^data:image\/(?:webp|png|jpeg|gif);base64,[A-Za-z0-9+/=]+(?:#r18)?$/;
export const safePicture=src=>typeof src==='string'&&PICTURE.test(src)?src:'';

/* the banner; editable adds the change / remove buttons (shown on hover and focus) */
export function bannerHTML(image,{locale,editable=false}={}){
 const w=cardWords(locale),src=safePicture(image);
 const tools=editable?`<div class="pcard-banner-tools"><button type="button" class="pcard-banner-button" data-banner-pick>${src?w.changeBanner:w.addBanner}</button>${src?`<button type="button" class="pcard-banner-button" data-banner-remove>${w.removeBanner}</button>`:''}</div>`:'';
 return `<div class="pcard-banner${src?' has-image':''}" data-pcard-banner>${src?`<img src="${src}" alt="" decoding="async">`:''}${tools}</div>`;
}

/* reading time as 145 小时 16 分 (or 16 分 under an hour) */
export function timeHTML(seconds,locale){
 const w=cardWords(locale),sec=Math.max(0,Number(seconds)||0);
 return sec>=3600?`${Math.floor(sec/3600)}<small>${w.h}</small>${Math.floor(sec%3600/60)}<small>${w.m}</small>`:`${Math.floor(sec/60)}<small>${w.m}</small>`;
}
/* the figures: characters read large on the left (the number the app is about), the other three as a quiet list */
export function figuresHTML(stats,locale){
 const w=cardWords(locale),nf=numbers(locale),st=stats||{};
 return `<div class="pcard-figs"><div class="pcard-fig-main"><b>${nf.format(Number(st.characters)||0)}</b><span>${w.chars}</span></div>
<dl class="pcard-fig-list"><div><dt>${w.time}</dt><dd>${timeHTML(st.seconds,locale)}</dd></div><div><dt>${w.words}</dt><dd>${nf.format(Number(st.words)||0)}</dd></div><div><dt>${w.streak}</dt><dd>${nf.format(Number(st.streak)||0)}<small>${w.days}</small></dd></div></dl></div>`;
}

/* a quiet stand-in until (or unless) a cover arrives: the first character over a warm tone picked from the title */
const TONES=[352,8,22,334,38,300];
const toneOf=title=>{let h=0;for(const ch of String(title))h=(h*31+ch.codePointAt(0))>>>0;return TONES[h%TONES.length];};
export function favoritesHTML(list,{locale,esc}){
 const w=cardWords(locale),games=(list||[]).map(f=>String(f?.title||f||'')).filter(Boolean);
 if(!games.length)return '';
 return `<section class="pcard-section"><h4>${w.favorites}</h4><ol class="pcard-covers">${games.map(title=>`<li data-cover-title="${esc(title)}" title="${esc(title)}"><span class="pcard-cover" style="--tone:${toneOf(title)}"><i aria-hidden="true">${esc([...title][0]||'?')}</i></span><span class="pcard-cover-title">${esc(title)}</span></li>`).join('')}</ol></section>`;
}
/* another reader's most-read shared games, each with a bar against the first */
export function gamesHTML(games,{locale,esc}){
 const w=cardWords(locale),nf=numbers(locale),list=(games||[]).filter(g=>g?.title);if(!list.length)return '';
 const top=Math.max(1,...list.map(g=>Number(g.characters)||0));
 return `<section class="pcard-section"><h4>${w.mostRead}</h4><ol class="pcard-games">${list.map(g=>`<li><span class="pcard-game-title">${esc(g.title)}</span><span class="pcard-game-bar" aria-hidden="true"><i style="--p:${Math.max(3,(Number(g.characters)||0)/top*100).toFixed(1)}%"></i></span><span class="pcard-game-n">${nf.format(Number(g.characters)||0)}<small>${w.charsUnit}</small></span></li>`).join('')}</ol></section>`;
}
/* fills the cover cards once the service answers; a title without a cover keeps its stand-in */
export async function fillCovers(root,api){
 const items=[...root.querySelectorAll('[data-cover-title]')];if(!items.length)return;
 let covers={};try{covers=(await api('profile_covers',{titles:items.map(li=>li.dataset.coverTitle)}))?.covers||{};}catch{return;}
 for(const li of items){const src=safePicture(covers[li.dataset.coverTitle]);if(!src||!li.isConnected)continue;
  const img=new Image();img.alt='';img.decoding='async';img.src=src;img.onload=()=>li.querySelector('.pcard-cover')?.classList.add('has-image');li.querySelector('.pcard-cover')?.append(img);}
}
