/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Which localStorage keys are kept in ui-state.json between launches, and the names an older MeguLit knew them by.
   A current snapshot keeps the legacy copies in sync for older MeguLit releases and sets the marker for clients that write both names. */
import {legacyStorageKeys} from './module-list.js';
export const MARK='megulit-storage-v2';
const secret=/key|token|secret|password/i;
/* Keys that only ever lived in one page's localStorage and are not kept in ui-state.json. Every other megulit- key is kept: the ones that came from
   tome- and tomoyo- were always kept. A key added later that must stay local goes here (a base name covers base-… too). */
const LOCAL_ONLY=['megulit-altt-layout','megulit-altt-subtab','megulit-anki-hud','megulit-autospeak-hint','megulit-calibration-undo','megulit-capsule',
  'megulit-daily-cat','megulit-daily-focus','megulit-first-run-folders','megulit-fp-anon','megulit-grammar-steps','megulit-home-daily','megulit-library-view','megulit-new-game-tip',
  'megulit-novel','megulit-settings-section','megulit-torch-quality'];
const localOnly=key=>LOCAL_ONLY.some(base=>key===base||key.startsWith(base+'-')||key.startsWith(base+':'));
export const persisted=key=>key.startsWith('megulit-')&&key!==MARK&&!localOnly(key);
/* the older names are carried as they are */
export const stateKey=key=>(/^(?:tome|tomoyo)-/.test(key)||persisted(key))&&!secret.test(key); // @legacy-tomoyo
/* the keys the older MeguLit that used tomoyo- knew are in the list; every kept key also has its tome- copy */
const hadTomoyoName=key=>legacyStorageKeys.some(base=>key===base||base.endsWith('-')&&key.startsWith(base))||key==='megulit-onboarding';
export function withOldNames(values){
  for(const key of Object.keys(values)){
    if(!persisted(key))continue;
    const rest=key.slice(8),tomoyo='tomoyo-'+rest,tomeTomoyo='tome-tomoyo-'+rest; // @legacy-tomoyo
    values['tome-'+rest]=values[key]; // @legacy-tomoyo
    if(hadTomoyoName(key)||Object.hasOwn(values,tomoyo))values[tomoyo]=values[key];
    if(key==='megulit-version'||Object.hasOwn(values,tomeTomoyo))values[tomeTomoyo]=values[key];
  }
  values[MARK]='1';return values;
}
