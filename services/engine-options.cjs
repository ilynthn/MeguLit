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

/* one switch: a bool key, a bit of draw.sourceHide, or a key pair; on() / off() give the draw keys it writes, read() its state */
const flag=key=>({read:d=>d[key]===true,write:(on)=>({[key]:on})});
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
const yuris=Profiles.loadEngine('yuris');
const ENGINES={
 kirikiri:[['name',flag('hideNames')],['choice',flag('krkrLinkHide')],['log',flag('krkrBacklog')]],
 yuris:[['text',flag('yurisMessage')],['name',flag('yurisName'),yuris.nameLayout],
  ['choice',flag('yurisChoice'),yuris.choiceLayout],['log',flag('yurisBacklog'),yuris.logLayout]],
 cmvs:[['name',flag('cmvsMessage')]],
 softpal:[['name',flag('softpalMessage')]],
 majiro:[['text',flag('majiroMessage')]],
 nscripter:[['text',nscripterRole('nscripterBody')],['choice',nscripterRole('nscripterChoice')]],
 siglus:[['text',bit(1)],['name',bit(2)],['choice',bit(4)],['log',bit(8)]],
 reallive:[['text',bit(1,true)],['name',bit(2,true)],['log',flag('realliveBacklog'),Profiles.loadEngine('reallive').logLayout]],
 artemis:[['name',layers('name')],['choice',layers('choice')],['log',flag('artemisBacklog')]],
 unity:[['name',flag('unityNameHide')],['choice',flag('unityChoiceHide')],['log',flag('unityBacklog')]],
 rpgmaker:webOptions('rpgmBacklog'),
 tyrano:webOptions('tyranoBacklog'),
 renpy:[['name',renpyRole('renpyNameHide')],['choice',renpyRole('renpyChoiceHide')],['log',renpyRole('renpyBacklog')]]
};
/* the name part of a switch acts only while 名字牌也换成 MeguLit 的字 is on (core/name-plate.cjs) */
const NAMED=new Set(['name','nameChoice','all']);

const dir=root=>path.join(root,'data','config','user-layers');
function load(root,key){if(!KEY.test(String(key||'')))return null;try{const v=JSON.parse(fs.readFileSync(path.join(dir(root),key+'.json'),'utf8'));return v?.schema===SCHEMA&&v.settings&&typeof v.settings==='object'?v:null;}catch{return null;}}
/* the 'user' layer of this exe for profileFor, or null */
function layer(root,key){return load(root,key)?.settings||null;}

function optionsFor(game){
 if(require('./emulator-games.cjs').emulatorOf(game.executable))
  return {engine:'yuzu',list:require('../core/yuzu-placement.cjs').options(game.emulatorTitleId)};
 const engine=Profiles.engineId(game.engine);
 return {engine,list:ENGINES[engine]||[]};
}
async function keyOf(root,game){return auto.exeKey(root,game.executable);}
/* the profile this game runs with as far as the library knows (engine layer, built-in Seed of this exe), the user layer on top */
function effective(game,key,user){return Profiles.profileFor({engine:game.engine,exe:game.executable,title:game.title,exeSha256:key,user:user||undefined});}

/* {engine, options:[{id, on, name}]}; an engine without switches has options [] */
async function read(root,game){const {engine,list}=optionsFor(game);if(!list.length)return {engine,options:[]};
 const key=await keyOf(root,game),draw=effective(game,key,layer(root,key)).draw||{};
 return {engine,options:list.filter(([, ,supported])=>!supported||supported(draw)).map(([id,rule])=>({id,on:rule.read(draw),name:NAMED.has(id)}))};}

/* values {id: bool}: only this engine's switches; the stored layer keeps its other keys */
async function save(root,game,values){const {engine,list}=optionsFor(game);if(!list.length)throw Error('ENGINE_OPTIONS_UNSUPPORTED');
 const key=await keyOf(root,game);if(!key)throw Error('GAME_NOT_FOUND');
 const stored=load(root,key),settings=structuredClone(stored?.settings||{});
 let draw={...(effective(game,key,stored?.settings).draw||{})};const own={...(settings.draw||{})};
 for(const [id,rule,supported] of list){if(typeof values?.[id]!=='boolean'||supported&&!supported(draw))continue;const part=rule.write(values[id],draw);Object.assign(draw,part);Object.assign(own,part);}
 settings.draw=own;const {value,rejected}=require('../core/profiles/domains.cjs').clean(settings);if(rejected.length)throw Error('ENGINE_OPTIONS_INVALID');
 fs.mkdirSync(dir(root),{recursive:true});const file=path.join(dir(root),key+'.json');
 fs.writeFileSync(file+'.tmp',JSON.stringify({schema:SCHEMA,engine,settings:value},null,2));fs.renameSync(file+'.tmp',file);
 return read(root,game);}

module.exports={ENGINES,dir,load,layer,read,save};
