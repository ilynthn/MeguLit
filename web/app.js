import {smoothImages} from './cover-smooth.js';
import {followElevationResume,elevationWords,bindElevationAction,bindSteamSteps} from './elevation-prompt.js';
import {openPlayReader,standbyPlayReader} from './library-mode.js';
import {chooseLaunch,mountLearningMode,showLearningMode} from './launch-options.js';
import {mountTitlebarQQ} from './qq-group.js';
import {topbarFeedbackHTML,fitTopbarFeedback} from './topbar-feedback.js';
import {MARK,sendable,withOldNames,restoreState} from './reader/storage-names.js';
import './idle-gate.js';
import {mountOriginalScan,originalScanPresentation,originalScanWords,restoreEstimate} from './original-scan.js';
import {mountOriginalExecutable,originalLabel,siglusStoryStatus} from './game-language.js';
import {discProblem,discActions,discNotice} from './launch-disc.js';
import {openDiscInstall,discImagePaths,bindDiscDrop} from './disc-install.js';
import {fitLibraryGrid} from './library-grid-fit.js';
import {formatDefinition} from './dictionary-format.js';
import './primary-buttons.js';
import {embedStatus} from './embed-status.js';
import {renderActivity} from './learning-activity.js';
import {mountStatistics} from './statistics-grimoire.js';
import {languageSwitch} from './learning-language.js';
import {mountHistoryTranslations} from './history-translation.js';
import {createHomeRefresh} from './home-refresh.js';
import {recentGames} from './home-library.js';
import {renderHomeDiscover,homeDiscoverSignature} from './home-discover.js';
import {historyHTML,mountBookCovers} from './history-view.js';
import {historyEmpty,sentencesEmpty,trashEmpty,reviewRest} from './empty-states.js';
import {readTime} from './read-time.js';
import {createSeriesLibrary,libraryEntries} from './series-library.js';
import {libraryFilter,mountLibraryFilters,restoreLibraryFilters,workTags} from './library-filters.js';
import {libraryTheme as savedLibraryTheme,findLibraryTheme,themeButton,showThemeChooser,useThemeStyle} from './library-themes.js';
import {createManageView,canShowLibraryDetail,registerLibraryDetail} from './library-manage.js';
import {projectLibraryEntries,versionChoices} from './library-entry-groups.js';
import {bookItem,videoItem,VIDEO_PREFIX,itemState,stateItem} from './library-items.js';
import {comicSeries} from './library-book-view.js';
import {bookStacks,readShelfLayout} from './book-stacks.js';
import {searchTerms,matchesBookSearch} from './book-search.js';
import {driftFilter} from './library-drift.js';
import {createLibraryRefresh} from './library-refresh.js';
import {mountSettingsAutosave,leaveSettings,flushSettings} from './settings-autosave.js';
// SPDX-License-Identifier: GPL-3.0-or-later
import {messages,locales} from './i18n.js';
import {icon} from './icons.js';
import {enhanceSelects} from './select-control.js';
import {renderAnkiReview} from './anki-review.js';
import {reviewCardHTML,definitions} from './review-card.js';
import {createHomeMotion} from './home-motion.js';
import {renderGamePage} from './game-detail.js';
import {words as grimoireWords,paintGlow,stopGlow,setupMarquees,closeDialog,dockPageTools,pageEnter,subpageEnter,
 fieldify,stopField,moveTabInk} from './grimoire.js';
import {aboutHTML,aboutLabel,mountAbout,VERSION} from './about.js';
import {dailyLabel,mountDaily} from './daily-view.js';
import {mountDevNotice,openGuide,openFeedback} from './feedback-ui.js';
import {bindCenter,runTour} from './tutorial-center.js';
import {bindHelp} from './tutorial-help.js';
import {openAdaptationOverview,overviewLabel} from './adaptation-overview.js';
import {toolsPageHTML,mountTools} from './tools-page.js';
import {mountSystem32Repair} from './system32-repair.js';
import {checkForUpdates,showUpdateFailure,showHotDone,updateIsBlocking,updateIsRequired,afterStartupUpdate} from './update-notice.js';
import {setRelayQuotaSpent,watchQuotaNote} from './relay-quota-note.js';
import {leaderboardLabel,mountLeaderboard,setView as setLeaderboardView} from './leaderboard-view.js';
import {setForumFilter} from './forum-view.js';
import {maybeFirstRun} from './first-run.js';
let selectedGameId='',gameOrigin='library',selectedSeriesId='';
let startupDialogsReady=false;
/* 2026-11-13 the detail tab a page asked the game page to open on (学习 › 句子 书架 → 收录句子); used once */
let gameTab='';
import {renderSettings,stopSettings} from './settings.js';
import {mountProfilePage} from './profile-page.js';
import {openAccountDialog} from './account-dialog.js';
import {markStep} from './account-next.js';
import {showSharingNotice} from './sharing-notice.js';
import {avatarHTML} from './leaderboard-view.js';
import {openBackgroundCrop,backgroundGeometry} from './background-crop.js';
import {mountNovel} from './novel-page.js';
import {keptText} from './anki-queue.js';

const app=document.querySelector('#app');
let model={games:[],stats:{readingSeconds:0,words:0,lookups:0},preferences:{language:'zh',accent:'#ad1539'}};
let stopHistoryView=()=>{};
let pendingLookup='';/* E415 日报 hot word → 学习 › 查词 */
let route='home',subtab='',search='',pageToken=0,toastTimer;
let pendingDictionaryQuery=''; /* 学习 → 句子: a word clicked there opens the dictionary on it */
/* v1.1.6 (user: coming back to Settings started from scratch): the last section is remembered, also across restarts */
let settingsSection=(()=>{try{return localStorage.getItem('megulit-settings-section')||'';}catch{return '';}})(),settingsProfile='';
const LIBRARY_WALL_KEY='megulit-library-wall',LIBRARY_VIEW_KEY='megulit-library-view';
/* 2026-11-13 three library views: wall (infinite wall), list (simple grid), tracks (the search's multi-track orbit, always on)
   2026-12-14 a fourth, manage (sidebar + shelf + grid, web/library-manage.js), is the new library
   2026-12-15 new library (manage, the default) or the classic one (the three views) is picked in settings: megulit-library-edition new|old;
   2026-12-17 (owner: 学 Playnite 做主题) those two are library themes, 标准 and 原创 (library-themes.js); a theme decides the layout key below.
   the classic view picked with the LEDs stays in the two keys above (library-manage-model.js resolveOldView) */
let previewTheme=null;
const storedValue=key=>localStorage.getItem(key);
const activeLibraryTheme=()=>findLibraryTheme(previewTheme)||savedLibraryTheme(storedValue);
const libraryView=()=>activeLibraryTheme().view(storedValue);
let libraryBusy=false,navigationTicket=0;
/* the library shows a narrowed set (a search word or a filter): the wall gives way to the orbit, the tracks keep only what matches */
const libraryNarrowed=()=>!!search.trim()||libraryFilter.active();let libraryFilters=null;let libraryOnline=null;
const libraryCopy=()=>({zh:{refresh:'刷新库',settings:'库设置',done:'库已刷新',added:n=>'已发现 '+n+' 个新游戏'},en:{refresh:'Refresh library',settings:'Library settings',
 done:'Library refreshed',added:n=>'Found '+n+' new games'},ja:{refresh:'ライブラリを更新',settings:'ライブラリ設定',done:'ライブラリを更新しました',added:n=>n+' 件の新しいゲームを追加'}}[locale]);
function libraryBusyState(busy){libraryBusy=busy;const button=document.querySelector('#refresh-library');if(button){button.disabled=busy;button.setAttribute('aria-busy',
 String(busy));}}
const refreshLibrary=createLibraryRefresh({api:(...args)=>api(...args),onBusy:libraryBusyState,onUpdated:next=>{const kept=openGameUnchanged(model,next);model=next;if(route==='library')renderGames({keepGame:kept});else if(route==='home')home();
 }});

let locale='zh',text=messages.zh;
let homeImageDimensions=null,backgroundPreview=null,backgroundEdits={},currentBackgroundSrc='',backgroundRequest=0,backgroundEditRequest=0;
/* The picture controls' values that are not saved yet live beside the model: a library refresh replaces the model with the saved
   values, and used to take the preview back to them while the user was still adjusting. */
function backgroundNow(){const now={...model.background,crop:{...model.background?.crop}};for(const[key,value]of Object.entries(backgroundEdits)){
 if(key.startsWith('crop.'))now.crop[key.slice(5)]=value;else now[key]=value;}return now;}
function backgroundSaved(){const saved=model.background||{};for(const[key,value]of Object.entries(backgroundEdits)){
 if(String(key.startsWith('crop.')?saved.crop?.[key.slice(5)]:saved[key])===String(value))delete backgroundEdits[key];}}
function placeBackground(){const layer=document.querySelector('.app-backdrop');if(!layer||!homeImageDimensions)return;const background=backgroundNow(),crop=backgroundPreview?.crop||background.crop,
 g=backgroundGeometry(homeImageDimensions,crop,{width:innerWidth,height:innerHeight},background.blur||0);layer.style.setProperty('--home-image-position',
 `${g.ox}px ${g.oy}px`);layer.style.setProperty('--home-image-size',`${Math.ceil(g.dw)}px ${Math.ceil(g.dh)}px`);}
/* v1.1.0: with no picture of the user's own, the bundled default follows the light/dark theme */
const defaultBackground=()=>document.documentElement.dataset.theme==='light'?'assets/default-background-light.webp':'assets/default-background-dark.webp';let backgroundIsDefault=false;
 const themeBackground=()=>{if(backgroundIsDefault)applyBackground('');};
/* E274 (user: some pictures would not become the background): a picture over ~1.5 MB becomes a data: URL over 2 MB,
   which CSS url() refuses (the crop window's <img> still showed it). Hand CSS a blob: URL of the same bytes instead. */
let cssBlob={src:'',url:''};
function cssImage(src){if(typeof src!=='string'||!src.startsWith('data:')||src.length<1500000)return src;if(cssBlob.src===src)return cssBlob.url;
 const comma=src.indexOf(','),mime=(src.slice(5,comma).split(';')[0])||'image/jpeg',bin=atob(src.slice(comma+1)),bytes=new Uint8Array(bin.length);for(let i=0;i<bin.length;
  i++)bytes[i]=bin.charCodeAt(i);
 const url=URL.createObjectURL(new Blob([bytes],{type:mime})),old=cssBlob.url;cssBlob={src,url};if(old)setTimeout(()=>URL.revokeObjectURL(old),10000);return url;
  }
async function applyBackground(image){const revision=++backgroundRequest;backgroundIsDefault=!image&&!backgroundPreview&&!!model.preferences.homeBackground;if(backgroundIsDefault)image=defaultBackground();
 if(!model.preferences.homeBackground&&!backgroundPreview)image='';const layer=document.querySelector('.app-backdrop');if(!layer)return false;if(!image){layer.style.setProperty('--home-image',
 'none');homeImageDimensions=null;if(!backgroundPreview)currentBackgroundSrc='';return true;}try{const img=new Image();await new Promise((resolve,reject)=>{img.onload=resolve;
 img.onerror=reject;img.src=image;});if(revision!==backgroundRequest||!layer.isConnected)return false;layer.style.setProperty('--home-image',`url("${cssImage(image)}")`);
 homeImageDimensions=[img.naturalWidth,img.naturalHeight];if(!backgroundPreview)currentBackgroundSrc=image;placeBackground();return true;}catch{return false;}}

addEventListener('resize',placeBackground);
addEventListener('megulit-background-preview',event=>{Object.assign(backgroundEdits,event.detail);setAppearance();});
async function editHomeBackground(path=null){
 const ticket=++backgroundEditRequest;
 try{
  const previousImage=currentBackgroundSrc;
  // Reopen the very image painted behind the editor; never replace it with a legacy fallback.
  const src=path?await api('asset_preview',{path}):currentBackgroundSrc||await api('background');
  if(ticket!==backgroundEditRequest)return;
  if(!src){toast({zh:'请先选择背景图片',en:'Choose a background image first',ja:'先に背景画像を選択してください'}[locale]);return;}
  openBackgroundCrop({src,crop:path?{x:50,y:50,zoom:1}:backgroundNow().crop,blur:backgroundNow().blur||0,locale,
   onPreview:value=>{backgroundPreview=value;applyBackground(value?.src||previousImage);},
   onCommit:async crop=>{try{
    // Use the exact result of the save rather than racing a second background read.
    const saved=path?await api('asset_set',{slot:'home',path}):null,committedSrc=saved?.src||src;
    await api('settings_save',{scope:'background',values:{'crop.x':crop.x,'crop.y':crop.y,'crop.zoom':crop.zoom}});
    await api('save_preferences',{values:{homeBackground:true}});
    const ui=await api('ui_state');restoreState(ui,localStorage);
    model=await api('home');backgroundPreview=null;for(const key of Object.keys(backgroundEdits))if(key.startsWith('crop.'))delete backgroundEdits[key];setAppearance();
    // The image was already decoded in the crop preview and persisted above.
    // A superseded paint is not a failed save and must not strand the crop dialog.
    if(ticket!==backgroundEditRequest)return;
    currentBackgroundSrc=committedSrc;
    await applyBackground(committedSrc);
    const main=document.querySelector('#main');if(main)delete main.__settingsData;
    renderRoute();toast(text.saved);
   }catch(error){toast(errorMessage(error));throw error;}}
  });
 }catch(error){toast(errorMessage(error));}
}

addEventListener('megulit-open-home-crop',()=>editHomeBackground());
/* 设置 → 复习 opens 学习 → 复习 (web/settings-previews.js) */
addEventListener('megulit-open-route',event=>{const {route,tab}=event.detail||{};if(route==='learning')navigate('learning',tab==='review'?'review':'');});
addEventListener('megulit-pick-home-picture',async()=>{try{const path=await invoke('pick_image');if(path)editHomeBackground(path);}catch(error){toast(errorMessage(error));
 }});
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const invoke=(command,args={})=>{
  if(window.__MEGULIT_TEST_TRANSPORT__)return window.__MEGULIT_TEST_TRANSPORT__(command,args);
  const native=window.__TAURI_INTERNALS__?.invoke;
  if(!native)return Promise.reject(Error('DESKTOP_REQUIRED'));
  return native(command,args);
};
import {launchCopy,launchReason} from './launch-feedback.js';
import {pageNav} from './page-nav.js';
import {stageFor,applyVeil,veilSettingsHTML,veilPrefsFromForm,bindVeilSettings,veilOf} from './page-veils.js';
import {mountAppearancePreview} from './appearance-preview.js';
import {installExampleRuby,exAttr} from './example-ruby.js';
if(typeof document!=='undefined' && typeof ResizeObserver==='function') smoothImages(document);
const quickActions=new Set(['settings_get','vocabulary','learning_languages','unknown_words','home','preferences','ui_state','history','dialogue','sentences','word_trash','statistics',
 'game_detail','study_words','reader_status']);
/* E459: the learning pages' heavier reads get a longer limit, so a page never waits on them for good */
const slowReads=new Set(['reading_insights','grammar_report','grammar_form_lines','grammar_bluebook','learning_rewards','xp_state','xp_growth','xp_works','xp_sessions','learning_level','learning_goal','learning_activity','sentences_page']);
let appliedUiZoom=1;
/* the limit is for what the page says, not for the request: that one goes on, and error.late is its answer (game-detail.js) */
/* a folder, file or page that Windows did not open (core/explorer.cjs) is said here, for every button: some of them ignore their error.
   A start says it in its own window.
   After the caller's own handling, so its shorter message does not cover this one */
const sayOpenFailed=error=>{if(['OPEN_FAILED','STEAM_MISSING'].includes(typeof error==='string'?error:error?.message))setTimeout(()=>toast(errorMessage(error)));};
const api=(action,params={})=>{const request=invoke('service',{request:{action,...params}});if(action!=='launch')Promise.resolve(request).catch(sayOpenFailed);if(!quickActions.has(action)&&!slowReads.has(action))return request;
 let timer;return Promise.race([request,new Promise((resolve,reject)=>{timer=setTimeout(()=>reject(Object.assign(Error('SERVICE_TIMEOUT'),{late:request})),slowReads.has(action)?40000:12000);
 })]).finally(()=>clearTimeout(timer));};
/* furigana on every example line from the user's own reading (example-ruby.js) */
try{installExampleRuby({api});}catch{}
/* 2026-12-12 经验: every level bar's 成长 button opens the 成长 tab; the class-change button of the level-up moment opens the profile */
const xpSpot=el=>{const r=el?.getBoundingClientRect?.();return r?{getBoundingClientRect:()=>r}:null;};
document.addEventListener('click',event=>{if(event.target.closest?.('[data-xp-growth]'))navigate('learning','growth');});document.addEventListener('keydown',event=>{if((event.key==='Enter'||event.key===' ')&&event.target.matches?.('[data-xp-growth][role=link]')){event.preventDefault();navigate('learning','growth');}});
/* 2026-12-16 学习 › 成长 is now the growth section of your own 个人主页: every old link (the home page's Lv, a level-up
   card, a remembered tab or a history entry) goes there; the page scrolls to the section once it is drawn */
let profileFocus='';
const number=value=>new Intl.NumberFormat(locales[locale]).format(value||0);
const cover=(game,cls='cover')=>game.cover?`<img class="${cls}" src="${esc(game.cover)}" alt="" loading="lazy">`:`<div class="${cls} hero-placeholder">${icon('game')}<span class="ph-title" lang="ja">${esc(String(game.title||'').replace(/^(\s*\[[^\]]*\])+\s*/,''))}</span></div>`;
function relativeTime(timestamp){
  if(!timestamp)return text.neverPlayed;
  const date=new Date(timestamp*1000),today=new Date();today.setHours(0,0,0,0);
  const time=date.toLocaleTimeString(locales[locale],{hour:'2-digit',minute:'2-digit'});
  if(date>=today)return `${text.today} ${time}`;
  const yesterday=new Date(today);yesterday.setDate(yesterday.getDate()-1);
  if(date>=yesterday)return `${text.yesterday} ${time}`;
  return date.toLocaleDateString(locales[locale],{year:'numeric',month:'short',day:'numeric'});
}
const datetime=timestamp=>timestamp?new Date(timestamp*1000).toLocaleString(locales[locale],{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}):text.unknownTime;
function duration(seconds){seconds=Math.max(0,Math.round(seconds||0));/* short sessions (79 s) used to floor to 1 min / 0 min */if(seconds<60)return `${seconds} ${({zh:"秒",ja:"秒",en:"s"})[locale]||"s"}`;const min=Math.round(seconds/60);return min>=60?`${Math.floor(min/60)} ${text.hours} ${min%60} ${text.minutes}`:`${min} ${text.minutes}`;
 }
/* 2026-11-27 texts are written with the default keys (Alt+T…); shown with the ones chosen in 热键 (web/hotkeys.js) */
const hk=t=>window.MeguHotkeys?window.MeguHotkeys.localize(t):t;
function toast(message){clearTimeout(toastTimer);const element=document.querySelector('#toast');element.textContent=hk(message);element.classList.add('visible');toastTimer=setTimeout(()=>element.classList.remove('visible'),
 4600);}
/* the top bar 教程 used to open on the chapter of the page shown; the tutorial center (web/tutorial-center.js) now lists every topic and
   each page has its own 「?」 and first-visit question (web/tutorial-help.js) */
function errorMessage(error){const code=typeof error==='string'?error:error?.message;return ({LOCALE_EMULATOR_REQUIRED:({zh:'日文转区组件（Locale Emulator）没能装好：再点一次启动会自动重新安装；仍不行请把 logs\\locale-emulator.log 发给作者',
 en:'Locale Emulator could not be set up: press Start again to retry the automatic install; if it still fails, send logs\\locale-emulator.log',ja:'Locale Emulator を準備できませんでした。もう一度起動すると自動で再インストールします'}[locale]),
 LOCALE_EMULATOR_DOWNLOAD_FAILED:({zh:'日文转区组件（Locale Emulator）下载失败：检查网络后再点一次启动，会自动重试（含国内镜像）',en:'Locale Emulator could not be downloaded: check your connection and press Start again',
 ja:'Locale Emulator をダウンロードできませんでした。接続を確認してもう一度起動してください'}[locale]),LE_X86_ONLY:({zh:'Locale Emulator 仅支持 32 位程序，请关闭此游戏的日语环境选项',en:'Locale Emulator supports 32-bit programs only',
 ja:'Locale Emulator は32ビット専用です'}[locale]),INVALID_IMAGE:({zh:'无法读取图片，请重新选择 PNG、JPG、WebP、GIF 或 BMP 图片',en:'Cannot read this image. Choose a PNG, JPG, WebP, GIF or BMP file',
 ja:'画像を読み込めません。PNG・JPG・WebP・GIF・BMP を選び直してください'}[locale]),EXECUTABLE_MISSING:text.missingExe,STEAM_MISSING:launchReason(code,locale),OPEN_FAILED:({zh:'没能打开：Windows 资源管理器没有响应。在任务管理器里重新启动「Windows 资源管理器」，再点一次试试',en:'Could not open it: Windows Explorer did not respond. Restart Windows Explorer in Task Manager, then try again',
 ja:'開けませんでした。エクスプローラーが応答していません。タスク マネージャーで「エクスプローラー」を再起動してから、もう一度お試しください'}[locale]),LOCALE_ADAPTER_PENDING:text.localePending,GAME_WINDOW_NOT_READY:({
 zh:"未确认稳定的游戏窗口，主页已保留，请检查游戏启动方式或单独运行游戏",en:"No stable game window was confirmed. Home remains open; check the launch mode or run the game directly",ja:"安定したゲームウィンドウを確認できません。ホームは開いたままです。起動設定を確認してください"}[locale]),
 GAME_LAUNCH_FAILED:text.startFailed,INVALID_EXECUTABLE:text.invalidExe,TEST_COPY_NOT_ADDED:({zh:'这是开发用的测试副本，正式版不收进库，请选游戏本身的 exe',en:'This is a test copy made for development. The released app does not add it to the library; choose the game\'s own exe',ja:'開発用のテストコピーのため、正式版ではライブラリに追加しません。ゲーム本体の exe を選んでください'}[locale]),INVALID_VNDB_ID:({zh:'VNDB 编号格式不对，例如 v12345 或 https://vndb.org/v12345',en:'Enter a VNDB ID such as v12345 or https://vndb.org/v12345',
 ja:'VNDB の ID は v12345 や https://vndb.org/v12345 の形で入力してください'}[locale]),INVALID_TITLE:text.invalidTitle,READER_HOTKEY_IN_USE:({zh:'游戏已启动，但 Alt+T 被其他程序占用，请关闭其他 MeguLit 实例后重新打开',
 en:'Game launched, but Alt+T is already in use. Close other MeguLit instances and reopen',ja:'ゲームは起動しましたが Alt+T は使用中です。ほかの MeguLit を閉じて開き直してください'}[locale]),READER_START_TIMEOUT:({
 zh:'游戏已启动，但游戏内功能未就绪，请重新打开 MeguLit 后再试',en:'Game launched, but the in-game bridge is not ready. Reopen MeguLit and retry',ja:'ゲームは起動しましたが、ゲーム内機能の準備ができていません。MeguLit を開き直してください'}[locale]),
 LEGACY_TRASH_ADAPTER_PENDING:text.serviceFailed})[code]||(text.serviceFailed+(/^[A-Z_]+$/.test(code)?` (${code})`:''));}
document.addEventListener('focusin',e=>{const t=e.target;if(t?.matches?.('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]),textarea')&&!t.hasAttribute('autocomplete'))t.setAttribute('autocomplete',
 'off');});
function setAppearance(preferences=model.preferences){
  locale=['zh','ja','en'].includes(preferences.language)?preferences.language:'zh';text=messages[locale];
  torchMonument?.invalidateTorchMonument(locale);
  document.documentElement.lang=locales[locale];
  {const theme=preferences.themeMode||'dark',was=document.documentElement.dataset.theme;document.documentElement.dataset.theme=theme;if(was&&was!==theme&&typeof themeBackground==='function')themeBackground();
   }
  document.documentElement.style.setProperty('--g-bar',/^#[0-9a-f]{6}$/i.test(preferences.barColor||'')?preferences.barColor:'#1a1110');
  document.documentElement.dataset.glow=preferences.glow===false?'off':'on';
   /* 设置 → 界面尺寸（11-30 店主：像 MC 的 UI 尺寸，整个界面一起缩放）：主窗口整页缩放，存储键仍是 homeFontScale */
   {const zoom=Number(preferences.homeFontScale)||1;if(zoom!==appliedUiZoom){appliedUiZoom=zoom;invoke('set_ui_zoom',{zoom}).catch(()=>{});}}
   document.documentElement.style.setProperty('--glow-speed',Number(preferences.glowSpeed)||1);
  document.documentElement.style.setProperty('--accent',preferences.accent);
  const rootStyle=document.documentElement.style,accent=preferences.accent||'#ad1539';
  for(const [key,fallback]of Object.entries({'--e-red':'#c8303c','--e-red-btn':'#b72a36','--g-wine':'#9e1b32','--g-wine-hi':'#c02a43','--g-wine-deep':'#5e0f1d'}))rootStyle.setProperty(key,
   accent==='#ad1539'?fallback:accent);
  /* Decorative gold (thin rules, diamonds, open headings). Empty keeps the theme's own gold; the highlight is a lighter shade of it. */
  {const gold=/^#[0-9a-f]{6}$/i.test(preferences.goldColor||'')?preferences.goldColor:'';
   if(gold){rootStyle.setProperty('--gold-accent',gold);rootStyle.setProperty('--g-gold',gold);rootStyle.setProperty('--gold-hi',`color-mix(in srgb,${gold} 50%,#fff)`);
    }
   else for(const key of ['--gold-accent','--g-gold','--gold-hi'])rootStyle.removeProperty(key);}
  const chosenFont=String(preferences.fontFamily||'').replace(/["\\;{}]/g,'');
  for(const key of ['--g-zh','--g-serif','--g-serif-ja']){if(chosenFont)rootStyle.setProperty(key,'"'+chosenFont+'",sans-serif');else rootStyle.removeProperty(key);
   }

  const value=preferences.accent?.slice(1)||'ad1539';const rgb=[0,2,4].map(i=>parseInt(value.slice(i,i+2),16));
  document.documentElement.style.setProperty('--accent-light',`rgb(${rgb.map(c=>Math.round(c+(255-c)*.54)).join(',')})`);
  if(preferences.fontFamily)document.documentElement.style.fontFamily=`"${preferences.fontFamily.replace(/["\\]/g,'')}","Segoe UI","Yu Gothic UI","Microsoft YaHei UI",sans-serif`;
  else document.documentElement.style.removeProperty('font-family');
  document.documentElement.style.setProperty('--background-dim',preferences.backgroundDim??.78);if(typeof applyVeil==='function')applyVeil(preferences);
  const bg=backgroundNow(),clamp=(value,min,max,fallback)=>Number.isFinite(Number(value))?Math.max(min,Math.min(max,Number(value))):fallback;
  document.documentElement.style.setProperty('--background-blur',clamp(bg.blur,0,40,0)+'px');
  document.documentElement.style.setProperty('--background-saturation',clamp(bg.saturate,0,200,100)+'%');
  if(Object.hasOwn(bg,'dim'))document.documentElement.style.setProperty('--background-dim',clamp(bg.dim,0,100,35)/100);
  document.documentElement.style.setProperty('--home-glass-blur',clamp(bg.glassBlur,0,40,14)+'px');
  document.documentElement.style.setProperty('--home-glass-alpha',clamp(bg.glassAlpha,0,100,55)+'%');
  {const glassColor=/^#[0-9a-f]{6}$/i.test(preferences.glassColor||'')?preferences.glassColor:'';document.documentElement.classList.toggle('custom-glass',!!glassColor);
   if(glassColor)rootStyle.setProperty('--glass-tint',glassColor);else rootStyle.removeProperty('--glass-tint');}
  document.documentElement.classList.toggle('home-glass',bg.glass!==false); /* v1.1.5: same default as Settings (on), so the switch and the screen agree */
  const reading=model.historyAppearance||{};const font=String(reading.history_font_family||'Yu Gothic').replace(/["\\;{}]/g,'');
  document.documentElement.style.setProperty('--history-font-family','"'+font+'","Yu Gothic","Microsoft YaHei",sans-serif');
  document.documentElement.style.setProperty('--history-font-size',clamp(reading.history_font_size,12,32,16)+'px');
  document.documentElement.style.setProperty('--history-line-height',clamp(reading.history_line_height,1.3,2.6,1.9));
  placeBackground();
}
/* Reader start failures (user, 2026-11-08: players only saw 「游戏内功能未就绪」 and could not tell why): say which cause it is and what to do, with the code visible. */
const READER_HINTS={
 READER_NATIVE_MISSING:{zh:'MeguLit 的游戏组件不见了，多半被杀毒软件隔离：从隔离区恢复，并把 MeguLit 文件夹加入信任后重开',en:'MeguLit game components are missing, most likely quarantined by antivirus: restore them and trust the MeguLit folder, then reopen',
  ja:'ゲーム用コンポーネントが見つかりません。ウイルス対策ソフトの隔離を解除し、MeguLit フォルダーを除外に追加して再起動してください'},
 READER_NATIVE_EXITED:{zh:'游戏组件启动后被关闭，多半是杀毒软件拦截：把 MeguLit 文件夹加入信任后点「重新连接」',en:'The game component was stopped right after starting, usually by antivirus: trust the MeguLit folder and press Reconnect',
  ja:'ゲーム用コンポーネントが停止されました。ウイルス対策ソフトで MeguLit フォルダーを除外して「再接続」を押してください'},
 READER_HOTKEY_IN_USE:{zh:'Alt+T 快捷键暂时被别的程序占着，MeguLit 会自动关掉多开的旧 MeguLit 并每隔 2 秒重试，通常几秒内就好；一直不好的话，重启电脑后只打开一个 MeguLit',en:'Alt+T is held by another program for now. MeguLit closes any older MeguLit left running and retries every 2 s, usually fixed in seconds; if it stays, restart the PC and open only one MeguLit',
  ja:'Alt+T が他のアプリか 2 つ目の MeguLit に使われています。閉じてから「再接続」を押してください'},
 SERVICE_FAILED:{zh:'游戏连接服务启动失败，点「重新连接」重试',en:'The game connection service failed to start. Press Reconnect to retry',ja:'ゲーム接続サービスの起動に失敗しました。「再接続」を押してください'},
 OTHER:{zh:'游戏组件没有连上，点「重新连接」重试',en:'The game component did not connect. Press Reconnect to retry',ja:'ゲーム用コンポーネントに接続できませんでした。「再接続」を押してください'},
 READER_START_TIMEOUT:{zh:'游戏组件启动太慢（第一次启动或电脑较忙时常见）：稍等后点「重新连接」',en:'The game component is slow to start (common on first launch): wait a moment and press Reconnect',
  ja:'ゲーム用コンポーネントの起動が遅れています。少し待ってから「再接続」を押してください'}};
let readerFailures=0,readerError='',readerDismissed='';
/* 2026-12-04 (user: the notice covered the home totals, the bookshelf book page and the bookshelf): the state is kept for every
   page and shows only where in-game features are used (游戏库, a game's page, a series), and can be dismissed until the state changes.
   2026-12-17 (user: 这个组件缺失的时候太占位置了): no longer a strip over the page: a small amber pill in the title bar next to
   学习模式 (web/reader-notice.css); it opens a glass popover with the reason, the code, 重新连接 and, after two failures, 复制诊断信息 */
const READER_NOTICE_ROUTES=new Set(['library','game','series']);
function placeReaderNotice(){const panel=document.querySelector('#reader-notice');if(!panel)return;panel.hidden=!readerError||readerError===readerDismissed||!READER_NOTICE_ROUTES.has(route);
 if(panel.hidden){const pop=panel.querySelector('.reader-notice-pop');if(pop?.matches(':popover-open'))pop.hidePopover();}}
/* the popover sits in the top layer: under the pill, its right edge on the pill's, kept inside the window */
function placeReaderPopover(){const panel=document.querySelector('#reader-notice'),pop=panel?.querySelector('.reader-notice-pop');if(!pop?.matches(':popover-open'))return;
 const r=panel.querySelector('.reader-notice-pill').getBoundingClientRect(),w=pop.offsetWidth;pop.style.top=Math.round(r.bottom+8)+'px';pop.style.left=Math.round(Math.max(8,Math.min(r.right-w,innerWidth-w-8)))+'px';}
/* 启动游戏 failed because the reader is not up: the toast says so, the pill shows again (even if it was dismissed) and glows once */
function flashReaderNotice(code){if(/^READER_/.test(code||'')&&!readerError)readerNotice(code);if(!readerError)return;readerDismissed='';placeReaderNotice();
 const pill=document.querySelector('#reader-notice .reader-notice-pill');if(!pill)return;pill.classList.remove('is-flash');void pill.offsetWidth;pill.classList.add('is-flash');}
function readerNotice(error){const panel=document.querySelector('#reader-notice');if(!panel)return;readerError=error?String(error):'';if(!error){readerFailures=0;readerDismissed='';placeReaderNotice();return;}placeReaderNotice();
 const text=String(error),code=(text.match(/READER_[A-Z_]+/)||[''])[0],label={zh:'游戏内功能未就绪',en:'In-game features not ready',ja:'ゲーム内機能が未準備'}[locale];
 const pill=panel.querySelector('.reader-notice-pill');panel.querySelector('.reader-notice-title').textContent=label;pill.setAttribute('aria-label',label);pill.title=text;panel.querySelector('[data-reader-retry]').disabled=false;
 const detail=panel.querySelector('.reader-notice-detail');
 /* 2026-11-15 (user: 优化一下这里的排版): a bare SERVICE_FAILED was shown as the message; codes other than READER_* now read as a sentence and stay in the tooltip and the diagnostics */
 detail.textContent=hk(code?((READER_HINTS[code]||{})[locale]||text)+' ('+code+')':(READER_HINTS[/SERVICE_FAILED/.test(text)?'SERVICE_FAILED':'OTHER'][locale]));
 let copy=panel.querySelector('[data-reader-diagnostics]');
 if(readerFailures>=2&&!copy){copy=document.createElement('button');copy.type='button';copy.dataset.readerDiagnostics='';copy.textContent={zh:'复制诊断信息',en:'Copy diagnostics',
  ja:'診断情報をコピー'}[locale];copy.onclick=async()=>{const status=await api('reader_status').catch(e=>({error:String(e)}));const info=['MeguLit '+(document.querySelector('[data-app-version]')?.textContent||''),
  'error: '+text,'status: '+JSON.stringify(status),'logs: MeguLit/logs/reader-startup.log, MeguLit/logs/reader-native.log'].join('\n');try{await navigator.clipboard.writeText(info);
  copy.textContent={zh:'已复制，可粘贴到反馈里',en:'Copied',ja:'コピーしました'}[locale];}catch{}};panel.querySelector('.reader-notice-actions').prepend(copy);}
 placeReaderPopover();
}
let readerWaits=0;
async function waitReader(){let state;const deadline=Date.now()+(readerWaits++?20000:45000);do{state=await api('reader_status');if(state.libraryOnly)return state;if(state.error)throw Error(state.error);
 if(state.ready){readerNotice('');return state;}await new Promise(resolve=>setTimeout(resolve,120));}while(Date.now()<deadline);throw Error('READER_START_TIMEOUT');
 }
async function retryReader(button){button.disabled=true;try{await invoke('reader_restart');await waitReader();}catch(error){readerFailures++;readerNotice(error.message||error);
 }finally{button.disabled=false;}}
let learningChanges=0;
async function changeLearningMode(enabled){
 /* only a game that is really starting holds the switch; the launch picker is modal and, once closed, its choice ends a task
    later (the close event), so a press in that gap must still count (2026-12-16) */
 if(gameStarting)return;
 try{
  if(route==='settings')await flushSettings();
  /* the press also brings the window to the front, and the home refresh that follows (refreshFocusedHome) replaces `model` meanwhile:
     the confirmed state goes to the model that is there when the answer comes, and an older refresh cannot take it back */
  const confirmed=await api('learning_mode',{enabled});learningChanges++;model.launchDefaults=confirmed;
  showLearningMode(confirmed,locale);
  readerNotice('');
  if(enabled)standbyPlayReader({api,invoke,wait:waitReader}).catch(error=>readerNotice(error.message||error));
 }catch(error){
  toast(launchReason(error.message||error,locale)||errorMessage(error));
  try{model=await api('home');showLearningMode(model.launchDefaults,locale);}catch{}
 }
}
let titlebarQQ,stopFeedbackFit;
function shell(){
  titlebarQQ?.stop();stopFeedbackFit?.();
  app.setAttribute('aria-busy','false');
  app.innerHTML=`${["nw","ne","sw","se"].map(c=>`<div class="window-corner corner-${c}" data-resize="${c}" aria-hidden="true"></div>`).join('')}<div class="app-backdrop" aria-hidden="true"></div><div class="app-frame">
    <header class="titlebar"><div class="grimoire-glow" aria-hidden="true"></div>
    <img class="brand-logo" src="assets/megulit-logo.svg" alt="MeguLit" width="3424" height="1452" draggable="false">
    <nav class="nav-history" aria-label="${({zh:'页面历史',ja:'ページ履歴',en:'Page history'})[locale]}"><button type="button" class="nav-step" data-nav-step="-1" disabled aria-label="${({zh:'返回上一页',ja:'前のページへ',en:'Back'})[locale]}" title="${({zh:'返回上一页',ja:'前のページへ',en:'Back'})[locale]} (Alt+←)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 6.5 9 12l5.5 5.5"/></svg></button><button type="button" class="nav-step" data-nav-step="1" disabled aria-label="${({zh:'前往下一页',ja:'次のページへ',en:'Forward'})[locale]}" title="${({zh:'前往下一页',ja:'次のページへ',en:'Forward'})[locale]} (Alt+→)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 6.5 15 12l-5.5 5.5"/></svg></button></nav>
    <span class="tab-ink" aria-hidden="true"></span>${(tabButton=>`<nav class="top-tabs top-tabs-main" aria-label="MeguLit">${['home','library','novel','history','learning'].map(tabButton).join('')}<span class="top-sep" aria-hidden="true"></span>${['leaderboard','daily'].map(tabButton).join('')}</nav>`)(item=>`<button class="top-tab" data-route="${item}" ${route===item?'aria-current="page"':''}>${item==='torch'?({zh:'传火碑',ja:'継火の碑',en:'Monument'})[locale]:item==='daily'?(dailyLabel[locale]||dailyLabel.zh)/* E415 */:item==='tools'?(grimoireWords[locale]||grimoireWords.zh).tools/* E377 */:item==='leaderboard'?(leaderboardLabel[locale]||leaderboardLabel.zh):item==='about'?(aboutLabel[locale]||aboutLabel.zh):text[item]}</button>`)}<div class="bar-tools" id="bar-tools"></div><div class="titlebar-end"><div class="reader-notice" id="reader-notice" hidden role="status"><button type="button" class="reader-notice-pill" popovertarget="reader-notice-pop" aria-haspopup="dialog" aria-expanded="false"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 8v5"/><path d="M12 16h.01"/></svg><span class="reader-notice-title"></span></button><div class="reader-notice-pop" id="reader-notice-pop" popover role="dialog" aria-label="${{zh:'游戏内功能未就绪',en:'In-game features not ready',ja:'ゲーム内機能が未準備'}[locale]}"><p class="reader-notice-detail"></p><div class="reader-notice-actions"><button type="button" data-reader-retry>${{zh:'重新连接',en:'Reconnect',ja:'再接続'}[locale]}</button></div><button type="button" class="reader-notice-close" data-reader-dismiss aria-label="${{zh:'收起',en:'Dismiss',ja:'閉じる'}[locale]}" title="${{zh:'收起',en:'Dismiss',ja:'閉じる'}[locale]}">${icon('close')}</button></div></div><nav class="top-tabs top-tabs-util" aria-label="MeguLit"><button type="button" class="top-tab top-tab-tour" data-top-guide><span>${({zh:'教程',ja:'チュートリアル',en:'Tutorial'})[locale]||'教程'}</span></button>${['tools','settings','about'].map(item=>`<button class="top-tab" data-route="${item}" ${route===item?'aria-current="page"':''}>${item==='daily'?(dailyLabel[locale]||dailyLabel.zh)/* E415 */:item==='tools'?(grimoireWords[locale]||grimoireWords.zh).tools/* E377 */:item==='leaderboard'?(leaderboardLabel[locale]||leaderboardLabel.zh):item==='about'?(aboutLabel[locale]||aboutLabel.zh):text[item]}</button>`).join('')}${topbarFeedbackHTML(locale)}</nav><button type="button" class="top-me" data-top-me aria-label="${({zh:'个人主页',ja:'プロフィール',en:'Profile'})[locale]}" title="${({zh:'个人主页',ja:'プロフィール',en:'Profile'})[locale]}"><span class="leaderboard-avatar is-default" aria-hidden="true"></span><span class="top-me-name">${({zh:'个人主页',ja:'プロフィール',en:'Profile'})[locale]}</span></button><div class="window-actions">${[['minimize','minus'],['maximize','maximize'],['close','close']].map(([action,symbol])=>`<button class="window-action" data-window="${action}" aria-label="${text[action]}" title="${text[action]}">${icon(symbol)}</button>`).join('')}</div></div></header>
    <div class="workspace"><div class="stage-cover" aria-hidden="true" hidden><div class="grimoire-glow" aria-hidden="true"></div><i class="dtv-glyph"></i><span class="stage-marks"><i></i><i></i><i></i><i></i></span></div><main class="main" id="main" tabindex="-1"></main></div></div>`;
  mountLearningMode({host:document.querySelector('.titlebar-end'),state:model.launchDefaults,locale,change:changeLearningMode});
  document.querySelectorAll('[data-window]').forEach(button=>button.addEventListener('click',async()=>{try{if(route==='settings')await flushSettings().catch(()=>{
   });if(button.dataset.window==='close'&&model.preferences.closeAsk!==false){const choice=await closeDialog(locale);if(!choice)return;const values={closeToTray:choice.tray};
   if(choice.remember)values.closeAsk=false;model.preferences=await api('save_preferences',{values});}await invoke('window_action',{action:button.dataset.window});
   }catch(error){toast(errorMessage(error));}}));
  document.querySelectorAll('[data-route]').forEach(button=>button.addEventListener('click',()=>{navigate(button.dataset.route);}));
  syncTopTabs();
  /* 2026-11-27 a small red dot on 教程 until the 新手引导 has been seen once (the reader marks it in ui-state.json) */
  api('ui_state').then(v=>{try{if(JSON.parse(v?.['megulit-onboarding']||'{}').seen!==true)document.querySelector('[data-top-guide]')?.setAttribute('data-new','');}catch{document.querySelector('[data-top-guide]')?.setAttribute('data-new','');}}).catch(()=>{});
  document.querySelector('[data-top-guide]')?.addEventListener('click',()=>{document.querySelector('[data-top-guide]')?.removeAttribute('data-new');api('onboarding_seen').catch(()=>{});openGuide({api,locale,esc,toast,version:VERSION});});
  import('./nsfw.js').then(m=>m.initNsfw({api,locale})).catch(()=>{});
  import('./developer.js').then(m=>m.initLibraryDevelopers({api,locale,esc})).catch(()=>{});
  addEventListener('megulit-covers-changed',async()=>{try{model=await api('home');if(['home','library','series'].includes(route)&&!document.querySelector('dialog[open]'))renderRoute();}catch{}});
  document.querySelector('[data-top-feedback]')?.addEventListener('click',()=>openFeedback({api,locale,esc,toast,version:VERSION}));
  /* 多语言学习 E: a missing study language, its script download and a local model setup are heard once here (web/study-language-source.js) */
  if(!window.__megulitStudySourceListen){window.__megulitStudySourceListen=true;import('./study-language-source.js').then(m=>m.listenStudyLanguage(invoke)).catch(()=>{});}
  if(!window.__megulitCoverExclusive){window.__megulitCoverExclusive=true;import('./cover-exclusive-notice.js').then(m=>m.listenCoverExclusive({invoke,toast,locale:()=>locale})).catch(()=>{});}
  /* 2026-12-12 申请适配: the game page's 还没适配 line and the reader's calibration timeout (service event adaptation-request) open 反馈 → 游戏适配 with the game filled in */
  if(!window.__megulitAdaptListen){window.__megulitAdaptListen=true;addEventListener('megulit-adaptation-request',event=>{const g=event.detail||{};/* from the reader the main window may be hidden behind the game (hide_home): bring it up first, as the reader notice does */if(!document.hasFocus())invoke('window_action',{action:'show_home'}).catch(()=>{});/* 已申请 is remembered only once the request was really sent */openGuide({api,locale,esc,toast,version:VERSION,tab:'game',prefill:g.title||'',onSent:()=>{if(g.gameId)try{const all=JSON.parse(localStorage.getItem('megulit-adapt-requested')||'{}');all[g.gameId]=Date.now();localStorage.setItem('megulit-adapt-requested',JSON.stringify(all));}catch{}}});});
   const cb=window.__TAURI_INTERNALS__?.transformCallback(response=>dispatchEvent(new CustomEvent('megulit-adaptation-request',{detail:response?.payload||{}})));if(cb!==undefined)invoke('plugin:event|listen',{event:'adaptation-request',target:{kind:'Any'},handler:cb}).catch(()=>{});}
  /* 2026-12-12 下载 (approved by the maintainer): one panel for game, Japanese-data and bookshelf downloads. 2026-12-16 no top-bar icon: it opens from the bottom centre (the library status bar, elsewhere a pill while something runs) */
  import('./downloads-panel.js').then(m=>{m.mountDownloadsDock({api,invoke,locale,games:()=>model?.games||[],onFindSource:title=>{search=title;navigate('library');setTimeout(()=>document.querySelector('#game-search')?.dispatchEvent(new Event('input',{bubbles:true})),0);},onLaunch:id=>startGame(id),onOpenGame:id=>{gameOrigin='library';selectedGameId=id;gameTab='';navigate('game');},onOpenBook:id=>id?openBookPage(id):navigate('novel','')});}).catch(()=>{});
  if(model.preferences.homeBackground)api('background').then(image=>{if(!backgroundPreview)applyBackground(image);}).catch(()=>{});
  {const panel=document.querySelector('#reader-notice'),pop=panel.querySelector('.reader-notice-pop');
   /* next to 学习模式; a press on the pill or in the popover never starts a window drag */
   document.querySelector('.titlebar-end .learning-mode')?.before(panel);panel.onmousedown=panel.ondblclick=event=>event.stopPropagation();
   pop.addEventListener('toggle',event=>{panel.querySelector('.reader-notice-pill').setAttribute('aria-expanded',String(event.newState==='open'));placeReaderPopover();});
   bindGlobalOnce('reader-popover-resize',()=>addEventListener('resize',()=>placeReaderPopover()));
   panel.querySelector('.reader-notice-pill').addEventListener('animationend',event=>event.currentTarget.classList.remove('is-flash'));
   panel.querySelector('[data-reader-retry]').onclick=event=>retryReader(event.currentTarget);
   panel.querySelector('[data-reader-dismiss]').onclick=()=>{readerDismissed=readerError;placeReaderNotice();};}
  titlebarQQ=mountTitlebarQQ(document.querySelector('.titlebar-end .learning-mode'),{api,locale,esc,toast});
  stopFeedbackFit=fitTopbarFeedback(document.querySelector('.titlebar'),locale);
  /* shell() runs again on a language change and leaves an empty strip: an error that is still open is written again, in the new language */
  if(readerError)readerNotice(readerError);
  /* E273 (user: the close button did nothing when maximized): the invisible top-right resize corner sat over the close
     button and swallowed the click, and resizing is a no-op while maximized. Hide the corners while maximized. */
  {const mark=()=>document.documentElement.classList.toggle('is-maximized',outerWidth>=screen.availWidth-2&&outerHeight>=screen.availHeight-2);mark();bindGlobalOnce('resize',()=>addEventListener('resize',
   mark));}
  document.querySelectorAll('[data-resize]').forEach(handle=>handle.addEventListener('mousedown',event=>{if(event.button!==0)return;event.preventDefault();event.stopPropagation();
   invoke('window_action',{action:'resize_'+handle.dataset.resize}).catch(error=>toast(errorMessage(error)));}));
  {const logo=document.querySelector('.titlebar .brand-logo'),hist=document.querySelector('.titlebar .nav-history');if(logo&&hist)logo.after(hist);}
  import('./titlebar-menu.js').then(m=>m.mountTitlebarMenu({locale,openProfile:()=>openProfile(),openSettings:section=>{settingsSection=section;settingsProfile='';navigate('settings');}})).catch(()=>{});
  bindTopProfile();
  bindDrag();
  moveTabInk();
  document.querySelectorAll('[data-nav-step]').forEach(button=>button.addEventListener('click',()=>stepNavigation(Number(button.dataset.navStep))));updateNavButtons();
  // Mouse side buttons and Alt+arrows step through the same history.
  bindGlobalOnce('history-keys',()=>{addEventListener('mouseup',event=>{if(event.button===3||event.button===4){event.preventDefault();stepNavigation(event.button===3?-1:1);}});
  addEventListener('keydown',event=>{if(event.altKey&&!event.ctrlKey&&(event.key==='ArrowLeft'||event.key==='ArrowRight')&&!event.target.closest?.('input,textarea,select,[contenteditable]')){
   event.preventDefault();stepNavigation(event.key==='ArrowLeft'?-1:1);}});});
}
/* shell() runs again on every language change: window/document listeners must be added only once or back/forward steps twice */
const boundGlobals=new Set();function bindGlobalOnce(key,bind){if(boundGlobals.has(key))return;boundGlobals.add(key);bind();}
function bindDrag(){
 const drag=event=>{if(event.button!==0||event.detail>1||event.target.closest('button,input,select,textarea,a,summary'))return;event.preventDefault();window.__TAURI_INTERNALS__?.invoke('plugin:window|start_dragging',
  {label:'main'}).catch(error=>toast(errorMessage(error)));};
 const titlebar=document.querySelector('.titlebar');titlebar.addEventListener('mousedown',drag);titlebar.addEventListener('dblclick',event=>{if(!event.target.closest('button'))invoke('window_action',
  {action:'maximize'}).catch(error=>toast(errorMessage(error)));});
 document.querySelector('.app-frame').addEventListener('mousedown',event=>{if(event.target.matches('.app-frame,.workspace,.main'))drag(event);});
 /* 2026-11-12 (user: the start notice stopped the whole window from moving or resizing) a modal dialog makes the rest of the page inert and its backdrop takes every press: over a resize handle the window still resizes, over a title-bar button that button still works, anywhere else on the title bar the window still moves. Every dialog, not only the notice. */
 bindGlobalOnce('dialog-backdrop',()=>document.addEventListener('mousedown',event=>{const d=event.target;if(!(d instanceof HTMLDialogElement)||!d.open||event.button!==0)return;const x=event.clientX,
  y=event.clientY,r=d.getBoundingClientRect();if(x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom)return;const inside=q=>q.width>0&&x>=q.left&&x<=q.right&&y>=q.top&&y<=q.bottom;
  for(const h of document.querySelectorAll('[data-resize]'))if(inside(h.getBoundingClientRect())){event.preventDefault();event.stopPropagation();invoke('window_action',
   {action:'resize_'+h.dataset.resize}).catch(()=>{});return;}
  const bar=document.querySelector('.titlebar');if(!bar||!inside(bar.getBoundingClientRect()))return;event.preventDefault();event.stopPropagation();
  const button=[...bar.querySelectorAll('button')].find(b=>inside(b.getBoundingClientRect()));if(button){button.click();return;}
  window.__TAURI_INTERNALS__?.invoke('plugin:window|start_dragging',{label:'main'}).catch(()=>{});},true));
}

function empty(label,symbol='library',sub=''){const kind={[text.emptyWords]:'words',[text.emptySentences]:'sentences',[text.emptyTrash]:'trash',[text.emptyHistory]:'history',
 [text.emptyDialogue]:'history'}[label];if(kind==='history')return historyEmpty({locale,esc,games:model.games||[],mode:label===text.emptyHistory?'sessions':'dialogue'});if(kind==='sentences')return sentencesEmpty({locale,esc,games:model.games||[]});if(kind==='trash')return trashEmpty({locale,esc});if(label===text.reviewDone)return reviewRest({locale,esc,local:true,reviewed:Number(sub)||0});if(kind)return blankPage(kind);return `<div class="empty-state">${icon(symbol)}<h2>${esc(label)}</h2>${sub?`<p>${esc(sub)}</p>`:''}</div>`;
 }
/* v1.0.5 空状态：说明这里会出现什么、怎么让它出现，并给出可以直接点的入口 */
const BLANK={
 zh:{sentences:['句','句子','还没有收藏句子','在游戏里读到喜欢、想记住的台词，收藏下来，会连同作品名、时间和译文一起留在这里，也能做成 Anki 卡片',[['启动游戏','从库打开一部作品'],['在游戏里拖动选取一段文字','用鼠标拖过台词里的几个字'],['点弹窗里的「收藏句子」',
  '整句原文和译文会存到这里；再点一次取消。任何一次加 Anki 也会自动留下所在的句子']],[['library','去库']]],
  words:['詞','单词','生词本还是空的','在游戏里点一下不认识的词，在查词卡片上收录，它就会带着读音、释义和出处例句来到这里',[['点一下生词','阅读层里直接点'],['拖一段短语','可以查整句里的搭配'],['收录','之后可以同步到 Anki']],[['library','去库'],['kana',
   '先学五十音']]],
  trash:['屑','回收站','回收站是空的','从生词本删掉的词会先放在这里，不会马上消失。点「恢复」就能放回去，连同例句和掌握程度',[],[['words','← 回到单词本',1]]],
  history:['頁','历史','还没有阅读记录','从库里开始阅读，阅读时长和可用的原文、译文会自动记在这里',[['选一部作品','库里点封面'],['启动游戏','阅读层会自动接上'],['开始读','记录自动生成']],[['library','去库']]]},
 ja:{sentences:['句','文','保存した文はまだありません','気に入った台詞を保存すると、作品名・日時・訳文と一緒にここに残り、Anki カードにもできます',[['ゲームを起動','ライブラリから作品を開く'],['ゲーム内で文字をドラッグして選択','台詞の一部をマウスでなぞる'],['ポップアップの「文を保存」を押す',
  '文全体と訳文がここに入り、もう一度押すと解除。Anki に追加した語の文も自動で残ります']],[['library','ライブラリへ']]],
  words:['詞','単語','単語帳はまだ空です','ゲーム中にわからない語をクリックし、辞書カードで登録すると、読み・意味・出典の例文と一緒にここに入ります',[['語をクリック','読書レイヤーで直接'],['フレーズをドラッグ','組み合わせも調べられます'],['登録','Anki にも同期できます']],
   [['library','ライブラリへ'],['kana','五十音から始める']]],
  trash:['屑','ごみ箱','ごみ箱は空です','単語帳から削除した語はいったんここに入ります。「復元」で例文や習熟度ごと戻せます',[],[['words','← 単語帳へ',1]]],
  history:['頁','履歴','読書の記録はまだありません','ライブラリで読書を始めると、読書時間と利用できる原文や訳文が自動で記録されます',[['作品を選ぶ','ライブラリでカバーをクリック'],['ゲームを起動','読書レイヤーが自動で接続'],['読み始める','記録は自動で作られます']],
   [['library','ライブラリへ']]]},
 en:{sentences:['句','Sentences','No saved sentences yet','Save a line you like while reading. It stays here with the game, time and translation, and can become an Anki card',
  [['Launch a game','Open one from the library'],['Drag to select some text in the game','Sweep the mouse over part of a line'],['Click “Save sentence” in the popup',
  'The whole line and its translation land here; click again to remove. Every word you add to Anki keeps its line here too']],[['library','Go to library']]],
  words:['詞','Words','Your word list is empty','Click an unknown word in the game and add it from the lookup card. It arrives here with its reading, meaning and the line it came from',
   [['Click a word','Right in the overlay'],['Drag a phrase','Look up whole expressions'],['Add it','Sync to Anki later']],[['library','Go to library'],['kana',
   'Start with kana']]],
  trash:['屑','Recycle bin','The recycle bin is empty','Words you delete wait here first. Restore brings them back with their examples and progress',[],[['words',
   '← Back to words',1]]],
  history:['頁','History','No reading yet','Start reading a game or a book from the library to record reading time and available text and translations automatically',
   [['Pick a game','Click a cover in the library'],['Launch it','The overlay attaches by itself'],['Start reading','Records appear automatically']],[['library',
   'Go to library']]]}
};
function blankPage(kind){const [glyph,eyebrow,title,lede,steps,acts]=(BLANK[locale]||BLANK.zh)[kind],nums=['壱','弐','参'];
 return `<section class="g-blank"><span class="glyph" aria-hidden="true">${glyph}</span><div class="eyebrow">${esc(eyebrow)}</div><h2>${esc(title)}</h2><p class="lede">${esc(lede)}</p>${steps.length?`<div class="steps">${steps.map(([b,s],i)=>`<div><i>${nums[i]}</i><b>${esc(b)}</b>${esc(s)}</div>`).join('')}</div>`:''}<div class="acts">${acts.map(([to,label,alt],i)=>`<button type="button" class="${i||alt?'alt':'go'}" data-blank-go="${to}">${esc(label)}</button>`).join('')}</div></section>`;
  }
document.addEventListener('click',event=>{const b=event.target.closest?.('[data-blank-go]');if(!b)return;const to=b.dataset.blankGo;if(to==='library')navigate('library');
 else if(to.startsWith('game:')){gameOrigin='library';selectedGameId=to.slice(5);navigate('game');}else navigate('learning',['kana','dictionary'].includes(to)?to:'words');});
function heading(title,tools=''){return `<div class="page-header"><h1>${esc(title)}</h1><div class="page-tools">${tools}</div></div>`;}
function card(game,library=false){
 const copy={zh:{hook:'Hook 可用',pending:'Hook 待实测',unsupported:'Hook 未适配',hookHint:'依据已有作品适配记录；实时连接状态请在游戏内查看',reading:'累计阅读',words:'关联单词',engine:'游戏引擎',genres:'类型',last:'上次游玩',
  details:'点击查看详情'},en:{hook:'Hook supported',pending:'Hook unverified',unsupported:'Hook unsupported',hookHint:'From the saved compatibility record; check live status in game',
  reading:'Total reading',words:'Linked words',engine:'Engine',genres:'Genre',last:'Last played',details:'Click for details'},ja:{hook:'Hook 対応',pending:'Hook 未検証',unsupported:'Hook 未対応',
  hookHint:'保存済みの対応情報です。現在の接続はゲーム内で確認できます',reading:'累計読書',words:'関連単語',engine:'エンジン',genres:'ジャンル',last:'前回のプレイ',details:'クリックで詳細'}}[locale],embed=embedStatus(game,locale),hook=embed.label;
 /* the one or two genres that fit the work best (services/game-classification.cjs orders them), beside the reading time */
 const genres=library?workTags(game.work,model.workLabels,locale,2).map(tag=>tag.name).join(' · '):'';
 return `<div class="${library?'library-card':''}"><button class="game-card" data-game="${esc(game.id)}" aria-label="${esc(game.title)}"><span class="cover-frame">${cover(game)}${library?`<span class="game-hover"><strong>${esc(game.title)}</strong>${game.engine?`<span>${copy.engine} · ${esc(game.engine)}</span>`:''}${genres?`<span>${copy.genres} · ${esc(genres)}</span>`:''}<span>${copy.last} · ${relativeTime(game.lastPlayedAt)}</span><span>${copy.reading} · ${duration(game.readingSeconds)}</span><span>${copy.words} · ${number(game.learnedWords||0)}</span><small>${copy.details} →</small></span>`:''}</span><span class="game-caption mq-box"><span class="mq">${esc(game.title)}</span></span>${library?`<span class="library-card-meta"><span class="hook-support ${embed.kind==='verified'||embed.kind==='supported'?'supported':embed.kind==='unsupported'?'unsupported':'pending'}" title="${esc(embed.tooltip)}">${game.available?hook:({zh:"游戏已删除或移动",ja:"削除または移動済み",en:"Game deleted or moved"})[locale]}</span><span class="library-card-numbers"><span title="${copy.reading}">${icon('clock')}${duration(game.readingSeconds)}</span>${genres?`<span class="library-card-genres" title="${copy.genres}">${esc(genres)}</span>`:''}<span title="${copy.words}">${icon('word')}${number(game.learnedWords||0)}</span></span></span>`:''}</button></div>`;
}

let stopShelf=()=>{},homeSignature='';
/* what the home page (web/home-discover.js) draws from; 设置 → 主页背景 draws its preview from the same (web/home-preview.js switches the actions off) */
function homeContext(){
  return {model,games:()=>model.games,api,locale,esc,icon,number,duration,relativeTime,navigate,toast,onLaunch:(id,button)=>startGame(id,button),onDetail:id=>gameDetail(id),
   onAdd:()=>editGame(),onGame:g=>paintGlow(g.cover||''),savePreferences:values=>api('save_preferences',{values}).catch(error=>toast(errorMessage(error))),
   invoke,openBookPage,openSettings:section=>{settingsSection=section;settingsProfile='';navigate('settings');},openRemoteStorage:words=>openRemoteStorage(words),
   openCharts:board=>{setLeaderboardView({tab:board});navigate('leaderboard');}};}
function home(){
  const main=document.querySelector('#main'),ctx=homeContext();
  const signature=homeDiscoverSignature(model)+locale;
  if(main.querySelector('.hd')&&signature===homeSignature)return;
  homeSignature=signature;stopShelf();stopShelf=()=>{};
  stopShelf=renderHomeDiscover(main,ctx);
  if(startupDialogsReady&&!updateIsBlocking())maybeFirstRun({gamesCount:model.games.length,api,invoke,locale,esc,toast,onDone:()=>renderRoute()});
}
const homeView=()=>route==='home'?pageToken:null;
const refreshHomeActivity=createHomeRefresh({load:()=>{const target=document.querySelector('#home-activity'),date=target?.dataset.activityDate,range=target?.dataset.activityRange;
 return range==='day'?api('statistics',{range,date}).then(data=>data.buckets):api('learning_activity',{range,date});},view:()=>route==='home'?pageToken+':'+(document.querySelector('#home-activity')?.dataset.activityRange||'year')+':'+(document.querySelector('#home-activity')?.dataset.activityDate||''):null,
 apply:records=>{const target=document.querySelector('#home-activity');if(target)renderActivity(target,records,{locale,esc,duration,number},api);}});
const refreshFocusedHome=createHomeRefresh({load:async()=>{const asked=learningChanges,next=await api('home');if(asked!==learningChanges)next.launchDefaults=model.launchDefaults;return next;},view:homeView,apply:next=>{model=next;home();}});

function attachGameActions(main){
  main.querySelectorAll('[data-game]').forEach(button=>button.addEventListener('click',()=>gameDetail(button.dataset.game)));
  main.querySelectorAll('[data-edit]').forEach(button=>button.addEventListener('click',()=>editGame(button.dataset.edit)));
  main.querySelectorAll('[data-launch]').forEach(button=>button.addEventListener('click',()=>startGame(button.dataset.launch,button)));
}
let launchInFlight=false,gameStarting=false,pendingHomeGame='';
const playHomeMotion=createHomeMotion({frame:()=>document.querySelector('.app-frame'),reduced:()=>matchMedia('(prefers-reduced-motion:reduce)').matches});
/* 2026-11-13 launch plate (user pick F1): while a launch runs the button says so and its foot line sweeps */
const LAUNCHING={zh:'启动中…',ja:'起動中…',en:'Starting…'};
/* the button itself is the progress bar: --lp-progress (0..1) fills it left to right. The value follows the launch's real stages
   (launch_progress, the same milestones game-launch.log records) and only creeps toward the next one, never past it */
/* a start that takes longer (a cold PC, a game that opens slowly) can be cancelled: the button itself says so and is the switch */
const CANCEL_LAUNCH={zh:'启动中，点击取消',ja:'起動中（クリックで中止）',en:'Starting… click to cancel'};
const launchLabel=button=>[...button.childNodes].filter(n=>(n.nodeType===3||(n.nodeType===1&&n.tagName!=='svg'))&&n.textContent.trim()).pop();
let runningLaunch=null;/* {id,press(button)} */
const playButton=id=>document.querySelector(`#main [data-play="${CSS.escape(id)}"],#main [data-launch="${CSS.escape(id)}"]`);
const LAUNCH_FAILED={zh:'启动失败',ja:'起動に失敗',en:'Launch failed'};
function trackLaunch(button,id){
 let shown=0,alive=true,state={p:0,next:.08,at:Date.now()};const set=v=>{shown=Math.max(shown,Math.min(1,v));button?.style.setProperty('--lp-progress',shown.toFixed(4));};set(.02);
 let since=Date.now(),cancelled=false;const say=words=>{const node=launchLabel(button);if(node)node.textContent=words[locale]||words.zh;};
 const offer=()=>{if(!button||cancelled||'launchCancel' in button.dataset||state.state!=='run'||state.p<.36||Date.now()-since<4000)return;button.dataset.launchCancel='';button.disabled=false;say(CANCEL_LAUNCH);};
 const poll=async()=>{if(!alive)return;try{const r=await api('launch_progress',{id});if(r&&r.state!=='idle')state={...r,got:Date.now()};}catch{}if(alive)setTimeout(poll,350);};poll();
 const tick=setInterval(()=>{if(!alive)return;
  if(!button?.isConnected){const drawn=playButton(id);if(drawn)runningLaunch?.press(drawn);}/* the page was drawn again: its button shows the start */
  const age=Date.now()-(state.at||Date.now()),ease=1-Math.exp(-age/5000),p=state.p||0,next=state.next||1;
  offer();if(state.state==='done')set(1);else if(state.state!=='failed')set(p+(Math.max(p,Math.min(next,.98))-p)*.9*ease);},120);
 return {stop(){alive=false;clearInterval(tick);if(button)delete button.dataset.launchCancel;},
  /* pressed again: this button cancels; another button of the same game (one drawn since) shows the running start */
  press(next){if(next!==button){button=next;since=Date.now();next.disabled=true;markLaunching(next,true);set(shown);return;}
   if(!('launchCancel' in button.dataset))return;cancelled=true;delete button.dataset.launchCancel;button.disabled=true;say(LAUNCHING);api('launch_cancel',{id}).catch(error=>toast(errorMessage(error)));}};
}
function launchFailed(button,reason){if(!button)return;button.dataset.launchState='failed';button.title=reason||'';const node=[...button.childNodes].filter(n=>(n.nodeType===3||(n.nodeType===1&&n.tagName!=='svg'))&&n.textContent.trim()).pop();if(node)node.textContent=LAUNCH_FAILED[locale]||LAUNCH_FAILED.zh;}
function markLaunching(button,on){
 if(!button)return;if(!on){delete button.dataset.launchState;button.style.removeProperty('--lp-progress');button.title='';}const node=[...button.childNodes].filter(n=>(n.nodeType===3||(n.nodeType===1&&n.tagName!=='svg'))&&n.textContent.trim()).pop();
 if(on){button.setAttribute('aria-busy','true');if(node){button.dataset.idleLabel??=node.textContent;node.textContent=LAUNCHING[locale]||LAUNCHING.zh;}return;}
 button.removeAttribute('aria-busy');if(node&&button.dataset.idleLabel!==undefined){node.textContent=button.dataset.idleLabel;delete button.dataset.idleLabel;}
}
/* this window was loaded again while the service still starts a game: the same start goes on here, seen, cancellable, and reported when it ends */
async function followLaunch(id){
 for(;;){const now=await api('launch_running');if(now?.id!==id)return {action:''};if(!now.running){if(now.error)throw Error(now.error);return now;}await new Promise(resolve=>setTimeout(resolve,350));}
}
async function resumeLaunch(){const now=await api('launch_running').catch(()=>null);if(now?.running&&!launchInFlight)startGame(now.id,null,false,{mode:now.mode},true);}
const discContext=id=>({id,api,invoke,modal,locale,esc,toast});
async function startGame(id,button,force=false,retryChoice=null,resumed=false){
 if(launchInFlight){if(runningLaunch?.id===id){if(button)runningLaunch.press(button);}else if(runningLaunch)toast(launchReason('LAUNCH_BUSY',locale));return;}
 let choice=retryChoice;
 if(!choice){
  launchInFlight=true;
  try{const game=model.games.find(g=>g.id===id);choice=await chooseLaunch({id,api,invoke,modal,locale,esc,force,embed:game?embedStatus(game,locale).kind:''});}
  catch(error){toast(launchReason(error.message||error,locale)||errorMessage(error));return;}
  finally{launchInFlight=false;}
 }
 if(!choice)return;
 dispatchEvent(new Event('megulit-game-launch'));/* 传火碑 closes and frees the GPU before a game starts */
 gameStarting=true;launchInFlight=true;if(button)button.disabled=true;markLaunching(button,true);const tracker=trackLaunch(button,id);runningLaunch={id,press:next=>{tracker.press(next);button=next;}};
 let started=false,failed=false;
 try{
  if(choice.mode==='learn'&&!resumed){
   choice=await api('launch_prepare',{id,...choice});
   if(choice.mode==='learn')await openPlayReader({api,invoke});
  }
  const result=resumed?await followLaunch(id):await api('launch',{id,...choice});started=true;
  if(choice.mode==='learn')await waitReader();
  else readerNotice('');
  /* #2601: started, but without the Unity plugin (launch-feedback.js UNITY_SHADOW_UNSAFE) */
  toast(result.notice?launchReason(result.notice,locale):result.action==='focused'?text.focusDone:result.action==='running'?text.runningDone:text.launchDone);
  if(result.disc)discNotice({code:result.disc,...discContext(id)});
  /* v1.1.6 (user): launching a game no longer hides the home window; the game is just brought to the front */
  api('focus_game',{id}).catch(()=>{});model=await api('home');if(route==='home')home();
 }catch(error){
  const code=typeof error==='string'?error:error?.message;
  if(code==='LAUNCH_CANCELLED')return;
  failed=true;
  const [failure,close]=launchCopy(locale),title=started?({zh:'游戏已启动，MeguLit 连接失败',ja:'ゲームは起動済みです。MeguLit の接続に失敗しました',en:'Game started. MeguLit could not connect.'})[locale]:failure,
   reason=launchReason(code,locale)||errorMessage(error);
  launchFailed(button,reason);
  if(/^READER_/.test(code||''))flashReaderNotice(code);
  const dialog=modal('<h2>'+title+'</h2><p>'+esc(reason)+'</p><div class="dialog-actions"><button class="secondary" data-launch-close>'+close+'</button></div>');
  dialog.querySelector('[data-launch-close]').onclick=()=>dialog.close();
  /* E-DRM: name the wrapped program, its licence check and the launcher used or to choose */
  if(code==='GAME_DRM_WRAPPED'||code==='GAME_DRM_LAUNCHER_FAILED'||code==='GAME_STEAM_REQUIRED'||code==='LAUNCHER_FILE_IN_BACKUP'||code==='LAUNCHER_FILE_MISSING')api('launch_hint',{id,locale}).then(h=>{const p=dialog.querySelector('p');if(p&&h?.text)p.textContent=h.text+(code==='GAME_DRM_LAUNCHER_FAILED'?(({zh:'（90 秒内没等到游戏窗口）',ja:'（90 秒以内にゲーム画面が出ませんでした）',en:' (no game window within 90 seconds)'})[locale]||''):'');}).catch(()=>{});
  if(discProblem(code)&&dialog.open)discActions({dialog,code,...discContext(id),done:()=>startGame(id,button,false,choice)});
  /* 2026-11-12 the game imports DirectPlay and Windows has none: install it here (no restart), then launch again */
  if((code==='DIRECTPLAY_REQUIRED'||code==='WINDOWS_FEATURE_REQUIRED')&&dialog.open){const dp=code==='DIRECTPLAY_REQUIRED',words=({zh:[dp?'安装 DirectPlay':'安装所需组件',
   '正在安装…','没有装上（权限请求被取消，或安装失败）'],ja:[dp?'DirectPlay をインストール':'必要なコンポーネントをインストール','インストール中…','インストールできませんでした（許可が取り消されたか、失敗しました）'],en:[dp?'Install DirectPlay':'Install the component',
   'Installing…','It was not installed (the permission prompt was cancelled, or it failed)']})[locale]||['Install','Installing…','It was not installed'];
   const add=document.createElement('button');add.className='primary';add.textContent=words[0];
   add.onclick=async()=>{add.disabled=true;add.textContent=words[1];try{await api('windows_feature_install',{id});dialog.close();startGame(id,button,false,choice);}catch{add.disabled=false;
    add.textContent=words[0];const p=dialog.querySelector('p');if(p)p.textContent=words[2];}};
   dialog.querySelector('.dialog-actions').append(add);}
  /* 2026-12-19 a file the program loads was moved aside by 换成日文: its window has 还原 and the program choice */
  if((code==='JAPANESE_EXECUTABLE_REQUIRED'||code==='LAUNCHER_FILE_IN_BACKUP')&&dialog.open){
   const choose=document.createElement('button');choose.className='secondary';choose.textContent=originalLabel(locale);
   choose.onclick=()=>{dialog.close();japaneseRestore({id,title:model.games.find(game=>game.id===id)?.title,onChanged:async()=>{model=await api('home');renderRoute();}});};
   dialog.querySelector('.dialog-actions').append(choose);
  }
 }finally{launchInFlight=false;tracker.stop();if(button)button.disabled=false;if(failed&&button)setTimeout(()=>markLaunching(button,false),2600);else{if(button)button.style.setProperty('--lp-progress','1');setTimeout(()=>markLaunching(button,false),button?260:0);}gameStarting=false;runningLaunch=null;}
}

const seriesUI=createSeriesLibrary({enhance:enhanceSelects,model:()=>model,locale:()=>locale,text:()=>text,esc,icon,api,invoke,card,modal,duration,number,relativeTime,search:()=>search,filter:()=>libraryFilter,
 toast,bindGames:attachGameActions,onLibraryRendered:showLibraryResults,onSelectionDone:()=>{if(route==='library'&&libraryView()==='manage')renderGames();},refresh:async()=>{model=await api('home');},libraryView:()=>libraryView(),openSeries:id=>{selectedSeriesId=id;navigate('series');},back:()=>navigate('library'),reload:async()=>{
 model=await api('home');const main=document.querySelector('#main'),scroll=main.scrollTop;if(route==='library')renderGames();else if(route==='series')seriesUI.renderDetail(main,
 selectedSeriesId);main.scrollTop=scroll;}});
/* The view switch and the library entrance live in library-switch-motion.js. Once it has loaded, opening the library starts
   its entrance in the same task as the render, so the first painted frame is already the entrance's start pose. */
let libraryMotion=null;
const loadLibraryMotion=()=>import('./library-switch-motion.js').then(m=>libraryMotion=m).catch(()=>null);
function library(){
  const main=document.querySelector('#main');
  /* manage view: books are asked again on each visit; the right pane opens on the item ‹ › brought back, the one an old entry point asked for, or Home */
  {const back=pageNav.take();manageUI.preset(back?stateItem(back.state):libraryPreset||null);libraryPreset=undefined;watchBack=back?.state?.video?back.state:null;}
  main.innerHTML=heading(text.library,`<span class="lib-left"></span><input id="game-search" type="search" placeholder="${librarySearchHint()}" aria-label="${librarySearchLabel()}" value="${esc(search)}"><button class="icon-button" id="refresh-library" aria-label="${libraryCopy().refresh}" title="${libraryCopy().refresh}" aria-busy="${libraryBusy}" ${libraryBusy?'disabled':''}>${icon('refresh')}</button><button class="icon-button" id="library-settings" aria-label="${libraryCopy().settings}" title="${libraryCopy().settings}">${icon('settings')}</button><button class="icon-button" id="adaptation-overview" aria-label="${esc(overviewLabel(locale))}" title="${esc(overviewLabel(locale))}">${icon('stats')}</button><button class="icon-button" id="torch-entry" aria-label="${torchLabel()}" title="${torchLabel()}"><svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2.6c1.4 1.4 2 2.6 2 3.6a2 2 0 0 1-4 0c0-1 .6-2.2 2-3.6zM8.5 21v-9a3.5 3.5 0 0 1 7 0v9M6.5 21h11M10.5 14.5h3M10.5 17.5h3"/></svg></button><button class="icon-button" id="select-games" aria-label="${text.series.select}" title="${text.series.select}">${icon('multiselect')}</button><button class="icon-button" id="remote-storage" aria-label="${remoteStorageCopy().label}" title="${remoteStorageCopy().tip}"><svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7.5 18.5H7a4.5 4.5 0 0 1-.7-8.95A6 6 0 0 1 17.8 8.6a4.5 4.5 0 0 1-.3 9.9h-1M12 11.5v8M9.2 16.8 12 19.6l2.8-2.8"/></svg></button><button class="icon-button" id="add-game" aria-label="${text.addGame}">${icon('plus')}</button>`)+`<div id="library-results"></div>`;
  const input=main.querySelector('#game-search');
  const wallToggle=document.createElement('button');
  const viewLabels={manage:{zh:'管理',en:'Manage',ja:'管理'},wall:{zh:'无限墙',en:'Infinite wall',ja:'無限ウォール'},list:{zh:'列表',en:'Grid',ja:'一覧'},tracks:{zh:'多轨道',en:'Tracks',ja:'マルチトラック'}};
  /* 2026-11-13 (user): the switch is three LEDs; each click lights one more (1 tracks, 2 infinite wall, 3 simple grid), all three lit -> back to one */
  /* 2026-12-15 the three LEDs belong to the classic library only: the new library (the default) hides them. New or classic is picked in
     设置 → 游戏库 → 库主题 (megulit-library-edition, web/library-themes.js mountLibraryThemeSetting); the classic layout picked here stays stored */
  const viewOrder=['tracks','wall','list'];
  /* the LEDs switch the 原创 theme's three views; any other theme's layout hides them */
  const showView=view=>{wallToggle.style.display=viewOrder.includes(view)?'':'none';if(!viewLabels[view])return;const label=viewLabels[view][locale]||viewLabels[view].zh,lit=viewOrder.indexOf(view)+1;wallToggle.dataset.view=view;wallToggle.dataset.lit=String(lit);wallToggle.setAttribute('aria-checked',String(view!=='list'));wallToggle.setAttribute('aria-label',label);wallToggle.title=label;};
  wallToggle.type='button';wallToggle.className='library-wall-toggle library-view-leds';wallToggle.innerHTML='<i></i><i></i><i></i>';loadLibraryMotion();
  wallToggle.setAttribute('role','switch');showView(libraryView());
  wallToggle.onclick=async()=>{
    // E275: ignore clicks while a switch is running, otherwise the stored state and the shown layout drift apart
    let motion=null;try{motion=await import('./library-switch-motion.js');}catch{}
    if(motion?.isBusy())return;
    const from=libraryView(),view=viewOrder[(viewOrder.indexOf(from)+1)%3];
    localStorage.setItem(LIBRARY_VIEW_KEY,view);localStorage.setItem(LIBRARY_WALL_KEY,view==='list'?'off':'on');
    showView(view);syncTopTabs();
    /* the manage view is a different page layout, not a cover arrangement: no shared-element switch into or out of it */
    if(from==='manage'){renderGames();return;}
    if(motion)motion.switchLibrary(view,()=>renderGamesNow('plain'),from).catch(()=>renderGamesNow('plain'));else renderGames();
  };

  const pod=document.createElement('div'),left=document.createElement('span'),right=document.createElement('span');
  pod.className='field-search';left.className=right.className='side';
  /* 2026-11-13 card wall entry: the library capsule's own switch row, right side, before select and add (the top bar stays as it is) */
  const cardWallButton=document.createElement('button');
  {const label={zh:'卡面墙',en:'Card wall',ja:'カードウォール'}[locale];cardWallButton.type='button';cardWallButton.className='icon-button card-wall-entry';cardWallButton.setAttribute('aria-label',label);cardWallButton.title=label;
   cardWallButton.innerHTML='<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 1.8v2.4"/><rect x="5.5" y="4.2" width="13" height="17.6" rx="2.2"/><rect x="8" y="7.4" width="8" height="11.4" rx="1"/></svg>';
   cardWallButton.onclick=()=>import('./card-wall.js').then(m=>m.openCardWall(main)).catch(error=>console.warn('card wall',error));}
  const editionButton=themeButton(locale);
  left.append(main.querySelector('#refresh-library'),main.querySelector('#library-settings'),main.querySelector('#adaptation-overview'),main.querySelector('#torch-entry'),editionButton,wallToggle);
  right.append(cardWallButton,main.querySelector('#select-games'),main.querySelector('#remote-storage'),main.querySelector('#add-game'));
  pod.append(left,input,right);main.append(pod);main.classList.add('field-page');
  /* 2026-12-14 (owner: 主要搜索框可以同时调用在线搜索): the same box searches the combined search service and the connected list entries too (library-online.js) */
  const mountOnline=()=>{
  libraryOnline?.close();libraryOnline=null;
  import('./library-online.js').then(m=>{if(!input.isConnected)return;/* the unified library (manage view) holds books too: their matches count as local results, and the novel and comic sources (kind 'books' in search-all.js) search along */
   libraryOnline=m.mountLibraryOnline({main,pod,api,invoke,locale,esc,toast,onOpenBook:openBookPage,
   onShelfChange:()=>{libraryBooksAsked=false;if(route==='library'&&input.isConnected)renderGames();},
   openSettings:section=>{settingsSection=section;settingsProfile='';navigate('settings');},games:()=>model.games,kinds:libraryView()==='manage'?['games','books']:'games',localCount:()=>{const manage=libraryView()==='manage',e=libraryEntries(librarySearchModel(),search,manage,libraryFilter);return e.games.length+e.series.length+(manage?libraryBooksMatching(true).length:0);},
   onSeeAll:words=>openRemoteStorage(words),onOpenGame:id=>{gameOrigin='library';selectedGameId=id;gameTab='';navigate('game');}});if(libraryView()==='manage')libraryOnline.dock(document.querySelector('#library-results .lm-online'));libraryOnline.query(input.value);}).catch(error=>console.warn('library online',error));
  };
  mountOnline();
  libraryFilters=mountLibraryFilters({pod,side:right,locale,esc,games:()=>libraryEntries(librarySearchModel(),search,true).games,labels:()=>model.workLabels,pending:()=>model.workPending===true,onChange:()=>renderGames(),
   /* the manage view opens its own multi-column filter sheet from this button */intercept:()=>{const h=document.querySelector('#library-results.lib-manage');if(!h||libraryView()!=='manage')return false;manageUI.toggleFilters(h);return true;}});
  stopDetailPage=()=>{libraryFilters.dispose();libraryFilters=null;};
  const searchAppearance=()=>main.classList.toggle('searching',document.activeElement===input||!!input.value);
  input.addEventListener('focus',searchAppearance);
  input.addEventListener('blur',searchAppearance);
  let searchTimer=0;input.addEventListener('input',()=>{search=input.value;main.classList.toggle('searching',!!search);libraryOnline?.query(search);clearTimeout(searchTimer);searchTimer=setTimeout(()=>{
   if(input.isConnected){renderGames();libraryOnline?.sync();}},140);});
  input.addEventListener('keydown',event=>{
    if(event.key!=='Escape')return;
    event.preventDefault();
    input.value='';
    input.dispatchEvent(new Event('input'));
    input.blur();
  });
  searchAppearance();
  main.querySelector('#select-games').onclick=()=>seriesUI.toggleSelection(main.querySelector('#library-results'));main.querySelector('#remote-storage').onclick=()=>openRemoteStorage();main.querySelector('#torch-entry').onclick=()=>navigate('torch');main.querySelector('#add-game').addEventListener('click',
   ()=>editGame());main.querySelector('#refresh-library').onclick=()=>refreshLibrary().then(result=>toast(result.added?libraryCopy().added(result.added):libraryCopy().done)).catch(error=>toast(errorMessage(error)));
   main.querySelector('#library-settings').onclick=()=>{settingsSection='library';settingsProfile='';navigate('settings');};
  /* E362 adaptation overview: a hidden game is not in model.games, so open its page directly */
  main.querySelector('#adaptation-overview').onclick=()=>openAdaptationOverview({api,locale,esc,toast,relativeTime,onOpenGame:id=>{gameOrigin='library';selectedGameId=id;
   navigate('game');}}).catch(()=>{});renderGames();
  const results=main.querySelector('#library-results');
  // The chooser lives outside the results so it survives both directions of a preview.
  const previewEdition=(theme,confirmed=false)=>{
    previewTheme=theme;
    results.inert=pod.inert=!!previewTheme;
    showView(libraryView());syncTopTabs();
    input.placeholder=librarySearchHint();input.setAttribute('aria-label',librarySearchLabel());
    if(confirmed)mountOnline();
    else renderGames();
  };
  editionButton.onclick=()=>{
    if(libraryMotion?.isBusy())return;
    showThemeChooser(main,{locale,esc,preview:previewEdition,initial:activeLibraryTheme().id});
  };
  if(libraryView()==='manage'&&!search&&!manageUI.current())showThemeChooser(main,{locale,esc,preview:previewEdition});
  /* v1.1.6 (user): opening the library straight into the wall plays the same outside-in gathering as switching to it */
  /* 2026-11-29 (owner: coming to the library from another page did not feel natural): every view now has its entrance
     (libraryIn: the wall gathers, the list and the tracks arrive like the end of a view switch), and covers that are still
     loading fade in once decoded */
  /* hidden from the first paint (cards start at opacity 0) and revealed only once each card holds its start frame, so the laid-out view never flashes */
  if(libraryView()==='manage'){const h=document.querySelector('#library-results');if(h&&!matchMedia('(prefers-reduced-motion: reduce)').matches){h.classList.add('lm-entering');setTimeout(()=>h.classList.remove('lm-entering'),700);}}
  else if(!libraryNarrowed()&&!matchMedia('(prefers-reduced-motion: reduce)').matches&&libraryMotion){const h=document.querySelector('#library-results');if(h)libraryMotion.libraryIn(h,libraryView());}
  else if(!libraryNarrowed()&&!matchMedia('(prefers-reduced-motion: reduce)').matches){const h0=document.querySelector('#library-results'),view=libraryView();
   h0?.classList.add('lib-entering');const reveal=()=>document.querySelector('#library-results')?.classList.remove('lib-entering');setTimeout(reveal,900);requestAnimationFrame(()=>requestAnimationFrame(async()=>{
   try{const m=await import('./library-switch-motion.js');const h=document.querySelector('#library-results');if(h&&route==='library'&&libraryView()===view)m.libraryIn(h,view);}catch{}finally{
   reveal();}}));}
}
// E245.5 (user): entering a search, the wall fades out in place as dominoes from the centre outwards, then the matches
// fade in on the orbit; clearing it, the orbit fades out, then the wall returns as dominoes from the edges inwards.
let gameTransition=null;
function renderGames(options){
  const host=document.querySelector('#library-results');if(!host)return;
  if(libraryFilters&&host.isConnected)libraryFilters.update();
  if(gameTransition){gameTransition.cancel();gameTransition=null;}
  if(activeLibraryTheme().render&&!host.classList.contains('lib-selecting'))return renderThemeView(host);
  stopThemeView();
  if(libraryView()==='manage'&&!host.classList.contains('lib-selecting'))return renderManage(host,options);
  /* multi-track view: library-drift.js carries every cover from where it is, so the render is a plain one */
  if(libraryView()==='tracks'&&host.classList.contains('field-drift')){
    let ids=null;if(libraryNarrowed()){const e=libraryEntries(model,search,false,libraryFilter);ids=[...e.series.map(s=>'s:'+s.id),...e.games.map(g=>g.id)];}
    if(driftFilter(host,ids))return;return renderGamesNow('drift');}
  const animate=!matchMedia('(prefers-reduced-motion: reduce)').matches,plane=host.querySelector('.field-plane');
  const orbit=host.classList.contains('field-orbit'),wall=!!plane&&!orbit&&!host.querySelector('.field-feature'),filtered=libraryNarrowed();
  const cells=plane?[...plane.children].filter(c=>!c.hasAttribute('data-parked')):[];
  if(!animate||!cells.length||!((wall&&filtered)||(orbit&&!filtered&&libraryView()!=='tracks')))return renderGamesNow();
  /* 2026-11-15 (user: 取消搜索后的过渡直接没了) clearing a search: no fly-out first; the orbit covers glide straight to their wall places while the rest of the wall fades in around them (renderGamesNow 'unorbit') */
  if(orbit&&!filtered)return renderGamesNow('unorbit');
  /* entering a search: the covers that match stay put and glide onto the orbit; only the others fade out where they are */
  let keep=null;if(wall&&filtered){try{const e=libraryEntries(model,search,false,libraryFilter);keep={games:new Set(e.games.map(g=>g.id)),series:new Set(e.series.map(x=>x.id))};}catch{keep=null;}}
  const isKept=c=>!!keep&&((c.querySelector('[data-member-id]')||c).dataset?.memberId&&keep.games.has((c.querySelector('[data-member-id]')||c).dataset.memberId)||(c.querySelector('[data-series-drop]')||c).dataset?.seriesDrop&&keep.series.has((c.querySelector('[data-series-drop]')||c).dataset.seriesDrop));
  const b=host.getBoundingClientRect(),cx=b.left+b.width/2,cy=b.top+b.height/2;
  const dist=cells.map(c=>{const r=c.getBoundingClientRect();return Math.hypot(r.left+r.width/2-cx,r.top+r.height/2-cy);}),max=Math.max(1,...dist);
  /* E272: leaving the orbit, covers fall back into the capsule (reverse of their entrance) */
  const runs=cells.flatMap((c,i)=>{if(isKept(c))return [];if(wall)return animateCard(c,[{opacity:1,transform:'none'},{opacity:0,transform:'scale(.9)'}],{duration:220,
   delay:dist[i]/max*160,easing:'ease-in',fill:'forwards'});const r=c.getBoundingClientRect(),ox=r.left+r.width/2-cx,oy=r.top+r.height/2-cy,ol=Math.hypot(ox,oy)||1,
   push=Math.max(innerWidth,innerHeight)*.35;return animateCard(c,[{opacity:1,transform:'none'},{opacity:0,transform:`translate(${ox/ol*push}px,${oy/ol*push}px) scale(1.04)`}],
   {duration:380,delay:dist[i]/max*80,easing:'cubic-bezier(.55,0,.8,.3)',fill:'forwards'});}); /* E273 (user): clearing the search, orbit covers fly outward, never into the capsule */
  let done=false;const finish=()=>{if(done)return;done=true;gameTransition=null;renderGamesNow(orbit&&!filtered?'domino':keep?'enter':'fresh');};
  gameTransition={cancel(){runs.forEach(r=>r.cancel());done=true;}};
  Promise.all(runs.map(r=>r.finished)).then(finish,()=>{});setTimeout(finish,wall?(220+160)*.85:300); /* E271 overlap: no blank frame between out and in */
}
function renderGamesNow(mode=''){
  const host=document.querySelector('#library-results');
  if(!host)return;
  /* view switch: library-switch-motion.js owns the whole transition, so just lay out the new view */
  if(mode==='plain'){window.__megulitOrbitWarm=true;seriesUI.renderLibrary(host);return;}
  if(mode==='drift'){window.__megulitOrbitWarm=true;seriesUI.renderLibrary(host);window.__megulitOrbitWarm=false;return;}
  const animate=!matchMedia('(prefers-reduced-motion: reduce)').matches;
  const oldSingle=host.querySelector('.field-feature > [data-member-id]');
  const oldRect=oldSingle?.getBoundingClientRect();
  const wallCards=animate&&!oldSingle?[...host.querySelectorAll('.field-plane > [data-member-id]:not([data-parked]), .field-plane > :not([data-parked]) > [data-member-id]')].map(card=>({card,rect:card.getBoundingClientRect()})):[];
  // E245.3: covers that stay on screen fly from where they were (orbit <-> orbit, orbit <-> single); the orbit skips its
  // grow-from-centre entrance when it inherits covers.
  const wasOrbit=host.classList.contains('field-orbit');
  window.__megulitOrbitWarm=mode!=='fresh'&&animate&&(wallCards.length>0||!!oldSingle);
  seriesUI.renderLibrary(host);
  if(!animate)return;
  if(mode==='domino'){dominoIn(host,host.getBoundingClientRect());return;}
  if(mode==='fresh'){
    /* E271 (user: entering a search looked like it hitched): the new results appeared all at once on the frame their
       covers finished decoding. Hold them invisible until the covers decode (at most 160 ms), then let them grow in from
       the centre outward, mirroring the wall that just left. The orbit keeps its own entrance. */
    if(host.classList.contains('field-orbit'))return;
    const cards=[...host.querySelectorAll('.field-plane > [data-member-id]:not([data-parked]), .field-plane > :not([data-parked]) > [data-member-id], .field-feature > [data-member-id]')];if(!cards.length)return;
    const inners=cards.flatMap(c=>visuals(c));inners.forEach(n=>{n.style.opacity='0';});
    const imgs=[...host.querySelectorAll('img')].slice(0,80);
    Promise.race([Promise.all(imgs.map(i=>i.decode?.().catch(()=>{}))),new Promise(r=>setTimeout(r,160))]).then(()=>requestAnimationFrame(()=>{
      const b=host.getBoundingClientRect(),cx=b.left+b.width/2,cy=b.top+b.height/2;
      const dist=cards.map(c=>{const r=c.getBoundingClientRect();return Math.hypot(r.left+r.width/2-cx,r.top+r.height/2-cy);}),max=Math.max(1,...dist);
      cards.forEach((c,i)=>visuals(c).forEach(n=>{n.style.opacity='';n.animate([{opacity:0,transform:'scale(.88)'},{opacity:1,transform:'none'}],{duration:420,delay:dist[i]/max*320,
       easing:'cubic-bezier(.22,.72,.24,1)',fill:'backwards'});}));
    }));
    return;
  }
  const single=host.querySelector('.field-feature > [data-member-id]');
  if(oldSingle&&oldSingle.dataset.memberId===single?.dataset.memberId)return; /* E276.1: orbit -> orbit has no single on either side; undefined===undefined used to skip every orbit change */
  const bounds=host.getBoundingClientRect();
  const matching=(id,cards)=>cards.filter(({card})=>card.dataset.memberId===id).reduce((closest,{card,rect})=>{
    const distance=Math.hypot(rect.left+rect.width/2-bounds.left-bounds.width/2,rect.top+rect.height/2-bounds.top-bounds.height/2);
    return !closest||distance<closest.distance?{card,rect,distance}:closest;
  },null);
  if(single){
    animateFeatureCard(single,matching(single.dataset.memberId,wallCards)?.rect,bounds);
  }else if(host.classList.contains('field-orbit')){
    // E245.4: entering the orbit, covers that did not match scatter out of the window as ghosts; matches fly into place.
    const before=oldSingle?[{card:oldSingle,rect:oldRect}]:wallCards,kept=new Set();
    const cx0=bounds.left+bounds.width/2,cy0=bounds.top+bounds.height/2,far0=Math.max(innerWidth,innerHeight)*.55;let fresh=0;
    for(const card of host.querySelectorAll('.field-plane > [data-member-id]:not([data-parked]), .field-plane > :not([data-parked]) > [data-member-id]')){const from=matching(card.dataset.memberId,before);if(from){kept.add(from.card);
     flyInner(card,from.rect);continue;}
      /* E276 (user): a cover that comes back into the results flies in from outside onto the orbit */
      const r=card.getBoundingClientRect(),dx=r.left+r.width/2-cx0,dy=r.top+r.height/2-cy0,l=Math.hypot(dx,
       dy)||1;
      animateCard(card,[{transform:`translate(${dx/l*far0}px,${dy/l*far0}px) scale(1.05)`,opacity:0},{transform:'none',opacity:1}],{duration:640,delay:Math.min(240,
       fresh++*45),easing:'cubic-bezier(.16,.84,.3,1)',fill:'backwards'});}
    /* E276 (user): covers that drop out of a narrowing search fly outward off the window */
    if(wasOrbit)scatterGhosts(before.filter(x=>!kept.has(x.card)),bounds);
  }else if(wasOrbit&&!libraryNarrowed()){
    // leaving the orbit: orbit covers fly out, then the wall returns from the edges inwards like dominoes
    dominoIn(host,bounds,wallCards);
  }else if(oldSingle){
    const match=matching(oldSingle.dataset.memberId,[...host.querySelectorAll('.field-plane > [data-member-id]:not([data-parked]), .field-plane > :not([data-parked]) > [data-member-id]')].map(card=>({card,rect:card.getBoundingClientRect()})));
    if(match)animateFeatureCard(match.card,oldRect,bounds);
    else host.querySelector('.field-plane')?.animate([{opacity:.35},{opacity:1}],{duration:250,easing:'ease-out'});
  }
}
/* 2026-11-15 (user: 无限墙取消搜索后的过渡直接没了) every card now starts with the invisible selection badge (.bp-sel), so animating card.firstElementChild moved nothing visible; the visible parts are all children except the badge */
const visuals=card=>{const k=[...card.children].filter(x=>!/(^|\s)bp-/.test(String(x.className||'')));return k.length?k:[card];};
const animateCard=(card,keyframes,options)=>visuals(card).map(n=>n.animate(keyframes,options));
function scatterGhosts(cards,bounds){
  if(!cards.length)return;const layer=document.createElement('div');layer.style.cssText='position:fixed;inset:0;pointer-events:none;z-index:9999;overflow:hidden';
   layer.style.clipPath=`inset(${Math.max(0,bounds.top)}px ${Math.max(0,innerWidth-bounds.right)}px ${Math.max(0,innerHeight-bounds.bottom)}px ${Math.max(0,bounds.left)}px)`;
   /* stay inside the library, never over the top bar */document.body.append(layer);
  const cx=bounds.left+bounds.width/2,cy=bounds.top+bounds.height/2,far=Math.hypot(innerWidth,innerHeight);let done=0;
  for(const {card,rect} of cards.slice(0,80)){const g=card.cloneNode(true);g.style.cssText=`position:fixed;left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px;margin:0;transform:none;opacity:1`;
   layer.append(g);
   const dx=rect.left+rect.width/2-cx,dy=rect.top+rect.height/2-cy,len=Math.hypot(dx,dy)||1,push=far*.55;
   g.animate([{transform:'none',opacity:1},{transform:`translate(${dx/len*push}px,${dy/len*push}px) scale(.85)`,opacity:0}],{duration:460+Math.random()*120,easing:'cubic-bezier(.55,0,.8,.3)',
    fill:'forwards'}).onfinish=()=>{if(++done>=Math.min(80,cards.length))layer.remove();};}
}
function dominoIn(host,bounds,before){
  const was=new Map((before||[]).map(x=>[x.card.dataset.memberId,x.rect]));
  const cx=bounds.left+bounds.width/2,cy=bounds.top+bounds.height/2,cards=[...host.querySelectorAll('.field-plane > [data-member-id]:not([data-parked]), .field-plane > :not([data-parked]) > [data-member-id]')].map(card=>{
   const r=card.getBoundingClientRect(),dx=r.left+r.width/2-cx,dy=r.top+r.height/2-cy;return {card,dx,dy,d:Math.hypot(dx,dy)};});
  const max=Math.max(1,...cards.map(c=>c.d));
  for(const {card,dx,dy,d} of cards){const from=was.get(card.dataset.memberId);if(from&&from.width){flyInner(card,from);continue;}const len=d||1,out=Math.max(innerWidth,innerHeight)*.5;
   /* E272: a short settle from just outside instead of a long flight, no idle lead-in */const k=Math.min(70,out*.12);animateCard(card,[{transform:`translate(${dx/len*k}px,${dy/len*k}px) scale(.9)`,
    opacity:0},{transform:'none',opacity:1}],{duration:560,delay:(1-d/max)*380,easing:'cubic-bezier(.16,.84,.3,1)',fill:'backwards'});}
}
function flyInner(card,from){
  const to=card.getBoundingClientRect();
  if(!from||!to.width){animateCard(card,[{opacity:0,transform:'scale(.7)'},{opacity:1,transform:'none'}],{duration:420,easing:'cubic-bezier(.22,.72,.24,1)'});return;
   }
  const x=from.left+from.width/2-to.left-to.width/2,y=from.top+from.height/2-to.top-to.height/2,k=from.width/to.width;
  animateCard(card,[{transform:`translate(${x}px,${y}px) scale(${k})`},{transform:'none'}],{duration:560,easing:'cubic-bezier(.22,.72,.24,1)'});
}
function animateFeatureCard(card,from,bounds){
  const to=card.getBoundingClientRect(),base=getComputedStyle(card).transform;
  const scale=from?.width&&to.width?from.width/to.width:.68;
  const x=(from?.width?from.left+from.width/2:bounds.left+bounds.width/2)-to.left-to.width/2;
  const y=(from?.height?from.top+from.height/2:bounds.top+bounds.height/2)-to.top-to.height/2;
  const transform=base==='none'?'':base;
  card.animate([{transform:`translate(${x}px,${y}px) scale(${scale}) ${transform}`,opacity:.66},{transform:base,opacity:getComputedStyle(card).opacity}],{duration:330,
   easing:'cubic-bezier(.22,.72,.24,1)'});
}
let stopSimpleGrid=()=>{};
/* the manage view (default): sidebar, shelf and grid drawn by web/library-manage.js; the wall and the simple grid stop first */

/* 2026-12-14 unified library: the books of the bookshelf service (api('novel_shelf'), mapped by web/library-items.js) sit in the same list and grid.
   Asked once each time the library page is opened; the bookshelf's own search rule (web/book-search.js) picks them */
let libraryBooks=[],libraryBooksAsked=false,libraryShelfRequest=0,libraryPreset,libraryBookLabels={};
/* 2026-12-15 unified library, stage 3: the bookshelf's stacks (volumes of one series, the groups made on the shelf; web/book-stacks.js, the same
   rule the bookshelf uses) show as one card, and the library's folders (services/library-collections.cjs, new tables) list in the side bar.
   Folders are asked once per visit. The dynamic folders of stage 1 lived in localStorage (megulit-library-manage); the first time the table
   has not had them they are copied in, in one transaction under the key manage-dynamic. When that fails nothing is written, the page keeps
   using the copy in localStorage (which is never deleted) and the next visit tries again. */
let libraryStacks=[],libraryCollections=null,libraryCollectionsReady=null;
async function loadLibraryCollections(){
  let state=await api('library_collections');
  if(!state.imports.includes('manage-dynamic')){
    try{await api('library_collection_import',{key:'manage-dynamic',collections:manageUI.localDynamic()});}
    catch(error){console.warn('library folders import',error);return state;}
    state=await api('library_collections');
  }
  return state;
}
const libraryCollectionCall=(action,payload)=>api(action,payload).then(async result=>{libraryCollections=await api('library_collections');return result;});
const libraryBooksMatching=filtered=>{const terms=searchTerms(search);return libraryBooks.filter(book=>matchesBookSearch(book,terms)&&(!filtered||!libraryFilter.active()||libraryFilter.passes(book)));};
const librarySearchModel=()=>libraryView()==='manage'?projectLibraryEntries(model).model:model;
/* what every library theme gets (library-themes.js): the same data, search and filter results, folders, selection and actions */
const libraryContext={model:()=>model,locale:()=>locale,esc,icon,duration,number,relativeTime,search:()=>search,filter:libraryFilter,books:()=>libraryBooks,
 filtered:(view=librarySearchModel())=>[...libraryEntries(view,search,true,libraryFilter).games,...libraryBooksMatching(true)],searched:(view=librarySearchModel())=>[...libraryEntries(view,search,true).games,...libraryBooksMatching(false)],labels:()=>({...model.workLabels,books:libraryBookLabels}),enhance:enhanceSelects,selected:()=>selectedGameId,

 onOpenGame:id=>gameDetail(id),onOpenBook:id=>id.startsWith(VIDEO_PREFIX)?navigate('video',id.slice(VIDEO_PREFIX.length)):navigate('novel','book:'+id),onOpenSeries:id=>{selectedSeriesId=id;navigate('series');},onAdd:kind=>kind==='videoFile'?addVideoFile():kind==='videoLink'?openWatch(page=>page.watchPaste()):kind==='book'?navigate('novel','local'):kind==='find'?navigate('novel','discover'):editGame(),onDownloads:()=>import('./downloads-panel.js').then(m=>m.showDownloads()),
 onSelect:item=>pageNav.push(itemState(item)),onChange:()=>renderGames(),noResults:()=>text.noResults,onRender:slot=>libraryOnline?.dock(slot),
 collectionsReady:()=>libraryCollectionsReady,
 setStatus:(items,status)=>api('library_set_status',{items,status}),openDirectory:item=>api('library_open_directory',{item}),
 stacks:()=>libraryStacks,libraryCollections:()=>libraryCollections,collectionCall:libraryCollectionCall,toast,api,
 heroArt:id=>api('detail_banner',{id,format:'cg'}),
 kindView:kind=>activeLibraryTheme().kindViews?.[kind]||null,
 watch:()=>({api,invoke,locale,esc,toast,openDetail:id=>openBookPage(VIDEO_PREFIX+id),refresh:refreshVideos,hint:()=>videoHint}),standalone:()=>readShelfLayout().standalone,
 gameActions:id=>({start:{label:text.continue,run:()=>startGame(id)},edit:{label:text.editGame,run:()=>editGame(id)},remove:{label:text.removeGame,run:()=>removeGame(id)}}),
 seriesLabel:()=>messages[locale].series.addTo,addToSeries:ids=>seriesUI.chooseCollection(ids),
 hideGames:async ids=>{try{for(const id of ids)await api('set_game_hidden',{id,hidden:true});model=await api('home');renderRoute();toast(libraryActions[locale][5]);}catch(error){toast(errorMessage(error));}}};
const manageUI=createManageView(libraryContext);
/* 影视：库里只筛影视时右栏那一块（video-page.js）；「原创」主题的库只有游戏，影视在单独一页 */
let videoHint=null,watchBack=null;
const refreshVideos=()=>{libraryBooksAsked=false;prepareLibraryData();};
async function openWatch(run){
 if(libraryMerged()){
  search='';manageUI.setScope('video');
  const host=document.querySelector('#library-results.lib-manage');
  if(route!=='library'||!host)await navigate('library');
  else{const input=document.querySelector('#game-search');if(input)input.value='';if(manageUI.current())pageNav.push(null);manageUI.select(host,null,'history');}
 }else if(route!=='video'||subtab)await navigate('video');
 run(await import('./video-page.js'));
}
async function addVideoFile(){const file=await invoke('pick_patch_file',{title:({zh:'视频文件',en:'Video file',ja:'動画ファイル'})[locale],directory:''}).catch(()=>null);if(file)await openWatch(page=>page.watchOpen(file));}
/* 视频文件、视频链接拖进库里就打开；正在看影视那一块时文件夹也收 */
void import('./video-player.js').then(({onDrop})=>onDrop(invoke,async paths=>{
 if(route!=='library'||document.querySelector('.vp,dialog[open]'))return;
 const page=await import('./video-page.js');
 if(page.watchDrop(paths))return;
 const file=paths.find(one=>page.VIDEO_FILE.test(one));if(file)await openWatch(now=>now.watchOpen(file));
}));
const droppedLink=event=>route==='library'&&[...(event.dataTransfer?.types||[])].includes('text/uri-list')&&![...event.dataTransfer.types].includes('Files');
document.addEventListener('dragover',event=>{if(droppedLink(event)&&!event.defaultPrevented){event.preventDefault();event.dataTransfer.dropEffect='link';}});
document.addEventListener('drop',event=>{if(!droppedLink(event)||event.defaultPrevented)return;const url=event.dataTransfer.getData('text/uri-list').split(/\r?\n/).find(one=>/^https?:/i.test(one));if(url){event.preventDefault();void openWatch(page=>page.watchPaste(url));}});
/* 2026-12-22 a background library refresh redrew the library and remounted the open game's detail, which blanked for a few frames
   (the unified-library CI flake: the detail's parts were null mid-check). The detail loads its own data, so it is remounted only
   when the refresh changed that game's own entry */
const openGameUnchanged=(before,after)=>{const open=manageUI.current();if(open?.type!=='game')return false;const entry=m=>JSON.stringify((m?.games||[]).find(game=>game.id===open.id)||null);return entry(before)===entry(after);};
// One selection belongs to one right pane. Late responses must not paint its successor.
registerLibraryDetail({
 canShow:item=>!!item.id&&(item.type==='game'||item.type==='book'),
 mount(box,item,{back}){
  let disposed=false,stop;
  const isCurrent=()=>!disposed&&box.isConnected&&route==='library';
  const refresh=()=>{if(isCurrent())renderGames();};
  const removed=id=>{
   libraryBooks=libraryBooks.filter(book=>book.bookId!==id);
   libraryBooksAsked=false;
   if(isCurrent())back();
   if(route==='library')renderGames();
  };
  box.innerHTML=loading();
  const pending=item.type==='book'&&item.id.startsWith(VIDEO_PREFIX)
   ? import('./video-detail.js').then(m=>m.mountVideoDetail(box,{api,invoke,locale,esc,toast,relativeTime,id:item.id.slice(VIDEO_PREFIX.length),isCurrent,onRemoved:()=>removed(item.id),openWork:id=>openBookPage(VIDEO_PREFIX+id),onChanged:refreshVideos}))
   : item.type==='book'
   ? mountNovel(box,{api,invoke,locale,text,esc,toast,initialBookId:item.id,inLibrary:true,reading:!!item.reading,isCurrent,navigate,onRemoved:removed,
        /* 开着阅读器是 ‹ › 里的一步：点进别的页再返回，回到这本书读到的地方（读到哪由书架的进度记着） */
        onReading:(id,open)=>{if(!isCurrent())return;const state=itemState({type:'book',id,reading:open});if(open)pageNav.push(state);else pageNav.replace(state);},
        onSelectBook:id=>{if(isCurrent()&&id!==item.id)openBookPage(id);},seriesOf:id=>comicSeries(libraryBooks,libraryStacks,readShelfLayout().standalone).series.find(group=>group.books.some(book=>book.bookId===id))||null,
      openSettings:section=>{settingsSection=section;settingsProfile='';navigate('settings');}})
   : renderGameDetail(box,item.id,item.tab||'',isCurrent,back,refresh,error=>{box.textContent=errorMessage(error);});
  pending.then(cleanup=>{if(isCurrent())stop=cleanup;else cleanup?.();}).catch(error=>{
   if(isCurrent()){box.textContent=errorMessage(error);console.warn('library detail',error);}
  });
  return ()=>{disposed=true;stop?.();};
 }
});
function openInLibrary(item){
  if(libraryView()!=='manage'||!canShowLibraryDetail(item))return false;
  const host=document.querySelector('#library-results.lib-manage');
  if(route==='library'&&host){manageUI.select(host,item);return true;}
  libraryPreset=item;navigate('library').then(()=>pageNav.replace(itemState(item)));return true;
}
const openBookPage=id=>{if(!openInLibrary({type:'book',id}))libraryContext.onOpenBook(id);};
/* what every library theme reads besides the games (libraryContext): the shelf's books and the user's folders. Asked once per visit
   before any theme draws; when they arrive the library draws again, whichever theme it is */
function prepareLibraryData(){
  const visit=pageToken;
  /* 12-19 owner (录屏：点进库画面闪三次): each answer used to redraw the whole library. Now a reply redraws only when it differs from what the
     page last drew (libraryDrawn), and navigate() waits a moment for both replies before the first draw, so a visit draws once */
  const repaint=()=>{if(route==='library'&&document.querySelector('#library-results:is(.lib-manage,.lib-theme)')&&librarySignature()!==libraryDrawn)renderGames({keepGame:true});};
  const waits=[];
  if(!libraryCollectionsReady){
    libraryCollectionsReady=loadLibraryCollections().then(state=>{
      if(visit!==pageToken)return;
      libraryCollections=state;
      repaint();
    });
    libraryCollectionsReady.catch(error=>console.warn('library folders',error));
    waits.push(libraryCollectionsReady);
  }
  if(!libraryBooksAsked){libraryBooksAsked=true;const request=++libraryShelfRequest;
   waits.push(Promise.all([api('novel_shelf',{locale}),api('video_shelf').catch(()=>null)]).then(([shelf,videos])=>{
    if(request!==libraryShelfRequest||visit!==pageToken)return;
    libraryBooks=[...(shelf?.books||[]).map(bookItem),...(videos?.works||[]).map(videoItem)];videoHint=videos?.suggestion||null;libraryBookLabels=shelf?.categoryLabels||{};libraryStacks=bookStacks(shelf,readShelfLayout());
    repaint();}).catch(()=>{if(request===libraryShelfRequest)libraryBooksAsked=false;}));}
  libraryDataReady=Promise.allSettled(waits);
  return libraryDataReady;
}
/* what the library's books and folders were when it was last drawn */
let libraryDrawn='',libraryDataReady=Promise.resolve();
const librarySignature=()=>JSON.stringify([libraryCollections,libraryBooks,libraryBookLabels,libraryStacks]);
function renderManage(host,options){
  prepareLibraryData();
  pageNav.listen(state=>{const box=document.querySelector('#library-results.lib-manage');if(route!=='library'||!box)return false;manageUI.select(box,stateItem(state),'history');void import('./video-page.js').then(page=>page.watchState(state));return true;});
  stopSimpleGrid();stopSimpleGrid=()=>{};stopField();
  const main=host.closest('.main');
  const edition=main?.querySelector('#library-edition');
  if(edition)edition.disabled=false;
  host.classList.remove('lib-field','lib-list','lib-selecting','bp-has','bp-layers');host.classList.add('lib-manage');
  main?.classList.remove('field-single','field-selecting');main?.classList.add('field-list','field-manage');
  libraryDrawn=librarySignature();
  manageUI.render(host,options);
  if(watchBack){const state=watchBack;watchBack=null;void import('./video-page.js').then(page=>page.watchState(state));}
}
/* a theme with its own render() (library-themes.js) draws the whole results area; leaving it, its cleanup runs first */
let stopThemeView=()=>{};
function renderThemeView(host){
  const theme=activeLibraryTheme();
  stopThemeView();manageUI.dispose();stopSimpleGrid();stopSimpleGrid=()=>{};stopField();useThemeStyle(theme);
  const main=host.closest('.main');
  host.classList.remove('lib-field','lib-list','lib-selecting','bp-has','bp-layers','lib-manage');host.classList.add('lib-theme');host.dataset.libraryTheme=theme.id;
  prepareLibraryData();
  main?.classList.remove('field-single','field-selecting','field-manage');main?.classList.add('field-list');
  libraryDrawn=librarySignature();
  const stop=theme.render(host,libraryContext);
  stopThemeView=()=>{stopThemeView=()=>{};if(typeof stop==='function')stop();if(host.dataset.libraryTheme===theme.id){delete host.dataset.libraryTheme;host.classList.remove('lib-theme');}};
}
function showLibraryResults(grid,selecting){
  /* leaving the multi-select (or any plain re-render) while the manage view is chosen draws the manage view again */
  if(!selecting&&activeLibraryTheme().render){renderThemeView(grid.parentElement);return;}
  stopThemeView();
  if(!selecting&&libraryView()==='manage'){renderManage(grid.parentElement);return;}
  manageUI.dispose();libraryOnline?.dock(null);
  stopSimpleGrid();stopSimpleGrid=()=>{};
  const host=grid.parentElement,main=host.closest('.main');
  host.classList.remove('lib-manage');main.classList.remove('field-manage');
  const view=libraryView(),wall=!selecting&&view!=='list';
  host.classList.toggle('lib-field',wall);
  host.classList.toggle('lib-list',!wall);
  if(!wall)stopSimpleGrid=fitLibraryGrid(grid);
  host.classList.toggle('lib-selecting',selecting);
  const edition=main.querySelector('#library-edition');
  if(edition)edition.disabled=!!selecting;
  main.classList.toggle('field-list',!wall);
  /* 2026-11-13 Blueprint multi-select: the bar floats over the grid, so picking no longer moves the capsule (no field-selecting) */
  const single=wall&&view!=='tracks'&&libraryNarrowed()&&grid.childElementCount===1&&grid.firstElementChild.hasAttribute('data-member-id');
  main.classList.toggle('field-single',single);
  if(single){
    stopField();grid.classList.add('field-feature');
    grid.firstElementChild.draggable=false;
    grid.querySelectorAll('img').forEach(img=>{img.draggable=false;});
    return;
  }
  if(wall){fieldify(grid,libraryNarrowed(),view==='tracks');return;}
  stopField();
  /* cards stay draggable: series-library cancels dragstart while picking, so leaving the mode in place needs no attribute writes */
  if(selecting)grid.querySelectorAll('img').forEach(node=>{node.draggable=false;});
}

// E237 Tools → restore Japanese: list library games that ship Japanese data, check one, then apply or undo.
/* Where to look for a game's Japanese release: fill in the site name or address between the quotes.
   Left empty, no search suggestion is shown. */
/* E525 language switch (KiriKiri / Unity setting, Steam language) wording for the restore dialog */
const lsWords={zh:{eng:{kirikiri:'KiriKiri',unity:'Unity'},
 restorable:n=>n.mode==='steam'?'可以切换：这个游戏的语言跟随 Steam，商店有日语。会把本机 Steam 里这个游戏的语言设为日本語（只改本地设置，先备份，可以还原）':'可以切换：游戏自带日文，'+lsEng(n,'zh')+' 的语言设置是 '+lsVal(n)+'，会改成日文（先备份，可以还原）',
 steam:n=>'这个游戏的语言跟随 Steam（现在是 '+(n.steamLanguage||'默认')+'），商店有日语。Steam 正在运行时 MeguLit 不能改：请在 Steam 库里右键这个游戏 → 属性 → 通用 → 语言，选「日本語」；或者完全退出 Steam 后回来点「恢复日文」',
 firstRun:()=>'游戏自带日文，但还没有生成设置文件。请先启动一次游戏到标题画面再退出，然后回来切换',applied:n=>n.engine?'已把游戏语言切换为日文':'已经恢复为日文',open:'打开 Steam 游戏页',done:n=>n.mode==='steam'?'已把 Steam 语言设为日本語，下次启动 Steam 后生效':'已切换为日文，下次启动游戏生效'},
 en:{eng:{kirikiri:'KiriKiri',unity:'Unity'},
 restorable:n=>n.mode==='steam'?'Switchable: this game follows the Steam language and the store lists Japanese. The game’s language in your local Steam is set to Japanese (local setting only, backed up, can be undone)':'Switchable: the game ships Japanese; its '+lsEng(n,'en')+' language setting is '+lsVal(n)+' and will be set to Japanese (backed up, can be undone)',
 steam:n=>'This game follows the Steam language (now '+(n.steamLanguage||'default')+') and the store lists Japanese. MeguLit cannot change it while Steam runs: in the Steam library right-click the game → Properties → General → Language → 日本語, or quit Steam completely and choose Restore Japanese',
 firstRun:()=>'The game ships Japanese but has not written its settings yet. Start it once to the title screen, quit, then switch here',applied:n=>n.engine?'Game language switched to Japanese':'Restored to Japanese',open:'Open Steam game page',done:n=>n.mode==='steam'?'Steam language set to Japanese; takes effect when Steam starts':'Switched to Japanese; takes effect the next time the game starts'},
 ja:{eng:{kirikiri:'KiriKiri',unity:'Unity'},
 restorable:n=>n.mode==='steam'?'切り替えられます：このゲームの言語は Steam に従い、ストアに日本語があります。この PC の Steam でゲームの言語を日本語にします（ローカル設定のみ、バックアップあり、元に戻せます）':'切り替えられます：ゲームに日本語が入っています。'+lsEng(n,'ja')+' の言語設定（'+lsVal(n)+'）を日本語にします（バックアップあり、元に戻せます）',
 steam:n=>'このゲームの言語は Steam に従います（現在 '+(n.steamLanguage||'既定')+'）。Steam 起動中は変更できません。Steam ライブラリでゲームを右クリック → プロパティ → 一般 → 言語 で「日本語」を選ぶか、Steam を完全に終了してから「日本語に戻す」を押してください',
 firstRun:()=>'日本語は入っていますが、設定ファイルがまだありません。一度ゲームをタイトル画面まで起動して終了してから切り替えてください',applied:n=>n.engine?'ゲームの言語を日本語に切り替えました':'日本語に戻してあります',open:'Steam のゲームページを開く',done:n=>n.mode==='steam'?'Steam の言語を日本語にしました。次に Steam を起動したとき有効になります':'日本語に切り替えました。次にゲームを起動したとき有効になります'}};
const lsEng=(n,l)=>(lsWords[l]||lsWords.zh).eng[n.engine]||n.engine||'';
const lsVal=n=>{const c=(n.changes||[])[0];return c?String(c.key)+' = '+String(c.from):'';};
import {steamLanguageHint} from './cn-version-guide.js';
function japaneseRestore(only){
/* 2026-12-14 a patch replaced the game's own files and kept the Japanese ones beside them (core/overlay-patch.cjs) */
const keptSome=(list,sep,more)=>list.slice(0,4).join(sep)+(list.length>4?more(list.length):'');
const keptPlaces=n=>[...new Set([...(n.backups||[]).map(b=>String(b.from).split(/[/\\]/)[0]),...(n.packs||[])])];
const keptWords={
 zh:n=>'这是汉化版：'+((n.backups||[]).length?'汉化补丁换掉了 '+keptSome(n.backups.map(b=>b.file),'、',c=>' 等 '+c+' 个文件')+'，日文原件还留在游戏目录里（'+keptSome(keptPlaces(n),'、',c=>' 等 '+c+' 处')+'）':'汉化补丁自带还原包 '+keptSome(n.packs||[],'、',c=>' 等 '+c+' 个'))+'。点「恢复日文」会先把现在的汉化文件移到 MeguLit 的备份文件夹，再把日文原件复制回去，补丁自己留的备份不动，随时可以还原',
 en:n=>'This is a Chinese build: '+((n.backups||[]).length?'the patch replaced '+keptSome(n.backups.map(b=>b.file),', ',c=>' and '+(c-4)+' more')+' and kept the Japanese files in the game folder ('+keptSome(keptPlaces(n),', ',c=>' and '+(c-4)+' more')+')':'the patch ships its own restore pack '+keptSome(n.packs||[],', ',c=>' and '+(c-4)+' more'))+'. Restore Japanese moves the Chinese files now in use into the MeguLit backup folder, then copies the Japanese files back; the patch\'s own backup is left as it is. Undo any time',
 ja:n=>'中国語版です：'+((n.backups||[]).length?'中国語パッチが '+keptSome(n.backups.map(b=>b.file),'、',c=>' など '+c+' 個')+' を置き換え、日本語の元ファイルをゲームフォルダーに残しています（'+keptSome(keptPlaces(n),'、',c=>' など '+c+' か所')+'）':'中国語パッチに復元用パック '+keptSome(n.packs||[],'、',c=>' など '+c+' 個')+' が付いています')+'。「日本語に戻す」で今の中国語ファイルを MeguLit のバックアップへ移し、日本語の元ファイルをコピーして戻します。パッチ自身のバックアップはそのまま残り、いつでも元に戻せます'};
const keptAny=n=>(n.backups||[]).length+(n.packs||[]).length>0;
/* the patch's uninstall or restore program that is not a readable archive (NSIS, Inno Setup): never started by MeguLit */
const uninstallerWords={
 zh:n=>'补丁带了卸载程序（'+keptSome(n.uninstallers,'、',c=>' 等 '+c+' 个')+'），MeguLit 不会运行它，也读不出里面的文件。要换回日文可以自己运行它，或者导入日文原版',
 en:n=>'The patch came with an uninstaller ('+keptSome(n.uninstallers,', ',c=>' and '+(c-4)+' more')+'). MeguLit will not run it and cannot read files out of it. To go back to Japanese, run it yourself or import the Japanese original',
 ja:n=>'パッチにアンインストーラー（'+keptSome(n.uninstallers,'、',c=>' など '+c+' 個')+'）が付いています。MeguLit はこれを実行せず、中のファイルも読み出せません。日本語に戻すには自分で実行するか、日本語の原版を取り込んでください'};
 const w={zh:{title:'换成日文',search:'搜索游戏',nomatch:'没有匹配的游戏',sub:'只给汉化版、英文版这类非日文版本用，日文原版不用点。游戏里还留着日文数据时，把显示的文字换回日文。会先备份，可以随时还原。请先关闭游戏',pick:'选择游戏',none:'库里没有找到带日文数据的游戏',check:'检测中…',apply:'恢复日文',
  undo:'还原',close:'关闭',working:'处理中…',
  st:{'steam-guide':n=>(lsWords[locale]||lsWords.zh).steam(n),'first-run':n=>(lsWords[locale]||lsWords.zh).firstRun(n),restorable:n=>n.adapter==='overlay-patch'?keptAny(n)?keptWords.zh(n):'这是汉化版（汉化补丁 '+(n.overlays||[]).join('、')+' 覆盖在原版上）。点「恢复日文」会先把汉化补丁移到 MeguLit 的备份文件夹，原版日文就会生效，随时可以还原':n.adapter==='language-switch'?(lsWords[locale]||lsWords.zh).restorable(n):n.adapter==='yuris-update'?'可以恢复：找到汉化补丁 '+n.files+' 个，会移到备份里，游戏改读自带的日文剧本':'可以恢复：'+n.files+' 个文件，'+n.cells.toLocaleString()+' 处文字',applied:n=>n?.adapter==='language-switch'?(lsWords[locale]||lsWords.zh).applied(n):'已经恢复为日文',
   translated:r=>'这是汉化版启动程序 '+String(r?.executable||'').split(/[/\\]/).pop()+(r?.original?'，日文原版就在同目录：直接启动 '+String(r.original||'').split(/[/\\]/).pop()+' 即可（游戏页的语言里可以切换）':'，同目录没找到日文原版程序；手上有日文原版的话，点「从日文原版导入」选它'),unsupported:()=>'这个游戏按语言分文件存放，暂不支持',none:r=>r?.reason==='NO_JAPANESE_TEXT'?'这份游戏文件里没有日文文本，换不回日文（Steam 版 CLANNAD 就是这样）':'这个版本的游戏文件里没有找到日文剧本，换不回日文',
   missing:()=>'找不到游戏目录','translated-only':()=>'这是纯汉化包，里面没有日文文字，需要另外获取日文数据',importable:()=>'这是纯汉化包，里面没有日文文字。有日文原版的话，点「从日文原版导入」选择原版的启动程序，会把原版剧本导进来（先备份，可以还原）',
   imported:()=>'已从日文原版导入剧本'},
  done:n=>'已恢复 '+n.applied+' 个文件',undone:n=>n.skipped.length?'已还原 '+n.restored+' 个，'+n.skipped.length+' 个文件被游戏更新改过，保留未动':'已还原 '+n.restored+' 个文件',import:'从日文原版导入',
   imported:n=>'已导入 '+n.imported+' 个剧本文件，之后会用日文原版启动',errs:{IMPORT_SOURCE_NOT_JAPANESE:'请选择日文原版的启动程序，不要选汉化版',IMPORT_SOURCE_SAME_FOLDER:'请选择另一个文件夹里的日文原版',IMPORT_SOURCE_NO_SCRIPT:'这个文件夹里没有剧本文件（nss.npa），请选择完整的日文原版',
   IMPORT_EXE_CONFLICT:'游戏目录里已有同名但内容不同的程序，没有导入',IMPORT_SOURCE_NEEDS_LICENCE:'选的日文原版程序需要 Steam（或其他正版验证）才能启动，而你现在的游戏不需要。复制过来游戏会打不开，所以没有导入，游戏文件夹没有任何改动。请选择一份能直接启动的日文原版',IMPORT_FILE_TOO_LARGE:'剧本文件太大，没有导入',GAME_RUNNING:'游戏正在运行，请先关闭游戏',NOTHING_TO_RESTORE:'没有需要恢复的内容',NOT_APPLIED:'这个游戏还没有恢复过'}},
  en:{title:'Switch to Japanese',search:'Search games',nomatch:'No matching game',sub:'Only for Chinese, English and other translated releases; a Japanese release does not need it. When the game still has its Japanese text, switch the displayed text back to Japanese. Backed up first; undo any time. Close the game first',
   pick:'Game',none:'No game in the library ships Japanese data',check:'Checking…',apply:'Restore Japanese',undo:'Undo',close:'Close',working:'Working…',
  st:{'steam-guide':n=>(lsWords[locale]||lsWords.zh).steam(n),'first-run':n=>(lsWords[locale]||lsWords.zh).firstRun(n),restorable:n=>n.adapter==='overlay-patch'?keptAny(n)?keptWords.en(n):'This is a Chinese build (the patch '+(n.overlays||[]).join(', ')+' lies over the Japanese release). Restore Japanese moves the patch into the MeguLit backup folder so the Japanese release shows again; undo any time':n.adapter==='language-switch'?(lsWords[locale]||lsWords.zh).restorable(n):n.adapter==='yuris-update'?'Restorable: '+n.files+' Chinese patch archive(s) will be moved to the backup so the game reads its own Japanese scripts':'Restorable: '+n.files+' files, '+n.cells.toLocaleString()+' strings',
   applied:n=>n?.adapter==='language-switch'?(lsWords[locale]||lsWords.zh).applied(n):'Restored to Japanese',translated:r=>'This is a Chinese translation launcher ('+String(r?.executable||'').split(/[/\\]/).pop()+(r?.original?'). The Japanese original is in the same folder: start '+String(r.original||'').split(/[/\\]/).pop()+' (switch it under the game page language)':'). No Japanese launcher in its folder; if you have the Japanese original, use Import from Japanese original'),unsupported:()=>'This game stores each language in separate files; not supported yet',none:r=>r?.reason==='NO_JAPANESE_TEXT'?'These game files contain no Japanese text, so there is nothing to switch back to (the Steam CLANNAD is like this)':'No Japanese script was found in this release’s game files, so it cannot be switched back to Japanese',
   missing:()=>'Game folder not found','translated-only':()=>'This is a Chinese-only package with no Japanese text in it. The Japanese data has to come from elsewhere',importable:()=>'This is a Chinese-only package with no Japanese text. If you have the Japanese release, choose Import from Japanese release and pick its game program; its script files are copied in (backed up, can be undone)',
   imported:()=>'Script imported from the Japanese release'},
  done:n=>'Restored '+n.applied+' files',undone:n=>n.skipped.length?'Undid '+n.restored+'; '+n.skipped.length+' files changed by a game update were left alone':'Undid '+n.restored+' files',
   import:'Import from Japanese release',imported:n=>'Imported '+n.imported+' script files; the game now starts from the Japanese program',errs:{IMPORT_SOURCE_NOT_JAPANESE:'Pick the Japanese release’s game program, not a translated one',
   IMPORT_SOURCE_SAME_FOLDER:'Pick the Japanese release in another folder',IMPORT_SOURCE_NO_SCRIPT:'That folder has no script file (nss.npa); pick a complete Japanese release',
   IMPORT_EXE_CONFLICT:'A different program with the same name is already in the game folder; nothing imported',IMPORT_SOURCE_NEEDS_LICENCE:'The Japanese program you picked only starts with Steam (or another licence check), which your copy does not need. Copied over, the game would not start, so nothing was imported and the game folder is unchanged. Pick a Japanese original that starts on its own',IMPORT_FILE_TOO_LARGE:'Script file too large; nothing imported',
   GAME_RUNNING:'The game is running; close it first',NOTHING_TO_RESTORE:'Nothing to restore',NOT_APPLIED:'This game has not been restored'}},
  ja:{title:'日本語版へ',search:'ゲームを検索',nomatch:'一致するゲームがありません',sub:'中国語版・英語版など翻訳版のためのツールで、日本語版では不要です。ゲームに日本語データが残っていれば、表示テキストを日本語に戻します。先にバックアップし、いつでも元に戻せます。先にゲームを閉じてください',pick:'ゲーム',none:'日本語データを含むゲームが見つかりません',
   check:'確認中…',apply:'日本語に戻す',undo:'元に戻す',close:'閉じる',working:'処理中…',
  st:{'steam-guide':n=>(lsWords[locale]||lsWords.zh).steam(n),'first-run':n=>(lsWords[locale]||lsWords.zh).firstRun(n),restorable:n=>n.adapter==='overlay-patch'?keptAny(n)?keptWords.ja(n):'中国語版です（中国語パッチ '+(n.overlays||[]).join('、')+' が日本語版に上書きされています）。「日本語に戻す」でパッチを MeguLit のバックアップへ移し、日本語版が表示されます。いつでも元に戻せます':n.adapter==='language-switch'?(lsWords[locale]||lsWords.zh).restorable(n):n.adapter==='yuris-update'?'復元できます：中国語パッチ '+n.files+' 個をバックアップへ移し、ゲーム本来の日本語スクリプトを読ませます':'復元できます：'+n.files+' ファイル、'+n.cells.toLocaleString()+' 箇所',
   applied:n=>n?.adapter==='language-switch'?(lsWords[locale]||lsWords.zh).applied(n):'日本語に戻してあります',translated:r=>'中国語訳の起動プログラムです（'+String(r?.executable||'').split(/[/\\]/).pop()+(r?.original?'）。日本語版は同じフォルダにあります：'+String(r.original||'').split(/[/\\]/).pop()+' を起動してください':'）。同じフォルダに日本語版が見つかりません。日本語版をお持ちなら「日本語版から取り込む」で選んでください'),unsupported:()=>'言語ごとにファイルが分かれているため、まだ対応していません',none:r=>r?.reason==='NO_JAPANESE_TEXT'?'このゲームファイルには日本語テキストが入っていないため、日本語に戻せません（Steam 版 CLANNAD など）':'この版のゲームファイルに日本語のシナリオが見つからないため、日本語に戻せません',
   missing:()=>'ゲームフォルダが見つかりません','translated-only':()=>'中国語だけのパッケージで、日本語テキストが入っていません。日本語データを別に用意する必要があります',importable:()=>'中国語だけのパッケージで、日本語テキストが入っていません。日本語版があれば「日本語版から取り込む」で実行ファイルを選ぶと、シナリオを取り込みます（バックアップあり、元に戻せます）',
   imported:()=>'日本語版からシナリオを取り込みました'},
  done:n=>n.applied+' ファイルを戻しました',undone:n=>n.skipped.length?n.restored+' ファイルを戻しました。更新で変わった '+n.skipped.length+' ファイルはそのままです':n.restored+' ファイルを元に戻しました',import:'日本語版から取り込む',
   imported:n=>n.imported+' 個のシナリオファイルを取り込みました。今後は日本語版で起動します',errs:{IMPORT_SOURCE_NOT_JAPANESE:'中国語版ではなく日本語版の実行ファイルを選んでください',IMPORT_SOURCE_SAME_FOLDER:'別のフォルダにある日本語版を選んでください',
   IMPORT_SOURCE_NO_SCRIPT:'シナリオファイル（nss.npa）がありません。完全な日本語版を選んでください',IMPORT_EXE_CONFLICT:'同じ名前の別の実行ファイルがあるため取り込みませんでした',IMPORT_SOURCE_NEEDS_LICENCE:'選んだ日本語版の実行ファイルは Steam（または他の認証）がないと起動できず、今のゲームには不要なものです。コピーすると起動できなくなるため取り込まず、ゲームフォルダーは変更していません。単体で起動できる日本語版を選んでください',IMPORT_FILE_TOO_LARGE:'ファイルが大きすぎるため取り込みませんでした',
   GAME_RUNNING:'ゲームが起動中です。先に閉じてください',NOTHING_TO_RESTORE:'戻す内容がありません',NOT_APPLIED:'まだ戻していません'}}};
 const t=w[locale]||w.zh;
 /* 2026-12-14 (owner: 扫描文件夹 folded into 恢复日文; most users never understood it): when the quick check finds nothing the
    window checks the game folder by itself, then offers one 恢复日文 button or says plainly where the Japanese release comes from */
 const fw=({zh:{checking:'正在检查游戏文件夹里有没有日文剧本…',found:n=>'在游戏文件夹里找到了日文剧本（'+n.toLocaleString('zh-CN')+' 句），点「恢复日文」就能换回日文，随时可以还原',readOnly:n=>'游戏文件夹里有日文剧本（'+n.toLocaleString('zh-CN')+' 句），但这种格式还不能自动换回日文',seen:'MeguLit 读这部游戏时见过日文正文，这个版本应该本来就显示日文，不需要换',sep:'。'},
  en:{checking:'Checking the game folder for a Japanese script…',found:n=>'Found the Japanese script in the game folder ('+n.toLocaleString('en-US')+' lines). Choose Restore Japanese to switch back; undo any time',readOnly:n=>'The game folder has a Japanese script ('+n.toLocaleString('en-US')+' lines), but this format cannot be switched back automatically yet',seen:'MeguLit has already read Japanese dialogue from this game, so this release most likely shows Japanese already; nothing to switch',sep:'. '},
  ja:{checking:'ゲームフォルダーに日本語のシナリオがあるか確認しています…',found:n=>'ゲームフォルダーに日本語のシナリオが見つかりました（'+n.toLocaleString('ja-JP')+' 行）。「日本語に戻す」で戻せます。いつでも元に戻せます',readOnly:n=>'ゲームフォルダーに日本語のシナリオ（'+n.toLocaleString('ja-JP')+' 行）がありますが、この形式はまだ自動では戻せません',seen:'MeguLit はこのゲームで日本語の本文を読み取っています。この版はもともと日本語表示のはずなので、切り替えは不要です',sep:'。'}})[locale]||null;
 const osw=originalScanWords(locale);
 t.st['steam-language-pack']=r=>steamLanguageHint(locale,r.current,r.steamJapanese);
 /* 2026-12-19 one launcher and one archive set per language (core/language-file-sets.cjs): only the program that starts changes */
 const setWords=(()=>{const b=p=>String(p||'').split(/[/\\]/).pop();return {
  zh:{restorable:n=>'这个游戏每种语言各有一个启动程序和一组数据文件，现在用 '+b(n.executable)+' 启动。点「恢复日文」改用 '+b(n.japanese)+' 启动，游戏文件一个都不改，随时可以还原',applied:n=>'现在用日文版 '+b(n.japanese)+' 启动'+(n.translated?'，点「还原」换回 '+b(n.translated):''),done:r=>'之后用 '+r.launcher+' 启动',undone:r=>'已换回 '+r.launcher+' 启动'},
  en:{restorable:n=>'Each language of this game has its own program and data files; it starts from '+b(n.executable)+' now. Restore Japanese starts it from '+b(n.japanese)+' instead. No game file changes, and you can undo any time',applied:n=>'Starts from the Japanese '+b(n.japanese)+(n.translated?'; Undo goes back to '+b(n.translated):''),done:r=>'The game now starts from '+r.launcher,undone:r=>'Back to starting from '+r.launcher},
  ja:{restorable:n=>'このゲームは言語ごとに起動プログラムとデータファイルが分かれています。いまは '+b(n.executable)+' で起動します。「日本語に戻す」で '+b(n.japanese)+' から起動するようにします。ゲームのファイルは変更せず、いつでも元に戻せます',applied:n=>'日本語版の '+b(n.japanese)+' で起動します'+(n.translated?'。「元に戻す」で '+b(n.translated)+' に戻ります':''),done:r=>'これからは '+r.launcher+' で起動します',undone:r=>r.launcher+' での起動に戻しました'}};})();
 const d=modal(`<header class="jr-head">${only?'':`<span class="jr-eyebrow">${({zh:'工具',en:'Tool',ja:'ツール'})[locale]||'工具'}</span>`}<h2 id="jr-title">${only?originalLabel(locale):t.title}</h2>${only?`<p class="jr-game">${esc(only.title||'')}</p>`:`<p class="settings-help">${t.sub}</p>`}</header><p class="tool-key-note">${only?(({zh:'Steam 上只显示中文 / 英文的游戏，要先在这里恢复日文',en:'Steam games that only show Chinese or English need this first',ja:'Steam 版で中国語・英語しか出ないゲームは先にここで戻してください'})[locale]||''):(({zh:'在 Steam 买的、只显示中文 / 英文的游戏（比如 Key 社的 Summer Pockets），一定要先运行这个工具，否则 MeguLit 读到的是中文或英文，用不了',en:'Games bought on Steam that only show Chinese or English (such as Key’s Summer Pockets) must go through this tool first, otherwise MeguLit only gets the translated text',ja:'Steam 版で中国語・英語しか表示されないゲーム（Key の Summer Pockets など）は、先にこのツールを実行してください。実行しないと翻訳文しか取得できません'})[locale]||'')}</p><div data-jr-body><p class="muted">${t.check}</p></div><div class="dialog-actions"><button type="button" class="secondary jr-close" data-jr-close>${t.close}</button><button type="button" class="secondary" data-jr-undo hidden>${t.undo}</button><button type="button" class="primary" data-jr-import hidden>${t.import}</button><button type="button" class="secondary" data-jr-steam hidden>${(lsWords[locale]||lsWords.zh).open}</button><button type="button" class="primary" data-jr-apply hidden>${t.apply}</button></div>`);
 d.setAttribute('aria-labelledby','jr-title');
 d.classList.add('jr-dialog'); /* E271 (user: the window behind the tool card needs the same care) */
 d.showModal();d.querySelector('[data-jr-close]').onclick=()=>void closeOwned();
 const body=d.querySelector('[data-jr-body]'),applyBtn=d.querySelector('[data-jr-apply]'),undoBtn=d.querySelector('[data-jr-undo]'),importBtn=d.querySelector('[data-jr-import]'),steamBtn=d.querySelector('[data-jr-steam]');
  let id='';
 let scanFlow=null,legacyBusy=0,closing=false,detailChanged=false,scanReady=false,scanning=null;const checked=new Map();
 const program=document.createElement('section');program.className='jr-program';
 if(only)d.insertBefore(program,body);
 async function restoreChanged(){
  if(!only)return;
  detailChanged=true;
  await only.onActivity?.();
 }
 const slot=document.createElement('div');slot.dataset.jrFolderScan='';d.insertBefore(slot,d.querySelector('.dialog-actions'));
 const refreshLocks=()=>{const busy=!!scanFlow?.busy()||legacyBusy>0;for(const b of [applyBtn,undoBtn,importBtn,steamBtn])b.disabled=busy;
  body.querySelectorAll('.jr-grid button,.jr-import button,[data-jr-auto-off],[data-jr-auto-undo]').forEach(b=>{b.disabled=busy;});slot.inert=legacyBusy>0;program.inert=busy;};
 const restoreApi=async(action,params)=>{
  if(['jp_restore_detect','jp_restore_list','jp_auto_status','home'].includes(action))return api(action,params);
  if(!d.open||legacyBusy||scanFlow?.busy()||params?.id!==id)throw Error('ORIGINAL_SCAN_BUSY');
  if(['jp_restore_apply','jp_restore_undo','jp_import_apply'].includes(action))return scanFlow.runExisting(action,params);
  legacyBusy++;refreshLocks();
  try{
   const result=await api(action,params);
   if(['jp_import_apply','jp_auto_undo'].includes(action))await restoreChanged();
   return result;
  }finally{legacyBusy--;refreshLocks();}
 };
 /* a restore, undo or import carries on in the service after the window closes; its toast and the page refresh still come */
 async function closeOwned(){if(closing||legacyBusy)return;if(scanFlow?.busy()&&scanFlow.state().operation!=='scan'){d.close();return;}if(!scanFlow?.canClose())return;closing=true;
  const complete=await scanFlow.dispose();if(complete)d.close();else{closing=false;fail(Error('ORIGINAL_SCAN_CLEANUP_INCOMPLETE'));}}
 d.addEventListener('cancel',event=>{event.preventDefault();void closeOwned();});
 d.addEventListener('click',event=>{if(event.target!==d)return;const r=d.getBoundingClientRect();if(event.clientX>=r.left&&event.clientX<=r.right&&event.clientY>=r.top&&event.clientY<=r.bottom)return;
  event.preventDefault();event.stopImmediatePropagation();void closeOwned();},true);
 d.addEventListener('click',event=>{if((scanFlow?.busy()||legacyBusy)&&event.target.closest?.('[data-jr-import-panel],[data-jr-auto-undo],[data-jr-auto-off]')){event.preventDefault();event.stopImmediatePropagation();}},true);
 d.addEventListener('close',()=>{void scanFlow?.dispose();if(detailChanged)Promise.resolve(only.onChanged?.()).catch(()=>fail(Error('ORIGINAL_SCAN_REFRESH_FAILED')));},{once:true});
 const autoLine=on=>{const line=body.querySelector('[data-jr-auto]');if(line)line.style.display=on?'':'none';};
 const writing=state=>{const status=body.querySelector('[data-jr-status]');if(!status)return;
  /* a status read that failed: this line says why instead of still saying 正在…, and the folder view below offers the retry */
  if(state.phase==='error'&&state.pendingJob){status.dataset.state='none';status.textContent=originalScanPresentation(state,locale).status;return;}
  if(state.phase!=='applying')return;status.dataset.state='checking';status.textContent=state.operation==='undo'?osw.undoing:osw.applying;
  applyBtn.hidden=undoBtn.hidden=importBtn.hidden=steamBtn.hidden=true;body.querySelector('[data-jp-fetch-card]')?.remove();autoLine(false);};
 scanFlow=mountOriginalScan(slot,{api,locale,compact:true,onState:state=>{refreshLocks();writing(state);},onRefreshError:code=>fail(Error(code)),onApplied:async()=>{await restoreChanged();model=await api('home');if(!d.open&&only)await only.onChanged?.();await show();refreshLocks();}});

 const fail=e=>{const c=typeof e==='string'?e:e?.message;toast(t.errs[c]||launchReason(c,locale)||errorMessage(e));};
 /* E328 the files moved aside were the translation patch: say when zero-latency translation now uses it */
 const zeroNote=r=>r?.patch?({zh:'；被换下的汉化补丁已用作零延迟翻译',en:'; the translation patch that was moved aside now gives zero-latency translation',ja:'。外した中国語パッチをゼロ遅延翻訳に使います'})[locale]||'':'';
 /* the card for a release with no Japanese script: the one-step switch to the Japanese original when the service is sure
    (jp_fetch_absence absent true), the list entries, and the import of a Japanese original the user has; when MeguLit has
    already read Japanese from this game (absent false) it says so instead */
 const offerJapanese=(r,expected,status)=>import('./japanese-fetch.js').then(async m=>{const a=await api('jp_fetch_absence',{id}).catch(()=>null);if(!d.open||id!==expected||scanFlow.busy())return;body.querySelector('[data-jp-fetch-card]')?.remove();
  if(a?.absent===false){status.textContent=fw.seen;return;}
  const name=only?.title||model.games.find(game=>game.id===id)?.title||'',have=importBtn.hidden?null:()=>importBtn.click(),changed=async()=>{await restoreChanged();if(d.open)show();},launch=()=>{d.close();startGame(id);};
  status.after(m.japaneseFetchCard({locale,evidence:a?.evidence?.length?a.evidence:[r.reason,r.state].filter(Boolean),onHave:have,onAuto:()=>m.openJapaneseFetch({api,locale,id,title:name,onHave:have,onLaunch:launch,onChanged:changed}),
   onOriginal:a?.absent===true?()=>m.switchToOriginal({api,locale,id,title:name,onLaunch:launch,onChanged:changed}):null,onSites:()=>{d.close();openRemoteStorage();}}));}).catch(()=>{});
 /* the quick check found nothing: read the game folder (read-only, in the service's worker) once for this game */
 /* a result that cannot be restored is kept for this window; a restorable one is read again, since 恢复日文 needs its fresh token */
 const checkFolder=async(r,expected,status)=>{let preview=checked.get(expected);
  if(preview===undefined){status.dataset.state='checking';status.textContent=fw.checking;
   try{scanning=scanFlow.scan();preview=await scanning;}catch{preview=null;}finally{scanning=null;}
   if(preview===false)return;if(!(preview?.canRestore&&preview.local>0))checked.set(expected,preview);}
  if(!d.open||id!==expected)return;
  if(preview?.canRestore&&preview.local>0){importBtn.hidden=true;scanFound(preview,status);return;}
  status.dataset.state='none';status.textContent=preview?.state==='read-only'?fw.readOnly(preview.japanese):(t.st[r.state]||t.st.none)(r);offerJapanese(r,expected,status);};
 const scanFound=(preview,status)=>{status.dataset.state='restorable';scanReady=true;applyBtn.hidden=false;
  status.textContent=fw.found(preview.japanese)+fw.sep+(restoreEstimate(preview.sources.reduce((sum,f)=>sum+2*f.bytes,0),locale)||osw.quick);refreshLocks();};
 const show=async()=>{const expected=id;if(!d.open)return;scanReady=false;applyBtn.hidden=undoBtn.hidden=importBtn.hidden=steamBtn.hidden=true;const status=body.querySelector('[data-jr-status]');status.dataset.state='checking';status.textContent=t.check;
  if(scanFlow.busy()){const busy=scanFlow.state();if(busy.phase==='applying')writing(busy);else status.textContent=fw.checking;return;}autoLine(true);
  try{const r=await restoreApi('jp_restore_detect',{id});if(!d.open||id!==expected)return;status.dataset.state=t.st[r.state]?r.state:'none';status.textContent=(t.st[r.state]||t.st.none)(r);
   if(r.uninstallers?.length)status.textContent+=({zh:'。',en:'. ',ja:'。'})[locale]+(uninstallerWords[locale]||uninstallerWords.zh)(r);
   /* 2026-12-12 U5: the Steam note only where Steam matters; J: a release without Japanese gets the 自动获取日文数据 card, not a dead end */
   const keyNote=d.querySelector('.tool-key-note');if(only&&keyNote)keyNote.hidden=!(r.appid||r.adapter==='language-switch'||r.state==='steam-guide'||r.state==='steam-language-pack');
   body.querySelector('[data-jp-fetch-card]')?.remove();
   if(r.state==='restorable')status.textContent+=fw.sep+(restoreEstimate(r.bytes,locale)||osw.quick);
   /* translated-only and importable rest on the program's name alone (a _chs launcher) while the folder can still hold the
      Japanese script (#2301 review): the folder is checked for them too */
   if(['none','translated-only','importable'].includes(r.state)&&r.reason!=='NO_JAPANESE_TEXT')void checkFolder(r,expected,status);
   else if(['translated-only','importable','none'].includes(r.state))offerJapanese(r,expected,status);
   if(r.chinese)status.textContent=siglusStoryStatus(locale,status.textContent,r);
   applyBtn.hidden=r.state!=='restorable';steamBtn.hidden=!(r.adapter==='language-switch'&&r.appid&&(r.state==='steam-guide'||r.mode==='steam'));
   const canUndo=['imported','applied','applied-unverified'].includes(r.state);
   undoBtn.hidden=!canUndo;jpAutoLine(status,id,show,restoreApi,()=>d.open&&id===expected,refreshLocks);
   importBtn.hidden=canUndo||r.adapter==='language-switch'&&!['language-unverified','language-setting','already','first-run'].includes(r.state);}catch(e){if(id===expected&&d.open){status.dataset.state='';status.textContent='';fail(e);}}finally{refreshLocks();}};
 /* the progress bar under the status shows the work; the toast comes even when the window was closed meanwhile */
 const run=async(start,message)=>{if(scanFlow.busy()||legacyBusy)return;applyBtn.disabled=undoBtn.disabled=true;
  try{const r=await start();if(r)toast(message(r)+zeroNote(r));}catch(e){fail(e);}finally{refreshLocks();show();}};
 applyBtn.onclick=()=>{if(scanReady){if(scanFlow.requestRestore())run(()=>scanFlow.confirm(),t.done);return;}
  run(()=>restoreApi('jp_restore_apply',{id}),r=>r?.adapter==='language-file-set'?(setWords[locale]||setWords.zh).done(r):r?.mode?(lsWords[locale]||lsWords.zh).done(r):t.done(r));};
 steamBtn.onclick=()=>restoreApi('jp_restore_steam',{id}).catch(fail);
 /* E280: Chinese-only package, the user picks the Japanese original's program and its script archives are copied in */
 /* E327 import from a Japanese original the user already has: an archive (zip/7z/rar), its game program or its folder.
    The files to swap are listed first; nothing is written until the user confirms. Nitroplus Chinese-only packages keep
    the E280 program pick. */
 const iw=({zh:{lead:'选择你手上的日文原版：可以是下载好的压缩包（zip / 7z / rar）、它的启动程序，或者解压后的文件夹。MeguLit 会先列出要换的文件，确认后才替换；被换下的文件都会备份，可以一键还原',file:'选压缩包或程序',folder:'选文件夹',
  title:'选择日文原版的压缩包（zip / 7z / rar）或启动程序',reading:'正在读取（压缩包较大时需要解压，请稍等）…',sum:p=>'将替换 '+p.replace.length+' 个文件，新增 '+p.add.length+' 个，把 '+p.remove.length+' 个汉化补丁移到备份'+(p.exe?'；之后用 '+p.exe+' 启动':''),
  list:'查看文件列表',confirm:'确认导入',cancel:'取消',done:n=>'已导入：替换 '+n.replaced+' 个，新增 '+n.added+' 个，移走 '+n.removed+' 个',kinds:{replace:'替换',add:'新增',remove:'移到备份'},errs:{
  IMPORT_SOURCE_NO_MATCH:'没在里面找到这个游戏的文件，请确认选的是同一部作品的日文原版',IMPORT_SAYA_NEEDS_PAK:'Steam 版沙耶之歌要从 2003 年日文原版移植剧本：请选原版文件夹（里面有 script.pak 和 saya.exe）或它的压缩包',SAYA_VERIFY_HASH:'生成的日文剧本校验失败，游戏文件没有改动',PAK_DATA:'2003 年日文原版的 script.pak 已损坏，读不出剧本，游戏文件没有改动。请从原版光盘或安装目录重新拷贝 script.pak',NPK_DATA:'游戏的 script.npk 已损坏，读不出剧本，游戏文件没有改动。请在 Steam 里验证游戏文件完整性后再试',NPK_INDEX:'游戏的 script.npk 已损坏，读不出剧本，游戏文件没有改动。请在 Steam 里验证游戏文件完整性后再试',
  RESTORE_HASH_MISMATCH:'还原后的 script.npk 和备份的原文件不一致，请勿启动游戏并反馈',IMPORT_DISC_UNREADABLE:'读不出这个光盘镜像的内容，可以先用虚拟光驱挂载后选里面的文件夹',IMPORT_DISC_INSTALLER:'这张光盘里是安装程序，请先安装游戏再选安装好的文件夹',
  IMPORT_DISC_IMAGE:'这是光盘镜像，请选择镜像文件进入挂载安装流程，装好后再选择游戏目录',IMPORT_SOURCE_TYPE:'请选择压缩包（zip / 7z / rar）、游戏程序或文件夹',
  IMPORT_SOURCE_MISSING:'找不到选择的文件',IMPORT_EXTRACT_FAILED:'解压失败（可能有密码或文件损坏），可以先自己解压，再选解压后的文件夹',IMPORT_EXTRACT_TIMEOUT:'压缩包太大，解压超时了，可以先自己解压，再选解压后的文件夹',IMPORT_ARCHIVE_PATH:'压缩包或目标文件夹的名字里有系统读不了的字，又在网络位置或不支持链接的盘上：把压缩包改成英文名，或者先复制到本机硬盘',IMPORT_TOO_LARGE:'需要新增的文件超过 4 GB，看起来不是同一个游戏，没有导入',IMPORT_TOO_MANY_FILES:'文件太多，看起来选的不是单个游戏',
  NOTHING_TO_IMPORT:'日文原版和现在的文件一样，不需要导入',ALREADY_IMPORTED:'已经导入过，先还原再重新导入'}},
  en:{lead:'Pick the Japanese release you have: a downloaded archive (zip / 7z / rar), its game program, or its unpacked folder. MeguLit lists the files to swap first and only replaces them after you confirm; every replaced file is backed up and can be undone',
   file:'Archive or program',folder:'Folder',title:'Pick the Japanese release archive (zip / 7z / rar) or game program',reading:'Reading (large archives take a moment to unpack)…',
   sum:p=>'Replaces '+p.replace.length+' files, adds '+p.add.length+', moves '+p.remove.length+' Chinese patch files to the backup'+(p.exe?'; then starts with '+p.exe:''),
   list:'Show files',confirm:'Import',cancel:'Cancel',done:n=>'Imported: '+n.replaced+' replaced, '+n.added+' added, '+n.removed+' moved aside',kinds:{replace:'replace',
   add:'add',remove:'move aside'},errs:{IMPORT_SOURCE_NO_MATCH:'No files of this game were found there; pick the Japanese release of the same title',IMPORT_SAYA_NEEDS_PAK:'Steam The Song of Saya takes its Japanese script from the 2003 release: pick that folder (with script.pak and saya.exe) or its archive',
   SAYA_VERIFY_HASH:'The generated Japanese script failed its check; game files were not changed',PAK_DATA:'The 2003 Japanese script.pak is damaged and its script cannot be read; game files were not changed. Copy script.pak again from the original disc or install folder',NPK_DATA:'The script.npk of the game is damaged and its script cannot be read; game files were not changed. Verify the game files in Steam and try again',NPK_INDEX:'The script.npk of the game is damaged and its script cannot be read; game files were not changed. Verify the game files in Steam and try again',RESTORE_HASH_MISMATCH:'The restored script.npk does not match the backed-up original; do not start the game and report this',
   IMPORT_DISC_UNREADABLE:'This disc image could not be read; mount it with a virtual drive and pick the folder inside',IMPORT_DISC_INSTALLER:'This disc holds an installer; install the game first and pick the installed folder',
   IMPORT_DISC_IMAGE:'Choose the disc image to mount it and open its installer, then select the installed game folder',
   IMPORT_SOURCE_TYPE:'Pick an archive (zip / 7z / rar), the game program or a folder',IMPORT_SOURCE_MISSING:'The selected file was not found',IMPORT_EXTRACT_FAILED:'Could not unpack (password or damaged archive); unpack it yourself and pick the folder',IMPORT_EXTRACT_TIMEOUT:'The archive took too long to unpack; unpack it yourself and pick the folder',IMPORT_ARCHIVE_PATH:'The archive or target folder name has characters Windows cannot pass on here, and it is on a network location or a drive without links: rename it with plain letters, or copy it to a local drive first',
   IMPORT_TOO_LARGE:'More than 4 GB would be added, which does not look like the same game; nothing imported',IMPORT_TOO_MANY_FILES:'Too many files; that does not look like a single game',
   NOTHING_TO_IMPORT:'The Japanese release matches the current files; nothing to import',ALREADY_IMPORTED:'Already imported; undo first to import again'}},
  ja:{lead:'お手元の日本語版を選んでください：ダウンロードした圧縮ファイル（zip / 7z / rar）、実行ファイル、または展開済みフォルダ。差し替えるファイルを先に一覧表示し、確認後に置き換えます。置き換えたファイルはバックアップされ、元に戻せます',file:'圧縮ファイル・実行ファイル',
   folder:'フォルダ',title:'日本語版の圧縮ファイル（zip / 7z / rar）または実行ファイルを選択',reading:'読み込み中（大きな圧縮ファイルは展開に時間がかかります）…',sum:p=>p.replace.length+' ファイルを置き換え、'+p.add.length+' 個を追加、中国語パッチ '+p.remove.length+' 個をバックアップへ移動'+(p.exe?'。以後 '+p.exe+' で起動':''),
   list:'ファイル一覧',confirm:'取り込む',cancel:'キャンセル',done:n=>'取り込み完了：置き換え '+n.replaced+'、追加 '+n.added+'、移動 '+n.removed,kinds:{replace:'置き換え',add:'追加',remove:'移動'},errs:{
   IMPORT_SOURCE_NO_MATCH:'このゲームのファイルが見つかりません。同じ作品の日本語版を選んでください',IMPORT_SAYA_NEEDS_PAK:'Steam 版『沙耶の唄』は 2003 年の日本語版からシナリオを移植します。script.pak と saya.exe のあるフォルダかその圧縮ファイルを選んでください',
   SAYA_VERIFY_HASH:'生成した日本語シナリオの検証に失敗しました。ゲームファイルは変更していません',PAK_DATA:'2003 年日本語版の script.pak が壊れていて、シナリオを読み込めません。ゲームファイルは変更していません。元のディスクかインストール先から script.pak をもう一度コピーしてください',NPK_DATA:'ゲームの script.npk が壊れていて、シナリオを読み込めません。ゲームファイルは変更していません。Steam でゲームファイルの整合性を確認してから、もう一度お試しください',NPK_INDEX:'ゲームの script.npk が壊れていて、シナリオを読み込めません。ゲームファイルは変更していません。Steam でゲームファイルの整合性を確認してから、もう一度お試しください',RESTORE_HASH_MISMATCH:'復元した script.npk がバックアップの元ファイルと一致しません。ゲームを起動せず報告してください',IMPORT_DISC_UNREADABLE:'このディスクイメージを読めません。仮想ドライブでマウントして中のフォルダを選んでください',
   IMPORT_DISC_INSTALLER:'このディスクはインストーラーです。先にインストールしてからインストール先のフォルダを選んでください',IMPORT_DISC_IMAGE:'ディスクイメージを選んでマウントとインストールを進め、完了後にゲームのフォルダーを選んでください',
   IMPORT_SOURCE_TYPE:'圧縮ファイル（zip / 7z / rar）、実行ファイル、フォルダのいずれかを選んでください',IMPORT_SOURCE_MISSING:'選択したファイルが見つかりません',IMPORT_EXTRACT_FAILED:'展開できませんでした（パスワード付きか破損）。先に展開してフォルダを選んでください',IMPORT_EXTRACT_TIMEOUT:'圧縮ファイルが大きく、展開が時間切れになりました。先に展開してフォルダを選んでください',IMPORT_ARCHIVE_PATH:'圧縮ファイルか展開先の名前にシステムが扱えない文字があり、ネットワーク上かリンクを作れないドライブにあります。英数字の名前に変えるか、ローカルのドライブにコピーしてください',
   IMPORT_TOO_LARGE:'追加が 4 GB を超えるため、同じゲームではなさそうです。取り込みませんでした',IMPORT_TOO_MANY_FILES:'ファイルが多すぎます。単体のゲームではなさそうです',NOTHING_TO_IMPORT:'日本語版と現在のファイルが同じため、取り込む必要はありません',
   ALREADY_IMPORTED:'取り込み済みです。元に戻してから再度取り込んでください'}}})[locale]||null;
 const archiveWords=({
  zh:{lead:'也可选择未加密的 Nitroplus .npa，或仅含这一个档案的 ZIP。必须与当前版本的脚本结构吻合',file:'选 NPA、压缩包或程序',title:'选择日文 NPA、压缩包或启动程序',
   counts:c=>'日文正文 '+c.japaneseLines+' 条，已配对 '+c.paired+' 条，未配对 '+c.missing+' 条',done:'已替换并校验剧本和本地译文索引，启动后的正文语言待确认',stale:'导入文件或译文索引未通过校验，请检查后使用「还原」',
   resources:'找到日文数据，当前启动程序读取的正文语言尚未验证',setting:'语言设置显示为日文，游戏实际显示的正文语言尚未验证',unverified:'找到语言设置，暂未确认可以切换到日文正文',saved:'已写入语言设置，启动后的正文语言待确认',
   errors:{IMPORT_NPA_UNSUPPORTED:'此档案格式不支持单文件恢复。请选择完整的同版本日文游戏目录',IMPORT_NPA_ENCRYPTED:'NPA 或 ZIP 已加密，无法验证单文件替换，请选择完整的同版本日文游戏目录',IMPORT_NPA_ZIP:'ZIP 的文件名、压缩方式或校验值不受支持，请重新打包',IMPORT_NPA_ZIP_CONTENTS:'ZIP 必须只包含一个 NPA。完整的日文版请解压后选择游戏目录',IMPORT_NPA_TARGET:'未找到当前启动程序引用的同名档案，请核对游戏版本或选择完整日文版目录',IMPORT_NPA_IDENTITY:'现有脚本缺少可核对的游戏专用引用或中日正文。请选择完整的同版本日文游戏目录',IMPORT_NPA_MISMATCH:'档案条目、剧本指令或消息结构与当前版本不一致，未导入',IMPORT_NPA_NO_JAPANESE:'选中的档案未读到足量的日文正文',IMPORT_NPA_LIMIT:'档案超过单文件校验的资源上限，未导入',IMPORT_NPA_CORRUPT:'NPA 容器或条目损坏，未导入',IMPORT_NPA_CONFIRM:'预览已失效，请重新选择并确认',IMPORT_NPA_STALE:'档案或启动程序已变化，请重新预览',IMPORT_NPA_VERIFY:'写入内容未通过校验，导入失败',IMPORT_NPA_RECOVERY:'导入校验失败，已保留备份。请先使用「还原」检查恢复结果'}},
  en:{lead:'You can also choose an unencrypted Nitroplus .npa or a ZIP containing only that archive. Its script structure must match the installed build',file:'Choose NPA, archive or program',title:'Choose a Japanese NPA, archive or program',
   counts:c=>c.japaneseLines+' Japanese dialogue entries, '+c.paired+' paired, '+c.missing+' unpaired',done:'Script and local translation index verified on disk. Dialogue language is pending launch verification',stale:'The imported script or its index failed verification. Check the files and use Undo',
   resources:'Japanese resources found. The dialogue loaded by the selected program is unverified',setting:'The language setting is Japanese. The displayed dialogue language is unverified',unverified:'A language setting was found. Japanese dialogue and a usable switch are unverified',saved:'Language setting saved. Dialogue language is pending launch verification',
   errors:{IMPORT_NPA_UNSUPPORTED:'This format is unsupported for single-file restore. Choose the complete matching Japanese game folder',IMPORT_NPA_ENCRYPTED:'The NPA or ZIP is encrypted. Choose the complete matching Japanese game folder',IMPORT_NPA_ZIP:'Unsupported ZIP name, compression or checksum. Recreate the ZIP',IMPORT_NPA_ZIP_CONTENTS:'The ZIP must contain exactly one NPA. For a full release, choose the extracted game folder',IMPORT_NPA_TARGET:'No matching archive is referenced by the selected program. Check the build or choose the complete Japanese game folder',IMPORT_NPA_IDENTITY:'The script lacks matching game-specific references or dialogue. Choose the complete matching Japanese game folder',IMPORT_NPA_MISMATCH:'Archive entries, commands or message layout differ from the installed build',IMPORT_NPA_NO_JAPANESE:'The archive contains too little verifiable Japanese dialogue',IMPORT_NPA_LIMIT:'This archive exceeds the single-file verification limits',IMPORT_NPA_CORRUPT:'The NPA container or an entry is corrupt',IMPORT_NPA_CONFIRM:'The preview expired. Select the source again and confirm',IMPORT_NPA_STALE:'The archive or program changed. Preview it again',IMPORT_NPA_VERIFY:'The written data failed verification',IMPORT_NPA_RECOVERY:'Import verification failed. The backup was retained. Use Undo before starting the game'}},
  ja:{lead:'暗号化されていない Nitroplus の .npa、またはそれだけを含む ZIP も選べます。インストール済みのシナリオ構造と一致する必要があります',file:'NPA・圧縮ファイル・実行ファイル',title:'日本語版の NPA・圧縮ファイル・実行ファイルを選択',
   counts:c=>'日本語本文 '+c.japaneseLines+' 件、照合済み '+c.paired+' 件、未照合 '+c.missing+' 件',done:'シナリオと対訳索引を検証しました。起動後の本文言語は未確認です',stale:'取り込んだシナリオまたは対訳索引を検証できません。ファイルを確認し、元に戻してください',
   resources:'日本語データが見つかりました。選択した実行ファイルが読み込む本文の言語は未確認です',setting:'言語設定は日本語です。ゲームで表示される本文の言語は未確認です',unverified:'言語設定を検出しました。日本語本文への切り替えは未確認です',saved:'言語設定を保存しました。起動後の本文言語は未確認です',
   errors:{IMPORT_NPA_UNSUPPORTED:'単体で取り込めない形式です。同じバージョンの日本語版フォルダーを選んでください',IMPORT_NPA_ENCRYPTED:'NPA または ZIP が暗号化されています。同じバージョンの日本語版フォルダーを選んでください',IMPORT_NPA_ZIP:'ZIP の名前・圧縮方式・チェックサムを確認できません。作り直してください',IMPORT_NPA_ZIP_CONTENTS:'ZIP には NPA を一つだけ入れてください。製品全体は展開済みフォルダーを選んでください',IMPORT_NPA_TARGET:'選択中の実行ファイルが参照する対応アーカイブを確認できません',IMPORT_NPA_IDENTITY:'作品固有の参照や対応する本文を確認できません。同じバージョンの日本語版フォルダーを選んでください',IMPORT_NPA_MISMATCH:'アーカイブ内容、命令または本文の構造がインストール済みの版と一致しません',IMPORT_NPA_NO_JAPANESE:'検証できる日本語本文が十分にありません',IMPORT_NPA_LIMIT:'単体アーカイブの検証上限を超えています',IMPORT_NPA_CORRUPT:'NPA または内部ファイルが破損しています',IMPORT_NPA_CONFIRM:'プレビューが無効です。選び直して確認してください',IMPORT_NPA_STALE:'アーカイブまたは実行ファイルが変更されました。再度プレビューしてください',IMPORT_NPA_VERIFY:'書き込んだデータを検証できませんでした',IMPORT_NPA_RECOVERY:'取り込みの検証に失敗しました。バックアップを保持しています。ゲームの起動前に元に戻してください'}}
 })[locale]||{};
 const IWD={...iw,lead:(iw?.lead||'')+'\n'+archiveWords.lead,file:archiveWords.file,title:archiveWords.title};
 const localArchiveWords=({
  zh:{search:'在游戏目录找日文 NPA',errors:{IMPORT_NPA_NOT_FOUND:'游戏目录内未找到可验证的同版本 NPA，可手动选择档案或完整日文目录',IMPORT_NPA_MULTIPLE:'找到多个版本证据吻合的 NPA，请手动选择要预览的档案',IMPORT_NPA_SEARCH_LIMIT:'已达到目录内搜索上限，请手动选择日文档案'}},
  en:{search:'Find Japanese NPA in game folder',errors:{IMPORT_NPA_NOT_FOUND:'No matching Japanese NPA was verified in the game folder. Choose an archive or complete Japanese folder',IMPORT_NPA_MULTIPLE:'Several distinct matching NPAs were found. Choose the archive to preview',IMPORT_NPA_SEARCH_LIMIT:'The folder search reached its limit. Choose the archive manually'}},
  ja:{search:'ゲームフォルダー内の日本語 NPA を探す',errors:{IMPORT_NPA_NOT_FOUND:'同じ版の NPA を確認できませんでした。アーカイブまたは日本語版フォルダーを選んでください',IMPORT_NPA_MULTIPLE:'適合する異なる NPA が複数あります。プレビューするファイルを選んでください',IMPORT_NPA_SEARCH_LIMIT:'検索上限に達しました。ファイルを手動で選んでください'}}
 })[locale];
 Object.assign(t.errs,IWD.errs||{},archiveWords.errors,localArchiveWords.errors);
 const restoredFiles={zh:'恢复文件已记录，启动后的正文语言待确认',en:'Restored files recorded. Dialogue language is pending launch verification',ja:'復元ファイルを記録しました。起動後の本文言語は未確認です'}[locale];
 const unfinishedImport={zh:'上次导入没有做完，游戏里只换了一部分文件，先别启动。点「还原」把原来的文件放回去，再重新导入',
  en:'The last import did not finish: only part of the game files were replaced, so do not start the game yet. Choose Undo to put the original files back, then import again',
  ja:'前回の取り込みが途中で止まり、ゲームファイルの一部だけが置き換わっています。まだ起動しないでください。「元に戻す」で元のファイルに戻してから、もう一度取り込んでください'}[locale];
 const unfinishedUndo={zh:'上次还原没有做完，先别启动游戏。再点一次「还原」就能接着做完',
  en:'The last undo did not finish, so do not start the game yet. Choose Undo again to finish it',
  ja:'前回の復元が途中で止まっています。まだ起動しないでください。もう一度「元に戻す」を選ぶと続きから戻せます'}[locale];
 const staleSetting={zh:'当前语言设置和保存的恢复记录不一致，可检查并还原',en:'Current language settings differ from the restore record. Undo is available',ja:'現在の言語設定は復元時の記録と異なります。元に戻せます'}[locale];
 Object.assign(t.st,{resources:()=>archiveWords.resources,'language-unverified':()=>archiveWords.unverified,'language-setting':()=>archiveWords.setting,'applied-unverified':()=>staleSetting,
  already:()=>archiveWords.setting,applied:r=>r.adapter==='language-switch'?archiveWords.saved:restoredFiles,importable:()=>IWD.lead,
  imported:r=>r.archive?r.verified?archiveWords.done+' · '+archiveWords.counts(r.coverage):archiveWords.stale:r.unfinished?unfinishedImport:r.undoing?unfinishedUndo:restoredFiles});
 {const sw=setWords[locale]||setWords.zh,restorable=t.st.restorable,applied=t.st.applied;t.st.restorable=n=>n?.adapter==='language-file-set'?sw.restorable(n):restorable(n);t.st.applied=n=>n?.adapter==='language-file-set'?sw.applied(n):applied(n);}
 /* 2026-12-19 the launcher loads the Chinese patch itself at start (core/launcher-imports.cjs): moving the patch aside would leave a program that cannot start */
 {const b=p=>String(p||'').split(/[/\\]/).pop(),nw=({zh:{st:r=>b(r.executable)+' 启动时会加载汉化补丁 '+(r.files||[]).join('、')+'，移走补丁后它就打不开了，所以这个版本不能靠移走补丁换成日文。有日文原版的话，可以从日文原版导入',err:'启动程序启动时要加载这个汉化补丁，移走后游戏会打不开，没有做任何改动'},en:{st:r=>b(r.executable)+' loads the Chinese patch '+(r.files||[]).join(', ')+' when it starts and cannot start without it, so this release cannot switch to Japanese by moving the patch aside. If you have the Japanese release, import from it',err:'The program loads this Chinese patch when it starts and would not start without it. Nothing was changed'},ja:{st:r=>b(r.executable)+' は起動時に中国語パッチ '+(r.files||[]).join('、')+' を読み込むため、パッチを外すと起動できません。この版はパッチを外して日本語にすることはできません。日本語版があれば取り込んでください',err:'起動プログラムが起動時にこの中国語パッチを読み込むため、外すと起動できなくなります。何も変更していません'}})[locale]||{};
  t.st['launcher-needs-patch']=nw.st;t.errs.RESTORE_LAUNCHER_NEEDS_FILE=nw.err;}
 const panel=()=>body.querySelector('[data-jr-import-panel]');
 const closePanel=()=>{const el=panel();if(el){el.hidden=true;el.innerHTML='';}};
 const previewFrom=async(source,discoverArchive=false)=>{if(!d.open||scanFlow.busy()||legacyBusy)return;const expected=id;const el=panel();if((!source&&!discoverArchive)||!el)return;if(source&&discImagePaths([source]).length){await installDisc([source],'japanese');return;}el.innerHTML=`<p class="settings-help">${IWD.reading}</p>`;
  try{const p=await restoreApi('jp_import_preview',{id,source,...(discoverArchive?{discoverArchive:true}:{})});if(!d.open||id!==expected)return;
   if(discoverArchive){if(!p.archive||typeof p.source!=='string'||!p.source)throw Error('IMPORT_NPA_NOT_FOUND');source=p.source;}
   /* E338: a Japanese release of another build (Steam Saya vs the 2003 disc) shares no files: set it up as its own copy */
   if(p.state==='installer'){if(!p.image)throw Error('IMPORT_DISC_UNREADABLE');await installDisc([p.image],'japanese');closePanel();return;}
   /* E409: Steam Saya + the 2003 Japanese script.pak: the Japanese script is ported into the Steam script.npk (HD kept) */
   if(p.state==='port'){const pct=x=>(Math.round((x.rate||0)*1000)/10)+'%',PT=({zh:{text:x=>'识别到 Steam 版《沙耶之歌》和 2003 年日文原版：可以把原版的日文剧本移植进 Steam 版的 script.npk，保留高清画面和现在的启动程序。Steam 版 '+x.textLines+' 句里对上了 '+x.matched+' 句（'+pct(x)+'）'+(x.cut?'；原版另有 '+x.cut+' 句是 Steam 版删减的内容，无法加入':'')+'。原来的 script.npk 会先备份，随时可以还原',
    ok:'移植日文剧本',done:x=>'已移植日文剧本（对齐 '+pct(x)+'）'},en:{text:x=>'Steam The Song of Saya and the 2003 Japanese release found: the Japanese script can be ported into the Steam script.npk, keeping the HD pictures and the current program. '+x.matched+' of '+x.textLines+' Steam lines matched ('+pct(x)+')'+(x.cut?'; '+x.cut+' Japanese lines belong to scenes the Steam release cut and cannot be added':'')+'. The current script.npk is backed up and can be restored any time',
    ok:'Port Japanese script',done:x=>'Japanese script ported ('+pct(x)+' aligned)'},ja:{text:x=>'Steam 版『沙耶の唄』と 2003 年の日本語版を検出しました。日本語版のシナリオを Steam 版の script.npk に移植でき、HD 画質と今の実行ファイルはそのままです。Steam 版 '+x.textLines+' 行中 '+x.matched+' 行が一致（'+pct(x)+'）'+(x.cut?'。日本語版の '+x.cut+' 行は Steam 版でカットされた場面のため追加できません':'')+'。今の script.npk はバックアップされ、いつでも戻せます',
    ok:'日本語シナリオを移植',done:x=>'日本語シナリオを移植しました（一致 '+pct(x)+'）'}})[locale]||null;
    el.innerHTML=`<p class="jr-import-sum">${esc(PT.text(p))}</p><div class="jr-import-actions"><button type="button" class="secondary" data-jr-cancel>${IWD.cancel}</button><button type="button" class="primary" data-jr-confirm>${esc(PT.ok)}</button></div>`;
    el.querySelector('[data-jr-cancel]').onclick=()=>{if(!d.open||id!==expected||panel()!==el||!el.isConnected)return;restoreApi('jp_import_cancel',{id}).catch(()=>{});closePanel();};
    el.querySelector('[data-jr-confirm]').onclick=async event=>{if(!d.open||id!==expected||panel()!==el||!el.isConnected)return;const b=event.currentTarget;b.disabled=true;b.textContent=t.working;
     try{const r=await restoreApi('jp_import_apply',{id,source});toast(PT.done(r)+zeroNote(r));model=await restoreApi('home');closePanel();}catch(e){fail(e);b.disabled=false;
      b.textContent=PT.ok;}finally{show();}};
    return;}
   if(p.state==='separate'){const SW=({zh:{text:x=>'这个日文原版和你现在的游戏不是同一个版本（文件完全不同），没法逐个替换。'+(x.copy?'可以把它解压到「'+x.target+'」':'可以直接使用这个文件夹')+'，以后这部作品就用它的 '+x.exe+' 以日文区域启动；原来的游戏文件不动，随时可以在「日文原版启动程序」里换回去',
    ok:x=>x.copy?'解压并设为日文原版':'设为日文原版',done:x=>'已设为日文原版：'+x.exe},en:{text:x=>'This Japanese release is a different build from your game (no shared files), so files cannot be swapped. '+(x.copy?'It can be unpacked to "'+x.target+'"':'This folder can be used as it is')+', and the game will then start from its '+x.exe+' in the Japanese environment. Your current game files stay untouched; switch back any time under Japanese original program',
    ok:x=>x.copy?'Unpack and use as Japanese release':'Use as Japanese release',done:x=>'Japanese release set: '+x.exe},ja:{text:x=>'この日本語版は現在のゲームと別のビルドで、共通のファイルがないため置き換えできません。'+(x.copy?'「'+x.target+'」に展開し':'このフォルダをそのまま使い')+'、以後この作品は '+x.exe+' を日本語環境で起動します。今のゲームファイルはそのままで、「日本語版の実行ファイル」からいつでも戻せます',
    ok:x=>x.copy?'展開して日本語版に設定':'日本語版に設定',done:x=>'日本語版に設定しました：'+x.exe}})[locale]||null;
    el.innerHTML=`<p class="jr-import-sum">${esc(SW.text(p))}</p><div class="jr-import-actions"><button type="button" class="secondary" data-jr-cancel>${IWD.cancel}</button><button type="button" class="primary" data-jr-confirm>${esc(SW.ok(p))}</button></div>`;
    el.querySelector('[data-jr-cancel]').onclick=()=>{if(!d.open||id!==expected||panel()!==el||!el.isConnected)return;restoreApi('jp_import_cancel',{id}).catch(()=>{});closePanel();};
    el.querySelector('[data-jr-confirm]').onclick=async event=>{if(!d.open||id!==expected||panel()!==el||!el.isConnected)return;const b=event.currentTarget;b.disabled=true;b.textContent=t.working;
     try{const r=await restoreApi('jp_import_apply',{id,source});toast(SW.done(r));model=await restoreApi('home');closePanel();}catch(e){fail(e);b.disabled=false;b.textContent=SW.ok(p);
      }finally{show();}};
    return;}
   const rows=[...p.replace.map(f=>['replace',f]),...p.remove.map(f=>['remove',f]),...p.add.map(f=>['add',f])];
   el.innerHTML=`<p class="jr-import-sum">${esc(IWD.sum(p))}${p.archive?' · '+esc(archiveWords.counts(p.coverage)):''}</p><details class="jr-import-list" ${p.archive?'open':''}><summary>${IWD.list}</summary><ul>${rows.slice(0,300).map(([k,f])=>`<li><span class="jr-kind" data-kind="${k}">${IWD.kinds[k]}</span>${esc(f.file)}</li>`).join('')}${rows.length>300?`<li>… ${rows.length-300}</li>`:''}</ul></details><div class="jr-import-actions"><button type="button" class="secondary" data-jr-cancel>${IWD.cancel}</button><button type="button" class="primary" data-jr-confirm ${p.changes?'':'disabled'}>${IWD.confirm}</button></div>`;
   el.querySelector('[data-jr-cancel]').onclick=()=>{if(!d.open||id!==expected||panel()!==el||!el.isConnected)return;restoreApi('jp_import_cancel',{id}).catch(()=>{});closePanel();};
   el.querySelector('[data-jr-confirm]').onclick=async event=>{const b=event.currentTarget;if(!d.open||id!==expected||panel()!==el||!el.contains(b))return;b.disabled=true;b.textContent=t.working;
    try{const r=await restoreApi('jp_import_apply',{id,source,...(p.archive?{archiveToken:p.archiveToken}:{})});toast(r.archive?archiveWords.done+' · '+archiveWords.counts(r.coverage):IWD.done(r)+zeroNote(r));model=await restoreApi('home');closePanel();}catch(e){fail(e);b.disabled=false;
     b.textContent=IWD.confirm;}finally{show();}};}
  catch(e){if(d.open&&id===expected){closePanel();fail(e);}}};
 importBtn.onclick=async()=>{if(scanFlow.busy()||legacyBusy||!d.open)return;
  const el=panel();if(!el)return;el.hidden=false;el.innerHTML=`<p class="settings-help">${IWD.lead}</p><div class="jr-import-actions"><button type="button" class="secondary" data-jr-find-npa>${localArchiveWords.search}</button><button type="button" class="secondary" data-jr-folder>${IWD.folder}</button><button type="button" class="primary" data-jr-file>${IWD.file}</button></div>`;
  el.querySelector('[data-jr-find-npa]').onclick=()=>previewFrom('',true);
  el.querySelector('[data-jr-file]').onclick=async()=>{const pickedFor=id;let source='';try{source=await invoke('pick_patch_file',{title:IWD.title});}catch(e){fail(e);return;}if(pickedFor===id&&d.open)previewFrom(source);
   };
  el.querySelector('[data-jr-folder]').onclick=async()=>{const pickedFor=id;let list=[];try{list=await invoke('pick_directories',{multiple:false});}catch(e){fail(e);return;}if(pickedFor===id&&d.open)previewFrom(list?.[0]);
   };};
 /* a restore or undo started from a window closed earlier is followed here (its result refreshes the window) */
 const follow=async()=>{const job=await scanFlow.resume();if(!job){show();return;}job.done.catch(e=>{fail(e);show();});};
 undoBtn.onclick=()=>run(()=>restoreApi('jp_restore_undo',{id}),r=>r?.adapter==='language-file-set'?(setWords[locale]||setWords.zh).undone(r):t.undone(r));

 /* detail page: this game only, no picker */
 if(only){d.classList.add('jr-single');body.innerHTML=`<p data-jr-status class="settings-help" role="status"></p><div class="jr-import" data-jr-import-panel hidden></div>`;id=String(only.id);scanFlow.selectGame(id);void follow();
  mountOriginalExecutable(program,{id,api,invoke,locale,toast,isBusy:()=>!!legacyBusy||scanFlow.busy(),onBusy:on=>{
   legacyBusy+=on?1:-1;refreshLocks();if(on)program.inert=false;
  },onChanged:async()=>{await restoreChanged();await show();}});
  return;}
 restoreApi('jp_restore_list').then(list=>{if(!d.open)return;if(!list.length){body.innerHTML=`<p class="muted">${t.none}</p>`;return;}
  // E238 picker: a small searchable library (covers, title filter) instead of a long select
  const games=list.map(g=>({...g,...(model.games.find(m=>m.id===g.id)||{})}));
  body.innerHTML=`<input type="search" class="jr-search" placeholder="${t.search}" aria-label="${t.search}" autocomplete="off"><div class="jr-grid" role="listbox" aria-label="${t.pick}"></div><p data-jr-status class="settings-help" role="status"></p><div class="jr-import" data-jr-import-panel hidden></div>`;
  const grid=body.querySelector('.jr-grid'),search=body.querySelector('.jr-search');
  const pick=async gid=>{if(legacyBusy)return;if(scanning){scanFlow.cancel();await scanning.catch(()=>{});}if(!scanFlow.selectGame(String(gid)))return;closePanel();id=gid;grid.querySelectorAll('[role=option]').forEach(o=>o.setAttribute('aria-selected',String(o.dataset.id===gid)));void follow();};
  const draw=()=>{const q=search.value.trim().toLowerCase(),shown=games.filter(g=>!q||String(g.title).toLowerCase().includes(q));
   grid.innerHTML=shown.length?shown.map(g=>`<button type="button" role="option" class="jr-item" data-id="${esc(g.id)}" aria-selected="${g.id===id}"><span class="jr-art">${cover(g,'jr-cover')}<i class="jr-check" aria-hidden="true"></i></span><span class="jr-name">${esc(g.title)}</span></button>`).join(''):`<p class="muted">${t.nomatch}</p>`;
   grid.querySelectorAll('[role=option]').forEach(o=>o.onclick=()=>pick(o.dataset.id));};
  search.oninput=draw;id=games[0].id;scanFlow.selectGame(String(id));draw();void follow();}).catch(fail);
}
function modal(html){const dialog=document.createElement('dialog');dialog.innerHTML=html;document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),
 {once:true});dialog.addEventListener('click',event=>{if(event.target===dialog){const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();
 }});dialog.showModal();return dialog;}
/* 维护者 11-30：游戏以管理员权限运行、MeguLit 读不到时，弹一次窗口：以管理员身份重新打开（Windows 确认），
   可勾「以后总是以管理员身份打开」（等同属性 → 兼容性 → 以管理员身份运行此程序）。每个游戏每次运行只问一次。 */
const elevationAsked=new Set();
async function elevationPrompt(){
 const status=await api('reader_status').catch(()=>null),permission=status?.hookPermission;
 if(status?.permissionInReader||!permission?.gameId||elevationAsked.has(String(permission.gameId))||document.querySelector('dialog.elevation-dialog'))return;
 const state=await api('elevation_status').catch(()=>null);if(!state?.available||state.elevated)return;
 if(elevationAsked.has(String(permission.gameId))||document.querySelector('dialog.elevation-dialog'))return;
 elevationAsked.add(String(permission.gameId));
 const w=elevationWords[locale]||elevationWords.zh;
 const dialog=modal(`<header class="game-dialog-head"><span class="game-dialog-kicker">MeguLit</span><h2>${w.title}</h2><p>${w.body}</p></header><div class="elevation-body">
  <p class="settings-help elevation-cause">${w.cause}</p>
  <div class="elevation-steam"><div class="dev-notice-actions"><button type="button" class="notice-go" data-elevation-steam aria-controls="home-steam-steps" aria-expanded="false">${w.steam}</button></div><ol id="home-steam-steps" hidden>${w.steps.map(step=>`<li>${step}</li>`).join('')}</ol></div>
  <label class="elevation-always"><input type="checkbox" class="switch" data-elevation-always checked><span>${w.always}</span></label>
  <p class="elevation-note settings-help" role="status" hidden></p>
  <div class="dialog-actions dev-notice-actions"><button class="notice-go" data-elevation-later>${w.later}</button><button class="notice-go" data-elevation-go>${w.go}</button></div></div>`);
 dialog.classList.add('game-dialog','elevation-dialog');
 if(!document.hasFocus())invoke('window_action',{action:'show_home'}).catch(()=>{});
 dialog.querySelector('[data-elevation-later]').onclick=()=>dialog.close();
 bindSteamSteps(dialog);
 bindElevationAction(dialog,api,state,w);
}
window.addEventListener('megulit:hook-permission',()=>{elevationPrompt().catch(()=>{});});
function gameDetail(id,{tab=''}={}){if(!model.games.some(game=>game.id===id))return;if(openInLibrary({type:'game',id,...(tab?{tab}:{})}))return;gameTab=tab;gameOrigin=route==='home'?'home':route==='series'?'series':'library';selectedGameId=id;navigate('game');
 }

const libraryActions={
 zh:['移出库','彻底删除本地记录','刷新库后，仍安装的作品会重新出现。阅读和学习记录会保留','将清除此作品在 MeguLit 的阅读、关联例句和统计。游戏文件及存档会保留','隐藏作品','已隐藏。可在设置 → 学习与数据 → 库恢复','请先关闭正在记录的游戏'],
 en:['Remove from library','Delete local records','If the game is still installed, refreshing the library brings it back with its records.','This clears reading history, linked examples and statistics in MeguLit. Game files and saves are kept.',
  'Hide game','Hidden. Restore it in Settings → Study and data → Library.','Close the game before deleting its active reading records.'],
 ja:['ライブラリから除外','ローカル記録を完全に削除','ゲームが残っていれば、更新で記録と一緒に再表示されます','読書履歴、関連例文、統計を削除します。ゲームファイルとセーブは残ります','作品を非表示','非表示にしました。設定 → 学習・データ → ライブラリで復元できます','記録中のゲームを閉じてください']
};
function removeGame(id){
 const game=model.games.find(g=>g.id===id);if(!game)return;
 const [remove,purge,removeHint,purgeHint]=libraryActions[locale];
 const dialog=modal(`<h2>${text.removeGameTitle}</h2><p>${esc(game.title)}</p><div class="dialog-actions"><button class="secondary" data-cancel>${text.cancel}</button><button class="secondary" data-remove>${remove}</button><button class="primary" data-purge>${purge}</button></div>`);
 dialog.querySelector('[data-cancel]').onclick=()=>dialog.close();
 function confirm(permanent){
  dialog.close();
  const label=permanent?purge:remove;
  const next=modal(`<h2>${label}</h2><p>${esc(game.title)}</p><p>${permanent?purgeHint:removeHint}</p><div class="dialog-actions"><button class="secondary" data-cancel>${text.cancel}</button><button class="primary" data-confirm>${label}</button></div>`);
  next.querySelector('[data-cancel]').onclick=()=>next.close();
  next.querySelector('[data-confirm]').onclick=async event=>{const button=event.currentTarget;button.disabled=true;
   try{await api('remove_game',{id,permanent});next.close();model=await api('home');if(route==='game')navigate('library');else renderRoute();toast(text.removedGame);
    }
   catch(error){button.disabled=false;toast((error?.message||error)==='GAME_RECORDING_ACTIVE'?libraryActions[locale][6]:errorMessage(error));}
  };
 }
 dialog.querySelector('[data-remove]').onclick=()=>confirm(false);
 dialog.querySelector('[data-purge]').onclick=()=>confirm(true);
}
let contextMenu=null;
function closeContextMenu(){contextMenu?.remove();contextMenu=null;}
document.addEventListener('contextmenu',event=>{
  event.preventDefault();closeContextMenu();
  if(route==='torch')return;
  /* the library manage view has its own menu for games and books (web/library-manage.js) */
  if(event.target.closest?.('#library-results.lib-manage [data-drag]'))return;
  const card=event.target.closest('[data-game],[data-edit],[data-launch]');
  const id=card?.dataset.game||card?.dataset.edit||card?.dataset.launch||event.target.closest('.hero')?.querySelector('[data-launch]')?.dataset.launch;
  const items=id?[
    {label:text.continue,symbol:'play',run:button=>startGame(id,button)},
    {label:text.detail,symbol:'game',run:()=>gameDetail(id)},
    {label:text.editGame,symbol:'edit',run:()=>editGame(id)},
    {label:messages[locale].series.addTo,symbol:'layers',run:()=>seriesUI.chooseCollection([id])},
    {label:libraryActions[locale][4],symbol:'game',run:async()=>{await api('set_game_hidden',{id,hidden:true});model=await api('home');renderRoute();toast(libraryActions[locale][5]);
     }},
    {label:text.removeGame,symbol:'trash',danger:true,run:()=>removeGame(id)},
  ]:[{label:text.contextRefresh,symbol:'refresh',run:async()=>{await refreshLibrary();renderRoute();}}];
  const menu=contextMenu=document.createElement('div');menu.className='context-menu';menu.setAttribute('role','menu');
  menu.innerHTML=items.map((item,index)=>`<button role="menuitem" data-index="${index}" ${item.danger?'class="danger"':''}>${icon(item.symbol)}<span>${esc(item.label)}</span></button>`).join('');
   document.body.append(menu);
  const rect=menu.getBoundingClientRect();menu.style.left=Math.max(8,Math.min(event.clientX,innerWidth-rect.width-8))+'px';menu.style.top=Math.max(8,Math.min(event.clientY,
   innerHeight-rect.height-8))+'px';
  menu.querySelectorAll('button').forEach(button=>button.onclick=async()=>{const item=items[Number(button.dataset.index)];closeContextMenu();try{await item.run(button);
   }catch(error){toast(errorMessage(error));}});
  menu.querySelector('button')?.focus();
},true);
document.addEventListener('pointerdown',event=>{if(!event.target.closest('.context-menu'))closeContextMenu();},true);
document.addEventListener('keydown',event=>{
  if(event.key!=='Escape'||event.defaultPrevented||document.querySelector('dialog[open]'))return;
  const dismiss=document.querySelector('.lib-theme-chooser [data-theme-close]');
  if(dismiss){event.preventDefault();dismiss.click();}
});
document.addEventListener('keydown',event=>{if(event.key==='Escape')closeContextMenu();else if(contextMenu&&['ArrowDown','ArrowUp'].includes(event.key)){event.preventDefault();
 const buttons=[...contextMenu.querySelectorAll('button')];let index=buttons.indexOf(document.activeElement);buttons[(index+(event.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length].focus();
 }});
addEventListener('blur',closeContextMenu);addEventListener('resize',closeContextMenu);addEventListener('scroll',closeContextMenu,true);
async function installDisc(paths=[],context='library'){
 return openDiscInstall({paths,api,invoke,locale,esc,context,onLibraryChanged:async()=>{model=await api('home');await renderRoute();}});
}
/* the remote storage browser (web/remote-games.js): the library toolbar and the add game dialog both open it */
/* 2026-12-12 (user): 传火碑 moved from the top bar into the library toolbar, beside 统计; the route is unchanged */
const torchLabel=()=>({zh:'传火碑',ja:'継火の碑',en:'Monument'})[locale]||'传火碑';
const remoteStorageCopy=()=>{const all={zh:{label:'外部网站 / NAS / 网盘',tip:'外部网站 / NAS / 网盘：管理正版商店和自己的存储连接',sub:'正版商店、网页目录、AList / OpenList、WebDAV、Windows 共享',open:'打开'},
 en:{label:'Websites / NAS / Cloud drive',tip:'Websites / NAS / Cloud drive: manage store links and your storage connections',sub:'Official stores, web directories, AList / OpenList, WebDAV, Windows share',open:'Open'},
 ja:{label:'外部サイト / NAS / クラウド',tip:'外部サイト / NAS / クラウド：公式ストアと自分のストレージの接続を管理',sub:'公式ストア、Web ディレクトリ、AList / OpenList、WebDAV、Windows 共有',open:'開く'}};return all[locale]||all.zh;};
async function openRemoteStorage(aggregateQuery){const {openRemoteGames}=await import('./remote-games.js');return openRemoteGames({api,invoke,locale,aggregateQuery,onOpenGame:id=>{gameOrigin='library';selectedGameId=id;gameTab='';navigate('game');}});}
function editGame(id){
  const game=model.games.find(g=>g.id===id);
  /* E281 (user: polish the add game dialog): the program comes first as one large card that shows the file name and its
     folder; picking it fills the name from the folder when the name is still empty. Paths can still be typed. */
  const words=({zh:{kicker:'库',sub:'选好游戏程序，名字会自动填上',pick:'选择游戏程序',pickSub:'游戏文件夹里的 .exe，或启动用的 .bat / 快捷方式',change:'更换',path:'或直接粘贴路径',name:'游戏名称',namePh:'选好程序后自动填写',finding:'正在查找作品名…'},
   en:{kicker:'Library',sub:'Pick the game program; the name fills itself in',pick:'Choose the game program',pickSub:'The .exe in the game folder, or the .bat / shortcut that starts it',change:'Change',
    path:'or paste a path',name:'Game name',namePh:'Filled in after picking the program',finding:'Looking up the title…'},
   ja:{kicker:'ライブラリ',sub:'実行ファイルを選ぶと名前が自動で入ります',pick:'実行ファイルを選択',pickSub:'ゲームフォルダ内の .exe、または起動用の .bat / ショートカット',change:'変更',path:'またはパスを貼り付け',name:'作品名',namePh:'実行ファイルを選ぶと自動入力',finding:'作品名を検索中…'}})[locale]||{
    };
  const dialog=modal(`<header class="game-dialog-head"><span class="game-dialog-kicker">${words.kicker}</span><h2>${game?text.editGame:text.addGame}</h2><p>${words.sub}</p></header><form id="game-form" class="game-form"><button type="button" class="exe-card" id="pick-exe" aria-label="${text.selectFile}"><span class="exe-card-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7.5A1.5 1.5 0 0 1 4.5 6H9l2 2h8.5A1.5 1.5 0 0 1 21 9.5v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"/><path d="M12 11v5M9.5 13.5h5"/></svg></span><span class="exe-card-text"><strong data-exe-name>${words.pick}</strong><small data-exe-dir>${words.pickSub}</small></span><span class="exe-card-action" data-exe-action>${({zh:'浏览…',en:'Browse…',ja:'参照…'})[locale]}</span></button><label class="form-label game-path-label" for="game-exe">${text.executable} · ${words.path}</label><input id="game-exe" class="form-input game-path" required spellcheck="false" autocomplete="off" value="${esc(game?.launchScript||game?.executable||'')}"><label class="form-label" for="game-title">${words.name||text.gameTitle}</label><input id="game-title" class="form-input game-name" required maxlength="240" placeholder="${esc(words.namePh||'')}" value="${esc(game?.title||'')}">${game?`<label class="form-label" for="game-vndb">VNDB</label><input id="game-vndb" class="form-input" spellcheck="false" autocomplete="off" value="${esc(game.vndbId||'')}" placeholder="${({zh:'v12345 或 https://vndb.org/v12345，留空则自动匹配',en:'v12345 or https://vndb.org/v12345; leave empty to match automatically',ja:'v12345 または https://vndb.org/v12345（空欄で自動）'})[locale]}"><span class="form-label">${({zh:'封面',en:'Cover',ja:'カバー画像'})[locale]}</span><div class="image-picker"><img id="game-cover-preview" alt="" src="${esc(game.cover||'')}" ${game.cover?'':'hidden'}><button type="button" class="secondary" id="pick-cover">${({zh:'更换封面…',en:'Change cover…',ja:'画像を変更…'})[locale]}</button></div>`:''}<div class="dialog-actions"><button type="button" class="secondary" id="cancel-game">${text.cancel}</button><button class="primary" type="submit">${text.save}</button></div></form>`);
  dialog.classList.add('game-dialog');
  if(!game){
    /* 2026-12-05 (user: 太隐蔽了): a second card under the program card, same shape, so downloading from the NAS reads as the other way in */
    const storage=document.createElement('button');
    storage.type='button';storage.className='exe-card remote-card';storage.id='remote-game-storage';
    storage.innerHTML=`<span class="exe-card-icon" aria-hidden="true">${'<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7.5 18.5H7a4.5 4.5 0 0 1-.7-8.95A6 6 0 0 1 17.8 8.6a4.5 4.5 0 0 1-.3 9.9h-1M12 11.5v8M9.2 16.8 12 19.6l2.8-2.8"/></svg>'}</span><span class="exe-card-text"><strong>${remoteStorageCopy().label}</strong><small></small></span><span class="exe-card-action">${remoteStorageCopy().open}</span>`;
    storage.querySelector('small').textContent=remoteStorageCopy().sub;
    dialog.querySelector('#pick-exe').after(storage);
    storage.onclick=()=>{dialog.close();openRemoteStorage();};
    /* 2026-12-12 G13: a third card for players who have no game yet: it opens the 下载 panel's search (list entries, the notice first) */
    const none=document.createElement('button');none.type='button';none.className='exe-card remote-card';none.id='no-game-yet';
    const nw=({zh:['还没有游戏？','搜索作品或浏览正版商店'],en:['No games yet?','Search for a title or browse official stores'],ja:['まだゲームがない？','作品を検索するか、公式ストアを開く']})[locale]||['还没有游戏？','搜索作品或浏览正版商店'];
    none.innerHTML=`<span class="exe-card-icon" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13zM15.5 15.5 20 20"/></svg></span><span class="exe-card-text"><strong></strong><small></small></span>`;
    none.querySelector('strong').textContent=nw[0];none.querySelector('small').textContent=nw[1];
    storage.after(none);
    none.onclick=()=>{dialog.close();import('./downloads-panel.js').then(m=>m.showDownloads());};
  }
  const exeInput=dialog.querySelector('#game-exe'),titleInput=dialog.querySelector('#game-title');
  const showExe=()=>{const value=exeInput.value.trim(),parts=value.split(/[\\/]+/).filter(Boolean),card=dialog.querySelector('#pick-exe');card.classList.toggle('picked',
   !!value);
   dialog.querySelector('[data-exe-name]').textContent=value?parts.at(-1):words.pick;dialog.querySelector('[data-exe-dir]').textContent=value?parts.slice(0,-1).join('\\'):words.pickSub;
   dialog.querySelector('[data-exe-action]').textContent=value?words.change:({zh:'浏览…',en:'Browse…',ja:'参照…'})[locale];};
  const folderName=value=>{const parts=String(value).split(/[\\/]+/).filter(Boolean);return (parts.at(-2)||'').trim();};
  /* an empty name is filled with the work's name (the seed's, else VNDB's), the folder name only when neither knows the game;
     autoTitle is what was filled in, so the save can tell it from a name the user typed (core/library-title.cjs) */
  let autoTitle=null;
  const fillTitle=async file=>{titleInput.placeholder=words.finding||'';let found=folderName(file);try{found=(await api('game_title_lookup',{executable:file}))?.title||found;}catch{}
   titleInput.placeholder=words.namePh||'';if(!titleInput.value.trim()&&exeInput.value.trim()===file){titleInput.value=found;autoTitle=found;}};
  exeInput.addEventListener('input',()=>{titleInput.required=!discImagePaths([exeInput.value.trim()]).length;showExe();});showExe();
  dialog.querySelector('#cancel-game').addEventListener('click',()=>dialog.close());
  // A picked cover is saved at once, like a series cover; automatic metadata refresh keeps it.
  dialog.querySelector('#pick-cover')?.addEventListener('click',async event=>{const button=event.currentTarget;button.disabled=true;try{const path=await invoke('pick_image');
   if(!path)return;const result=await api('game_cover',{id,path});const preview=dialog.querySelector('#game-cover-preview');preview.src=result.cover;preview.hidden=!result.cover;
   model=await api('home');renderRoute();toast(text.saved);}catch(error){toast(errorMessage(error));}finally{button.disabled=false;}});
  dialog.querySelector('#pick-exe').addEventListener('click',async()=>{try{const directory=game?(await api('game_original_executable',{id})).directory:undefined;
   const file=await invoke(game?'pick_executable':'pick_patch_file',{directory,scripts:true,title:({zh:'选择游戏程序或光盘镜像',en:'Choose a game program or disc image',ja:'実行ファイルまたはディスクイメージを選択'})[locale]});if(file){if(!game&&discImagePaths([file]).length){dialog.close();await installDisc([file]);return;}exeInput.value=file;showExe();if(!titleInput.value.trim())await fillTitle(file);
   }}catch{toast(text.serviceFailed);}});
  // The VNDB entry is sent only when it was edited; a new entry refreshes the game's metadata right away.
  dialog.querySelector('#game-form').addEventListener('submit',async event=>{event.preventDefault();try{const paths=discImagePaths([exeInput.value.trim()]);if(!game&&paths.length){dialog.close();await installDisc(paths);return;}const vndbInput=dialog.querySelector('#game-vndb'),vndb=vndbInput&&vndbInput.value.trim()!==(game?.vndbId||'')?vndbInput.value:undefined;
   const saved=await api('save_game',{id,title:dialog.querySelector('#game-title').value,executable:dialog.querySelector('#game-exe').value,vndb,...(game?{}:{titleAuto:autoTitle!==null&&titleInput.value.trim()===autoTitle})});dialog.close();
   model=await api('home');renderRoute();toast(text.gameSaved);if(saved?.vndbChanged)api('game_enrich',{id,locale,refresh:true}).then(async()=>{model=await api('home');
   renderRoute();}).catch(()=>{});}catch(error){toast(errorMessage(error));}});
}
async function history(token){
  const main=document.querySelector('#main');if(!['sessions','dialogue'].includes(subtab))subtab='sessions';
  main.innerHTML=heading(text.history)+tabs(['sessions','dialogue'],{extra:`<button class="text-button" data-history-font>${({zh:'字体与排版',en:'Font and spacing',ja:'フォントと行間'})[locale]}</button>`})+`<div id="history-content">${loading()}</div>`;bindTabs('history');main.querySelector('[data-history-font]').onclick=()=>{settingsSection='reader';
   navigate('settings');};
  const items=await api(subtab==='sessions'?'history':'dialogue',{includeBooks:true});if(token!==pageToken)return;
  /* 2026-12-12 each game session shows the experience it brought (xp.cjs sessionXp); a failure only leaves the number out */
  if(subtab==='sessions'){const ids=items.filter(r=>r.kind!=='book').map(r=>r.id);if(ids.length)try{const xp=await api('xp_sessions',{ids});if(token!==pageToken)return;for(const r of items)if(r.kind!=='book'&&Number.isFinite(xp?.[r.id]))r.xp=xp[r.id];}catch{}}
  const target=main.querySelector('#history-content');
  const covers=new Map();
  const getCover=id=>{
    if(!covers.has(id))covers.set(id,api('novel_history_cover',{id}).then(result=>result?.cover||'').catch(()=>''));
    return covers.get(id);
  };
  const latestGame=items.map(i=>model.games.find(g=>g.id===i.game_id)).find(g=>g?.cover);
  const latestBook=items.find(i=>i.kind==='book'&&i.available);
  main.querySelector('.dtv-bg')?.remove();
  main.querySelector('.dtv-marks')?.remove();
  main.insertAdjacentHTML('afterbegin',`<div class="dtv-bg history-backdrop" aria-hidden="true" style="--dtv-cover:${latestGame?`url(&quot;${esc(latestGame.cover)}&quot;)`:'none'}"><i class="dtv-glyph">史</i></div><div class="dtv-marks" aria-hidden="true"><i></i><i></i><i></i><i></i></div>`);
  if(latestBook&&(!latestGame||items.indexOf(latestBook)<items.findIndex(i=>i.game_id===latestGame.id))){
    const backdrop=main.querySelector('.history-backdrop');
    void getCover(latestBook.book_id).then(source=>{
      if(token===pageToken&&source)backdrop.style.setProperty('--dtv-cover',`url(${JSON.stringify(source)})`);
    });
  }
  target.innerHTML=historyHTML(items,{mode:subtab,locale,text,esc,icon,duration,datetime,number,games:model.games,cover,empty});
  attachGameActions(target);
  for(const button of target.querySelectorAll('[data-history-book]'))button.onclick=()=>{
    openBookPage(button.dataset.historyBook);
  };
  const stopCovers=mountBookCovers(target,getCover);
  const stopTranslations=subtab==='dialogue'&&mountHistoryTranslations({
   root:target,viewport:main,api,isCurrent:()=>token===pageToken,locale});
  stopHistoryView=()=>{stopCovers();if(stopTranslations)stopTranslations();};
}
/* 2026-12-14 grid audit (§4): the sub-tab bar is the first row of the page content, on the 12-column grid from the first column, not a
   tray hanging from the top bar. Groups by purpose sit 48 apart (24 inside a group), told apart by space alone; tools (回收站, the
   page's own buttons, the tutorial 「?」) gather at the right edge. Buttons stay direct children of .tabs with data-tab. */
const tabs=(names,{groups=[names],tools=[],extra=''}={})=>{const tab=(k,attrs='')=>`<button class="tab ${subtab===k?'active':''}" data-tab="${k}"${attrs}>${text[k]}</button>`;
 return `<div class="tabs subtabs mg-subnav"><div class="mg-subnav-track" role="group">${groups.map((group,g)=>group.map((k,i)=>tab(k,g&&!i?' data-group-start':'')).join('')).join('')}</div>${tools.map((k,i)=>tab(k,' data-subtab-tool'+(i?'':' data-tools-start'))).join('')}${extra?`<span class="subtabs-extra"${tools.length?'':' data-tools-start'}>${extra}</span>`:''}</div>`;};
/* 2026-12-16 成长 moved to 个人主页 (owner; Steam's level, Xbox's Gamerscore and Duolingo's XP all live on the profile):
   the learning tabs end with 学习统计, and the old 学习 › 成长 route lands on the profile's growth section (navigate) */
const LEARNING_GROUPS=[['review','kana','grammar'],['words','sentences','readwords','dictionary'],['statistics']];
const LEARNING_TABS=['review','kana','grammar','words','sentences','readwords','dictionary','trash','statistics'];
const ACCENT_DEFAULTS=['#ad1539','#9d314d','#7b5ba7','#347b91','#398775'];
function accentChipsHTML(prefs){return [...new Set([...(prefs.accentPresets||[]),...ACCENT_DEFAULTS])].map(color=>`<button type="button" class="swatch ${color===String(prefs.accent).toLowerCase()?'active':''}" data-color="${color}" style="--swatch:${color}" aria-label="${color}" title="${color.toUpperCase()}"></button>`).join('');
 }
/* E272 (user: the sub-tab bar should drop down, retract when leaving, and retract then drop again between pages):
   the bar of learning / history unrolls from under the top bar; leaving for another page rolls it up first. */
let tabsGroup=null;
const tabsMotion=()=>!matchMedia('(prefers-reduced-motion: reduce)').matches;
const tabsFrames=[{clipPath:'inset(0 0 100% 0)',transform:'translateY(-12px)',opacity:.3},{clipPath:'inset(0 0 -40px 0)',transform:'none',opacity:1}];
function dropTabs(bar){if(tabsMotion())bar.animate(tabsFrames,{duration:320,easing:'cubic-bezier(.2,.8,.2,1)'});}
async function retractTabs(next){const bar=document.querySelector('#main>.tabs');if(!bar||!tabsGroup||tabsGroup===next){return;}tabsGroup=null;if(!tabsMotion())return;
 await bar.animate([...tabsFrames].reverse(),{duration:170,easing:'cubic-bezier(.4,0,1,1)',fill:'forwards'}).finished.catch(()=>{});}
/* E272 (user: starting MeguLit should not end on a progress bar and an avatar; the home page needs an entrance): the
   backdrop settles, the top bar and the hero rise in, then the shelf cards one by one. Starts on the first painted frame
   so a window that is still hidden does not play it unseen. */
function bootEntrance(){const html=document.documentElement;if(!tabsMotion()){html.classList.remove('app-boot-pre');return;}
 document.querySelectorAll('#main .shelf .book').forEach((book,i)=>book.style.setProperty('--boot-i',String(Math.min(i,10))));
 const go=()=>{if(!html.classList.contains('app-boot-pre'))return;html.classList.remove('app-boot-pre');html.classList.add('app-boot');setTimeout(()=>html.classList.remove('app-boot'),
  2000);};
 const later=()=>requestAnimationFrame(()=>requestAnimationFrame(go));
 /* E391 the startup island keeps this window cloaked until its bar finishes, so painting is no sign the window can be
    seen: the host sends home-revealed when the island starts fading the window in, and the entrance plays then */
 const callback=window.__TAURI_INTERNALS__?.transformCallback?.(()=>later());
 if(callback){invoke('plugin:event|listen',{event:'home-revealed',target:{kind:'Any'},handler:callback}).catch(later);setTimeout(go,8000);return;}
 if(document.visibilityState==='hidden')document.addEventListener('visibilitychange',later,{once:true});else later();
 setTimeout(go,3000);}
function bindTabs(page){{const group=page==='statistics'?'learning':page,bar=document.querySelector('#main>.tabs');if(bar&&tabsGroup!==group)dropTabs(bar);tabsGroup=group;
 }document.querySelectorAll('[data-tab]').forEach(button=>button.addEventListener('click',()=>page==='learning'&&button.dataset.tab==='statistics'?navigate('statistics'):navigate(page==='statistics'?'learning':page,
 button.dataset.tab)));}
let studyWordsState={},studyWordsUnmount=()=>{};
async function learning(token){
  /* 2026-11-11 假名游戏 is no longer its own tab: old links open 五十音 at its practice block */
  let kanaFocus='';if(subtab==='kanagames'){subtab='kana';kanaFocus='practice';}
  if(!['review','kana','grammar','words','sentences','readwords','dictionary','trash'].includes(subtab))subtab='review';
  const tab=subtab,slot=learningSlot(),target=document.createElement('div');
  /* 2026-11-11 first visit: ask the Japanese level once (learning-level.js); the answer opens the tab to start from */
  import('./learning-level.js').then(m=>m.ensureLevel({api,esc,toast,openTab:t=>navigate('learning',t)})).then(()=>import('./learning-goal.js')).then(m=>m.ensureGoal({
   api,esc,toast,locale})).catch(()=>{});
 let languageBar=null;const commit=()=>{slot.closest('.main').classList.toggle('review-page',tab==='review');slot.replaceChildren(...(languageBar?[languageBar]:[]),target);};
 const chooseLanguage=async()=>{const chosen=await languageSwitch({api,locale,onChange:()=>renderRoute()});languageBar=chosen.bar;return chosen.language;};
  /* E459: switching tabs shows the new tab's loading state at once, never the previous tab's content */
  if(slot.dataset.tab!==tab){slot.innerHTML=loading();slot.dataset.tab=tab;}
  if(subtab==='dictionary'){stopDetailPage=dictionary(target);commit();return;}
  /* 读过的词: frequency, this week's new words and JLPT coverage from the lines read */
  /* 语法: N5 → N0 lessons with examples and exercises from the lines you read */
  if(subtab==='grammar'){commit();try{const {mountGrammar}=await import('./grammar.js');if(token===pageToken)await mountGrammar(target,{api,locale,esc,toast,isCurrent:()=>token===pageToken});
   }catch(error){target.textContent=String(error?.message||error);}return;}
  if(subtab==='readwords'){commit();try{const {mountReadingInsights}=await import('./reading-insights.js');if(token===pageToken)await mountReadingInsights(target,
   {api,locale,esc,number,toast,isCurrent:()=>token===pageToken,enhance:enhanceSelects});}catch(error){target.textContent=String(error?.message||error);}return;
   }
  if(subtab==='kana'){commit();try{const {mountKana}=await import('./kana/kana.js');if(token===pageToken){const kanaApi=(action,body)=>{const p=api(action,body);/* a saved run is settled into the shared level right away */if(action==='kana_progress_save')p.then(()=>import('./xp.js')).then(m=>m.refreshXp(api,{section:'kana',locale,openProfile:()=>navigate('profile')})).catch(()=>{});return p;};const k=await mountKana(target,{api:kanaApi,invoke,toast,start:'index',
   focus:kanaFocus,openTab:tab=>navigate('learning',tab)});if(token===pageToken)stopDetailPage=()=>k?.stop?.();else k?.stop?.();}}catch(error){target.textContent=String(error?.message||error);}return;}
  /* 2026-11-14 a failing review (Anki HUD) shows its own retry inside the tab; it never takes the whole learning page down */
  if(subtab==='review'){try{await review(token,target);}catch(error){console.error('learning review',error);learningFailed(target,error,token);}
   if(token===pageToken){try{enhanceSelects(target);}catch(error){console.error('learning review selects',error);}commit();}return;}
  if(subtab==='sentences'){const scroll=pageNav.take()?.state?.shelfScroll||0;
   const rememberShelf=()=>pageNav.replace({shelfScroll:slot.closest('.main').scrollTop});
   try{const {mountSentences}=await import('./sentences-page.js'),language=await chooseLanguage();if(token!==pageToken)return;await mountSentences(target,{api,language,locale,esc,
   toast,errorMessage,empty,emptyLabel:text.emptySentences,readTime,datetime,icon,isCurrent:()=>token===pageToken,rerender:()=>renderRoute(),lookup:word=>{pendingDictionaryQuery=word;
   navigate('learning','dictionary');},openGame:(id,opts)=>{rememberShelf();gameDetail(id,opts);},
   openBook:id=>{rememberShelf();openBookPage(id);},games:model.games,cover});}catch(error){learningFailed(target,error,token);
   }if(token===pageToken){commit();if(scroll)slot.closest('.main').scrollTop=scroll;}return;}
  /* 2026-11-15 单词 = the game page's 关联单词 layout (detail-collect.js mountWords) over every game; status picker and delete live in the
     detail column, 常查单词 is one of the filters */
  if(subtab==='words'){let data;try{data=await api('study_words',{studyLanguage:await chooseLanguage()});}catch(error){learningFailed(target,error,token);if(token===pageToken)commit();return;}
   if(token!==pageToken)return;studyWordsUnmount();target.className='study-words';commit();
   try{const {mountWords}=await import('./detail-collect.js');if(token!==pageToken)return;
    studyWordsUnmount=mountWords(target,{scope:'all',words:data.words||[],lookupOnly:data.lookupOnly||[],counts:data.counts,locale,esc,state:studyWordsState,animate:true,
     translateExample:id=>api('history_translate',{kind:'example',id}),
     onLookup:word=>{pendingDictionaryQuery=word;navigate('learning','dictionary');},
     onGame:id=>gameDetail(id),
     onBook:id=>openBookPage(id),
     onStatus:async(word,status)=>{try{const r=await api('set_word_status',{id:word.id,status});if(r?.xp)import('./xp.js').then(m=>m.applyXp(r.xp,{locale,openProfile:()=>navigate('profile')})).catch(()=>{});}catch(error){toast(errorMessage(error));throw error;}},
     onDelete:(word,done)=>confirmDelete(word,{onDone:done}),enhance:enhanceSelects,canLaunch:false,
     peek:word=>api('dictionary',{query:word,source:'local'}).then(r=>r?.[0]||null)});}
   catch(error){learningFailed(target,error,token);}return;}
  let items,pending;try{[items,pending]=await Promise.all([api(subtab==='words'?'vocabulary':subtab==='trash'?'word_trash':'sentences'),subtab==='words'?api('unknown_words').catch(()=>[]):[]]);
   }catch(error){learningFailed(target,error,token);if(token===pageToken)commit();return;}if(token!==pageToken)return;
  target.innerHTML=!items.length?empty(subtab==='words'?text.emptyWords:subtab==='trash'?text.emptyTrash:text.emptySentences,'learning'):`<div class="record-list">${items.map(item=>subtab==='sentences'?`<article class="record"><div class="record-meta"><span>${esc(item.title||'')}</span><span>${esc(readTime(item.created_at,locale))||datetime(item.created_at)}</span></div><p lang="ja"${exAttr(item.text,null,esc)}>${esc(item.text)}</p>${item.translation?`<p class="muted">${esc(item.translation)}</p>`:''}<div class="word-actions"><button class="icon-button" data-sentence-delete="${item.id}" aria-label="${{zh:'取消收藏',en:'Remove',ja:'保存を解除'}[locale]}" title="${{zh:'取消收藏',en:'Remove',ja:'保存を解除'}[locale]}">${icon('trash')}</button></div></article>`:`<article class="record word-row${subtab==='trash'?' trash-row':''}"><div><div class="word-spelling">${esc(item.spelling||item.reading)}</div><div class="word-reading">${esc(item.spelling&&item.spelling!==item.reading?item.reading:"")}${subtab==='words'?`<span class="word-jlpt${item.jlpt?'':' is-off'}">${esc(item.jlpt||({zh:'考级外',en:'Beyond JLPT',ja:'試験外'})[locale])}</span>`:''}</div>${subtab==='words'?`<div class="word-def">${esc(definitions(item.definitions))}</div>${item.example_text?`<div class="word-source"><button type="button" class="link-button" data-word-sentence="${item.id}" title="${{zh:'在句子页打开这句',en:'Open this line in Sentences',ja:'文のページで開く'}[locale]}">「<span lang="ja"${exAttr(String(item.example_text).replace(/^[\s　「『]+|[」』\s　]+$/g,''),null,esc)}>${esc((t=>t.length>60?t.slice(0,60)+'…':t)(String(item.example_text).replace(/^[\s　「『]+|[」』\s　]+$/g,'')))}</span>」</button>${item.example_game_id&&item.example_title?` · <button type="button" class="link-button" data-word-game="${esc(item.example_game_id)}">${esc(item.example_title)}</button>`:''}</div>`:''}`:`<div class="record-meta">${esc({zh:'删除于 ',ja:'削除 ',en:'Deleted '}[locale]||'')}${datetime(item.deleted_at)}</div>`}</div><div class="word-actions"><button class="${subtab==='trash'?'es-restore-btn':'icon-button'}" data-${subtab==='trash'?'restore':'delete'}="${item.id}" aria-label="${subtab==='trash'?text.restore:text.delete}">${icon(subtab==='trash'?'restore':'trash')}${subtab==='trash'?`<span class="es-restore">${esc({zh:'恢复到单词本',ja:'単語帳に戻す',en:'Restore to words'}[locale]||text.restore)}</span>`:''}</button></div></article>`).join('')}</div>`;
  if(subtab==='words'){if(pending.length){const section=document.createElement('details');section.className='panel revisit-words';section.innerHTML=`<summary><span class="revisit-title">${{zh:'常查单词',en:'Frequently looked up',ja:'よく調べる単語'}[locale]}</span><small class="muted">${number(pending.length)} ${{zh:'个',en:'words',ja:'語'}[locale]}</small><svg class="revisit-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></summary><p class="settings-help">${{zh:'查过多次、还没标为已掌握的词。打开查词卡片或搜索词典时计数，2 秒内重复点同一个词只算一次',en:'Words you looked up often and have not marked as known. Counted when a lookup card opens or you search the dictionary; repeats within 2 seconds count once',ja:'何度も調べ、まだ覚えた印を付けていない語です。辞書カードを開くか検索したときに数え、2秒以内の重複は1回とします'}[locale]}</p><div class="revisit-list">${pending.map(word=>`<span class="revisit-chip"><b>${esc(word.surface)}</b><small>${number(word.lookups)}</small></span>`).join('')}</div>`;
   target.prepend(section);}}
  target.querySelectorAll('[data-delete]').forEach(button=>button.addEventListener('click',()=>confirmDelete(items.find(w=>w.id===Number(button.dataset.delete)))));
  if(subtab==='words')target.querySelectorAll('.word-row').forEach((row,index)=>{const word=items[index],select=document.createElement('select');select.setAttribute('aria-label',
   {zh:'掌握程度',en:'Mastery',ja:'習得度'}[locale]);const labels={zh:['新收录','学习中','熟悉','掌握','熟练'],en:['New','Learning','Familiar','Known','Mastered'],ja:['新規','学習中','見覚えあり',
   '習得','熟知']}[locale];select.innerHTML=labels.map((label,status)=>`<option value="${status}" ${word.status===status?'selected':''}>${label}</option>`).join('');
   select.onchange=async()=>{select.disabled=true;try{await api('set_word_status',{id:word.id,status:Number(select.value)});word.status=Number(select.value);}catch(error){
   select.value=String(word.status);toast(errorMessage(error));}finally{select.disabled=false;}};row.querySelector('.word-actions').prepend(select);});
  target.querySelectorAll('[data-word-sentence]').forEach(button=>button.addEventListener('click',async()=>{const word=items.find(w=>w.id===Number(button.dataset.wordSentence));
   if(!word)return;try{(await import('./sentences-page.js')).focusSentence(word.example_text);}catch{}navigate('learning','sentences');}));
  target.querySelectorAll('[data-word-game]').forEach(button=>button.addEventListener('click',()=>{gameDetail(button.dataset.wordGame);
   }));
  target.querySelectorAll('[data-sentence-delete]').forEach(button=>button.addEventListener('click',async()=>{button.disabled=true;try{await api('sentence_delete',
   {id:Number(button.dataset.sentenceDelete)});renderRoute();}catch(error){button.disabled=false;toast(errorMessage(error));}}));
  target.querySelectorAll('[data-restore]').forEach(button=>button.addEventListener('click',async()=>{try{await api('restore_word',{id:Number(button.dataset.restore)});
   model=await api('home');renderRoute();toast(text.restoreDone);}catch(error){toast(errorMessage(error));}}));
  enhanceSelects(target);commit();
}
function confirmDelete(word,{onDone}={}){if(!word)return;
  const dialog=modal(`<h2>${text.deleteTitle}</h2><p>${text.deleteHint}</p><p class="dialog-word">${esc(word.spelling)}</p><p>${esc(word.reading)}</p><div class="dialog-actions"><button class="secondary" id="cancel-delete">${text.cancel}</button><button class="primary" id="confirm-delete">${text.deleteConfirm}</button></div>`);
  dialog.classList.add('word-delete');
  dialog.querySelector('#cancel-delete').addEventListener('click',()=>dialog.close());
  dialog.querySelector('#confirm-delete').addEventListener('click',async event=>{const button=event.currentTarget;button.disabled=true;try{await api('delete_word',
   {id:word.id});dialog.close();if(onDone){onDone();toast(text.deleteDone);model=await api('home');return;}model=await api('home');renderRoute();toast(text.deleteDone);}catch(error){button.disabled=false;toast(errorMessage(error));}});
}
function dictionary(target){
  const L={zh:{online:'MOJi 联网查词',local:'本地查词',play:'播放 MOJi 发音',audioFail:'发音暂时无法播放',notes:'MOJi 用户笔记',noNotes:'暂无笔记',likes:'赞',fail:'MOJi 暂时无法查询',login:'扫码登录 MOJi',
   logout:'退出登录',signed:'已登录 MOJi',anon:'未登录 · 匿名查询',scan:'用 MOJi 辞書 App「我的 → 扫一扫」扫码',scanned:'已扫描，请在手机上确认',expired:'二维码已过期',refresh:'刷新二维码',bind:'该账号需先在 MOJi App 绑定手机',
   cancel:'取消',back:'返回结果',examples:'例句',detailFail:'详情暂时无法打开',expiredSession:'MOJi 登录已过期，请重新扫码'},
    en:{online:'Search Jisho online',local:'Offline dictionary',play:'Play MOJi audio',audioFail:'Audio is unavailable right now',notes:'MOJi user notes',noNotes:'No notes yet',
     likes:'likes',fail:'Jisho is temporarily unavailable',login:'Sign in to MOJi',logout:'Sign out',signed:'Signed in to MOJi',anon:'Not signed in · anonymous',
     scan:'Scan with the MOJi app (Me → Scan)',scanned:'Scanned, confirm on your phone',expired:'QR code expired',refresh:'Refresh QR code',bind:'Bind a phone number in the MOJi app first',
     cancel:'Cancel',back:'Back to results',examples:'Examples',detailFail:'Could not open the entry',expiredSession:'MOJi session expired, scan again'},
    ja:{online:'MOJi でオンライン検索',local:'ローカル辞書',play:'MOJi の発音を再生',audioFail:'発音を再生できません',notes:'MOJi ユーザーノート',noNotes:'ノートはありません',likes:'いいね',fail:'MOJi に接続できません',
     login:'MOJi にログイン',logout:'ログアウト',signed:'MOJi にログイン済み',anon:'未ログイン · 匿名検索',scan:'MOJi 辞書アプリ「マイページ → スキャン」で読み取る',scanned:'読み取り済み、スマホで確認してください',expired:'QR コードの期限切れ',
     refresh:'QR コードを更新',bind:'先に MOJi アプリで電話番号を登録してください',cancel:'キャンセル',back:'結果に戻る',examples:'例文',detailFail:'詳細を開けません',expiredSession:'MOJi のログインが切れました'}}[locale];
  /* 2026-11-13 English interface: online lookups use Jisho (English definitions); Chinese keeps MOJi, Japanese the existing MOJi path */
  const onlineSource=locale==='en'?'jisho':'moji';
  let ticket=0,poll=0,lastItems=[],lastOnline=false,lastWeblio=false;
  target.innerHTML=`<div class="moji-account" id="moji-account"></div><form class="lookup-form" id="lookup-form" data-select-glass><input type="search" id="lookup-input" autocomplete="off" spellcheck="false" placeholder="${text.lookupHint}" aria-label="${text.dictionary}" maxlength="100"><button type="submit" value="moji" class="primary">${L.online}</button><button type="submit" value="local" class="secondary">${L.local}</button><button type="submit" value="weblio" class="secondary" title="Weblio 国語辞典 / 日中中日辞典">Weblio</button></form><div id="lookup-results"></div>`;
  const account=target.querySelector('#moji-account'),results=target.querySelector('#lookup-results');
  const form=target.querySelector('#lookup-form'),studySelect=document.createElement('select');
  studySelect.name='studyLanguage';
  studySelect.setAttribute('aria-label',{zh:'查词语言',ja:'検索する言語',en:'Lookup language'}[locale]);
  const names=new Intl.DisplayNames(locale,{type:'language'});
  for(const tag of ['ja','en','ko','zh'])studySelect.add(new Option(names.of(tag),tag));
  form.prepend(studySelect);
  /* the chosen language's dictionary is a download of its own: say so here instead of answering every word with nothing */
  let studyOffer=null;
  const offerStudyDictionary=async(ready=()=>{})=>{
    studyOffer?.stop();studyOffer=null;const language=studySelect.value,asked=ticket;
    await import('./reader/modules/study-dictionary.js');
    if(asked!==ticket||studySelect.value!==language||!results.isConnected)return;
    const before=results.innerHTML,host=document.createElement('div');host.className='dict-study-offer';results.append(host);
    studyOffer=window.__megulitStudyDictionary.mount(host,{language,locale,buttonClass:'secondary',
      request:(op,studyLanguage)=>api('study_dict_'+op,{studyLanguage}),
      onState:d=>{const shown=!['unavailable','installed'].includes(d.state);for(const node of results.children)if(node!==host)node.hidden=shown;},
      onReady:fresh=>{host.remove();for(const node of results.children)node.hidden=false;if(fresh&&before)ready();}});
  };
  studySelect.addEventListener('change',()=>{
    const japanese=studySelect.value==='ja';
    for(const button of form.querySelectorAll('button:not([value=local])')){
      button.hidden=!japanese;
      button.type=japanese?'submit':'button';
    }
    account.hidden=!japanese||onlineSource==='jisho';
    stopAudio();unmountEntries();ticket++;lastItems=[];openWanted='';results.innerHTML='';
    if(!japanese)offerStudyDictionary();
    form.querySelector('#lookup-input').focus();
  });
  if(pendingDictionaryQuery){const word=pendingDictionaryQuery,form=target.querySelector('#lookup-form');pendingDictionaryQuery='';target.querySelector('#lookup-input').value=word;
   setTimeout(()=>{if(form.isConnected)(form.querySelector('button[type=submit]:not([value=local])')||form.querySelector('button[value=local]')).click();},0);}
  /* 2026-11-13 评委第二轮：词典还没查时，下面列出常查词释义、最近收的生词、近两周查词，点一下就查；有结果时整块收起（dict-home.js）。
     2026-11-14：原来的「你常查的」胶囊行和常查词面板重复（dh-ready 后被隐藏，先闪一下再消失，搜索框跟着跳），去掉；
     点面板里的词时，联网结果第一条就是这个词就直接打开详情（openWanted） */
  let openWanted='';
  import('./dict-home.js').then(({mountDictHome})=>{if(!results.isConnected)return;return mountDictHome(target,results,{api,esc,number,locale,look:word=>{const input=target.querySelector('#lookup-input'),form=target.querySelector('#lookup-form');if(!input||!form)return;input.value=word;openWanted=word;(form.querySelector('button[type=submit]:not([value=local])')||form.querySelector('button[value=local]')).click();}});}).catch(()=>{});
  /* 2026-11-14：搜索框清空（× 或删光）时回到词典首页，旧结果不再留着 */
  target.querySelector('#lookup-input').addEventListener('input',e=>{if(e.target.value.trim()||!results.innerHTML)return;stopAudio();ticket++;lastItems=[];openWanted='';results.innerHTML='';});
  const stopPoll=()=>{clearTimeout(poll);poll=0;};
  const showStatus=state=>{stopPoll();account.innerHTML=state?.signedIn?`<span class="moji-state signed">${L.signed}${state.name?' · '+esc(state.name):''}</span><button type="button" class="text-button" data-moji-logout>${L.logout}</button>`:`<span class="moji-state">${L.anon}</span><button type="button" class="text-button" data-moji-login>${L.login}</button>`;
    account.querySelector('[data-moji-login]')?.addEventListener('click',startLogin);
    account.querySelector('[data-moji-logout]')?.addEventListener('click',async()=>{try{showStatus(await api('moji_logout'));}catch(error){toast(errorMessage(error));
     }});};
  async function startLogin(){
    stopPoll();account.innerHTML=`<div class="moji-qr-panel"><span class="spinner"></span></div>`;
    let code;try{code=await api('moji_login_start');}catch{toast(L.fail);showStatus(await api('moji_status').catch(()=>({})));return;}
    if(!account.isConnected)return;
    const {qrSvg}=await import('./qr.js'),deadline=Date.now()+code.expiresIn;
    account.innerHTML=`<div class="moji-qr-panel"><div class="moji-qr">${qrSvg(code.content)}</div><div class="moji-qr-side"><p class="moji-qr-hint" data-qr-hint>${L.scan}</p><div class="moji-qr-actions"><button type="button" class="secondary" data-qr-refresh hidden>${L.refresh}</button><button type="button" class="text-button" data-qr-cancel>${L.cancel}</button></div></div></div>`;
    const hint=account.querySelector('[data-qr-hint]'),panel=account.querySelector('.moji-qr-panel');
    account.querySelector('[data-qr-refresh]').onclick=startLogin;
    account.querySelector('[data-qr-cancel]').onclick=async()=>showStatus(await api('moji_status').catch(()=>({})));
    const expire=()=>{stopPoll();panel.classList.add('expired');hint.textContent=L.expired;account.querySelector('[data-qr-refresh]').hidden=false;};
    const tick=async()=>{
      if(!account.isConnected)return stopPoll();
      if(Date.now()>deadline)return expire();
      try{const r=await api('moji_login_poll',{qrcodeId:code.qrcodeId});if(!account.isConnected||!panel.isConnected)return;
        if(r.state==='signed-in')return showStatus(r);
        if(r.state==='expired')return expire();
        if(r.state==='bind'){stopPoll();hint.textContent=L.bind;return;}
        if(r.state==='scanned'){panel.classList.add('scanned');hint.textContent=L.scanned;}
      }catch{}
      poll=setTimeout(tick,3000);
    };
    poll=setTimeout(tick,3000);
  }
  /* 2026-11-15 results use the word page's layout (detail-collect.js mountEntries): headwords left, one row per entry, the current entry on
     the right with its MOJi detail; click / ↑ ↓ switches, rows never move, the wheel scrolls the list */
  let unmountEntries=()=>{},savedSet=null,wantedEntry='',audio=null,audioTicket=0;
  const stopAudio=()=>{audioTicket++;if(audio){audio.pause();audio=null;}};
  /* saved in the language it was looked up in: 行 saved from Chinese is not the Japanese word */
  const loadSaved=async language=>{const rows=await(savedSet||(savedSet=api('vocabulary').catch(()=>[])));return new Set(rows.filter(r=>(r.language||'ja')===language).map(r=>r.spelling||r.reading).filter(Boolean));};
  const renderList=async()=>{stopAudio();unmountEntries();unmountEntries=()=>{};
    if(!lastItems.length){results.innerHTML=empty(text.noDefinition,'word');if(studySelect.value!=='ja')offerStudyDictionary(()=>form.requestSubmit(form.querySelector('button[value=local]')));return;}
    const request=ticket,[{mountEntries},saved]=await Promise.all([import('./detail-collect.js'),loadSaved(String(lastItems[0].studyLanguage||'ja').split('-')[0])]);if(request!==ticket||!results.isConnected)return;
    results.innerHTML='<div class="dict-entries"></div>';const box=results.firstElementChild,wanted=wantedEntry;wantedEntry='';
    /* local text goes through formatDefinition: clean senses, no →英和 or (n,vs) tags, one sense per line */
    const items=lastOnline?lastItems:lastItems.map(w=>w.source==='user'?w:({...w,definition:formatDefinition(w.definition).map(g=>g.glosses.join('；')).join('\n')||w.definition}));
    unmountEntries=mountEntries(box,{items,source:lastOnline?onlineSource:'local',...(lastWeblio?{source:'weblio'}:{}),locale,esc,wanted,savedSpellings:saved,
     loadDetail:lastOnline&&onlineSource==='moji'?async item=>{try{return await api('moji_word',{id:item.id});}catch(error){
      if(String(error?.message||error).includes('MOJI_SESSION_EXPIRED')){toast(L.expiredSession);showStatus({});}throw error;}}:null,
     loadNotes:lastOnline&&onlineSource==='moji'?(item,page)=>api('moji_comments',{id:item.id,page}):null,
     onPlay:async item=>{stopAudio();const req=audioTicket;let a=null;const clear=()=>{if(audio===a)audio=null;};
      try{const r=await api('moji_audio',{id:item.id});if(req!==audioTicket||!results.isConnected)return;
       a=new Audio(r.audio);audio=a;a.addEventListener('ended',clear,{once:true});a.addEventListener('error',clear,{once:true});
       await a.play();
      }catch{clear();if(req===audioTicket&&results.isConnected)toast(L.audioFail);}},
     onAnki:async(item,example)=>{try{const made=await api('dictionary_anki',{word:item.surface||item.spelling||item.reading,studyLanguage:item.studyLanguage,...(item.studyLanguage&&{entryId:item.entryId}),...example});
      toast(made?.queued?keptText(locale):`${{zh:'已加入 Anki',ja:'Anki に追加しました',en:'Added to Anki'}[locale]} · ${item.spelling||item.reading}`);
      savedSet=null;}catch(error){toast(errorMessage(error));throw error;}},
     onSave:async item=>{try{const r=await api('reading_save_word',{key:item.spelling||item.reading,base:item.spelling||item.reading});
      toast(`${{zh:'已加入单词本',ja:'単語帳に追加しました',en:'Added to your words'}[locale]} · ${r?.spelling||item.spelling||item.reading}`);savedSet=null;}catch(error){toast(errorMessage(error));throw error;}}});
  };
  if(onlineSource==='jisho')account.hidden=true;else api('moji_status').then(state=>{if(account.isConnected&&!account.querySelector('.moji-qr-panel'))showStatus(state);}).catch(()=>showStatus({}));
  target.querySelector('#lookup-form').addEventListener('submit',async event=>{
    event.preventDefault();const query=target.querySelector('#lookup-input').value.trim();if(!query)return;
    stopAudio();
    const studyLanguage=studySelect.value,japanese=studyLanguage==='ja';
    const request=++ticket,online=japanese&&event.submitter?.value!=='local',viaWeblio=japanese&&event.submitter?.value==='weblio',wanted=openWanted===query,language=locale==='en'?'en':'zh';openWanted='';
    /* one search = one look-up: the local fallback reuses the same operationId, so it can never be counted twice */
    const operationId=crypto.randomUUID();
    results.innerHTML=loading();
    try{
      let items,used=online;
      /* #1110 the Weblio button asks Weblio 国語辞典 / 日中中日辞典; a failure falls back to the local dictionary like MOJi */
      try{items=await api('dictionary',{query,source:viaWeblio?'weblio':online?onlineSource:'local',studyLanguage,language,operationId});}
      catch(error){if(!online)throw error;if(request===ticket)toast(viaWeblio?{zh:/WEBLIO_TIMEOUT/.test(error?.message)?'Weblio 响应超时，先显示本地词典':'暂时连不上 Weblio，先显示本地词典',ja:'Weblio に接続できません。ローカル辞書を表示します',en:'Could not reach Weblio; showing the offline dictionary'}[locale]:L.fail);used=false;items=await api('dictionary',{query,source:'local',language,operationId});
       }
      if(online&&used&&!items.length){const local=await api('dictionary',{query,source:'local',language,operationId}).catch(()=>[]);if(local.length){
       items=local;used=false;}}
      if(request!==ticket||!results.isConnected)return;
      lastWeblio=viaWeblio&&used;lastItems=items;lastOnline=used;wantedEntry=query;renderList();
      api('home').then(next=>{if(request===ticket&&results.isConnected)model=next;}).catch(()=>{});
    }catch(error){if(request===ticket&&results.isConnected)results.innerHTML=empty(online?L.fail:text.serviceFailed,'word');}
  });
  if(pendingLookup){const word=pendingLookup;pendingLookup='';const input=target.querySelector('#lookup-input');input.value=word;/* the form is attached by commit() after this returns */setTimeout(()=>{
   const form=target.querySelector('#lookup-form');if(form?.isConnected)form.requestSubmit(form.querySelector('button[value=moji]'));},0);}
  return ()=>{stopAudio();stopPoll();unmountEntries();unmountEntries=()=>{};};
}
/* 2026-11-13 Anki review HUD: the latest played game's art for its background, and the window's own full screen */
 const ankiCover=()=>recentGames(model.games||[]).find(g=>g.cover)?.cover||'',ankiWindow=action=>invoke('window_action',{action});
 async function review(token,target){
  target.innerHTML=`<div class="tabs review-sources"><button class="tab active" data-review-source="anki">${text.ankiReview}</button><button class="tab" data-review-source="local">${text.localReview}</button></div><div id="review-content"></div>`;
  const content=target.querySelector('#review-content');
  let sourceTicket=0;
  target.querySelectorAll('[data-review-source]').forEach(button=>button.onclick=()=>{const ticket=++sourceTicket;target.querySelectorAll('[data-review-source]').forEach(b=>b.classList.toggle('active',
   b===button));const isCurrent=()=>token===pageToken&&ticket===sourceTicket&&button.classList.contains('active')&&content.isConnected;
   if(button.dataset.reviewSource==='anki')renderAnkiReview({target:content,api,text,esc,isCurrent,
   toast,cover:ankiCover,windowAction:ankiWindow}).catch(error=>toast(errorMessage(error)));else localReview(token,content,isCurrent);});
  const ankiTicket=++sourceTicket;
  /* 1.4.26 P0 (复习 tab blank): this first render runs before learning() commits target into the page, so content is not
     connected yet and must not be required to be; the page token and the source ticket already drop a stale render */
  await renderAnkiReview({target:content,api,text,esc,isCurrent:()=>token===pageToken&&ankiTicket===sourceTicket&&!!target.querySelector('[data-review-source="anki"]')?.classList.contains('active'),
   toast,quiet:true,cover:ankiCover,windowAction:ankiWindow});
}
async function localReview(token,target,isCurrent=()=>token===pageToken&&target.isConnected){
  const host=target;let words,chosen;try{[words,chosen]=await Promise.all([api('vocabulary'),languageSwitch({api,locale,onChange:()=>localReview(token,host,isCurrent)})]);}catch(error){if(isCurrent())toast(errorMessage(error));return;}
  if(!isCurrent())return;
  if(chosen.bar){words=words.filter(word=>word.language===chosen.language);const page=document.createElement('div');target.replaceChildren(chosen.bar,page);target=page;}
  if(!words.length){target.innerHTML=empty(text.emptyWords,'learning');return;}
  let index=0,revealed=false,busy=false;
  function draw(){if(!isCurrent())return;const word=words[index];if(!word){target.innerHTML=empty(text.reviewDone,'check',String(words.length));return;}
    target.innerHTML=reviewCardHTML({spelling:word.spelling,reading:word.reading,definition:definitions(word.definitions),index,total:words.length,revealed,labels:text,esc});
    const nextButton=target.querySelector('#review-next');
    nextButton.addEventListener('click',async()=>{if(busy)return;if(revealed){busy=true;nextButton.disabled=true;const at=xpSpot(nextButton);try{await api('record_review',{id:word.id});import('./xp.js').then(m=>m.refreshXp(api,{section:'review',locale,anchor:at})).catch(()=>{});}catch(error){busy=false;if(isCurrent()&&nextButton.isConnected)nextButton.disabled=false;if(isCurrent())toast(errorMessage(error));return;}busy=false;if(!isCurrent())return;index++;revealed=false;}else revealed=true;
     draw();});
  }draw();
}
const settingsScroll=new Map();
function rememberSettingsScroll(){const c=document.querySelector('#main .settings-content');if(c&&settingsSection)settingsScroll.set(settingsSection,c.scrollTop);
 }
function restoreSettingsScroll(section){const target=settingsScroll.get(section)||0;let tries=0;const step=()=>{const c=document.querySelector('#main .settings-content');
 if(c&&c.querySelector('form,section,.panel')){c.classList.remove('g-enter');void c.offsetWidth;c.classList.add('g-enter');if(target)c.scrollTo({top:target,behavior:'smooth'});
 return;}if(++tries<60)requestAnimationFrame(step);};requestAnimationFrame(step);}
async function settings(token){
  stopDetailPage=stopSettings;
  await renderSettings({main:document.querySelector('#main'),api,invoke,text,locale,esc,toast,heading,basicSettings,homeContext,isCurrent:()=>token===pageToken,section:settingsSection,openProfile:()=>openProfile(),
   setSection:value=>{rememberSettingsScroll();try{localStorage.setItem('megulit-settings-section',value||'');}catch{}settingsSection=value;restoreSettingsScroll(value);
   },profile:settingsProfile,setProfile:value=>settingsProfile=value,onSaved:async result=>{const next=await api('home'),reload=!result?.scope||result.scope==='background-toggle';
   const image=reload?(next.preferences.homeBackground?await api('background'):''):undefined;
   /* Glow and line preferences save separately from the picture controls. A preference-only refresh must not replace their unsaved preview. */
   model=next;if(!result?.scope||result.scope==='reset')backgroundEdits={};else backgroundSaved();
   setAppearance();showLearningMode(model.launchDefaults,locale);if(reload)applyBackground(image);}});
  if(token===pageToken&&settingsSection)restoreSettingsScroll(settingsSection);
}
function basicSettings(main=document.querySelector('#main')){
  const prefs=model.preferences;
  const extra={zh:{theme:'明暗模式',dark:'深灰',black:'纯黑',light:'浅色',avatar:'头像',choose:'选择图片',home:'主页背景图片'},ja:{theme:'配色モード',dark:'ダーク',black:'ブラック',light:'ライト',avatar:'プロフィール画像',
   choose:'画像を選択',home:'ホーム背景画像'},en:{theme:'Color mode',dark:'Dark',black:'Black',light:'Light',avatar:'Avatar',choose:'Choose image',home:'Home background image'}}[locale];
  /* 2026-12-07 (owner: 「这恢复默认太丑了」): a small round icon beside the swatch, only while the colour is not the default */
  const colorReset=(kind,shown)=>`<button type="button" class="color-reset" data-${kind}-reset ${shown?'':'hidden'} title="${({zh:'恢复默认',en:'Reset to default',ja:'既定に戻す'})[locale]}" aria-label="${({zh:'恢复默认',en:'Reset to default',ja:'既定に戻す'})[locale]}"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.2 6.4A5 5 0 1 1 3 9.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M2.6 3.2v3.4H6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`;
  main.innerHTML=heading(text.settings)+`<form id="settings-form"><section class="panel appearance-panel"><h2 class="panel-title">${text.appearance}</h2>
  <label class="settings-row"><div><span class="settings-label">${extra.theme}</span><div class="settings-help">${({zh:'界面的底色：深灰、纯黑或浅色',en:'The base of the interface: dark grey, black or light',ja:'画面の地色：ダーク・ブラック・ライト'})[locale]}</div></div><select name="themeMode">${['dark','black','light'].map(mode=>`<option value="${mode}" ${prefs.themeMode===mode?'selected':''}>${extra[mode]}</option>`).join('')}</select></label>
<div class="settings-row"><div><div class="settings-label">${text.accent}</div><div class="settings-help">${({zh:'按钮、开关和选中标记的主色',en:'Main colour of buttons, switches and selections',ja:'ボタン・スイッチ・選択表示の色'})[locale]}</div></div><div class="color-swatches"><span class="accent-chips" data-accent-chips>${accentChipsHTML(prefs)}</span><label class="accent-custom">${({zh:'自定义…',ja:'カスタム…',en:'Custom…'})[locale]}<input type="color" name="accent" data-color-action="saveAccent" aria-label="${text.accent}" value="${esc(prefs.accent)}"></label></div></div>
  <div class="settings-row ui-scale-row"><div><div class="settings-label">${({zh:'界面尺寸',en:'Interface size',ja:'画面の表示サイズ'})[locale]}</div><div class="settings-help">${({zh:'整个界面一起放大或缩小，游戏里的阅读层不受影响',en:'Scales the whole interface; the in-game reader is not affected',ja:'画面全体を拡大・縮小します。ゲーム内の読み取り層には影響しません'})[locale]}</div></div><span class="segmented mg-subnav-track is-minor" role="radiogroup" aria-label="${({zh:'界面尺寸',en:'Interface size',ja:'画面の表示サイズ'})[locale]}">${[[0.85,{zh:'小',en:'Small',ja:'小'}],[1,{zh:'标准',en:'Standard',ja:'標準'}],[1.15,{zh:'大',en:'Large',ja:'大'}],[1.3,{zh:'特大',en:'Extra large',ja:'特大'}]].map(([v,l])=>`<button type="button" role="radio" data-ui-scale="${v}" aria-checked="${(Number(prefs.homeFontScale)||1)===v}">${l[locale]}</button>`).join('')}<input type="number" hidden name="homeFontScale" min="0.85" max="1.3" step="0.15" value="${Number(prefs.homeFontScale)||1}"></span></div>
  <label class="settings-row"><div><div class="settings-label">${text.font}</div><div class="settings-help">${({zh:'界面文字的字体，留空用系统字体；游戏里的文字不受影响',en:'Font of the interface text; empty uses the system font. In-game text is not affected',ja:'画面の文字のフォント。空欄でシステムフォント。ゲーム内の文字には影響しません'})[locale]}</div></div><input name="fontFamily" list="interface-fonts" placeholder="${text.systemFont}" value="${esc(prefs.fontFamily||'')}" maxlength="120"><datalist id="interface-fonts"><option value="Microsoft YaHei UI"><option value="Segoe UI"><option value="Yu Gothic UI"><option value="Meiryo"></datalist></label>
  ${veilSettingsHTML(prefs,locale)}
  <details class="settings-more" data-more-appearance><summary><span class="settings-label">${({zh:'更多外观选项',en:'More appearance options',ja:'その他の外観'})[locale]}</span><small class="settings-help">${({zh:'顶部栏、玻璃面板和点缀的颜色，毛玻璃面板',en:'Top bar, glass panel and detail colours, frosted panels',ja:'トップバー・ガラス・装飾の色、すりガラス'})[locale]}</small></summary>
  <label class="settings-row"><div><div class="settings-label">${({zh:'顶部栏颜色',en:'Top bar colour',ja:'トップバーの色'})[locale]}</div><div class="settings-help">${({zh:'顶部横栏的底色，logo 周围的光会跟着变化',en:'Base colour of the top bar; the light around the logo follows it',ja:'トップバーの地色。ロゴ周りの光も追従します'})[locale]}</div></div><span class="glass-color-control">${colorReset('bar',(prefs.barColor||'#1a1110').toLowerCase()!=='#1a1110')}<input type="color" name="barColor" value="${esc(prefs.barColor||'#1a1110')}"></span></label>
  <div class="settings-row"><div><div class="settings-label">${({zh:'玻璃面板颜色',en:'Glass panel colour',ja:'すりガラスの色'})[locale]}</div><div class="settings-help">${({zh:'毛玻璃面板的底色，与强调色分开',en:'Tint of the frosted panels, separate from the accent',ja:'すりガラスパネルの地色（強調色とは別）'})[locale]}</div></div><span class="glass-color-control">${colorReset('glass',!!prefs.glassColor)}<input type="color" name="glassColor" data-empty="${prefs.glassColor?'false':'true'}" value="${esc(prefs.glassColor||(prefs.themeMode==='light'?'#fff7f2':'#2a1c1b'))}"></span></div>
  <div class="settings-row"><div><div class="settings-label">${({zh:'点缀色',en:'Detail colour',ja:'装飾色'})[locale]}</div><div class="settings-help">${({zh:'细线、菱形、展开的分类标题等点缀，默认金色，与强调色分开',en:'Thin rules, diamonds and open headings (gold by default); separate from the accent',ja:'細線・菱形・開いた見出しなどの装飾（既定は金色）。強調色とは別'})[locale]}</div></div><span class="glass-color-control">${colorReset('gold',!!prefs.goldColor)}<input type="color" name="goldColor" data-empty="${prefs.goldColor?'false':'true'}" value="${esc(prefs.goldColor||'#edb56e')}"></span></div>
  </details></section>
  <section class="panel"><h2 class="panel-title">${text.general}</h2>
  <label class="settings-row"><div class="settings-label">${text.language}</div><select name="language"><option value="zh" ${locale==='zh'?'selected':''}>简体中文</option><option value="ja" ${locale==='ja'?'selected':''}>日本語</option><option value="en" ${locale==='en'?'selected':''}>English</option></select></label>
  <label class="settings-row"><div><div class="settings-label">${text.username}</div><div class="settings-help">${text.usernameHint}</div></div><input name="username" maxlength="80" value="${esc(prefs.username)}"></label>
  <label class="settings-row"><div><div class="settings-label">${({zh:'自动切换为日文',en:'Switch to Japanese automatically',ja:'日本語へ自動で切り替え'})[locale]}</div><div class="settings-help">${({zh:'中文或英文版的游戏文件夹里有日文数据时，自动换成日文；可在通知或 换成日文 里撤销',en:'When a Chinese or English build still has the Japanese data in its folder, switch it to Japanese; undo from the notice or Japanese original restore',ja:'中国語版・英語版のフォルダーに日本語データがあれば日本語に切り替えます。通知か「日本語版へ」で元に戻せます'})[locale]}</div></div><input type="checkbox" class="switch" data-jp-auto-global checked></label>
  <label class="settings-row"><div><div class="settings-label">${text.closeToTray}</div><div class="settings-help">${text.closeHint}</div></div><input type="checkbox" class="switch" name="closeToTray" ${prefs.closeToTray?'checked':''}></label><label class="settings-row"><div><div class="settings-label">${({zh:'关闭窗口时询问',en:'Ask when closing the window',ja:'閉じるときに確認する'})[locale]}</div><div class="settings-help">${({zh:'点右上角关闭时，先问是收进托盘还是退出',en:'Ask whether to go to the tray or quit when you click close',ja:'閉じるボタンでトレイ格納か終了かを確認します'})[locale]}</div></div><input type="checkbox" class="switch" name="closeAsk" ${prefs.closeAsk!==false?'checked':''}></label><label class="settings-row" data-elevation-row hidden><div><div class="settings-label">${({zh:'以管理员身份运行，不再询问',en:'Run as administrator without asking',ja:'管理者として実行し、確認しない'})[locale]}</div><div class="settings-help">${({zh:'能读取以管理员权限运行的游戏（比如 Steam 设成了以管理员身份运行）。开启时 Windows 确认一次，之后打开不再询问；MeguLit 的安装目录会改为只有管理员能修改。注意：MeguLit 启动的游戏和补丁工具也会以管理员身份运行',en:'Reads games that run with administrator rights (for example when Steam runs as administrator). Windows confirms once when you turn this on, then MeguLit opens without asking; its install folder becomes changeable by administrators only. Note: games and patch tools MeguLit starts also run as administrator',ja:'管理者権限で動くゲーム（Steam を管理者として実行している場合など）も読み取れます。オンにするとき Windows で一度確認し、以後は確認なしで開きます。MeguLit のインストールフォルダーは管理者だけが変更できるようになります。注意：MeguLit から起動するゲームやパッチツールも管理者として動きます'})[locale]}</div></div><input type="checkbox" class="switch" data-elevation-setting></label></section>
  </form>`;
  const form=main.querySelector('#settings-form');
  {const box=form.querySelector('[data-jp-auto-global]');api('jp_auto_get').then(r=>{box.checked=r.enabled!==false;}).catch(()=>{});
   box.addEventListener('change',e=>{e.stopPropagation();api('jp_auto_set',{enabled:box.checked}).catch(e=>toast(errorMessage(e)));});}
  {const box=form.querySelector('[data-elevation-setting]'),row=box?.closest('[data-elevation-row]');
   if(box)api('elevation_status').then(r=>{if(!r?.available)return;box.checked=r.silent===true;row.hidden=false;}).catch(()=>{});
   box?.addEventListener('change',e=>{e.stopPropagation();box.disabled=true;api('elevation_silent',{on:box.checked}).then(r=>{box.checked=r.silent===true;}).catch(e=>{box.checked=!box.checked;toast(errorMessage(e));}).finally(()=>{box.disabled=false;});});}
  mountSystem32Repair(form.querySelector('[data-elevation-row]'),{api,locale,esc,toast});
  form.querySelectorAll('[name=username],[name=fontFamily],[name=themeMode]').forEach(input=>input.closest('.settings-row')?.classList.add('compact-setting'));
  mountAppearancePreview(form,locale,{context:homeContext,veil:()=>veilOf({...model.preferences,...veilPrefsFromForm(form,model.preferences)},'home')||{a:.35,b:14,s:0},zoom:()=>(Number(form.elements.homeFontScale?.value)||1)/(appliedUiZoom||1)});
  const glassInput=form.elements.glassColor,glassReset=form.querySelector('[data-glass-reset]');
  glassInput.addEventListener('input',()=>{glassInput.dataset.empty='false';glassReset.hidden=false;});
  glassReset.onclick=()=>{glassInput.dataset.empty='true';glassReset.hidden=true;glassInput.value=prefs.themeMode==='light'?'#fff7f2':'#2a1c1b';glassInput.dispatchEvent(new Event('change',{bubbles:true}));};
  {const bar=form.elements.barColor,reset=form.querySelector('[data-bar-reset]');bar.addEventListener('input',()=>{reset.hidden=bar.value.toLowerCase()==='#1a1110';});
   reset.onclick=()=>{bar.value='#1a1110';reset.hidden=true;bar.dispatchEvent(new Event('input',{bubbles:true}));bar.dispatchEvent(new Event('change',{bubbles:true}));};}
  const previewAppearance=()=>setAppearance({...model.preferences,...veilPrefsFromForm(form,model.preferences),goldColor:form.elements.goldColor.dataset.empty==='true'?'':form.elements.goldColor.value,
   glassColor:glassInput.dataset.empty==='true'?'':glassInput.value,barColor:form.elements.barColor.value,accent:form.elements.accent.value,themeMode:form.elements.themeMode.value,fontFamily:form.elements.fontFamily.value});
  form.addEventListener('input',previewAppearance);form.addEventListener('change',previewAppearance);
  /* the page whose glass is being set shows behind the settings while it is adjusted */
  bindVeilSettings(form,prefs,locale,key=>{document.documentElement.dataset.stage=key;applyVeil({...model.preferences,...veilPrefsFromForm(form,model.preferences)},key);syncStage();});
  {const field=form.elements.homeFontScale;form.querySelectorAll('[data-ui-scale]').forEach(button=>button.addEventListener('click',()=>{field.value=button.dataset.uiScale;
   form.querySelectorAll('[data-ui-scale]').forEach(b=>b.setAttribute('aria-checked',String(b===button)));field.dispatchEvent(new Event('change',{bubbles:true}));}));}
  const goldInput=form.elements.goldColor,goldReset=form.querySelector('[data-gold-reset]');
  goldInput.addEventListener('input',()=>{goldInput.dataset.empty='false';goldReset.hidden=false;});
  goldReset.onclick=()=>{goldInput.dataset.empty='true';goldReset.hidden=true;goldInput.value='#edb56e';goldInput.dispatchEvent(new Event('change',{bubbles:true}));};


  form.querySelectorAll('[data-basic-slider]').forEach(number=>{const range=form.elements.namedItem(number.dataset.basicSlider);range.addEventListener('input',()=>{
   range.value=String(Number(Number(range.value).toFixed(3)));number.value=range.value;});number.addEventListener('input',()=>{if(number.value!==''&&number.checkValidity()){
   range.value=number.value;range.dispatchEvent(new Event('input',{bubbles:true}));}});});

  for(const[slot,label]of []){
    const row=document.createElement('div');row.className='settings-row';row.innerHTML=`<span class="settings-label">${label}</span><div class="image-picker"><img alt="" hidden><button type="button" class="secondary">${extra.choose}</button></div>`;
     form.querySelector('.panel').append(row);
    api('asset_get',{slot}).then(image=>{if(row.isConnected&&image){row.querySelector('img').src=image;row.querySelector('img').hidden=false;}}).catch(()=>{});
    row.querySelector('button').onclick=async event=>{const button=event.currentTarget;button.disabled=true;try{const path=await invoke('pick_image');if(path){await api('asset_set',
     {slot,path});row.querySelector('img').src=await api('asset_get',{slot});row.querySelector('img').hidden=false;toast(text.saved);}}catch(error){toast(errorMessage(error));
     }finally{button.disabled=false;}};
  }
  const bindAccentChips=()=>form.querySelectorAll('[data-color]').forEach(button=>button.addEventListener('click',()=>{form.elements.accent.value=button.dataset.color;
   form.elements.accent.dispatchEvent(new Event('input'));form.elements.accent.dispatchEvent(new Event('change',{bubbles:true}));}));bindAccentChips();
  // The picker's "save to accent colours" keeps up to eight custom accents, newest first.
  form.elements.accent.addEventListener('megulit-color-action',async event=>{const value=String(event.detail).toLowerCase(),list=[value,...(model.preferences.accentPresets||[]).filter(v=>v!==value)].slice(0,
   8);try{const saved=await api('save_preferences',{values:{accentPresets:list}});model.preferences.accentPresets=saved.accentPresets||list;form.querySelector('[data-accent-chips]').innerHTML=accentChipsHTML({
   ...model.preferences,accent:form.elements.accent.value});bindAccentChips();}catch(error){toast(errorMessage(error));}});
  form.elements.accent.addEventListener('input',()=>{document.documentElement.style.setProperty('--accent',form.elements.accent.value);form.querySelectorAll('.swatch').forEach(s=>s.classList.toggle('active',
   s.dataset.color===form.elements.accent.value));});
  const saveStatus=main.closest('.settings-content').parentElement.parentElement.querySelector('.settings-autosave-status');
  mountSettingsAutosave({form,locale,status:saveStatus,save:async values=>{const languageChanged=values.language!==model.preferences.language;model.preferences=await api('save_preferences',
   {values});setAppearance();if(languageChanged){shell();renderRoute();await invoke('set_tray_language',{language:locale});}}});
}
function learningSlot(){
 const main=document.querySelector('#main');
 if(main.dataset.page!=='learning'||!main.querySelector('#learning-content')){
  main.innerHTML=heading(text.learning)+tabs(LEARNING_TABS,{groups:LEARNING_GROUPS,tools:['trash']})+'<div id="learning-content">'+loading()+'</div>';
  main.dataset.page='learning';bindTabs('learning');
 }
 main.querySelectorAll(':scope > .tabs [data-tab]').forEach(button=>button.classList.toggle('active',button.dataset.tab===subtab));
 return main.querySelector('#learning-content');
}
let statisticsSelection={range:'month',date:new Date().toLocaleDateString('en-CA')};
async function statistics(token){
 subtab='statistics';const main=learningSlot();main.closest('.main').classList.remove('review-page');
 const env={locale,text,esc,icon,duration,number,cover,gameById:id=>(model.games||[]).find(g=>g.id===id)};
 if(main.dataset.tab!=='statistics'){main.innerHTML=loading();main.dataset.tab='statistics';}
 if(token!==pageToken)return;try{const {language,bar}=await languageSwitch({api,locale,onChange:()=>renderRoute()});if(token!==pageToken)return;let page=main;if(bar){page=document.createElement('div');main.replaceChildren(bar,page);}
 await mountStatistics(page,{api:language?(action,body)=>api(action,action==='statistics'?{...body,studyLanguage:language}:body):api,env,selection:statisticsSelection,onSelection:selection=>{statisticsSelection=selection;}});}catch(error){
  learningFailed(main,error,token);}
}
/* E459 (user, v1.4.3: 单词 / 句子 / 读过的词 / 学习统计 stayed on 「…」): a learning page whose data did not arrive says
   so and offers to try again, instead of leaving the previous page's placeholder on screen */
function learningFailed(target,error,token){if(token!==pageToken||!target)return;target.innerHTML=`<section class="panel learning-failed"><p>${esc(errorMessage(error))}</p><button type="button" class="secondary" data-learning-retry>${{zh:'重试',ja:'再試行',en:'Retry'}[locale]}</button></section>`;
 target.querySelector('[data-learning-retry]').onclick=()=>renderRoute();}

function loading(){return '<div class="loading-screen"><span class="spinner" aria-label="'+text.loading+'"></span></div>';}
/* v1.1.6 (user): the second-level tab bar starts under the first top tab (首页), on every page and size */
/* the 个人主页 pill at the right of the top bar: opens the 个人主页 page (route 'profile'); shows your picture and name once known */
let topProfileRevision=0;
async function paintTopProfile(){
 const revision=++topProfileRevision,me=document.querySelector('[data-top-me]');if(!me)return;
 try{
  const [data,account]=await Promise.all([api('profile_chip',{}),api('account_status',{autoSync:false}).catch(()=>null)]);
  if(revision!==topProfileRevision||!me.isConnected)return;
  const out=account?.configured===true&&!account.loggedIn,name=out?({zh:'登录 / 注册',ja:'ログイン / 登録',en:'Sign in / Sign up'})[locale]:data.name||me.getAttribute('aria-label');me.classList.toggle('is-out',out);
  me.querySelector('.leaderboard-avatar')?.replaceWith(document.createRange().createContextualFragment(
   avatarHTML({name,avatar:data.self?.avatar},data.avatars||{},esc)));
  me.querySelector('.top-me-name').textContent=name;me.title=name;
 }catch{}
}
window.addEventListener('megulit-profile-changed',paintTopProfile);
/* 2026-12-07 个人主页 is a page: your own (subtab '') or another reader's, read-only (subtab = their pid). person keeps the
   name and picture of the reader clicked on the 社区 page, so their page has them before their card arrives. */
let profilePerson=null;
function openProfile(person=null,images={}){profilePerson=person&&!person.me&&person.pid?{...person,images}:null;navigate('profile',profilePerson?.pid||'');}
/* 唯一的登录入口；注册完去个人主页，「现在可以」列在最上面。accountStep 带人去做其中一件：打开那一页，能直接点开的就点开 */
function signIn(tab=''){openAccountDialog({api,locale,esc,toast,tab,onDone:({created,newcomer})=>{if((created||newcomer)&&route!=='profile')openProfile();else if(route==='profile')renderRoute();}});}
const ACCOUNT_STEP_SECTION={password:'account',anki:'anki'};
async function accountStep(id){
 if(['talk','board','sync'].includes(id))markStep(id);
 if(id==='talk'||id==='board'){setLeaderboardView({tab:id==='talk'?'forum':'board'});await navigate('leaderboard');}
 else if(id==='sync'){await api('open_source',{url:'https://megulit.com/me/'}).catch(()=>toast(text.serviceFailed));if(route==='profile')dispatchEvent(new Event('megulit-profile-changed'));}
 else if(ACCOUNT_STEP_SECTION[id]){settingsSection=ACCOUNT_STEP_SECTION[id];settingsProfile='';await navigate('settings');}
 else if(id==='game'){await navigate('library');document.querySelector('#main [data-add],#main #add-game')?.click();}
 else document.querySelector(id==='nickname'?'#main [data-hero-name]':'#main [data-hero-avatar]')?.click();
}
function bindTopProfile(){
 const me=document.querySelector('[data-top-me]');if(!me)return;
 me.addEventListener('click',()=>me.classList.contains('is-out')?signIn():openProfile());
 paintTopProfile();
}
function syncStage(){const main=document.querySelector('#main'),layer=document.querySelector('.stage-cover');if(!main||!layer)return;const stage=document.documentElement.dataset.stage||'',
 src=main.querySelector(':scope>.dtv-bg');layer.hidden=!stage;layer.dataset.stage=stage;if(src){layer.dataset.kind=[...src.classList].filter(c=>c!=='dtv-bg').join(' ');
 layer.querySelector('.dtv-glyph').textContent=src.querySelector('.dtv-glyph')?.textContent||'';}else{layer.dataset.kind='';layer.querySelector('.dtv-glyph').textContent='';
 }layer.dataset.glyphStage=stage;}
let stageWatch=null;function watchStage(){const main=document.querySelector('#main');if(!main||stageWatch?.main===main)return;stageWatch?.observer.disconnect();
 const observer=new MutationObserver(syncStage);observer.observe(main,{childList:true});stageWatch={main,observer};}
let stopDetailPage=()=>{},torchMonument=null,parkedNovel=null;
/* 2026-11-26 (#1090) renderRoute is called without await from clicks, events and timers (24 places); work before its own try (stage, veil,
   the leaving page's stop, the fade) that threw became an unhandled rejection. Every failure is now a route failure, logged as one */
function renderGameDetail(main,id,tab,isCurrent,onBack,refresh=renderRoute,onSlow){
 return renderGamePage({main,id,tab,onSlow,api,invoke,locale,text,esc,icon,cover,duration,datetime,relativeTime,number,definitions,isCurrent,
     onRedownload:openRemoteStorage,
     onBack,onLaunch:startGame,modal,versions:versionChoices(model,id,locale),onVersion:next=>{if(!isCurrent())return;if(route==='library')gameDetail(next);else{selectedGameId=next;gameTab='';navigate('game');}},onEdit:editGame,onJapaneseRestore:only=>japaneseRestore(only),onRemove:removeGame,onForum:game=>{setForumFilter({game:String(game?.title||''),engine:'',
     tag:'',mine:false});setLeaderboardView({tab:'forum'});navigate('leaderboard');},onLookup:word=>{pendingLookup=word;navigate('learning','dictionary');},onOriginalChanged:async()=>{model=await api('home');if(isCurrent())refresh();
     },toast});
}

function renderRoute(){return renderRouteNow().catch(error=>{window.megulitYuiStage?.('route-failed');console.error('renderRoute',route,error);});}
async function renderRouteNow(){
  if(previewTheme){previewTheme=null;syncTopTabs();}
  stopThemeView();/* a theme that drew the library cleans up when the page changes */
  placeReaderNotice();
  if(route==='novel'&&document.querySelector('#main.nv-reading'))return;
  watchStage();
  if(route!=='novel'&&stopDetailPage.suspendReader?.()) parkedNovel=stopDetailPage;
  else stopDetailPage();
  stopDetailPage=()=>{};
  stopHistoryView();stopHistoryView=()=>{};
  const token=++pageToken,main=document.querySelector('#main');document.documentElement.dataset.stage=stageFor(route);applyVeil(model.preferences);syncStage();{
   // Start independent reads during the outgoing animation; the library waits for them at most 800 ms (prepareLibraryData) so a visit draws once.
   if(route==='library'){
    libraryBooksAsked=false;libraryCollectionsReady=null;
    if(libraryView()==='manage'||activeLibraryTheme().render)prepareLibraryData();
   }
   const group=route==='statistics'?'learning':route,leaving=!!main.dataset.lastRoute&&main.dataset.lastRoute!==group,out=!leaving?null:main.querySelector(':scope>.tv-home,:scope>.hd')||(main.querySelector(':scope>.dtv-bg')?main:null);
   if(out&&!matchMedia('(prefers-reduced-motion:reduce)').matches){const targets=out===main?[...main.children].filter(el=>!el.matches('.tabs,.dtv-bg,.dtv-marks')):[out];
   targets.forEach(el=>el.style.pointerEvents='none');await Promise.race([Promise.all(targets.map(el=>el.animate([{opacity:1},{opacity:0}],{duration:200,easing:'cubic-bezier(.4,0,1,1)',
   fill:'forwards'}).finished.catch(()=>{}))),new Promise(r=>setTimeout(r,260))]);if(token!==pageToken)return;}}main.classList.toggle('home-page',route==='home');main.dataset.route=route;
   if(route!=='home'){stopShelf();stopShelf=()=>{};main.onscroll=null;if(route==='game'){const g=model.games.find(x=>x.id===selectedGameId);paintGlow(g?.cover||'');
   }else if(route==='library'){/* 店主 12-16：库也要首页的动态光晕当背景装饰，颜色取最近玩的封面三色；画在 .stage-cover 那层，压在「最近」「全部」和左栏下面、自定义背景上面，不再从顶栏漏到内容上 */const g=model.games.filter(x=>x.lastPlayedAt&&x.cover).sort((a,b)=>b.lastPlayedAt-a.lastPlayedAt)[0];paintGlow(g?.cover||'','.stage-cover>.grimoire-glow');
   }else stopGlow();main.closest('.workspace')?.classList.remove('home-fade','fade-off');}if(route!=='library'){libraryOnline?.close();libraryOnline=null;stopSimpleGrid();stopSimpleGrid=()=>{};stopField();
   if(main.querySelector('#library-results.lib-manage'))manageUI.dispose();
   main.classList.remove('searching','field-page','field-list','field-selecting','field-single','field-manage','lm-side-off');}main.classList.toggle('statistics-page',route==='statistics');main.classList.toggle('torch-page',route==='torch');
   if(route!=='learning'&&route!=='statistics')main.classList.remove('review-page');if(route!=='learning'&&route!=='statistics')delete main.dataset.page;main.scrollTop=0;
  const showFailure=error=>{
   if(token!==pageToken)return;window.megulitYuiStage?.('route-failed');console.error('renderRoute',route,error);main.innerHTML=empty(text.loadingFailed,'refresh');
   (main.querySelector('.empty-state')||main).insertAdjacentHTML('beforeend',`<button class="primary" id="retry">${text.retry}</button>`);
   main.querySelector('#retry').addEventListener('click',renderRoute);
  };
  let reusedTorch=false;
  try{
    if(route==='torch'){
     if(!torchMonument){
      main.innerHTML=loading();const started=performance.now();
      torchMonument=await import('./torch-monument.js');
      if(token!==pageToken)return;
      performance.measure('torch:modules',{start:started,end:performance.now()});
     }
     reusedTorch=torchMonument.hasTorchMonument(locale);
     if(reusedTorch)main.classList.remove('g-enter');
     main.replaceChildren();
     stopDetailPage=torchMonument.leaveTorchMonument;
     const hall=await torchMonument.openTorchMonument({api,locale,esc,toast,mount:main,onContextLost:()=>showFailure(Error('Torch WebGL context lost'))});
     if(!hall||token!==pageToken)return;
    }else if(route==='home')home();else if(route==='library'){if(!document.querySelector('#library-results:is(.lib-manage,.lib-theme)')){await Promise.race([libraryDataReady,new Promise(r=>setTimeout(r,800))]);if(token!==pageToken)return;}library();}else if(route==='novel'){
     const retained=parkedNovel,initialBookId=/^book:(novel-[a-f0-9]{16})$/.exec(subtab)?.[1],initialTab=['discover','local'].includes(subtab)?subtab:'';
     parkedNovel=null;
     if(!initialBookId&&retained?.resumeReader(main)) stopDetailPage=retained;
     else {
      retained?.();
      const novelCleanup=await mountNovel(main,{api,invoke,locale,text,esc,toast,initialBookId,initialTab,isCurrent:()=>route==='novel',navigate,openSettings:section=>{settingsSection=section;settingsProfile='';navigate('settings');}});
      if(token===pageToken)stopDetailPage=novelCleanup;
      else novelCleanup?.();
     }
    }else if(route==='video'){
     const stop=subtab?await (await import('./video-detail.js')).mountVideoDetail(main,{api,invoke,locale,esc,toast,relativeTime,id:subtab,isCurrent:()=>token===pageToken,openWork:id=>openBookPage(VIDEO_PREFIX+id),onRemoved:()=>navigate(libraryMerged()?'library':'video')})
      :(await import('./video-page.js')).mountVideoPage(main,{api,invoke,locale,esc,toast,isCurrent:()=>token===pageToken,openDetail:id=>openBookPage(VIDEO_PREFIX+id)});
     if(token===pageToken)stopDetailPage=stop;else stop?.();
    }else if(route==='series')seriesUI.renderDetail(main,selectedSeriesId);else if(route==='game'){main.innerHTML=loading();
     const detailCleanup=await renderGameDetail(main,selectedGameId,(t=>(gameTab='',t))(gameTab),()=>token===pageToken,()=>navigate(gameOrigin),renderRoute,showFailure);if(typeof detailCleanup==='function'){if(token===pageToken)stopDetailPage=detailCleanup;else detailCleanup();}}else if(route==='history')await history(token);else if(route==='learning')await learning(token);else if(route==='settings')await settings(token);
     else if(route==='leaderboard')await mountLeaderboard(main,{api,locale,esc,toast,isCurrent:()=>token===pageToken,openProfile,openGame:id=>{gameOrigin='library';selectedGameId=id;gameTab='';navigate('game');},lookup:word=>{pendingLookup=word;navigate('learning',
     'dictionary');},openSettings:section=>{settingsSection=section;settingsProfile='';try{localStorage.setItem('megulit-settings-section',section);}catch{}navigate('settings');
     }});else if(route==='daily')await mountDaily(main,{api,locale,esc,toast,isCurrent:()=>token===pageToken,lookup:word=>{pendingLookup=word;navigate('learning',
     'dictionary');},openSettings:section=>{settingsSection=section;settingsProfile='';try{localStorage.setItem('megulit-settings-section',section);}catch{}navigate('settings');
     }});else if(route==='profile'){const person=subtab?(profilePerson?.pid===subtab?profilePerson:{pid:subtab,name:''}):null;
     const focus=profileFocus;profileFocus='';const stop=await mountProfilePage(main,{api,locale,esc,toast,person,focus,images:person?.images||{},avatarHTML,openProfile,signIn,accountStep,openSettings:section=>{settingsSection=section;settingsProfile='';
     try{localStorage.setItem('megulit-settings-section',section);}catch{}navigate('settings');}});if(token===pageToken)stopDetailPage=stop;else stop();
     }else if(route==='about'){main.innerHTML=aboutHTML(locale,esc);stopDetailPage=mountAbout(main,api,toast,model);}else if(route==='tools'){main.innerHTML=toolsPageHTML(locale,esc);
     mountTools(main,{api,locale,esc,toast,version:VERSION,hooks:{japaneseRestore:()=>japaneseRestore(),rescan:()=>refreshLibrary(),openSettings:section=>{settingsSection=section;settingsProfile='';navigate('settings');},
      openFeedback:()=>openFeedback({api,locale,esc,toast,version:VERSION}),openAbout:()=>navigate('about'),
      openAdaptation:()=>openAdaptationOverview({api,locale,esc,toast,relativeTime,onOpenGame:id=>{gameOrigin='library';selectedGameId=id;navigate('game');}}).catch(()=>{})}});
     }else if(route==='statistics')await statistics(token);
    if(token===pageToken){enhanceSelects(main);dockPageTools();moveTabInk();{const group=route==='statistics'?'learning':route,view=group+':'+subtab;
     if(!main.querySelector(':scope>.tabs'))tabsGroup=null;if(main.dataset.lastRoute!==group){main.dataset.lastRoute=group;if(!reusedTorch&&!document.documentElement.classList.contains('app-boot-pre'))pageEnter(main);
     }else if(main.dataset.lastView!==view&&(group==='learning'||group==='history')){subpageEnter(main.querySelector(group==='learning'?'#learning-content':'#history-content'));
     }main.dataset.lastView=view;}requestAnimationFrame(()=>setupMarquees(main));}
  }catch(error){showFailure(error);}
}
const navStack=[];let navIndex=-1,pageState=null;
/* page: a view inside the page (语法 list / lesson / map) that the page pushed through page-nav.js */
const navEntry=()=>({route,subtab,game:selectedGameId,series:selectedSeriesId,origin:gameOrigin,page:pageState});
const sameEntry=(a,b)=>a&&b&&a.route===b.route&&(a.subtab||'')===(b.subtab||'')&&(a.route!=='game'||a.game===b.game)&&(a.route!=='series'||a.series===b.series)&&
 JSON.stringify(a.page??null)===JSON.stringify(b.page??null);
pageNav.record=(state,replace=false)=>{pageState=state;const entry=navEntry();if(replace&&navIndex>=0){navStack[navIndex]=entry;return;}if(navIndex<0){navStack.push(entry);navIndex=0;}else if(!sameEntry(navStack[navIndex],entry)){navStack.splice(navIndex+1);
 navStack.push(entry);if(navStack.length>60)navStack.shift();navIndex=navStack.length-1;}updateNavButtons();};
function updateNavButtons(){document.querySelectorAll('[data-nav-step]').forEach(button=>{const target=navIndex+Number(button.dataset.navStep);button.disabled=target<0||target>=navStack.length;
 });}
function stepNavigation(step){const target=navIndex+step,entry=navStack[target];if(!entry)return;navIndex=target;
 /* the same page: hand it the view, no reload; another page: it picks the view up when it mounts */
 const samePage=entry.route===route&&(entry.subtab||'')===(subtab||'')&&entry.game===selectedGameId&&entry.series===selectedSeriesId;pageState=entry.page??null;
 if(samePage&&pageNav.apply(pageState)){updateNavButtons();return;}if(!samePage)pageNav.expect(pageState);
 selectedGameId=entry.game;selectedSeriesId=entry.series;gameOrigin=entry.origin;navigate(entry.route,entry.subtab,true);}
/* 2026-12-12 the spotlight tour opens the page of its step and asks which page is shown (web/tutorial-tour.js) */
window.__megulitGo=(next,tab)=>navigate(next,tab||'',false,{direct:true});window.__megulitRoute=()=>({route,tab:subtab});
window.__megulitOpenLookup=word=>{pendingDictionaryQuery=String(word||'').slice(0,40);navigate('learning','dictionary');};
/* 2026-12-15 (owner: 不该再分两个) the top bar's 游戏库 and 书架 are one entry in the manage view (the unified library): the 书架 tab is hidden,
   the library tab is named for both, and the bookshelf's own route without a sub-page lands in the library on 书. The bookshelf's import
   (novel/local), discovery (novel/discover), a book's page and the reader keep their pages; the tours reach them directly (__megulitGo) */
const libraryMerged=()=>!!activeLibraryTheme().merged;
const libraryTabLabel={zh:'库',en:'Library',ja:'ライブラリ'};
const librarySearchLabel=()=>libraryMerged()?({zh:'在库中搜索',en:'Search library',ja:'ライブラリ検索'})[locale]||'在库中搜索':text.searchGames;
/* 输入框里的提示只写「搜索」：已经在库里，不用再说在哪搜；左栏拖到最窄（框里约 90px）时换什么字体都放得下。读屏照旧念完整的那句 */
const librarySearchHint=()=>libraryMerged()?({zh:'搜索',en:'Search',ja:'検索'})[locale]||'搜索':text.searchGames;
function syncTopTabs(){const merged=libraryMerged(),shelf=document.querySelector('.top-tabs-main [data-route="novel"]'),lib=document.querySelector('.top-tabs-main [data-route="library"]');
  document.documentElement.toggleAttribute('data-library-merged',merged);
  if(shelf)shelf.hidden=merged;if(lib)lib.textContent=merged?libraryTabLabel[locale]||libraryTabLabel.zh:text.library;
  if(route==='novel'&&lib){if(merged)lib.setAttribute('aria-current','page');else lib.removeAttribute('aria-current');}}
addEventListener('megulit:library-view',()=>syncTopTabs());
async function navigate(next,tab='',replay=false,{direct=false}={}){if(next==='learning'&&tab==='growth'){next='profile';tab='';profileFocus='growth';}if(next==='novel'&&!tab&&!replay&&!direct&&libraryMerged()&&!parkedNovel){manageUI.setScope('books');next='library';}if(next!=='learning'||tab!=='kana')invoke('kanji_go_hide').catch(()=>{});const ticket=++navigationTicket;if(!replay&&navIndex<0){
 navStack.push(navEntry());navIndex=0;}if(route==='settings'){rememberSettingsScroll();try{await leaveSettings();}catch{toast({zh:'设置保存失败，请稍后重试',en:'Could not save settings. Please retry',
 ja:'設定を保存できませんでした'}[locale]);return;}}await retractTabs(next==='statistics'?'learning':next);if(ticket!==navigationTicket)return;route=next;subtab=tab;if(!replay){pageState=null;pageNav.reset();
 const entry=navEntry();if(!sameEntry(navStack[navIndex],entry)){navStack.splice(navIndex+1);navStack.push(entry);if(navStack.length>60)navStack.shift();navIndex=navStack.length-1;
 }else navStack[navIndex]=entry;}updateNavButtons();document.querySelectorAll('[data-route]').forEach(button=>{if(button.dataset.route===route||(route==='game'||route==='series')&&button.dataset.route==='library'||route==='statistics'&&button.dataset.route==='learning'||route==='novel'&&button.dataset.route==='library'&&libraryMerged()||(route==='torch'||route==='video')&&button.dataset.route==='library')button.setAttribute('aria-current',
 'page');else button.removeAttribute('aria-current');});
 {const me=document.querySelector('[data-top-me]');if(me){if(route==='profile'&&!subtab)me.setAttribute('aria-current','page');else me.removeAttribute('aria-current');}}renderRoute();
 /* 2026-12-12 the tutorial's 「?」 and first-visit question follow the page (web/tutorial-help.js) */
 dispatchEvent(new CustomEvent('megulit-route',{detail:{route,tab:subtab}}));}
async function start(){
  app.innerHTML=loading();
  if(!window.__megulitDiscDropBound){window.__megulitDiscDropBound=true;bindDiscDrop({invoke,internals:window.__TAURI_INTERNALS__,onImages:paths=>{installDisc(paths).catch(error=>toast(errorMessage(error)));}}).catch(()=>{window.__megulitDiscDropBound=false;});}
  try{
    const saved=await api('ui_state');
    for(const[key,value]of Object.entries(saved))if(localStorage.getItem(key)===null)localStorage.setItem(key,value);
    manageUI.restorePreferences();
    restoreLibraryFilters();
    const recovered={};for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i),value=localStorage.getItem(key);if(sendable(key,value))recovered[key]=value;}
    /* the home page only passes the keys on: it writes the old names too (and says so) only when the reader has already switched to the new ones */
    if(saved[MARK]==='1')await api('preserve_ui',{values:withOldNames(recovered),megulitKeys:2});else await api('preserve_ui',{values:recovered});
    model=await api('home');setAppearance();document.documentElement.classList.add('app-boot-pre');shell();
    if(!window.__megulitTutorialBound){window.__megulitTutorialBound=true;bindCenter({api,toast});bindHelp({locale:()=>locale,open:(topic,step)=>openGuide({api,locale,esc,toast,version:VERSION,tab:'guide',topic,step}),tour:id=>runTour(id,0,locale)});}loadLibraryMotion();
    /* 2026-11-27 a side-by-side test build says what it is (「测试版 · main＠abc1234 + PR #1312」, MEGULIT_TEST_BUILD; its updater is off) */
    api('test_build').then(r=>{if(!r?.label||document.querySelector('.test-build-label'))return;const el=document.createElement('div');el.className='test-build-label';el.setAttribute('role','status');el.textContent=r.label;
     el.style.cssText='position:fixed;left:50%;bottom:8px;transform:translateX(-50%);z-index:2147483000;pointer-events:none;font:12px/1.7 system-ui,sans-serif;padding:1px 12px;border-radius:10px;background:rgba(173,21,57,.88);color:#fff;white-space:nowrap';document.body.append(el);}).catch(()=>{});
    /* P0: start the check immediately; the update owns the startup queue until it is dismissed */
    if(!window.__megulitUpdateChecked){window.__megulitUpdateChecked=true;
     showUpdateFailure(api,toast).catch(()=>{});
     const updates=checkForUpdates({api,invoke,version:VERSION,toast});
     afterStartupUpdate(updates,{notice:()=>{showHotDone();return route==='home'?mountDevNotice({api,locale,esc,toast,version:VERSION,canShow:()=>route==='home'&&!document.querySelector('dialog[open]')}):null;},
      ready:()=>{startupDialogsReady=true;if(route==='home')maybeFirstRun({gamesCount:model.games.length,api,invoke,locale,esc,toast,onDone:()=>renderRoute()});
       /* 1.4.32 sharing on by default, applied once when signed in; a corner card says what is public (web/sharing-notice.js) */
       showSharingNotice({api,locale,esc,openProfile:()=>openProfile()}).catch(()=>{});}
     }).catch(()=>{startupDialogsReady=true;});
     let showingRequired=false;
     const timer=setInterval(async()=>{if(showingRequired||updateIsRequired())return;try{const policy=await api('update_required_status');if(!policy)return;showingRequired=true;
      await checkForUpdates({api,invoke,version:VERSION,toast,requiredPolicy:policy});
     }catch{}finally{showingRequired=false;}},3000);window.addEventListener('pagehide',()=>clearInterval(timer),{once:true});
     /* 2026-11-29 the relay's free daily quota is spent (Cloudflare 1027); the service process (services/relay-gate.cjs)
        holds every relay call until 08:00 Beijing time. 店主 12-16：顶栏不挂提示，只在社区、个人主页、关于赞助区说一声（web/relay-quota-note.js） */
     const quotaTimer=setInterval(async()=>{let q=null;try{q=await api('relay_quota_status');}catch{}setRelayQuotaSpent(!!q,locale);},5000);watchQuotaNote(document.getElementById('main'));
     document.addEventListener('click',event=>{if(!event.target.closest?.('[data-quota-support]'))return;navigate('about');
      const seek=(n=0)=>{const sec=document.querySelector('.ab-support');if(sec)sec.scrollIntoView({block:'start',behavior:'smooth'});else if(n<20)setTimeout(()=>seek(n+1),100);};seek();});
     window.addEventListener('pagehide',()=>clearInterval(quotaTimer),{once:true});
    }
    await renderRoute();bootEntrance();void resumeLaunch();
    /* the started game stands at its own 「ディスクを入れてください」 (services/launch-disc.cjs question) */
    const discCallback=window.__TAURI_INTERNALS__?.transformCallback(({payload})=>{if(discProblem(payload?.code))discNotice({code:payload.code,...discContext(payload.id)});});
    if(discCallback)await invoke('plugin:event|listen',{event:'launch-disc',target:{kind:'Any'},handler:discCallback});
    const callback=window.__TAURI_INTERNALS__?.transformCallback(response=>{playHomeMotion(response.payload);if(response.payload==='hidden'&&pendingHomeGame){const id=pendingHomeGame;
     pendingHomeGame='';api('focus_game',{id}).catch(error=>toast(errorMessage(error)));}});if(callback)await invoke('plugin:event|listen',{event:'overlay-home',
     target:{kind:'Any'},handler:callback});const healthCallback=window.__TAURI_INTERNALS__?.transformCallback(response=>{const state=response.payload;if(state.ready)readerNotice('');
     else if(state.error)readerNotice(state.error);});if(healthCallback)await invoke('plugin:event|listen',{event:'reader-health',target:{kind:'Any'},handler:healthCallback});
     api('hotkeys_get').then(state=>window.MeguHotkeys?.set(state?.bindings,state?.taken)).catch(()=>{});
     const pendingCallback=window.__TAURI_INTERNALS__?.transformCallback(response=>{const event=response.payload;if(event&&('hookPermissionNotice' in event||event.type==='activeGame'||event.type==='gameClosed'))window.dispatchEvent(new Event('megulit:hook-permission'));/* a game an emulator loaded joined the library (services/emulator-games.cjs) */if(response.payload?.type==='libraryChanged'){api('home').then(next=>{model=next;if(route==='library')renderGames();else if(route==='home')home();}).catch(()=>{});return;}if(response.payload?.type==='ankiHandedOver'){window.dispatchEvent(new Event('megulit-anki-handed-over'));return;}if(response.payload?.type==='hotkeys'){window.MeguHotkeys?.set(response.payload.bindings,response.payload.taken);return;}/* Alt+M binds the window in front: the result also shows here when the home window is up */if(response.payload?.type==='bindHotkeyResult'||response.payload?.type==='runningGameHint'){if(!document.hidden&&response.payload.message)toast(String(response.payload.message));return;}if(response.payload?.type==='sentence-saved'&&route==='learning'&&subtab==='sentences'){
     renderRoute();return;}if(response.payload.type==='bindPending'&&document.hasFocus())toast(({zh:'等待游戏窗口。游戏已打开时，也可以用 Alt+T 手动绑定窗口',en:'Waiting for a game window. Use Alt+T to select a game window manually.',
     ja:'ゲームウィンドウを待機中です。Alt+T で手動選択できます'})[locale]);});if(pendingCallback)await invoke('plugin:event|listen',{event:'reader-event',target:{kind:'Any'},handler:pendingCallback});
     await invoke('window_action',{action:'ready'});const metadataCallback=window.__TAURI_INTERNALS__?.transformCallback(async()=>{try{model=await api('home');if(route==='library')renderGames();
     else if(route==='home')home();else if(route==='series')seriesUI.renderDetail(document.querySelector('#main'),selectedSeriesId);}catch{}});if(metadataCallback)await invoke('plugin:event|listen',
     {event:'library-updated',target:{kind:'Any'},handler:metadataCallback});window.__MEGULIT_READY__=true;requestAnimationFrame(()=>requestAnimationFrame(()=>{if(document.querySelector('#main')?.childElementCount)window.megulitYuiStage?.('content-painted');}));
     /* the reader window itself is made the first time it is needed (a hotkey, a game to bind, a launch: openPlayReader) */
     const openReader=()=>standbyPlayReader({api,invoke,wait:waitReader});
     const takeover=api('elevation_resume').catch(()=>null);
     const opening=takeover.then(openReader);
     /* 2026-12-04: the startup library scan used to start one line before the reader. On a large library the scan keeps
        the service busy for longer than a status read waits (22 s measured, the read gives up after 12 s), so the reader
        was never opened and 「游戏内功能未就绪」 stayed up with no game running. The scan now starts once the reader is up */
     opening.catch(error=>readerNotice(error.message||error)).finally(()=>refreshLibrary({startup:true}).catch(()=>{}));
     takeover.then(async pending=>{
      if(!pending?.gameId)return;
      // Retry the normal reader startup once if takeover interrupted its first attempt.
      if(!await opening.catch(()=>Date.now()-pending.at<120000&&openReader()))return;
      await followElevationResume(pending,()=>api('reader_status'),toast,locale);
     }).catch(()=>{});
  }
  catch(error){window.megulitYuiStage?.('startup-failed');app.innerHTML=`<div class="loading-screen"><div>${text.loadingFailed}<button class="primary" id="startup-retry">${text.retry}</button></div></div>`;
   document.querySelector('#startup-retry').addEventListener('click',start);await invoke('window_action',{action:'ready'}).catch(()=>{});}
}
addEventListener('focus',()=>{refreshFocusedHome().catch(()=>{});});
/* E590 automatic Japanese: state line for the automatic switch, undo, per-game off */
const jpAutoWords={zh:{auto:'自动已恢复为日文',japanese:'已是日文',none:'暂未找到可自动切换的日文版本',translated:'这是汉化版启动程序，日文原版在同目录，不用自动切换',overlay:'汉化补丁覆盖在原版上；要换回日文，点上面的「恢复日文」（不会自动改）',unsupported:'有日文数据，但还不能自动切换；阅读时 MeguLit 仍读取日文原句',reverted:'自动切换为日文后游戏没有显示文字（黑屏或卡住），已自动改回原样',undone:'已撤销自动切换，这个游戏不再自动切换',undo:'撤销自动切换',off:'这个游戏不自动切换',done:'已自动切换为日文',undid:'已撤销，游戏恢复原来的语言'},
 en:{auto:'Switched to Japanese automatically',japanese:'Already Japanese',none:'No Japanese version found for automatic switching yet',translated:'This is a Chinese translation launcher; the Japanese original sits in the same folder, so nothing is switched',overlay:'A Chinese patch lies over the release; use Restore Japanese above to turn it off (never automatic)',unsupported:'Japanese data found but cannot be switched automatically yet; MeguLit still reads the Japanese lines',reverted:'The game showed no text after the automatic switch (black screen or hang), so it was put back',undone:'Automatic switch undone; this game is left alone from now on',undo:'Undo automatic switch',off:'Do not switch this game automatically',done:'Switched to Japanese automatically',undid:'Undone; the game is back to its earlier language'},
 ja:{auto:'自動で日本語に戻しました',japanese:'すでに日本語です',none:'自動切り替えに使える日本語版はまだ見つかっていません',translated:'中国語訳の起動プログラムです。日本語版は同じフォルダにあるので切り替えは不要です',overlay:'中国語パッチが上書きされています。上の「日本語に戻す」で外せます（自動では変更しません）',unsupported:'日本語データはありますが、まだ自動では切り替えられません。読み取りは日本語原文で行います',reverted:'自動切り替え後にテキストが表示されなかったため（黒い画面・停止）、元に戻しました',undone:'自動切り替えを取り消しました。このゲームは今後切り替えません',undo:'自動切り替えを取り消す',off:'このゲームは自動で切り替えない',done:'日本語に自動で切り替えました',undid:'取り消しました。ゲームは元の言語に戻りました'}};
async function jpAutoLine(status,id,refresh,request=api,isCurrent=()=>true,onReady=()=>{}){
 const w=jpAutoWords[locale]||jpAutoWords.zh;let line=status.parentElement.querySelector('[data-jr-auto]');
 if(!line){line=document.createElement('div');line.className='jr-auto';line.dataset.jrAuto='';status.after(line);}
 let r;try{r=await request('jp_auto_status',{id});}catch{if(isCurrent())line.textContent='';return;}if(!isCurrent())return;
 const label=r.detail==='OVERLAY_PATCH_MANUAL'?w.overlay:{auto:w.auto,japanese:w.japanese,'no-japanese':w.none,translated:w.translated,unsupported:w.unsupported,reverted:w.reverted,undone:w.undone}[r.state]||'';
 line.innerHTML=`<p class="settings-help" data-state="${esc(r.state)}">${esc(label)}</p>`+(r.state==='auto'?`<button type="button" class="secondary" data-jr-auto-undo>${esc(w.undo)}</button>`:'')+
  `<label class="settings-row"><span class="settings-label">${esc(w.off)}</span><input type="checkbox" class="switch" data-jr-auto-off ${r.gameOff?'checked':''}></label>`;
 line.querySelector('[data-jr-auto-off]').onchange=e=>request('jp_auto_set',{id,off:e.target.checked}).catch(er=>toast(errorMessage(er)));
 const u=line.querySelector('[data-jr-auto-undo]');if(u)u.onclick=async()=>{u.disabled=true;try{await request('jp_auto_undo',{id});toast(w.undid);}catch(er){toast(errorMessage(er));}refresh?.();};onReady();
}
/* one notice per automatic switch, with an undo action; checked at start, on focus and every minute */
async function jpAutoNotices(){
 let list=[];try{list=await api('jp_auto_notices');}catch{return;}
 const w=jpAutoWords[locale]||jpAutoWords.zh;
 for(const n of list){const el=document.createElement('div');el.className='jp-auto-notice';el.setAttribute('role','status');
  /* E598 a switch put back because the game showed no text: no undo button, only the explanation */
  el.innerHTML=`<span>${esc(n.mode==='reverted'?w.reverted:w.done)}${n.title?' · '+esc(n.title):''}</span>${n.mode==='reverted'?'':`<button type="button" class="secondary" data-undo>${esc(w.undo)}</button>`}<button type="button" class="ghost" data-close aria-label="close">×</button>`;
  document.body.append(el);const close=()=>el.remove();el.querySelector('[data-close]').onclick=close;setTimeout(close,20000);
  const undoBtn=el.querySelector('[data-undo]');if(undoBtn)undoBtn.onclick=async e=>{e.target.disabled=true;try{await api('jp_auto_undo',{id:n.id});toast(w.undid);close();}catch(er){e.target.disabled=false;toast(errorMessage(er));}};}
}
setTimeout(jpAutoNotices,3000);setInterval(jpAutoNotices,60000);window.addEventListener('focus',()=>jpAutoNotices());
start();
// E255: a settings row is a <label>; only the control itself should react, not the descriptive text
document.addEventListener('click',e=>{const row=e.target.closest?.('label.settings-row');if(!row)return;if(e.target.closest('input,select,textarea,button,a,.select-control,.switch,.toggle,[role=switch],.color-swatches,.setting-slider,.font-control'))return;
 e.preventDefault();},true);
// E261: even when a control's box is larger than what is drawn, only a click inside its visible size counts
document.addEventListener('click',e=>{const input=e.target.closest?.('label.settings-row input.switch,label.settings-row input[type=range]');if(!input||e.detail===0)return;
 const r=input.getBoundingClientRect(),h=input.type==='range'?20:30,top=r.top+(r.height-h)/2;if(e.clientY<top-2||e.clientY>top+h+2)e.preventDefault();},true);

// E248 (user: after quitting a game the home window came back with only the shelf painted, the rest see-through):
// when the window becomes visible or focused again, force one full repaint of the page.
(()=>{let pending=0;const repaint=()=>{if(document.visibilityState!=='visible'||pending)return;pending=requestAnimationFrame(()=>{const root=document.documentElement;
 root.style.opacity='0.999';pending=requestAnimationFrame(()=>{root.style.opacity='';pending=0;});});};
 document.addEventListener('visibilitychange',repaint);addEventListener('focus',repaint);addEventListener('pageshow',repaint);})();
/* contrast check (validation/contrast-check.cjs): only the headless test transport gets page navigation and the start notice */
if(window.__MEGULIT_TEST_TRANSPORT__)window.__megulitTest={navigate:(next,tab)=>{if(next==='game')selectedGameId=model.games[0]?.id||'';return navigate(next,tab||'');},notice:()=>mountDevNotice({api,locale,esc,toast,version:VERSION,force:true}),readerNotice:(error,failures)=>{readerFailures=failures||0;readerNotice(error);}};
