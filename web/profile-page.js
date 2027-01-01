// SPDX-License-Identifier: GPL-3.0-or-later
/* 个人主页 is a page of its own (route 'profile'), opened from the picture and name at the right of the top bar, the
   我的主页 chip and 编辑个人主页 on the 社区 page, Settings → 个人主页 and the settings search. 2026-12-07 (店主: 上面留空
   还是没解决 整体抽屉形式太奇怪了 … 不如给个人主页单开一个页面呢) it was a drawer (E404 … 1.4.34); the drawer is gone.
   Signed out the page shows sign-up / sign-in first (one flow: e-mail + 6-digit code; the first sign-in creates the
   account) with what an account unlocks; signed in it is your card, edited where it shows, with 共享与隐私 and 账号
   beside it (web/profile-settings.js). Another reader's card is the same page, read-only (mountProfileCard in
   web/leaderboard-social.js). 2026-12-07 (店主: 能配和确实需要真实可互动可视化即时反馈更好的地方就都加上): every sharing
   switch shows at once what others see: the parts of your card it hides are veiled and tagged 仅你可见, the row says
   公开 or 仅自己, hovering a row lights up the parts it governs, and 别人看到的 shows the card exactly as a visitor gets it. */
import {loadNextSteps,nextStepsHTML,bindNextSteps} from './account-next.js';
import {mountProfileSettings,createProfileStore,profileErrorText,profileLockText} from './profile-settings.js';
import {avatarCropWords,cropAvatarFile,cropBannerFile,pickImageFile} from './avatar-crop.js';
import {bannerHTML,figuresHTML,favoritesHTML,gamesHTML,fillCovers,safePicture,cardWords} from './profile-card.js';
import {readerLevel,rankTitle,SCHOOLS,SCHOOL_LEVEL,classWords,openRite,elementName} from './reader-class.js';
import {mountProfileCard,socialWords,ago} from './leaderboard-social.js';
const T={
 zh:{title:'个人主页',onlyHere:'这张卡只有你看得到',afterJoin:'有了账号以后',signup:'注册',login:'登录',stillWorks:'不登录，软件也照常用',noName:'还没起名字',joinSync:'单词本 {w} 个词、{s} 条句子，换台电脑也在',joinSyncEmpty:'单词和句子，换台电脑也在',joinCard:'别人能看到你的资料卡，也能关注你',joinTalk:'可以发帖、回帖、上排行榜',next:'现在可以',fold:'收起',unfold:'展开',view:'预览',self:'我看到的',visitor:'别人看到的',onlyYou:'仅你可见',seen:'公开',unseen:'仅自己',hiddenBoard:'没有参加排行榜，别人看不到你的主页',hiddenCard:'资料卡没有公开，别人只看到你的头像和昵称',hiddenGames:'读过的游戏没有公开',joinTitle:'注册 / 登录 MeguLit 账号',joinText:'用邮箱收一个 6 位验证码就能登录，第一次登录就是注册，不用密码',
  perks:['公开个人主页：头像、签名、最喜欢的游戏','关注别的读者，看他们最近在玩什么，找到同好','参加排行榜，几台电脑合并成一行','云同步单词、收藏的句子和阅读记录'],
  privacy:'邮箱只用来登录，不会显示在任何地方',growth:'成长',notReady:'联网服务还在准备中，暂时不能登录',offline:'暂时连不上联网服务',welcome:'已登录，欢迎'},
 ja:{title:'プロフィール',onlyHere:'このカードは自分にしか見えません',afterJoin:'アカウントがあれば',signup:'新規登録',login:'ログイン',stillWorks:'ログインしなくても、いつもどおり使えます',noName:'名前はまだありません',joinSync:'単語帳の {w} 語と文 {s} 件を、別の PC でも',joinSyncEmpty:'単語と文を、別の PC でも',joinCard:'カードを見てもらえて、フォローもされます',joinTalk:'投稿、返信、ランキングに参加できます',next:'いまできること',fold:'たたむ',unfold:'開く',view:'プレビュー',self:'自分の表示',visitor:'ほかの人の表示',onlyYou:'自分だけ',seen:'公開',unseen:'自分だけ',hiddenBoard:'ランキングに参加していないため、ほかの人にはプロフィールが見えません',hiddenCard:'プロフィールカードは非公開です。ほかの人にはアイコンとニックネームだけが見えます',hiddenGames:'読んだゲームは非公開です',joinTitle:'MeguLit アカウントに登録 / ログイン',joinText:'メールに届く 6 桁のコードでログインします。初回のログインがそのまま登録になり、パスワードは不要です',
  perks:['プロフィールを公開：アイコン・ひとこと・好きなゲーム','ほかの読者をフォローして最近読んでいるゲームを見たり、同好を探したり','ランキングに参加（複数の PC を 1 行にまとめます）','単語・保存した文・読書記録をクラウド同期'],
  privacy:'メールアドレスはログインにのみ使い、どこにも表示されません',growth:'成長',notReady:'オンラインサービスは準備中のため、まだログインできません',offline:'オンラインサービスに接続できません',welcome:'ログインしました'},
 en:{title:'Profile',onlyHere:'Only you can see this card',afterJoin:'With an account',signup:'Sign up',login:'Sign in',stillWorks:'Everything else works without an account',noName:'No name yet',joinSync:'{w} words and {s} sentences, on your other PCs too',joinSyncEmpty:'Your words and sentences, on your other PCs too',joinCard:'Others can see your card and follow you',joinTalk:'Post, reply and join the leaderboard',next:'What you can do now',fold:'Hide',unfold:'Show',view:'Preview',self:'As you see it',visitor:'As others see it',onlyYou:'Only you',seen:'Public',unseen:'Only you',hiddenBoard:'You have not joined the leaderboard, so nobody else can see your profile',hiddenCard:'Your card is not public; others see only your picture and nickname',hiddenGames:'The games you read are not shared',joinTitle:'Sign up / sign in to MeguLit',joinText:'Sign in with a 6-digit code sent to your e-mail; the first sign-in creates your account. No password',
  perks:['A public profile: picture, signature, favourite games','Follow readers, see what they read lately, find kindred ones','Join the leaderboard, all your PCs as one row',
   'Cloud sync for words, saved sentences and reading records'],
  privacy:'Your e-mail is only used to sign in and is never shown',growth:'Growth',notReady:'Online services are not ready yet, so signing in is unavailable',offline:'Cannot reach the online service right now',
   welcome:'Signed in'}
};

const HERO={zh:{useCrop:'使用此裁剪',bio:'签名',bioAdd:'点这里写一句签名',bioEdit:'点击修改签名',bioHint:'一行，最多 60 字；不能有网址、成人或辱骂内容',bioPh:'比如：爆裂魔法一日一发',addFavorite:'添加游戏',removeFavorite:'移除',save:'保存',cancel:'取消',pick:'更换头像',rename:'改昵称',checking:'头像审核中',rejected:'头像没有通过审核，换一张吧',
 joining:'设置头像会同时参加排行榜',saved:'已保存',offline:'暂时连不上联网服务',xp:'经验',
 bannerJoining:'设置背景图会同时参加排行榜',bannerApproved:'背景图已更新',bannerRejected:'这张背景图没有通过审核，换一张吧',bannerRemoved:'背景图已移除'},
 ja:{useCrop:'この範囲を使う',bio:'ひとこと',bioAdd:'ここをクリックしてひとことを書く',bioEdit:'クリックしてひとことを編集',bioHint:'1 行、60 文字まで。URL・成人向け・暴言は使えません',bioPh:'例：爆裂魔法は一日一発',addFavorite:'ゲームを追加',removeFavorite:'外す',save:'保存',cancel:'キャンセル',pick:'アイコンを変更',rename:'ニックネームを変更',checking:'アイコン審査中',rejected:'アイコンが審査を通過しませんでした',
  joining:'アイコンを設定するとランキングにも参加します',saved:'保存しました',offline:'オンラインサービスに接続できません',xp:'経験値',
  bannerJoining:'背景画像を設定するとランキングにも参加します',bannerApproved:'背景画像を更新しました',bannerRejected:'この背景画像は審査を通過しませんでした。別の画像をお試しください',bannerRemoved:'背景画像を削除しました'},
 en:{useCrop:'Use crop',bio:'Signature',bioAdd:'Click to write a signature',bioEdit:'Click to edit your signature',bioHint:'One line, up to 60 characters; no links, adult or abusive content',bioPh:'e.g. One explosion a day',addFavorite:'Add a game',removeFavorite:'Remove',save:'Save',cancel:'Cancel',pick:'Change picture',
  rename:'Rename',checking:'Picture being checked',rejected:'Picture not approved; try another',joining:'Setting a picture also joins the leaderboard',saved:'Saved',
  offline:'Cannot reach the online service',xp:'XP',
  bannerJoining:'Setting a banner also joins the leaderboard',bannerApproved:'Banner updated',bannerRejected:'This banner was not approved; try another',bannerRemoved:'Banner removed'}};
/* 2026-12-08 (店主: 打开主页太慢了; 1.4.37 drew the card 2.5–3 s after the click): the card waited for every request at
   once, the slowest being leaderboard_view, which fetches the whole remote leaderboard (and its pictures) only for this
   PC's own numbers. Now the card is drawn from what this PC has (bridge profile_local: the leaderboard fields, the
   reading numbers, the picture and banner as last seen; the level; the library), and the relay's parts (signature and
   games, picture review state, banner) are each brought in as they come, none waiting for another. The signature and
   the games are kept on this PC too, so they are on the first frame from the second visit on. What the relay changes
   fades in (FADE_MS); what it confirms stays as it is. */
async function localHero(api){
 const [mine,cls,library]=await Promise.all([api('profile_local',{}).catch(()=>null),api('reader_class_get').catch(()=>null),api('leaderboard_library',{}).catch(()=>[])]);
 const image=safePicture(mine?.avatar?.image),kept=mine?.profile;
 return {board:mine,school:SCHOOLS[cls?.element]?cls.element:'',pic:image||mine?.avatar?.status==='rejected'?{status:image?'approved':mine.avatar.status,image}:null,banner:safePicture(mine?.banner),
  name:mine?.name||'',kept:!!kept,bio:kept?.bio||'',favorites:Array.isArray(kept?.favorites)?kept.favorites:[],stats:mine?.stats||null,streak:mine?.currentStreak,games:Array.isArray(mine?.games)?mine.games:[],library:Array.isArray(library)?library:[]};
}
const FADE_MS=180;
const fadeIn=(el,from=0)=>{if(!el||matchMedia('(prefers-reduced-motion:reduce)').matches)return null;return el.animate([{opacity:from},{opacity:1}],{duration:FADE_MS,easing:'ease-out'});};

/* 成长 on your own page: the level in detail (xp.js growthHTML) over the home heat map's days. With the card above it
   the card already carries the Lv and its bar, so the section starts at the next milestone (profile-page.css) */
async function paintGrowth(host,{api,locale,esc,focus},current){
 if(!host?.isConnected)return;
 const [{growthHTML,bindGrowth},{activityCells},g,days]=await Promise.all([import('./xp.js'),import('./learning-activity.js'),api('xp_growth'),api('learning_activity',{range:'year'}).catch(()=>null)]);
 if(!host.isConnected||!current())return;
 const when=new Intl.DateTimeFormat({zh:'zh-CN',ja:'ja-JP',en:'en-US'}[locale]||'zh-CN',{year:'numeric',month:'numeric',day:'numeric'});
 host.innerHTML=`<h2 class="pp-growth-title">${esc(panelWords(locale).growth)}</h2>${growthHTML(g,{locale,esc,datetime:ms=>when.format(new Date(ms)),cells:Array.isArray(days)?activityCells(days):null})}`;
 bindGrowth(host);
 if(focus==='growth')host.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
}
/* the level, ranks and 转职 live in reader-class.js */
export {readerLevel};
export const panelWords=locale=>T[locale]||T.zh;
/* which sharing switch governs which part of your card, as others get it: not on the leaderboard, nobody sees the
   page; a card that is not public shows only the picture and the nickname; unshared games drop the reading lists */
const SWITCHES={leaderboardEnabled:'board',profilePublic:'card',leaderboardShareGames:'games'};
/* draws the page into main; resolves, once it is drawn, to the function that saves an open signature on leaving.
   person = another reader ({pid,name,avatar}) for their card, read-only; none for your own. */
export async function mountProfilePage(main,{api,locale,esc,toast,person=null,images={},avatarHTML=()=>'',openSettings=()=>{},openProfile=()=>{},signIn=()=>{},accountStep=()=>{},onChanged=()=>{},focus=''}){
 const t=panelWords(locale);
 main.innerHTML=`<div class="profile-page${person?' is-other':''}" data-profile-page style="--pp-only-you:'${t.onlyYou}'"><h1 class="pp-title">${person?esc(person.name||t.title):t.title}</h1><div class="pp-body" data-body></div>${person?'':`<section class="pp-growth" id="pp-growth" data-pp-growth aria-label="${esc(t.growth)}"></section>`}</div>`;
 const page=main.querySelector('[data-profile-page]'),body=page.querySelector('[data-body]');
 /* 2026-12-16 成长 (moved here from the learning tabs): only on your own page. Its experience by source, calendar and
    level-ups are this PC's own records and were never shared, so another reader's card never draws it, and the
    「别人看到的」 preview hides it (profile-page.css). */
 let revision=0;
 const refreshGrowth=(target='')=>{
  const ticket=++revision;
  return paintGrowth(page.querySelector('[data-pp-growth]'),{api,locale,esc,focus:target},()=>ticket===revision).catch(()=>{});
 };
 const classChanged=()=>refreshGrowth();
 if(!person)refreshGrowth(focus);
 if(person){body.innerHTML='<div class="pp-other" data-card></div>';
  await mountProfileCard(body.querySelector('[data-card]'),person,{api,locale,esc,toast,images,avatarHTML,openProfile:()=>openProfile(null),onChange:onChanged});return ()=>{};}
 /* swap the body with a short fade */
 const swap=html=>{body.classList.remove('is-in');body.innerHTML=html;void body.offsetWidth;body.classList.add('is-in');};
 const paintLogin=state=>{
  if(!state.configured){swap(`<div class="profile-page-intro"><p class="settings-help">${t.notReady}</p></div>`);return;}
  /* 这台电脑上已经有等级、字数和读过的作品：没登录也把这张卡给他看，点卡上任何一处都是去登录 */
  swap(`<div class="pp-grid"><section class="profile-hero pp-main" data-hero></section><aside class="pp-side pp-join"><h2>${t.onlyHere}</h2><p>${t.afterJoin}</p><ul data-join-list></ul><div class="pp-join-go"><button type="button" class="primary ac-go" data-join="signup">${t.signup}</button><button type="button" class="ac-tone" data-join="login">${t.login}</button></div><p>${t.stillWorks}</p></aside></div>`);
  body.querySelectorAll('[data-join]').forEach(b=>b.onclick=()=>signIn(b.dataset.join));
  const hero=body.querySelector('[data-hero]');hero.addEventListener('click',e=>{if(e.target.closest('button')){e.preventDefault();e.stopPropagation();signIn('');}},true);
  Promise.all([localHero(api),api('sentences',{}).catch(()=>[]),api('vocabulary',{}).catch(()=>[])]).then(([d,s,v])=>{if(!hero.isConnected)return;renderHero(hero,d);if(!d.name)hero.querySelector('[data-hero-name-text]').textContent=t.noName;const bio=hero.querySelector('.pcard-bio');if(bio)bio.textContent=(HERO[locale]||HERO.zh).bioAdd;
   const words=v?.length||0,n=Array.isArray(s)?s.length:s?.items?.length||0;
   body.querySelector('[data-join-list]').innerHTML=[words||n?t.joinSync.replace('{w}',words).replace('{s}',n):t.joinSyncEmpty,t.joinCard,t.joinTalk].map(x=>`<li>${x}</li>`).join('');});
 };
 /* what others see, read off the switches beside the card as they are now (a switch is drawn again after each save,
    so the side is watched rather than each switch) */
 let watch=null;
 const seeing=side=>{
  const on=name=>{const box=side.querySelector(`[name=${name}]`);return !!box&&box.checked&&!box.disabled;};
  const board=on('leaderboardEnabled'),see={board:board?'on':'off',card:board&&on('profilePublic')?'on':'off',games:board&&on('leaderboardShareGames')?'on':'off'};
  for(const [part,value] of Object.entries(see))if(page.dataset['see'+part[0].toUpperCase()+part.slice(1)]!==value)page.dataset['see'+part[0].toUpperCase()+part.slice(1)]=value;
  for(const [name,part] of Object.entries(SWITCHES)){const row=side.querySelector(`[name=${name}]`)?.closest('.settings-row');if(!row)continue;
   if(row.dataset.part!==part)row.dataset.part=part;
   const label=row.querySelector('.settings-label');let pill=label?.querySelector('.pp-see');if(label&&!pill){pill=document.createElement('span');pill.className='pp-see';pill.setAttribute('aria-hidden','true');label.append(pill);}
   const text=see[part]==='on'?t.seen:t.unseen;if(pill&&pill.textContent!==text){pill.textContent=text;pill.dataset.on=see[part];}}
 };
 const bindSeeing=side=>{
  watch?.disconnect();const sync=()=>seeing(side);
  watch=new MutationObserver(sync);watch.observe(side,{childList:true,subtree:true});
  side.addEventListener('change',sync);side.addEventListener('click',()=>setTimeout(sync));
  const focus=event=>{const part=event.target.closest?.('.settings-row[data-part]')?.dataset.part;if(part)page.dataset.seeFocus=part;else delete page.dataset.seeFocus;};
  side.addEventListener('pointerover',focus);side.addEventListener('focusin',focus);
  side.addEventListener('pointerleave',()=>delete page.dataset.seeFocus);side.addEventListener('focusout',()=>delete page.dataset.seeFocus);
  sync();
 };
 /* 2026-11-12 (user: the profile was only a settings form): a real profile first, then the settings. 1.4.32: drawn
    as the same card others see (profile-card.js). 1.4.33 (店主: 签名根本不需要单开一个设置，直接点就可以设置了): your
    own card is edited where it shows, with no edit mode and no second set of fields. Click the banner to pick a
    picture (remove sits in its corner), the picture or the name to change them, the signature to type a new one
    (Enter or leaving the box saves, Esc puts it back); the games end with a + slot and show × on hover. Every change
    is saved at once and shows on the card at once. Beside the card only 预览, 共享与隐私 and 账号. */
 /* the card and the switches beside it ask for the profile at the same moment: one request answers both */
 const store=createProfileStore(api);{const load=store.load;let loading=null;store.load=()=>loading||=load().finally(()=>{loading=null;});}
 let hero=null,flushBio=async()=>true;
 const paintEditor=async()=>{
  swap(`<div data-next-box></div><div class="pp-grid"><section class="profile-hero pp-main" data-hero aria-live="polite"></section><aside class="pp-side"><div class="pp-view"><span class="pp-view-label" id="pp-view-label">${t.view}</span><div class="pp-view-switch" role="radiogroup" aria-labelledby="pp-view-label"><button type="button" role="radio" data-pp-view="self" aria-checked="true">${t.self}</button><button type="button" role="radio" data-pp-view="visitor" aria-checked="false">${t.visitor}</button></div></div><div data-editor class="profile-page-editor"></div></aside></div>`);
  page.dataset.visitor='';
  loadNextSteps(api).then(s=>{const box=body.querySelector('[data-next-box]');if(!box||!s.ids.length)return;box.innerHTML=`<section class="pp-next"><div class="pp-next-head"><h2>${t.next}</h2><button type="button" class="ac-link">${t.fold}</button></div>${nextStepsHTML(s,{locale,esc})}</section>`;bindNextSteps(box,{act:accountStep});}).catch(()=>{});
  body.querySelectorAll('[data-pp-view]').forEach(b=>b.onclick=()=>{const visitor=b.dataset.ppView==='visitor';if(visitor)flushBio().catch(()=>{});page.dataset.visitor=visitor?'1':'';
   body.querySelectorAll('[data-pp-view]').forEach(x=>x.setAttribute('aria-checked',String(x===b)));});
  hero=null;const drawn=paintHero(body.querySelector('[data-hero]')).catch(()=>{});
  const side=body.querySelector('[data-editor]');
  /* the page is drawn once the card is: the switches beside it fill in on their own (their public switch waits on the relay) */
  mountProfileSettings({content:side,api,locale,esc,toast,store,openSection:section=>openSettings(section),onSignedOut:()=>paint(),
   /* joining or leaving the leaderboard below changes what the card may edit */
   onProfileChanged:p=>{if(!hero?.el.isConnected||p?.state!=='ok')return;hero.d.bio=p.bio||'';hero.d.favorites=p.favorites||[];hero.parts.profile();}})
   .then(()=>{if(side.isConnected)bindSeeing(side);}).catch(()=>{});
  await drawn;
 };

 async function paintHero(el){
  const relay=[store.load(),api('leaderboard_avatar_status').catch(()=>null),api('leaderboard_banner_status').catch(()=>null)];
  const d=await localHero(api);if(!el.isConnected)return;
  const mine={el,d,parts:renderHero(el,d)};hero=mine;
  const here=()=>hero===mine&&el.isConnected;
  relay[0].then(p=>{if(!here())return;if(p?.state==='ok'){d.bio=p.bio||'';d.favorites=p.favorites||[];}mine.parts.profile();});
  relay[1].then(pic=>{if(here()&&pic?.state==='ok'){d.pic=pic;mine.parts.avatar();}});
  relay[2].then(banner=>{if(here()&&banner?.state==='ok'){d.banner=safePicture(banner.image);mine.parts.banner();}});
 }
 /* covers are asked once per title; re-drawing the games after a change does not ask again */
 const coverCache=new Map();
 const coverApi=async(action,args)=>{const need=(args.titles||[]).filter(t=>!coverCache.has(t));
  if(need.length){const r=await api('profile_covers',{titles:need}).catch(()=>null);if(r?.covers)for(const t of need)coverCache.set(t,r.covers[t]||'');}
  return {covers:Object.fromEntries((args.titles||[]).map(t=>[t,coverCache.get(t)||'']))};};
 const PEN='<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 11.5V13h1.5l6.8-6.8-1.5-1.5L3 11.5zm9.7-6.2a.6.6 0 000-.9l-1-1a.6.6 0 00-.9 0l-.8.8 1.9 1.9.8-.8z"/></svg>';

 /* until the relay answers, the signature and the games show as last kept on this PC (or keep their place, empty),
    drawn as they will be but not editable yet: a change then would be saved over values not yet known */
 const loadingProfile=()=>store.get()===null;
 const SLOT='<span class="pcard-cover-slot" aria-hidden="true">＋</span>';
 function favoritesFor(d,h){
  if(loadingProfile())return favoritesHTML(d.favorites,{locale,esc,edit:{remove:'',add:SLOT}}).replace(/<button type="button" class="pcard-cover-remove"[^>]*>×<\/button>/g,'').replace('data-pcard-favorites','data-pcard-favorites aria-busy="true"');
  if(profileLockText(store.get(),locale))return favoritesHTML(d.favorites,{locale,esc});
  const left=(d.library||[]).filter(title=>!d.favorites.some(f=>f.title===title));
  const add=d.favorites.length<5?`<span class="pcard-cover-slot" aria-hidden="true">＋</span><select data-add-favorite aria-label="${esc(h.addFavorite)}"${left.length?'':' disabled'}><option value="" hidden selected>${esc(h.addFavorite)}</option>${left.map(title=>`<option value="${esc(title)}">${esc(title)}</option>`).join('')}</select>`:'';
  return favoritesHTML(d.favorites,{locale,esc,edit:{remove:h.removeFavorite,add}});
 }
 const bioHTML=(d,h)=>{if(loadingProfile())return d.kept?`<button type="button" class="pcard-bio pcard-bio-button${d.bio?'':' is-empty'}" aria-busy="true" aria-disabled="true"><span>${d.bio?esc(d.bio):h.bioAdd}</span>${PEN}</button>`:'<p class="pcard-bio is-empty" aria-busy="true">&nbsp;</p>';
  const lock=profileLockText(store.get(),locale);
  return lock?`<p class="pcard-bio is-empty">${d.bio?esc(d.bio):esc(lock)}</p>`
   :`<button type="button" class="pcard-bio pcard-bio-button${d.bio?'':' is-empty'}" data-bio-edit title="${esc(h.bioEdit)}"><span>${d.bio?esc(d.bio):h.bioAdd}</span>${PEN}</button>`;};

 /* what the reader read most and lately, from this PC's own records: the same lists others get when games are shared */
 const readingHTML=d=>{const games=d.games||[];if(!games.length)return '';const sw=socialWords(locale);
  const recent=[...games].sort((a,b)=>(b.last||0)-(a.last||0)).slice(0,3);
  return `<div class="pp-reading" data-pcard-reading>${gamesHTML(games.slice(0,6),{locale,esc})}<section class="pcard-section"><h4>${sw.recent}</h4><div class="lb-profile-recent">${recent.map(g=>`<span>${esc(g.title)}${g.last?` <small>· ${esc(ago(g.last,locale))}</small>`:''}</span>`).join('')}</div></section></div>`;};
 function renderHero(el,d){
  const h=HERO[locale]||HERO.zh;
  const nf=new Intl.NumberFormat({zh:'zh-CN',ja:'ja-JP',en:'en-US'}[locale]||'zh-CN');
  const lv=readerLevel(d.stats,d.school),cw=classWords(locale);
  el.innerHTML=`<article class="pcard is-self">${bannerHTML(d.banner,{locale,editable:true})}
<div class="pcard-head"><button type="button" class="profile-hero-avatar pcard-avatar" data-hero-avatar title="${h.pick}" aria-label="${h.pick}"></button><div class="pcard-who"><h2 class="pcard-name"><button type="button" class="profile-hero-name" data-hero-name title="${h.rename}"><span data-hero-name-text>${esc(d.name||h.rename)}</span>${PEN}</button></h3><small class="profile-hero-note" hidden></small>
<div class="profile-rank"><span class="profile-rank-lv">Lv.<b>${lv.level}</b></span><span class="profile-rank-name">${d.school?`<i class="profile-school" style="--c:${SCHOOLS[d.school].color}">${esc(elementName(d.school,locale))}</i>`:''}${esc(rankTitle(lv.level,locale,d.school))}${lv.level>=SCHOOL_LEVEL?`<button type="button" class="profile-class-go${lv.locked?' is-due':''}" data-class-go>${d.school?cw.again:cw.open}</button>`:`<small class="profile-class-locked">${cw.locked(SCHOOL_LEVEL)}</small>`}</span><span class="profile-rank-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${lv.need}" aria-valuenow="${lv.into}" aria-label="${h.xp}"><i style="--p:${(lv.into/lv.need*100).toFixed(1)}%"></i></span><span class="profile-rank-xp">${lv.locked?`<b class="profile-rank-due">${esc(cw.due)}</b>`:`${nf.format(lv.into)} / ${nf.format(lv.need)} ${h.xp}`}</span></div></div></div>
<div class="pcard-about" data-pcard-about>${bioHTML(d,h)}<p class="leaderboard-error pcard-error" data-card-error hidden></p></div>
<div class="pcard-body">${figuresHTML(d.stats,locale)}${favoritesFor(d,h)}${readingHTML(d)}</div>
<p class="pp-note" data-note="card">${esc(t.hiddenCard)}</p><p class="pp-note" data-note="games">${esc(t.hiddenGames)}</p></article><p class="pp-note pp-note-board" data-note="board">${esc(t.hiddenBoard)}</p>`;
  const parts=bindHero(el,d,h);fillCovers(el,coverApi);return parts;
 }

 /* 2026-11-12 (user): the header is where the picture and the name change. Choosing a picture or a banner joins the
    leaderboard when not joined yet (they only exist there); the name uses the same name check as before. */
 function bindHero(hero,d,h){
  const board=()=>d.board||{},sync=v=>{const f=body.querySelector('[name=leaderboardName]');if(f)f.value=v;};
  const error=hero.querySelector('[data-card-error]');
  const fail=message=>{error.textContent=message;error.hidden=false;};
  const joinBoard=async notice=>{if(board().joined)return;toast(notice);await api('profile_name_save',{name:d.name,joinBoard:true});d.board={...board(),joined:true};await store.load();};
  const paintAvatar=()=>{
   const button=hero.querySelector('[data-hero-avatar]'),avatarNote=hero.querySelector('.profile-hero-note');
   const initial=esc([...(d.name||'?')][0]||'?'),status=d.pic?.status;
   button.innerHTML=`${d.pic?.image&&status==='approved'?`<img src="${esc(d.pic.image)}" alt="">`:initial}<span class="profile-hero-avatar-edit" aria-hidden="true">${PEN}<b>${h.pick}</b></span>`;
   avatarNote.hidden=status!=='pending'&&status!=='rejected';
   avatarNote.dataset.status=status||'';
   avatarNote.textContent=status==='pending'?h.checking:status==='rejected'?h.rejected:'';
  };
  paintAvatar();
  const avatarBtn=hero.querySelector('[data-hero-avatar]');let choosingAvatar=false;
  avatarBtn.onclick=async()=>{
   if(choosingAvatar)return;
   choosingAvatar=true;
   const w=avatarCropWords(locale);
   try{
    const file=await pickImageFile();if(!file)return;
    let data;try{data=await cropAvatarFile(file,locale,h.useCrop);}catch(error){toast(w[error.message]||w.unreadable);return;}
    if(!data||!hero.isConnected)return;
    avatarBtn.classList.add('is-busy');
    await joinBoard(h.joining);
    const r=await api('leaderboard_avatar_set',{data});if(r?.state!=='ok'){toast(h.offline);return;}
    toast(r.status==='approved'?w.approved:r.status==='rejected'?w.rejected:w.pending);
    d.pic={status:r.status,image:r.status==='approved'?data:''};if(hero.isConnected)paintAvatar();window.dispatchEvent(new Event('megulit-profile-changed'));
   }catch(e){toast(String(e?.message||h.offline));}
   finally{choosingAvatar=false;avatarBtn.classList.remove('is-busy');}
  };
  /* 1.4.32 the banner: pick, crop 3:1 (avatar-crop.js), upload; or remove. Like the picture it needs the leaderboard. */
  const cw=cardWords(locale);let bannerBusy=false;
  const bindBanner=()=>{hero.querySelector('[data-banner-pick]')?.addEventListener('click',pickBanner);hero.querySelector('[data-banner-remove]')?.addEventListener('click',dropBanner);};
  /* late (the relay's banner after the one kept on this PC): the same picture stays untouched; a new one is decoded first,
     then fades in over the old one, which goes once it is covered */
  const paintBanner=(late=false)=>{const old=hero.querySelector('[data-pcard-banner]');if(!old)return;const before=old.querySelector(':scope>img')?.getAttribute('src')||'';
   if(late&&before===(d.banner||''))return;
   old.outerHTML=bannerHTML(d.banner,{locale,editable:true});bindBanner();if(!late)return;
   const now=hero.querySelector('[data-pcard-banner]'),img=now.querySelector(':scope>img');let prev=null;
   if(before){prev=document.createElement('img');prev.src=before;prev.alt='';prev.setAttribute('aria-hidden','true');prev.dataset.bannerPrev='';now.prepend(prev);}
   if(!img){const out=prev&&!matchMedia('(prefers-reduced-motion:reduce)').matches?prev.animate([{opacity:1},{opacity:0}],{duration:FADE_MS,easing:'ease-out'}):null;
    if(out)out.onfinish=()=>prev.remove();else prev?.remove();return;}
   img.style.opacity='0';
   img.decode().catch(()=>{}).then(()=>{img.style.opacity='';const run=fadeIn(img);if(run)run.onfinish=()=>prev?.remove();else prev?.remove();});};
  const bannerWorking=on=>{bannerBusy=on;const el=hero.querySelector('[data-pcard-banner]');el?.classList.toggle('is-busy',on);el?.setAttribute('aria-busy',on?'true':'false');if(on)el?.setAttribute('data-busy-label',cw.bannerBusy);};
  async function pickBanner(){
   if(bannerBusy)return;bannerBusy=true;const w=avatarCropWords(locale);
   try{
    const file=await pickImageFile();if(!file)return;
    let data;try{data=await cropBannerFile(file,locale);}catch(error){toast(w[error.message]||w.unreadable);return;}
    if(!data||!hero.isConnected)return;
    bannerWorking(true);
    await joinBoard(h.bannerJoining);
    const r=await api('leaderboard_banner_set',{data});if(r?.state!=='ok'){toast(h.offline);return;}
    if(r.status==='approved'){d.banner=safePicture(r.image)||data;toast(h.bannerApproved);}else toast(h.bannerRejected);
   }catch(e){toast(String(e?.message||h.offline));}
   finally{bannerWorking(false);if(hero.isConnected)paintBanner();}
  }
  async function dropBanner(){
   if(bannerBusy)return;bannerWorking(true);
   try{const r=await api('leaderboard_banner_remove');if(r?.state!=='ok'){toast(h.offline);return;}d.banner='';toast(h.bannerRemoved);}
   catch(e){toast(String(e?.message||h.offline));}
   finally{bannerWorking(false);if(hero.isConnected)paintBanner();}
  }
  bindBanner();
  const lv0=readerLevel(d.stats,d.school);
  hero.querySelector('[data-class-go]')?.addEventListener('click',()=>openRite({api,locale,esc,toast,current:d.school,pending:lv0.pending,xpTotal:lv0.xp+lv0.pending,
   onDone:()=>paintHero(hero)}));
  const nameBtn=hero.querySelector('[data-hero-name]');
  nameBtn.onclick=()=>{
   const input=document.createElement('input');input.type='text';input.maxLength=16;input.value=d.name||'';input.className='profile-hero-name-input';input.setAttribute('aria-label',h.rename);
   nameBtn.replaceWith(input);input.focus();input.select();let done=false;
   const finish=async save=>{if(done)return;done=true;const v=input.value.trim();
    if(save&&v&&v!==d.name){try{
     const result=await api('profile_name_save',{name:v,joinBoard:false});
     d.name=result.name;sync(d.name);window.dispatchEvent(new Event('megulit-profile-changed'));toast(h.saved);error.hidden=true;
    }catch(e){
     /* a refused name stays in the box with the reason, so it can be fixed */
     fail(profileErrorText(e,locale));done=false;input.focus();return;}}
    if(!input.isConnected)return;
    const focused=document.activeElement===input;
    nameBtn.querySelector('[data-hero-name-text]').textContent=d.name;
    input.replaceWith(nameBtn);paintAvatar();if(focused)nameBtn.focus();};
   input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();finish(true);}else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();finish(false);}};
   input.onblur=()=>finish(true);
  };
  flushBio=async()=>true;

  /* the signature: a click turns it into a box. Enter or leaving the box saves, Esc puts the old one back; a refusal
     (E400) keeps the text in the box with the reason. */
  const about=hero.querySelector('[data-pcard-about]');
  const bindBio=()=>{const shown=about.querySelector('[data-bio-edit]');if(shown)shown.onclick=editBio;};
  function editBio(){
   const shown=about.querySelector('[data-bio-edit]'),field=document.createElement('label');field.className='pcard-bio-edit';
   field.innerHTML=`<input type="text" name="profileBio" maxlength="60" placeholder="${esc(h.bioPh)}" aria-label="${esc(h.bio)}" autocomplete="off"><small>${h.bioHint}</small>`;
   const input=field.querySelector('input');input.value=d.bio||'';shown.replaceWith(field);input.focus();input.select();
   /* PR #1853 review: the box stays open while a save is on the way. An Enter or a blur in that time saves again once
      it is back, and text typed on after the save left stays in the box instead of being replaced by the saved one. */
   let saving=null,again=false,againFocus=false;
   const back=focus=>{if(!field.isConnected)return;field.outerHTML=bioHTML(d,h);bindBio();flushBio=async()=>true;if(focus)about.querySelector('[data-bio-edit]')?.focus();};
   const save=async focus=>{
    for(;;){const v=input.value.trim();if(v===(d.bio||'')){error.hidden=true;back(focus);return true;}
     error.hidden=true;let saved=false;
     try{const r=await store.save({bio:v});saved=r?.state==='ok';if(saved)d.bio=store.get().bio||'';else fail(profileLockText(r,locale)||profileErrorText(r?.error||'',locale));}
     catch(e){fail(profileErrorText(e,locale));}
     if(!saved){again=againFocus=false;if(focus&&input.isConnected)input.focus();return false;}
     toast(h.saved);
     if(again){focus=focus||againFocus;again=againFocus=false;continue;}
     if(input.value.trim()===v)back(focus);
     return true;}};
   const commit=focus=>{if(saving){again=true;againFocus=againFocus||focus;return saving;}saving=save(focus).finally(()=>{saving=null;});return saving;};
   flushBio=()=>commit(false);
   input.onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();commit(true);}else if(event.key==='Escape'){event.preventDefault();event.stopPropagation();error.hidden=true;back(true);}};
   input.onblur=()=>{if(hero.isConnected)commit(false);};
  }
  bindBio();
  bindFavorites();

  /* favourite games: × takes one off, the + slot (MeguLit's own list, select-control.js) puts one on; saved at once.
     The card shows each change before its save returns, so the next change starts from it (PR #1853 review: two
     games taken off before the first save returned brought the first one back). Once the last save is back the card
     shows what the server keeps. */
  let favoritesSaving=0;
  /* drawn again with the covers already shown carried over (no stand-in flashing back); late, a game the card did not
     have yet fades in, and so does the + slot that was held still */
  const paintFavorites=(late=false)=>{const section=hero.querySelector('[data-pcard-favorites]');if(!section)return;
   const shown=new Map([...section.querySelectorAll('[data-cover-title]')].map(li=>[li.dataset.coverTitle,{cover:li.querySelector('.pcard-cover'),backdrop:li.style.getPropertyValue('--cover')}]));
   const held=section.getAttribute('aria-busy')==='true';
   section.outerHTML=favoritesFor(d,h);bindFavorites();const now=hero.querySelector('[data-pcard-favorites]');
   for(const li of now.querySelectorAll('[data-cover-title]')){const old=shown.get(li.dataset.coverTitle);
    if(old?.cover?.classList.contains('has-image')){li.querySelector('.pcard-cover').replaceWith(old.cover);if(old.backdrop)li.style.setProperty('--cover',old.backdrop);}
    if(late&&!old)fadeIn(li);}
   if(late&&held&&now.getAttribute('aria-busy')!=='true')fadeIn(now.querySelector('.pcard-cover-add'),.4);
   fillCovers(now,coverApi);};
  const saveFavorites=async next=>{if(loadingProfile())return;error.hidden=true;d.favorites=next;paintFavorites();favoritesSaving++;let saved=false;
   try{const r=await store.save({favorites:next});saved=r?.state==='ok';if(!saved)fail(profileLockText(r,locale)||profileErrorText(r?.error||'',locale));}
   catch(e){fail(profileErrorText(e,locale));}
   if(--favoritesSaving)return;
   d.favorites=store.get()?.favorites||[];if(saved)toast(h.saved);if(hero.isConnected)paintFavorites();};
  function bindFavorites(){
   const section=hero.querySelector('[data-pcard-favorites]');if(!section)return;
   section.querySelectorAll('[data-remove-favorite]').forEach(b=>b.onclick=()=>saveFavorites(d.favorites.filter((_,i)=>i!==Number(b.dataset.removeFavorite))));
   const add=section.querySelector('[data-add-favorite]');
   if(add){add.onchange=()=>{const title=add.value;if(!title||d.favorites.some(f=>f.title===title)||d.favorites.length>=5)return;saveFavorites([...d.favorites,{title,vndb:''}]);};
    /* loaded on use: select-control.js listens on window as it loads, which the node-side imports of this file lack */
    import('./select-control.js').then(m=>{if(section.isConnected)m.enhanceSelects(section);}).catch(()=>{});}
  }
  /* the parts the relay answers later, drawn again in place: the signature and the games once the profile is back (or
     the switches beside change it; an open signature box or a games save on the way is left alone), the picture and
     the banner unless one is being changed */
  /* the card and the switches beside it hear of the same answer: drawn once (a second drawing would cut the fade short) */
  const profileKey=()=>JSON.stringify([loadingProfile(),profileLockText(store.get(),locale),d.bio,d.favorites.map(f=>f.title)]);let painted=profileKey();
  const paintProfile=()=>{if(!hero.isConnected||about.querySelector('[name=profileBio]')||favoritesSaving)return;
   const key=profileKey();if(key===painted)return;painted=key;
   const old=about.querySelector('.pcard-bio'),was=old.textContent.trim();
   old.outerHTML=bioHTML(d,h);bindBio();const now=about.querySelector('.pcard-bio');if(now.textContent.trim()!==was)fadeIn(now);
   paintFavorites(true);};
  return {profile:paintProfile,avatar:()=>{if(!choosingAvatar)paintAvatar();},banner:()=>{if(!bannerBusy)paintBanner(true);}};
 }
 async function paint(){
  let state;try{state=await api('account_status',{autoSync:false});}catch{state=null;}
  if(!page.isConnected)return;
  watch?.disconnect();delete page.dataset.visitor;
  if(!state){swap(`<div class="profile-page-intro"><p class="settings-help">${t.offline}</p></div>`);return;}
  if(!state.loggedIn)paintLogin(state);else await paintEditor();
 }
 swap('<div class="profile-page-loading"><span class="spinner"></span></div>');
 await paint();
 document.addEventListener('megulit:reader-class',classChanged);
 return ()=>{revision++;document.removeEventListener('megulit:reader-class',classChanged);watch?.disconnect();flushBio().catch(()=>{});};
}
