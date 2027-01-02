// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Readings the game itself prints as ruby (user, 2026-11-03: a kanji has too many readings to guess; the island's name
// is しま, not とう). Learned per work (game executable hash) so later lines without ruby read the same word the same way.
const fs=require('fs'),path=require('path');
const {reusableGameReading,realReading}=require('./game-reading.cjs');
const KANA=/[ぁ-ゟァ-ー]/,KANJI=/[\p{Script=Han}々〆]/u;
// Older script indexes included the attribute delimiters when learning kana readings.
function restoreReadings(dict) {
 return Object.fromEntries(Object.entries(dict || {})
  .filter(([, reading]) => typeof reading === 'string')
  .map(([base, reading]) => [base, reading.replace(/^(["'])([\p{Script=Hiragana}\p{Script=Katakana}ー・]+)\1$/u, '$2')])
  .filter(([base, reading]) => reusableGameReading(base, reading)));
}
class GameRuby{
 constructor(folder){this.file=folder?path.join(folder,'game-ruby.json'):null;this.works={};
  try{const v=JSON.parse(fs.readFileSync(this.file,'utf8'));if(v?.version===1&&v.works&&typeof v.works==='object')
   this.works=Object.fromEntries(Object.entries(v.works).map(([key,dict])=>[key,restoreReadings(dict)]));}catch{}}
 /* Returns the work's readings another line may use after learning this line's pairs; the line itself has its own ruby. */
 learn(key,pairs){if(!/^[a-f0-9]{64}$/.test(String(key||'')))return {};const dict=this.works[key]||(this.works[key]={});let changed=false;
  for(const [base,reading] of Array.isArray(pairs)?pairs:[]){if(typeof base!=='string'||typeof reading!=='string'||!KANJI.test(base)||!KANA.test(reading)||base.length>80||reading.length>160)continue;
   if(!reusableGameReading(base,reading))continue;
   if(dict[base]!==reading){dict[base]=reading;changed=true;}}
  const keys=Object.keys(dict);if(keys.length>3000)for(const k of keys.slice(0,keys.length-3000)){delete dict[k];changed=true;}
  if(changed){this.save();this.shared=null;}return this.dict(key);}
 /* names: the character names of the running game (reader service); a gloss beside a name is no reading of it */
 dict(key){const dict=this.works[String(key||'')],names=this.names?.();if(!dict)return {};
  if(this.shared?.dict!==dict||this.shared.names!==names)this.shared={dict,names,out:Object.fromEntries(Object.entries(dict).filter(([base,reading])=>realReading(base,reading,names)))};
  return this.shared.out;}
 save(){if(!this.file)return;clearTimeout(this.timer);this.timer=setTimeout(()=>{try{fs.mkdirSync(path.dirname(this.file),{recursive:true});fs.writeFileSync(this.file+'.tmp',JSON.stringify({version:1,works:this.works}));fs.renameSync(this.file+'.tmp',this.file);}catch{}},500);this.timer.unref?.();}
}
module.exports={GameRuby};
