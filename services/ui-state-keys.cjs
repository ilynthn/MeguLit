/* SPDX-License-Identifier: GPL-3.0-or-later */
'use strict';
const {legacyUiPrefixes,syncUiAliases}=require('../web/legacy-data.js');
const MARK='megulit-storage-v2';
const KEY=/^[\w.-]{1,100}$/;
const prefixes=['megulit-',...legacyUiPrefixes];
const SECRET=/key|token|secret|password/i;
function currentName(key){
 const prefix=legacyUiPrefixes.find(p=>key.startsWith(p)&&key.length>p.length);
 return prefix?'megulit-'+key.slice(prefix.length):'';
}
function isStateKey(key){
 if(typeof key!=='string'||SECRET.test(key))return false;
 const prefix=prefixes.find(p=>key.startsWith(p));
 return !!prefix&&KEY.test(key.slice(prefix.length));
}

// An older client may have edited only its own copy. The first matching
// generation wins even when the current key exists but is stale.
function upgradeUiState(values){
 const out={...values};
 for(const key of Object.keys(values)){
  const to=currentName(key);if(!to)continue;
  const suffix=to.slice(8);
  for(const prefix of legacyUiPrefixes){
   const value=values[prefix+suffix];
   if(typeof value==='string'){out[to]=value;break;}
  }
 }
 return out;
}
module.exports={MARK,currentName,isStateKey,upgradeUiState,syncUiAliases,legacyUiPrefixes};
