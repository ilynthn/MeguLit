import {mountSettingsAutosave,leaveSettings,flushSettings,settingNumber} from './settings-autosave.js';
// SPDX-License-Identifier: GPL-3.0-or-later
import {mountPathPickers} from './path-picker.js';
import {loadPart} from './load-part.js';
import {mountScopePicker,mountScopeBar,scopeCopy} from './settings-scope.js';
import {mountSettingsHistory} from './settings-history.js';
import {mountAnkiPlain,checkAnkiPlain} from './anki-settings-plain.js';
import {mountSettingsColors} from './settings-colors.js';
import {mountRemoteSettings,remoteSettingsTitle} from './remote-games.js';
import {renderBackup} from './backup-ui.js';
import {mountSettingsReset} from './settings-reset.js';
import {renderAccount,accountLabel} from './account-ui.js';
import {profileLabel} from './profile-settings.js';

import {enhanceSelects} from './select-control.js';
import {mountLibraryThemeSetting} from './library-themes.js';
import {configureSpeech} from './speech-settings.js';
import {mountRuntimePacks} from './runtime-packs.js';
import {mountAdaptComponents} from './adapt-component-settings.js';
import {mountYuiSetting} from './yui-setting.js';
import {discoverMessages, mountNovelSourceSettings} from './novel-discover.js';
let stopPacks=()=>{};
const categoryStateKey='megulit-settings-open-categories';
let savedCategories=null;
try{const value=JSON.parse(localStorage.getItem(categoryStateKey));if(Array.isArray(value))savedCategories=value.filter(id=>typeof id==='string');}catch{}
const openCategories=new Set(savedCategories||[]);
const saveCategories=()=>{try{localStorage.setItem(categoryStateKey,JSON.stringify([...openCategories]));}catch{}};
import {configureTranslation} from './translation-settings.js';
import {mountGuide} from './settings-guides.js';
import {mountKeyHelp} from './translation-keys.js';
import {mountSettingsSearch} from './settings-search.js';
import {configureDictionary,fieldHelp} from './settings-help.js';
import {mountSettingsPreview} from './settings-preview.js';
import {compactSettings,markPage,navRow} from './settings-compact.js';
import {mountPreviews} from './settings-previews.js';
import {mountEngineCards,mountConnectionTest,mountIntro,mountLearnerPreview} from './translation-engines.js';
import {mountMovedSettings,movedFrom,withMovedFields} from './settings-moved.js';
import {translationKind} from './translation-settings.js';
import {mountHomeBackground} from './home-background-settings.js';
let stopTranslation=()=>{};
let stopHistory=()=>{},stopColors=()=>{};
export function stopSettings(){stopHistory();stopHistory=()=>{};stopColors();stopColors=()=>{};stopTranslation();stopTranslation=()=>{};stopPacks();stopPacks=()=>{};}
import {navigation,fieldPages,visibleFields,MERGED,sectionOf,resolveSection,pageName,pageHead,pagePath} from './settings-layout.js';
import {mountPositionMap,mountPanelSurfaces,mountPageIntro,mountReadingDemo} from './settings-ingame.js';
const selectedPages=new Map();
let settingsRender=0,scopeTouched=false;
/* v1.1.5 (user: redundant labels): under a tab named "Alt+T 菜单", show "背景模糊" instead of "Alt+T 菜单 · 背景模糊" */
function pageLabel(label,page){if(!page||!label||!label.startsWith(page))return label;const rest=label.slice(page.length).replace(/^\s*[·・:：-]?\s*/,'');return rest||label;
 }
/* a search hit or an old link lands on its row or block: scrolled into view and lit for a moment */
function flash(element){if(!element)return;element.classList.remove('sc-flash');void element.offsetWidth;element.classList.add('sc-flash');element.addEventListener('animationend',()=>element.classList.remove('sc-flash'),{once:true});}
function showBlock(content,block){const target=content.querySelector(`[data-block="${block}"]`);if(!target)return;requestAnimationFrame(()=>{target.scrollIntoView({block:'start'});flash(target);});}
export async function renderSettings({main,api,invoke,text,locale,esc,toast,heading,basicSettings,homeContext,isCurrent,onSaved,onSlow,openProfile=()=>{},section,setSection,profile,setProfile}){
 await leaveSettings();stopSettings();const renderId=++settingsRender;
 /* a new visit to Settings opens the game being played on its own settings again, until a scope is picked (web/settings-scope.js) */if(!main.querySelector('.settings-layout'))scopeTouched=false;
 const again=over=>renderSettings({main,api,invoke,text,locale,esc,toast,heading,basicSettings,homeContext,isCurrent,onSaved,openProfile,section,setSection,profile,setProfile,...over});
 const labels={zh:{general:'常规与外观',global:'全局默认',profile:'按游戏设置',apiKey:'API 密钥',keyHint:'留空保留已有密钥，密钥仅由当前 Windows 账户加密保存',saveKey:'保存密钥',keySaved:'密钥已加密保存',invalid:'设置值无效，请检查后重试',
  selectProfile:'选择已保存的游戏配置',saved:'设置已保存',savedHint:'游戏内设置将由独立阅读服务读取',emptyProfiles:'绑定并保存游戏设置后，可在这里选择',models:'离线模型',modelHint:'保留已下载的模型文件；只在使用对应引擎时运行',refreshVoices:'刷新声音列表',
  voice:'声音',style:'说话风格',keyRequired:'请填写密钥',restore:'恢复历史配置',history:'配置历史'},ja:{general:'一般・外観',global:'全体の既定値',profile:'作品別の設定',apiKey:'API キー',keyHint:'空欄では既存キーを保持します。現在の Windows アカウントで暗号化保存します',
  saveKey:'キーを保存',keySaved:'キーを暗号化して保存しました',invalid:'設定値を確認してください',selectProfile:'保存済みの作品設定を選択',saved:'設定を保存しました',savedHint:'独立した読書サービスがゲーム内設定を読み込みます',emptyProfiles:'ゲームの設定を保存すると、ここで選択できます',
  models:'オフラインモデル',modelHint:'ダウンロード済みモデルを保持し、対象エンジンの使用時だけ起動します',refreshVoices:'声の一覧を更新',voice:'声',style:'話し方',keyRequired:'キーを入力してください',restore:'設定履歴から復元',history:'設定履歴'},
  en:{general:'General and appearance',global:'Global defaults',profile:'Per-game settings',apiKey:'API key',keyHint:'Leave empty to keep existing keys. Encrypted with the current Windows account',
  saveKey:'Save key',keySaved:'Key saved encrypted',invalid:'Check the setting values and try again',selectProfile:'Choose a saved game profile',saved:'Settings saved',
  savedHint:'The independent reading service reads in-game settings',emptyProfiles:'Saved game settings will be selectable here',models:'Offline models',modelHint:'Downloaded models are retained and run only when their engine is used',
  refreshVoices:'Refresh voices',voice:'Voice',style:'Speaking style',keyRequired:'Enter a key',restore:'Restore settings history',history:'Settings history'}}[locale];
 if(!main.querySelector('.settings-layout'))main.innerHTML=heading(text.settings)+'<div class="loading-screen"><span class="spinner"></span></div>';
 const cacheKey=profile||'';const data=main.__settingsData?.key===cacheKey?main.__settingsData.data:await api('settings_get',{profile}).catch(error=>{
  /* after 12 s the page says so, and draws when that same answer is there, as a work's page does (web/game-detail.js) */
  if(!error?.late)throw error;if(isCurrent()&&renderId===settingsRender&&!main.querySelector('.settings-layout'))onSlow?.(error);return error.late;});
 if(!isCurrent()||renderId!==settingsRender)return;main.__settingsData={key:cacheKey,data};
 if(data.macHost)labels.keyHint=({zh:'密钥由 macOS 钥匙串保护，留空保留已有密钥',en:'Keys are protected by macOS Keychain. Leave this field empty to keep an existing key',ja:'キーは macOS キーチェーンで保護されます。空欄の場合は既存のキーを保持します'})[locale];
 /* 2026-12-07 pages folded into another (我的书库与网盘 → 来源与书库, 账号 → 账号与联网) open the new page at the old block */
 let block='';{const resolved=resolveSection(section);if(resolved.block){section=resolved.section;block=resolved.block;setSection(section);}}
 /* 个人主页 is a page of its own (2026-12-07): its row, an old link or a search hit goes there; settings keeps 联网服务 */
 if(section==='personal'){setSection('online');openProfile();return;}
 /* 2026-12-07 沉浸模式 is part of 读取与显示 now: a remembered section, an old link or a search hit for it opens that page */
 if(section&&sectionOf(section)!==section){section=sectionOf(section);setSection(section);}
 /* 2026-12-18 nothing remembered (first open, a cleared page): open the first page, not an empty right side */
 if(!section)section=navigation[0].ids[0];
 if(section&&!data.groups.some(group=>group.id===section)&&!['data','account','novel-sources','remote-connections','hotkeys'].includes(section))section='general';
 /* 2026-12-12 the game being played is the scope its pages open on (owner: 「默认选中当前正在玩的游戏」) */
 if(['text','embedding','position'].includes(section)&&!profile&&!scopeTouched&&data.playing&&(data.profiles||[]).some(p=>p.id===data.playing)){scopeTouched=true;setProfile(data.playing);return again({section,profile:data.playing});}
const sectionName=id=>pageName(id,locale)||(id==='hotkeys'?{zh:'热键',en:'Hotkeys',ja:'ホットキー'}[locale]:id==='general'?labels.general:id==='personal'?profileLabel[locale]||profileLabel.zh:id==='account'?accountLabel[locale]||accountLabel.zh:id==='data'?{
  zh:'数据与备份',en:'Data and backup',ja:'データ・バックアップ'}[locale]:id==='remote-connections'?remoteSettingsTitle(locale):id==='novel-sources'?discoverMessages(locale).settings:data.groups.find(g=>g.id===id)?.label[locale]);
 if(savedCategories===null){for(const category of navigation)if(category.ids.includes(section))openCategories.add(category.ids[0]);}
 const navScroll=main.querySelector('.settings-nav')?.scrollTop??main.__settingsNavScroll??0;main.__settingsNavScroll=navScroll;
 {const shell=heading(text.settings)+`<div class="settings-layout"><nav class="settings-nav" aria-label="${text.settings}">${navigation.map(category=>`<details class="settings-category" data-category="${category.ids[0]}" ${openCategories.has(category.ids[0])?'open':''}><summary>${category.label[locale]}</summary><div class="settings-category-items">${category.ids.map(id=>id==='personal'?`<button data-section="${id}" class="settings-nav-out">${esc(sectionName(id))}<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`:`<button data-section="${id}" class="${section===id?'active':''}" ${section===id?'aria-current="page"':''}>${esc(sectionName(id))}</button>`).join('')}</div></details>`).join('')}</nav><div class="settings-content"></div></div>`;
  const old=main.querySelector('.settings-layout');if(old&&old.querySelector('.settings-nav')){const t=document.createElement('div');t.innerHTML=shell;const nav=t.querySelector('.settings-nav'),
  oldNav=old.querySelector('.settings-nav');/* 2026-11-14 every nav button, incl. ones other modules inject without data-section (特效), or they stay .active */oldNav.querySelectorAll('.settings-category-items>button').forEach(b=>{const on=b.dataset.section===section;b.classList.toggle('active',
  on);if(on)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});nav.querySelectorAll('details').forEach(d=>{const o=oldNav.querySelector(`details[data-category="${d.dataset.category}"]`);
  if(o&&d.open&&!o.open)o.open=true;});const existingContent=old.querySelector('.settings-content');[...existingContent.children].forEach(child=>{if(!child.matches('.settings-search-bar,.settings-search-results'))child.remove();
  });existingContent.classList.remove('searching');}else main.innerHTML=shell;}
 const nav=main.querySelector('.settings-nav');if(nav){nav.scrollTop=navScroll;/* 2026-11-11 the current section is always in view */requestAnimationFrame(()=>{
  const cur=nav.querySelector('[data-section].active');if(cur){const a=cur.getBoundingClientRect(),b=nav.getBoundingClientRect();if(a.top<b.top+8||a.bottom>b.bottom-24)cur.scrollIntoView({
  block:'nearest'});}});nav.addEventListener('scroll',()=>{main.__settingsNavScroll=nav.scrollTop;},{passive:true});}
 const content=main.querySelector('.settings-content');
 main.querySelectorAll('.settings-category').forEach(category=>{let animation;const items=category.querySelector('.settings-category-items');category.querySelector('summary').onclick=event=>{
  event.preventDefault();const height=category.open?items.getBoundingClientRect().height:0;const opacity=category.open?getComputedStyle(items).opacity:0;animation?.cancel();
  const expand=!openCategories.has(category.dataset.category);if(expand)openCategories.add(category.dataset.category);else openCategories.delete(category.dataset.category);
  savedCategories=[...openCategories];saveCategories();category.open=true;category.dataset.expanded=String(expand);items.style.boxSizing='border-box';const fullHeight=items.getBoundingClientRect().height;
  animation=items.animate([{height:height+'px',opacity},{height:(expand?fullHeight:0)+'px',opacity:expand?1:0}],{duration:matchMedia('(prefers-reduced-motion:reduce)').matches?0:190,
  easing:'cubic-bezier(.2,.8,.2,1)'});animation.onfinish=()=>{category.open=expand;delete category.dataset.expanded;};};});
 main.querySelectorAll('[data-section]').forEach(button=>button.onclick=()=>{setSection(button.dataset.section);renderSettings({main,api,invoke,text,locale,esc,
  toast,heading,basicSettings,homeContext,isCurrent,onSaved,openProfile,section:button.dataset.section,setSection,profile,setProfile}).catch(()=>toast(text.serviceFailed));});
 const search=mountSettingsSearch({content,data:withMovedFields(data),text,locale,esc,pageOf:sectionOf,pathOf:pagePath,helpOf:fieldHelp,navigate:async item=>{setSection(item.scope);await renderSettings({main,api,invoke,text,locale,esc,
  toast,heading,basicSettings,homeContext,isCurrent,onSaved,openProfile,section:item.scope,setSection,profile,setProfile});const area=main.querySelector('.settings-content');const field=area.querySelector('form')?.elements.namedItem(item.key)||area.querySelector(`[data-search-key="${CSS.escape(item.key)}"] :is(input,select,button)`);
  if(field){const row=field.closest('.settings-row'),page=row?.closest('[data-page-panel]');row?.classList.remove('sc-off');row?.closest('.sc-off')?.classList.remove('sc-off');row?.closest('details')?.setAttribute('open','');if(page)area.querySelector(`[data-page="${page.dataset.pagePanel}"]`)?.click();
  if(item.scope==='dictionary'&&item.key.startsWith('lookupProfiles.')){const provider=area.querySelector('[name=lookupProvider]');provider.value=item.key.split('.')[1];
  provider.dispatchEvent(new Event('change',{bubbles:true}));}/* a connection field the chosen engine does not use: show the API engines instead of a hidden row */(row?.dataset.unavailable==='true'?area.querySelector('[data-engine-group=api]'):row)?.scrollIntoView({
  block:'center'});flash(row);}else area.querySelector('.background-tools,.panel')?.scrollIntoView({block:'start'});}});
 if(!section)return;
 main.querySelector('.settings-autosave-status')?.remove();
 const saveStatus=document.createElement('span');saveStatus.className='settings-autosave-status';saveStatus.hidden=true;saveStatus.setAttribute('role','status');
  saveStatus.setAttribute('aria-live','polite');main.querySelector('.page-tools').append(saveStatus);
 markPage(content,section);content.insertAdjacentHTML('beforeend',pageHead(section,locale,esc));
 if(section==='general'){
  const body=document.createElement('div');content.append(body);basicSettings(body);/* 学习目标 lives on 学习 → 复习 since 2026-12-07 */body.querySelector('.page-header')?.remove();enhanceSelects(body);
  /* 内容过滤 (web/settings-moved.js): 全年龄例句 and 卡背过滤 R18, stored in the study scope, after 通用 */
  mountMovedSettings({host:body.querySelector('#settings-form')||body,section,data,locale,esc,api,help:fieldHelp,saved:async()=>{delete main.__settingsData;await onSaved({scope:'study'});},failed:()=>toast(text.serviceFailed)});try{mountGlassSettings({body,data,locale,esc,api,toast,text,
  main,onSaved});}catch(error){console.warn('glass settings',error);}return;}
 if(section==='data'){const body=document.createElement('div');content.append(body);renderBackup({target:body,api,invoke,locale,esc,toast,onSaved});mountSettingsReset({
  target:body,api,locale,esc,toast,onSaved:async detail=>{delete main.__settingsData;await onSaved(detail);}});return;}
 /* 2026-11-27 热键: the same panel as the Alt+T menu's 热键 page (web/hotkeys-panel.js) */
 if(section==='hotkeys'){const body=document.createElement('section');body.className='panel hotkeys-settings';content.append(body);
  mountPageIntro({content,section,locale});window.MeguHotkeys?.mountPanel?.(body,{lang:locale,load:()=>api('hotkeys_get'),save:changes=>api('hotkeys_save',{changes}),pause:paused=>api('hotkeys_pause',{paused}).catch(()=>{})});return;}
 /* E378 账号 (web/account-ui.js) is the top of 账号与联网 since 2026-12-07, see the online branch below */
 if(section==='novel-sources'){const body=document.createElement('div');content.append(body);await mountNovelSourceSettings(body,{api,invoke,locale,esc,toast});
  const remote=document.createElement('section');remote.className='sc-block';remote.dataset.block='remote-connections';content.append(remote);await mountRemoteSettings(remote,{api,locale,esc},['books']);if(block)showBlock(content,block);return;}
 if(section==='remote-connections'){await mountRemoteSettings(content,{api,locale});return;}
 /* a merged page shows the fields of every scope in it; each scope's values are still saved to that scope */
 const scopes=[section,...(MERGED[section]||[])];
 const group=data.groups.find(g=>g.id===section),fields=scopes.flatMap(scope=>visibleFields(scope,data.fields).filter(field=>!movedFrom(scope,field.key))),values=Object.assign({},...scopes.map(scope=>data.values[scope]));
 const scoped=['text','embedding','position'].includes(section);
 const pages=fieldPages(section,fields);let activePage=selectedPages.get(section)||pages[0].id;if(!pages.some(p=>p.id===activePage))activePage=pages[0].id;
 // Display an old offset as the pitch the reader draws. Keep its original units and precision until edited.
 const spacingFor=ruby=>window.MeguLitGameStyle.lineOffsetFor({...values,lineHeightMode:data.lineHeightMode},ruby,data.readerLayout);
 const input=field=>{
  const automatic=field.key==='lineHeight'&&values[field.key]===null;
  const value=field.key==='lineHeight'?spacingFor(values.furigana):values[field.key],name=esc(field.key);
  if(field.type==='boolean')return `<input class="switch" name="${name}" type="checkbox" ${value?'checked':''}>`;
  if(field.type==='select')return `<select name="${name}">${field.options.filter(option=>!option.hidden||option.value===value).map(option=>`<option value="${esc(option.value)}" ${option.value===value?'selected':''}>${esc(option.label[locale])}</option>`).join('')}${value&&!field.options.some(o=>o.value===value)?`<option value="${esc(value)}" selected>${esc(value)}</option>`:''}</select>`;
  if(field.type==='multiline')return `<textarea name="${name}" rows="4">${esc(value)}</textarea>`;
  if(field.type==='color')return `<input type="color" name="${name}" data-empty="${value===''?'true':'false'}" value="${esc(/^#[0-9a-f]{6}$/i.test(value)?value:'#ffffff')}">`;
  if(field.type==='number'&&Number.isFinite(field.max)&&field.max-field.min<=10000)return `<span class="setting-slider"><input type="range" name="${name}" ${automatic?'data-auto-number':''} min="${field.min}" max="${field.max}" step="${field.step??1}" value="${esc(value)}" aria-label="${esc(field.label[locale])}"><input type="number" data-slider-number="${name}" min="${field.min}" max="${field.max}" step="${field.step??1}" value="${esc(value)}" aria-label="${esc(field.label[locale])}"></span>`;
  return `<input name="${name}" type="${field.type==='number'?'number':'text'}" value="${esc(value)}" ${field.type==='number'?`min="${field.min??''}" max="${field.max??''}" step="${field.step??1}"`:''} ${field.readOnly?'readonly':''} autocomplete="off">`;
 };
 content.insertAdjacentHTML('beforeend',`<form id="advanced-settings-form"><h2 class="settings-section-title">${esc(group.label[locale])}</h2>${pages.length>1?`<div class="settings-page-tabs mg-subnav-track" role="tablist">${pages.map(page=>`<button type="button" role="tab" aria-selected="${page.id===activePage}" aria-controls="settings-page-${page.id}" data-page="${page.id}">${esc(page.label[locale])}</button>`).join('')}</div>`:''}${pages.map(page=>`<section class="panel settings-page" id="settings-page-${page.id}" data-page-panel="${page.id}" ${page.id!==activePage?'hidden':''}>${page.fields.map(field=>`<label class="settings-row"><span class="setting-description"><span class="settings-label">${esc(pageLabel(field.label[locale],page.label?.[locale]))}</span>${fieldHelp(field.scope||section,field.key,locale)?`<small class="settings-help">${esc(fieldHelp(field.scope||section,field.key,locale))}</small>`:''}</span>${input(field)}</label>`).join('')}</section>`).join('')}</form>${section==='translation'?`<section class="panel key-panel"><h2 class="panel-title">${labels.apiKey}</h2><p class="settings-help">${labels.keyHint}</p><div class="input-group"><input id="translation-key" type="password" autocomplete="new-password" placeholder="${data.hasSavedKeys?'••••••••':''}" aria-label="${labels.apiKey}"><button class="secondary" id="save-translation-key">${labels.saveKey}</button></div></section>`:''}`);
 const form=content.querySelector('#advanced-settings-form');mountSettingsPreview({content,section,values:{...values,lineHeightMode:'pitch'},locale,readerLayout:data.readerLayout,api});
 /* 学习目标 (web/learning-goal.js) follows the two kinds of review; its holder is placed now, so a page switch before the import lands leaves it detached */
 if(section==='study'){const goal=document.createElement('section');goal.className='sc-block';goal.dataset.block='learning-goal';form.after(goal);loadPart(q=>import('./learning-goal.js'+q),()=>goal.isConnected).then(m=>m?.mountGoalSettings({target:goal,api,esc,toast,locale})).catch(error=>console.error('learning goal settings',error));}
 if(section==='online'){mountAdaptComponents({form,api,locale,toast,failed:text.serviceFailed});mountYuiSetting({form,api,locale,esc,toast});const box=document.createElement('section');box.className='sc-block';box.dataset.block='account';form.before(box);
  renderAccount({target:box,api,locale,esc,toast}).then(()=>{if(block==='account')showBlock(content,block);}).catch(()=>toast(text.serviceFailed));
  /* the user's Bangumi collection and the library (web/bangumi-sync.js) */
  const bangumi=document.createElement('section');bangumi.className='sc-block';bangumi.dataset.block='bangumi';form.before(bangumi);
  loadPart(q=>import('./bangumi-sync.js'+q),()=>bangumi.isConnected).then(m=>m?.mountBangumiSettings({target:bangumi,api,locale,esc,toast})).then(()=>{if(block==='bangumi')showBlock(content,block);}).catch(error=>console.error('Bangumi settings',error));}
 mountPathPickers({form,fields,invoke,locale,toast,macHost:data.macHost});
 const showPage=()=>{form.querySelectorAll('[data-page-panel]').forEach(panel=>panel.hidden=panel.dataset.pagePanel!==activePage);form.querySelectorAll('[data-page]').forEach(button=>button.setAttribute('aria-selected',
  String(button.dataset.page===activePage)));};
 form.querySelectorAll('[data-page]').forEach(button=>button.onclick=()=>{activePage=button.dataset.page;selectedPages.set(section,activePage);search.value='';search.dispatchEvent(new Event('input'));
  form.querySelectorAll('.settings-row').forEach(row=>row.hidden=false);showPage();});
 /* 2026-11-21 NSFW: turning it on asks "are you 18" first; nothing is saved unless the player confirms */
 form.addEventListener('change',event=>{const box=event.target;if(!box||box.name!=='nsfw'||box.type!=='checkbox')return;if(box.dataset.confirmed==='1'){delete box.dataset.confirmed;setTimeout(()=>dispatchEvent(new Event('megulit-nsfw-changed')),900);return;}
  if(!box.checked){setTimeout(()=>dispatchEvent(new Event('megulit-nsfw-changed')),900);return;}
  event.stopImmediatePropagation();box.checked=false;import('./nsfw.js').then(m=>m.confirmAdult({locale,esc})).then(ok=>{if(!ok)return;box.dataset.confirmed='1';box.checked=true;box.dispatchEvent(new Event('change',{bubbles:true}));});},true);
 if(section==='background')form.addEventListener('input',()=>{const update={};for(const field of fields){const element=form.elements.namedItem(field.key);update[field.key]=field.type==='boolean'?element.checked:field.type==='number'?Number(element.value):element.value;
  }dispatchEvent(new CustomEvent('megulit-background-preview',{detail:update}));});
 /* Keep the Japanese pitch precise enough for a .05 em change in either direction. */
 const shown=range=>{const v=Number(range.value),span=Number(range.max)-Number(range.min);const d=range.name==='lineHeight'?3:span>=20?0:span>=2?1:2;return String(Number(v.toFixed(d)));};
 form.querySelectorAll('[data-slider-number]').forEach(number=>{const range=form.elements.namedItem(number.dataset.sliderNumber);range.addEventListener('input',
  ()=>{if(range.step==='any')range.value=String(Number(Number(range.value).toFixed(3)));number.value=shown(range);});number.value=shown(range);number.addEventListener('change',
  ()=>{if(number.value!==''&&Number.isFinite(Number(number.value))){range.value=number.value;number.value=range.value;range.dispatchEvent(new Event('input',{bubbles:true}));
  }});});
 const spacing=form.elements.namedItem('lineHeight'),ruby=form.elements.namedItem('furigana');
 let spacingEdited=false;
 if(spacing){
  const number=form.querySelector('[data-slider-number=lineHeight]');
  let initial=spacing.value;
  for(const type of ['input','change']){
   spacing.addEventListener(type,()=>{if(spacing.value!==initial)spacingEdited=true;});
   ruby?.addEventListener(type,()=>{
    if(spacingEdited)return;
    spacing.value=String(spacingFor(ruby.checked));initial=spacing.value;number.value=shown(spacing);
   });
  }
 }
 if(section==='background'){
  const controls=document.createElement('section');controls.className='panel background-tools';controls.innerHTML=`<div class="settings-row background-image-row"><span class="settings-label">${{zh:'背景图片',en:'Background image',ja:'背景画像'}[locale]}</span><div class="review-controls"><button type="button" class="secondary" data-choose>${{zh:'选择图片',en:'Choose image',ja:'画像を選択'}[locale]}</button><button type="button" class="secondary" data-crop>${{zh:'调整显示区域',en:'Adjust visible area',ja:'表示範囲を調整'}[locale]}</button><button type="button" class="secondary" data-default-bg>${{zh:'恢复默认背景',en:'Use default background',ja:'既定の背景に戻す'}[locale]}</button></div></div>`;
   form.before(controls);
  const enabled=document.createElement('label');enabled.className='settings-row';enabled.innerHTML=`<span class="settings-label">${text.useBackground}</span><input class="switch" type="checkbox">`;
   controls.prepend(enabled);
  const toggle=enabled.querySelector('input');toggle.disabled=true;
  /* v1.1.5: forget the chosen picture and go back to the bundled light/dark background */
  controls.querySelector('[data-default-bg]').onclick=async event=>{const b=event.currentTarget;b.disabled=true;try{await api('asset_clear',{slot:'home'});await api('save_preferences',
   {values:{homeBackground:true}});toggle.checked=true;await onSaved({scope:'background-toggle'});toast({zh:'已恢复默认背景',en:'Default background restored',ja:'既定の背景に戻しました'}[locale]);
   }catch{toast(text.serviceFailed);}finally{b.disabled=false;}};
  api('preferences').then(preferences=>{if(enabled.isConnected){toggle.checked=!!preferences.homeBackground;toggle.disabled=false;}}).catch(()=>toast(text.serviceFailed));
  toggle.onchange=async()=>{toggle.disabled=true;try{await api('save_preferences',{values:{homeBackground:toggle.checked}});await onSaved({scope:'background-toggle'});
   }catch{toggle.checked=!toggle.checked;toast(text.serviceFailed);}finally{toggle.disabled=false;}};
  controls.querySelector('[data-crop]').onclick=()=>dispatchEvent(new Event('megulit-open-home-crop'));controls.querySelector('[data-choose]').onclick=()=>dispatchEvent(new Event('megulit-pick-home-picture'));
  mountHomeBackground({content,form,controls,toggle,api,locale,toast,failed:text.serviceFailed,onSaved,homeContext});
 }
 if(section==='library'){
  /* 2026-12-07 the rest of the page: 我的网盘 / NAS (moved here from 我的书库与网盘) and 已隐藏游戏 as entry rows under 更多 */
  {const more=document.createElement('section');more.className='sc-block';more.dataset.block='remote-games';more.innerHTML=`<h3 class="sc-title">${{zh:'更多',en:'More',ja:'その他'}[locale]}</h3>`;content.append(more);
   const hidden=mountHiddenGames({content:more,api,locale,esc,toast,onSaved,text});mountRemoteSettings(more,{api,locale,esc,heading:false},['games']).then(()=>more.append(hidden)).catch(()=>{});}
  const tools=document.createElement('div');tools.className='review-controls';const words={zh:['自动查找 Steam','扫描游戏目录','已更新库'],en:['Find Steam','Scan game folders',
   'Library updated'],ja:['Steam を探す','ゲームフォルダをスキャン','ライブラリを更新しました']}[locale];tools.innerHTML=`<button type="button" class="secondary" data-steam>${words[0]}</button><button type="button" class="secondary" data-scan>${words[1]}</button>`;
   /* each sits beside the field it fills: 自动查找 Steam by the Steam folder, 扫描游戏目录 by the game folders */
   const pickerOf=name=>form.elements.namedItem(name)?.closest('.settings-row')?.querySelector('.path-picker');
   const steamButton=tools.querySelector('[data-steam]'),scanButton=tools.querySelector('[data-scan]');
   if(pickerOf('steamPath')&&pickerOf('folders')){pickerOf('steamPath').append(steamButton);pickerOf('folders').append(scanButton);}else content.append(tools);
  steamButton.onclick=async event=>{const button=event.currentTarget;button.disabled=true;try{const value=await api('library_find_steam');
   form.elements.namedItem('steamPath').value=value.path||'';form.elements.namedItem('steamPath').dispatchEvent(new Event('change',{bubbles:true}));}catch{toast(text.serviceFailed);
   }finally{button.disabled=false;}};
  scanButton.onclick=async event=>{const button=event.currentTarget;button.disabled=true;try{await flushSettings();const scanned=await api('library_scan');
   await onSaved();const missed=scanned?.unconfirmed||[];if(missed.length){const names=missed.slice(0,3).map(m=>m.title).join(locale==='en'?', ':'、');toast(({zh:`已更新库；有 ${missed.length} 个文件夹没认出是 galgame（${names}${missed.length>3?' 等':''}），可在库点「${text.addGame}」手动加入`,
   en:`Library updated; ${missed.length} folder(s) were not recognised as visual novels (${names}${missed.length>3?'…':''}). Use ${text.addGame} in the library to add them`,
   ja:`ライブラリを更新しました。${missed.length} 個のフォルダーをノベルゲームと判定できませんでした（${names}${missed.length>3?' など':''}）。ライブラリの「${text.addGame}」で追加できます`})[locale]||words[2]);}else toast(words[2]);
   }catch{toast(text.serviceFailed);}finally{button.disabled=false;}};
 }
 if(section==='anki'){
  const button=document.createElement('button');button.className='secondary';button.textContent={zh:'检查 Anki 连接',en:'Check Anki connection',ja:'Anki との接続を確認'}[locale];
   /* 2026-12-12 the result is said in plain words under the tools (web/anki-settings-plain.js) */button.onclick=async()=>{button.disabled=true;try{await checkAnkiPlain({api,form:content.querySelector('#advanced-settings-form'),locale});}finally{button.disabled=false;}};(form.querySelector('.anki-tools')||content).append(button);
 }
 if(section==='translation')stopTranslation=configureTranslation({content,form,data,locale,api,esc,toast});
 if(section==='dictionary'){configureDictionary({content,form,locale});const wanted=()=>content.isConnected&&renderId===settingsRender;
  /* #1099 我的辞典 */loadPart(q=>import('./user-dicts.js'+q),wanted).then(m=>m?.mountUserDictionaries({content,api,invoke,locale,esc,toast})).catch(error=>console.error('user dictionaries',error));
  /* a redraw keeps the content element: only the last render mounts (wanted), or both panels show twice */
  loadPart(q=>import('./reader/modules/study-dictionary.js'+q),wanted).then(()=>loadPart(q=>import('./study-dictionaries.js'+q),wanted)).then(m=>m?.mountStudyDictionaries({content,api,locale,esc,toast})).catch(error=>console.error('study dictionaries',error));}
 if(section==='speech')stopTranslation=configureSpeech({content,form,api,locale,esc,toast});
 stopPacks();stopPacks=['speech','dictionary'].includes(section)?mountRuntimePacks({content,api,locale,esc,toast}):()=>{};
 /* E383 built-in tutorial card at the top of the page; its buttons run the step for the reader */
 {const started={zh:'已开始下载，进度见本页下方「运行组件」',en:'Download started; progress is under Runtime components below',ja:'ダウンロードを開始しました。進行状況は下の「実行コンポーネント」に表示されます'}[locale]||'',
   ready={zh:'已经安装好了，不用再下载',en:'Already installed; nothing to download',ja:'インストール済みです。ダウンロードは不要です'}[locale]||'';
  /* 2026-11-13 the guide's download buttons read the real pack state: an installed pack shows ✓ 已就绪 and a click never re-downloads */
  const installed={};if(['speech','dictionary'].includes(section)){try{for(const p of (await api('pack_status')).packs||[])installed[p.id]=!!p.installed;}catch{}
   /* 已就绪 for the voice pack only when the engine answers; files alone are not enough (2026-11-28) */
   if(installed.voice)try{const speech=await api('speech_status');if(!speech.running)installed.voice=speech.error?'failed':'idle';}catch{installed.voice='idle';}}
  const pack=id=>async()=>{try{const now=(await api('pack_status')).packs?.find(p=>p.id===id);if(now?.installed){toast(ready);return;}await api('pack_download',{ids:[id]});toast(started);content.querySelector('.runtime-packs,[data-runtime-packs]')?.scrollIntoView({
  behavior:'smooth',block:'center'});}catch{toast(text.serviceFailed);}};
  mountGuide({content,section,locale,esc,api,toast,installed,provider:section==='translation'?form.elements.namedItem('provider'):null,actions:{voice:pack('voice'),reading:pack('reading'),ankiCheck:async()=>{const result=await checkAnkiPlain({api,form,locale});toast(result.text);}}});}
 enhanceSelects(content);compactSettings({form,section,locale});
 /* 2026-12-14 which library view (manage is the default; web/library-manage.js): a tile in 库里显示什么, so it goes in once the groups are laid out */
 if(section==='library')mountLibraryThemeSetting(content,{locale,esc});stopColors();stopColors=mountSettingsColors({form,locale});mountPreviews({form,section,locale,content,api});
 if(section==='anki')mountAnkiPlain({content,form,api,locale,esc,enhance:enhanceSelects}).catch(()=>{});
 if(section==='embedding')mountMovedSettings({form,section,data,locale,esc,api,help:fieldHelp,saved:async()=>{delete main.__settingsData;await onSaved({scope:'translation'});},failed:()=>toast(text.serviceFailed)});
 let keyTest=null;
 /* 2026-12-07 the engine cards and the connection test (web/translation-engines.js) */
 if(section==='translation'){mountIntro({form,locale,esc});mountEngineCards({form,locale,providers:data.providers||{},esc});mountLearnerPreview({form,locale});const conn=content.querySelector('.tr-conn');mountKeyHelp({conn,provider:form.elements.namedItem('provider'),locale,esc,api,toast});
  if(conn){keyTest=mountConnectionTest({conn,locale,api,esc,hasSavedKeys:!!data.hasSavedKeys,kind:()=>translationKind(form.elements.namedItem('provider').value),
   save:async()=>{await flushSettings();if(content.querySelector('#translation-key')?.value)await saveTranslationKey();}});form.elements.namedItem('provider').addEventListener('change',()=>keyTest.reset());}}
 mountPageIntro({content,section,locale});
 if(section==='embedding')mountReadingDemo({form,locale});
 if(section==='position')mountPositionMap({form,locale});
 if(section==='panels')mountPanelSurfaces({form,locale});
 form.querySelectorAll('input[type=color]').forEach(element=>element.oninput=()=>element.dataset.empty='false');
 /* the page head's tools: the 按游戏设置 capsule and undo / redo / 放弃本次修改 (web/settings-history.js) */
 const headTools=document.createElement('div');headTools.className='sc-head-tools';(content.querySelector('.sc-page-head')||content.querySelector('#advanced-settings-form')).append(headTools);
 let scopeBar=null;if(scoped){let games=[];try{games=homeContext().model.games||[];}catch{}
  const pick=async next=>{scopeTouched=true;let key=next;if(next&&typeof next==='object'){try{key=(await api('settings_profile',{action:'create',gameId:next.create})).profile;}catch{toast(scopeCopy(locale).failed);return;}}
   delete main.__settingsData;setProfile(key);again({profile:key}).catch(()=>toast(text.serviceFailed));};
  mountScopePicker({host:headTools,data,profile,games,locale,esc,onSelect:pick});
  scopeBar=mountScopeBar({content,form,data,profile,locale,esc,api,failed:()=>toast(text.serviceFailed),refresh:async()=>{delete main.__settingsData;await again({});}});}
 content.querySelector('#settings-profile')?.addEventListener('change',event=>{const nextProfile=event.target.value;setProfile(nextProfile);renderSettings({main,
  api,invoke,text,locale,esc,toast,heading,basicSettings,homeContext,isCurrent,onSaved,openProfile,section,setSection,profile:nextProfile,setProfile}).catch(()=>toast(text.serviceFailed));
  });
 /* on a merged page only the scope whose values changed is written; the start is what the form shows, read the way autosave reads it */
 const shownValue=element=>element.type==='checkbox'?element.checked:element.type==='number'||element.type==='range'?settingNumber(element):element.type==='color'&&element.dataset.empty==='true'?'':element.value;
 const sent=new Map(scopes.length>1?scopes.map(scope=>[scope,JSON.stringify(Object.fromEntries(fields.filter(f=>f.scope===scope&&form.elements.namedItem(f.key)).map(f=>[f.key,shownValue(form.elements.namedItem(f.key))])))]):[]);
 mountSettingsAutosave({form,locale,status:saveStatus,save:async update=>{const parts=scopes.length>1?scopes.map(scope=>[scope,Object.fromEntries(fields.filter(f=>f.scope===scope&&f.key in update).map(f=>[f.key,update[f.key]]))]):[[section,update]];
  for(const [scope,part] of parts){const key=JSON.stringify(part);if(scopes.length>1&&sent.get(scope)===key)continue;
  if(scope==='text'&&part.lineHeight!=null){
   if(!spacingEdited&&data.lineHeightMode==='offset'&&values.lineHeight!=null)delete part.lineHeight;
   else part.lineHeightMode='pitch';
  }
  const result=await api('settings_save',{scope,values:part,profile});sent.set(scope,key);scopeBar?.mark(Object.keys(part));if(['background',
  'panels'].includes(scope)){const ui=await api('ui_state');for(const[key,value]of Object.entries(ui))localStorage.setItem(key,value);}delete main.__settingsData;
  await onSaved({...result,scope});if(scope==='translation')dispatchEvent(new CustomEvent('megulit:translation-settings-saved'));}}});
 stopHistory();const history=mountSettingsHistory({form,key:section+'|'+(scoped?profile||'':''),host:headTools,locale,esc,label:name=>fields.find(f=>f.key===name)?.label?.[locale]||name});stopHistory=()=>history.stop();
 content.querySelector('#save-translation-key')?.addEventListener('click',async event=>{
  const element=content.querySelector('#translation-key');if(!element.value)return toast(labels.keyRequired);const button=event.currentTarget;button.disabled=true;
  try{await saveTranslationKey();toast(labels.keySaved);}catch(error){toast(text.serviceFailed);}finally{button.disabled=false;}
 });
 async function saveTranslationKey(){const element=content.querySelector('#translation-key');await api('save_key',{provider:form.elements.namedItem('provider').value,baseUrl:form.elements.namedItem('baseUrl').value,apiKey:element.value});element.value='';
  element.placeholder='••••••••';keyTest?.keySaved();
  /* 书架阅读页停在后台：密钥被拒后改好了，回去就重新翻译（web/novel-translation-source.js TRANSLATION_SETTINGS_SAVED） */
  dispatchEvent(new CustomEvent('megulit:translation-settings-saved'));}
}

function mountHiddenGames({content,api,locale,esc,toast,onSaved,text}){
 const [title,empty,show,close]=({zh:['已隐藏游戏','没有隐藏的游戏','取消隐藏','关闭'],en:['Hidden games','No hidden games','Unhide','Close'],ja:['非表示のゲーム','非表示のゲームはありません','再表示',
  '閉じる']})[locale];
 const help={zh:'在库里隐藏掉的游戏，在这里看到并取消隐藏',en:'Games you hid in the library; see and unhide them here',ja:'ライブラリで非表示にしたゲームを確認して再表示'}[locale]||'';
 const button=navRow({label:title,help,icon:'<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6zM4 4l16 16"/></svg>',onClick:()=>{}});content.append(button);
 button.onclick=async()=>{
  try{
   const games=await api('hidden_games');if(!button.isConnected)return;
   const dialog=document.createElement('dialog');
   dialog.innerHTML=`<h2>${title}</h2><div data-hidden-list>${games.length?games.map((game,index)=>`<div class="settings-row"><span>${esc(game.title)}</span><button class="secondary" data-unhide="${index}">${show}</button></div>`).join(''):`<p>${empty}</p>`}</div><div class="dialog-actions"><button class="secondary" data-close>${close}</button></div>`;
   document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();dialog.querySelector('[data-close]').onclick=()=>dialog.close();
   for(const control of dialog.querySelectorAll('[data-unhide]'))control.onclick=async()=>{
    control.disabled=true;
    try{await api('set_game_hidden',{id:games[Number(control.dataset.unhide)].id,hidden:false});control.parentElement.remove();if(!dialog.querySelector('[data-unhide]'))dialog.querySelector('[data-hidden-list]').textContent=empty;
     await onSaved();}
    catch{control.disabled=false;toast(text.serviceFailed);}
   };
  }catch{toast(text.serviceFailed);}
 };
 return button;
}

// E261: frosted-glass options live in General → Appearance; they are still stored in the background scope
function mountGlassSettings({body,data,locale,esc,api,toast,text,main,onSaved}){
 const panel=body.querySelector('[data-more-appearance]');if(!panel)return;const values={...data.values.background};
 const fields=data.fields.filter(f=>f.scope==='background'&&f.key.startsWith('glass'));
 for(const field of fields){const value=values[field.key];const row=document.createElement('label');row.className='settings-row';
  const control=field.type==='boolean'?`<input class="switch" type="checkbox" form="megulit-glass-detached" name="bg-${field.key}" ${value?'checked':''}>`:`<span class="setting-slider"><input type="range" form="megulit-glass-detached" name="bg-${field.key}" min="${field.min}" max="${field.max}" step="1" value="${esc(value)}" aria-label="${esc(field.label[locale])}"><input type="number" data-glass-number form="megulit-glass-detached" min="${field.min}" max="${field.max}" step="1" value="${esc(value)}" aria-label="${esc(field.label[locale])}"></span>`;
  row.innerHTML=`<span class="settings-label">${esc(field.label[locale])}</span>${control}`;panel.append(row);
  const input=row.querySelector(`[form="megulit-glass-detached" name="bg-${field.key}"]`),number=row.querySelector('[data-glass-number]');let timer;
  const read=()=>field.type==='boolean'?input.checked:Number(input.value);
  const save=()=>{clearTimeout(timer);timer=setTimeout(async()=>{try{await api('settings_save',{scope:'background',values:{[field.key]:read()}});const ui=await api('ui_state');
   for(const[k,v]of Object.entries(ui))localStorage.setItem(k,v);delete main.__settingsData;await onSaved({scope:'background'});}catch{toast(text.serviceFailed);
   }},field.type==='boolean'?0:350);};
  // keep these events away from the General form, whose autosave and re-render would undo the switch
  for(const type of ['input','change'])row.addEventListener(type,event=>event.stopPropagation());
  input.addEventListener(field.type==='boolean'?'change':'input',()=>{if(number)number.value=input.value;values[field.key]=read();dispatchEvent(new CustomEvent('megulit-background-preview',
   {detail:{[field.key]:read()}}));save();});
  number?.addEventListener('change',()=>{if(Number.isFinite(Number(number.value))){input.value=number.value;number.value=input.value;input.dispatchEvent(new Event('input'));
   }});}
}
