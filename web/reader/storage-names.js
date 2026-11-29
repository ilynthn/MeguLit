/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Which localStorage keys are kept in ui-state.json between launches, and the names an older MeguLit knew them by.
   The keys are megulit-…; the project's first code name and tome- are only written as copies, so going back to an older MeguLit loses nothing,
   and megulit-storage-v2 tells the service the new names are the ones written last (services/ui-state-keys.cjs). */
import {legacyStorageKeys} from './module-list.js';
export const MARK='megulit-storage-v2';
const secret=/key|token|secret|password/i;
/* the list holds the keys that were stored under the old name; the onboarding key is built in another file */
export const persisted=key=>key==='megulit-onboarding'||legacyStorageKeys.some(base=>key===base||base.endsWith('-')&&key.startsWith(base));
/* tome- and the old name are kept as they are; a megulit- key that never had an old name stays in localStorage only */
export const stateKey=key=>(/^(?:tome|tomoyo)-/.test(key)||key.startsWith('megulit-')&&persisted(key))&&!secret.test(key); // @legacy-tomoyo
export function withOldNames(values){
  for(const key of Object.keys(values)){
    if(!key.startsWith('megulit-')||!persisted(key))continue;
    const rest=key.slice(8);values['tomoyo-'+rest]=values['tome-'+rest]=values[key]; // @legacy-tomoyo
  }
  values[MARK]='1';return values;
}
