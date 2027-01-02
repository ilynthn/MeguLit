// SPDX-License-Identifier: GPL-3.0-or-later
/* E377 排行榜 page (top tab between 学习 and 工具). Data: bridge leaderboard_view / leaderboard_join / leaderboard_leave
   (services/leaderboard.cjs). Opt-in only; with no relay configured the page shows a "not ready yet" notice and the
   numbers computed on this PC.
   E379: avatars (moderated on the relay; default = initial on a preset colour) with a report button, and a second
   view 每周热词: 词汇 / 短语 / 短句, podium for 1–3, cards with the AI guess for 4–10, a plain list for 11–50. */
import {openLoginDialog} from './account-ui.js';
import {changeAvatar} from './avatar-crop.js';
import {busyText,isRateLimited,retrySeconds,autoRetry} from './rate-limit.js';
import {personButton,socialHTML,bindSocial} from './leaderboard-social.js';
import {rankTitle,SCHOOLS,elementName} from './reader-class.js';
/* 2026-11-12 转职: each reader's level, element and rank under the name, as the relay reports them */
const rankTag=(e,esc)=>{if(!(e?.level>0))return '';const l=String(document.documentElement.lang||'zh'),loc=l.startsWith('ja')?'ja':l.startsWith('en')?'en':'zh',el=SCHOOLS[e.element]?e.element:'';return `<small class="lb-rank-tag"${el?` style="--c:${SCHOOLS[el].color}"`:''}>${facts(['Lv.'+e.level,el&&elementName(el,loc),rankTitle(e.level,loc,el)],esc)}</small>`;};
/* #117 交流 tab */
import {mountForum,forumWords,forumSubRow,forumTools,openForumThread,openForumCompose,openTalkAt} from './forum-view.js';
/* 2027-01-01 今日: the page the community opens on; 日报 lives here now */
import {mountFront,mountWords,frontSkeleton,readingHTML} from './community-front.js';
import {pageNav} from './page-nav.js';
/* 2026-11-28 作品榜: Galgame / 轻小说 / 乙游 rankings from VNDB, Bangumi and AniList */
import {facts,factsOf} from './mini-facts.js';
import {CHART_BOARDS,CHART_SOURCES,chartWords,chartsHTML,sourceSwitch,basisHTML,BLANK_COVER,rankRow,workName} from './charts-view.js';
/* 2026-11-28 (user: 排行榜可以改名成社区相关的名词了 / 广场叫社区吧) shown as 社区; the route id and keys stay `leaderboard` */
export const leaderboardLabel={zh:'社区',ja:'コミュニティ',en:'Community'};
const W={
 zh:{title:'社区',week:'本周',month:'本月',all:'全部',characters:'阅读字数',seconds:'阅读时长',words:'新收录单词',reviews:'复习次数',kana:'假名练习',study:'学习',streak:'连续天数',games:'按游戏',
  notReady:'联网服务还在准备中',notReadyText:'社区上线后，排行会显示在这里。下面是只在本机计算的个人数据，不会上传',
  mine:'我的数据',bookShare:'其中小说 {chars}|{time}',currentStreak:'当前连续',days:'天',unitChars:'字',unitWords:'个',unitReviews:'次',unitKana:'题',totalWords:'共收录单词',hours:'小时',minutes:'分钟',
  joinTitle:'参加排行榜',joinText:'参加后会上传游戏与小说合计的阅读字数、时长、收录单词数、复习次数、学习题数（假名、语法、Anki 和其他练习分项）与学习时长、连续天数的汇总，以及本周查词的词条和次数（不含书名、原句和阅读进度），不读取硬件信息。参加要先用邮箱登录 MeguLit 账号，几台电脑会合并成一行；邮箱只用来登录，不会出现在榜上。随时可以在 设置 › 个人主页 退出，退出时会删除服务器上的记录',loginStep:'第 1 步：用邮箱登录',loginText:'输入邮箱，收到 6 位验证码后填进来就登录好了，不用设密码。已经在 设置 › 账号 登录过的话会直接跳到下一步',joinStep:'第 2 步：起个昵称',ACCOUNT_REQUIRED:'请先用邮箱登录',
  nickname:'昵称',nicknameHint:'2–16 个字',shareGames:'同时公开我读过的游戏（用于“按游戏”排行）',consent:'我同意上传上述汇总数据',join:'参加',
  joinedAs:'以 {name} 参加',leave:'退出排行榜',leaveConfirm:'再点一次确认退出（会删除服务器上的记录）',left:'已退出排行榜',
  me:'我的排名',rank:'第 {n} 名',empty:'还没有人上榜',offline:'暂时连不上联网服务',retry:'重试',readers:'{n} 人在读',top:'榜首',back:'返回游戏列表',
  report:'举报头像',reported:'已举报，谢谢',reportHidden:'已举报，这个头像已隐藏',
  board:'阅读榜',front:'今日',hot:'热词',works:'作品榜',today:'今日热搜',word:'本周查得多的词',phrase:'本周短语',sentence:'本周短句',weekOf:'{week} 周',pastWeeks:'往期',
  hotPending:'本周热词会在周一 00:00（北京时间）揭晓',hotEmpty:'这一周还没有人查词',hotEmptyOf:'这一周还没有人查过{cat}',hotRule:'查过的读者多的排在前面，参与的人少时 2 人查过就上榜，名额没满时按查询次数补上「本周候选」；只统计参加排行榜的读者',candidate:'本周候选',
  lookedUp:'{users} 人查过|{n} 次',times:'{n} 次',aiGuess:'AI 推测',participants:'{n} 位读者参与',
  NAME_REQUIRED:'请填写昵称',NAME_LENGTH:'昵称需要 2–16 个字',NAME_INVALID:'昵称不能包含网址、引号或特殊字符',NAME_BLOCKED:'这个昵称不能使用，换一个吧',NAME_TAKEN:'这个昵称已经有人在用了，换一个吧',CONSENT_REQUIRED:'请先勾选同意',BIO_LENGTH:'签名最多 60 字',BIO_INVALID:'签名不能包含网址或特殊字符',BIO_BLOCKED:'签名里有不能使用的内容',NOT_JOINED:'请先参加排行榜',INVALID_FAVORITES:'最喜欢的游戏有误'},
 ja:{title:'コミュニティ',week:'今週',month:'今月',all:'全期間',characters:'読んだ文字数',seconds:'読書時間',words:'新しく登録した単語',reviews:'復習回数',kana:'かな練習',study:'学習',streak:'連続日数',games:'ゲーム別',
  notReady:'オンラインサービスは準備中です',notReadyText:'コミュニティの公開後、ランキングはここに表示されます。下はこの PC だけで計算した個人の記録で、送信されません',
  mine:'自分の記録',bookShare:'うちライブラリ {chars}|{time}',currentStreak:'現在の連続',days:'日',unitChars:'字',unitWords:'語',unitReviews:'回',unitKana:'問',totalWords:'登録単語の合計',hours:'時間',minutes:'分',
  joinTitle:'ランキングに参加',joinText:'参加すると、ゲームと小説で読んだ文字数・時間・登録単語数・復習回数・学習の問題数（かな・文法・Anki・その他の内訳）と学習時間・連続日数の合計と、今週調べた語とその回数（書名、原文や読書の進捗は含みません）だけを送ります。ハードウェア情報は読みません。参加にはメールアドレスで MeguLit アカウントにログインする必要があり、複数の PC が 1 行にまとまります。メールアドレスはログインにのみ使い、ランキングには表示されません。設定 › プロフィール でいつでも退出でき、そのときサーバーの記録も削除します',loginStep:'ステップ 1：メールアドレスでログイン',loginText:'メールアドレスを入力し、届いた 6 桁の確認コードを入れるだけでログインできます。パスワードは不要です。設定 › アカウント でログイン済みなら次のステップから始まります',joinStep:'ステップ 2：ニックネームを決める',ACCOUNT_REQUIRED:'先にメールアドレスでログインしてください',
  nickname:'ニックネーム',nicknameHint:'2〜16 文字',shareGames:'読んだゲームも公開する（ゲーム別ランキング用）',consent:'上記の合計データの送信に同意します',join:'参加する',
  joinedAs:'{name} として参加中',leave:'ランキングから退出',leaveConfirm:'もう一度押すと退出します（サーバーの記録を削除）',left:'ランキングから退出しました',
  me:'自分の順位',rank:'{n} 位',empty:'まだ誰も載っていません',offline:'オンラインサービスに接続できません',retry:'再試行',readers:'{n} 人が読書中',top:'1 位',back:'ゲーム一覧に戻る',
  report:'アイコンを通報',reported:'通報しました',reportHidden:'通報しました。このアイコンは非表示になりました',
  board:'読書ランキング',front:'今日',hot:'注目ワード',works:'作品ランキング',today:'今日の検索',word:'今週よく調べた語',phrase:'今週のフレーズ',sentence:'今週の短文',weekOf:'{week} 週',pastWeeks:'過去の週',
  hotPending:'今週の注目語は月曜 0:00（UTC+8）に発表されます',hotEmpty:'この週はまだ誰も語を調べていません',hotEmptyOf:'この週はまだ誰も{cat}を調べていません',hotRule:'調べた人が多い順です。参加者が少ない週は 2 人から掲載し、枠が余れば検索回数の多い語を「今週の候補」として載せます。ランキング参加者のみ集計',candidate:'今週の候補',
  lookedUp:'{users} 人が {n} 回調べました',times:'{n} 回',aiGuess:'AI の推測',participants:'{n} 人が参加',
  NAME_REQUIRED:'ニックネームを入力してください',NAME_LENGTH:'ニックネームは 2〜16 文字です',NAME_INVALID:'URL・引用符・特殊文字は使えません',NAME_BLOCKED:'このニックネームは使えません',NAME_TAKEN:'このニックネームはすでに使われています。別の名前にしてください',CONSENT_REQUIRED:'同意にチェックしてください',BIO_LENGTH:'ひとことは 60 文字までです',BIO_INVALID:'URL や特殊文字は使えません',BIO_BLOCKED:'使えない内容が含まれています',NOT_JOINED:'先にランキングに参加してください',INVALID_FAVORITES:'好きなゲームの指定が正しくありません'},
 en:{title:'Community',week:'This week',month:'This month',all:'All time',characters:'Characters read',seconds:'Reading time',words:'New words saved',reviews:'Reviews',kana:'Kana practice',study:'Study',streak:'Streak days',games:'By game',
  notReady:'Online services are still being set up',notReadyText:'Rankings in Community will appear here once it is live. Below are your own numbers, computed on this PC and not uploaded',
  mine:'My numbers',bookShare:'From novels: {chars}|{time}',currentStreak:'Current streak',days:'days',unitChars:'chars',unitWords:'words',unitReviews:'reviews',unitKana:'questions',totalWords:'Words saved in all',hours:'h',minutes:'min',
  joinTitle:'Join the leaderboard',joinText:'Uploaded totals include characters and reading time from games and novels, words saved, reviews, study questions answered (kana, grammar, Anki and other practice, each counted) with study time, streak days, and this week\'s looked-up words with their counts (no book titles, sentences, reading positions or hardware IDs). Joining needs a MeguLit account signed in with your email, so your PCs share one row; the email is only used to sign in and never shows on the board. Leave any time in Settings › Profile, which also deletes your entry on the server',loginStep:'Step 1: sign in with your email',loginText:'Enter your email, then type the 6-digit code we send you. No password. If you already signed in under Settings › Account, you start at step 2',joinStep:'Step 2: pick a nickname',ACCOUNT_REQUIRED:'Sign in with your email first',
  nickname:'Nickname',nicknameHint:'2–16 characters',shareGames:'Also show the games I read (for the per-game boards)',consent:'I agree to upload these totals',join:'Join',
  joinedAs:'Joined as {name}',leave:'Leave the leaderboard',leaveConfirm:'Click again to leave (deletes your entry on the server)',left:'You left the leaderboard',
  me:'My rank',rank:'#{n}',empty:'Nobody here yet',offline:'Cannot reach the online service right now',retry:'Retry',readers:'{n} readers',top:'Top',back:'Back to games',
  report:'Report picture',reported:'Reported, thank you',reportHidden:'Reported; this picture is now hidden',
  board:'Reading',front:'Today',hot:'Hot words',works:'Top works',today:'Trending today',word:'Looked up this week',phrase:'Phrases this week',sentence:'Sentences this week',weekOf:'Week {week}',pastWeeks:'Past weeks',
  hotPending:'This week\'s hot words are announced Monday 00:00 (UTC+8)',hotEmpty:'Nobody looked anything up this week',hotEmptyOf:'Nobody looked up any {cat} this week',hotRule:'Ranked by how many readers looked a term up; in a quiet week two readers are enough, and free places go to the most looked-up terms as candidates for the week. Only people who joined the leaderboard count',candidate:'Candidate',
  lookedUp:'{users} readers|{n} lookups',times:'{n}×',aiGuess:'AI guess',participants:'{n} readers took part',
  NAME_REQUIRED:'Enter a nickname',NAME_LENGTH:'Nicknames are 2–16 characters',NAME_INVALID:'No links, quotes or special characters',NAME_BLOCKED:'That nickname is not allowed',NAME_TAKEN:'Someone already uses this name; pick another',CONSENT_REQUIRED:'Please tick the agreement first',BIO_LENGTH:'Signatures are up to 60 characters',BIO_INVALID:'No links or special characters',BIO_BLOCKED:'That signature is not allowed',NOT_JOINED:'Join the leaderboard first',INVALID_FAVORITES:'Those favourite games are not valid'}
};
/* 2026-11-15 (user) 假名练习 became 学习练习, renamed 学习 (Study): every study practice in one board, ranked by questions */
const PERIODS=['week','month','all'],METRICS=['seconds','characters','words','reviews','study','streak','games'],CATS=['word','phrase','sentence'],HOT=['today',...CATS];
let view={tab:'front',period:'week',metric:'seconds',game:'',category:'today',week:'',sources:Object.fromEntries(CHART_BOARDS.map(b=>[b,CHART_SOURCES[b][0]]))};
/* the ranking chosen last for each type, and the type itself, are kept on this computer */
const CHART_KEY='megulit-charts';
const chartChoice=()=>{try{const v=JSON.parse(localStorage.getItem(CHART_KEY)||'{}');return v&&typeof v==='object'?v:{};}catch{return {};}};
const keepChart=()=>{try{localStorage.setItem(CHART_KEY,JSON.stringify({board:lastChart,sources:view.sources}));}catch{}};
export const setView=patch=>{view={...view,...patch};};
export function leaderboardWords(locale){return W[locale]||W.zh;}
function fill(template,values){return template.replace(/\{(\w+)\}/g,(_,k)=>values[k]??'');}
const nf=locale=>new Intl.NumberFormat(locale==='zh'?'zh-CN':locale==='ja'?'ja-JP':'en-US');
export function formatValue(metric,value,locale){
 const w=leaderboardWords(locale),n=nf(locale).format(value||0);
 if(metric==='seconds'){const min=Math.floor((value||0)/60);return min>=60?`${Math.floor(min/60)} ${w.hours} ${min%60} ${w.minutes}`:`${min} ${w.minutes}`;}
 if(metric==='words')return `${n} ${w.unitWords}`;if(metric==='reviews')return `${n} ${w.unitReviews}`;if(metric==='kana'||metric==='study')return `${n} ${w.unitKana}`;if(metric==='streak')return `${n} ${w.days}`;return `${n} ${w.unitChars}`;
}
/* Default avatar: the first character of the name on one of six preset colours picked by the name. */
const PRESETS=['#ad1539','#b8862e','#3f7d6e','#4867a8','#7a4ea3','#a65a3a'];
export function defaultAvatar(name){const text=String(name||'?');let h=0;for(const ch of text)h=(h*31+ch.codePointAt(0))>>>0;return {initial:[...text.trim()][0]||'?',color:PRESETS[h%PRESETS.length]};}
export function avatarHTML(entry,images,esc){
 const src=entry?.avatar&&images?.[entry.avatar];
 if(src&&/^data:image\/webp;base64,/.test(src))return `<img class="leaderboard-avatar" src="${esc(src)}" alt="" width="36" height="36" loading="lazy" decoding="async">`;
 const d=defaultAvatar(entry?.name);return `<span class="leaderboard-avatar is-default" style="--avatar-color:${d.color}" aria-hidden="true">${esc(d.initial)}</span>`;
}
/* 2026-12-16 社区 redesign (owner: 学习和社区都去学习学习全面重做 · 把最好的设计都拿过来融合成属于我们的风格; references in the PR). Every tab is element by element:
   - top row: the shared mg-subnav capsule, tabs grouped 榜单 | 作品 | 人 by a hairline (Steam community hub); no 我的主页 chip,
     the top bar already has 个人主页, and no page or card title that repeats the tab (owner: 都进交流了左上角还放个交流);
   - 阅读榜: the board is shown to everyone; the head is everyone's total (Goodreads challenge / 読書メーター みんな) with the
     most-read work; readers stay equal cards without numbers (E419) with a share bar (Strava); you are a card in the
     same grid (Duolingo keeps your own row in view), signed out it invites you to join through the login dialog;
   - 每周热词: #1 as the hero, #2 / #3 beside it, 4–10 rows with a readers bar, 11–50 a compact index (Google Trends / X
     trending); every term opens the dictionary; the week picker reads as dates (Billboard chart weeks). */
const EXTRA={
 zh:{rankOf:'第 {n} 名',honours:'4 – 10 名',rest:'11 – 50 名',sumOf:'{period} {n} 位读者合计的{metric}',readersIn:'{period} · {n} 位读者',worksTitle:'大家在读',worksAll:'全部',worksReaders:'{n} 位读者',featureTitle:'被阅读最多的作品',featureSub:'{n} 位读者一起读过|累计 {value}',wordTitle:'本周最多人查的词',wordSub:'{n} 位读者查过|点击查词典',meTag:'吾',
  dAnki:'Anki 背词',dGrammar:'语法练习',dKana:'假名练习',dPractice:'其他练习',dTime:'学习时长',dTotal:'合计',follow:'关注',followSub:'关注的人和同好',changeAvatar:'换头像',uploading:'上传并审核中…',
  notOnBoard:'你还没有上榜',youRead:'{period}你：{value}',joinSignIn:'登录后参加',joinNow:'参加阅读榜',lookupHint:'点词条查词典',updated:'{date} 更新',close:'关闭'},
 ja:{rankOf:'{n} 位',honours:'4 – 10 位',rest:'11 – 50 位',sumOf:'{period}、読者 {n} 人の{metric}の合計',readersIn:'{period} · 読者 {n} 人',worksTitle:'みんなが読んでいる作品',worksAll:'すべて',worksReaders:'読者 {n} 人',featureTitle:'いちばん読まれた作品',featureSub:'{n} 人の読者が読みました|累計 {value}',wordTitle:'今週いちばん調べられた語',wordSub:'{n} 人が調べました|クリックで辞書へ',meTag:'我',
  dAnki:'Anki で覚えた単語',dGrammar:'文法練習',dKana:'かな練習',dPractice:'その他の練習',dTime:'学習時間',dTotal:'合計',follow:'フォロー',followSub:'フォロー中の人と同好',changeAvatar:'アイコンを変更',uploading:'アップロードして審査中…',
  notOnBoard:'まだランキングに載っていません',youRead:'{period}のあなた：{value}',joinSignIn:'ログインして参加',joinNow:'ランキングに参加',lookupHint:'語をクリックすると辞書を引けます',updated:'{date} 更新',close:'閉じる'},
 en:{rankOf:'No. {n}',honours:'Ranks 4 – 10',rest:'Ranks 11 – 50',sumOf:'{metric}, {n} readers together, {period}',readersIn:'{period} · {n} readers',worksTitle:'What people are reading',worksAll:'See all',worksReaders:'{n} readers',featureTitle:'The most-read work',featureSub:'Read by {n} readers|{value} in all',wordTitle:'Most looked-up word this week',wordSub:'Looked up by {n} readers|click to look it up',meTag:'You',
  dAnki:'Anki words',dGrammar:'Grammar practice',dKana:'Kana practice',dPractice:'Other practice',dTime:'Study time',dTotal:'Total',follow:'Following',followSub:'People you follow and kindred readers',changeAvatar:'Change picture',uploading:'Uploading and checking…',
  notOnBoard:'You are not on the board yet',youRead:'You {period}: {value}',joinSignIn:'Sign in to join',joinNow:'Join the board',lookupHint:'Click a term to look it up',updated:'Updated {date}',close:'Close'}
};
const words=locale=>{const c=chartWords(locale);return {...leaderboardWords(locale),...(EXTRA[locale]||EXTRA.zh),forum:forumWords(locale).forum,...Object.fromEntries(CHART_BOARDS.map(b=>[b,c[b]])),gal:locale==='ja'?c.gal:'Galgame'};};
/* the category switch and the second-level rows are the shared sub-navigation (subtabs.css .mg-subnav) */
const NAV_CLASS={tab:' mg-subnav-track',category:' mg-subnav-track is-minor',period:' mg-subnav-track is-minor'};
/* tabs grouped by purpose: 今日 | 人（交流、关注）| 榜（阅读榜、作品榜、热词） (a short hairline inside the capsule, subtabs.css [data-group-start]) */
const GROUP_START=new Set(['forum','board']);
function segmented(name,items,current,w){return `<div class="lb-seg${NAV_CLASS[name]||''}" role="group" data-lb-group="${name}">${items.map(item=>`<button type="button" data-lb-${name}="${item}" aria-pressed="${item===current}"${name==='tab'&&GROUP_START.has(item)?' data-group-start':''}>${w[item]}</button>`).join('')}</div>`;}
function underline(name,items,current,w){return `<div class="lb-tabs mg-subnav-track is-minor" role="group" data-lb-group="${name}">${items.map(item=>`<button type="button" data-lb-${name}="${item}" aria-pressed="${item===current}">${w[item]}</button>`).join('')}</div>`;}
/* E402 one empty-state look for every tab: small emblem, a line, an optional hint, centred */
const EMBLEM={empty:'<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M10 12h20a6 6 0 0 1 6 6v20H16a6 6 0 0 1-6-6z" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M16 20h14M16 26h10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M36 10l1.2 2.6L40 14l-2.8 1.4L36 18l-1.2-2.6L32 14l2.8-1.4z" fill="currentColor"/></svg>',
 pending:'<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="14" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M24 16v9l6 4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
 people:'<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="19" cy="18" r="6" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8 38c1.5-7 6-10 11-10s9.5 3 11 10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M31 13a5 5 0 0 1 0 10M34 29c3 1.5 5 4.5 6 9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>'};
/* how many read this work this week, from the same answer as 阅读榜 › 按游戏; 0 when it is not on it */
let gamesRead=null;
export async function readersOf(api,title){const key=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
 gamesRead||=api('leaderboard_view',{tab:'board',period:'week',metric:'games',game:''}).catch(()=>{gamesRead=null;return null;});
 return (await gamesRead)?.board?.games?.find(g=>key(g.title)===key(title))?.readers||0;}
export function emptyState(kind,title,hint=''){return `<div class="lb-empty-state"><span class="lb-empty-emblem">${EMBLEM[kind]||EMBLEM.empty}</span><p class="lb-empty-title">${title}</p>${hint?`<p class="lb-empty-hint">${hint}</p>`:''}</div>`;}
const MEDAL={1:'gold',2:'silver',3:'bronze'};
/* 我的数据: this PC's numbers for the period, one quiet strip of figures (not a wall of tiles) */
function localHTML(data,w,locale,esc){
 const stats=data.local?.stats?.[view.period]||{};
 const books=data.local?.bookReading?.[view.period];
 const bookNote=books&&(books.seconds||books.characters)?`<p class="cm-strip-note">${factsOf(w.bookShare,{chars:formatValue('characters',books.characters,locale),time:formatValue('seconds',books.seconds,locale)},esc)}</p>`:'';
 if(!bookNote&&!['seconds','characters','words','reviews','study','streak'].some(k=>stats[k]>0)&&!(data.local?.currentStreak>0)&&!(data.local?.totals?.words>0))return '';
 return `<section class="cm-strip"><p class="cm-eyebrow">${facts([w.mine,w[view.period]],esc)}</p><dl class="cm-figures">${[['seconds',stats.seconds>=60?stats.seconds:0],['characters',stats.characters],['words',stats.words],['totalWords',data.local?.totals?.words,'words'],['reviews',stats.reviews],['study',stats.study],['streak',stats.streak],['currentStreak',data.local?.currentStreak,'streak']].filter(([,value])=>value>0).map(([key,value,unit])=>`<div><dt>${w[key]}</dt><dd>${esc(formatValue(unit||key,value,locale))}</dd></div>`).join('')}</dl>${bookNote}</section>`;
}
const flag='<svg viewBox="0 0 24 24" aria-hidden="true" width="14" height="14"><path d="M6 21V4m0 0h10l-2 4 2 4H6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>';
const reportButton=(e,w,esc)=>e.avatar&&!e.me?`<button type="button" class="leaderboard-report" data-lb-report="${esc(e.avatar)}" title="${w.report}" aria-label="${w.report}">${flag}</button>`:'';
/* the head of the board: everyone's total on the left; 阅读时长 / 阅读字数 also show the most-read work (cover, title,
   total), 新收录单词 the week's top word as a button into the dictionary */
function headHTML(entries,metric,w,locale,esc,board){
 const f=board?.feature,word=board?.word,total=entries.reduce((n,e)=>n+(Number(e.value)||0),0);
 if(f?.cover&&/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(f.cover))stageCover=f.cover;
 const sum=`<div class="cm-hero-sum"><strong class="cm-hero-num">${esc(formatValue(metric,total,locale))}</strong><p class="cm-hero-sub">${esc(fill(w.sumOf,{metric:w[metric],period:w[view.period],n:nf(locale).format(entries.length)}))}</p></div>`;
 let side='';
 if((metric==='seconds'||metric==='characters')&&f)side=`<div class="cm-feature is-feature"><span class="cm-feature-cover">${f.cover?`<img src="${esc(f.cover)}" alt="">`:`<span class="lb-cover-blank">${esc([...f.title][0]||'?')}</span>`}</span><div class="cm-feature-text"><h3 class="lb-feature-title" lang="ja">${esc(f.title)}</h3><p class="cm-feature-sub">${factsOf(w.featureSub,{n:f.readers,value:formatValue(metric,f.value,locale)},esc)}</p></div></div>`;
 else if(metric==='words'&&word)side=`<div class="cm-feature is-word"><div class="cm-feature-text"><p class="cm-eyebrow">${w.wordTitle}</p><button type="button" class="lb-word cm-feature-word" data-lb-lookup="${esc(word.term)}" lang="ja">${esc(word.term)}</button><p class="cm-feature-sub">${factsOf(w.wordSub,{n:word.users},esc)}</p></div></div>`;
 return `<header class="cm-hero">${sum}${side}</header>`;
}
/* 大家在读, beside the board: the works with the most readers (the same answer as 按游戏), the featured one above left out */
function worksRail(data,metric,w,esc,limit=5){
 const skip=metric==='seconds'||metric==='characters'?data?.board?.feature?.title:'',list=(data?.works||[]).filter(g=>g.title!==skip&&!g.adult).slice(0,limit);if(!list.length)return '';
 return `<section class="cm-works"><header><h3>${w.worksTitle}</h3><button type="button" class="cm-all" data-lb-metric="games">${w.worksAll}</button></header><ol>${list.map(g=>`<li><button type="button" ${g.gameId?`data-lb-game-id="${esc(g.gameId)}"`:`data-lb-game="${esc(g.title)}"`}><span class="lb-chart-cover">${/^data:image\//.test(g.cover||'')?`<img src="${esc(g.cover)}" alt="">`:BLANK_COVER}</span><span class="cm-works-text"><strong lang="ja">${esc(workName(g))}</strong><small>${esc(fill(w.worksReaders,{n:g.readers||0}))}</small></span></button></li>`).join('')}</ol></section>`;
}
/* 2026-11-15 学习练习: hovering (or focusing) a reader's card swaps the avatar, name and level for their parts, inside
   the card itself (user: no big pop-up card, only the numbers) — Anki words, grammar, kana, other practice, study time
   and the total; parts at 0 are left out. No order numbers anywhere (the old No.01 code is gone). */
export function detailHTML(e,w,locale,esc){
 const d=e?.detail;if(!d)return '';const n=v=>nf(locale).format(v||0);
 const rows=[[w.dAnki,d.anki,`${n(d.anki)} ${w.unitWords}`],[w.dGrammar,d.grammar,`${n(d.grammar)} ${w.unitKana}`],[w.dKana,d.kana,`${n(d.kana)} ${w.unitKana}`],[w.dPractice,d.practice,`${n(d.practice)} ${w.unitKana}`],[w.dTime,d.studySeconds,formatValue('seconds',d.studySeconds,locale)]].filter(([,v])=>v>0);
 return `<dl class="lb-gdetail">${rows.map(([k,,v])=>`<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}<div class="lb-gdetail-total"><dt>${esc(w.dTotal)}</dt><dd>${esc(formatValue('study',e.value,locale))}</dd></div></dl>`;
}
/* you, when you are not on the board: a card of the same size in the same grid, with this PC's number for the metric */
function inviteCard(data,metric,w,locale,esc){
 const mine=data.local?.stats?.[view.period]?.[metric];
 return `<li class="cm-reader is-invite"><span class="cm-reader-who">${avatarHTML({name:'?'},{},esc)}<span class="cm-reader-name">${w.notOnBoard}</span></span><p class="cm-reader-note">${esc(fill(w.youRead,{period:w[view.period],value:formatValue(metric,mine,locale)}))}</p><button type="button" class="primary cm-join" data-lb-join-open>${data.account?w.joinNow:w.joinSignIn}</button></li>`;
}
function readersHTML(entries,metric,w,locale,esc,images,board,data){
 const top=Math.max(1,...entries.map(e=>Number(e.value)||0));
 const cards=entries.map((e,i)=>`<li class="cm-reader lb-grimoire${e.me?' is-me':''}${i<3?' is-top':''}" style="--i:${i};--share:${((Number(e.value)||0)/top).toFixed(3)}"${metric==='study'&&e.detail?' data-lb-detail':''}><span class="cm-reader-rank">${esc(Number.isInteger(e.rank)&&e.rank>0?e.rank:i+1)}</span>${personButton(e,`<span class="cm-reader-who">${avatarHTML(e,images,esc)}<span class="cm-reader-text"><span class="cm-reader-name">${esc(e.name)}${e.me?`<em class="lb-me-tag">${w.meTag}</em>`:''}</span>${rankTag(e,esc)}</span></span>`,esc)}<strong class="cm-reader-value">${esc(formatValue(metric,e.value,locale))}</strong><i class="cm-reader-bar" aria-hidden="true"></i>${metric==='study'?detailHTML(e,w,locale,esc):''}${reportButton(e,w,esc)}</li>`).join('');
 const invite=data&&!data.joined&&data.configured!==false?inviteCard(data,metric,w,locale,esc):'';
 /* 2026-12-19 owner: 「设计灾难」. One ranked list (Steam 最常玩: rank, picture, name, the figure at the right edge) beside a
    side column with everyone's total, the most-read work and 我的数据, instead of a wall of equal cards */
 return `<div class="cm-rank"><ol class="cm-readers lb-grimoires" role="list">${cards}${invite}</ol><aside class="cm-rank-side">${headHTML(entries,metric,w,locale,esc,board)}${data?worksRail(data,metric,w,esc)+localHTML(data,w,locale,esc):''}</aside></div>`;
}
export function boardHTML(data,w,locale,esc){
 w={...words(locale),...w};
 const board=data.board||{},images=data.avatars||{};
 if(board.state==='error')return `<div class="leaderboard-offline"${isRateLimited(board)?` data-rate-wait="${retrySeconds(board)}"`:''}><p>${busyText(board,locale)||w.offline}</p><button type="button" class="secondary" data-lb-retry>${w.retry}</button></div>`;
 if(view.metric==='games'&&!view.game){const games=board.games||[];if(!games.length)return emptyState('empty',w.empty);return gamesHTML(games,w,locale,esc,images);}
 const metric=view.metric==='games'?'characters':view.metric,/* 读了不到一分钟、还是 0 的不排进来 */entries=(board.entries||[]).filter(e=>e.me||e.value>=(metric==='seconds'?60:1));
 const back=view.game?`<div class="cm-crumb"><button type="button" class="text-button leaderboard-back" data-lb-back><span aria-hidden="true">←</span> ${w.back}</button><h3 class="leaderboard-game-title" lang="ja">${esc(view.game)}</h3></div>`:'';
 if(!entries.length)return back+(data.joined===false&&data.configured!==false&&!view.game?`<ol class="cm-readers lb-grimoires" role="list">${inviteCard(data,metric,w,locale,esc)}</ol>`:emptyState('empty',w.empty));
 return back+readersHTML(entries,metric,w,locale,esc,images,board,view.game?null:data);
}
/* 2026-11-28 (user: 按游戏也要同步一下排版 不要纯文字 给游戏排名就行了) the same ranked rows as the 作品榜: rank, cover,
   原名（中文名）, readers, and the top reader's picture and name. A game in the library opens its detail page; any other
   opens its readers' board. */
export function gamesHTML(games,w,locale,esc,images={}){
 const cw=chartWords(locale);
 return `<ol class="leaderboard-list lb-rows lb-charts lb-games cm-chart-rows" role="list">${games.map((g,i)=>{const name=workName(g),readers=fill(w.readers,{n:nf(locale).format(g.readers||0)});
  const top=g.top?`<span class="lb-game-top">${avatarHTML(g.top,images,esc)}<span><small>${w.top}</small>${esc(g.top.name)}</span></span>`:'';
  return rankRow({rank:i+1,cover:g.cover,title:g.title,name,owned:!!g.gameId,hint:g.gameId?cw.inLibrary:'',attrs:g.gameId?`data-lb-game-id="${esc(g.gameId)}"`:`data-lb-game="${esc(g.title)}"`,sub:facts([readers,g.gameId&&cw.inLibrary],esc),value:top,side:''},esc);}).join('')}</ol>`;
}
/* ---- 每周热词 ------------------------------------------------------------------------------------------------- */
/* Pure split used by the page and the tests: the top three, 4–10, 11–50. */
export function splitAwards(awards){const sorted=[...(awards||[])].sort((a,b)=>a.rank-b.rank);return {podium:sorted.filter(a=>a.rank<=3),cards:sorted.filter(a=>a.rank>=4&&a.rank<=10),list:sorted.filter(a=>a.rank>=11&&a.rank<=50)};}
/* ISO week key (2026-W50) → its Monday–Sunday, as dates (a chart week reads as days, not a code) */
export function weekRange(key,locale){
 const m=/^(\d{4})-W(\d{2})$/.exec(String(key||''));if(!m)return String(key||'');
 const y=+m[1],w=+m[2],jan4=Date.UTC(y,0,4),day=new Date(jan4).getUTCDay()||7,mon=new Date(jan4-(day-1)*86400000+(w-1)*7*86400000),sun=new Date(mon.getTime()+6*86400000);
 const tag=locale==='zh'?'zh-CN':locale==='ja'?'ja-JP':'en-US',md=d=>new Intl.DateTimeFormat(tag,{month:'short',day:'numeric',timeZone:'UTC'}).format(d),dd=d=>new Intl.DateTimeFormat(tag,{day:'numeric',timeZone:'UTC'}).format(d);
 const same=mon.getUTCMonth()===sun.getUTCMonth();return locale==='en'?`${md(mon)} – ${same?dd(sun):md(sun)}`:`${md(mon)} – ${same&&locale==='ja'?dd(sun):md(sun)}`;
}
export function hotHTML(hot,w,locale,esc){
 w={...words(locale),...w};
 if(hot?.state==='not-configured')return emptyState('pending',w.notReady||w.hotPending);
 if(!hot||hot.state==='error')return `<div class="leaderboard-offline"${isRateLimited(hot)?` data-rate-wait="${retrySeconds(hot)}"`:''}><p>${busyText(hot,locale)||w.offline}</p><button type="button" class="secondary" data-lb-retry>${w.retry}</button></div>`;
 const n=v=>nf(locale).format(v||0);
 if(!hot.settled||!hot.awards?.length)return emptyState(hot.settled?'empty':'pending',hot.settled?(w[hot.category]?fill(w.hotEmptyOf,{cat:w[hot.category]}):w.hotEmpty):w.hotPending,w.hotRule);
 const {podium,cards,list}=splitAwards(hot.awards),most=Math.max(1,...hot.awards.map(a=>Number(a.users)||0));
 /* a quiet week shows the places it has; an entry under the readers bar says 本周候选. The relay's plain reason only
    repeats the counts, so a reason is shown only when it is the AI's guess. */
 const tag=a=>a.candidate?`<span class="lb-candidate">${esc(w.candidate)}</span>`:'';
 const reason=a=>a.reason&&a.ai?`<p class="leaderboard-reason"><span class="leaderboard-ai">${w.aiGuess}</span>${esc(a.reason)}</p>`:'';
 const meta=a=>factsOf(w.lookedUp,{users:n(a.users),n:n(a.lookups)},esc);
 const look=a=>`data-lb-lookup="${esc(a.term)}" title="${esc(w.lookupHint)}"`;
 return `<p class="cm-eyebrow cm-trend-week">${facts([weekRange(hot.week,locale),fill(w.participants,{n:n(hot.participants)})],esc)}</p>
  <ol class="cm-trend-top leaderboard-podium" role="list">${podium.map(a=>`<li class="cm-trend-card medal-${MEDAL[a.rank]}" role="listitem" data-rank="${a.rank}"><button type="button" class="cm-trend-hit" ${look(a)}><span class="cm-trend-rank">${a.rank}</span><span class="lb-term cm-trend-term" lang="ja">${esc(a.term)}</span><span class="cm-trend-meta"><span>${meta(a)}</span>${tag(a)}</span></button>${reason(a)}</li>`).join('')}</ol>
  ${cards.length?`<section class="cm-trend-more"><p class="cm-eyebrow">${w.honours}</p><ol class="leaderboard-cards cm-trend-rows">${cards.map(a=>`<li class="leaderboard-card" style="--share:${((Number(a.users)||0)/most).toFixed(3)}"><button type="button" class="cm-trend-row" ${look(a)}><span class="leaderboard-rank">${a.rank}</span><strong class="cm-trend-term" lang="ja">${esc(a.term)}</strong><i class="cm-trend-bar" aria-hidden="true"></i><small class="cm-trend-meta">${meta(a)}</small>${tag(a)||'<span></span>'}</button>${reason(a)}</li>`).join('')}</ol></section>`:''}
  ${list.length?`<section class="cm-trend-more"><p class="cm-eyebrow">${w.rest}</p><ol class="leaderboard-list leaderboard-hot-list cm-trend-index" style="--rows:${Math.ceil(list.length/2)}">${list.map(a=>`<li><button type="button" class="cm-trend-mini" ${look(a)}><span class="leaderboard-rank">${a.rank}</span><span class="leaderboard-name" lang="ja">${esc(a.term)}</span><small>${esc(fill(w.times,{n:n(a.lookups)}))}</small></button></li>`).join('')}</ol></section>`:''}
  <p class="cm-footnote">${w.hotRule}</p>`;
}
/* E385 joining: signed out, the login dialog (account-ui.js); signed in, nickname + consent in the same glass dialog */
function joinHTML(data,w,esc){
 return `<div class="leaderboard-join"><p class="mg-login-lead">${w.joinText}</p>
  <label class="leaderboard-field"><span>${w.nickname}</span><input type="text" maxlength="16" data-lb-name value="${esc(data.name||'')}" placeholder="${w.nicknameHint}" autocomplete="off" spellcheck="false"></label>
  <label class="leaderboard-check"><input type="checkbox" class="switch" data-lb-share ${data.shareGames?'checked':''}><span>${w.shareGames}</span></label>
  <label class="leaderboard-check"><input type="checkbox" class="switch" data-lb-consent><span>${w.consent}</span></label>
  <p class="leaderboard-error" data-lb-error hidden></p><div class="mg-login-actions"><button type="button" class="primary" data-lb-join>${w.join}</button></div></div>`;
}
/* E402 every tab draws the same two rows, so switching tabs or loading never moves them:
   1. top row: the tab capsule; at its right only the tools of the open tab (交流: 我的帖子 / 发帖);
   2. sub row: 阅读榜 = metric tabs + period, 每周热词 = category + week, 作品榜 = source + date, 关注 = a caption, 交流 = categories.
   The body below fades in. */
const TABS=['front','forum','follow','board','works','hot'],ALL_TABS=[...TABS,...CHART_BOARDS];
/* 作品榜 is one tab; its lists (view.tab = gal … film) are switched in the row below, the last one is remembered */
let lastChart='gal';
const topTab=tab=>CHART_BOARDS.includes(tab)?'works':tab;
function topRow(w,tab,tools=''){return `<div class="lb-toprow mg-subnav">${segmented('tab',TABS,topTab(tab),w)}<div class="lb-toprow-end">${tools}</div></div>`;}
function subRow(inner){return `<div class="lb-subrow mg-subnav is-minor">${inner}</div>`;}
function hotControls(hot,w,esc,locale){const weeks=hot?.weeks||[];const picker=weeks.length>1?`<label class="lb-week"><select data-lb-week aria-label="${esc(w.pastWeeks)}">${weeks.map(k=>`<option value="${esc(k)}" ${k===hot.week?'selected':''}>${esc(weekRange(k,locale))}</option>`).join('')}</select></label>`:'';return `${segmented('category',HOT,view.category,w)}${picker}`;}
function boardControls(w){return `${underline('metric',METRICS,view.metric,w)}${segmented('period',PERIODS,view.period,w)}`;}
function chartControls(board,source,data,w,esc,locale){const date=data?.state==='ok'&&Date.parse(data?.updatedAt||'')?new Date(Date.parse(data.updatedAt)).toISOString().slice(0,10):'';return `${underline('chart',CHART_BOARDS,board,w)}<div class="cm-chart-tools">${basisHTML(source,date,locale,esc)}${sourceSwitch(board,source,esc,locale)}</div>`;}
/* E457 the stage of the home / game detail: blurred cover of the most-read work behind everything, a big outline glyph,
   crop marks at the window corners (styles in web/detail-tv.css, layout in web/leaderboard.css); the home's moving glow
   takes its colours from the same cover (mountLeaderboard) */
let stageCover='';
const stage=()=>`<div class="dtv-bg lb-backdrop" aria-hidden="true" style="--dtv-cover:${stageCover?`url(&quot;${stageCover}&quot;)`:'none'}"><i class="dtv-glyph">読</i></div><div class="dtv-marks" aria-hidden="true"><i></i><i></i><i></i><i></i></div>`;
function page(top,sub,body){return `${stage()}<div class="leaderboard-page">${top}${subRow(sub)}<div class="lb-body">${body}</div></div>`;}
export function leaderboardHTML(data,locale,esc){
 const w=words(locale);if(CHART_BOARDS.includes(view.tab))lastChart=view.tab;
 /* 作品榜: own sub row (the source switch) and body; no account needed */
 if(CHART_BOARDS.includes(view.tab)){const board=view.tab,source=view.sources[board];return page(topRow(w,board),chartControls(board,source,data,w,esc,locale),data?chartsHTML({...data,board,source},locale,esc):'<div class="lb-loading"><span class="spinner"></span></div>');}
 /* E393/E402 loading: the same rows as the tab being loaded, with a spinner in the body */
 if(!data){const tab=view.tab||'front';if(tab==='front')return page(topRow(w,tab),'',frontSkeleton());return page(topRow(w,tab,tab==='forum'?forumTools(locale):''),tab==='board'?boardControls(w):tab==='hot'?hotControls(null,w,esc,locale):tab==='forum'?forumSubRow(locale,esc):`<p class="lb-subrow-caption">${w.followSub}</p>`,'<div class="lb-loading"><span class="spinner"></span></div>');}
 if(!data.configured)return page(topRow(w,'board'),segmented('period',PERIODS,view.period,w),`<section class="cm-notice leaderboard-notice"><p class="cm-notice-title">${w.notReady}</p><p class="cm-notice-text">${w.notReadyText}</p></section>${localHTML(data,w,locale,esc)}`);
 const tab=['hot','follow'].includes(data.tab)?data.tab:'board';
 /* E397 关注: people you follow, then 同好 */
 if(tab==='follow')return page(topRow(w,tab),`<p class="lb-subrow-caption">${w.followSub}</p>`,socialHTML(data.social,locale,esc,avatarHTML,data.suggest,readingHTML(data.works,{locale,esc}),formatValue));
 if(tab==='hot')return page(topRow(w,tab),hotControls(data.hot,w,esc,locale),`<section class="cm-trend leaderboard-hot">${hotHTML(data.hot,w,locale,esc)}</section>`);
 const board=boardHTML(data,w,locale,esc);
 return page(topRow(w,tab),boardControls(w),`<section class="cm-board leaderboard-board">${board}</section>${board.includes('cm-rank-side')&&!view.game?'':localHTML(data,w,locale,esc)}`);
}
/* Mounts the page into main; isCurrent() guards against a late reply after the user moved on. */
/* 2026-11-12 (user video: every switch of 阅读榜 / 每周热词 / 关注 / 交流 and of the metric tabs waited about a second and
   the page blinked). The cache now outlives the page, so coming back paints at once; after a paint the other tabs, the
   other metrics and the other periods are fetched quietly one by one; a repaint keeps the top row and, when it did not
   change, the sub row in place and crossfades only the body. */
/* 2026-11-28 (user: 切时长/字数/次数一直跳「请求太频繁」) views stay fresh 3 minutes; the service also keeps every metric of a
   period from one relay request, so switching tabs asks the relay nothing */
const viewCache=new Map(),inflight=new Map(),FRESH_MS=180000;
export async function mountLeaderboard(main,{api,locale,esc,toast,isCurrent=()=>true,openSettings=()=>{},openProfile=()=>{},lookup=null,openGame=null,openWork=()=>{}}){
 const w=leaderboardWords(locale);
 let last=null;
 {const kept=chartChoice();if(CHART_BOARDS.includes(kept.board))lastChart=kept.board;view.sources=Object.fromEntries(CHART_BOARDS.map(b=>[b,CHART_SOURCES[b].includes(kept.sources?.[b])?kept.sources[b]:view.sources[b]||CHART_SOURCES[b][0]]));}
 /* E457 switching was slow: every click waited for the relay (and the local stats, avatars, cover) before
    anything changed. Now each view is cached by its key: a cached view paints at once, then is refreshed in the
    background and repainted only if it changed; an uncached one marks the new switch at once and dims the body. After
    the first paint the other metrics of the same period are fetched quietly so the next switches are instant. */
 const cache={get:key=>viewCache.get(key)?.json,set:(key,json)=>viewCache.set(key,{json,at:Date.now()}),has:key=>Date.now()-(viewCache.get(key)?.at||0)<FRESH_MS,clear:()=>viewCache.clear()};
 /* 每周热词 does not depend on the period or metric, 关注 on nothing: one cache entry each */
 const keyOf=(v=view)=>(CHART_BOARDS.includes(v.tab)?['charts',v.tab,v.sources[v.tab]]:v.tab==='hot'?[v.tab,v.category,v.week]:v.tab==='follow'?[v.tab]:[v.tab,v.period,v.metric,v.game]).join('|');
 const args=(v=view)=>({tab:v.tab,period:v.period,metric:v.metric,game:v.game,category:v.category==='today'?'word':v.category,week:v.week});
 let seq=0,painted=false;
 const calm=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
 /* repaint in place: the top row stays, the sub row is swapped only when it changed, the body crossfades */
 const soft=html=>{
  const page=main.querySelector(':scope>.leaderboard-page');if(!page)return false;
  const tpl=document.createElement('template');tpl.innerHTML=html;
  const kids=[...tpl.content.children],next=kids.find(el=>el.classList.contains('leaderboard-page')),bg=kids.find(el=>el.classList.contains('dtv-bg')),oldBg=main.querySelector(':scope>.dtv-bg');
  if(!next)return false;
  const part=sel=>[page.querySelector(':scope>'+sel),next.querySelector(':scope>'+sel)];
  const [topOld,topNew]=part('.lb-toprow'),[subOld,subNew]=part('.lb-subrow'),[bodyOld,bodyNew]=part('.lb-body');
  if(!topOld||!topNew||!subOld||!subNew||!bodyOld||!bodyNew)return false;
  if(bg&&oldBg&&bg.getAttribute('style')!==oldBg.getAttribute('style'))oldBg.replaceWith(bg);
  topNew.querySelectorAll('[aria-pressed]').forEach(nb=>{const k=[...nb.attributes].find(a=>a.name.startsWith('data-lb-'));const ob=k&&topOld.querySelector(`[${k.name}="${CSS.escape(k.value)}"]`);if(ob)ob.setAttribute('aria-pressed',nb.getAttribute('aria-pressed'));});
  const endOld=topOld.querySelector('.lb-toprow-end'),endNew=topNew.querySelector('.lb-toprow-end');
  if(endOld&&endNew&&endOld.innerHTML!==endNew.innerHTML)endOld.replaceWith(endNew);
  if(subOld.innerHTML!==subNew.innerHTML)subOld.replaceWith(subNew);
  if(bodyOld.innerHTML===bodyNew.innerHTML)return true;
  if(calm()){bodyOld.replaceWith(bodyNew);return true;}
  /* the old body fades out on top while the new one rises in under it */
  const pr=page.getBoundingClientRect(),br=bodyOld.getBoundingClientRect();
  if(getComputedStyle(page).position==='static')page.style.position='relative';
  bodyOld.classList.remove('is-loading');bodyOld.inert=true;bodyOld.setAttribute('aria-hidden','true');
  Object.assign(bodyOld.style,{position:'absolute',left:(br.left-pr.left)+'px',top:(br.top-pr.top)+'px',width:br.width+'px',margin:'0',pointerEvents:'none',zIndex:'1'});
  bodyOld.before(bodyNew);
  bodyOld.animate([{opacity:1},{opacity:0}],{duration:150,easing:'cubic-bezier(.4,0,1,1)',fill:'forwards'}).finished.then(()=>bodyOld.remove(),()=>bodyOld.remove());
  bodyNew.animate([{opacity:0,transform:'translateY(6px)'},{opacity:1,transform:'none'}],{duration:240,delay:60,easing:'cubic-bezier(.2,.8,.2,1)',fill:'backwards'});
  return true;
 };
 let quiet=0;
 const paint=data=>{last=data;
  /* a stale board (the relay refused or failed; the last answer is shown) is fetched again quietly, once */
  clearTimeout(quiet);if(data?.board?.stale&&data.board.retry>0){const k=keyOf();quiet=setTimeout(()=>{if(isCurrent()&&keyOf()===k){viewCache.delete(k);render();}},data.board.retry*1000);}
  /* some covers of this ranking are still being fetched: drawn again when they should be there */
  if(CHART_BOARDS.includes(view.tab)&&data?.waiting>0){const k=keyOf();quiet=setTimeout(()=>{if(isCurrent()&&keyOf()===k){viewCache.delete(k);render();}},2500);}
  /* 关注 signed out: this week's readers from the board already fetched, so the tab is never an empty card */
  if(view.tab==='follow'&&data&&(!data.social||data.social.state==='login')){const b=cache.get(keyOf({...view,tab:'board',period:'week',metric:'seconds',game:''}));if(b){try{const d=JSON.parse(b);if(d.board?.entries?.length)data={...data,suggest:{entries:d.board.entries.filter(e=>e.pid&&!e.me&&e.value>=60).slice(0,8),avatars:d.avatars||{}}};}catch{}}}
  /* 大家在读 beside the board and under 关注: the 按游戏 answer; not fetched yet, the page is drawn again when it arrives */
  if(data&&(view.tab==='follow'||view.tab==='board'&&!view.game&&view.metric!=='games')){const gv={...view,tab:'board',period:'week',metric:'games',game:''},gk=keyOf(gv),hit=cache.get(gk),at=keyOf();
   if(hit)try{data={...data,works:JSON.parse(hit).board?.games||[]};}catch{}
   else load(gv).then(d=>{cache.set(gk,JSON.stringify(d));if(d?.board?.games?.length&&isCurrent()&&keyOf()===at&&last)paint(last);}).catch(()=>{});}
  const y=main.scrollTop,html=leaderboardHTML(data,locale,esc);
  if(!soft(html))main.innerHTML=html;
  main.dataset.lbTab=view.tab;main.classList.toggle('lb-instant',painted);painted=true;main.scrollTop=y;bind();if(stageCover){const c=stageCover;import('./grimoire.js').then(m=>m.paintGlow(c)).catch(()=>{});}};
 /* quiet prefetch, two requests at a time: the other tabs first, then the other metrics, then the other periods */
 /* one request per view at a time: a click on a view that is being prefetched waits for that request */
 const load=(v=view)=>{const k=keyOf(v);let p=inflight.get(k);if(!p){p=(CHART_BOARDS.includes(v.tab)?api('charts_view',{board:v.tab,source:v.sources[v.tab]}):api('leaderboard_view',args(v))).finally(()=>inflight.delete(k));inflight.set(k,p);}return p;};
 let prefetching=0;
 const prefetch=()=>{if(view.game)return;const base={...view,game:''},token=++prefetching;
  const views=[{...base,tab:'board'},{...base,tab:'hot',category:base.category==='today'?'word':base.category},{...base,tab:'follow'},{...base,tab:lastChart},...METRICS.map(m=>({...base,tab:'board',metric:m})),...PERIODS.map(p=>({...base,tab:'board',period:p}))];
  const seen=new Set([keyOf()]),queue=views.filter(v=>{const k=keyOf(v);if(seen.has(k)||cache.has(k))return false;seen.add(k);return true;});
  const next=()=>{const v=queue.shift();if(!v||token!==prefetching||!isCurrent())return;load(v).then(d=>{if(!cache.has(keyOf(v)))cache.set(keyOf(v),JSON.stringify(d));}).catch(()=>{}).finally(()=>setTimeout(next,120));};
  setTimeout(next,300);setTimeout(next,450);};
 /* #117 交流 owns the sub row and body; the top row (and its switch) stay the same */
 const forum=async()=>{const visit=seq,w2=words(locale),html=page(topRow(w2,'forum',''),'','<div class="lb-loading"><span class="spinner"></span></div>');if(!soft(html))main.innerHTML=html;main.dataset.lbTab='forum';main.classList.add('lb-instant');painted=true;bind();
  await mountForum(main.querySelector('.leaderboard-page'),{api,locale,esc,toast,isCurrent:()=>visit===seq&&isCurrent()&&view.tab==='forum',avatarHTML,person:personButton,emptyState,
   /* beside the list: what people read, the same answer as 阅读榜 › 按游戏 */
   side:async()=>{const gv={...view,tab:'board',period:'week',metric:'games',game:''},k=keyOf(gv);if(!cache.has(k))cache.set(k,JSON.stringify(await load(gv)));return worksRail({works:JSON.parse(cache.get(k)).board?.games},'',w2,esc,8);},
   bindSide:el=>{el.querySelectorAll('[data-lb-game-id]').forEach(b=>b.onclick=()=>openGame?.(b.dataset.lbGameId));el.querySelectorAll('[data-lb-game]').forEach(b=>b.onclick=()=>go('board',{metric:'games',game:b.dataset.lbGame}));el.querySelectorAll('[data-lb-metric]').forEach(b=>b.onclick=()=>go('board',{metric:'games',game:''}));},
   bindPeople:(el,images)=>bindSocial(el,{api,locale,esc,toast,images:()=>images,openProfile,rerender:()=>{}}),
   readers:async title=>readersOf(api,title),push:talk=>pageNav.push({tab:'forum',talk}),openWork:key=>{const at=key.indexOf(':');openWork?.({kind:key.slice(0,at),id:key.slice(at+1)});}});};
 /* 今日 and 热词 › 今日 fetch their own parts (community-front.js); only the frame is drawn here */
 const own=mount=>{const visit=seq,tab=view.tab,html=leaderboardHTML(null,locale,esc);if(!soft(html))main.innerHTML=html;main.dataset.lbTab=tab;main.classList.add('lb-instant');painted=true;bind();
  return mount(main.querySelector(':scope>.leaderboard-page'),{api,locale,esc,toast,lookup,openSettings,openWork,isCurrent:()=>visit===seq&&isCurrent()&&view.tab===tab,
   openTab:to=>to==='games'?go('board',{metric:'games',game:''}):go(to,to==='hot'?{category:'today'}:to==='board'?{metric:'seconds',game:''}:{}),openGame,openBoardGame:game=>go('board',{metric:'games',game}),write:()=>{openForumCompose();go('forum');},openPost:id=>{openForumThread(id);go('forum');},
   readers:{avatarHTML,formatValue,person:personButton,load:()=>api('leaderboard_view',{...args(),tab:'board',period:'week',metric:'seconds',game:''}),games:()=>api('leaderboard_view',{...args(),tab:'board',period:'week',metric:'games',game:''})},
   bindPeople:(el,images)=>bindSocial(el,{api,locale,esc,toast,images:()=>images,openProfile,rerender:()=>{}})});};
 const render=async(action='leaderboard_view',extra={})=>{
  if(view.tab==='front'&&action==='leaderboard_view'){seq++;return own(mountFront);}
  if(view.tab==='hot'&&view.category==='today'&&action==='leaderboard_view'){seq++;return own(mountWords);}
  if(view.tab==='forum'&&action==='leaderboard_view'){seq++;return forum();}
  const plain=action==='leaderboard_view'&&!Object.keys(extra).length,key=keyOf(),mine=++seq,hit=plain?cache.get(key):null;
  if(hit)paint(JSON.parse(hit));
  /* another tab with nothing cached yet: its own sub row and a spinner at once (the chip stays), not the old tab dimmed */
  else if(plain&&main.dataset.lbTab&&main.dataset.lbTab!==view.tab&&soft(leaderboardHTML(null,locale,esc))){main.dataset.lbTab=view.tab;bind();}
  else main.querySelector('.lb-body')?.classList.add('is-loading');
  let data;try{data=await(plain?load():api(action,{...args(),...extra}));}
  catch(error){if(!isCurrent()||mine!==seq)return;main.querySelector('.lb-body')?.classList.remove('is-loading');if(hit)return;const code=String(error?.message||error).replace(/^LEADERBOARD_/,'');const box=main.querySelector('[data-lb-error]');if(box&&w[code]){box.textContent=w[code];box.hidden=false;return;}toast(w.offline);return;}
  if(!isCurrent()||mine!==seq)return;
  const json=JSON.stringify(data);if(plain||action==='leaderboard_view')cache.set(key,json);else cache.clear();
  if(json!==hit)paint(data);
  if(plain)prefetch();
 };
 /* marks the pressed switch before the data arrives */
 const press=(attr,value)=>attr==='tab'&&topTab(value)!==value?press('tab','works'):main.querySelectorAll(`[data-lb-${attr}]`).forEach(x=>x.setAttribute('aria-pressed',String(x.dataset['lb'+attr[0].toUpperCase()+attr.slice(1)]===value)));
 const joinDialog=()=>{const w2=words(locale),d=document.createElement('dialog');d.className='game-dialog mg-login-dialog';
  d.innerHTML=`<header class="mg-login-head"><h2>${w2.joinTitle}</h2><button type="button" class="mg-login-close" data-login-close aria-label="${w2.close}" title="${w2.close}"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9"/></svg></button></header>${joinHTML(last||{},w2,esc)}`;
  document.body.append(d);d.addEventListener('close',()=>d.remove(),{once:true});d.querySelector('[data-login-close]').onclick=()=>d.close();d.showModal();
  const box=d.querySelector('[data-lb-error]'),go=d.querySelector('[data-lb-join]');
  go.onclick=async()=>{box.hidden=true;if(!d.querySelector('[data-lb-consent]').checked){box.textContent=w2.CONSENT_REQUIRED;box.hidden=false;return;}go.disabled=true;
   try{await api('leaderboard_join',{name:d.querySelector('[data-lb-name]').value,shareGames:d.querySelector('[data-lb-share]').checked,consent:true});d.close();cache.clear();if(isCurrent())render();}
   catch(error){go.disabled=false;const code=String(error?.message||error).replace(/^LEADERBOARD_/,'');box.textContent=w2[code]||w2.offline;box.hidden=false;}};};
 /* a tab is a step in the title bar's ‹ › history */
 const go=(tab,patch={})=>{if(tab==='works')tab=lastChart;if(CHART_BOARDS.includes(tab))lastChart=tab;if(tab!==view.tab)pageNav.push({tab});view={...view,...patch,tab};press('tab',tab);main.scrollTop=0;return render();};
 /* a novel or manga that is not in the library yet: the same step as the home page's 加入库 (one Bangumi entry, no text) */
 const addBook=async b=>{const row=last?.items?.find(x=>x.sid===b.dataset.lbAdd),cw=chartWords(locale),board=view.tab;if(!row||b.disabled)return;b.disabled=true;
  try{const d=await api('home_subject',{id:row.sid}),{bookId}=await api('novel_wish_add',{provider:'bangumi',id:row.sid,title:d.title||row.title,author:String(d.author||d.artist||''),intro:d.summary||'',cover:d.cover||'',url:'https://bgm.tv/subject/'+row.sid,year:row.year?String(row.year):'',publisher:d.publisher||'',isbn:d.isbn||'',bookKind:board==='manga'?'comic':'novel'});
   row.mine={kind:'book',id:bookId};for(const k of [...viewCache.keys()])if(k.startsWith('charts|'+board))viewCache.delete(k);if(isCurrent()&&view.tab===board)paint(last);}
  catch{b.disabled=false;toast(cw.addFail);}};
 const bind=()=>{
  main.querySelectorAll('[data-lb-tab]').forEach(b=>b.onclick=()=>go(b.dataset.lbTab));
  main.querySelectorAll('[data-lb-chart]').forEach(b=>b.onclick=()=>{press('chart',b.dataset.lbChart);go(b.dataset.lbChart);keepChart();});
  main.querySelectorAll('[data-lb-period]').forEach(b=>b.onclick=()=>{view.period=b.dataset.lbPeriod;press('period',view.period);render();});
  main.querySelectorAll('[data-lb-metric]').forEach(b=>b.onclick=()=>{view.metric=b.dataset.lbMetric;view.game='';press('metric',view.metric);render();});
  main.querySelectorAll('[data-lb-source]').forEach(b=>b.onclick=()=>{if(!CHART_BOARDS.includes(view.tab))return;view.sources={...view.sources,[view.tab]:b.dataset.lbSource};press('source',b.dataset.lbSource);keepChart();render();});
  /* a ranked work: its MeguLit detail page when it is in the library, otherwise the source site in the browser */
  main.querySelectorAll('[data-lb-game-id]').forEach(b=>b.onclick=()=>openGame?.(b.dataset.lbGameId));
  main.querySelectorAll('[data-lb-open]').forEach(b=>b.onclick=event=>{event.preventDefault();api('charts_open',{url:b.dataset.lbOpen}).catch(()=>toast(chartWords(locale).offline));});
  main.querySelectorAll('[data-lb-own]').forEach(b=>b.onclick=()=>{const [kind,...id]=b.dataset.lbOwn.split(':');openWork({kind,id:id.join(':')});});
  main.querySelectorAll('[data-lb-add]').forEach(b=>b.onclick=()=>addBook(b));
  main.querySelectorAll('[data-lb-category]').forEach(b=>b.onclick=()=>{view.category=b.dataset.lbCategory;press('category',view.category);render();});
  {const week=main.querySelector('[data-lb-week]');if(week)week.onchange=event=>{view.week=event.currentTarget.value;render();};}
  main.querySelectorAll('[data-lb-game]').forEach(b=>b.onclick=()=>{view.metric='games';view.game=b.dataset.lbGame;main.scrollTop=0;render();});
  /* 大家在读 under 关注 (community-front.js readingHTML) */
  main.querySelectorAll('[data-cf-game-id]').forEach(b=>b.onclick=()=>openGame?.(b.dataset.cfGameId));
  main.querySelectorAll('[data-cf-game]').forEach(b=>b.onclick=()=>go('board',{metric:'games',game:b.dataset.cfGame}));
  main.querySelectorAll('[data-cf-tab=games]').forEach(b=>b.onclick=()=>go('board',{metric:'games',game:''}));
  main.querySelectorAll('[data-lb-report]').forEach(b=>b.onclick=async()=>{b.disabled=true;try{const r=await api('leaderboard_report',{avatar:b.dataset.lbReport});toast(r?.hidden?w.reportHidden:w.reported);}catch{toast(w.offline);b.disabled=false;}});
  main.querySelectorAll('[data-lb-avatar]').forEach(b=>b.onclick=async()=>{const buttons=[...main.querySelectorAll('[data-lb-avatar]')];
   const r=await changeAvatar({api,locale,toast,onBusy:busy=>{buttons.forEach(x=>{x.disabled=busy;x.classList.toggle('is-busy',busy);});if(busy)toast(words(locale).uploading);}});if(r&&isCurrent())render();});
  main.querySelector('[data-lb-back]')?.addEventListener('click',()=>{view.game='';render();});
  main.querySelector('[data-lb-retry]')?.addEventListener('click',()=>render());
  {const wait=main.querySelector('[data-rate-wait]');if(wait)autoRetry(wait,Number(wait.dataset.rateWait),()=>render());}
  /* 参加阅读榜 / 关注's sign-in: signed out, the login dialog (a sign-in shares by default, 1.4.32); signed in but not
     on the board, nickname + consent in a glass dialog. E394 leaving, nickname and sharing live in 个人主页. */
  main.querySelectorAll('[data-lb-join-open],[data-lb-signin]').forEach(b=>b.onclick=()=>{if(!last?.account){openLoginDialog({api,locale,esc,toast,onDone:()=>{cache.clear();if(isCurrent())render();}});return;}joinDialog();});
  main.querySelectorAll('[data-lb-lookup]').forEach(b=>b.addEventListener('click',()=>lookup?.(b.dataset.lbLookup)));
  bindSocial(main,{api,locale,esc,toast,images:()=>({...(last?.avatars||{}),...(last?.social?.avatars||{})}),openProfile,rerender:()=>{if(isCurrent())render();}});
 };
 {const state=pageNav.take()?.state,back=state?.tab;if(back&&ALL_TABS.includes(back)){view.tab=back;openTalkAt(state.talk);}}
 pageNav.replace({tab:view.tab});
 pageNav.listen(state=>{if(!isCurrent()||!ALL_TABS.includes(state?.tab))return false;view.tab=state.tab;openTalkAt(state.talk);press('tab',view.tab);render();return true;});
 main.innerHTML=leaderboardHTML(null,locale,esc);
 await render();
}
