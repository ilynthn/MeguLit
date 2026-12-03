// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Japanese line default: Noto Sans JP, bundled in web/fonts (SIL OFL 1.1). The old default, MS Gothic ('originalGothic'), is drawn
   from the bitmap strikes inside the font at 22 px and under, which reads as another, monospaced font next to a larger line
   (owner, 2026-12-03, ひぐらしのなく頃に奉 綿流し編). Every saved settings object carried the old default, so once for every user a
   Japanese font still on it moves to Noto Sans JP: the global session settings, the home page's text preset and every work's saved
   Alt+T settings (and its history).
   What tells a default from a choice: Alt+T writes japaneseFontSource 'user' with a font picked by hand, so an 'originalGothic'
   saved with that mark is the user's MS Gothic and is kept. Without the mark the value is the old default, or what "follow the
   game's font" fell back to; the home page's text preset never writes the mark, so MS Gothic picked there before this run cannot be
   told apart and is treated as the old default. Any other font is kept, and so is anything picked after the run (the meta flag keeps
   it to one run). A font the game reports is applied again when the game is bound, so a work that really draws with MS Gothic gets it
   back from the game. A locked file throws, so the flag is not set and the next start retries; the original file is only replaced by
   a complete rewrite (write to a temporary file, then rename). */
const path=require('node:path');
const {rewrite}=require('./font-follow-migration.cjs');
const FLAG='japanese-font-noto-v1',OLD_DEFAULT='originalGothic',NEW_DEFAULT='notoSansJP';
function move(prefs){if(!prefs||typeof prefs!=='object'||prefs.japaneseFont!==OLD_DEFAULT||prefs.japaneseFontSource==='user')return false;prefs.japaneseFont=NEW_DEFAULT;return true;}
function migrateFiles(folder){
 const result={global:false,preset:false,profiles:0};
 result.global=rewrite(path.join(folder,'gal-preferences.json'),move);
 result.preset=rewrite(path.join(folder,'text-defaults.json'),move);
 rewrite(path.join(folder,'game-style-profiles.json'),doc=>{let changed=false;for(const entry of Object.values(doc.entries||{})){if(!entry||typeof entry!=='object')continue;let hit=false;if(entry.prefs&&typeof entry.prefs==='object')hit=move(entry.prefs)||hit;for(const old of Array.isArray(entry.history)?entry.history:[])if(old?.prefs)hit=move(old.prefs)||hit;if(hit){changed=true;result.profiles++;}}return changed;});
 return result;
}
function migrateJapaneseFont(db,root){
 if(db.prepare('SELECT value FROM meta WHERE key=?').get(FLAG))return null;
 const result=migrateFiles(path.join(root,'data','config'));
 db.prepare('INSERT INTO meta(key,value) VALUES(?,?)').run(FLAG,JSON.stringify({at:new Date().toISOString(),...result}));
 return result;
}
module.exports={FLAG,OLD_DEFAULT,NEW_DEFAULT,migrateJapaneseFont,migrateFiles,move};
