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
/* 2026-12-24: the whole reading history (megulit-backlog-session, up to 2000 lines) went along with every setting; past the service's
   request limit the call failed and the home page did not start. The service never stored a value longer than this (services/bridge.cjs
   cleanUiState), so it is not sent: the history is kept, whole, in localStorage, where the log reads it. */
export const MAX_VALUE=50000;
export const sendable=(key,value)=>stateKey(key)&&typeof value==='string'&&value.length<=MAX_VALUE;
export function withOldNames(values){
  for(const key of Object.keys(values))if(persisted(key))syncUiAliases(values,key.slice(8),values[key]);
  values[MARK]='1';return values;
}
