// SPDX-License-Identifier: GPL-3.0-or-later
/* E404 个人主页 as its own panel (a drawer on the right, grimoire style), opened from the 我的主页 chip on the 排行榜
   page, the 编辑个人主页 links, a profile card and Settings search. Signed out it shows sign-up / sign-in first (one
   flow: e-mail + 6-digit code; the first sign-in creates the account) with what an account unlocks; once signed in
   the same panel turns into the profile editor (web/profile-settings.js) without closing or moving. Signing out turns
   it back. The drawer has a fixed size; only its body changes, with a short fade. */
import {mountEmailLogin} from './account-ui.js';
import {mountProfileSettings,createProfileStore,profileErrorText,profileLockText} from './profile-settings.js';
import {avatarCropWords,cropAvatarFile,cropBannerFile,pickImageFile} from './avatar-crop.js';
import {bannerHTML,figuresHTML,favoritesHTML,fillCovers,safePicture,cardWords} from './profile-card.js';
import {readerLevel,rankTitle,SCHOOLS,SCHOOL_LEVEL,classWords,openRite,elementName} from './reader-class.js';
const T={
 zh:{title:'个人主页',close:'关闭',joinTitle:'注册 / 登录 MeguLit 账号',joinText:'用邮箱收一个 6 位验证码就能登录，第一次登录就是注册，不用密码',
  perks:['公开个人主页：头像、签名、最喜欢的游戏','关注别的读者，看他们最近在玩什么，找到同好','参加排行榜，几台电脑合并成一行','云同步单词、收藏的句子和阅读记录'],
  privacy:'邮箱只用来登录，不会显示在任何地方',notReady:'联网服务还在准备中，暂时不能登录',offline:'暂时连不上联网服务',welcome:'已登录，欢迎'},
 ja:{title:'プロフィール',close:'閉じる',joinTitle:'MeguLit アカウントに登録 / ログイン',joinText:'メールに届く 6 桁のコードでログインします。初回のログインがそのまま登録になり、パスワードは不要です',
  perks:['プロフィールを公開：アイコン・ひとこと・好きなゲーム','ほかの読者をフォローして最近読んでいるゲームを見たり、同好を探したり','ランキングに参加（複数の PC を 1 行にまとめます）','単語・保存した文・読書記録をクラウド同期'],
  privacy:'メールアドレスはログインにのみ使い、どこにも表示されません',notReady:'オンラインサービスは準備中のため、まだログインできません',offline:'オンラインサービスに接続できません',welcome:'ログインしました'},
 en:{title:'Profile',close:'Close',joinTitle:'Sign up / sign in to MeguLit',joinText:'Sign in with a 6-digit code sent to your e-mail; the first sign-in creates your account. No password',
  perks:['A public profile: picture, signature, favourite games','Follow readers, see what they read lately, find kindred ones','Join the leaderboard, all your PCs as one row',
   'Cloud sync for words, saved sentences and reading records'],
  privacy:'Your e-mail is only used to sign in and is never shown',notReady:'Online services are not ready yet, so signing in is unavailable',offline:'Cannot reach the online service right now',
   welcome:'Signed in'}
};

const HERO={zh:{noBio:'还没有签名',useCrop:'使用此裁剪',edit:'编辑资料',done:'完成',bio:'签名',bioHint:'一行，最多 60 字；不能有网址、成人或辱骂内容',bioPh:'比如：爆裂魔法一日一发',addFavorite:'添加游戏',removeFavorite:'移除',save:'保存',cancel:'取消',pick:'更换头像',rename:'改昵称',checking:'头像审核中',rejected:'头像没有通过审核，换一张吧',
 joining:'设置头像会同时参加排行榜',saved:'已保存',offline:'暂时连不上联网服务',xp:'经验',
 bannerJoining:'设置背景图会同时参加排行榜',bannerApproved:'背景图已更新',bannerRejected:'这张背景图没有通过审核，换一张吧',bannerRemoved:'背景图已移除'},
 ja:{noBio:'ひとことはまだありません',useCrop:'この範囲を使う',edit:'プロフィールを編集',done:'完了',bio:'ひとこと',bioHint:'1 行、60 文字まで。URL・成人向け・暴言は使えません',bioPh:'例：爆裂魔法は一日一発',addFavorite:'ゲームを追加',removeFavorite:'外す',save:'保存',cancel:'キャンセル',pick:'アイコンを変更',rename:'ニックネームを変更',checking:'アイコン審査中',rejected:'アイコンが審査を通過しませんでした',
  joining:'アイコンを設定するとランキングにも参加します',saved:'保存しました',offline:'オンラインサービスに接続できません',xp:'経験値',
  bannerJoining:'背景画像を設定するとランキングにも参加します',bannerApproved:'背景画像を更新しました',bannerRejected:'この背景画像は審査を通過しませんでした。別の画像をお試しください',bannerRemoved:'背景画像を削除しました'},
 en:{noBio:'No signature yet',useCrop:'Use crop',edit:'Edit profile',done:'Done',bio:'Signature',bioHint:'One line, up to 60 characters; no links, adult or abusive content',bioPh:'e.g. One explosion a day',addFavorite:'Add a game',removeFavorite:'Remove',save:'Save',cancel:'Cancel',pick:'Change picture',
  rename:'Rename',checking:'Picture being checked',rejected:'Picture not approved; try another',joining:'Setting a picture also joins the leaderboard',saved:'Saved',
  offline:'Cannot reach the online service',xp:'XP',
  bannerJoining:'Setting a banner also joins the leaderboard',bannerApproved:'Banner updated',bannerRejected:'This banner was not approved; try another',bannerRemoved:'Banner removed'}};
async function heroData(api,store){
 const [board,prof,view,pic,cls,banner]=await Promise.all([api('leaderboard_profile',{}).catch(()=>null),store.load(),api('leaderboard_view',
  {period:'all',metric:'seconds'}).catch(()=>null),api('leaderboard_avatar_status').catch(()=>null),api('reader_class_get').catch(()=>null),api('leaderboard_banner_status').catch(()=>null)]);
 return {board,school:SCHOOLS[cls?.element]?cls.element:'',pic:pic?.state==='ok'?pic:null,banner:banner?.state==='ok'?safePicture(banner.image):'',name:board?.name||'',bio:prof?.state==='ok'?prof.bio:'',favorites:prof?.state==='ok'?(prof.favorites||[]):[],
  stats:view?.local?.stats?.all||null,streak:view?.local?.currentStreak};
}

/* the level, ranks and 转职 live in reader-class.js */
export {readerLevel};
export const panelWords=locale=>T[locale]||T.zh;
let current=null;
/* opens (or brings back) the panel; onClose runs once when it closes, e.g. to refresh the 排行榜 page */
export async function openProfilePanel({api,locale,esc,toast,onClose=()=>{},openSettings=()=>{}}){
 if(current?.isConnected&&current.open){current.querySelector('[data-close]')?.focus();return current;}
 const t=panelWords(locale),dialog=document.createElement('dialog');dialog.className='profile-panel';dialog.setAttribute('aria-label',t.title);
 dialog.innerHTML=`<header class="profile-panel-head"><h2>${t.title}</h2><button type="button" class="profile-panel-close" data-close aria-label="${t.close}">×</button></header><div class="profile-panel-body settings-content" data-body></div>`;
 /* inside .main so the settings form styles (.main .settings-content …) apply; a modal dialog is drawn on top anyway */
 (document.querySelector('.main')||document.body).append(dialog);current=dialog;
 const body=dialog.querySelector('[data-body]');
 const finish=()=>{if(!dialog.isConnected)return;dialog.remove();if(current===dialog)current=null;onClose();};
 const close=()=>{flushBio().catch(()=>{});dialog.close();finish();};
 dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
 dialog.addEventListener('close',finish,{once:true});
 dialog.addEventListener('click',e=>{if(e.target===dialog)close();});
 dialog.querySelector('[data-close]').onclick=close;
 /* swap the body with a short fade; the drawer itself never changes size or place */
 const swap=html=>{body.classList.remove('is-in');body.innerHTML=html;void body.offsetWidth;body.classList.add('is-in');};
 const paintLogin=state=>{
  if(!state.configured){swap(`<div class="profile-panel-intro"><p class="settings-help">${t.notReady}</p></div>`);return;}
  swap(`<section class="profile-panel-intro"><h3>${t.joinTitle}</h3><p class="settings-help">${t.joinText}</p><ul class="profile-perks">${t.perks.map(p=>`<li>${p}</li>`).join('')}</ul><div class="profile-panel-login" data-login-box></div><p class="profile-privacy">${t.privacy}</p></section>`);
  /* 1.4.32 the sign-in form applies sharing on by default itself (account-ui.js), before this repaints */
  mountEmailLogin(body.querySelector('[data-login-box]'),{api,locale,esc,toast,onDone:async()=>{toast(t.welcome);await paint();}});
 };
 /* 2026-11-12 (user: the profile was only a settings form): a real profile first, then the settings below. 1.4.32:
    drawn as the same card others see (profile-card.js). 1.4.33 (店主: 编辑资料和资料卡内容两套入口，不知道去哪改): the card
    is the only editor. 编辑资料 turns it into edit mode, where the banner, picture, name, signature and favourite
    games change in place and each change is saved at once; 完成 turns it back. Below it only 共享与隐私 and 账号. */
 const store=createProfileStore(api);let hero=null,flushBio=async()=>true;
 const paintEditor=async()=>{
  swap('<section class="profile-hero" data-hero aria-live="polite"></section><div data-editor class="profile-panel-editor"></div>');
  hero=null;paintHero(body.querySelector('[data-hero]')).catch(()=>{});
  await mountProfileSettings({content:body.querySelector('[data-editor]'),api,locale,esc,toast,store,openSection:section=>{close();openSettings(section);},onSignedOut:()=>paint(),
   /* joining or leaving the leaderboard below changes what the card may edit */
   onProfileChanged:p=>{if(!hero?.el.isConnected||hero.d.editing||p?.state!=='ok')return;hero.d.bio=p.bio||'';hero.d.favorites=p.favorites||[];renderHero(hero.el,hero.d);}});
 };

 async function paintHero(el){
  const data=await heroData(api,store);if(el.isConnected){hero={el,d:{...data,editing:false,library:null}};renderHero(el,hero.d);}
 }
 /* covers are asked once per title; re-drawing the card while editing does not ask again */
 const coverCache=new Map();
 const coverApi=async(action,args)=>{const need=(args.titles||[]).filter(t=>!coverCache.has(t));
  if(need.length){const r=await api('profile_covers',{titles:need}).catch(()=>null);if(r?.covers)for(const t of need)coverCache.set(t,r.covers[t]||'');}
  return {covers:Object.fromEntries((args.titles||[]).map(t=>[t,coverCache.get(t)||'']))};};
 const PEN='<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 11.5V13h1.5l6.8-6.8-1.5-1.5L3 11.5zm9.7-6.2a.6.6 0 000-.9l-1-1a.6.6 0 00-.9 0l-.8.8 1.9 1.9.8-.8z"/></svg>';
 const CHECK='<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6.4 11.2L3.2 8l-1 1 4.2 4.2 8-8-1-1z"/></svg>';

 function favoritesFor(d,h){
  const editable=d.editing&&!profileLockText(store.get(),locale);if(!editable)return favoritesHTML(d.favorites,{locale,esc});
  const left=(d.library||[]).filter(title=>!d.favorites.some(f=>f.title===title));
  const add=d.favorites.length<5?`<span class="pcard-cover-slot" aria-hidden="true">＋</span><select data-add-favorite aria-label="${esc(h.addFavorite)}"${left.length?'':' disabled'}><option value="" hidden selected>${esc(h.addFavorite)}</option>${left.map(title=>`<option value="${esc(title)}">${esc(title)}</option>`).join('')}</select>`:'';
  return favoritesHTML(d.favorites,{locale,esc,edit:{remove:h.removeFavorite,add}});
 }

 function renderHero(el,d){
  const h=HERO[locale]||HERO.zh,ed=d.editing;
  const nf=new Intl.NumberFormat({zh:'zh-CN',ja:'ja-JP',en:'en-US'}[locale]||'zh-CN');
  const lv=readerLevel(d.stats,d.school),cw=classWords(locale),lock=profileLockText(store.get(),locale);
  const avatar=ed?`<button type="button" class="profile-hero-avatar pcard-avatar" data-hero-avatar title="${h.pick}" aria-label="${h.pick}"></button>`:`<span class="profile-hero-avatar pcard-avatar" data-hero-avatar></span>`;
  const name=ed?`<button type="button" class="profile-hero-name" data-hero-name title="${h.rename}"><span data-hero-name-text>${esc(d.name||h.rename)}</span>${PEN}</button>`:`<span data-hero-name-text>${esc(d.name||'')}</span>`;
  const bio=!ed?(d.bio?`<p class="pcard-bio">${esc(d.bio)}</p>`:`<p class="pcard-bio is-empty">${h.noBio}</p>`)
   :lock?`<p class="pcard-bio is-empty">${esc(lock)}</p>`
   :`<label class="pcard-bio-edit"><span class="pcard-edit-label">${h.bio}</span><input type="text" name="profileBio" maxlength="60" value="${esc(d.bio||'')}" placeholder="${esc(h.bioPh)}" autocomplete="off"><small>${h.bioHint}</small></label>`;
  el.innerHTML=`<article class="pcard is-self${ed?' is-editing':''}">${bannerHTML(d.banner,{locale,editable:true,editing:ed})}<button type="button" class="pcard-edit-toggle" data-edit-profile aria-pressed="${ed}">${ed?CHECK+h.done:PEN+h.edit}</button>
<div class="pcard-head">${avatar}<div class="pcard-who"><h3 class="pcard-name">${name}</h3><small class="profile-hero-note" hidden></small>
<div class="profile-rank"><span class="profile-rank-lv">Lv.<b>${lv.level}</b></span><span class="profile-rank-name">${d.school?`<i class="profile-school" style="--c:${SCHOOLS[d.school].color}">${esc(elementName(d.school,locale))}</i>`:''}${esc(rankTitle(lv.level,locale,d.school))}${lv.level>=SCHOOL_LEVEL?`<button type="button" class="profile-class-go${lv.locked?' is-due':''}" data-class-go>${d.school?cw.again:cw.open}</button>`:`<small class="profile-class-locked">${cw.locked(SCHOOL_LEVEL)}</small>`}</span><span class="profile-rank-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${lv.need}" aria-valuenow="${lv.into}" aria-label="${h.xp}"><i style="--p:${(lv.into/lv.need*100).toFixed(1)}%"></i></span><span class="profile-rank-xp">${lv.locked?`<b class="profile-rank-due">${esc(cw.due)}</b>`:`${nf.format(lv.into)} / ${nf.format(lv.need)} ${h.xp}`}</span></div></div></div>
<div class="pcard-about">${bio}<p class="leaderboard-error pcard-error" data-card-error hidden></p></div>
<div class="pcard-body">${figuresHTML(d.stats,locale)}${favoritesFor(d,h)}</div></article>`;
  bindHero(el,d,h);fillCovers(el,coverApi);
 }

 /* 2026-11-12 (user): the header is where the picture and the name change (now only in edit mode). Choosing a picture
    or a banner joins the leaderboard when not joined yet (they only exist there); the name uses the same name check as
    before, and into the local setting otherwise. */
 function bindHero(hero,d,h){
  const board=()=>d.board||{},sync=v=>{const f=body.querySelector('[name=leaderboardName]');if(f)f.value=v;};
  const error=hero.querySelector('[data-card-error]');
  const fail=message=>{error.textContent=message;error.hidden=false;};
  const joinBoard=async notice=>{if(board().joined)return;toast(notice);await api('profile_name_save',{name:d.name,joinBoard:true});d.board={...board(),joined:true};await store.load();};
  const setEditing=async on=>{
   if(!on&&!(await flushBio()))return;
   if(on&&!d.library){try{d.library=await api('leaderboard_library',{});}catch{d.library=[];}if(!Array.isArray(d.library))d.library=[];}
   d.editing=on;if(!hero.isConnected)return;renderHero(hero,d);hero.querySelector('[data-edit-profile]')?.focus();
  };
  hero.querySelector('[data-edit-profile]').onclick=()=>setEditing(!d.editing);
  const paintAvatar=()=>{
   const button=hero.querySelector('[data-hero-avatar]'),avatarNote=hero.querySelector('.profile-hero-note');
   const initial=esc([...(d.name||'?')][0]||'?'),status=d.pic?.status;
   button.innerHTML=`${d.pic?.image&&status==='approved'?`<img src="${esc(d.pic.image)}" alt="">`:initial}${d.editing?`<span class="profile-hero-avatar-edit" aria-hidden="true">${PEN}<b>${h.pick}</b></span>`:''}`;
   avatarNote.hidden=status!=='pending'&&status!=='rejected';
   avatarNote.dataset.status=status||'';
   avatarNote.textContent=status==='pending'?h.checking:status==='rejected'?h.rejected:'';
  };
  paintAvatar();
  /* 1.4.32 the banner: pick, crop 3:1 (avatar-crop.js), upload; or remove. Like the picture it needs the leaderboard.
     1.4.33 the empty banner's invitation also opens edit mode, so the change happens where the rest is edited. */
  const cw=cardWords(locale);let bannerBusy=false;
  const bindBanner=()=>{hero.querySelector('[data-banner-pick]')?.addEventListener('click',()=>d.editing?pickBanner():setEditing(true).then(()=>hero.isConnected&&hero.querySelector('[data-banner-pick]')?.click()));hero.querySelector('[data-banner-remove]')?.addEventListener('click',dropBanner);};
  const paintBanner=()=>{const old=hero.querySelector('[data-pcard-banner]');if(!old)return;old.outerHTML=bannerHTML(d.banner,{locale,editable:true,editing:d.editing});bindBanner();};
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
  flushBio=async()=>true;
  if(!d.editing)return;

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
  if(profileLockText(store.get(),locale))return;

  /* the signature: saved 0.9 s after typing stops, on Enter, on leaving the box and before 完成. A refusal keeps the
     text and says why (E400). */
  const bioInput=hero.querySelector('[name=profileBio]');let typing=0;
  const saveBio=async()=>{clearTimeout(typing);const v=bioInput.value.trim();if(v===(store.get()?.bio||''))return true;error.hidden=true;
   try{const r=await store.save({bio:v});if(r?.state==='ok'){d.bio=store.get().bio||'';toast(h.saved);return true;}fail(profileLockText(r,locale)||profileErrorText(r?.error||'',locale));}
   catch(e){fail(profileErrorText(e,locale));}
   return false;};
  flushBio=saveBio;
  bioInput.addEventListener('input',()=>{clearTimeout(typing);typing=setTimeout(saveBio,900);});
  bioInput.addEventListener('change',saveBio);
  bioInput.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();saveBio();}});
  bindFavorites();

  /* favourite games: × takes one off, the add slot (MeguLit's own list, select-control.js) puts one on; saved at once */
  function bindFavorites(){
   const section=hero.querySelector('[data-pcard-favorites]');if(!section)return;
   const saveFavorites=async next=>{error.hidden=true;
    try{const r=await store.save({favorites:next});if(r?.state==='ok'){d.favorites=store.get().favorites||[];toast(h.saved);}else fail(profileLockText(r,locale)||profileErrorText(r?.error||'',locale));}
    catch(e){fail(profileErrorText(e,locale));}
    if(!section.isConnected)return;section.outerHTML=favoritesFor(d,h);bindFavorites();fillCovers(hero.querySelector('[data-pcard-favorites]'),coverApi);};
   section.querySelectorAll('[data-remove-favorite]').forEach(b=>b.onclick=()=>saveFavorites(d.favorites.filter((_,i)=>i!==Number(b.dataset.removeFavorite))));
   const add=section.querySelector('[data-add-favorite]');
   if(add){add.onchange=()=>{const title=add.value;if(!title||d.favorites.some(f=>f.title===title)||d.favorites.length>=5)return;saveFavorites([...d.favorites,{title,vndb:''}]);};
    /* loaded on use: select-control.js listens on window as it loads, which the node-side imports of this file lack */
    import('./select-control.js').then(m=>{if(section.isConnected)m.enhanceSelects(section);}).catch(()=>{});}
  }
 }
 async function paint(){
  let state;try{state=await api('account_status',{autoSync:false});}catch{state=null;}
  if(!dialog.isConnected)return;
  if(!state){swap(`<div class="profile-panel-intro"><p class="settings-help">${t.offline}</p></div>`);return;}
  if(!state.loggedIn)paintLogin(state);else await paintEditor();
 }
 dialog.showModal();
 swap('<div class="profile-panel-loading"><span class="spinner"></span></div>');
 await paint();
 return dialog;
}
