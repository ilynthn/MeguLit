// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// node tools/build-japanese-kanji.cjs runtime/dictionaries/jmdict.json
// Build once, not during launch. Keep spellings with a Japanese reading;
// katakana-only loans would import unrelated foreign writing systems.
const fs=require('node:fs'),path=require('node:path');
const entries=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
const kanji=new Set();
for(const {readings,spellings} of entries){
 if(!readings.some(r=>/\p{Script=Hiragana}/u.test(r)))continue;
 for(const spelling of spellings)for(const ch of spelling){
  if(/\p{Unified_Ideograph}/u.test(ch))kanji.add(ch);
 }
}
const data={
 source:'JMdict © Electronic Dictionary Research and Development Group, https://www.edrdg.org/',
 license:'CC BY-SA 4.0 https://creativecommons.org/licenses/by-sa/4.0/',
 derived:'Distinct kanji from entries with hiragana readings, tools/build-japanese-kanji.cjs',
 kanji:[...kanji].sort().join('')
};
fs.writeFileSync(path.join(__dirname,'../services/original-engines/japanese-kanji.json'),JSON.stringify(data,null,2)+'\n');
