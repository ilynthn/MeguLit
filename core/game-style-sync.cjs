// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process'),{createInterface}=require('node:readline');
// Publish the current visible line; a short line retains the existing wrap width in the reader.
const NEEDED=1;
/* 2026-11-19 (user, 千恋＊万花: "点校准之后 alt+t 闪闪闪的"): each calibration sample read the screen and hid the subtitle and
   the Alt+T menu for it; a new line reset the per-line attempts, so while the game's own original never showed (the game
   draws Japanese, but its line stayed hidden during the calibration) every line hid them up to three times until the
   deadline. A session ends as unmatched
   after this many misses in all, whatever the lines. */
const SESSION_MISSES=4;
const profileTools=require('./game-profile.js'),gameStyle=require('./game-style.js'),islandSource=require('./island-source.js'),speakerColors=require('../web/reader/modules/speaker-colors.js');
const median=values=>{const a=values.filter(Number.isFinite).sort((x,y)=>x-y);return a.length?a[Math.floor(a.length/2)]:undefined;};
// Several measured lines -> one result: medians for size-like values, the union of the measured text for position.
function combine(samples){
 const valid=samples.filter(s=>s&&s.style&&Number.isFinite(s.width)&&s.width>0);if(!valid.length)return null;
 const n=k=>valid.map(s=>Number(s[k])),st=k=>valid.map(s=>Number(s.style[k]));
 const width=median(n('width')),height=median(n('height'));
 const x=Math.min(...st('x').filter(Number.isFinite)),y=Math.min(...st('y').filter(Number.isFinite));
 const right=Math.max(...valid.map(s=>Number(s.style.x)+Number(s.style.width)).filter(Number.isFinite));
 const bottom=Math.max(...valid.map(s=>Number(s.style.y)+Number(s.style.height||0)).filter(Number.isFinite));
 // Colours differ slightly from line to line (anti-aliasing, background): the per-channel median, not an exact match.
 // Many games draw already-read lines in another colour (ISLAND: unread white, read blue). Never average the two:
 // samples are split by whether ToMe had shown that line before, and each group gets its own median.
 // E282 (user: 爱上火车 turned pure black after a manual calibration): the read colour came out #030304, the outline
 // under white text. Games tint read lines (ISLAND: white -> blue); they never turn white text black or black text
 // white, so a read colour on the far side of the brightness scale is a mis-measure and is dropped.
 const luma=hex=>{const m=/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex||'');return m?(.2126*parseInt(m[1],16)+.7152*parseInt(m[2],16)+.0722*parseInt(m[3],16))/255:null;};
 const inverted=(a,b)=>{const x=luma(a),y=luma(b);return x!==null&&y!==null&&Math.abs(x-y)>.6;};
 const colour=list=>{const rgb=list.map(s=>/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(s.style.textColor||'')).filter(Boolean).map(m=>m.slice(1).map(v=>parseInt(v,16)));return rgb.length?'#'+[0,1,2].map(i=>Math.round(median(rgb.map(c=>c[i]))).toString(16).padStart(2,'0')).join(''):undefined;};
 const unread=valid.filter(s=>s.read!==true),read=valid.filter(s=>s.read===true),textColor=colour(unread.length?unread:valid),readTextColor=read.length&&unread.length?colour(read):undefined;
 const style={x,y,width:Math.min(100-x,right-x),textHeight:Number.isFinite(bottom)?bottom-y:undefined,japaneseSize:median(st('japaneseSize')),japaneseSpacingPx:median(st('japaneseSpacingPx')),lineHeight:median(st('lineHeight')),paddingX:0,paddingY:0,autoScale:true};
 const palette=(list,prefix)=>{if(!list.length)return;const gradients=list.filter(s=>s.style.textGradient===true&&/^#[0-9a-f]{6}$/i.test(s.style.textGradientTop||'')&&/^#[0-9a-f]{6}$/i.test(s.style.textGradientBottom||''));
   if(gradients.length>=Math.ceil(list.length*.6)){style[prefix+'Gradient']=true;for(const side of ['Top','Bottom'])style[prefix+'Gradient'+side]=colour(gradients.map(s=>({style:{textColor:s.style['textGradient'+side]}})));}
   else style[prefix+'Gradient']=false;};
 if(textColor)style.textColor=textColor;if(readTextColor)style.readTextColor=readTextColor;
 /* the outline the glyphs were drawn with and what they stand on, measured with the fill: a majority for the outline (a shadow shows on some lines only), any sample for the background */
 {const group=unread.length?unread:valid,having=k=>group.filter(s=>/^#[0-9a-f]{6}$/i.test(s.style[k]||'')).map(s=>({style:{textColor:s.style[k]}})),edges=having('textEdgeColor'),backs=having('textBackColor');if(edges.length&&edges.length>=Math.ceil(group.length*.6))style.textEdgeColor=colour(edges);if(backs.length)style.textBackColor=colour(backs);}
 /* E550 the measured colour also belongs to the kind of line it was measured on (speech in 「」 / narration): games like
    ファタモルガーナの館 draw narration grey and speech white, and the reader paints later lines of each kind with their own colour. */
 {const kinds=[...new Set((unread.length?unread:valid).map(s=>s.lineKind))];if(textColor&&kinds.length===1&&['speech','narration'].includes(kinds[0]))style[kinds[0]+'TextColor']=textColor;}
 palette(unread,'text');palette(read,'readText');
 if(!unread.length&&read.length){style.readTextColor=textColor;delete style.textColor;}
 if(style.textColor&&style.readTextColor&&inverted(style.textColor,style.readTextColor)){style.readTextColor='';style.readTextGradient=false;}

 return {valid:true,method:'visual-measurement',samples:valid.length,width,height,inkHeight:median(n('inkHeight')),advance:median(n('advance')),lineStep:median(n('lineStep').filter(v=>v>0)),wrapWidth:Math.max(0,...n('wrapWidth').filter(Number.isFinite)),inkLeft:Math.min(...n('inkLeft').filter(Number.isFinite)),inkTop:Math.min(...n('inkTop').filter(Number.isFinite)),rows:Math.max(...n('rows').filter(Number.isFinite)),positionSamples:valid.filter(s=>Number.isSafeInteger(s.sourceToken)).map(s=>({token:s.sourceToken,inkLeft:s.inkLeft,inkTop:s.inkTop,textWidth:Number(s.style.width)*s.width/100})),style};
}
const originals=require('./original-shown.cjs');
class GameStyleSync{
 constructor(layout,emit,spawnHelper=spawn){this.layout=layout;this.emit=emit;this.spawn=spawnHelper;this.seq=0;this.source='';this.enabled=true;this.lastAt=0;this.generation=0;this.samples=[];this.profiles={};
  // Settings the user confirmed for a game (keyed by the game executable's hash), applied at every launch.
  /* 影视按作品存样式用同一套，另放几个文件（services/library-reader.cjs），不和游戏混在一起；通用设置还是那一份 */
  const own=layout.styles||'game';
  this.profileFile=layout.config?path.join(layout.config,own+'-style-profiles.json'):null;
  this.reloadProfiles();
  // How engine draw-hook coordinates map to the screen for each game (text-position.js), from a position sync.
  /* 2026-11-28 per-speaker colours (web/reader/modules/speaker-colors.js): which colour the game drew each speaker with and the user's own
     colour for them, per work, keyed like the profiles. A file of its own: a work with only a speaker table keeps the new-work defaults. */
  this.speakerFile=layout.config?path.join(layout.config,own==='game'?'speaker-colors.json':own+'-speaker-colors.json'):null;this.speakers={};try{const v=JSON.parse(fs.readFileSync(this.speakerFile,'utf8'));if(v&&v.version===1&&v.entries&&typeof v.entries==='object')for(const [k,e]of Object.entries(v.entries))if(/^[a-f0-9]{64}$/.test(k))this.speakers[k]={name:String(e?.name||'').slice(0,180),table:speakerColors.normalize(e?.table)};}catch{}
  this.mapFile=layout.config?path.join(layout.config,own+'-position-maps.json'):null;this.maps={};try{const v=JSON.parse(fs.readFileSync(this.mapFile,'utf8'));if(v&&v.version===1&&v.entries&&typeof v.entries==='object')this.maps=v.entries;}catch{}for(const [key,entry]of Object.entries(this.profiles))if(Object.hasOwn(entry,'positionMap')){const m=profileTools.map(entry.positionMap);if(m)this.maps[key]=m;else if(m===null)delete this.maps[key];}}
 /* The file is read again when someone else wrote it (Settings → 重置所有设置, a game's style edited in Settings): every
    save writes all entries from this.profiles, so a copy from the reader's start put the reset or edited styles back. */
 reloadProfiles(){if(!this.profileFile)return;try{const v=JSON.parse(fs.readFileSync(this.profileFile,'utf8'));if(v&&[1,2,3].includes(v.version)&&v.entries&&typeof v.entries==='object')this.profiles=Object.fromEntries(Object.entries(v.entries).map(([k,e])=>[k.toLowerCase(),profileTools.normalize(e)]).filter(([k,e])=>/^[a-f0-9]{64}$/.test(k)&&e));}catch{}}
 /* 2026-12-31 the work is called what its library card says; the window's caption stands in for a program that is not in the library. A BGI game that opens on its serial number box has the engine's name there (Ethornell - BURIKO General Interpreter) */
 get gameName(){return this.workName||this.windowName||'';}
 setWorkName(name){this.workName=String(name||'').trim().slice(0,180);}
 get profile(){return this.profileKey?this.profiles[this.profileKey]||null:null;}
 configure(p,s){const identity=String(s.gameProcessId||'')+'|'+String(s.gameStarted||'');
  if(identity!==this.identity||s.gameHwnd!==this.s?.gameHwnd||!s.bound||p.autoGameStyle===false||this.p?.hookHide===false&&p.hookHide===true)this.endWindowCapture();
  if(identity!==this.identity){this.identity=identity;this.textBackground=null;this.lineBackground=null;this.generation++;this.source='';this.latest=null;/* 2026-12-03 a work's profile is announced once per game process. The bridge's gameClosed clears the process and leaves the closed game's executable hash in the state: taken for a new launch, the closed game was announced again, and the reader showed its 新游戏提示 when the next game was started */if(Number(s.gameProcessId)>0)this.profileKey=null;this.samples=[];this.lastAt=0;this.calibrating=false;clearTimeout(this.timer);}this.p=p;this.s=s;
  const key=/^[a-f0-9]{64}$/i.test(String(s.gameStyleKey||''))?String(s.gameStyleKey).toLowerCase():null;
  this.windowName=String(s.gameTitle||s.processName||p.gameProcess||'').trim().slice(0,180);
  if(key&&key!==this.profileKey){this.profileKey=key;const entry=this.profile;if(entry?.textSavedAt||entry?.positionSavedAt)this.latest={profile:true};this.status('profile',{gameStyleProfile:entry?.prefs||{},gameStyleEffectivePrefs:this.effective(entry),gameStylePositionMap:this.maps[key]||null});}
  this.enabled=p.autoGameStyle!==false;if(!this.enabled&&!this.calibrating){clearTimeout(this.timer);this.generation++;}}
 /* 2026-12-03 gameStyleIdentity names the game process a status belongs to. Without a game process it is empty: the pair of an empty state ("|", and "0|" after the game closed) was sent as if it named one, and the reader page, asking for the profile when it starts, counted a game launch with no game and began the 新手引导 before the game's 新游戏提示 came up */
 snapshot(){const e=this.profile;return {gameStyleIdentity:Number(this.s?.gameProcessId)>0?this.identity||'':'',gameStyleKey:this.profileKey,gameStyleGameName:this.gameName||e?.name||'',gameStyleTextSavedAt:e?.textSavedAt||0,gameStylePositionSavedAt:e?.positionSavedAt||0,gameStyleSavedAt:e?.savedAt||0,gameStyleHistory:(e?.history||[]).slice(0,7),gameStyleSpeakers:this.speakerTable()};}
 // Calibration import lists: other saved works on this PC, names and save times only. importFrom reads one group
 // (text appearance, or position/wrap with its coordinate map) of a source work; it never writes the source.
 savedWorks(){return Object.entries(this.profiles||{}).filter(([key,e])=>key!==this.profileKey&&e&&e.prefs).map(([key,e])=>({key,name:String(e.name||key).slice(0,120),textSavedAt:e.textSavedAt||0,positionSavedAt:e.positionSavedAt||0})).sort((a,b)=>Math.max(b.textSavedAt,b.positionSavedAt)-Math.max(a.textSavedAt,a.positionSavedAt)).slice(0,200);}
 importFrom(key,part){const e=this.profiles?.[key];if(!e||!e.prefs||key===this.profileKey||!['text','position'].includes(part))return null;return {prefs:profileTools.pick({...profileTools.pick(this.base(),part),...e.prefs},part),map:part==='position'?(this.maps?.[key]||null):undefined};}
 // Built-in defaults, then the user's global text preset from the home settings (E215); a work's saved prefs go on top.
 /* 2026-11-19 (user, 素晴らしき日々: 「默认的位置贼偏」): a work with no saved settings at all, before any engine place is known,
    starts where this user's other works keep their text: the median box of the saved positions (3 or more), else 20 / 76 /
    width 60 (the built-in 4 / 70 / 92 sat far from most dialogue boxes). A work with its own settings never changes. */
 newWorkPosition(){const saved=Object.entries(this.profiles||{}).filter(([key,e])=>key!==this.profileKey&&e?.positionSavedAt&&['x','y','width'].every(k=>Number.isFinite(Number(e.prefs?.[k])))).map(([,e])=>e.prefs);
  const pos=saved.length>=3?{x:median(saved.map(p=>Number(p.x))),y:median(saved.map(p=>Number(p.y))),width:median(saved.map(p=>Number(p.width)))}:{x:20,y:76,width:60};
  pos.x=Math.max(0,Math.min(95,pos.x));pos.y=Math.max(0,Math.min(95,pos.y));pos.width=Math.max(20,Math.min(100-pos.x,pos.width));pos.height=Math.max(5,Math.min(Number(gameStyle.defaults.height)||27,100-pos.y));return pos;}
 effective(entry){const positioned=entry?.prefs&&(entry.savedAt||Object.keys(entry.prefs).length&&!profileTools.capsuleOnly(entry));
  return {...this.base(),...(positioned?{}:this.newWorkPosition()),...entry?.prefs,hookHide:!originals.shown(entry,this.globalPrefs())};}
 base(){return this.profileFile?require('./text-defaults.cjs').workBase(path.dirname(this.profileFile)):profileTools.pick(gameStyle.defaults,'base');}
 replay(){this.status('profile',{gameStyleProfile:this.profile?.prefs||{},gameStyleEffectivePrefs:this.effective(this.profile),gameStylePositionMap:this.positionMap()});}
 // Measuring only runs during a calibration (the original is shown for it); between calibrations nothing is scanned.
 observe(source,read,engine='',line={}){this.sourceEngine=engine;if(!source?.trim())return;
  const speaker=line.hookSpeaker||line.hookColorSpeaker;
  const span=line.hookSourceColors?.find(s=>s.end-s.start>=source.length*.7);
  this.inkColor=line.hookScriptColor||span?.color||this.speakerTable()?.seen?.[speaker]||'';
  if(source===this.source)return;this.source=source.slice(0,4000);this.sourceRead=read===true;this.generation++;this.waitNext=false;if(this.calibrating&&(this.sessionMisses||0)<SESSION_MISSES)this.request(true);}
 resize(width,height){const key=width+'x'+height;if(this.size&&this.size!==key){
  if(this.calibrating){this.generation++;this.request(true);}
  else if(this.windowCapture&&this.source)this.lineStyle(this.source,true,false);
 }this.size=key;}
 request(force=false){if(!this.calibrating&&!force||!this.s?.bound)return;if(!this.source){this.status('waitingSource');return;}if(this.waitNext&&this.calibrating){this.status('advance');return;}clearTimeout(this.timer);this.force=force;
  if(this.calibrating&&this.automatic===false&&!this.sampleAttempts){this.sample();return;}
  const calibration=this.calibrating;this.timer=setTimeout(()=>{if(calibration&&!this.calibrating)return;this.sample();},Math.max(force&&!this.calibrating?0:(this.retryDelayMs??450),this.lastAt+(this.retryGapMs??1200)-Date.now()));this.timer.unref?.();}
 status(state,extra={}){const count=this.samples.length,needed=NEEDED;this.emit({type:'gameStyleStatus',gameStyleState:state,gameStyleSamples:count,gameStyleNeeded:needed,...this.snapshot(),gameStylePurpose:this.purpose||'all',gameStyleAutomatic:this.automatic===true,gameStyleOwner:this.owner||'',gameStyleCalibrationSerial:this.calibrationSerial||0,...extra});}
 begin(purpose='all'){
  this.endWindowCapture();
  clearTimeout(this.timer);clearTimeout(this.captureTimer);clearTimeout(this.timeout);this.pending=null;
  this.purpose=['position','text'].includes(purpose)?purpose:'all';this.calibrationSerial=(this.calibrationSerial||0)+1;this.attemptGeneration=null;this.sampleAttempts=0;this.sessionMisses=0;this.screenUsed=false;this.screenNext=false;this.samples=[];this.calibrating=true;this.status('sampling',{gameStyleSamples:0,gameStyleNeeded:NEEDED});}
 // Ends a calibration with what was measured so far; false when nothing was.
 publish(){const result=combine(this.samples);this.samples=[];if(!result)return false;{this.textBackground=result.style.textBackColor||null;this.onInlineBackground?.();const lost=combine.lostInBackground(result.style);if(lost){this.rejected={at:Date.now(),textColor:result.style.textColor,background:lost};for(const k of ['textColor','speechTextColor','narrationTextColor','readTextColor','textEdgeColor'])delete result.style[k];result.style.textGradient=false;result.colourRejected=true;}else{const outline=combine.outlineFor(result.style);if(outline)result.style.outlineColor=outline;}}if(!result.style.textColor&&result.style.readTextColor)result.style.textColor=this.p?.textColor||gameStyle.defaults.textColor;if(!result.style.readTextGradient&&combine.inverted(result.style.textColor,result.style.readTextColor))result.style.readTextColor='';this.latest=result;this.status('measured',{gameStyle:result,gameStyleConfirm:true,gameStyleSamples:result.samples,gameStyleNeeded:Math.max(NEEDED,result.samples)});return true;}
 saveProfile(prefs,kind='all',key=this.profileKey,map,saveId){
  if(!this.profileKey||key!==this.profileKey||!prefs||typeof prefs!=='object')return false;
  const previous=this.profile||{prefs:{},textSavedAt:0,positionSavedAt:0},clean=profileTools.ownSizes(profileTools.pick(prefs,kind),this.base(),previous.prefs),now=Math.max(Date.now(),(previous.savedAt||0)+1);
  // Dragging or folding the capsule outside Alt+T must not confirm a text measurement, create
  // a position map, or turn off the initial placement of an otherwise uncalibrated work.
  if(kind==='capsule'){
   const next={...previous,name:this.gameName||previous.name||'',prefs:{...previous.prefs,...clean}},entries={...this.profiles,[key]:next};
   if(!this.writeProfiles(entries)){this.status('saveFailed',{gameStyleSavedPart:kind,gameStyleSaveId:saveId});return false;}
   this.profiles=entries;this.status('saved',{gameStyleSavedPart:kind,gameStyleSaveId:saveId,gameStyleProfile:next.prefs});return true;
  }
  if(map!==undefined&&profileTools.map(map)===undefined){this.status('saveFailed',{gameStyleSavedPart:kind,gameStyleSaveId:saveId});return false;}
  const next={...previous,name:this.gameName||previous.name||'',prefs:{...previous.prefs,...clean},savedAt:now,sizes:1};if(kind!=='position')next.textSavedAt=now;if(kind!=='text')next.positionSavedAt=now;
  const currentMap=map===undefined?this.positionMap():profileTools.map(map);next.positionMap=currentMap||null;
  const oldHistory=(previous.history||[]).slice();if(!oldHistory.length&&previous.savedAt)oldHistory.push({id:String(previous.savedAt),savedAt:previous.savedAt,prefs:profileTools.pick({...this.base(),...previous.prefs}),positionMap:this.positionMap()});
  next.history=[{id:String(now),savedAt:now,prefs:profileTools.pick({...this.base(),...next.prefs}),positionMap:currentMap||null},...oldHistory].slice(0,7);
  const entries={...this.profiles,[key]:next};if(!this.writeProfiles(entries)){this.status('saveFailed',{gameStyleSavedPart:kind,gameStyleSaveId:saveId});return false;}
  if(kind!=='text'&&map!==undefined&&!this.savePositionMap(map,key)){this.writeProfiles(this.profiles);this.status('saveFailed',{gameStyleSavedPart:kind,gameStyleSaveId:saveId});return false;}
  this.profiles=entries;if(next.textSavedAt||next.positionSavedAt)this.latest={profile:true};
  this.status('saved',{gameStyleSavedAt:now,gameStyleSavedPart:kind,gameStyleSaveId:saveId,gameStyleProfile:next.prefs,gameStyleEffectivePrefs:{...this.base(),...next.prefs},gameStylePositionMap:currentMap||null});return true;
 }
 /* 2026-12-31 (#2893): the player switched 隐藏游戏原文 off by hand in this work, so it starts with its original shown every time, until they
    switch it on again. A key of the entry, not one of its prefs: prefs.hookHide is a copy of whatever was on when the style was saved */
 globalPrefs(){return this.profileFile?originals.stored(path.dirname(this.profileFile)):{};}
 originalShown(key=this.profileKey){return originals.shown(key&&this.profiles[key],this.globalPrefs());}
 keepOriginal(shown,key=this.profileKey){
  if(!key)return false;this.reloadProfiles();if(this.profiles[key]?.originalShown===shown)return true;
  const entry=this.profiles[key]||{name:this.gameName||'',prefs:{},sizes:1,savedAt:0,textSavedAt:0,positionSavedAt:0};
  const entries={...this.profiles,[key]:originals.choose(entry,shown,this.globalPrefs())};
  if(!this.writeProfiles(entries))return false;this.profiles=entries;return true;
 }
 updateProfile(prefs){const entry=this.profile;if(!entry)return;const values={};for(const k of Object.keys(entry.prefs))if(prefs[k]!==undefined)values[k]=prefs[k];return this.saveProfile(values,'all');}
 positionMap(){return this.profileKey?this.maps[this.profileKey]||null:null;}
 speakerTable(){return this.profileKey?this.speakers[this.profileKey]?.table||speakerColors.normalize(null):null;}
 /* the reader learned a speaker's colour or the user changed one (分角色): written at once, the old file kept until the new one is whole */
 saveSpeakers(table,key=this.profileKey){if(!this.profileKey||key!==this.profileKey||!this.speakerFile)return false;const clean=speakerColors.normalize(table);
  const entries={...this.speakers,[key]:{name:this.gameName||this.speakers[key]?.name||'',table:clean}};
  try{fs.writeFileSync(this.speakerFile+'.tmp',JSON.stringify({version:1,entries},null,1));fs.renameSync(this.speakerFile+'.tmp',this.speakerFile);}catch{return false;}
  this.speakers=entries;this.status('speakers');return true;}
 savePositionMap(map,key=this.profileKey){if(!this.profileKey||key!==this.profileKey)return false;
  if(map!==null&&(!map||typeof map!=='object'||![map.s,map.bx,map.by,map.dx,map.dy,map.cw,map.ch].every(Number.isFinite)||map.s<=.1||map.s>=10||Math.abs(map.bx)>20000||Math.abs(map.by)>20000||Math.abs(map.dx)>20000||Math.abs(map.dy)>20000||map.cw<=0||map.ch<=0))return false;
  const clean={};if(map)for(const [k,v]of Object.entries(map))if(/^[a-zA-Z]{1,20}$/.test(k)&&(typeof v==='string'&&v.length<40||Number.isFinite(v)))clean[k]=v;
  const maps={...this.maps};if(map)maps[this.profileKey]={...clean,savedAt:Date.now()};else delete maps[this.profileKey];
  try{if(!this.mapFile)return false;fs.writeFileSync(this.mapFile+'.tmp',JSON.stringify({version:1,entries:maps},null,1));fs.renameSync(this.mapFile+'.tmp',this.mapFile);}catch{this.status('saveFailed',{gameStyleSavedPart:'position'});return false;}
  this.maps=maps;this.status('positionMap',{gameStylePositionMap:this.positionMap()});return true;
 }
 // Lines this game has already shown, kept across sessions by hash: the read/unread state for engines that report no
 // per-line colour. Repeated callbacks for the current line keep its first answer.
 readLine(text){const key=this.profileKey,file=this.profileFile&&path.join(path.dirname(this.profileFile),'game-read-lines.json');if(!key||!file||typeof text!=='string'||!text.trim())return null;
  /* E335 (user 2026-11-10, 女装山脈: new lines showed in the read colour): a line comes back several times (voice end, repaint, other text in between); the second time it was already in the set and turned "read". Lines first seen in this run stay unread for this run, and line breaks/spaces do not count. */
  const line=text.replace(/\s+/g,'');if(!line)return null;if(this.readCurrent?.key===key&&this.readCurrent.line===line)return this.readCurrent.seen;
  if(!this.readSets){this.readSets={};try{for(const [k,v]of Object.entries(JSON.parse(fs.readFileSync(file,'utf8')).entries||{}))if(Array.isArray(v))this.readSets[k]=new Set(v.filter(Number.isSafeInteger));}catch{}}
  let h=2166136261;for(let i=0;i<line.length;i++)h=Math.imul(h^line.charCodeAt(i),16777619);h>>>=0;
  this.newLines??=new Set();const set=this.readSets[key]||(this.readSets[key]=new Set()),seen=set.has(h)&&!this.newLines.has(key+'|'+h);if(!set.has(h)){set.add(h);this.newLines.add(key+'|'+h);if(this.newLines.size>20000)this.newLines.delete(this.newLines.values().next().value);if(set.size>60000)set.delete(set.values().next().value);clearTimeout(this.readTimer);this.readTimer=setTimeout(()=>this.saveReadLines(file),3000);this.readTimer.unref?.();}
  this.readCurrent={key,line,seen};return seen;}
 /* 2026-12-23 (euphoria on a busy drive): written synchronously, this small file held the host for 4.6 s, and the hook bridge's
    messages with it. One write at a time; lines that came during it are written by the next, also when it failed. */
 async saveReadLines(file){if(this.readSaving){this.readUnsaved=true;return;}this.readSaving=true;
  do{this.readUnsaved=false;const out={};for(const [k,v]of Object.entries(this.readSets))out[k]=[...v];
   try{await fs.promises.writeFile(file+'.tmp',JSON.stringify({version:1,entries:out}));await fs.promises.rename(file+'.tmp',file);}catch{}}while(this.readUnsaved);this.readSaving=false;}
 writeProfiles(entries=this.profiles){if(!this.profileFile)return false;try{fs.writeFileSync(this.profileFile+'.tmp',JSON.stringify({version:3,entries},null,1));fs.renameSync(this.profileFile+'.tmp',this.profileFile);return true;}catch{return false;}}
 measuredLine(result,text,read){let token=2166136261;for(let i=0;i<text.length;i++)token=Math.imul(token^text.charCodeAt(i),16777619);
  return {...result,sourceToken:this.sourceEngine==='cs2'?islandSource.token(text):token>>>0,read:read===true,lineKind:gameStyle.lineKind?.(text)||''};}
 start(){if(this.child)return true;let exe=path.join(this.layout.native,'GameStyleProbe.exe');const pendingExe=path.join(this.layout.native,'GameStyleProbe.updated.exe');if(this.spawn===spawn&&fs.existsSync(pendingExe)){try{fs.copyFileSync(pendingExe,exe);fs.unlinkSync(pendingExe);}catch{exe=pendingExe;}}if(!fs.existsSync(exe)){this.status('unavailable');return false;}let child;try{child=this.child=this.spawn(exe,[],{cwd:this.layout.native,windowsHide:true,stdio:['pipe','pipe','ignore']});}/* Windows out of memory, or the program held back by security software: Node throws here, in this timer, and the service ended with it (#2832) */catch(error){if(error.syscall!=='spawn')throw error;this.status('unavailable');return false;}child.stdin.on('error',()=>{});
  createInterface({input:child.stdout}).on('line',line=>{if(line.length>30000)return;let m;try{m=JSON.parse(line);}catch{return;}if(this.linePending&&m.id===this.linePending.id){this.lineResult(m);return;}if(!this.pending||m.id!==this.pending.id)return;const pending=this.pending;this.pending=null;
   if(pending.request.manual){
    const r=m.result,frame=r?r.width+'x'+r.height:'unavailable';
    this.trace?.('manual calibration '+pending.request.captureMode+(m.capture?' capture='+m.capture:'')+' frame='+frame+' OCR='+JSON.stringify(r?.ocrRows||[])+(m.error?' '+m.error:'')+this.stagesNote(pending.request)+(Number.isFinite(m.elapsedMs)?' probeMs='+Math.round(m.elapsedMs):''));
   }
   clearTimeout(this.captureTimer);clearTimeout(this.timeout);if(pending.calibration&&(!this.calibrating||pending.session!==(this.calibrationSerial||0))){if(this.calibrating)this.request(true);return;}if(pending.generation!==this.generation){this.request(this.calibrating);return;}
   const missingColor=m.result?.valid&&this.purpose!=='position'&&!/^#[a-f0-9]{6}$/i.test(m.result.style?.textColor||'');
   if(m.id!==pending.id||!m.result?.valid||missingColor){if(pending.screen)this.emit({type:'gameStyleStatus',gameStylePreview:false});if(!pending.screen&&!m.result&&/capture/i.test(String(m.error||''))&&this.calibrating&&!this.screenUsed){this.screenNext=true;this.request(true);return;}if(this.calibrating)this.sessionMisses=(this.sessionMisses||0)+1;const retry=this.calibrating&&(this.sampleAttempts||0)<3&&this.sessionMisses<SESSION_MISSES;this.status(this.calibrating?(retry?'waitingOriginal':'unmatched'):'unmeasured',{gameStyleReason:missingColor?'text-color-unavailable':m.result?.reason||m.error||'unmeasured',gameStyleElapsedMs:m.elapsedMs,gameStyleAttempt:this.sampleAttempts||1,gameStyleAttemptLimit:3});if(retry)this.request(true);return;}
   this.emit({type:'gameStyleStatus',gameStylePreview:false});
   if(!this.calibrating){this.samples=[m.result];this.publish();return;}
   let sourceToken=2166136261;for(let i=0;i<this.source.length;i++)sourceToken=Math.imul(sourceToken^this.source.charCodeAt(i),16777619);m.result.sourceToken=this.sourceEngine==='cs2'?islandSource.token(this.source):sourceToken>>>0;m.result.read=this.sourceRead===true;m.result.lineKind=gameStyle.lineKind?gameStyle.lineKind(this.source):'';this.samples.push(m.result);this.status('sampling',{gameStyleSamples:this.samples.length,gameStyleElapsedMs:m.elapsedMs});
   // One complete visible sentence is enough; no requirement to advance through several different lines.
   if(this.samples.length>=NEEDED)this.publish();});
  const failed=()=>{if(this.child!==child)return;this.child=null;this.endWindowCapture();this.emit({type:'gameStyleStatus',gameStylePreview:false});this.pending=null;clearTimeout(this.timeout);this.status('unavailable');};child.on('error',failed);child.on('exit',failed);return true;}
 /* Per-sentence style from the game's own pixels (read / unread colours, outline), for engines whose draw call says nothing.
    The helper captures the game window alone (never the reader's layer), finds this sentence in it and measures its ink; a
    sentence the game does not draw itself (hidden, replaced) is simply not found and gives no sample. Each sentence is
    measured for itself: a result for an earlier sentence is dropped, nothing is carried over. Skipped while the engine reports
    its own draw colours (evidence) and during a calibration, which owns the helper. */
 inlineColors(spans,text){
  const background=this.lineBackground&&this.lineBackground.text===text?this.lineBackground.color:this.textBackground;
  return spans.flatMap(span=>{
   const style={textColor:span.color,textBackColor:background};
   if(combine.lostInBackground(style))return [];
   const edge=combine.outlineFor(style);
   return [edge?{...span,edge}:span];
  });
 }
 evidence(){this.lineEvidenceAt=Date.now();}
 endWindowCapture(){
  this.lineGeneration=(this.lineGeneration||0)+1;clearTimeout(this.lineTimer);clearTimeout(this.lineTimeout);clearTimeout(this.windowIdle);this.linePending=null;this.queuedLineRead=null;
  if(this.windowCapture)this.child?.stdin.write(JSON.stringify({type:'endWindowCapture'})+'\n');
  this.windowCapture=false;
 }
 lineStyle(source,live=true,hidden=false){this.lineBackground=null;clearTimeout(this.lineTimer);this.lineGeneration=(this.lineGeneration||0)+1;this.queuedLineRead=null;
  const capture=this.gameProfile?.capture,wgc=capture?.automaticRead!==false&&capture?.automaticWindowPicture==='wgc';
  // Blanked dialogue has no original ink. Its engine positions can still place the reader; a later visible line can be measured.
  if(hidden||!live||!this.enabled||this.calibrating||!this.s?.bound||!source?.trim()||source.length>4000){this.endWindowCapture();return false;}
  if(Date.now()-(this.lineEvidenceAt||0)<120000&&(!wgc||this.latest))return false;
  const generation=this.lineGeneration,text=source,observedAt=performance.now();this.lineAttempt=0;
  const run=()=>{if(generation!==this.lineGeneration||this.calibrating||this.pending||!this.start())return;
   if(this.linePending){this.queuedLineRead=run;return;}
   const id=++this.seq;this.lineAttempt++;clearTimeout(this.lineTimeout);
   this.linePending={id,generation,text,retry:run,wgc,measureWork:wgc&&!this.latest,read:this.sourceRead===true};
   const request={id,automatic:true,hwnd:String(this.s.gameHwnd),pid:Number(this.s.gameProcessId),source:text,overlayPid:this.overlayPid||0,scanX:0,scanY:0,scanWidth:100,scanHeight:100};
   if(wgc){
    this.windowCapture=true;Object.assign(request,{windowPicture:'wgc',gameStarted:this.s.gameStarted,lineGeneration:generation,lineAgeMs:performance.now()-observedAt});
    clearTimeout(this.windowIdle);this.windowIdle=setTimeout(()=>this.endWindowCapture(),60000);this.windowIdle.unref?.();
   }
   this.child.stdin.write(JSON.stringify(request)+'\n');
   this.lineTimeout=setTimeout(()=>{if(this.linePending?.id===id)this.lineResult({id});},6000);this.lineTimeout.unref?.();};
  this.lineTimer=setTimeout(run,this.lineDelay??600);this.lineTimer.unref?.();return true;}
 lineResult(m){const p=this.linePending;this.linePending=null;clearTimeout(this.lineTimeout);
  if(!p||p.generation!==this.lineGeneration){const next=this.queuedLineRead;this.queuedLineRead=null;next?.();return;}
  const st=m.result?.valid&&(!p.wgc||m.capture==='wgc')?m.result.style:null,hex=c=>/^#[0-9a-f]{6}$/i.test(c||'');
  if(p.measureWork&&st&&hex(st.textColor)&&!this.latest&&this.enabled&&!this.calibrating){
   this.automatic=true;this.owner='';this.purpose='all';this.samples=[this.measuredLine(m.result,p.text,p.read)];if(this.publish())this.endWindowCapture();
  }
  /* not found yet (still being typed, or not drawn by the game): one more look, then this sentence stays without a sample */
  if(!st||!hex(st.textColor)||st.textGradient===true){if(this.lineAttempt<2&&!st){this.lineTimer=setTimeout(p.retry,900);this.lineTimer.unref?.();}return;}
  /* The fill only. The measured outline (textEdgeColor) is not passed on: pixels cannot tell an outline from a drop shadow, and on
     live ISLAND the shadow came out as an outline on some sentences and not on others. The outline stays the saved one. */
  if(hex(st.textBackColor)){
   this.lineBackground={text:p.text,color:st.textBackColor};
   this.onInlineBackground?.(p.text);
  }
  const style={fill:st.textColor.toLowerCase(),alpha:1};
  /* a dark sentence is the exception: under the saved dark outline it would be a blot, so it gets its own (measured, else white) */
  if(combine.lostInBackground(st))return;if(combine.darkFill(st)){const edge=combine.outlineFor(st);if(edge)style.edge=edge;}
  this.emit({type:'lineStyleSample',sourceToken:islandSource.token(p.text),style,origin:'pixel'});}
 cancel(){if(this.calibrating)this.emit({type:'gameStyleStatus',gameStyleState:'cancelled'});clearTimeout(this.timer);clearTimeout(this.captureTimer);clearTimeout(this.timeout);this.pending=null;this.calibrating=false;this.generation++;this.calibrationSerial=(this.calibrationSerial||0)+1;this.emit({type:'gameStyleStatus',gameStylePreview:false});}
 /* 2026-12-03 (ひぐらしのなく頃に奉 綿流し編: 校准当前句 ended 「本次校准未完成」 after 8 s with nothing in the log between HIDE 0 and the give-up).
    A calibration the user starts that reads through Windows.Graphics.Capture names a file in the logs folder; the capture helper
    writes every stage it reaches there (ms since it was created) and the probe adds how long it waited. The `manual calibration`
    line carries them, and when no answer comes at all a line of its own says how far the helper got. */
 stagesFile(){return this.layout?.logs?path.join(this.layout.logs,'calibration-capture-stages.txt'):'';}
 stagesNote(request){if(!request?.captureStages)return '';let text='';try{text=fs.readFileSync(request.captureStages,'utf8');}catch{return '';}const stages=text.split(/\r?\n/).map(l=>l.trim()).filter(l=>/^[a-z-]{1,24} \d{1,7}$/.test(l)).slice(0,24);return stages.length?' helper=['+stages.join(', ')+']':'';}
 captureReady(id){const p=this.pending;if(!p||p.id!==id||p.sent||p.generation!==this.generation||p.calibration&&(!this.calibrating||p.session!==(this.calibrationSerial||0)))return false;clearTimeout(this.captureTimer);p.sent=true;this.child?.stdin.write(JSON.stringify(p.request)+'\n');return true;}
 sample(){if(this.pending||!this.s?.bound||!this.source||!this.start())return;if(this.attemptGeneration!==this.generation){this.attemptGeneration=this.generation;this.sampleAttempts=0;}if(this.calibrating&&(this.sampleAttempts>=3||(this.sessionMisses||0)>=SESSION_MISSES))return;this.sampleAttempts++;/* 2026-11-19 (user: "点校准之后 alt+t 闪闪闪的"): a screen read hides the subtitle for the capture; the game window alone needs nothing hidden */const screen=this.screenNext===true;this.screenNext=false;if(screen)this.screenUsed=true;const id=++this.seq;this.lastAt=Date.now();this.pending={id,generation:this.generation,calibration:!!this.calibrating,session:this.calibrationSerial||0};const d={id,automatic:this.automatic===true,hwnd:String(this.s.gameHwnd),pid:Number(this.s.gameProcessId),source:this.source,overlayPid:this.overlayPid||0,scanX:0,scanY:0,scanWidth:100,scanHeight:100,captureMode:screen?'visible-client':'window'};if(this.calibrating&&this.automatic===false){d.manual=true;d.inkColor=this.inkColor||'';/* the running game's layered profile (gal-native setGameProfile): which read gives this window's own picture */d.windowPicture=this.gameProfile?.capture?.manualWindowPicture==='wgc'?'wgc':'dc';const stages=this.stagesFile();if(stages&&d.windowPicture==='wgc'){try{fs.rmSync(stages,{force:true});}catch{}d.captureStages=stages;}}
   this.pending.request=d;this.pending.screen=screen;if(!screen){this.status('measuring',{gameStyleCaptureId:id});this.captureReady(id);}else{this.status('measuring',{gameStylePreview:true,gameStyleCaptureId:id});if(this.spawn===spawn){this.captureTimer=setTimeout(()=>this.captureReady(id),250);this.captureTimer.unref?.();}else this.captureReady(id);}this.timeout=setTimeout(()=>{const p=this.pending;if(!p||p.id!==id||p.generation!==this.generation||p.calibration&&(!this.calibrating||p.session!==(this.calibrationSerial||0)))return;const old=this.child;this.child=null;this.pending=null;old?.kill();if(p.request?.manual)this.trace?.('manual calibration '+p.request.captureMode+' no answer within 8000 ms'+(this.stagesNote(p.request)||(p.request.captureStages?' helper=[not started]':'')));this.emit({type:'gameStyleStatus',gameStylePreview:false});this.status('timeout');},8000);this.timeout.unref?.();}
 stop(){this.endWindowCapture();clearTimeout(this.timer);clearTimeout(this.captureTimer);clearTimeout(this.timeout);this.calibrating=false;this.pending=null;this.generation++;this.child?.stdin.end();const child=this.child;this.child=null;if(child){const timer=setTimeout(()=>child.kill(),1000);timer.unref?.();}}
}
/* 2026-11-19 (user, 素晴らしき日々: "黑字白描边变成全黑了"). Whether a measured fill can be the text is decided against what it stands on, not by its darkness: dark text on a light box is as common as light text on a dark one. A fill that does not stand out from the measured background is the background (or a leftover) and keeps the colours that were there; position and size still apply. Returns the background it is lost in, or ''. */
const rgbOf=hex=>{const m=/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex||'');return m?m.slice(1).map(v=>parseInt(v,16)):null;},lumaOf=c=>(.2126*c[0]+.7152*c[1]+.0722*c[2])/255;
combine.lostInBackground=style=>{const fill=rgbOf(style?.textColor),back=rgbOf(style?.textBackColor);if(!fill||!back||style.textGradient===true)return '';const far=Math.abs(fill[0]-back[0])+Math.abs(fill[1]-back[1])+Math.abs(fill[2]-back[2]);return far<100&&Math.abs(lumaOf(fill)-lumaOf(back))<.2?style.textBackColor:'';};
/* The outline the reader draws the measured fill with. Live 素晴らしき日々 (frame of the user's recording): the game's text is black with a thin white halo, measured #000001 on #799ebe; the reader drew that black with the saved black outline, a blot ("黑字白描边变成全黑了"). The outline measured around the glyphs is used when there is one; a dark fill without a measured outline (a one-pixel halo is below what the probe can tell from anti-aliasing) gets white, which is what games put around dark text and disappears on a light text box; light text keeps the saved outline that makes it readable on any picture. '' = keep the saved outline. */
combine.outlineFor=style=>{const fill=rgbOf(style?.textColor);if(!fill)return '';const edge=rgbOf(style.textEdgeColor);if(edge)return style.textEdgeColor.toLowerCase();return lumaOf(fill)<.35?'#ffffff':'';};
combine.darkFill=style=>{const fill=rgbOf(style?.textColor);return !!fill&&lumaOf(fill)<.35;};
combine.inverted=(a,b)=>{const luma=hex=>{const m=/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex||'');return m?(.2126*parseInt(m[1],16)+.7152*parseInt(m[2],16)+.0722*parseInt(m[3],16))/255:null;};const x=luma(a),y=luma(b);return x!==null&&y!==null&&Math.abs(x-y)>.6;};
module.exports={GameStyleSync,combine};
