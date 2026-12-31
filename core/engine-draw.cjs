// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* engine-draw (docs/engine-draw-protocol.md, owner 2026-11-21): the kernel side of the per-engine draw readers. The engine
   layer (native/krkrtext/script.inc, the RPG Maker part of core/text-paths-web.cjs, …) reports every drawn run as
   ToMe_CHARS with its role; this module only
     - routes a parsed record: role=line goes on as a dialogue line, every other role is a UI item,
     - hands the profile's draw switches to the engine's transport (KiriKiri and the native readers read a control file).
   The game never draws MeguLit's text (owner 2026-12-10): there is no replacement table any more; the control file's
   header keeps `embed=0 zh=1` because every native reader expects those fields.
   Which engine reads what stays in the engine layer; whether any of this is on is the profile (draw.*,
   core/profiles/defaults.cjs, all off = the behaviour before engine-draw). */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const Profiles=require('./profiles/index.cjs');
const MAX=64;
const RENPY_ROLES=['renpyNameHide','renpyChoiceHide','renpyBacklog'];

/* draw.viaRoles entries the engine DLL understands: "<hex rva>[,<hex rva>...]=<role>" (BGI, native/megulithook/BgiDraw.h) */
const VIA_ROLE=/^[0-9a-f]{1,8}(?:,[0-9a-f]{1,8}){0,5}=(?:line|name|choice|button|menu|system)$/;
/* draw.layerRoles entries the hook understands (Artemis, native/megulithook/ArtemisTags.h Roles): "<layer ids>=<role>"; the entry
   "auto" is resolved before it gets here (core/hook-native.cjs layerRoleProfile) */
const LAYER_ROLE=/^[0-9A-Za-z._*-]{1,23}=(?:name|choice|log|probe)$/;
function layerRoles(v){const r=Array.isArray(v)?v.filter(s=>typeof s==='string'&&LAYER_ROLE.test(s)).slice(0,16):[];return r.length?{layerRoles:r}:{};}/* none = the settings as before */
/* draw.unityComponents (XUnity component families) -> the Unity plugin's DRAW components= and the control file's unityComponents=; [] = the settings as before */
function unityComponents(v){const {UNITY_COMPONENTS}=require('./profiles/domains.cjs'),r=Array.isArray(v)?UNITY_COMPONENTS.filter(s=>v.includes(s)):[];return r.length?{unityComponents:r}:{};}
function viaRoles(v){const r=Array.isArray(v)?v.filter(s=>typeof s==='string'&&VIA_ROLE.test(s)).slice(0,16):[];return r.length?{viaRoles:r}:{};}/* none = the settings as before */
/* The CMVS native reader already checks #names and cmvsChoiceText separately.
   Keep cmvsMessage as the wire token and as the old combined permission. */
function cmvsMessage(profile){
 const d=profile?.draw,legacy=d?.cmvsMessage===true,name=legacy||d?.cmvsName===true;
 const choice=(legacy||d?.cmvsChoice===true)&&Profiles.loadEngine('cmvs').choiceLayout(d);
 return name||choice?{cmvsMessage:true,...(choice?{cmvsChoiceText:d.cmvsChoiceText}:{}),...(!name?{cmvsChoiceOnly:true}:{})}:{};
}
/* Keep the old wire token for old profiles. A DLL that predates the separate
   grants must not interpret a single grant as permission to hide both. */
function nscripter(profile){
 const legacy=Profiles.get(profile,'draw.nscripterText',false)===true;
 const log=Profiles.get(profile,'draw.nscripterBacklog',false)===true&&Profiles.loadEngine('nscripter').logLayout(profile.draw);
 const placed=Profiles.get(profile,'draw.engineBody',false)===true?{nscripterPlaced:true}:{};
 if(legacy&&!log)return {nscripterText:true,...placed};
 const roles=(legacy||Profiles.get(profile,'draw.nscripterBody',false)===true?1:0)|
  (legacy||Profiles.get(profile,'draw.nscripterChoice',false)===true?2:0)|(log?4:0);
 return roles?{nscripterText:true,nscripterRoles:roles,...placed}:{};
}
/* draw.aliceText (AliceSoft System4, native/megulithook/AliceDraw.h): the observer is asked for only when the game's own .ain
   named the two libraries it needs (core/hook-native.cjs hookDrawProfile puts their control lines on the profile) */
function alice(profile){
 const lines=Array.isArray(profile?.aliceCalls)?profile.aliceCalls.filter(l=>typeof l==='string'&&/^#alice (?:parts|log|sact|sactlog|gdi|view|sprite|chars) [A-Za-z0-9_]{1,39}(?: [a-z]{1,8}=\d{1,5}f?){1,24}$/.test(l)):[];
 const gdi=lines.length===1&&lines[0].startsWith('#alice gdi ');
 /* System 3.x: the windows the reader found the dialogue in (core/alice-draw.cjs AlicePage); only what stands in one is hidden */
 const windows=gdi?profile.aliceCalls.filter(l=>typeof l==='string'&&/^#alice window x=\d{1,4} y=\d{1,4} w=\d{1,4} h=\d{1,4} site=[0-9a-f]{8}$/.test(l)).slice(0,8):[];
 const screen=gdi?[]:(profile?.aliceCalls||[]).filter(l=>typeof l==='string'&&/^#alice screen w=\d{3,4} h=\d{3,4}$/.test(l)).slice(0,1);
 const choices=gdi?[]:(profile?.aliceCalls||[]).filter(l=>typeof l==='string'&&/^#alice choices (?:[0-9a-f]{4}){1,64}$/.test(l)).slice(0,96);
 return Profiles.get(profile,'draw.aliceText',false)===true&&(lines.length===2||gdi||lines.length===1&&/^#alice (?:view|sprite|sact|chars) /.test(lines[0]))?{aliceText:true,aliceCalls:[...lines,...windows,...screen,...choices]}:{};
}
function majiroRows(profile){
 const mask=profile?.engine==='majiro'&&Profiles.loadEngine('majiro').roleMask(profile.draw);
 return mask?{majiroRows:mask}:{};
}
/* one key per line: an engine PR adds its own line (and its own line in krkrControlText / active) */
function settings(profile){const frames=Profiles.get(profile,'choice.pageFrames',[]);return {
 clear:Profiles.get(profile,'page.reportClear',false)===true,
 ...(profile?.engine==='kirikiri'&&Profiles.get(profile,'hide.giveBack',false)===true?{giveBack:true}:{}),
 ...(profile?.engine==='kirikiri'&&Profiles.get(profile,'page.lineWithoutWait',false)===true?{lineWithoutWait:true}:{}),
 ...(profile?.engine==='kirikiri'&&Profiles.get(profile,'page.rowsAsTyped',false)===true?{typedRows:true}:{}),
 ...(profile?.engine==='kirikiri'&&Profiles.get(profile,'draw.krkrStrings',false)===true?{stringDraws:true}:{}),
 ...(profile?.engine==='kirikiri'&&Profiles.get(profile,'draw.krkrNameLayers',false)===true?{nameLayers:true}:{}),
 ...(profile?.engine==='kirikiri'&&Profiles.get(profile,'draw.krkrNameEdge',false)===true?{nameEdge:true}:{}),
 ...(profile?.engine==='kirikiri'&&Profiles.get(profile,'page.scriptWindow',false)===true?{scriptWindow:true}:{}),
 choiceFrames:Array.isArray(frames)?frames.filter(f=>typeof f==='string'&&f&&!/[\r\n]/.test(f)).slice(0,20):[],
 roles:Profiles.get(profile,'draw.roles',false)===true,
 ...(Profiles.get(profile,'draw.advhdInput',false)===true?{advhdInput:true}:{}),
 ...(Profiles.get(profile,'draw.cmvsInput',false)===true?{cmvsInput:true}:{}),
 ...(Profiles.get(profile,'draw.majiroMessage',false)===true?{majiroMessage:true}:{}),
 ...majiroRows(profile),
 ...cmvsMessage(profile),
 ...(profile?.engine==='cmvs'&&profile.draw?.cmvsBacklog===true&&Profiles.loadEngine('cmvs').logLayout(profile.draw)?{cmvsBacklog:true}:{}),
 ...(Profiles.get(profile,'draw.fvpInput',false)===true?{fvpInput:true}:{}),
 ...(Profiles.get(profile,'draw.minoriInput',false)===true?{minoriInput:true}:{}),
 ...(Profiles.get(profile,'draw.spikechunsoftInput',false)===true?{spikechunsoftInput:true}:{}),
 /* one of the two hides a line: with unityLines on, unityUiHide (an older record, a player's switch) stands back */
 ...(Profiles.get(profile,'draw.unityUiHide',false)===true&&Profiles.get(profile,'draw.unityLines',false)!==true?{unityUiHide:true}:{}),
 ...(Profiles.get(profile,'draw.unityLines',false)===true?{unityLines:true}:{}),
 ...(Profiles.get(profile,'draw.rgssLines',false)===true?{rgssLines:true}:{}),
 ...(Profiles.get(profile,'draw.artemisLayerHide',false)===true?{artemisLayerHide:true}:{}),
 ...(Profiles.get(profile,'draw.artemisLines',false)===true&&Profiles.get(profile,'draw.artemisLayerHide',false)===true?{artemisLines:true}:{}),
 ...(Profiles.get(profile,'draw.unityBacklog',false)===true?{unityBacklog:true}:{}),
 ...unityComponents(Profiles.get(profile,'draw.unityComponents',[])),
 ...(Profiles.get(profile,'draw.unityChoiceHide',false)===true?{unityChoiceHide:true}:{}),
 ...(Profiles.get(profile,'draw.unityNameHide',false)===true?{unityNameHide:true}:{}),
 ...nscripter(profile),
 ...(Profiles.get(profile,'draw.n2systemText',false)===true?{n2systemText:true}:{}),
 ...alice(profile),
 ...(Profiles.get(profile,'draw.softpalMessage',false)===true?{softpalMessage:true}:{}),
 ...(Profiles.get(profile,'draw.hideNames',false)===true?{hideNames:true}:{}),
 ...(Profiles.get(profile,'draw.krkrLinkHide',false)===true?{krkrLinkHide:true}:{}),
 ...(Profiles.get(profile,'draw.krkrBacklog',false)===true?{krkrBacklog:true,backlogSignal:true}:
    Profiles.get(profile,'draw.backlogSignal',false)===true?{backlogSignal:true}:{}),
 ...(Profiles.get(profile,'draw.namePlates',false)===true?{names:true,...(profile?.source?.emulatorGuestWrite===true&&{guestNames:true})}:{}),/* the user's 名字牌也换成 MeguLit 的字 (core/name-plate.cjs) */
 ...viaRoles(Profiles.get(profile,'draw.viaRoles',[])),
 ...layerRoles(Profiles.get(profile,'draw.layerRoles',[])),
 ...Object.fromEntries(RENPY_ROLES.filter(key=>Profiles.get(profile,'draw.'+key,false)===true).map(key=>[key,true])),
 ...(Profiles.get(profile,'draw.embedAll',false)===true?{embedAll:true}:{}),
 ...(Profiles.get(profile,'draw.yurisMessage',false)===true?{yurisMessage:true}:{}),
 ...(profile?.engine==='yuris'&&profile.draw?.yurisBody===true&&profile.draw.yurisMessage===true&&Profiles.loadEngine('yuris').bodyLayout(profile.draw)?{yurisBody:true}:{}),
 ...(profile?.engine==='catsystem2'&&profile.draw?.cs2Plane===true?{cs2Plane:true}:{}),
 ...(profile?.draw?.yurisName===true&&profile.draw.namePlates===true&&Profiles.loadEngine('yuris').nameLayout(profile.draw)?{yurisName:true}:{}),
 ...(profile?.draw?.yurisChoice===true&&Profiles.loadEngine('yuris').choiceLayout(profile.draw)?{yurisChoice:true}:{}),
 ...(profile?.engine==='reallive'&&profile.draw?.realliveBacklog===true&&Profiles.loadEngine('reallive').logLayout(profile.draw)?{realliveBacklog:true}:{}),
 ...(profile?.draw?.yurisBacklog===true&&Profiles.loadEngine('yuris').logLayout(profile.draw)?{yurisBacklog:true}:{}),
 ...sourceHide(Profiles.get(profile,'draw.sourceHide',0)),/* SiglusEngine / RealLive: the engine leaves a role's glyphs undrawn (docs/engine-siglus-embed.md) */
 ...(profile?.draw?.engineBody==='waits'?{engineBodyWaits:true}:{}),/* the hide stands aside for the skip key: the file says body=0 */
 ...(require('./engine-body.cjs').asked(profile)?{engineBody:true,...(profile.engine==='mages'&&profile.draw.unread?{unread:profile.draw.unread}:{})}:{}),
 ...(Profiles.get(profile,'draw.glyphWatch',false)===true?{glyphWatch:true}:{}),...learned(profile?.draw?.learned),/* the native side changes nothing in the program before it reads glyphWatch (GdiGlyphBody.h) */
 ...withTable(tableLine(Profiles.get(profile,'draw.engineTable',null))),
 ...(profile?.engine==='yuzu'&&Profiles.get(profile,'source.yuzuUnitySetters',false)===true?{yuzuUnity:true}:{}),
 ...yuzuMethods(profile?.engine==='yuzu'?Profiles.get(profile,'draw.yuzuGuestMethods',[]):[]),
};}
const withTable=t=>t?{table:t}:{};
/* what such a layer worked out the last time this exe ran (core/engine-learned.cjs lines): only hook-native.cjs puts it there */
const learned=v=>{const l=Array.isArray(v)?v.filter(require('./engine-learned.cjs').isLine):[];return l.length?{learned:l}:{};};
/* draw.yuzuGuestMethods (a Unity title on yuzu/Eden whose dialogue goes through a method of its own) -> one control-file line each,
   "#yuzumethod <title ID>:<namespace>.<class>.<method>@<x register>" (native/megulithook/YuzuGuestText.h GuestMethodsOf) */
const YUZU_METHOD=/^[0-9A-F]{16}:(?:[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*)?\.[A-Za-z_]\w*\.[A-Za-z_]\w*@[0-7](?:\/center)?$/;
function yuzuMethods(v){const m=Array.isArray(v)?[...new Set(v.filter(s=>typeof s==='string'&&s.length<=200&&YUZU_METHOD.test(s)))].slice(0,8):[];return m.length?{yuzuMethods:m}:{};}
/* draw.sourceHide (a bit per role: 1 line, 2 name, 4 choice, 8 system) -> the control file's srcHide=<n>; 0 / anything else = none, the settings as before */
const sourceHide=v=>Number.isInteger(v)&&v>0&&v<=15?{sourceHide:v}:{};
/* draw.engineTable (the version layer: this exe's addresses for an engine DLL that finds its functions by signature and
   checks them against the table, e.g. MAGES) -> one control-file line "#table <engine> key=value ..."; '' = none */
function tableLine(t){if(!t||typeof t!=='object'||Array.isArray(t)||!/^[a-z0-9]{1,16}$/.test(String(t.engine||'')))return '';
 const parts=[];for(const [k,v] of Object.entries(t)){if(k==='engine'||!/^[A-Za-z][A-Za-z0-9]{0,31}$/.test(k))continue;const val=Array.isArray(v)?v.join(','):v;if((typeof val==='string'||typeof val==='number')&&/^[\w.,-]{1,200}$/.test(String(val)))parts.push(k+'='+val);}
 return parts.length?'#table '+t.engine+' '+parts.join(' '):'';}
/* the key both sides use: the sentence's characters without blanks or line breaks */
const keyOf=t=>String(t||'').replace(/[\s　\u001f]/g,'');

/* ---- KiriKiri transport: %TEMP%\MeguLit\draw\<pid>.txt, UTF-16LE with BOM (both KiriKiri 2 and Z read it) ---- */
function krkrControlPath(pid,tmp=os.tmpdir()){return path.join(tmp,'MeguLit','draw',(Number(pid)|0)+'.txt');}
function krkrControlText(cfg){
 const lines=['#cfg roles='+(cfg.roles?1:0)+' embed=0 zh=1'
  +(cfg.advhdInput===true?' advhdInput=1':'')
  +(cfg.cmvsInput===true?' cmvsInput=1':'')
  +(cfg.majiroMessage===true?' majiroMessage=1':'')
  +(cfg.majiroRows?' majiroRows='+cfg.majiroRows+(cfg.majiroHide===true?' majiroHide=1':''):'')
  +(cfg.cmvsBacklog===true?' cmvsBacklog=1'+(cfg.cmvsLogHide===true?' cmvsLogHide=1':''):'')
  +(cfg.cmvsMessage===true?' cmvsMessage=1'+(Number.isInteger(cfg.cmvsChoiceText)?' cmvsChoiceText='+cfg.cmvsChoiceText:''):'')
  +(cfg.fvpInput===true?' fvpInput=1':'')
  +(cfg.minoriInput===true?' minoriInput=1':'')
  +(cfg.spikechunsoftInput===true?' spikechunsoftInput=1':'')
  +(cfg.unityUiHide===true?' unityUiHide=1':'')
  +(cfg.unityLines===true?' unityLines='+(cfg.unityLinesHide===true?2:1):'')
  +(cfg.rgssLines===true?' rgssLines=1':'')
  +(cfg.unityBacklog===true?' unityBacklog=1':'')
  +((cfg.unityComponents||[]).length?' unityComponents='+cfg.unityComponents.join(','):'')
  +(cfg.unityChoiceHide===true?' unityChoiceHide=1':cfg.unityChoiceBoxes===true?' unityChoiceBoxes=1':'')
  +(cfg.unityNameHide===true?' unityNameHide=1':'')
  +(cfg.nscripterText===true?(cfg.nscripterRoles?' nscripterRoles='+cfg.nscripterRoles:' nscripterText=1'):'')
  +(cfg.nscripterText===true&&cfg.nscripterHide===true?' nscripterHide=1':'')
  +(cfg.n2systemText===true?(cfg.n2systemReader>0?' n2systemReader='+cfg.n2systemReader:'')+' n2systemText=1'+(cfg.n2systemHide===true?' n2systemHide=1':''):'')
  +(cfg.nscripterText===true&&cfg.nscripterPlaced===true?' nscripterPlaced=1':'')
  +(cfg.softpalMessage===true?' softpalMessage=1':'')
  +(cfg.aliceText===true?(cfg.aliceReader>0?' aliceReader='+cfg.aliceReader:'')+' aliceText=1'+(cfg.aliceHide===true?' aliceHide=1':cfg.aliceHold===true?' aliceHold=1':'')+(cfg.aliceTrace===true?' aliceTrace=1':''):'')
  +(cfg.embedAll===true?' embedAll=1':'')
  +RENPY_ROLES.filter(k=>cfg[k]===true).map(k=>' '+k+'=1').join('')
  +(cfg.yurisMessage===true?' yurisMessage=1':'')
  +(cfg.yurisBody===true?' yurisBody=1':'')
  +(cfg.cs2Plane===true?' cs2Plane=1'+(cfg.cs2Keep===true?' cs2Keep=1':''):'')
  +(cfg.yurisName===true?' yurisName=1':'')
  +(cfg.yurisChoice===true?' yurisChoice=1':'')
  +(cfg.yurisKeep===true?' yurisKeep=1':'')
  +(cfg.yurisBacklog===true?' yurisBacklog=1'+(cfg.yurisLogHide===true?' yurisLogHide=1':''):'')
  +(cfg.realliveLogHide===true?' realliveLogHide=1':'')
  +(cfg.sourceHide>0?' srcHide='+cfg.sourceHide:'')
  +(cfg.engineBody===true&&cfg.sourceHide&1?' body=1'+(cfg.unread?' unread='+cfg.unread:''):cfg.engineBodyWaits===true?' body=0':'')
  +(cfg.glyphWatch===true?' glyphs=1':'')
 ];
 if(cfg.table)lines.push(cfg.table);
 if(cfg.clear)lines.push('#clearline');
 for(const f of cfg.choiceFrames||[])lines.push('#choiceframe '+f);
 for(const r of cfg.viaRoles||[])lines.push('#role '+r);
 /* draw.hideNames: KiriKiri reads every '#' line; the BGI and MAGES readers stop at the first one they do not know, so a line
    of KiriKiri's alone goes after their #role lines (validation/engine-draw-control-order.test.cjs) */
 if(cfg.hideNames===true)lines.push('#hidename');
 if(cfg.giveBack===true)lines.push('#giveback');
 if(cfg.lineWithoutWait===true)lines.push('#linenowait');
 if(cfg.typedRows===true)lines.push('#typed');
 if(cfg.stringDraws===true)lines.push('#strings');
 if(cfg.nameLayers===true)lines.push('#namelayer');
 if(cfg.nameEdge===true)lines.push('#nameedge');
 if(cfg.scriptWindow===true)lines.push('#window');
 if(cfg.krkrLinkHide===true)lines.push('#krkrlinks');
 /* draw.backlogSignal: KiriKiri reads every '#' line; the BGI and MAGES readers stop at the first one they do not know, so it
    goes after their #role lines */
 if(cfg.backlogSignal===true||cfg.krkrBacklog===true)lines.push('#backlog');
 if(cfg.krkrBacklog===true)lines.push('#krkrhistory');
 /* the user's 名字牌也换成 MeguLit 的字 (core/name-plate.cjs): a line of its own, never a #cfg field (script.inc and the native
    readers refuse the whole control file on an unknown #cfg field); after every other # line, as BGI and MAGES stop reading
    # lines at the first one they do not know */
 for(const r of cfg.layerRoles||[])lines.push('#layer '+r);
 if(cfg.artemisLayerHide===true)lines.push('#layerhide');
 if(cfg.artemisLines===true)lines.push('#layerlines'+(cfg.artemisLinesHide===true?' hide':''));
 if(cfg.names===true&&!cfg.cmvsChoiceOnly)lines.push('#names');
 /* yuzu/Eden alone reads these (YuzuGuestText.h); last, so no reader that stops at an unknown # line misses its own */
 if(cfg.yuzuUnity===true)lines.push('#yuzuunity');
 for(const m of cfg.yuzuMethods||[])lines.push('#yuzumethod '+m);
 /* AliceSoft System4 alone reads these (AliceDraw.h) */
 if(cfg.aliceText===true)for(const l of cfg.aliceCalls||[])lines.push(l);
 /* the layers that keep what they worked out read these (EngineLearned.h) */
 for(const l of cfg.learned||[])lines.push(l);
 return lines.join('\r\n')+'\r\n';
}
/* 2026-12-31 (吉原彼岸花（吉原彼岸花）, live: MeguLit reconnected to the running game, and from then on a sentence with a reading over two characters came
   without its place). KiriKiri keeps the answer when it looks for a file and does not find it: once the script (native/krkrtext/script.inc ctl) had
   asked for a deleted control file, the next one was never seen in that run of the game. There the file stays, with everything off, while the game runs */
const KEPT_OFF='#cfg roles=0 embed=0 zh=0\r\n';
const running=pid=>{try{process.kill(pid,0);return true;}catch(error){return error.code==='EPERM';}};
/* the file a session before this one left, KiriKiri's by the lines only its script reads: the engine is not known yet when the hook starts */
const KRKR_LINES=/^#(?:typed|strings|giveback|linenowait|namelayer|nameedge|krkrlinks|krkrhistory)\r?$/m;
function clearLeft(pid,options){
 const t=new KrkrTransport(pid,options);let left='';try{left=fs.readFileSync(t.file).toString('utf16le').slice(1);}catch{return;}
 t.keep=left===KEPT_OFF||KRKR_LINES.test(left);t.stop();
}
class KrkrTransport{
 constructor(pid,{tmp=os.tmpdir(),delay=40}={}){this.pid=pid;this.keep=false;this.file=krkrControlPath(pid,tmp);this.delay=delay;this.timer=null;this.last='';}
 write(cfg){if(this.closed)return;clearTimeout(this.timer);this.timer=setTimeout(()=>this.flush(cfg),this.delay);this.timer.unref?.();}
 flush(cfg){
  if(this.closed)return;
  clearTimeout(this.timer);this.timer=null;
  const text=krkrControlText(cfg);
  if(text===this.last)return;
  const pending=this.file+'.'+process.pid+'.tmp';
  try{
   fs.mkdirSync(path.dirname(this.file),{recursive:true});
   fs.writeFileSync(pending,Buffer.concat([Buffer.from([0xff,0xfe]),Buffer.from(text,'utf16le')]));
  }catch{return;}
  const publish=delay=>{
   this.timer=null;
   try{
    fs.renameSync(pending,this.file);
    this.last=text;
   }catch(error){
    // Windows may refuse replacement while the native watcher has the old file open.
    // write(), flush() and stop() cancel this timer when the desired state changes.
    if(!['EPERM','EACCES','EBUSY'].includes(error.code))return;
    this.timer=setTimeout(()=>publish(Math.min(delay*2,2000)),delay);
    this.timer.unref?.();
   }
  };
  publish(Math.max(1,this.delay));
 }
 stop({terminal=false}={}){if(terminal)this.closed=true;clearTimeout(this.timer);this.timer=null;
  if(this.keep&&running(this.pid))try{
   fs.mkdirSync(path.dirname(this.file),{recursive:true});
   fs.writeFileSync(this.file,Buffer.concat([Buffer.from([0xff,0xfe]),Buffer.from(KEPT_OFF,'utf16le')]));this.last='';return;
  }catch{}
  try{fs.unlinkSync(this.file);}catch(error){if(error.code!=='ENOENT'){
   // A locked file may still allow writing. This confirms the control bytes, not a native drain ACK.
   const text='#cfg roles=0 embed=0 zh=0 advhdInput=0 cmvsInput=0 fvpInput=0 minoriInput=0\r\n',off=Buffer.concat([Buffer.from([0xff,0xfe]),Buffer.from(text,'utf16le')]);
   try{fs.writeFileSync(this.file,off);if(!fs.readFileSync(this.file).equals(off))throw Error('CONTROL_READBACK_MISMATCH');}
   catch(cause){const failed=Error('READER_STOP_INCOMPLETE',{cause});failed.code='READER_STOP_INCOMPLETE';failed.controlFile=this.file;failed.unlinkError=error;throw failed;}
  }}this.last='';
 }
}

/* One game process. `transport` = {write(cfg), stop()} */
class EngineDraw{
 constructor({profile,transport,hiding=false,nscripterBodyOnly=false,textPlaced=false}){
  /* tells the observer in the game that this is another session: it says again what it told the one before (AliceDraw.h Welcome) */
  this.reader=1+Math.floor(Math.random()*99999);
  this.textPlaced=textPlaced===true;this.hiding=hiding===true;this.nscripterBodyOnly=nscripterBodyOnly;this.cfg=this.make(profile);this.transport=transport;this.sync();}
 /* the reader's hiding state rides along for an engine DLL that leaves the line undrawn at its source (NScripter): from the first
    line of a process, before the bridge has selected any stream; off again at once when the user shows the game's text */
 make(profile){this.profile=profile;const c=settings(profile);if(!this.hiding)delete c.unityBacklog;
  if(c.unityLines===true&&this.hiding)c.unityLinesHide=true;
  if(c.artemisLines===true&&this.hiding)c.artemisLinesHide=true;
  if(c.unityChoiceHide&&!this.hiding){delete c.unityChoiceHide;c.unityChoiceBoxes=true;}
  if(!this.hiding&&(c.yurisMessage||c.yurisName||c.yurisChoice))c.yurisKeep=true;
  if(!this.hiding&&c.cs2Plane)c.cs2Keep=true;
  if(c.yurisBacklog===true&&this.hiding)c.yurisLogHide=true;
  if(c.majiroRows&&this.hiding)c.majiroHide=true;
  if(c.aliceText===true&&this.hiding)c[profile?.aliceReady===true?'aliceHide':'aliceHold']=true;
  else if(c.aliceText===true&&profile?.aliceFirst===true&&profile.aliceReady!==true)c.aliceHold=true;
  if(c.aliceText===true)c.aliceReader=this.reader;
  if(c.aliceText===true&&process.env.MEGULIT_ALICE_TRACE==='1')c.aliceTrace=true;
  if((c.majiroRows&1)&&!this.hiding)delete c.majiroMessage;
  if(c.cmvsBacklog===true&&this.hiding)c.cmvsLogHide=true;
  if(c.realliveBacklog===true&&this.hiding)c.realliveLogHide=true;
  /* only where MeguLit draws the line in the text's own place (core/hook-native.cjs n2systemHide) */
  if(c.n2systemText===true)c.n2systemReader=this.reader;
  if(c.n2systemText===true&&this.hiding&&this.textPlaced)c.n2systemHide=true;
  if(c.nscripterText===true&&this.hiding){
   // One hide flag applies to every requested role. The legacy token includes choices.
   if(!this.nscripterBodyOnly)c.nscripterHide=true;
   else if((c.nscripterRoles??3)&1){c.nscripterRoles=1;c.nscripterHide=true;}
  }
  return c;}
 setProfile(profile){if(this.closed)return;const c=this.make(profile);if(JSON.stringify(c)===JSON.stringify(this.cfg))return;this.cfg=c;this.sync();}
 setHiding(on,nscripterBodyOnly=false,textPlaced=false){
  if(this.closed||this.hiding===(on===true)&&this.nscripterBodyOnly===nscripterBodyOnly&&this.textPlaced===(textPlaced===true))return;
  this.hiding=on===true;this.textPlaced=textPlaced===true;this.nscripterBodyOnly=nscripterBodyOnly;this.setProfile(this.profile);
 }
 get active(){return !this.closed&&(this.cfg.roles||this.cfg.clear||this.cfg.guestNames===true
  ||this.cfg.advhdInput===true
  ||this.cfg.spikechunsoftInput===true
  ||this.cfg.cmvsInput===true
  ||this.cfg.majiroMessage===true||this.cfg.majiroRows>0
  ||this.cfg.cmvsMessage===true||this.cfg.cmvsBacklog===true
  ||this.cfg.fvpInput===true
  ||this.cfg.minoriInput===true
  ||this.cfg.unityUiHide===true||this.cfg.unityLines===true||this.cfg.rgssLines===true||this.cfg.artemisLayerHide===true
  ||this.cfg.unityBacklog===true||this.cfg.unityChoiceHide===true||this.cfg.unityChoiceBoxes===true
  ||this.cfg.unityNameHide===true
  ||(this.cfg.unityComponents||[]).length>0
  ||this.cfg.nscripterText===true
  ||this.cfg.n2systemText===true
  ||this.cfg.softpalMessage===true
  ||this.cfg.aliceText===true
  ||this.cfg.hideNames===true
  ||this.cfg.cs2Plane===true
  ||this.cfg.yurisMessage===true||this.cfg.yurisName===true||this.cfg.yurisChoice===true||this.cfg.yurisBacklog===true
  ||this.cfg.krkrLinkHide===true||this.cfg.lineWithoutWait===true||this.cfg.nameEdge===true
  ||this.cfg.backlogSignal===true
  ||this.cfg.embedAll===true||RENPY_ROLES.some(k=>this.cfg[k]===true)
  ||this.cfg.realliveBacklog===true||this.cfg.sourceHide>0||this.cfg.engineBodyWaits===true||this.cfg.glyphWatch===true
  /* Nitroplus: once hidden in this process, the rows keep coming with the hide off, so a page read past is known to be gone (core/nitroplus-draw.cjs) */
  ||this.hidOnce===true&&/^#table nitroplus /.test(this.cfg.table||'')
  ||(this.cfg.layerRoles||[]).length>0
  ||(this.cfg.choiceFrames||[]).length>0
  ||this.cfg.yuzuUnity===true
  ||(this.cfg.yuzuMethods||[]).length>0);}
 sync(){if(this.closed)return;this.transport.keep=this.profile?.engine==='kirikiri';if(this.cfg.sourceHide>0)this.hidOnce=true;if(this.active)this.transport.write(this.cfg);else this.transport.stop();}
 /* written now and not with the next change: the line that comes is out of the picture from its first letter (core/glyph-look.cjs) */
 hurry(){if(this.active)this.transport.flush?.(this.cfg);}
 stop(){this.closed=true;return this.transport.stop({terminal:true});}
}

/* ---- UI items -> the reader's art-text items (web/reader/modules/art-text.js: an invisible, look-up-able copy of each row
   plus its translation beside it; nothing takes the pointer, a click always reaches the game). One snapshot of a group
   (role + the id's part before ':', e.g. choice:L0) shares one line number; a newer snapshot replaces the older one, and an
   empty one (text '', box 0,0,0,0) clears the group. */
/* where a text the engine broke itself goes on in its next row: further left, and lower by more than half a character */
function broken(rs,vertical){const at=[0];if(!vertical)for(let i=1;i<rs.length;i++)if(rs[i][0]<rs[i-1][0]&&rs[i][1]>rs[i-1][1]+rs[i-1][3]*.6)at.push(i);return at;}
function rowsOf(rec){
 const text=String(rec.text||''),rows=[];
 if(rec.rects&&rec.rects.length){let i=0;
  for(const part of text.split('\n')){const cs=[...part],all=rec.rects.slice(i,i+cs.length);i+=cs.length;if(!all.length)continue;const at=broken(all,rec.vertical===true);
   at.forEach((from,k)=>{const rs=all.slice(from,at[k+1]),x=Math.min(...rs.map(r=>r[0])),y=Math.min(...rs.map(r=>r[1])),x1=Math.max(...rs.map(r=>r[0]+r[2])),y1=Math.max(...rs.map(r=>r[1]+r[3]));
    rows.push({text:cs.slice(from,at[k+1]).join(''),x,y,w:x1-x,h:y1-y});});}
  return rows;}
 if(rec.box&&rec.box[2]>0&&rec.box[3]>0&&text.trim()){const [x,y,w,h]=rec.box,lines=text.split('\n').filter(Boolean),lh=Math.min(h/lines.length,h);
  lines.forEach((t,j)=>rows.push({text:t,x,y:y+j*lh,w,h:lh}));}
 return rows;
}
class UiTracker{
 constructor({defer=(fn)=>{const t=setTimeout(fn,60);t.unref?.();}}={}){this.items=new Map();this.groups=new Map();this.defer=defer;}
 /* returns the art-text messages to apply now; `later` gets the removals of a replaced snapshot once it is complete */
 feed(rec,later=()=>{}){
  const role=rec.role||'system',id=String(rec.id||''),group=role+':'+(id.includes(':')?id.split(':')[0]:''),line=Number(rec.line)||0,out=[];
  /* gone=1: the engine says this group's text left the screen with the frame it shows now; nothing to wait for, no fade (2026-12-25) */
  if(rec.gone===true){const ids=this.groups.get(group)?.ids||[];this.groups.set(group,{line,ids:new Set()});for(const k of ids){this.items.delete(k);out.push({type:'artText',id:k,visible:false,gone:true});}return out;}
  const g=this.groups.get(group);
  if(!g||g.line!==line){const was=g?g.ids:new Set();this.groups.set(group,{line,ids:new Set()});
   if(was.size)this.defer(()=>{const now=this.groups.get(group);const gone=[...was].filter(k=>!now||!now.ids.has(k));for(const k of gone)this.items.delete(k);if(gone.length)later(gone.map(k=>({type:'artText',id:k,visible:false})));});}
  const rows=rowsOf(rec);if(!rows.length)return out;if(rec.vertical===true)for(const r of rows)r.vertical=true;/* a column: its translation stands beside it (art-text) */
  const key='ui:'+group+':'+(id||rows[0].text),cur=this.groups.get(group);cur.ids.add(key);
   /* hidden=1 on a UI item: the engine layer took the game's own text off the screen (draw.hideNames), so the reader draws that row
      itself (art-text originalHidden), in the colour the engine reports */
   const hidden=rec.hidden===true,speech=group==='menu:talk',shown=(hidden||speech)&&/^#[0-9a-f]{6}$/i.test(rec.color||'')?rows.map(r=>({...r,color:rec.color})):rows;
   const sig=JSON.stringify([rec.text,shown,rec.localizationKey,hidden,rec.emb||0]);if(this.items.get(key)===sig)return out;this.items.set(key,sig);
   out.push({type:'artText',id:key,visible:true,source:'engine',role,text:String(rec.text||'').replace(/\n/g,''),rows:shown,sw:rec.sw,sh:rec.sh,...(hidden?{originalHidden:true}:{}),
    /* the engine told the item's box, not its glyphs: no reading can be set over a word of it */...(role==='choice'&&!rec.rects?.length?{boxOnly:true}:{}),
    ...(rec.localizationKey&&{localizationKey:rec.localizationKey}),...(typeof rec.sel==='boolean'?{selected:rec.sel}:{}),...(rec.beside===true?{beside:true}:{}),
    /* what a character says, in rows the game keeps drawn (core/alice-draw.cjs): one text, gone with the game's */...(speech?{speech:true}:{}),
    /* emb: the game drew MeguLit's text there, the reader keeps only its look-up copy */...(rec.emb?{embedded:true}:{})});
  return out;
 }
}

/* the kernel's routing of one parsed ToMe_CHARS record: 'ui' for every role but line */
const routeOf=rec=>rec&&rec.role&&rec.role!=='line'?'ui':'line';

module.exports={tableLine,EngineDraw,UiTracker,rowsOf,KrkrTransport,clearLeft,krkrControlPath,krkrControlText,keyOf,routeOf,settings,MAX};
