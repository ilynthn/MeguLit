/* SPDX-License-Identifier: GPL-3.0-or-later */
'use strict';
/* ui-state.json keeps the reader's localStorage between launches. The keys were once named after the project's first code name
   ("tomoyo-…", and a mirror "tome-tomoyo-…" for the version stamp); they are now "megulit-…".

   The old names are only ever read, to fill the new name. The one rule that keeps a setting from going back to an old value:
   - until a client that writes the new names has run, the old key is the one the app wrote last, so it wins and the new key is
     recomputed from it on every read;
   - the first such client stores MARK = '1' next to the keys; from then on the new key wins and an old key only fills a new key
     that is missing.
   Old keys are never deleted here, so an older MeguLit that is installed again still finds its settings. */
const MARK='megulit-storage-v2';
const LEGACY=[[/^tome-tomoyo-(.+)$/,2],[/^tomoyo-(.+)$/,1]];
const KEY=/^(?:megulit|tome|tomoyo)-[\w.-]{1,100}$/;
const SECRET=/key|token|secret|password/i;

/* the new name for an old key, or '' when the key is not one of the renamed ones; rank 2 (tome-tomoyo-) loses to rank 1 */
function currentName(key){for(const[re]of LEGACY){const m=re.exec(String(key));if(m)return 'megulit-'+m[1];}return '';}
function rank(key){for(const[re,r]of LEGACY)if(re.test(String(key)))return r;return 0;}
const isStateKey=key=>typeof key==='string'&&KEY.test(key)&&!SECRET.test(key);

function upgradeUiState(values){
  const out={...values},v2=out[MARK]==='1',best={};
  for(const[key,value]of Object.entries(values)){
    const to=currentName(key);if(!to||typeof value!=='string')continue;
    const r=rank(key);if(best[to]&&best[to].rank<=r)continue;best[to]={rank:r,value};
  }
  for(const[to,{value}]of Object.entries(best)){if(!v2||typeof out[to]!=='string')out[to]=value;}
  return out;
}

module.exports={MARK,currentName,isStateKey,upgradeUiState};
