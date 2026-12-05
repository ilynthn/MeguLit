// SPDX-License-Identifier: GPL-3.0-or-later
/* 1.4.32 sharing on by default (maintainer's decision; services/leaderboard.cjs sharingDefaults). Asks the service to
   apply it — once per install, only when signed in — and, the one time it did, shows a small card in the corner of the
   main window: what is public now and where to turn it off. The card is marked seen as soon as it shows, so it never
   comes back; closing it, 知道了 or 去设置 only dismiss it. It is not a dialog: nothing behind it is blocked. */
const T={
 zh:{label:'共享已开启',title:'你的资料卡现在大家都看得到了',lead:'从这个版本起，登录后默认共享，方便群友互相看看。现在公开的是：',
  leaderboard:'排行榜：昵称、头像、等级和阅读字数、时长等汇总',profile:'资料卡：背景图、签名、最喜欢的游戏',games:'读过的游戏：游戏名和每部的阅读量',
  where:'不想公开的话，点右上角头像 › 共享与隐私，随时可以关掉。',open:'去设置',ok:'知道了',close:'关闭'},
 ja:{label:'共有をオンにしました',title:'プロフィールカードがみんなに見えるようになりました',lead:'このバージョンから、ログイン中は共有がオンになります。いま公開されているのは：',
  leaderboard:'ランキング：ニックネーム・アイコン・レベルと、読んだ文字数・時間などの合計',profile:'プロフィールカード：背景画像・ひとこと・好きなゲーム',games:'読んだゲーム：ゲーム名と各ゲームの読書量',
  where:'公開したくないときは、右上のアイコン › 共有とプライバシー からいつでもオフにできます。',open:'設定を開く',ok:'わかった',close:'閉じる'},
 en:{label:'Sharing is on',title:'Others can now see your profile card',lead:'From this version on, sharing is on while you are signed in, so readers can find each other. Public now:',
  leaderboard:'Leaderboard: nickname, picture, level and totals such as characters and time read',profile:'Profile card: banner, signature, favourite games',games:'Games you read: titles and how much you read each',
  where:'To keep any of it private, click your picture at the top right › Sharing and privacy and switch it off at any time.',open:'Open settings',ok:'Got it',close:'Close'}
};
export const sharingWords=locale=>T[locale]||T.zh;
/* settled once the service said it applied (notice) or had applied it before (done); signed out it asks again later */
let settled=false;
/* openProfile: opens the 个人主页 drawer (where the switches are); omitted, 去设置 is not offered */
export async function showSharingNotice({api,locale,esc,openProfile=null}){
 if(settled)return null;
 let r;try{r=await api('sharing_defaults',{locale});}catch{return null;}
 if(r?.state==='notice'||r?.state==='done')settled=true;
 if(r?.state!=='notice'||document.querySelector('.sharing-notice'))return null;
 const w=sharingWords(locale),shared=r.shared||{};
 const items=[shared.leaderboard&&w.leaderboard,shared.profile&&w.profile,shared.games&&w.games].filter(Boolean);
 const card=document.createElement('aside');card.className='sharing-notice';card.setAttribute('role','status');card.setAttribute('aria-label',w.label);
 card.innerHTML=`<button type="button" class="sharing-notice-close" data-close aria-label="${esc(w.close)}">×</button><p class="sharing-notice-label">${esc(w.label)}</p><h3>${esc(w.title)}</h3><p>${esc(w.lead)}</p><ul>${items.map(i=>`<li>${esc(i)}</li>`).join('')}</ul><p class="sharing-notice-where">${esc(w.where)}</p><div class="sharing-notice-actions">${openProfile?`<button type="button" class="secondary" data-open>${esc(w.open)}</button>`:''}<button type="button" class="primary" data-ok>${esc(w.ok)}</button></div>`;
 document.body.append(card);
 api('sharing_notice_seen',{}).catch(()=>{});
 const dismiss=()=>{card.classList.add('is-leaving');setTimeout(()=>card.remove(),180);};
 card.querySelector('[data-close]').onclick=dismiss;card.querySelector('[data-ok]').onclick=dismiss;
 card.querySelector('[data-open]')?.addEventListener('click',()=>{dismiss();openProfile();});
 return card;
}
