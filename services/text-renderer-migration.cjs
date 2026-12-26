// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-27: the settings page no longer offers 「文字显示」 (阅读窗口 / 画进游戏画面). 阅读窗口 was the default until 2026-11-15 and was
   written with any save of that page, so many older installs still carry it. The game's text is hidden there all the same, but the engine's
   places are not used: a line vanished while it was read (千恋＊万花（千恋万花）), and the game's own backlog stood empty. MeguLit's text in the
   game's place is the one embedded display; the floating box is a switch of its own. Once for every user a saved 'overlay' is taken out of
   the global settings and of every work's saved settings (and its history), which leaves the default; any other value stays. A locked file
   throws, so the flag is not set and the next start tries again; the file is only replaced by a complete rewrite. */
const path=require('node:path');
const {rewrite}=require('./font-follow-migration.cjs');
const FLAG='text-renderer-in-place-v1';
function move(prefs){if(!prefs||typeof prefs!=='object'||prefs.textRenderer!=='overlay')return false;delete prefs.textRenderer;return true;}
/* 2026-12-27: 「译文放不下时自动缩小」 was on by default and written with every save, so a saved `true` says nothing about the user. It is off
   by default now: taken out once, in the same places. Who switches it on afterwards keeps it. */
const FIT_FLAG='translation-keeps-size-v1';
function keepSize(prefs){if(!prefs||typeof prefs!=='object'||prefs.translationAutoShrink!==true)return false;delete prefs.translationAutoShrink;return true;}
function migrateFiles(folder,move){
 const result={global:rewrite(path.join(folder,'gal-preferences.json'),move),profiles:0};
 rewrite(path.join(folder,'game-style-profiles.json'),doc=>{
  for(const entry of Object.values(doc.entries||{}))if([entry,...Array.isArray(entry?.history)?entry.history:[]].filter(part=>move(part?.prefs)).length)result.profiles++;
  return result.profiles>0;
 });
 return result;
}
function once(db,root,flag,move){
 if(db.prepare('SELECT value FROM meta WHERE key=?').get(flag))return null;
 const result=migrateFiles(path.join(root,'data','config'),move);
 db.prepare('INSERT INTO meta(key,value) VALUES(?,?)').run(flag,JSON.stringify({at:new Date().toISOString(),...result}));
 return result;
}
const migrateTextRenderer=(db,root)=>once(db,root,FLAG,move),migrateTranslationFit=(db,root)=>once(db,root,FIT_FLAG,keepSize);
module.exports={FLAG,FIT_FLAG,migrateTextRenderer,migrateTranslationFit};
