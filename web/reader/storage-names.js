/* SPDX-License-Identifier: GPL-3.0-or-later */
import {legacyUiPrefixes,syncUiAliases} from '../legacy-data.js';
export const MARK='megulit-storage-v2';
const secret=/key|token|secret|password/i;
/* Keys that only ever lived in one page's localStorage and are not kept in ui-state.json. Every other megulit- key is kept: a key added later that must stay local goes here (a base name covers base-… too). */
const LOCAL_ONLY=['megulit-altt-layout','megulit-altt-subtab','megulit-anki-hud','megulit-autospeak-hint','megulit-calibration-undo','megulit-capsule',
  'megulit-daily-cat','megulit-daily-focus','megulit-first-run-folders','megulit-fp-anon','megulit-grammar-steps','megulit-home-daily','megulit-library-view','megulit-new-game-tip',
  'megulit-novel','megulit-settings-section','megulit-torch-quality'];
const localOnly=key=>LOCAL_ONLY.some(base=>key===base||key.startsWith(base+'-')||key.startsWith(base+':'));
export const persisted=key=>key.startsWith('megulit-')&&key!==MARK&&!localOnly(key);
export const stateKey=key=>(legacyUiPrefixes.some(p=>key.startsWith(p))||persisted(key))&&!secret.test(key);
export function withOldNames(values){
  for(const key of Object.keys(values))if(persisted(key))syncUiAliases(values,key.slice(8),values[key]);
  values[MARK]='1';return values;
}
