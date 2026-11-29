/* SPDX-License-Identifier: GPL-3.0-or-later */
'use strict';
/* ui-state.json keeps the reader's localStorage between launches. The keys were once named after the project's earlier code names
   ("tome-…", then "tomoyo-…", and "tome-tomoyo-…" for the version stamp); they are now "megulit-…".

   Every writer that knows the new names writes the old names too, with the same value (web/reader/storage-names.js, services/settings.cjs),
   so the old keys are only ever read, to fill a new key that is missing, and never deleted. One rule keeps a setting from going back to an
   old value: when an old key differs from the new one, an older MeguLit (which only knows the old names) wrote last, so the old value wins
   and the new key follows it. Of several old names the newest generation wins (tomoyo-, then tome-tomoyo-, then tome-).
   MARK is stored by the clients that write both names; it is only kept for them, the rule above does not depend on it. */
const MARK='megulit-storage-v2';
const LEGACY=[[/^tome-tomoyo-(.+)$/,2],[/^tomoyo-(.+)$/,1],[/^tome-(.+)$/,3]];
const KEY=/^(?:megulit|tome|tomoyo)-[\w.-]{1,100}$/;
const SECRET=/key|token|secret|password/i;

/* the new name for an old key, or '' when the key is not one of the renamed ones; a lower rank wins: tomoyo- over tome-tomoyo- over tome- */
function currentName(key){for(const[re]of LEGACY){const m=re.exec(String(key));if(m)return 'megulit-'+m[1];}return '';}
function rank(key){for(const[re,r]of LEGACY)if(re.test(String(key)))return r;return 0;}
const isStateKey=key=>typeof key==='string'&&KEY.test(key)&&!SECRET.test(key);

function upgradeUiState(values){
  const out={...values},copies={};
  for(const[key,value]of Object.entries(values)){
    const to=currentName(key);if(!to||typeof value!=='string')continue;
    (copies[to]||(copies[to]=[])).push({rank:rank(key),value});
  }
  for(const[to,list]of Object.entries(copies)){
    list.sort((x,y)=>x.rank-y.rank);
    if(typeof out[to]!=='string'){out[to]=list[0].value;continue;}
    const later=list.find(c=>c.value!==out[to]);if(later)out[to]=later.value;
  }
  return out;
}

module.exports={MARK,currentName,isStateKey,upgradeUiState};
