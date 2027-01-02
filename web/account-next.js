// SPDX-License-Identifier: GPL-3.0-or-later
/* 个人主页最上面的「现在可以」：注册完就带到这里。只列这台电脑上还没做过的，一次最多五件，做完自己消失；收起后一直收着，
   能再展开。账号带来的和不用账号的分两组，免得让人以为连 Anki 也要先注册。数字都来自本机。 */
const T={
 zh:{title:'现在可以',fold:'收起',unfold:'展开',account:'有了账号',local:'不用账号也行',
  nickname:['起个自己的昵称','资料卡和排行榜上显示的名字','去改'],
  password:['设个密码','下次登录不用等验证码','去设置'],
  avatar:['换个头像','别人点开你的资料卡会看到','换头像'],
  talk:['去交流打个招呼','聊作品，提问，发截图都行','去看看'],
  sync:['在网页上看单词本','收藏的单词和句子会同步到账号','打开网页'],
  board:['看看自己排第几','按阅读时长、字数和单词排','看排行榜'],
  anki:['连上 Anki','查到的词一键做成卡片','去连接'],
  game:['导入第一部作品','游戏、小说、漫画都行','去导入']},
 ja:{title:'いまできること',fold:'たたむ',unfold:'開く',account:'アカウントでできること',local:'アカウントなしでもできること',
  nickname:['ニックネームを決める','プロフィールカードとランキングに出る名前','変更する'],
  password:['パスワードを決める','次から確認コードを待たずにログイン','設定する'],
  avatar:['アイコンを変える','プロフィールカードに表示されます','アイコンを選ぶ'],
  talk:['交流であいさつしてみる','作品の話や質問、スクリーンショットも','見てみる'],
  sync:['単語帳を Web で見る','保存した単語と文はアカウントに同期されます','Web を開く'],
  board:['自分の順位を見る','読書時間・文字数・単語で並びます','ランキングへ'],
  anki:['Anki につなぐ','調べた単語をワンクリックでカードに','つなぐ'],
  game:['最初の作品を追加','ゲームも小説も漫画も','追加する']},
 en:{title:'What you can do now',fold:'Hide',unfold:'Show',account:'With your account',local:'No account needed',
  nickname:['Pick a nickname','Shown on your card and the leaderboard','Change it'],
  password:['Set a password','No waiting for a code next time','Set it'],
  avatar:['Add a picture','People see it on your card','Pick a picture'],
  talk:['Say hello in Talk','Chat about works, ask, share screenshots','Take a look'],
  sync:['See your word book on the web','Saved words and sentences sync to your account','Open the web page'],
  board:['See where you rank','By reading time, characters and words','Leaderboard'],
  anki:['Connect Anki','Turn looked-up words into cards in one click','Connect'],
  game:['Add your first work','Games, novels or manga','Add']}
};
export const ACCOUNT_STEPS=['nickname','password','avatar','talk','sync','board'];
const MAX=5,LOCAL_MAX=2,KEY='megulit.accountNext';
const state=()=>{try{return JSON.parse(localStorage.getItem(KEY))||{};}catch{return {};}};
const save=patch=>{try{localStorage.setItem(KEY,JSON.stringify({...state(),...patch}));}catch{}};
/* 看过、连上过就算做过：没有本机数据可查的几件靠这个记 */
export const markStep=id=>{const done=state().done||[];if(!done.includes(id))save({done:[...done,id]});};
export const unfoldNextSteps=()=>save({folded:false});
/* 这台电脑上已经给过这份列表（不管现在收没收起） */
export const nextStepsKnown=()=>typeof state().folded==='boolean';
/* 昵称被占用时服务替人起的名字（services/leaderboard.cjs nameCandidates） */
const GIVEN=/^(?:读者|読者|Reader )[0-9a-f]{4,6}$/;
/* 本机真实情况 → 还没做过的几件，账号的在前 */
export async function loadNextSteps(api){
 const ask=(a,p={})=>api(a,p).catch(()=>null);
 const [account,me,anki,home,shelf]=await Promise.all([ask('account_status',{autoSync:false}),ask('profile_local'),ask('anki_status'),ask('home'),ask('novel_shelf')]);
 if(anki?.connected)markStep('anki');
 const done=state().done||[],seen=id=>done.includes(id),words=home?.stats?.words||0;
 const local=[home&&shelf&&!home.games?.length&&!shelf.books?.length&&'game',!seen('anki')&&'anki'].filter(Boolean).slice(0,LOCAL_MAX);
 const picture=me?.avatar?.image||['approved','pending'].includes(me?.avatar?.status);
 const mine=[me&&(!me.name||GIVEN.test(me.name))&&'nickname',account?.passwordKnown&&!account.hasPassword&&'password',me&&!picture&&'avatar',!seen('talk')&&'talk',
  words>0&&account?.webSync&&account.kinds?.words&&!seen('sync')&&'sync',!seen('board')&&'board'].filter(Boolean).slice(0,MAX-local.length);
 return [...mine,...local];
}
/* 画进 box；act(id) 带人去做那件事。没有可列的就空着；老账号（不是刚注册的）不列，主页照旧从资料卡开始 */
export async function mountNextSteps(box,{api,locale,esc,act}){
 if(!nextStepsKnown()){box.replaceChildren();return;}
 const t=T[locale]||T.zh,ids=await loadNextSteps(api);if(!box.isConnected)return;
 if(!ids.length){box.replaceChildren();return;}
 const row=id=>`<li class="an-step" data-step="${id}"><span class="an-text"><b>${esc(t[id][0])}</b><small>${esc(t[id][1])}</small></span><button type="button" class="secondary" data-step-go="${id}">${esc(t[id][2])}</button></li>`;
 const group=(key,list)=>list.length?`<section class="an-group" data-group="${key}" style="--an-n:${list.length}"><h3>${t[key]}</h3><ul>${list.map(row).join('')}</ul></section>`:'';
 const paint=()=>{const folded=state().folded===true;
  box.innerHTML=`<section class="pp-next"><div class="pp-next-head"><h2>${t.title}</h2><button type="button" class="ac-link" data-next-fold aria-expanded="${!folded}">${folded?t.unfold:t.fold}</button></div>${folded?'':`<div class="an-steps">${group('account',ids.filter(i=>ACCOUNT_STEPS.includes(i)))}${group('local',ids.filter(i=>!ACCOUNT_STEPS.includes(i)))}</div>`}</section>`;
  box.querySelector('[data-next-fold]').onclick=()=>{save({folded:!folded});paint();box.querySelector('[data-next-fold]').focus();};
  box.querySelectorAll('[data-step-go]').forEach(b=>b.onclick=()=>act(b.dataset.stepGo));};
 paint();
}
