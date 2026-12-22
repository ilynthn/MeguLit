// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-11 (1.4.38 notes: 「这些都默认关闭，在游戏设置里打开」) the engine switches a player turns on for one game in its detail page:
   which part of the dialogue box the engine layer hands to MeguLit (name plate, choices, backlog, the message itself).
   Only keys core/profiles/defaults.cjs already has; each engine lists the ones its engine layer reads. The choice is stored
   per program (data/config/user-layers/<exe SHA-256>.json, {schema, engine, settings}) and is the profile layer 'user'
   (core/profiles/index.cjs: over the official layers, under the step-down), so it holds for every launch of this exe and
   nothing else: not the Seed, not the engine layer, not other games of the engine. */
const fs=require('node:fs'),path=require('node:path');
const Profiles=require('../core/profiles/index.cjs'),auto=require('../core/auto-profile.cjs');
const SCHEMA=1,KEY=/^[0-9a-f]{64}$/;

/* Switches edit draw permissions unless a rule names another profile group. */
const flag=(key,group='draw')=>({group,read:d=>d[key]===true,write:(on)=>({[key]:on})});
const bit=(n,probe)=>({read:d=>(Number(d.sourceHide)&n)!==0,write:(on,d)=>{const mask=on?(Number(d.sourceHide)|0)|n:(Number(d.sourceHide)|0)&~n;
 return probe?{sourceHide:mask,sourceHideProbe:mask!==0}:{sourceHide:mask};}});
function layers(role){
 const key='auto-'+role,other=role==='name'?'auto-choice':'auto-name';
 return {read:d=>d.layerRoles?.some(r=>r==='auto'||r===key)===true,write(on,d){
  const keep=new Set((d.layerRoles||[]).filter(r=>r!==key));
  if(keep.delete('auto'))keep.add(other);
  if(on)keep.add(key);
  return {layerRoles:[...keep]};
 }};
}
// A pre-split grant only covered IET scripts. Never convert an inactive grant
// into a new explicit permission when saving a different role.
function artemisDraw(draw,folder){
 const roles=draw.layerRoles,engine=Profiles.loadEngine('artemis');
 const old=roles.includes('auto')&&!engine.layerRoles(folder,false)?.length;
 const oldLog=draw.artemisBacklog&&!roles.includes('auto-log')&&!roles.some(r=>r.endsWith('=log'))&&!engine.backlogRoles(folder,false).length;
 return {...draw,layerRoles:old?roles.filter(r=>r!=='auto'):roles,artemisBacklog:draw.artemisBacklog&&!oldLog};
}
const artemisLog={read:d=>d.artemisBacklog,write(on,d){
 const roles=d.layerRoles.filter(r=>r!=='auto-log');
 if(on)roles.push('auto-log');
 return {artemisBacklog:on,layerRoles:roles};
}};
// Preserve the other roles when one part of a legacy combined permission changes.
function splitGrant(legacy,keys){
 const enabled=d=>d[legacy]===true&&(legacy!=='webUiHide'||d.roles===true);
 return key=>({read:d=>d[key]===true||enabled(d),write(on,d){
  const part={};
  if(d[legacy]){part[legacy]=false;for(const k of keys)part[k]=d[k]===true||enabled(d);}
  part[key]=on;return part;
 }});
}
const webUi=splitGrant('webUiHide',['webNameHide','webChoiceHide']);
const webOptions=log=>[['name',webUi('webNameHide')],['choice',webUi('webChoiceHide')],['log',flag(log)]];
const renpyRole=splitGrant('embedAll',['renpyNameHide','renpyChoiceHide','renpyBacklog']);
const nscripterRole=splitGrant('nscripterText',['nscripterBody','nscripterChoice']);
const cmvsRole=splitGrant('cmvsMessage',['cmvsName','cmvsChoice']);
// The old switch only reports history visibility. Show it as enabled without
// granting row hiding until the player explicitly turns the new switch on.
const krkrLog=splitGrant('backlogSignal',['krkrBacklog'])('krkrBacklog');
const yuris=Profiles.loadEngine('yuris'),cmvs=Profiles.loadEngine('cmvs'),majiro=Profiles.loadEngine('majiro');
const ENGINES={
 catsystem2:[['text',flag('messageWindow','placement')]],
 advhd:[['text',flag('messageWindow','placement')]],
 kirikiri:[['name',flag('hideNames')],['choice',flag('krkrLinkHide')],['log',krkrLog]],
 yuris:[['text',flag('yurisMessage')],['name',flag('yurisName'),yuris.nameLayout],
  ['choice',flag('yurisChoice'),yuris.choiceLayout],['log',flag('yurisBacklog'),yuris.logLayout]],
 cmvs:[['name',cmvsRole('cmvsName')],['choice',cmvsRole('cmvsChoice'),cmvs.choiceLayout],['log',flag('cmvsBacklog'),cmvs.logLayout]],
 softpal:[['name',flag('softpalMessage')]],
 majiro:[['text',flag('majiroMessage')],['name',flag('majiroName'),majiro.nameLayout],
  ['choice',flag('majiroChoice'),majiro.choiceLayout],['log',flag('majiroBacklog'),majiro.logLayout]],
 nscripter:[['text',nscripterRole('nscripterBody')],['choice',nscripterRole('nscripterChoice')],
  ['log',flag('nscripterBacklog'),Profiles.loadEngine('nscripter').logLayout]],
 siglus:[['text',bit(1)],['name',bit(2)],['choice',bit(4)],['log',bit(8)]],
 reallive:[['text',bit(1,true)],['name',bit(2,true)],['log',flag('realliveBacklog'),Profiles.loadEngine('reallive').logLayout]],
 artemis:[['name',layers('name')],['choice',layers('choice')],['log',artemisLog]],
 unity:[['name',flag('unityNameHide')],['choice',flag('unityChoiceHide')],['log',flag('unityBacklog')]],
 rpgmaker:webOptions('rpgmBacklog'),
 tyrano:webOptions('tyranoBacklog'),
 renpy:[['name',renpyRole('renpyNameHide')],['choice',renpyRole('renpyChoiceHide')],['log',renpyRole('renpyBacklog')]]
};
/* the name part of a switch acts only while 名字牌也换成 MeguLit 的字 is on (core/name-plate.cjs) */
const NAMED=new Set(['name','nameChoice','all']);

const dir=root=>path.join(root,'data','config','user-layers');
function load(root,key){if(!KEY.test(String(key||'')))return null;try{const v=JSON.parse(fs.readFileSync(path.join(dir(root),key+'.json'),'utf8'));if(v?.schema!==SCHEMA||!v.settings||typeof v.settings!=='object')return null;
 // Early builds saved the placement option as a draw permission. Migrate only in memory until the next save.
 const {settings}=v;
 if(typeof settings.draw?.messageWindow==='boolean'){
  settings.placement??={};settings.placement.messageWindow??=settings.draw.messageWindow;
  delete settings.draw.messageWindow;
 }
 return v;}catch{return null;}}
/* the 'user' layer of this exe for profileFor, or null */
function layer(root,key){return load(root,key)?.settings||null;}

function optionsFor(game){
 if(require('./emulator-games.cjs').emulatorOf(game.executable))
  return {engine:'yuzu',list:require('../core/yuzu-placement.cjs').options(game.emulatorTitleId)};
 const engine=Profiles.engineId(game.engine);
 return {engine,list:ENGINES[engine]||[]};
}
async function keyOf(root,game){return auto.exeKey(root,game.executable);}
/* 2026-12-22 the engine file's advice for a game nobody calibrated (core/profiles/engines/kirikiri.cjs `uncalibrated`) asks KiriKiri for
   its backlog signal. The old 回想 switch was that same key, set by the player or by a diff; advice alone is not a switch anybody
   turned on, so the row shows off until the player turns it on. Once the player sets the row, it is the player's: saving goes on
   from the running profile, as it does from an old switch (on = the rows and the signal, off = neither). */
function unadvised(profile){
 if(profile.draw?.backlogSignal!==true||!profile.layers.split('+').includes('engine-uncalibrated')||
    Object.hasOwn(profile.application?.values||{},'draw.backlogSignal'))return profile;
 return {...profile,draw:{...profile.draw,backlogSignal:false}};
}
/* the profile this game runs with as far as the library knows (engine layer, built-in Seed of this exe), the user layer on top */
function effective(game,key,user){
 const profile=Profiles.profileFor({engine:game.engine,exe:game.executable,title:game.title,exeSha256:key,user:user||undefined});
 return profile.engine==='artemis'&&game.executable?{...profile,draw:artemisDraw(profile.draw,path.dirname(game.executable))}:profile;
}

function missingWindow(engine,game){return ['advhd','catsystem2'].includes(engine)&&(!game.executable||!Profiles.messageWindow(engine,path.dirname(game.executable)));}
/* {engine, options:[{id, on, name}]}; an engine without switches has options [] */
async function read(root,game){const {engine,list}=optionsFor(game);if(!list.length)return {engine,options:[]};
 if(missingWindow(engine,game))return {engine,options:[],missingWindow:true};
 const key=await keyOf(root,game),profile=unadvised(effective(game,key,layer(root,key)));
 return {engine,options:list.filter(([, ,supported])=>!supported||supported(profile.draw)).map(([id,rule])=>({id,on:rule.read(profile[rule.group||'draw']),name:NAMED.has(id)}))};}

/* values {id: bool}: only this engine's switches; the stored layer keeps its other keys */
async function save(root,game,values){const {engine,list}=optionsFor(game);if(!list.length||missingWindow(engine,game))throw Error('ENGINE_OPTIONS_UNSUPPORTED');
 const key=await keyOf(root,game);if(!key)throw Error('GAME_NOT_FOUND');
 const stored=load(root,key),settings=structuredClone(stored?.settings||{});
 const profile=effective(game,key,stored?.settings);
 if(engine==='artemis'&&settings.draw?.layerRoles)settings.draw.layerRoles=profile.draw.layerRoles;
 for(const [id,rule,supported] of list){
  if(typeof values?.[id]!=='boolean'||supported&&!supported(profile.draw))continue;
  const group=rule.group||'draw',current={...profile[group],...settings[group]};
  settings[group]={...settings[group],...rule.write(values[id],current)};
 }
 const {value,rejected}=require('../core/profiles/domains.cjs').clean(settings);if(rejected.length)throw Error('ENGINE_OPTIONS_INVALID');
 fs.mkdirSync(dir(root),{recursive:true});const file=path.join(dir(root),key+'.json');
 fs.writeFileSync(file+'.tmp',JSON.stringify({schema:SCHEMA,engine,settings:value},null,2));fs.renameSync(file+'.tmp',file);
 return read(root,game);}

module.exports={ENGINES,dir,load,layer,read,save};
