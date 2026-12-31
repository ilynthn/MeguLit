// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),path=require('node:path');
const {fields,groups}=require('./settings-schema.cjs');
const gameStyle=require('../core/game-style.js');
const profileTools=require('../core/game-profile.js');
const {cleanV4}=require('../core/v4-config.cjs');
const {cleanPreferences}=require('../core/preferences.cjs');
const {readJSON}=require('./store.cjs');
const backgroundDefaults={blur:0,dim:35,saturate:100,glass:true,glassBlur:14,glassAlpha:55,crop:{x:50,y:50,zoom:1}};
const panelDefaults={blur:16,dim:40,saturate:110,alpha:62,radius:18,border:8,glassBlur:18,glassDim:0,glassSaturate:100};
const gameScopes=new Set(['text','embedding','position']);
const v4Scopes=new Set(['speech','anki','immersion']);
const nativeScopes=new Set(['lookup','study','reader']);
const nativeDefaults=require('./native-defaults.cjs');
const getPath=(obj,key)=>key.split('.').reduce((value,k)=>value?.[k],obj);
function setPath(obj,key,value){const parts=key.split('.');let parent=obj;for(const part of parts.slice(0,-1)){if(!parent[part]||typeof parent[part]!=='object')parent[part]={};parent=parent[part];}parent[parts.at(-1)]=value;}
/* the name of a game's own settings: the library title, the name stored with them, the seed's work name or the program file's name
   (data/config/exe-hashes.json remembers the path that gave the key), else its folder; '' rather than the key when nothing is known */
const GENERIC_EXE=/^(game|start|launch(er)?|main|play|setup|config|app|exe|run|bgi|siglusengine|reallive|advhd|rpg_rt|nscr|onscripter|krkr|kirikiri2?|tvp|malie|cs2|artemis|system|engine|nw|electron|unity|player)$/i;
const hexName=name=>/^[0-9a-f]{8,64}$/i.test(name);
function profileName(root,key,entry,game){
 const title=String(game?.title||'').trim();if(title&&!hexName(title))return title;
 const own=String(entry?.name||'').trim();if(own&&!hexName(own))return own;
 const known=readJSON(path.join(root,'data','config','exe-hashes.json')),statKey=Object.keys(known).find(k=>String(known[k]).toLowerCase()===key);
 /* the remembered path is lower case: the file's own spelling when it is still there */
 let executable=statKey?statKey.split('|')[0]:'';if(!executable)return '';try{executable=fs.realpathSync.native(executable);}catch{}
 const T=require('../core/library-title.cjs'),parts=executable.split(/[\\/]+/).filter(Boolean),folder=parts.at(-2)||'';
 let seed='';try{seed=T.seedTitle({executable,title:folder,exeSha256:key});}catch{}if(seed)return seed;
 const exe=(parts.at(-1)||'').replace(/\.exe$/i,'');if(exe&&!GENERIC_EXE.test(exe)&&!hexName(exe))return exe;
 return hexName(folder)?'':folder;
}
/* a file that is there but unreadable (truncated, not JSON) read as {}: it is moved aside, not replaced by the defaults */
function atomic(file,value){fs.mkdirSync(path.dirname(file),{recursive:true});require('../core/json-file.cjs').keepUnreadable(file);const tmp=file+'.'+process.pid+'.tmp';fs.writeFileSync(tmp,JSON.stringify(value,null,2));fs.renameSync(tmp,file);}
function libraryForSave(file){
 let text;try{text=fs.readFileSync(file,'utf8');}catch(error){if(error.code==='ENOENT')return {};throw error;}
 const value=require('../core/json-file.cjs').parse(text);
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('SETTINGS_INVALID_VALUE');
 return value;
}
const originals=require('../core/original-shown.cjs');
class Settings{
 constructor(root){this.root=root;this.folder=path.join(root,'data','config');fs.mkdirSync(this.folder,{recursive:true});}
 file(name){return path.join(this.folder,name);}
 setScriptTranslation(enabled){
  const file=this.file('preferences.json');
  atomic(file,{...libraryForSave(file),scriptTranslation:enabled});
 }
 ui(){return readJSON(path.join(this.root,'data','ui-state.json'));}
 /* the renamed keys are filled from the old ones first (ui-state-keys.cjs), so a file written by an older MeguLit reads the same */
 uiObject(name,fallback){try{return {...fallback,...JSON.parse(require('./ui-state-keys.cjs').upgradeUiState(this.ui())[name]||'{}')};}catch{return {...fallback};}}
 read(scope,profile='',libraryConfig){
  if(gameScopes.has(scope)){
    // Text style for works without saved settings comes from the global preset edited here (E215), not from the live
    // session file, so one work's Alt+T save never becomes another work's default.
    const preset=scope==='text'?require('../core/text-defaults.cjs').read(this.folder):{};
    // Preset sizes are current-format values: keep the legacy "older than layout 22" size floor away from them.
    const session=readJSON(this.file('gal-preferences.json')),modern=Object.hasOwn(preset,'japaneseSize')||Object.hasOwn(preset,'translationSize');
    /* the session file alone takes the one-time spacing move (core/game-style.js), never the preset typed here (core/text-defaults.cjs
       moves an old preset itself): the mark goes on the merge, or with no session file every save of this page moved the spacing again */
    // A work's live sliders must never prefill (and then overwrite) the global preset.
    const layers=scope==='text'&&Object.hasOwn(session||{},'translationBlurRadius')
      ? {...require('../core/profiles/defaults.cjs').localTextLayers,translationBlur:false,legacyTranslationBlur:false} : {};
    const global=gameStyle.clean({...(Object.keys(session||{}).length?gameStyle.clean(session):{}),...layers,...preset,...(modern?{layoutVersion:22}:{}),spacingDefaults:1});
    const entry=profile?readJSON(this.file('game-style-profiles.json')).entries?.[profile]:null;
    if(!entry?.prefs)return global;
    /* a work starts from the built-in sizes and the preset (GameStyleSync.base), never the last session: its page shows those, so a
       save of the whole form for another field does not turn a session size into this work's own */
    const work=require('../core/text-defaults.cjs').workBase(this.folder);
    return gameStyle.clean({...global,...Object.fromEntries(profileTools.sizeKeys.map(k=>[k,work[k]])),sizeSource:work.sizeSource||'',...profileTools.normalize(entry).prefs,hookHide:!originals.shown(entry,global),
     /* the start of the hooks is one switch for every game: the value in a work's saved style is a copy of the day it was saved (#2924) */hookAutoStart:global.hookAutoStart,textRenderer:global.textRenderer});
  }
  if(v4Scopes.has(scope))return cleanV4(readJSON(this.file('v4-preferences.json')));
  if(nativeScopes.has(scope))return {...nativeDefaults,...readJSON(this.file('native-preferences.json'))};
  if(['translation','dictionary'].includes(scope))return {enabled:true,provider:'google',contextEnabled:true,scriptTranslation:true,scriptColdRun:true,contextLines:40,contextChars:3000,memoryComplete:true,memoryTokens:600,localContext:'auto',localPrompt:'auto',contextPrice:0,learnerLanguage:'zh',readingEngine:'sudachi',reviewEngine:'machine',...cleanPreferences(readJSON(this.file('preferences.json')))};
  if(scope==='background')return this.uiObject('megulit-background',backgroundDefaults);
  if(scope==='panels'){
    const value=this.uiObject('megulit-menu-background',{...panelDefaults,surfaces:{menu:'image',log:'image',card:'image'}});value.panels={...value.panels};
    for(const panel of ['menu','log','card'])value.panels[panel]={...panelDefaults,...Object.fromEntries(Object.keys(panelDefaults).map(k=>[k,value[k]??panelDefaults[k]])),...value.panels[panel]};return value;
  }
  if(scope==='online')return {relayUrl:'',leaderboardEnabled:false,leaderboardName:'',leaderboardShareGames:false,...readJSON(path.join(this.folder,'online.json'))};
  if(scope==='library'){const library=libraryConfig??readJSON(this.file('library.json'));return {libraryOnly:library.libraryOnly===true,autoSeries:library.autoSeries!==false,sharedAdaptation:library.sharedAdaptation!==false,nsfw:library.nsfw===true,spoilerTags:library.spoilerTags===true,infoSource:require('./info-source.cjs').VALUES.includes(library.infoSource)?library.infoSource:'auto',sceneShots:library.sceneShots!==false,runtimeHarvest:library.runtimeHarvest!==false,probeUpload:library.probeUpload!==false,coldTest:library.coldTest!==false,coldTestShots:library.coldTestShots!==false,adapterContrib:require('./adapter-contrib.cjs').enabled(this.root),steamPath:library.steamPath||'',folders:(library.folders||[]).join('\n')};}
  throw Error('SETTINGS_SCOPE_INVALID');
 }
 /* 2026-12-12 (owner: 「白占一整行而且用起来非常难受 那么多游戏要这样找啊」, a game listed as 「90d4614fa0c2」): every game's own settings
    carry a name, the library games they belong to and the settings they hold. The name was the first 12 hex digits of the key whenever the
    entry had none (services/shared-adaptation.cjs writes name ''); now library title → seed / program name → folder, never the key.
    games: the library's {id,title,executable}; playing: the key of the game being played. */
 profileList(entries,games=[],playing=''){
  const autoProfile=require('../core/auto-profile.cjs'),gameKeys={},byKey=new Map();
  for(const game of games){const key=game?.executable?autoProfile.exeKeySync(this.root,game.executable):'';if(!key)continue;gameKeys[game.id]=key;if(!byKey.has(key))byKey.set(key,game);}
  /* a setting is the game's own when its value differs from the global one: the page saves its whole form, so a game edited once holds
     every field, most of them equal to the global ones */
  const global=this.globalScoped(),same=(a,b)=>String(a??'').toLowerCase()===String(b??'').toLowerCase();
  const profiles=Object.entries(entries).filter(([key])=>/^[a-f0-9]{64}$/.test(key)).map(([key,entry])=>{const game=byKey.get(key),prefs=profileTools.normalize(entry)?.prefs||{};
   return {id:key,name:profileName(this.root,key,entry,game),gameId:game?.id||'',savedAt:entry?.savedAt||0,overrides:[...Object.keys(prefs).filter(k=>k!=='hookHide'&&Object.hasOwn(global,k)&&!same(prefs[k],global[k])),...(originals.shown(entry,global)!==originals.globally(global)?['hookHide']:[])]};});
  return {profiles,gameKeys,playing:/^[a-f0-9]{64}$/.test(playing)?playing:'',scopeGlobal:global};
 }
 /* the global value of every setting a game can hold of its own */
 globalScoped(){const out={};for(const scope of gameScopes){const source=this.read(scope);for(const field of fields.filter(f=>f.scope===scope&&!f.globalOnly))out[field.key]=field.key==='lineHeight'?source.lineHeight:getPath(source,field.key);}return out;}
 /* the picker's actions on one game's own settings: create (a library game without any yet), revert (some settings back to the global
    ones), copyGlobal (the global values written in as the game's own) and clear (all of its own settings dropped) */
 async profileAction({action,profile='',gameId='',keys=[],game=null}={}){
  const file=this.file('game-style-profiles.json'),document=readJSON(file);document.entries=document.entries&&typeof document.entries==='object'?document.entries:{};
  if(action==='create'){if(!game?.executable)throw Error('SETTINGS_PROFILE_INVALID');const key=await require('../core/auto-profile.cjs').exeKey(this.root,game.executable);if(!/^[a-f0-9]{64}$/.test(key))throw Error('SETTINGS_PROFILE_INVALID');
   if(!document.entries[key]){document.entries[key]={name:String(game.title||'').slice(0,240),prefs:{},sizes:1,savedAt:0,textSavedAt:0,positionSavedAt:0};document.version=3;atomic(file,document);}return {profile:key};}
  const entry=document.entries[profile];if(!/^[a-f0-9]{64}$/.test(profile)||!entry)throw Error('SETTINGS_PROFILE_INVALID');
  const prefs={...(profileTools.normalize(entry)?.prefs||{})};
  if(action==='clear'||action==='revert'&&Array.isArray(keys)&&keys.includes('hookHide'))delete entry.originalShown;
  if(action==='revert'){for(const key of Array.isArray(keys)?keys:[]){delete prefs[key];if(key==='lineHeight')delete prefs.lineHeightMode;}if(!profileTools.sizeKeys.some(key=>key in prefs))delete prefs.sizeSource;}
  else if(action==='clear'){for(const key of Object.keys(prefs))delete prefs[key];}
  else if(action==='copyGlobal'){for(const[key,value]of Object.entries(this.globalScoped()))if(value!==undefined)prefs[key]=value;prefs.lineHeightMode=this.read('text').lineHeightMode;}
  else throw Error('SETTINGS_PROFILE_INVALID');
  const now=Date.now();document.entries[profile]={...entry,prefs,sizes:1,savedAt:now};document.version=3;atomic(file,document);return {profile};
 }
 get(profile='',{games=[],playing=''}={}){
  if(profile&&!/^[a-f0-9]{64}$/.test(profile))throw Error('SETTINGS_PROFILE_INVALID');
  const macHost=process.platform==='darwin';
  const availableFields=fields.filter(field=>(!profile||!field.globalOnly)&&(!macHost||!['ankiHidden','ankiAutoClose','ankiVoiceIsolate','aivisGpu'].includes(field.key)));
  let lineHeightMode;
  const values={};for(const group of groups){const source=this.read(group.id,profile);if(group.id==='text')lineHeightMode=source.lineHeightMode;values[group.id]={};for(const field of availableFields.filter(f=>f.scope===group.id))values[group.id][field.key]=field.key==='lineHeight'?source.lineHeight:getPath(source,field.key)??(field.type==='boolean'?false:field.type==='number'?field.min??0:'');}
  const entries=readJSON(this.file('game-style-profiles.json')).entries||{};
  if(profile&&!entries[profile])throw Error('SETTINGS_PROFILE_INVALID');
  const {resolveOptions}=require('../core/providers.cjs'),{ENGINES}=require('../core/engines.cjs'),translationProfiles=readJSON(this.file('translation-profiles.json'));
  const providers={};for(const option of fields.find(field=>field.scope==='translation'&&field.key==='provider').options){const provider=option.value,base=resolveOptions({provider});providers[provider]={models:require('../core/engines.cjs').modelsFor(provider),defaultBaseUrl:base.baseUrl||'',defaultModel:base.model||'',baseUrl:base.baseUrl||'',model:base.model||(provider==='gpt'?'gpt-4.1-mini':''),editable:provider==='gpt'||ENGINES[provider]?.editable===true,keyless:provider==='google'||ENGINES[provider]?.keyless===true,context:require('../core/providers.cjs').sendsContext(provider),memory:require('../core/providers.cjs').sendsMemory(provider),local:require('../core/providers.cjs').localEngine(provider,base.baseUrl),billing:require('../core/providers.cjs').billing(provider),runtime:ENGINES[provider]?.runtime||null,...translationProfiles[provider]};}
  return {...(macHost?{macHost:true}:{}),groups,fields:availableFields,values,lineHeightMode,readerLayout:require('../core/profiles/defaults.cjs').layout,providers,profile,...this.profileList(entries,games,playing),hasSavedKeys:fs.existsSync(this.file('secrets.dpapi')),contextLocalTokens:require('../core/context-budget.cjs').LOCAL_TOKENS,contextMeter:require('../core/usage-meter.cjs').forSettings(this.folder)};
 }
 /* Issues 119 / 800: a text size changed in Settings reaches the running work too; it stops holding sizes of its own and follows
    Settings from now on (copying the sizes in kept them frozen in that work after the next change). */
 releaseSizes(profile,keys=profileTools.sizeKeys){const file=this.file('game-style-profiles.json'),document=readJSON(file),entry=document.entries?.[profile];if(!entry?.prefs)return false;
  /* an old entry is read as one first: its copied 34 / 30 go together, the size not changed here is not left behind as the work's own */
  const prefs={...profileTools.normalize(entry).prefs};let hit=false;for(const key of keys)if(key in prefs){delete prefs[key];hit=true;}
  if(!profileTools.sizeKeys.some(key=>key in prefs)&&'sizeSource' in prefs){delete prefs.sizeSource;hit=true;}
  if(!hit&&entry.sizes===1)return false;document.entries[profile]={...entry,prefs,sizes:1};atomic(file,document);return true;}
 save({scope,values,profile='',appendFolders=false}){
  if(!groups.some(group=>group.id===scope))throw Error('SETTINGS_SCOPE_INVALID');
  if(profile&&(!/^[a-f0-9]{64}$/.test(profile)||!readJSON(this.file('game-style-profiles.json')).entries?.[profile]))throw Error('SETTINGS_PROFILE_INVALID');
  if(!values||typeof values!=='object'||Array.isArray(values))throw Error('SETTINGS_INVALID_VALUE');
  const library=scope==='library'?libraryForSave(this.file('library.json')):undefined;
  const current=this.read(scope,profile,library),next=structuredClone(current),allowed=new Map(fields.filter(f=>f.scope===scope).map(field=>[field.key,field]));
  for(const[key,input]of Object.entries(values||{})){
    // The pitch shown by the form can equal the old numeric offset but mean a different distance.
    if(scope==='text'&&key==='lineHeightMode'&&input==='pitch'&&Number.isFinite(values.lineHeight))continue;
    const field=allowed.get(key);if(!field||profile&&field.globalOnly)throw Error('SETTINGS_FIELD_INVALID');let value=input;
    if(field.readOnly&&value!==getPath(current,key))throw Error('SETTINGS_READ_ONLY');
    if(field.type==='boolean'){if(typeof value!=='boolean')throw Error('SETTINGS_INVALID_VALUE');}
    else if(field.type==='number'){if(key==='lineHeight'&&value===null){setPath(next,key,null);continue;}value=Number(value);if(!Number.isFinite(value))throw Error('SETTINGS_INVALID_VALUE');value=Math.max(field.min??-Infinity,Math.min(field.max??Infinity,value));if((field.step??1)===1)value=Math.round(value);}
    else if(field.type==='select'){if(!field.options.some(option=>option.value===value)&&!(key.endsWith('Font')&&/^game:[0-9a-f]{10}$/.test(value)))throw Error('SETTINGS_INVALID_VALUE');}
    else if(field.type==='color'){if(value!==''&&!/^#[0-9a-f]{3,8}$/i.test(value))throw Error('SETTINGS_INVALID_VALUE');}
    else{if(typeof value!=='string'||value.length>12000||(/key|password|token|secret/i.test(key)))throw Error('SETTINGS_INVALID_VALUE');}
    if(/(?:Url|baseUrl)$/.test(key)&&value){let url;try{url=new URL(value);}catch{throw Error('SETTINGS_INVALID_URL');}if(url.username||url.password||url.search||url.hash||!['http:','https:'].includes(url.protocol))throw Error('SETTINGS_INVALID_URL');if((scope==='anki'||scope==='speech')&&!['127.0.0.1','localhost','[::1]'].includes(url.hostname))throw Error('SETTINGS_INVALID_URL');}
    setPath(next,key,value);
  }
  if(scope==='dictionary'&&Object.hasOwn(values,'contextProvider')&&values.contextProvider!==current.contextProvider)next.contextProviderPicked=true; /* a context source changed on purpose (#1117, Codex #1176) */
  const written=Object.keys(values||{});
  if(scope==='text'&&['translationBlur','translationBlurRadius'].some(key=>written.includes(key)&&next[key]!==current[key])){
    next.legacyTranslationBlur=false;written.push('legacyTranslationBlur');
  }
  if(scope==='text'&&written.includes('lineHeight')){
    // Older callers also send unedited values, without a mode.
    const edited=values.lineHeightMode==='pitch'||next.lineHeight!==current.lineHeight;
    next.lineHeightMode=next.lineHeight==null?'offset':edited?'pitch':current.lineHeightMode;
    if(!written.includes('lineHeightMode'))written.push('lineHeightMode');
  }
  if(scope==='text'&&written.some(k=>['japaneseSize','translationSize','englishSize'].includes(k))){next.sizeSource='user';written.push('sizeSource');}
  /* a text colour changed here is the user's (game-style.js colorSource): every line keeps it over the game's colour. The page saves the
     whole text form, so only a value that differs from the stored one counts (a read colour shown as the unread one is the same as '') */
  if(scope==='text'){const colour=(v,k)=>{const x=String(v??'').toLowerCase();return k==='readTextColor'&&x===String(current.textColor??'').toLowerCase()?'':x;};
   if(written.some(k=>/^(?:textColor|readTextColor|(?:read)?[tT]extGradient(?:Top|Bottom|Start)?)$/.test(k)&&colour(values[k],k)!==colour(current[k],k))){next.colorSource='user';written.push('colorSource');}}
  if(gameScopes.has(scope)){
    /* a gap or ruby height typed here never takes the one-time spacing move */if(written.some(k=>k==='gap'||k==='rubyOffsetY'))next.spacingDefaults=1;
    const cleaned=gameStyle.clean(next);
    if(profile){
      if(!/^[a-f0-9]{64}$/.test(profile))throw Error('SETTINGS_PROFILE_INVALID');
      const document=readJSON(this.file('game-style-profiles.json'));const entry=document.entries?.[profile];if(!entry)throw Error('SETTINGS_PROFILE_INVALID');
      const work=require('../core/text-defaults.cjs').workBase(this.folder),own=profileTools.normalize(entry)?.prefs||{},saved=profileTools.ownSizes({...own,...Object.fromEntries(written.map(key=>[key,cleaned[key]]))},work,own);const now=Date.now();
      const kept=written.includes('hookHide')&&next.hookHide!==current.hookHide?originals.choose(entry,!next.hookHide,this.read('embedding')):entry;
      document.entries[profile]={...kept,prefs:saved,sizes:1,savedAt:now,textSavedAt:scope==='position'?entry.textSavedAt:now,positionSavedAt:scope==='position'?now:entry.positionSavedAt,history:[{id:String(now),savedAt:now,prefs:saved,positionMap:entry.positionMap||null},...(entry.history||[])].slice(0,7)};document.version=3;atomic(this.file('game-style-profiles.json'),document);
    }else if(scope==='text'){
      const presets=require('../core/text-defaults.cjs'),keys=written,style=Object.fromEntries(keys.filter(presets.isTextKey).map(k=>[k,cleaned[k]])),rest=Object.fromEntries(keys.filter(k=>!presets.isTextKey(k)).map(k=>[k,cleaned[k]]));
      if(Object.keys(style).length)presets.write(this.folder,style);if(Object.keys(rest).length)atomic(this.file('gal-preferences.json'),{...readJSON(this.file('gal-preferences.json')),...rest});
    }else atomic(this.file('gal-preferences.json'),{...readJSON(this.file('gal-preferences.json')),...cleaned});
  }else if(nativeScopes.has(scope))atomic(this.file('native-preferences.json'),{...readJSON(this.file('native-preferences.json')),...next});
  else if(v4Scopes.has(scope))atomic(this.file('v4-preferences.json'),{...readJSON(this.file('v4-preferences.json')),...cleanV4(next)});
  else if(['translation','dictionary'].includes(scope)){
    const previous=readJSON(this.file('preferences.json')),cleaned=cleanPreferences(next);
    // The initial Google row is a display default. Saving a dictionary or
    // an unrelated toggle is not a choice to upload missing dialogue.
    if(!previous.provider&&(scope!=='translation'||!Object.hasOwn(values,'provider')))delete cleaned.provider;
    this.persistPreferences(cleaned,scope==='translation',Object.hasOwn(values,'provider'));
  }
  else if(scope==='background'||scope==='panels'){
    const ui=this.ui(),name=scope==='background'?'background':'menu-background',text=JSON.stringify(next);
    ui['megulit-'+name]=text;
    require('./ui-state-keys.cjs').syncUiAliases(ui,name,text);
    atomic(path.join(this.root,'data','ui-state.json'),ui);
  }else if(scope==='online'){
    /* E377: nickname through the leaderboard filter, relay address https (http only for localhost) */
    if(Object.hasOwn(values,'leaderboardName')&&next.leaderboardName!==''){const checked=require('./leaderboard.cjs').cleanName(next.leaderboardName);if(!checked.ok)throw Error('LEADERBOARD_'+checked.error);next.leaderboardName=checked.name;}
    if(Object.hasOwn(values,'relayUrl')&&next.relayUrl!==''){const base=require('./relay-config.cjs').normalizeBase(next.relayUrl);if(!base)throw Error('SETTINGS_INVALID_URL');next.relayUrl=base;}
    const file=path.join(this.folder,'online.json');atomic(file,{...readJSON(file),relayUrl:next.relayUrl,leaderboardEnabled:next.leaderboardEnabled,leaderboardName:next.leaderboardName,leaderboardShareGames:next.leaderboardShareGames});
  }else if(scope==='library'){
    let folders=next.folders.split(/[\r\n;]+/).map(v=>v.trim()).filter(Boolean);
    if(appendFolders){
     folders=[...new Set([...(library.folders||[]),...folders])];
     next.steamPath=current.steamPath||next.steamPath;
    }
    atomic(this.file('library.json'),{...library,libraryOnly:next.libraryOnly===true,steamPath:next.steamPath,folders,autoSeries:next.autoSeries,sharedAdaptation:next.sharedAdaptation!==false,nsfw:next.nsfw===true,spoilerTags:next.spoilerTags===true,infoSource:require('./info-source.cjs').VALUES.includes(next.infoSource)?next.infoSource:'auto',sceneShots:next.sceneShots!==false,runtimeHarvest:next.runtimeHarvest!==false,probeUpload:next.probeUpload!==false,coldTest:next.coldTest!==false,coldTestShots:next.coldTestShots!==false});
  }
  /* the contribution switch is the player's decision: written only when it was changed here (an untouched switch must not decide for them) */
  if(scope==='library'&&Object.hasOwn(values,'adapterContrib')&&(c=>c.decided||(next.adapterContrib===true)!==c.enabled)(require('./adapter-contrib.cjs').consentState(this.root)))require('./adapter-contrib.cjs').setConsent(this.root,next.adapterContrib===true,{source:'settings'});
  return this.get(profile);
 }
 persistPreferences(cleaned,translation,explicit){
  const file=this.file('preferences.json');
  atomic(file,{...readJSON(file),...cleaned});
  if(!translation||!cleaned.provider)return;
  const profiles=readJSON(this.file('translation-profiles.json'));
  if(cleaned.provider==='google'&&!explicit&&!Object.hasOwn(profiles,'google'))return;
  profiles[cleaned.provider]=Object.fromEntries(['baseUrl','model','region','deeplTier'].filter(key=>Object.hasOwn(cleaned,key)).map(key=>[key,cleaned[key]]));
  atomic(this.file('translation-profiles.json'),profiles);
 }
 translationSnapshot(){
  return ['preferences.json','translation-profiles.json'].map(name=>{
   const file=this.file(name);
   if(!fs.existsSync(file))return null;
   libraryForSave(file);
   return fs.readFileSync(file,'utf8');
  });
 }
 commitTranslation(snapshot,values){
  this.withTranslationRollback(snapshot,()=>this.save({scope:'translation',values}));
 }
 withTranslationRollback(snapshot,save){
  // Trial and download may take minutes. Do not overwrite a newer settings
  // change, and restore both existing files if a later write fails.
  if(!this.translationSnapshot().every((text,i)=>text===snapshot[i]))throw Error('MODEL_SETTINGS_CHANGED');
  try{save();}
  catch(error){
   for(const [i,name] of ['preferences.json','translation-profiles.json'].entries()){
    const file=this.file(name),text=snapshot[i];
    if(text==null){if(fs.existsSync(file))fs.unlinkSync(file);continue;}
    if(fs.existsSync(file)&&fs.readFileSync(file,'utf8')===text)continue;
    const tmp=file+'.'+require('node:crypto').randomUUID()+'.tmp';
    fs.writeFileSync(tmp,text,{flag:'wx'});fs.renameSync(tmp,file);
   }
   throw error;
  }
 }
 saveKey({provider,baseUrl,apiKey}){
  if(typeof apiKey!=='string'||!apiKey.trim()||apiKey.length>10000||/[\r\n]/.test(apiKey))throw Error('SETTINGS_INVALID_KEY');
  const {resolveOptions}=require('../core/providers.cjs');const options=resolveOptions({provider,baseUrl});
  const {SecretStore}=require('../core/secrets.cjs');
  const store=new SecretStore(this.folder,undefined,path.join(this.root,'native','KeyVault.exe'));store.set(options.baseUrl,apiKey);return {saved:true};
 }
}
module.exports={Settings,fields,groups,gameScopes,nativeDefaults,profileName};
