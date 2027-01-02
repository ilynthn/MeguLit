// SPDX-License-Identifier: GPL-3.0-or-later
import {performanceDiagnostic} from './performance-diagnostic.js';
import {installPermissionCard} from './permission-card.js';
import {modules} from './module-list.js';
import {persisted,sendable,withOldNames,restoreState,onStateChange} from './storage-names.js';
import {hostRegionMessage,installHostRegions} from './host-regions.js';
import {installHostTransport} from './host-transport.js';
import {installLearningNotice} from './learning-notice.js';
import {installLookupDismiss} from './lookup-dismiss.js';
import {installGameUiScan} from './game-ui.js';
import {warmFonts} from './font-warmup.js';
import {NOTICE as coverExclusiveNotice} from '../cover-exclusive-notice.js';
const internal=window.__TAURI_INTERNALS__,native=internal.invoke.bind(internal),api=(action,params={})=>native('service',{request:{action,...params}});
window.__megulitPickExecutable=()=>native('pick_executable');
const status=document.querySelector('#reader-status');let phase='bootstrap',loaded=false,uiState={};const queued=[];
/* What the page says about itself is a note, never a step of loading: nothing waits for its answer. 2026-12-26 (ファタモルガーナの館, first start
   after an install): one answer never came, the page stood at loading:embed-layout for 11 minutes. The notes are numbered instead: requests
   overtake each other, and the service drops an older one that comes after a newer (services/runtime.cjs readerHealth) */
const healthPage=globalThis.performance?.timeOrigin||Date.now();let healthOrder=0;
const health=(stage,error='')=>{api('reader_health',{phase:stage,error:String(error),page:healthPage,order:++healthOrder}).catch(()=>{});};
// The original modules retain their own names, classes, storage keys and public interfaces.
function deliver(result){for(const reply of result?.replies||[]){const fn=window.__megulitChinese?.[reply.method];if(typeof fn==='function')fn(...reply.args);}}
// Both module startup and the final settings load can race a live update.
// A superseded request still delivers settings, but cannot rewind galStatus. The mode in its settings is as old: over a bound game it was
// the normal one, and the translation stood small and grey without the game's style for the whole session (2026-12-26, CLANNAD（克兰娜德）).
let restoring;
async function restorePreferences(){
 const request=restoring={};
 const result=await api('reader_message',{message:{type:'loadGalPreferences'}});
 if(request===restoring){restoring=null;deliver(result);}
 else deliver({replies:result?.replies?.filter(r=>r.method!=='galStatus').map(r=>r.method==='restoreGalSettings'?{...r,args:[r.args[0],{appearanceOnly:true}]}:r)});
}
function snapshot(){const values={...uiState};for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i),value=localStorage.getItem(key);if(sendable(key,value))values[key]=value;}return withOldNames(values);}
/* 2026-12-24 (ハロルドの冒険第1話: a short sentence was typed out, went, and was typed again): every message is a service call of its own on
   a thread of its own, and a typing line reports its region at each character. Calls overtake each other, so an older, shorter region
   could be put on the window after the whole line's. The reports of this page are numbered; the service drops one that comes late. */
const regionPage=Date.now()+':'+Math.random();let regionOrder=0;
const numbered=message=>message.type==='galHitRegions'?{...message,page:regionPage,order:++regionOrder}:message;
window.__megulitTranslateRequest=payload=>{let message;try{message=JSON.parse(payload);}catch{return;}
 if(message.type==='loadGalPreferences'){restorePreferences().catch(error=>{status.textContent=String(error);});return;}
 if(message.type==='galLookup'&&window.__megulitLookupDismissing)message={...message,open:true};
 if(message.type==='uiState'){uiState=snapshot();api('preserve_ui',{values:uiState,megulitKeys:2}).catch(()=>{});return;}
 /* a message that never reached the service is said to the page, so a module waiting on the bridge's answer to it asks again
    (interaction.js: a region report and its regionShown) */
 api('reader_message',{message:numbered(hostRegionMessage(message))}).then(deliver).catch(error=>{status.textContent=String(error);dispatchEvent(new CustomEvent('megulit-request-failed',{detail:{message,error:String(error)}}));});
};
// A lone Alt press would put the reader window into Windows menu mode and draw a frame at its top (user, E215.2).
addEventListener('keydown',e=>{if(e.key==='Alt'&&!e.ctrlKey&&!e.shiftKey)e.preventDefault();},true);addEventListener('keyup',e=>{if(e.key==='Alt')e.preventDefault();},true);
installLookupDismiss({bridge:()=>window.__megulitChinese,send:message=>window.__megulitTranslateRequest(JSON.stringify(message))});
addEventListener('megulit-reveal-progress',event=>{const text=window.__megulitChinese?.hookSourceText;if(typeof text==='string')window.__megulitTranslateRequest(JSON.stringify({type:'revealProgress',text,typing:event.detail.typing}));});
const invoke=(command,args={})=>{
 if(command==='plugin:dialog|open')return native('pick_image');
 if(command==='plugin:clipboard-manager|read_text')return window.__megulitChinese?.hookActive?Promise.resolve(window.__megulitChinese.hookSourceText||''):native('read_clipboard');
 if(command==='plugin:clipboard-manager|write_text')return navigator.clipboard.writeText(args.text||'');
 if(command.startsWith('plugin:sql|'))return api('reader_invoke',{command,args});
 // Window commands in the original overlay target its own surface, rather than the new homepage.
 if(command.startsWith('plugin:window|'))return native(command,{...args,label:args.label==='main'||!args.label?'reader':args.label,...(command==='plugin:window|set_skip_taskbar'?{value:true}:{})});
 if(command.startsWith('plugin:event|')||['service','reader_connect','window_action','pick_image'].includes(command))return native(command,args);
 return api('reader_invoke',{command,args});
};
window.__megulitInvoke=invoke;window.__megulitNativeInvoke=invoke;installHostTransport(invoke,window);
// Legacy /media paths address this reader, never the independent homepage.
window.__megulitOverlayRoute=path=>{const reader=path==='@reader'||/^\/media\/\d+\/?$/.test(path);native('window_action',{action:reader?'enter_overlay':'show_home'}).catch(()=>{});};
function appearance(p){const light=p.themeMode==='light',values={'--theme-primary':p.accent||'#ad1539','--theme-background':light?'#f5f5f7':p.themeMode==='black'?'#08090c':'#14161b','--theme-surface':light?'#ffffff':'#24272e','--theme-border':light?'#d5d6de':'#393e49','--theme-text':light?'#252832':'#f3f3f5','--theme-textSecondary':light?'#626878':'#adb1bc'};for(const[key,value]of Object.entries(values))document.documentElement.style.setProperty(key,value);document.documentElement.style.colorScheme=light?'light':'dark';if(p.fontFamily)document.documentElement.style.fontFamily='"'+String(p.fontFamily).replace(/["\\;{}]/g,'')+'",sans-serif';}
/* 2026-11-27 the player's hotkeys (web/hotkeys.js): every hint in this page reads MeguHotkeys.display(action) */
api('hotkeys_get').then(state=>window.MeguHotkeys?.set(state?.bindings,state?.taken)).catch(()=>{});
let dialogGone=null;
function event(message){
 if('hookSource' in message||message.type==='gameClosed'||typeof message.bound==='boolean')restoring=null;
 if(message.type==='hotkeys'){window.MeguHotkeys?.set(message.bindings,message.taken);return;}if(message.type==='libraryOnly'&&message.enabled){loaded=false;queued.length=0;native('window_action',{action:'reader_disabled'}).catch(()=>{});return;}if(!loaded){/* a key pressed again while the page loads is still one wish: it toggles */if(!/^(?:hotkey|backlogHotkey|followHotkey)$/.test(message.type||'')||!queued.some(m=>m.type===message.type))queued.push(message);return;}if(typeof message.bound==='boolean')window.__megulitReaderIntervals?.setBound(message.bound);if(message.type==='gameClosed')window.__megulitReaderIntervals?.setBound(false);if(message.type==='activeGame'){localStorage.setItem('megulit-reader-path',message.legacyId==null?'':'/media/'+message.legacyId);return;}const b=window.__megulitChinese;if(!b)return;
 if(message.type==='compositorLookup'){b.compositorLookup?.(message);return;} if(message.type==='word-status-changed'){dispatchEvent(new Event('megulit-word-status-changed'));return;}if(message.type==='sentence-saved'){dispatchEvent(new Event('megulit-sentences-changed'));return;}
 if(message.type==='appearance'){appearance(message.preferences);return;}
 if(message.type==='panelAppearance'){for(const[key,value]of Object.entries(message.values||{}))if(['megulit-background','megulit-menu-background'].includes(key))localStorage.setItem(key,value);b.hostRefreshAppearance?.().catch(error=>{status.textContent=String(error);});return;}
 if(message.type==='language'){window.__megulitI18n?.set?.(message.language);return;}
 if(message.type==='call'){deliver({replies:[message]});return;}
 /* Alt+M bound the window in front, or said why not (services/bind-hotkey.cjs) */
 if(message.type==='bindHotkeyResult'){b.bindHotkeyResult?.(message);return;}
 /* 2026-11-27 再带我走一遍 from the main window (services/bridge.cjs onboarding_replay) */
 if(message.type==='onboarding'){if(message.action==='replay')b.onboardingReplay?.(message.step);return;}
 const method={workPromptSuggestion:'workPromptSuggestion',glassFrame:'glassFrame',coverPlate:'coverPlate',coverExclusive:'coverExclusive',gameStyleStatus:'gameStyleStatus',hookTextPos:'textPosition',lineStyleSample:'lineStyleSample',textPlace:'textPlace',textPlaceMode:'textPlaceMode',textPlaceExtra:'textPlaceExtra',textPlaceButtons:'textPlaceButtons',textPlaceGame:'textPlaceGame',textPlaceDrawn:'textPlaceDrawn',textPlacePage:'textPlacePage',textPlaceOver:'textPlaceTurnOver',artText:'artText',enginePreferences:'enginePreferences',hookPage:'hookPage',waitMarkerFrame:'waitMarkerFrame',maskFrame:'galMaskFrame',typingEnded:'typingEnded',typingExclusive:'typingExclusive'}[message.type];
 if(method){b[method]?.(message);return;}
 if(message.type==='workTranslationPrompt'){b.workTranslationPrompt?.(message.key,message.prompt);return;}
 if(typeof message.hookNativeLog==='boolean'){document.body.classList.toggle('megulit-native-log',message.hookNativeLog);window.__megulitHitRegionsRefresh?.(true);}
 /* 2026-11-15 the game shows a line MeguLit cannot read (core/hook-native.cjs): no stale furigana or translation over it */
 if(typeof message.hookLineUnreadable==='boolean'||message.type==='gameClosed'){document.body.classList.toggle('megulit-line-unreadable',message.hookLineUnreadable===true);window.__megulitHitRegionsRefresh?.(true);}
 /* the game draws this line itself (core/hook-native.cjs layoutHold) */
 if(typeof message.hookGameDraws==='boolean'||message.type==='gameClosed'){const placed=message.hookGameLinePlaced===true,aside=message.hookGameDraws===true&&!placed&&['top','bottom'].includes(message.hookGameAside)?message.hookGameAside:'';b.gameAside?.(aside);document.body.classList.toggle('megulit-game-draws',message.hookGameDraws===true&&!placed&&!aside);document.body.classList.toggle('megulit-game-line-placed',message.hookGameDraws===true&&placed);window.__megulitHitRegionsRefresh?.(true);}
 if(message.type==='dialogVisibility'){b.textPlaceWindow?.(message.visible!==false);document.body.classList.toggle('megulit-dialog-hidden',message.visible===false);/* the sentence itself (host-surface.css): a game that clears its page for a frame or two before every line (35 to 70 ms) does not make it blink. A timer, not a CSS delay, which takes a frame more to begin and one to end */if(message.visible===false)dialogGone??=setTimeout(()=>document.body.classList.add('megulit-dialog-gone'),100);else{clearTimeout(dialogGone);dialogGone=null;document.body.classList.remove('megulit-dialog-gone');}/* 2026-11-13 choices on screen while the game hid its text box: the reader shows them, not the old line */document.body.classList.toggle('megulit-choice-only',message.choiceOnly===true);return;}
 if(message.type==='fonts'){b.gameFonts?.(message.fonts);return;}
 /* which hotkeys the bridge holds (ready / hotkeyState): those keys have their single path there (settings.js) */if(typeof message.hotkey==='boolean')b.nativeHotkeys={menu:message.hotkey,cover:message.coverHotkey===true};
 /* 2026-11-21 layered game profile (core/profiles, hook state gameProfile): the running game's frozen kernel+engine+game settings.
    Reader modules read window.MeguLitProfile.get('placement.firstLineAnchor',fallback), never the program name; 'megulit-profile' fires on change */
 if(message.gameProfile&&typeof message.gameProfile==='object'){const freeze=v=>{if(v&&typeof v==='object'&&!Object.isFrozen(v)){Object.freeze(v);for(const x of Object.values(v))freeze(x);}return v;};const data=freeze(JSON.parse(JSON.stringify(message.gameProfile)));
  window.MeguLitProfile=Object.freeze({data,performanceDiagnostic:()=>performanceDiagnostic(data.diagnostics,document.documentElement.lang),get:(key,fallback)=>{let v=data;for(const k of String(key).split('.')){if(v==null||typeof v!=='object')return fallback;v=v[k];}return v===undefined||v===null?fallback:v;}});b.gameProfile=data;
  document.body.dataset.gameProfile=String(data.gameKey||'');document.body.dataset.gameEngine=String(data.engine||'');dispatchEvent(new CustomEvent('megulit-profile',{detail:data}));}
 if(message.type==='hotkey'){window.__megulitTourHotkey?.();b.toggleGalMenu?.();}else b.galStatus?.(message);
 b.learningStatus?.(message);b.hookReaderStatus?.();
 // interface-mode-host owns mode navigation, avoiding a duplicate home reveal/focus.
}
try{
 if((await api('reader_status')).libraryOnly){await native('window_action',{action:'reader_disabled'});throw Error('READER_DISABLED');}
 const home=await api('home',{preferencesOnly:true}),saved=await api('ui_state'),bootstrap=await api('reader_bootstrap');
 uiState=saved;window.__megulitEngines=bootstrap.engines;window.__megulitModelLists=bootstrap.models||{};window.__megulitNativePreferences=bootstrap.native;window.__megulitReaderLayout=bootstrap.readerLayout;
 restoreState(saved,localStorage);
 for(const[key,value]of Object.entries(saved))if(key.startsWith('tome-')&&persisted('megulit-'+key.slice(5))&&localStorage.getItem('megulit-'+key.slice(5))===null)localStorage.setItem('megulit-'+key.slice(5),value);
 window.__megulitUiState=snapshot();localStorage.setItem('megulit-ui-language',home.preferences.language);appearance(home.preferences);
 const callback=internal.transformCallback(response=>event(response.payload));await native('plugin:event|listen',{event:'reader-event',target:{kind:'Any'},handler:callback});
 phase='native-attach';const connected=await native('reader_connect');if(connected?.libraryOnly)throw Error('READER_DISABLED');
 window.__megulitCoverExclusiveNotice=coverExclusiveNotice;
 for(const name of modules){
  health('loading:'+name);
  phase='module:'+name;
  const script=document.createElement('script');
  script.src='modules/'+name+'.js';
  if(name==='local-font'){
   // Only this generated font is optional. Tauri may return index.html with a JavaScript MIME type.
   const response=await fetch(script.src);
   if(response.status===404)continue;
   if(!response.ok)throw Error(name+': HTTP '+response.status);
   if(/^\s*(?:<!doctype\s+html\b|<html[\s>])/i.test(await response.text()))continue;
  }
  await new Promise((resolve,reject)=>{const failed=error=>{removeEventListener('error',failed);reject(Error(name+': '+(error.message||'Script load failed')));};addEventListener('error',failed);script.onload=()=>{removeEventListener('error',failed);resolve();};script.onerror=failed;document.head.append(script);});
 }
 // Record actual opened cards separately from the original lookup implementation.
 const viewed=new WeakSet();new MutationObserver(()=>{for(const card of document.querySelectorAll('.megulit-selection-card')){if(viewed.has(card))continue;const surface=card.querySelector('.megulit-word-heading strong')?.textContent?.trim();if(surface){viewed.add(card);api('reader_message',{message:{type:'lookupViewed',surface,...window.__megulitChinese?.cardinalPair?.takeLookup(surface),operationId:crypto.randomUUID()}}).catch(()=>{});}}}).observe(document.body,{childList:true,subtree:true});
 await import('./word-status.js');installLearningNotice(window.__megulitChinese);installPermissionCard(window.__megulitChinese,api);
 // A cold web font changes the first visible glyph's baseline when it replaces the system face.
 // Load the configured Japanese face while game events are still queued. A missing face uses the normal CSS fallback.
 await document.fonts?.load('16px '+document.documentElement.style.getPropertyValue('--megulit-gal-jp-font'),'あ').catch(()=>{});
 loaded=true;for(const message of queued.splice(0))event(message);
 installHostRegions(message=>api('reader_message',{message:numbered(message)}).catch(error=>{status.textContent=String(error);}));
 installGameUiScan(window.__megulitChinese);
 await restorePreferences();
 // The faces a bound game shows are loaded now, not inside its first frame (font-warmup.js).
 warmFonts(document);window.__MEGULIT_READER_READY__=true;document.documentElement?.classList?.add?.('megulit-ready');health('ready');
 let timer;onStateChange(Storage.prototype,localStorage,()=>{clearTimeout(timer);timer=setTimeout(()=>{uiState=snapshot();api('preserve_ui',{values:uiState,megulitKeys:2}).catch(()=>{});},400);});
}catch(error){status.textContent=String(error);health(phase,error);}
