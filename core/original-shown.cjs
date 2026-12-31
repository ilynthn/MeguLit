// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Is a game's original text to stay on screen? (隐藏游戏原文 off). The player's own choice in that game (`originalShown` of its entry in
   game-style-profiles.json) says so; without one, the global switch. The global off counts only for a player who starts the hooks
   themselves (绑定后自动启动 Hook off): with the automatic start every game hides until it is told not to (#2893). */
const fs=require('node:fs'),path=require('node:path');
const globally=prefs=>prefs?.hookAutoStart===false&&prefs.hookHide===false;
const shown=(entry,prefs)=>typeof entry?.originalShown==='boolean'?entry.originalShown:globally(prefs);
/* the entry with that choice; 'hidden' is only written down where the global switch says otherwise */
function choose(entry,value,prefs){
 const {originalShown,...rest}=entry;
 return value?{...rest,originalShown:true}:globally(prefs)?{...rest,originalShown:false}:rest;
}
function stored(folder){try{return JSON.parse(fs.readFileSync(path.join(folder,'gal-preferences.json'),'utf8').replace(/^\uFEFF/,''))||{};}catch{return {};}}
module.exports={globally,shown,choose,stored};
