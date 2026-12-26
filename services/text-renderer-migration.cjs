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
function migrateFiles(folder){
 const result={global:rewrite(path.join(folder,'gal-preferences.json'),move),profiles:0};
 rewrite(path.join(folder,'game-style-profiles.json'),doc=>{
  for(const entry of Object.values(doc.entries||{}))if([entry,...Array.isArray(entry?.history)?entry.history:[]].filter(part=>move(part?.prefs)).length)result.profiles++;
  return result.profiles>0;
 });
 return result;
}
function migrateTextRenderer(db,root){
 if(db.prepare('SELECT value FROM meta WHERE key=?').get(FLAG))return null;
 const result=migrateFiles(path.join(root,'data','config'));
 db.prepare('INSERT INTO meta(key,value) VALUES(?,?)').run(FLAG,JSON.stringify({at:new Date().toISOString(),...result}));
 return result;
}
module.exports={FLAG,migrateTextRenderer,migrateFiles};
