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
const layers={read:d=>Array.isArray(d.layerRoles)&&d.layerRoles.includes('auto'),write:(on,d)=>({layerRoles:[...(on?['auto']:[]),...(d.layerRoles||[]).filter(r=>r.endsWith('=log'))]})};
const webUi={read:d=>d.webUiHide===true,write:on=>({roles:on,webUiHide:on})};
const ENGINES={
 catsystem2:[['text',flag('messageWindow','placement')]],
 advhd:[['text',flag('messageWindow','placement')]],
 kirikiri:[['name',flag('hideNames')],['log',flag('backlogSignal')]],
 yuris:[['text',flag('yurisMessage')]],
 cmvs:[['name',flag('cmvsMessage')]],
 softpal:[['name',flag('softpalMessage')]],
 majiro:[['text',flag('majiroMessage')]],
 nscripter:[['text',flag('nscripterText')]],
 siglus:[['text',bit(1)],['name',bit(2)],['choice',bit(4)],['log',bit(8)]],
 reallive:[['text',bit(1,true)],['name',bit(2,true)]],
 artemis:[['nameChoice',layers],['log',flag('artemisBacklog')]],
 unity:[['name',flag('unityNameHide')],['choice',flag('unityChoiceHide')],['log',flag('unityBacklog')]],
 rpgmaker:[['nameChoice',webUi]],
 tyrano:[['nameChoice',webUi],['log',flag('tyranoBacklog')]],
 renpy:[['all',flag('embedAll')]]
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

function engineOf(game){return Profiles.engineId(game.engine);}
async function keyOf(root,game){return auto.exeKey(root,game.executable);}
/* the profile this game runs with as far as the library knows (engine layer, built-in Seed of this exe), the user layer on top */
function effective(game,key,user){return Profiles.profileFor({engine:game.engine,exe:game.executable,title:game.title,exeSha256:key,user:user||undefined});}

function missingWindow(engine,game){return ['advhd','catsystem2'].includes(engine)&&(!game.executable||!Profiles.messageWindow(engine,path.dirname(game.executable)));}
/* {engine, options:[{id, on, name}]}; an engine without switches has options [] */
async function read(root,game){const engine=engineOf(game),list=ENGINES[engine]||[];if(!list.length)return {engine,options:[]};
 if(missingWindow(engine,game))return {engine,options:[],missingWindow:true};
 const key=await keyOf(root,game),profile=effective(game,key,layer(root,key));
 return {engine,options:list.map(([id,rule])=>({id,on:rule.read(profile[rule.group||'draw']),name:NAMED.has(id)}))};}

/* values {id: bool}: only this engine's switches; the stored layer keeps its other keys */
async function save(root,game,values){const engine=engineOf(game),list=ENGINES[engine]||[];if(!list.length||missingWindow(engine,game))throw Error('ENGINE_OPTIONS_UNSUPPORTED');
 const key=await keyOf(root,game);if(!key)throw Error('GAME_NOT_FOUND');
 const stored=load(root,key),settings=structuredClone(stored?.settings||{});
 const profile=effective(game,key,stored?.settings);
 for(const [id,rule] of list){
  if(typeof values?.[id]!=='boolean')continue;
  const group=rule.group||'draw',current={...profile[group],...settings[group]};
  settings[group]={...settings[group],...rule.write(values[id],current)};
 }
 const {value,rejected}=require('../core/profiles/domains.cjs').clean(settings);if(rejected.length)throw Error('ENGINE_OPTIONS_INVALID');
 fs.mkdirSync(dir(root),{recursive:true});const file=path.join(dir(root),key+'.json');
 fs.writeFileSync(file+'.tmp',JSON.stringify({schema:SCHEMA,engine,settings:value},null,2));fs.renameSync(file+'.tmp',file);
 return read(root,game);}

module.exports={ENGINES,dir,load,layer,read,save};
