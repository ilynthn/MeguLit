// SPDX-License-Identifier: GPL-3.0-or-later
/* 注册之后「现在能做什么」。只列这台电脑上还没做过的，一次最多五件，做完自己消失。账号带来的和不用账号的分两组，
   免得让人以为连 Anki 也要先注册。数字都来自本机。 */
const T={
 zh:{account:'有了账号',local:'不用账号也行',
  avatar:['换头像，写句签名','别人点开你的资料卡会看到','换头像'],
  talk:['去交流打个招呼','聊作品、提问、发截图','去看看'],
  sync:['单词本 {w} 个词、{s} 条句子已同步','换台电脑登录就能接着用','在网页上看'],
  board:['看看自己排第几','按阅读时长、字数和单词排','看排行榜'],
  anki:['连上 Anki','查到的词一键做成卡片','去连接'],
  deck:['挑一副推荐卡组','今天就能开始背','去挑'],
  game:['导入第一部作品','游戏、小说、漫画都行','去导入']},
 ja:{account:'アカウントでできること',local:'アカウントなしでもできること',
  avatar:['アイコンとひとことを設定','プロフィールカードに表示されます','アイコンを選ぶ'],
  talk:['交流であいさつしてみる','作品の話、質問、スクリーンショット','見てみる'],
  sync:['単語帳 {w} 語・文 {s} 件を同期しました','別の PC でもログインすれば続きから','Web で見る'],
  board:['自分の順位を見る','読書時間・文字数・単語で並びます','ランキングへ'],
  anki:['Anki につなぐ','調べた単語をワンクリックでカードに','つなぐ'],
  deck:['おすすめデッキを選ぶ','今日から始められます','選ぶ'],
  game:['最初の作品を追加','ゲーム・小説・漫画','追加する']},
 en:{account:'With your account',local:'No account needed',
  avatar:['Add a picture and a signature','People see them on your card','Pick a picture'],
  talk:['Say hello in Talk','Chat about works, ask, share screenshots','Take a look'],
  sync:['{w} words and {s} sentences synced','Sign in on another PC and carry on','See it on the web'],
  board:['See where you rank','By reading time, characters and words','Leaderboard'],
  anki:['Connect Anki','Turn looked-up words into cards in one click','Connect'],
  deck:['Pick a starter deck','Start reviewing today','Choose'],
  game:['Add your first work','Games, novels or manga','Add']}
};
export const ACCOUNT_STEPS=['avatar','talk','sync','board'];
const MAX=5,LOCAL_MAX=2;
/* 本机真实情况 → 还没做过的几件，账号的在前 */
export async function loadNextSteps(api){
 const ask=(a,p)=>api(a,p).catch(()=>null);
 const [me,card,anki]=await Promise.all([ask('profile_local',{}),ask('leaderboard_profile_get',{}),ask('anki_status',{})]);
 const words=await ask('vocabulary',{}).then(v=>v?.length||0),sentences=await ask('sentences',{}).then(s=>Array.isArray(s)?s.length:Array.isArray(s?.items)?s.items.length:0);
 const games=await ask('leaderboard_library',{}).then(g=>g?.length||0);
 const local=[!games&&'game',!anki?.connected&&'anki',anki?.connected&&'deck'].filter(Boolean).slice(0,LOCAL_MAX);
 const account=[!(me?.avatar?.image&&card?.bio)&&'avatar','talk',(words||sentences)&&'sync','board'].filter(Boolean).slice(0,MAX-local.length);
 return {ids:[...account,...local],words,sentences};
}
export function nextStepsHTML({ids,words,sentences},{locale,esc}){
 const t=T[locale]||T.zh,fill=s=>s.replace('{w}',words).replace('{s}',sentences);
 const row=id=>`<li class="an-step" data-step="${id}"><span class="an-text"><b>${esc(fill(t[id][0]))}</b><small>${esc(t[id][1])}</small></span><button type="button" class="secondary" data-step-go="${id}">${esc(t[id][2])}</button></li>`;
 const group=(key,list)=>list.length?`<section class="an-group" data-group="${key}"><h3>${t[key]}</h3><ul>${list.map(row).join('')}</ul></section>`:'';
 return `<div class="an-steps">${group('account',ids.filter(i=>ACCOUNT_STEPS.includes(i)))}${group('local',ids.filter(i=>!ACCOUNT_STEPS.includes(i)))}</div>`;
}
export function bindNextSteps(root,{act}){root.querySelectorAll('[data-step-go]').forEach(b=>b.onclick=()=>act(b.dataset.stepGo));}
