// SPDX-License-Identifier: GPL-3.0-or-later
/* E404 个人主页 as its own panel (a drawer on the right, grimoire style), opened from the 我的主页 chip on the 排行榜
   page, the 编辑个人主页 links, a profile card and Settings search. Signed out it shows sign-up / sign-in first (one
   flow: e-mail + 6-digit code; the first sign-in creates the account) with what an account unlocks; once signed in
   the same panel turns into the profile editor (web/profile-settings.js) without closing or moving. Signing out turns
   it back. The drawer has a fixed size; only its body changes, with a short fade. */
import {mountEmailLogin} from './account-ui.js';
import {leaderboardWords} from './leaderboard-view.js';
import {mountProfileSettings} from './profile-settings.js';
import {avatarCropWords,cropAvatarFile,cropBannerFile,pickImageFile} from './avatar-crop.js';
import {bannerHTML,figuresHTML,favoritesHTML,fillCovers,safePicture,cardWords} from './profile-card.js';
import {showSharingNotice} from './sharing-notice.js';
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

const HERO={zh:{noBio:'还没有签名',useCrop:'使用此裁剪',edit:'编辑资料',save:'保存',cancel:'取消',pick:'更换头像',rename:'改昵称',checking:'头像审核中',rejected:'头像没有通过审核，换一张吧',
 joining:'设置头像会同时参加排行榜',saved:'已保存',offline:'暂时连不上联网服务',xp:'经验',
 bannerJoining:'设置背景图会同时参加排行榜',bannerApproved:'背景图已更新',bannerRejected:'这张背景图没有通过审核，换一张吧',bannerRemoved:'背景图已移除'},
 ja:{noBio:'ひとことはまだありません',useCrop:'この範囲を使う',edit:'プロフィールを編集',save:'保存',cancel:'キャンセル',pick:'アイコンを変更',rename:'ニックネームを変更',checking:'アイコン審査中',rejected:'アイコンが審査を通過しませんでした',
  joining:'アイコンを設定するとランキングにも参加します',saved:'保存しました',offline:'オンラインサービスに接続できません',xp:'経験値',
  bannerJoining:'背景画像を設定するとランキングにも参加します',bannerApproved:'背景画像を更新しました',bannerRejected:'この背景画像は審査を通過しませんでした。別の画像をお試しください',bannerRemoved:'背景画像を削除しました'},
 en:{noBio:'No signature yet',useCrop:'Use crop',edit:'Edit profile',save:'Save',cancel:'Cancel',pick:'Change picture',
  rename:'Rename',checking:'Picture being checked',rejected:'Picture not approved; try another',joining:'Setting a picture also joins the leaderboard',saved:'Saved',
  offline:'Cannot reach the online service',xp:'XP',
  bannerJoining:'Setting a banner also joins the leaderboard',bannerApproved:'Banner updated',bannerRejected:'This banner was not approved; try another',bannerRemoved:'Banner removed'}};
async function heroData(api){
 const [board,prof,view,pic,cls,banner]=await Promise.all([api('leaderboard_profile',{}).catch(()=>null),api('leaderboard_profile_get',{}).catch(()=>null),api('leaderboard_view',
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
 const saving=()=>!!body.querySelector('.profile-identity-form[inert]');
 const finish=()=>{if(!dialog.isConnected)return;dialog.remove();if(current===dialog)current=null;onClose();};
 const close=()=>{if(!saving()){dialog.close();finish();}};
 dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
 dialog.addEventListener('close',finish,{once:true});
 dialog.addEventListener('click',e=>{if(e.target===dialog)close();});
 dialog.querySelector('[data-close]').onclick=close;
 /* swap the body with a short fade; the drawer itself never changes size or place */
 const swap=html=>{body.classList.remove('is-in');body.innerHTML=html;void body.offsetWidth;body.classList.add('is-in');};
 const paintLogin=state=>{
  if(!state.configured){swap(`<div class="profile-panel-intro"><p class="settings-help">${t.notReady}</p></div>`);return;}
  swap(`<section class="profile-panel-intro"><h3>${t.joinTitle}</h3><p class="settings-help">${t.joinText}</p><ul class="profile-perks">${t.perks.map(p=>`<li>${p}</li>`).join('')}</ul><div class="profile-panel-login" data-login-box></div><p class="profile-privacy">${t.privacy}</p></section>`);
  /* 1.4.32 signing in turns sharing on (once per install, services/leaderboard.cjs sharingDefaults) before the editor shows its switches */
  mountEmailLogin(body.querySelector('[data-login-box]'),{api,locale,esc,toast,onDone:async()=>{toast(t.welcome);await showSharingNotice({api,locale,esc}).catch(()=>{});await paint();}});
 };
 const paintEditor=async()=>{
  /* 2026-11-12 (user: the profile was only a settings form): a real profile first — avatar, name and signature,
     four lifetime figures, favourite games — then the settings below. 1.4.32: drawn as the same card others see
     (profile-card.js), with the banner editable here. */
  swap('<section class="profile-hero" data-hero aria-live="polite"></section><div data-editor class="profile-panel-editor"></div>');
  paintHero(body.querySelector('[data-hero]')).catch(()=>{});
  await mountProfileSettings({content:body.querySelector('[data-editor]'),api,locale,esc,toast,openSection:section=>{close();openSettings(section);},onSignedOut:()=>paint()});
 };

 async function paintHero(hero){
  const data=await heroData(api);if(hero.isConnected)renderHero(hero,data);
 }

 function renderHero(hero,d){
  const h=HERO[locale]||HERO.zh;
  const nf=new Intl.NumberFormat({zh:'zh-CN',ja:'ja-JP',en:'en-US'}[locale]||'zh-CN');
  const lv=readerLevel(d.stats,d.school),cw=classWords(locale);
  hero.innerHTML=`<article class="pcard is-self">${bannerHTML(d.banner,{locale,editable:true})}<div class="pcard-head"><button type="button" class="profile-hero-avatar pcard-avatar" data-hero-avatar title="${h.pick}" aria-label="${h.pick}"></button><div class="pcard-actions"><button type="button" class="secondary" data-edit-profile>${h.edit}</button></div></div>
<div class="pcard-who"><h3 class="pcard-name"><button type="button" class="profile-hero-name" data-hero-name title="${h.rename}"><span data-hero-name-text>${esc(d.name||h.rename)}</span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 11.5V13h1.5l6.8-6.8-1.5-1.5L3 11.5zm9.7-6.2a.6.6 0 000-.9l-1-1a.6.6 0 00-.9 0l-.8.8 1.9 1.9.8-.8z"/></svg></button></h3><small class="profile-hero-note" hidden></small>
<div class="profile-rank"><span class="profile-rank-lv">Lv.<b>${lv.level}</b></span><span class="profile-rank-name">${d.school?`<i class="profile-school" style="--c:${SCHOOLS[d.school].color}">${esc(elementName(d.school,locale))}</i>`:''}${esc(rankTitle(lv.level,locale,d.school))}${lv.level>=SCHOOL_LEVEL?`<button type="button" class="profile-class-go${lv.locked?' is-due':''}" data-class-go>${d.school?cw.again:cw.open}</button>`:`<small class="profile-class-locked">${cw.locked(SCHOOL_LEVEL)}</small>`}</span><span class="profile-rank-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${lv.need}" aria-valuenow="${lv.into}" aria-label="${h.xp}"><i style="--p:${(lv.into/lv.need*100).toFixed(1)}%"></i></span><span class="profile-rank-xp">${lv.locked?`<b class="profile-rank-due">${esc(cw.due)}</b>`:`${nf.format(lv.into)} / ${nf.format(lv.need)} ${h.xp}`}</span></div>
${d.bio?`<p class="pcard-bio">${esc(d.bio)}</p>`:`<p class="pcard-bio is-empty">${h.noBio}</p>`}</div>
<div class="pcard-body">${figuresHTML(d.stats,locale)}${favoritesHTML(d.favorites,{locale,esc})}</div></article>`;
  bindHero(hero,d,h);fillCovers(hero,api);
 }

 /* 2026-11-12 (user): the header is where the picture and the name change. Choosing a picture joins the leaderboard
    when not joined yet (the picture only exists there); the name uses the
    same name check as before, and into the local setting otherwise. */
 function bindHero(hero,d,h){
  const board=()=>d.board||{},sync=v=>{const f=body.querySelector('[name=leaderboardName]');if(f)f.value=v;};
  const avatarBtn=hero.querySelector('[data-hero-avatar]');
  const paintAvatar=()=>{
   const button=hero.querySelector('[data-hero-avatar]'),avatarNote=hero.querySelector('.profile-hero-note');
   const initial=esc([...(d.name||'?')][0]||'?'),status=d.pic?.status;
   button.innerHTML=`${d.pic?.image&&status==='approved'?`<img src="${esc(d.pic.image)}" alt="">`:initial}<span class="profile-hero-avatar-edit" aria-hidden="true">${h.pick}</span>`;
   avatarNote.hidden=status!=='pending'&&status!=='rejected';
   avatarNote.dataset.status=status||'';
   avatarNote.textContent=status==='pending'?h.checking:status==='rejected'?h.rejected:'';
  };
  paintAvatar();
  let choosingAvatar=false;
  avatarBtn.onclick=async()=>{
   if(choosingAvatar||hero.querySelector('form'))return;
   choosingAvatar=true;
   const w=avatarCropWords(locale);
   try{
    const file=await pickImageFile();if(!file)return;
    let data;try{data=await cropAvatarFile(file,locale);}catch(error){toast(w[error.message]||w.unreadable);return;}
    if(!data||!hero.isConnected)return;
    avatarBtn.classList.add('is-busy');
    if(!board().joined){toast(h.joining);await api('profile_name_save',{name:d.name,joinBoard:true});d.board={...board(),joined:true};}
    const r=await api('leaderboard_avatar_set',{data});if(r?.state!=='ok'){toast(h.offline);return;}
    toast(r.status==='approved'?w.approved:r.status==='rejected'?w.rejected:w.pending);
    d.pic={status:r.status,image:r.status==='approved'?data:''};if(hero.isConnected)paintAvatar();window.dispatchEvent(new Event('megulit-profile-changed'));
   }catch(e){toast(String(e?.message||h.offline));}
   finally{choosingAvatar=false;avatarBtn.classList.remove('is-busy');}
  };
  /* 1.4.32 the banner: pick, crop 3:1 (avatar-crop.js), upload; or remove. Like the picture it needs the leaderboard. */
  const cw=cardWords(locale);let bannerBusy=false;
  const bindBanner=()=>{hero.querySelector('[data-banner-pick]')?.addEventListener('click',pickBanner);hero.querySelector('[data-banner-remove]')?.addEventListener('click',dropBanner);};
  const paintBanner=()=>{const old=hero.querySelector('[data-pcard-banner]');if(!old)return;old.outerHTML=bannerHTML(d.banner,{locale,editable:true});bindBanner();};
  const bannerWorking=on=>{bannerBusy=on;const el=hero.querySelector('[data-pcard-banner]');el?.classList.toggle('is-busy',on);el?.setAttribute('aria-busy',on?'true':'false');if(on)el?.setAttribute('data-busy-label',cw.bannerBusy);};
  async function pickBanner(){
   if(bannerBusy||hero.querySelector('form'))return;bannerBusy=true;const w=avatarCropWords(locale);
   try{
    const file=await pickImageFile();if(!file)return;
    let data;try{data=await cropBannerFile(file,locale);}catch(error){toast(w[error.message]||w.unreadable);return;}
    if(!data||!hero.isConnected)return;
    bannerWorking(true);
    if(!board().joined){toast(h.bannerJoining);await api('profile_name_save',{name:d.name,joinBoard:true});d.board={...board(),joined:true};}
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
   if(hero.querySelector('form'))return;
   const input=document.createElement('input');input.type='text';input.maxLength=16;input.value=d.name||'';input.className='profile-hero-name-input';input.setAttribute('aria-label',
    h.rename);
   nameBtn.replaceWith(input);input.focus();input.select();let done=false;
   const finish=async save=>{if(done)return;done=true;const v=input.value.trim();
    if(save&&v&&v!==d.name){try{
     const result=await api('profile_name_save',{name:v,joinBoard:false});
     d.name=result.name;sync(d.name);window.dispatchEvent(new Event('megulit-profile-changed'));toast(h.saved);
    }catch(e){toast(String(e?.message||h.offline));}}
    if(!input.isConnected)return;
    const focused=document.activeElement===input;
    nameBtn.querySelector('[data-hero-name-text]').textContent=d.name;
    input.replaceWith(nameBtn);paintAvatar();if(focused)nameBtn.focus();};
   input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();finish(true);}else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();finish(false);}};
   input.onblur=()=>finish(true);
  };
  const edit=()=>{
   if(hero.querySelector('form')||choosingAvatar||hero.querySelector('.profile-hero-name-input'))return;
   const words=avatarCropWords(locale),form=document.createElement('form');
   form.className='profile-identity-form';
   form.innerHTML=`<label>${h.rename} <input name="nickname" maxlength="16" required></label>
    <button type="button" class="secondary" data-picture>${h.pick}</button><img width="48" height="48" alt="" hidden>
    <button type="submit" class="primary">${h.save}</button><button type="button" class="secondary" data-cancel>${h.cancel}</button><p role="status"></p>`;
   const input=form.elements.nickname,preview=form.querySelector('img'),status=form.querySelector('[role=status]');
   let picture='';
   const settings=body.querySelector('[data-editor]');settings.inert=true;
   const editButton=hero.querySelector('[data-edit-profile]');
   editButton.hidden=true;hero.querySelector('[data-class-go]')?.setAttribute('disabled','');hero.append(form);input.value=d.name;input.focus();
   form.querySelector('[data-cancel]').onclick=()=>paintEditor();
   const choose=async()=>{
    const file=await pickImageFile();if(!file)return;
    try{const data=await cropAvatarFile(file,locale,h.useCrop);if(data){picture=data;preview.src=data;preview.hidden=false;status.textContent=d.board?.joined?'':h.joining;}}
    catch(error){status.textContent=words[error.message]||words.unreadable;}
   };
   form.querySelector('[data-picture]').onclick=choose;
   form.onsubmit=async event=>{
    event.preventDefault();if(form.inert)return;
    form.inert=true;status.textContent='';
    try{
     const board=await api('leaderboard_profile',{}),name=input.value.trim();
     if(name!==board.name||(picture&&!board.joined)){
      const saved=await api('profile_name_save',{name,joinBoard:!!picture});
      input.value=saved.name;
      d.name=saved.name;sync(d.name);nameBtn.querySelector('[data-hero-name-text]').textContent=saved.name;
     }
     if(picture){
      const result=await api('leaderboard_avatar_set',{data:picture});
      if(result?.state!=='ok')throw Error(result?.error||h.offline);
      toast(words[result.status]||words.pending);
     }else toast(h.saved);
     if(dialog.open)await paintEditor();
    }catch(error){
     const code=String(error?.message||error).replace(/^LEADERBOARD_/,'');
     status.textContent=leaderboardWords(locale)[code]||h.offline+' ('+code+')';
    }
    finally{
     form.inert=false;
     window.dispatchEvent(new Event('megulit-profile-changed'));
    }
   };

  };
  hero.querySelector('[data-edit-profile]').onclick=()=>edit();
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
