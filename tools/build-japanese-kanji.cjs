// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// node tools/build-japanese-kanji.cjs runtime/dictionaries/jmdict.json
// Build once, not during launch. Keep spellings with a Japanese reading;
// katakana-only loans would import unrelated foreign writing systems.
const fs=require('node:fs'),path=require('node:path');
const entries=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
// Personal-name variants missing from this general dictionary.
const kanji=new Set('堯邉皋');
for(const {readings,spellings,ke_inf} of entries){
 if(!readings.some(r=>/\p{Script=Hiragana}/u.test(r)))continue;
 // Secondary spellings include historical forms without an explicit oK tag.
 // Use the primary modern orthography so e.g. 氣 does not mask Chinese.
 if(ke_inf[0]?.some(tag=>['oK','iK','rK'].includes(tag)))continue;
 for(const ch of spellings[0]||''){
  if(/\p{Unified_Ideograph}/u.test(ch))kanji.add(ch);
 }
}
const data={
 source:'JMdict © Electronic Dictionary Research and Development Group, https://www.edrdg.org/',
 license:'CC BY-SA 4.0 https://creativecommons.org/licenses/by-sa/4.0/',
 derived:'Modern primary spellings with hiragana readings plus name variants, tools/build-japanese-kanji.cjs',
 kanji:[...kanji].sort().join('')
};
fs.writeFileSync(path.join(__dirname,'../services/original-engines/japanese-kanji.json'),JSON.stringify(data,null,2)+'\n');
