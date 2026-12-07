// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 (owner): the settings page no longer offers 「Hook 模式」 (读取原文 / 内嵌 / euphoria 0.474 / 关闭); embedding is the one
   behaviour, and whether the original is hidden is the 「隐藏游戏原文」 switch. hookProfile stays as the key HookControl writes its
   route to (embed, euphoria474 for that one YU-RIS build, read when no stream can be embedded). Once for every user, a 'read' or
   'off' picked in the old menu moves to 'embed' in the global settings and in every work's saved Alt+T settings (and its history),
   so nobody is left with a stopped Hook or the original never replaced. euphoria474 and embed are kept. After this run the
   controller's own writes stand (the meta flag keeps it to one run). A locked file throws, so the flag is not set and the next start
   retries; the original file is only replaced by a complete rewrite (write to a temporary file, then rename). */
const path=require('node:path');
const {rewrite}=require('./font-follow-migration.cjs');
const FLAG='hook-profile-embed-v1';
function move(prefs){if(!prefs||typeof prefs!=='object'||!['read','off'].includes(prefs.hookProfile))return false;prefs.hookProfile='embed';return true;}
function migrateFiles(folder){
 const result={global:false,profiles:0};
 result.global=rewrite(path.join(folder,'gal-preferences.json'),move);
 rewrite(path.join(folder,'game-style-profiles.json'),doc=>{let changed=false;for(const entry of Object.values(doc.entries||{})){if(!entry||typeof entry!=='object')continue;let hit=false;if(entry.prefs&&typeof entry.prefs==='object')hit=move(entry.prefs)||hit;for(const old of Array.isArray(entry.history)?entry.history:[])if(old?.prefs)hit=move(old.prefs)||hit;if(hit){changed=true;result.profiles++;}}return changed;});
 return result;
}
function migrateHookProfile(db,root){
 if(db.prepare('SELECT value FROM meta WHERE key=?').get(FLAG))return null;
 const result=migrateFiles(path.join(root,'data','config'));
 db.prepare('INSERT INTO meta(key,value) VALUES(?,?)').run(FLAG,JSON.stringify({at:new Date().toISOString(),...result}));
 return result;
}
module.exports={FLAG,migrateHookProfile,migrateFiles,move};
