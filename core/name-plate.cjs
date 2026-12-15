// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 (owner): 设置 → 游戏中 → 读取与显示「名字牌也换成 MeguLit 的字」(gal preference hookHideNames, off by default) is the
   switch for replacing a separate name plate. Off: the game keeps its plate, whatever its engine layer or Seed says.
   On: the engine's name keys act as they are written, and the reader draws
   the name like the dialogue line (look-ups, furigana, translation).

   The kernel decides it in one place: HookNative.engineDrawProfile() hands every engine path (the control file
   %TEMP%\MeguLit\draw\<pid>.txt, the web / RPG Maker drawConfig) the profile this module returns.
     - off: each name key below is turned to its "names stay the game's" value; the profile is otherwise the same object
       content, so a game without name keys gets exactly the control file it got before this switch existed
     - on: the profile as written, plus draw.namePlates = true, which the control file carries as a line
       '#names' of its own (after every other # line; never a #cfg field: script.inc and the native readers refuse the whole
       file on an unknown #cfg field)
   A key that mixes the name with other text (a layer list "auto", CMVS's message command, the web UI hide) cannot be split here:
   its engine layer hides the name part only while the control file has the line '#names' (cfg.names for web paths). Every engine that
   reports ToMe_ENGINE_TEXT role=name hidden=1 does the same. docs/hide-layers.md "Name plates" lists who reads what. */
const plain=v=>v&&typeof v==='object'&&!Array.isArray(v);
/* draw.<key> -> its value with the name part off (undefined = leave the key as it is) */
const RULES={
 yuzuNameTitles:v=>Array.isArray(v)&&v.length?[]:undefined,
 renpyNameHide:v=>v===true?false:undefined,
 hideNames:v=>v===true?false:undefined,                          /* KiriKiri / KAG (#2030, #2055; TextRender too) */
 unityNameHide:v=>v===true?false:undefined,                      /* Unity (#2023) */
 sourceHide:v=>Number.isInteger(v)&&(v&2)?v&~2:undefined,          /* SiglusEngine / RealLive (#2025, #2075): bit 2 = name */
 layerRoles:v=>Array.isArray(v)&&v.some(e=>typeof e==='string'&&/=\s*name\s*$/.test(e))?v.filter(e=>!(typeof e==='string'&&/=\s*name\s*$/.test(e))):undefined, /* Artemis (#2018): "<ids>=name" entries; "auto" reads names=1 */
 engineTable:v=>plain(v)&&Object.hasOwn(v,'nameCg')?(({nameCg,...rest})=>rest)(v):undefined /* YU-RIS (#2081) */
};
/* the switch, from the gal preferences the kernel was configured with */
function wanted(preferences){return preferences?.hookHideNames===true;}
/* the profile every engine draw path reads (see above); the input is never changed */
function profile(p,on){
 if(!p||typeof p!=='object')return p;
 const draw=plain(p.draw)?p.draw:null;
 // The uGUI dialogue switch used to include its companion plate. Keep that
 // behavior for users who asked for it, with the native name bit explicit.
 if(on)return {...p,draw:{...draw,namePlates:true,...(draw?.unityUiHide===true&&{unityNameHide:true})}};
 if(!draw)return p;
 let next=null;
 for(const [key,rule] of Object.entries(RULES)){if(!Object.hasOwn(draw,key))continue;const v=rule(draw[key]);if(v===undefined)continue;(next??={...draw})[key]=v;}
 // Legacy Ren'Py grants all three roles together. Keep the two unrelated grants.
 if(draw.embedAll===true)Object.assign(next??={...draw},{embedAll:false,renpyChoiceHide:true,renpyBacklog:true});
 if(Object.hasOwn(draw,'namePlates'))(next??={...draw}).namePlates=false;
 return next?{...p,draw:next}:p;
}
// These message hooks blank the speaker and the line in one operation.
// The ordinary YU-RIS register streams and independent CG plates do not.
function combinedMessage(p,stream){
 return p?.engine==='majiro' && p.draw?.majiroMessage===true ||
   (p?.engine==='yuris' && p.draw?.yurisMessage===true && stream==='EmbedYURISMessage' &&
    !require('./profiles/index.cjs').loadEngine('yuris').nameLayout(p.draw));
}
module.exports={wanted,profile,combinedMessage,RULES};
