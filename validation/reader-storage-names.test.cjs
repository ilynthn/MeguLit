/* SPDX-License-Identifier: GPL-3.0-or-later */
'use strict';
const {legacyNamespace:prior}=require('../web/legacy-data.js');
/* Which localStorage keys the pages keep in ui-state.json, and the copies written under the older names (web/reader/storage-names.js). */
const test=require('node:test'),assert=require('node:assert/strict');
const load=()=>import('../web/reader/storage-names.js');

test('the keys that were kept before are kept; keys that never were stay in localStorage only',async()=>{
  const {stateKey,persisted}=await load();
  for(const key of ['megulit-run','megulit-gal-settings','megulit-ui-language','megulit-menu-scroll-text','megulit-onboarding','megulit-background','megulit-menu-background','megulit-library-wall','megulit-log-settings','megulit-difficulty-override'])assert.ok(stateKey(key)&&persisted(key),key);
  for(const key of ['megulit-daily-focus','megulit-library-view','megulit-novel-reader','megulit-novel-web-recent','megulit-settings-section','megulit-anki-hud-dock','megulit-storage-v2'])assert.equal(stateKey(key),false,key);
  assert.ok(stateKey('tome-background')&&stateKey(`${prior}-run`),'older names are carried as they are');
  assert.equal(stateKey('megulit-api-key'),false);assert.equal(stateKey('tome-token'),false);
});
test('a saved key keeps its ToMe copy and the file is marked',async()=>{
  const {withOldNames,MARK}=await load();
  const out=withOldNames({'megulit-run':'a','megulit-daily-focus':'x','tome-background':'b'});
  assert.equal(out[`${prior}-run`],undefined);assert.equal(out['tome-run'],'a');assert.equal(out[MARK],'1');
  assert.equal(out[`${prior}-daily-focus`],undefined);assert.equal(out['tome-background'],'b');
  const more=withOldNames({'megulit-library-wall':'on','megulit-ui-language':'ja'});
  assert.equal(more['tome-library-wall'],'on','every kept key gets its tome- copy');assert.equal(more[`${prior}-library-wall`],undefined);
  assert.equal(more[`${prior}-ui-language`],undefined);
});

test('fresh reader settings do not create retired project keys',async()=>{
  const {withOldNames}=await load();
  const keys=Object.keys(withOldNames({'megulit-run':'a','megulit-ui-language':'ja','megulit-version':'1','megulit-onboarding':'{}'}));
  assert.deepEqual(keys.filter(k=>!/^megulit-|^tome-(?:run|ui-language|version|onboarding)$/.test(k)),[]);
});
