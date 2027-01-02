import {sessionsView,durHTML} from './detail-sessions.js';
import {mountWords,mountSentences,sceneURL} from './detail-collect.js';
import {mountStory,ensureStoryStyles} from './detail-story.js';
import {mountArchive} from './detail-archive.js';
import {loadGsap} from './gsap-loader.js';
import {attachEmbedPopover} from './embed-popover.js';
import {launchReason,launchShort,launchRestorable} from './launch-feedback.js';
import {embedStatus} from './embed-status.js';
import {originalLabel,zeroLatencyLabel,zeroActivityLabel,localeToggleHTML,bindLocaleToggle,openGameLanguage} from './game-language.js';
import {mountCnGuide} from './cn-version-guide.js';
import {mountFirstPlayer} from './first-player.js';
import {mountDetailDeveloper} from './developer.js';
import {synopsisHTML,synopsisContentHTML,bindSynopsis,missingSynopsis} from './synopsis-view.js';
import {enhanceSelects} from './select-control.js';
import {receptionHTML,receptionMessages,bindReception} from './game-reception.js';
import {openDiagnostics,diagnosticsLabel} from './diagnostics-ui.js';
import {cardify} from './holo-card.js';
import {flipCard} from './detail-flip.js';
import {workTags} from './library-filters.js';
import {mountEngineOptions} from './game-engine-options.js';
import {mountLaunchMenu,mountLaunchSettings} from './launch-options.js';
import {openEngineCard,engineWikiWords} from './engine-wiki.js';
import {placeWorkPanel,detailHeadHTML,detailStickyHTML,detailTabsHTML,bindDetailHead} from './detail-head.js';
import {talkTab,talkReady,mountWorkTalk} from './talk-door.js';
import {activityHTML,mountActivity} from './detail-activity.js';
import {mountProgress,progressWords} from './detail-progress.js';
/* the work's Chinese title for the line under its name: a name with Han characters and no kana, other than the title */
const chineseNameOf=(names,title)=>(Array.isArray(names)?names:[]).map(name=>String(name||'').trim()).find(name=>name&&name!==title&&/\p{Script=Han}/u.test(name)&&!/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(name))||'';
/* the last zero-latency state each work answered: the page is drawn again whenever the library changes (enrichment, scans),
   and every redraw started from "—" until text_source_activity answered, so the indicator flashed between "—" and "On" */
const zeroSeen=new Map();
const headWords={zh:{last:'上次'},en:{last:'Last'},ja:{last:'前回'}};
const labels={zh:{back:'返回',launch:'启动游戏',edit:'编辑作品',japanese:'换成日文',adaptLine:'还没适配',adaptAsk:'申请适配',adaptAsked:'已申请 · ',overview:'作品资料',sessions:'阅读记录',words:'关联单词',sentences:'收录句子',reading:'累计阅读',characters:'已读字数',source:'收录来源',
 engine:'游戏引擎',hook:'Hook 适配记录',supported:'已适配',pending:'待实测',unsupported:'未适配',executable:'启动程序',status:'作品状态',aliases:'其他名称',developer:'开发商',released:'发行日期',synopsis:'作品简介',
 refresh:'更新简介',noSynopsis:'暂无本地简介，可点击更新获取作品介绍',noItems:'还没有这项记录',last:'上次游玩',remove:'从库移除',count:'次阅读',failed:'暂时无法更新简介',missing:'游戏文件不存在，请编辑启动路径'},en:{back:'Back',
 launch:'Launch game',edit:'Edit game',japanese:'Switch to Japanese',adaptLine:'Not supported yet',adaptAsk:'Request support',adaptAsked:'Requested · ',zeroAction:'Zero latency',overview:'Game information',sessions:'Reading history',words:'Linked words',sentences:'Saved sentences',reading:'Total reading',
 characters:'Characters read',source:'Library source',engine:'Game engine',hook:'Hook compatibility record',supported:'Supported',pending:'Unverified',unsupported:'Unsupported',
 executable:'Executable',status:'Status',aliases:'Other titles',developer:'Developer',released:'Release date',synopsis:'Synopsis',refresh:'Update synopsis',noSynopsis:'No cached synopsis. Update to retrieve the game description',
 noItems:'No records yet',last:'Last played',remove:'Remove from library',count:'reading sessions',failed:'Could not update the synopsis',missing:'Game file is missing; edit its path'},
 ja:{back:'戻る',launch:'ゲームを起動',edit:'作品を編集',japanese:'日本語版へ',adaptLine:'まだ未対応',adaptAsk:'対応をリクエスト',adaptAsked:'リクエスト済み · ',overview:'作品情報',sessions:'読書履歴',words:'関連単語',sentences:'保存した例文',reading:'累計読書',characters:'読んだ文字数',source:'登録元',engine:'ゲームエンジン',
 hook:'Hook 対応情報',supported:'対応済み',pending:'未検証',unsupported:'未対応',executable:'実行ファイル',status:'状態',aliases:'別タイトル',developer:'開発元',released:'発売日',synopsis:'あらすじ',
 refresh:'あらすじを更新',noSynopsis:'保存済みの紹介文がありません。更新すると取得します',noItems:'まだ記録がありません',last:'前回のプレイ',remove:'ライブラリから削除',count:'回の読書',failed:'紹介文を更新できませんでした',missing:'実行ファイルが見つかりません。パスを編集してください'}};
function matchedLayers(profile,words){
 if(!profile)return '';
 return profile.layers.split('+').filter(layer=>layer!=='core'&&layer!=='engine').map(layer=>{
  if(layer==='seed-skeleton'||layer==='seed-game')return words.gameSeed+' ('+profile.gameKey+')';
  if(layer==='seed'||layer.startsWith('seed-version~'))return words.versionSeed;
  return layer.replace(/^engine-/,'');
 }).join(' · ');
}
/* the work's genres and themes (the same ones the library filters by), then its length */
function workTagsHTML(work,labels,locale,esc){
 const tags=workTags(work,labels,locale),length=work?.length?labels?.length?.[work.length]?.[locale]||'':'';
 if(!tags.length&&!length)return '';
 return `<ul class="detail-work-tags" aria-label="${({zh:'类型和题材',ja:'ジャンルと題材',en:'Genres and themes'})[locale]||'类型和题材'}">${tags.map(tag=>`<li data-work-tag="${tag.group}">${esc(tag.name)}</li>`).join('')}${length?`<li data-work-tag="length">${esc(length)}</li>`:''}</ul>`;
}
export async function renderGamePage({main,id,tab:startTab='',api,locale,text,esc,icon,cover,duration,datetime,relativeTime,number,definitions,isCurrent,onLaunch,onEdit,
 onRemove,onOriginalChanged,onForum,onLookup,toast,invoke,onJapaneseRestore,onRedownload,modal,versions=[],onVersion,onSlow}){
 ensureStoryStyles();
 /* 2026-11-13 关联单词 / 收录句子 keep their selection, filter and paging across re-renders; GSAP is warmed now so the tab intros start with the markup */
 const collect={words:{},sentences:{},story:{}};let unmount=()=>{};loadGsap().catch(()=>{});
 let activeTab='overview',loadingMetadata=true,synopsisExpanded=false;const w={...labels[locale],...({zh:{memories:'回想',flowchart:'分支图',archive:'游戏档案',activity:'动态',readFor:d=>`你已读了 ${d}`},ja:{memories:'回想',flowchart:'分岐図',archive:'ゲームのプロフィール',activity:'アクティビティ',readFor:d=>`これまで ${d} 読みました`},en:{memories:'Memories',flowchart:'Flowchart',archive:'Game profile',activity:'Activity',readFor:d=>`Read for ${d}`}}[locale]||{})},rw=receptionMessages[locale],data=await api('game_detail',{id,locale}).catch(error=>{
  /* 2026-12-25 a service or a window that stood still for 12 s (a cold PC, one waking up, a busy test runner): the answer still came, but the page had
     thrown it away and kept the error until another work was opened. The page says so at 12 s as before, and draws when that same answer is there */
  if(!error?.late)throw error;if(isCurrent())onSlow?.(error);return error.late;});
  if(!isCurrent())return;const game=data.game,info=data.info,embed=embedStatus(game,locale),hook=embed.label;
 /* 2026-12-14 the shared head (detail-head.js): banner, flip cover, title, one action bar, the compact bar */
 const hw=headWords[locale]||headWords.zh,cnName=chineseNameOf([...(info.names||[]),...(game.aliases||[])],game.title),zeroLabel=w.zeroAction||zeroLatencyLabel(locale);
 /* a work with several versions: the capsule says which one it starts (GOG Galaxy's 「Play · platform」) */const versionNow=versions.length>1?versions.find(one=>one.current):null;
 /* 2026-12-16 the versions of this work (web/library-entry-groups.js versionChoices): picked here, the page turns to that version and 启动 starts it */
 const versionMenu=versions.length>1?`<p class="dh-head">${({zh:'版本',en:'Version',ja:'バージョン'})[locale]||'版本'}</p>${versions.map(one=>`<button type="button" role="menuitemradio" aria-checked="${one.current}" data-version="${esc(one.id)}">${one.current?icon('check'):'<span style="width:20px;flex:none" aria-hidden="true"></span>'}<span class="dh-item-t">${esc(one.label)}</span>${one.last?`<small class="dh-item-n">${({zh:'上次玩的',en:'Last played',ja:'前回プレイ'})[locale]||'上次玩的'}</small>`:''}</button>`).join('')}<div class="dh-sep" role="separator"></div>`:'';
 const inLibrary=!!main.closest?.('.lm-detail'),relocate=inLibrary&&!game.available&&typeof onEdit==='function';
 /* 从 Bangumi 收藏加进来的，还没有程序（services/bangumi-sync/types.cjs） */
 const planned=game.executable==='',locateLabel=(planned?{zh:'选择游戏程序',ja:'ゲームを選ぶ',en:'Choose the game'}:{zh:'重新定位',ja:'場所を指定',en:'Locate game'})[locale];
 const launchPrimary={label:relocate?locateLabel:w.launch,at:versionNow?.label||'',last:game.lastPlayedAt?{label:w.last,value:relativeTime(game.lastPlayedAt)}:null,className:'detail-launch',attrs:relocate?{'data-relocate':true,...(planned?{}:{title:w.missing,'aria-label':locateLabel+' · '+w.missing})}:{'data-play':game.id},disabled:!game.available&&!relocate};
 /* 2026-12-19 (owner) 库的左栏已经能换版本：库里主按钮不再挂下拉，「选择启动方式」和「日文区域启动」并进齿轮菜单；库外（没有左栏）照旧在下拉里换版本 */
 const launchMenu=inLibrary?'':versionMenu;
 const originalSwitchLabel=({zh:'日文原版切换',ja:'日本語版に切替',en:'Switch to Japanese'})[locale]||'Switch to Japanese';
 const headSettings=`<button type="button" data-edit>${icon('edit')}${w.edit}</button><div class="dh-sep" role="separator"></div>${localeToggleHTML(locale,game.localeMode)}`;
 const headCover=`<div class="detail-cover tv-card tv-holo dtv-flipcard" role="button" tabindex="0" aria-pressed="false"><div class="tv-face dtv-tilt"><div class="dtv-flip"><div class="dtv-side dtv-front">${cover(game)}<i class="tv-foil"></i><i class="tv-glare"></i></div><div class="dtv-side dtv-back" aria-hidden="true"><div class="dtv-back-art"></div><i class="tv-foil"></i><i class="tv-glare"></i></div></div></div></div>`;
 const devLine=info.developer?(Array.isArray(info.developer)?info.developer.join(' / '):String(info.developer)):'',engineName=game.engine&&devLine.toLowerCase().includes(String(game.engine).toLowerCase())?'':game.engine||(devLine?'':'—'),headEyebrow=inLibrary?`<span class="detail-engine"><span>${esc(game.engine||w.engine)}</span><span class="embed-status embed-${embed.kind}" aria-describedby="embed-pop" tabindex="0">${esc(hook)}</span></span><button type="button" class="detail-zero-indicator" data-zero-indicator title="${esc(zeroActivityLabel(locale))}" aria-haspopup="dialog"><span>${esc(zeroLatencyLabel(locale))}</span><span data-zero-label>—</span></button>`:`${devLine?`<span class="dh-dev">${esc(devLine)}</span>`:''}<span class="detail-engine">${engineName?esc(engineName)+' ':''}<span class="embed-status embed-${embed.kind}" aria-describedby="embed-pop" tabindex="0">· ${esc(hook)}</span></span><button type="button" class="detail-zero-indicator" data-zero-indicator title="${esc(zeroActivityLabel(locale))}" aria-label="${esc(zeroLatencyLabel(locale)+'. '+zeroActivityLabel(locale))}" aria-haspopup="dialog"><span aria-hidden="true" class="detail-zero-dot"></span><span data-zero-label>${esc(zeroLatencyLabel(locale))}</span></button>`;
 const headStats=[[w.reading,durHTML(game.readingSeconds,locale,true)],[w.characters,number(game.characters)],[w.words,number(game.learnedWords||0)],[w.sessions,number(data.counts.sessions)]].map(([name,value])=>`<div><dt>${name}</dt><dd>${value}</dd></div>`).join('');
 const headNotes=`${relocate?'':game.available?(launchReason(data.launchIssue,locale)?`<p class="settings-help detail-warn" role="status" title="${esc(launchReason(data.launchIssue,locale))}">${icon('alert','detail-warn-icon')}<span>${esc(launchShort(data.launchIssue,locale))}${launchRestorable(data.launchIssue)?` <a href="#" role="button" class="detail-warn-link" data-warn-restore>${originalLabel(locale)}</a>`:''}</span></p>`:''):planned?'':`<p class="settings-help" role="status">${({zh:"游戏已删除或移动，请重新安装或选择启动程序",ja:"ゲームが削除または移動されました",en:"Game deleted or moved. Reinstall it or choose its executable."})[locale]}</p>`}<small class="detail-locale-error" role="status"></small><p class="xp-work-line" data-xp-work hidden></p>${['unsupported','unknown'].includes(embed.kind)?`<p class="detail-adapt" data-detail-adapt><span>${esc(w.adaptLine)}</span><span aria-hidden="true"> · </span><button type="button" class="detail-adapt-ask" data-adapt-request>${esc(w.adaptAsk)}</button></p>`:''}`;
 /* 作品资料 opens first, for every work (2026-12-16, owner: 「动态不要优先于作品资料啊」); a tab asked for by name (a link into 关联单词…) opens that */
 const firstTab=['activity','overview','discuss','sessions','words','sentences',...(game.progress?.length?['progress']:[]),'archive','memories','flowchart'].includes(startTab)?startTab:'overview';activeTab=firstTab;
 main.innerHTML=`<div class="dtv-bg" aria-hidden="true" style="--dtv-cover:${game.cover?`url(&quot;${esc(game.cover)}&quot;)`:'none'}"><i class="dtv-glyph">${esc([...String(game.title||'')].find(c=>/[一-鿿぀-ヿ]/.test(c))||String(game.title||' ').trim().charAt(0).toUpperCase())}</i></div><div class="dtv-marks" aria-hidden="true"><i></i><i></i><i></i><i></i></div>${detailStickyHTML({esc,locale,title:game.title,thumb:game.cover||'',primary:launchPrimary,launchMenu,settings:headSettings})}${detailHeadHTML({esc,locale,kind:'game',cover:headCover,coverRatio:'3 / 4',eyebrow:headEyebrow,title:game.title,sub:esc(cnName),tags:`<div class="detail-work" data-work-tags>${workTagsHTML(game.work,data.workLabels,locale,esc)}</div>`,notes:headNotes+'<div class="dh-guide" data-dh-guide aria-live="polite" hidden></div>',primary:launchPrimary,launchMenu,secondary:[{label:zeroLabel,className:'detail-tool',attrs:{'data-language':true,'aria-haspopup':'dialog'}},{label:originalSwitchLabel,className:'detail-tool',attrs:{'data-jp-restore':true,'aria-haspopup':'dialog',title:originalLabel(locale)}}],stats:{html:headStats,className:'dh-game-stats'},settings:headSettings})}<p class="settings-help detail-warn" data-hook-permission role="status" hidden></p>${detailTabsHTML({esc,current:firstTab,tabs:['overview','discuss','activity','sessions','words','sentences',...(game.progress?.length?['progress']:[]),'archive','memories','flowchart'].map(id=>({id,hidden:id==='discuss',label:id==='discuss'?talkTab(locale):id==='progress'?progressWords(locale).tab:w[id]}))})}<div class="game-detail-content"></div>`;
  attachEmbedPopover(main.querySelector('.embed-status'),embed,esc);
  /* 2026-12-12 the experience this game has brought (services/xp.cjs workXp: its reading, lookups and finish) */
  {const slot=main.querySelector('[data-xp-work]');if(slot)Promise.all([import('./xp.js'),api('xp_works',{works:['game:'+game.id]})]).then(([m,r])=>{if(!(isCurrent?.()??true))return;const n=Number(r?.['game:'+game.id])||0;if(n>0){slot.innerHTML=m.xpWorkHTML(n,{locale,esc,kind:'game'});slot.hidden=false;}}).catch(()=>{});}
  const permissionWarning=main.querySelector('[data-hook-permission]');
  let permissionRequest=0;
  async function refreshHookPermission(){
   const request=++permissionRequest;
   const status=await api('reader_status').catch(()=>null);
   if(request!==permissionRequest||!permissionWarning.isConnected||!isCurrent())return;
   const permission=status?.hookPermission;
   permissionWarning.textContent=String(permission?.gameId)===String(id)?permission.notice?.[locale]||permission.notice?.zh||'':'';
   permissionWarning.hidden=!permissionWarning.textContent;
  }
  window.addEventListener('megulit:hook-permission',refreshHookPermission);refreshHookPermission();
  {const holo=main.querySelector('.detail-cover.tv-holo');if(holo){cardify(holo);flipCard(holo,{api,id,esc,game,locale});}}
 /* 2026-11-21 首位玩家 card (first player of an exe the engine reads, nobody has calibrated); asks the service once, never blocks */const firstPlayer=mountFirstPlayer({host:main.querySelector('.dh'),id,api,locale,esc,isCurrent,placement:'aside'});
 /* 2026-11-21 the developer line under the title: logo, name, a small panel with VNDB's introduction and links */const devCard=mountDetailDeveloper({main,id,api,locale,esc,toast,isCurrent,library:inLibrary,developer:devLine});
 const led=main.querySelector('[data-zero-indicator]');
 let activity,activityRequest=0,discovery,disposed=false;
 function paintActivity(value){
  if(disposed||!isCurrent())return;
  activity=value;if(value)zeroSeen.set(id,value);
  const active=value?.active===true,label=zeroActivityLabel(locale,value);
  led.dataset.active=String(active);led.title=label;
  led.setAttribute('aria-label',zeroLatencyLabel(locale)+'. '+label);
  const short=({zh:['已开启','未开启','用机器翻译'],en:['On','Off','Machine translation'],ja:['オン','オフ','機械翻訳']})[locale]||['On','Off','Machine translation'],word=short[active?0:value?.japaneseOnly&&value.enabled&&!value.english?2:1];
  led.querySelector('[data-zero-label]').textContent=inLibrary?(value?word:'—'):zeroLatencyLabel(locale)+(value?' · '+word:'');
  const row=main.querySelector('[data-detail-zero-status] span:last-child');
  if(row)row.textContent=label;
 }
 if(zeroSeen.has(id))paintActivity(zeroSeen.get(id));
 async function refreshZero(discover=false){
  const serial=++activityRequest;
  try{
   if(discover===true)discovery=api('text_source_activity',{id,discover:true}).finally(()=>{discovery=null;});
   const value=await (discovery||api('text_source_activity',{id}));
   if(serial===activityRequest)paintActivity(value);
  }
  catch{if(serial===activityRequest)paintActivity(null);}
 }
 const openOriginal=()=>onJapaneseRestore?.({id,title:game.title,onActivity:refreshZero,onChanged:onOriginalChanged});
 const openZero=()=>openGameLanguage({id,title:game.title,api,invoke,locale,esc,onOriginal:openOriginal,onActivity:value=>{++activityRequest;paintActivity(value);}});
 /* The guide and launch warning must still lead to the Japanese executable and restore actions. */
 /* 2026-12-16 the next step in the head (detail-guide.js): what the cn guide and the Japanese-data scan found, with the button that acts on it */
 const absentAsk=game.available?api('jp_fetch_absence',{id}).catch(()=>null):Promise.resolve(null),guideHost=main.querySelector('[data-dh-guide]');let guideCn,guideAbsent,setGuide=null;
 const paintGuide=()=>{if(setGuide&&guideCn!==undefined&&guideAbsent!==undefined&&isCurrent?.()!==false)setGuide(guideCn,guideAbsent);};
 if(game.available&&guideHost)import('./detail-guide.js').then(m=>{setGuide=m.mountDetailGuide({host:guideHost,id,locale,esc,actions:{chinese:()=>openOriginal(),missing:()=>openOriginal(),
  original:()=>import('./japanese-fetch.js').then(f=>f.switchToOriginal({api,locale,id,title:game.title,onLaunch:()=>onLaunch(id),onChanged:onOriginalChanged}))}});paintGuide();}).catch(()=>{});
 absentAsk.then(a=>{guideAbsent=a?.absent??null;paintGuide();});
 mountCnGuide({host:main.querySelector('.dh'),id,api,locale,esc,toast,isCurrent,onChanged:onOriginalChanged,openLanguage:openOriginal,onState:g=>{guideCn=g||null;paintGuide();}});
 bindLocaleToggle(main,{id,api,locale});
 led.onclick=openZero;main.querySelectorAll('[data-language]').forEach(button=>button.onclick=openZero);
 main.querySelectorAll('[data-version]').forEach(button=>button.onclick=()=>{if(button.getAttribute('aria-checked')!=='true')onVersion?.(button.dataset.version);});
 main.querySelector('[data-edit]').onclick=()=>onEdit(id);
 if(relocate){
  const locate=main.querySelector('[data-relocate]');
  locate.onclick=()=>onEdit(id);
  if(onRedownload){
   const button=document.createElement('button');
   button.type='button';button.className='detail-tool dh-secondary';
   button.textContent=({zh:'重新下载',en:'Download again',ja:'再ダウンロード'})[locale]||'Download again';
   button.dataset.redownload='';
   button.setAttribute('aria-haspopup','dialog');
   button.onclick=async()=>{button.disabled=true;try{
    const origin=await api('remote_game_library',{operation:'redownload',gameId:id,check:true}).catch(()=>null);
    if (origin?.possible) {
     const queued=await api('remote_game_library',{operation:'redownload',gameId:id});
     if (queued?.job?.id) {
      button.textContent=({zh:'已加入下载',en:'Queued',ja:'ダウンロード待ち'})[locale];
      button.removeAttribute('aria-haspopup');
      button.dataset.queued='true';
      return;
     }
    }
    await onRedownload(game.title);
   }catch{toast?.(({zh:'没能打开下载来源',en:'Could not open download sources',ja:'ダウンロード先を開けませんでした'})[locale]);}finally{button.disabled=button.dataset.queued==='true';}};
   locate.closest('.dh-primary-group').after(button);
  }
 }
 const originalButton=main.querySelector('[data-jp-restore]'),warning=main.querySelector('[data-warn-restore]');
 if(originalButton)originalButton.onclick=openOriginal;
 /* 2026-12-14 一键换成日文原版 (japanese-fetch.js): offered only when the scan is sure this release has no Japanese script */
 if(originalButton&&game.available&&!(inLibrary&&onJapaneseRestore))absentAsk.then(async a=>{if(a?.absent!==true||isCurrent?.()===false||!originalButton.isConnected)return;
  const m=await import('./japanese-fetch.js'),r=m.originalSwitchWords(locale),b=document.createElement('button');
  b.type='button';b.className='detail-tool detail-raw';b.dataset.jpOriginal='';b.title=r.hint;b.setAttribute('aria-haspopup','dialog');b.textContent=r.button;
  b.onclick=()=>m.switchToOriginal({api,locale,id,title:game.title,onLaunch:()=>onLaunch(id),onChanged:onOriginalChanged});
  if(originalButton.isConnected)originalButton.after(b);}).catch(()=>{});
 if(warning)warning.onclick=event=>{event.preventDefault();openOriginal();};
 const launchButton=main.querySelector('.detail-launch[data-play]');
 /* 2026-12-12 U2: 还没适配 · 申请适配 next to 启动游戏; once asked it shows the date */
 {const ask=main.querySelector('[data-adapt-request]');if(ask){let when=0;try{when=JSON.parse(localStorage.getItem('megulit-adapt-requested')||'{}')[game.id]||0;}catch{}
  if(when)ask.textContent=w.adaptAsked+new Date(when).toLocaleDateString(locale==='en'?'en-US':locale==='ja'?'ja-JP':'zh-CN');
  ask.onclick=()=>dispatchEvent(new CustomEvent('megulit-adaptation-request',{detail:{gameId:game.id,title:game.title,engine:game.engine||'',tab:'game'}}));}}
 if(launchButton)launchButton.onclick=event=>onLaunch(id,event.currentTarget);
 const disposeHead=bindDetailHead(main.querySelector('.dh'),{api,kind:'game',id,locale,toast,sticky:main.querySelector('[data-dh-sticky]'),glow:game.cover||'',
  onInfo:()=>{show('overview');main.querySelector('.detail-tabs')?.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});}});
 window.addEventListener('focus',refreshZero);void refreshZero(true);
 const menu=kind=>main.querySelector('[data-dh-menu="'+kind+'"] .dh-pop');
 if(modal&&launchButton)mountLaunchMenu(menu('settings'),{button:launchButton,id,locale,onLaunch,icon});
 const offLaunch=modal&&mountLaunchSettings({host:menu('settings'),id,api,invoke,modal,locale,esc,icon,toast,embed:embed.kind});
 /* 多语言学习 E: the right column says when this game asked for a language its folder lacks, and shows that script's download */
 let offStudySource=null;import('./study-language-source.js').then(m=>{if(!disposed)offStudySource=m.mountStudySourceCard({main,id,api,locale,esc,toast});}).catch(()=>{});
 const target=main.querySelector('.game-detail-content'),row=(title,value)=>`<div class="detail-info-row"><span>${title}</span><span>${esc(Array.isArray(value)?value.join(' / '):value||'—')}</span></div>`;
 const sourceKey='megulit-synopsis-source:'+locale+':'+id;
 let sourceOverride='';
 try{const saved=localStorage.getItem(sourceKey);if(saved==='bangumi'||saved==='moegirl'||saved==='vndb')sourceOverride=saved;}catch{}
 /* a source without this work cannot be picked (synopsis-view.js), and a saved pick of such a source falls back to the first source that has it */
 const hasSynopsis=source=>!!data.synopsisChoices?.[source]?.text;
 const synopsisAvailable=()=>loadingMetadata?null:{bangumi:hasSynopsis('bangumi'),moegirl:hasSynopsis('moegirl'),vndb:hasSynopsis('vndb')};
 const pickedSource=()=>sourceOverride&&(loadingMetadata||hasSynopsis(sourceOverride))?sourceOverride:'';
 const preferredSource=()=>pickedSource()||data.synopsisChoices?.preferred||(locale==='zh'?'moegirl':'vndb');
 function mountSynopsis(){
  const panel=target.querySelector('.synopsis-panel'),content=panel.querySelector('.synopsis-content');
  const select=panel.querySelector('[data-synopsis-source]');
  /* the overview is redrawn here whenever its data arrives, after the route has styled the page once: style the source picker with every draw so it never shows up as a bare select */
  enhanceSelects(select.parentElement);
  let disconnect=()=>{};
  const render=()=>{
   disconnect();
   const picked=pickedSource(),synopsis=picked?(data.synopsisChoices?.[picked]||{}):data.synopsis;
   const placeholder=loadingMetadata?rw.loading:picked?missingSynopsis(locale):rw.noSynopsis;
   panel.classList.toggle('is-expanded',synopsisExpanded);
   panel.classList.toggle('is-collapsed',!synopsisExpanded);
   content.innerHTML=synopsisContentHTML(synopsis,{locale,esc,placeholder,expanded:synopsisExpanded});
   disconnect=bindSynopsis(panel,locale,expanded=>synopsisExpanded=expanded);
  };
  select.onchange=()=>{
   sourceOverride=select.value;
   try{localStorage.setItem(sourceKey,sourceOverride);}catch{}
   render();
  };
  render();
  return ()=>disconnect();
 }

 function show(tab){const order=['overview','discuss','activity','sessions','words','sentences','progress','archive','memories','flowchart'],dir=Math.sign(order.indexOf(tab)-order.indexOf(activeTab)),changed=tab!==activeTab;activeTab=tab;unmount();unmount=()=>{};requestAnimationFrame(()=>{firstPlayer?.place(tab);devCard?.place(tab);});
  if(changed&&!matchMedia('(prefers-reduced-motion: reduce)').matches)queueMicrotask(()=>{target.animate([{opacity:0,transform:'translateX('+(dir*18)+'px)'},
  {opacity:1,transform:'none'}],{duration:260,easing:'cubic-bezier(.2,.8,.2,1)'});});main.querySelectorAll('[data-detail-tab]').forEach(button=>button.setAttribute('aria-selected',
  String(button.dataset.detailTab===tab)));
  const technicalHTML=(layers=matchedLayers(info.runtimeProfile,rw))=>`<details class="panel detail-technical" open><summary>${rw.technical}</summary>${row(w.aliases,info.names)}${game.engine?`<div class="detail-info-row" data-engine-row><span>${w.engine}</span><span><button type="button" class="detail-engine-link" data-engine-card title="${esc(engineWikiWords(locale).card)}">${esc(game.engine)}<span class="ew-more" aria-hidden="true">›</span></button></span></div>`:row(w.engine,game.engine)}${layers?row(rw.profileLayers,layers):''}${row(w.hook,hook)}<div class="detail-info-row" data-detail-zero-status><span>${zeroLatencyLabel(locale)}</span><span>${esc(zeroActivityLabel(locale,activity))}</span></div>${row(w.source,info.source)}${info.appid?row('Steam App ID',info.appid):''}${info.vndbId?row('VNDB',info.vndbId):''}${info.developer?row(w.developer,info.developer):''}${info.released?row(w.released,info.released):''}${row(w.executable,info.executable)}</details>`;
  /* 讨论 (talk-view.js): what people say about this work; posts beyond where you are stay closed */
  if(tab==='discuss'){unmount=mountWorkTalk(target,{api,locale,esc,toast,isCurrent:()=>isCurrent?.()??true,work:{key:'game:'+game.id,title:game.title,id:/^v\d+$/.test(info.vndbId||'')?info.vndbId:''}});return;}
  /* 动态 (detail-activity.js): the day-by-day record, my review and notes, kept pictures; the studio card joins it (developer.js place) */
  if(tab==='activity'){target.innerHTML=activityHTML({esc,locale,aside:`<div class="detail-aside">${technicalHTML()}</div>`,shots:true});const scenes=data.sentences.map(s=>s.scene?.file).filter(Boolean);
   unmount=mountActivity(target,{api,kind:'game',id,locale,esc,toast,title:game.title,cover:game.cover,meta:game.readingSeconds?w.readFor(duration(game.readingSeconds)):'',shots:{count:data.counts?.sentences??data.sentences.length,scenes},sceneURL:file=>sceneURL(api,id,file),onSentences:()=>show('sentences'),isCurrent});
   target.querySelector('[data-engine-card]')?.addEventListener('click',()=>openEngineCard({api,locale,esc,engine:game.engine}));return;}
  if(tab==='overview'){const layers=matchedLayers(info.runtimeProfile,rw);target.innerHTML=`<div class="detail-overview"><div class="detail-main">${synopsisHTML({locale,esc,icon,title:w.synopsis,refresh:w.refresh,source:preferredSource(),available:synopsisAvailable()})}${receptionHTML(data.reception,locale,esc,id)}</div><aside class="detail-aside">${technicalHTML(layers)}<button class="text-button detail-forum" data-forum>${icon('lookup')}${esc(({zh:'这部作品的讨论',ja:'この作品の話題',en:'Discussions of this game'})[locale]||'这部作品的讨论')}</button><button class="text-button" data-story-entry>${esc(w.flowchart)}</button><button class="text-button detail-diag" data-diag>${icon('copy')}${esc(diagnosticsLabel(locale))}</button><button class="text-button detail-remove" data-remove>${icon('trash')}${w.remove}</button></aside></div>`;
   target.querySelector('[data-story-entry]').onclick=()=>show('flowchart');target.querySelector('[data-engine-card]')?.addEventListener('click',()=>openEngineCard({api,locale,esc,engine:game.engine}));const aside=target.querySelector('.detail-aside');
   placeWorkPanel(main,target.querySelector('.detail-overview'),data,async (strip,panel)=>{
    // The cover is already a valid card source. Add only safe, completed scenes, never future CGs.
    const t=({zh:['收藏卡','卡面墙','制作收藏卡','封面'],en:['Trading cards','Card wall','Make a card','Cover'],ja:['コレクションカード','カードウォール','カードを作る','表紙']})[locale];
    const cards=document.createElement('section');
    cards.className='work-cards';
    const wall=document.createElement('button'),make=document.createElement('button');
    wall.type=make.type='button';
    wall.textContent=t[1]+' ›';
    wall.onclick=()=>import('./card-wall.js').then(m=>m.openCardWall());
    make.className='work-card-faces';
    make.setAttribute('aria-label',t[2]);make.title=t[2];
    make.onclick=()=>import('./card-maker.js').then(m=>m.openCardMaker({from:make,api}));
    const label=document.createElement('strong');
    label.textContent=t[0];cards.append(label,wall,make);
    const add=(src,caption)=>{
     const frame=document.createElement('span'),face=new Image(),name=document.createElement('small');
     face.alt='';face.src=src;name.textContent=caption;frame.append(face,name);make.append(frame);
     if(!cards.parentNode)panel.append(cards);
    };
    if(game.cover)add(game.cover,t[3]);
    const listing=await api('story_list',{gameId:id,locale});
    if(!strip.isConnected||listing?.status!=='ready')return;
    const items=listing.groups.filter(g=>g.state==='done'&&!g.adult).map(g=>g.items?.[0]).filter(item=>item&&!item.adult).slice(0,3);
    for(const item of items){
     if(!strip.isConnected)return;
     const image=await api('story_image',{gameId:id,id:item.id,revision:listing.revision});
     if(image?.status!=='ready'||image.adult||!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(image.src))continue;
     add(image.src, String(make.childElementCount+1).padStart(2,'0'));
    }
   });
   mountEngineOptions({host:aside,api,id,locale,esc,toast,isCurrent});
   import('./bangumi-detail.js').then(m=>m.mountBangumiRow({host:aside.querySelector('.detail-technical'),api,item:'game:'+id,title:game.title,locale,esc,toast,isCurrent})).catch(()=>{});
   unmount=mountSynopsis();bindReception(target,{api,id,locale,esc,value:data.reception,openFirst:['egs','vndb','steam','twodfan','bangumi']});target.querySelector('[data-remove]').onclick=()=>onRemove(id);
   target.querySelector('[data-forum]').onclick=()=>onForum?.(game);target.querySelector('[data-diag]').onclick=()=>openDiagnostics({api,id,locale,esc,toast}).catch(()=>{
   });target.querySelector('[data-refresh]').onclick=()=>enrich(true).catch(()=>toast(w.failed));target.querySelectorAll('[data-source-url]').forEach(button=>button.onclick=()=>api('open_source',
   {url:button.dataset.sourceUrl}).catch(()=>toast(w.failed)));return;}
  /* 2026-12-17 进度 (detail-progress.js): any game with data from any progress source (Steam achievements, endings, routes, CG) */
  if(tab==='progress'){unmount=mountProgress(target,{api,id,locale,esc,isCurrent});return;}
  if(tab==='sessions'){target.innerHTML=sessionsView(data.sessions,{locale,esc,number,duration});return;}
  if(tab==='archive'){unmount=mountArchive(target,{api,gameId:id,locale,esc,toast});return;}
  if(tab==='memories'||tab==='flowchart'){unmount=mountStory(target,{api,gameId:id,locale,esc,mode:tab==='flowchart'?'graph':'memories',state:collect.story,onGraph:()=>show('flowchart')});return;}
  const launch=button=>onLaunch(id,button),lookup=word=>{if(word)onLookup?.(word);};
  if(tab==='words'){unmount=mountWords(target,{words:data.words,counts:data.counts?.words,locale,esc,state:collect.words,animate:changed,onLookup:onLookup?lookup:null,onLaunch:launch,canLaunch:!!game.available});return;}
  if(tab==='sentences'){unmount=mountSentences(target,{sentences:data.sentences,locale,esc,state:collect.sentences,animate:changed,api,gameId:id,toast,onLaunch:launch,canLaunch:!!game.available,onRemoved:sid=>{
   data.sentences=data.sentences.filter(s=>s.id!==sid);if(data.counts)data.counts.sentences=Math.max(0,(data.counts.sentences||1)-1);if(isCurrent()&&activeTab==='sentences')show('sentences');}});return;}
  const items=data[tab];target.innerHTML=items.length?`<section class="record-list">${items.map(item=>tab==='sessions'?`<article class="record"><div class="record-meta"><span>${datetime(item.started_at)}</span><span>${duration(item.active_seconds)}</span></div><p>${number(item.characters)} ${text.characters} · ${number(item.sentences)} ${text.sentenceCount}</p></article>`:tab==='words'?`<article class="record"><div class="word-spelling">${esc(item.spelling)}</div><div class="word-reading">${esc(item.reading)}</div><div class="word-def">${esc(definitions(item.definitions))}</div></article>`:`<article class="record"><div class="record-meta">${datetime(item.created_at)}</div><p>${esc(item.text)}</p>${item.translation?`<p class="muted">${esc(item.translation)}</p>`:''}</article>`).join('')}</section>`:`<div class="empty-state"><p>${w.noItems}</p></div>`;
 }
 async function enrich(refresh=false){const result=await api('game_enrich',{id,locale,refresh});if(!isCurrent())return;Object.assign(data,result);Object.assign(info,
  result.info||{});loadingMetadata=false;
  /* the work's genres arrive with this answer when they were not stored yet, and follow a corrected VNDB entry */
  const subLine=main.querySelector('.dh-sub'),zhName=chineseNameOf([...(info.names||[]),...(result.game?.aliases||game.aliases||[]),result.synopsisChoices?.bangumi?.title],game.title);if(subLine&&zhName)subLine.textContent=zhName;
  const workTagsArea=main.querySelector('[data-work-tags]');if(workTagsArea&&result.game)workTagsArea.innerHTML=workTagsHTML(result.game.work,result.workLabels||data.workLabels,locale,esc);const coverArea=main.querySelector('.detail-cover');if(coverArea&&result.game?.cover){const face=coverArea.querySelector('.dtv-front')||coverArea.querySelector('.tv-face');
  if(face){face.querySelectorAll(':scope>:not(.tv-foil):not(.tv-glare)').forEach(n=>n.remove());face.insertAdjacentHTML('afterbegin',cover(result.game));}else coverArea.innerHTML=cover(result.game);
  }const restoreSynopsisFocus=!!document.activeElement?.closest('.synopsis-actions .select-control')&&target.contains(document.activeElement);
  if(activeTab!=='archive'&&activeTab!=='activity')show(activeTab);
  if(restoreSynopsisFocus)target.querySelector('.synopsis-actions .select-trigger')?.focus({preventScroll:true});
 }
 main.querySelectorAll('[data-detail-tab]').forEach(button=>button.onclick=()=>show(button.dataset.detailTab));
 /* the relay knows the new 交流: the tab is there, and the link in the side column that did the same goes */
 void talkReady(api).then(ready=>{const tab=main.querySelector('[data-detail-tab=discuss]');if(!ready||!tab)return;tab.hidden=false;main.classList.add('has-discuss');});show(firstTab);enrich().catch(()=>{if(isCurrent()){
  loadingMetadata=false;data.reception??={at:Date.now(),reviews:[]};if(activeTab!=='archive'&&activeTab!=='activity')show(activeTab);}});
 return ()=>{disposed=true;disposeHead();offLaunch?.();offStudySource?.();window.removeEventListener('focus',refreshZero);window.removeEventListener('megulit:hook-permission',refreshHookPermission);firstPlayer?.dispose?.();devCard?.dispose?.();unmount();};
}
