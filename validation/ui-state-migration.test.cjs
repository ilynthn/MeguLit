/* SPDX-License-Identifier: GPL-3.0-or-later */
'use strict';
const {legacyNamespace:prior}=require('../web/legacy-data.js');
/* The reader's remembered settings (data/ui-state.json) moved from older keys to "megulit-…" keys.
   An upgrade must not lose a setting, an older MeguLit installed again must still find its own keys, and the file is kept once before
   the first rewrite. The key rules are in services/ui-state-keys.cjs; the file is read and written by the service (bridge.cjs). */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-ui-state-'));
process.env.MEGULIT_ROOT=root;
process.env.MEGULIT_WORK=root;
const {dispatch,cleanUiState}=require('../services/bridge.cjs');
const keys=require('../services/ui-state-keys.cjs');
const file=path.join(root,'data','ui-state.json');
const write=v=>{fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,JSON.stringify(v));};
const read=()=>JSON.parse(fs.readFileSync(file,'utf8'));
test.after(()=>fs.rmSync(root,{recursive:true,force:true}));

test('old keys fill the new names and stay where they are',()=>{
  const old={[`${prior}-gal-settings`]:'{"a":1}',[`${prior}-ui-language`]:'ja',[`tome-${prior}-version`]:'["1.4.0","d"]','tome-background':'{"x":1}'};
  const up=keys.upgradeUiState(old);
  assert.equal(up['megulit-gal-settings'],'{"a":1}');
  assert.equal(up['megulit-ui-language'],'ja');
  assert.equal(up['megulit-version'],'["1.4.0","d"]');
  for(const k of Object.keys(old))assert.equal(up[k],old[k],k+' is kept for an older MeguLit');
  assert.equal(up['megulit-background'],'{"x":1}','a key from the oldest generation is renamed too');
});
test('before a new-name client has run, the old key is the latest writer and wins every time',()=>{
  const up=keys.upgradeUiState({[`${prior}-gal-settings`]:'new','megulit-gal-settings':'stale',[`tome-${prior}-gal-settings`]:'older'});
  assert.equal(up['megulit-gal-settings'],'new');
  assert.equal(keys.upgradeUiState({[`tome-${prior}-menu-tab`]:'t'})['megulit-menu-tab'],'t');
});
test('between old names the newest generation wins',()=>{
  const up=keys.upgradeUiState({'tome-run':'3',[`tome-${prior}-run`]:'2',[`${prior}-run`]:'1'});
  assert.equal(up['megulit-run'],'1');
  assert.equal(keys.upgradeUiState({'tome-run':'3',[`tome-${prior}-run`]:'2'})['megulit-run'],'2');
  assert.equal(keys.upgradeUiState({'tome-run':'3'})['megulit-run'],'3');
});
test('the background settings read an older file and write both names',()=>{
  const {Settings}=require('../services/settings.cjs'),{upgradeUiState}=keys;
  write({'tome-background':JSON.stringify({blur:9}),'tome-menu-background':JSON.stringify({dim:12})});
  const s=new Settings(root);
  assert.equal(s.read('background').blur,9);assert.equal(s.read('panels').dim,12);
  s.save({scope:'background',values:{blur:11}});
  const file=read();
  assert.equal(JSON.parse(file['megulit-background']).blur,11);assert.equal(JSON.parse(file['tome-background']).blur,11,'an older MeguLit finds it');
  assert.equal(JSON.parse(upgradeUiState(file)['megulit-background']).blur,11);
  assert.equal(JSON.parse(file['tome-menu-background']).dim,12,'the other panel is left alone');
});
test('a copy that differs was written later by an older MeguLit and wins; equal copies change nothing',()=>{
  const same=keys.upgradeUiState({[keys.MARK]:'1',[`${prior}-gal-settings`]:'a','tome-gal-settings':'a','megulit-gal-settings':'a'});
  assert.equal(same['megulit-gal-settings'],'a');
  /* the new build ran (both names equal), then main was installed again and changed only the name it knows, then the new build again */
  const back=keys.upgradeUiState({[keys.MARK]:'1','megulit-gal-settings':'NEW','tome-gal-settings':'CHANGED'});
  assert.equal(back['megulit-gal-settings'],'CHANGED');
  const gap=keys.upgradeUiState({[keys.MARK]:'1',[`${prior}-ui-language`]:'ja'});assert.equal(gap['megulit-ui-language'],'ja');
  assert.equal(keys.upgradeUiState({'megulit-x':'n','tome-x':'3',[`${prior}-x`]:'1'})['megulit-x'],'1','of several differing copies the newest generation wins');
});
test('keys that could hold secrets or are not state keys are still dropped',()=>{
  const clean=cleanUiState({[`${prior}-ok`]:'1',[`${prior}-api-key`]:'x','megulit-token-x':'x','other-thing':'x',[`${prior}-big`]:'x'.repeat(50001),'megulit-ok':'2'});
  assert.deepEqual(Object.keys(clean).sort(),['megulit-ok',`${prior}-ok`]);
});
test('the pages send no value the service would not keep (a long reading history stays in the browser)',async()=>{
  const S=await import('../web/reader/storage-names.js'),{cleanUiState}=require('../services/bridge.cjs');
  for(const [size,kept] of [[S.MAX_VALUE,true],[S.MAX_VALUE+1,false]]){
    const value='あ'.repeat(size);
    assert.equal(S.sendable('megulit-backlog-session',value),kept);
    assert.equal('megulit-backlog-session' in cleanUiState({'megulit-backlog-session':value}),kept,'the same limit on both sides');
  }
});

test('ui_state hands the page the renamed keys; preserve_ui keeps the old file once and writes the upgraded one',async()=>{
  write({[`${prior}-gal-settings`]:'{"size":30}',[`${prior}-onboarding`]:'{"seen":true}','tome-ui-language':'zh'});
  const seen=await dispatch({action:'ui_state'});
  assert.equal(seen['megulit-gal-settings'],'{"size":30}');
  const before=fs.readFileSync(file,'utf8');
  await dispatch({action:'preserve_ui',values:seen});
  assert.equal(fs.readFileSync(file+'.pre-megulit','utf8'),before);
  const after=read();
  assert.equal(after['megulit-gal-settings'],'{"size":30}');assert.equal(after[`${prior}-gal-settings`],'{"size":30}');
  await dispatch({action:'preserve_ui',values:{...after,[`${prior}-gal-settings`]:'{"size":31}'}});
  assert.equal(fs.readFileSync(file+'.pre-megulit','utf8'),before,'the saved copy is only made once');
  assert.equal(read()['megulit-gal-settings'],'{"size":31}','an old client that kept running updates the new key too');
  assert.ok(!fs.existsSync(file+'.tmp'),'no temporary file is left');
});
test('新手引导 keeps existing aliases in sync without creating new ones',async()=>{
  write({[`${prior}-onboarding`]:JSON.stringify({launches:3})});
  await dispatch({action:'onboarding_seen'});
  let v=read();
  for(const k of ['megulit-onboarding',`${prior}-onboarding`])assert.deepEqual(JSON.parse(v[k]),{launches:3,seen:true},k);
  write({'megulit-onboarding':JSON.stringify({seen:true,launches:5}),[keys.MARK]:'1'});
  await dispatch({action:'onboarding_replay'});
  v=read();
  assert.deepEqual(JSON.parse(v['megulit-onboarding']),{seen:true,launches:5,replay:true});
  assert.equal(v[`${prior}-onboarding`],undefined);
  write({[`${prior}-onboarding`]:'not json'});
  await dispatch({action:'onboarding_seen'});
  assert.deepEqual(JSON.parse(read()['megulit-onboarding']),{seen:true});
});
test('a missing or broken file stays harmless',async()=>{
  fs.rmSync(file,{force:true});fs.rmSync(file+'.pre-megulit',{force:true});
  assert.deepEqual(typeof await dispatch({action:'ui_state'}),'object');
  await dispatch({action:'preserve_ui',values:{[`${prior}-a`]:'1'}});
  assert.equal(read()['megulit-a'],'1');assert.ok(!fs.existsSync(file+'.pre-megulit'),'nothing to keep when there was no file');
  fs.writeFileSync(file,'{broken');
  assert.doesNotThrow(()=>keys.upgradeUiState(cleanUiState(require('../services/store.cjs').readJSON(file,{}))));
});
test('a large state is not cut because each renamed key is stored beside its old one',async()=>{
  const big={};for(let i=0;i<26;i++)big[`${prior}-big-`+i]='x'.repeat(8000);
  big['tome-menu-background']='keep';
  write(big);
  const seen=await dispatch({action:'ui_state'});
  assert.equal(Object.keys(seen).filter(k=>k.startsWith('megulit-big-')).length,26);
  await dispatch({action:'preserve_ui',values:{...seen,[`${prior}-new-setting`]:'1'}});
  assert.equal(read()[`${prior}-new-setting`],'1','a key created during the session is saved');
  await dispatch({action:'onboarding_seen'});
  const after=read();
  assert.equal(after['tome-menu-background'],'keep');assert.equal(after['megulit-big-25'].length,8000);assert.ok(after[`${prior}-new-setting`]);
});
test('the marker only comes from a client that says it writes the new names, and the size limit cannot push it out',async()=>{
  write({[keys.MARK]:'1','megulit-a':'new',[`${prior}-a`]:'old'});
  const seen=await dispatch({action:'ui_state'});
  assert.equal(seen[keys.MARK],'1');
  await dispatch({action:'preserve_ui',values:seen});
  assert.equal(read()[keys.MARK],undefined,'an older client that sends the file back does not keep the marker');
  await dispatch({action:'preserve_ui',values:seen,megulitKeys:2});
  assert.equal(read()[keys.MARK],'1');
  const heavy={[`${prior}-z`]:'x'.repeat(40000),[keys.MARK]:'1'};for(let i=0;i<12;i++)heavy[`${prior}-h`+i]='y'.repeat(40000);
  assert.equal(cleanUiState(heavy)[keys.MARK],'1');
});
test('a stale lower-priority copy cannot overwrite the Japanese font size',async()=>{
  const size36=JSON.stringify({japaneseSize:36});
  write({'megulit-gal-settings':size36,[`${prior}-gal-settings`]:size36,'tome-gal-settings':JSON.stringify({japaneseSize:30})});
  const seen=await dispatch({action:'ui_state'});
  await dispatch({action:'preserve_ui',values:seen});
  const saved=read();
  assert.deepEqual([seen,saved].map(v=>JSON.parse(v['megulit-gal-settings']).japaneseSize),[36,36],'the first read and the migration on save agree');
});
test('an edit by an older client survives repeated migrations',async()=>{
  const size36=JSON.stringify({japaneseSize:36});
  write({'megulit-gal-settings':size36,[`tome-${prior}-gal-settings`]:JSON.stringify({japaneseSize:42}),'tome-gal-settings':size36});
  const seen=await dispatch({action:'ui_state'});
  await dispatch({action:'preserve_ui',values:seen});
  const reopened=await dispatch({action:'ui_state'});
  assert.deepEqual([seen,read(),reopened].map(v=>JSON.parse(v['megulit-gal-settings']).japaneseSize),[42,42,42],'reading, saving and reopening all keep the old client’s edit');
});
test('saving the reader snapshot keeps the new version stamp across releases',async()=>{
  const {withOldNames}=await import('../web/reader/storage-names.js');
  const previous=JSON.stringify(['1.4.0','old']),current=JSON.stringify(['1.4.1','new']);
  const values=withOldNames({'megulit-version':current,[`${prior}-version`]:previous,[`tome-${prior}-version`]:previous,'tome-version':previous,
    'megulit-background':'{"blur":11}',[`tome-${prior}-background`]:'{"blur":9}'});
  await dispatch({action:'preserve_ui',values,megulitKeys:2});
  const reopened=await dispatch({action:'ui_state'});
  for(const key of ['megulit-version',`${prior}-version`,`tome-${prior}-version`,'tome-version'])assert.equal(reopened[key],current,key);
  assert.equal(JSON.parse(reopened['megulit-background']).blur,11,'snapshots keep other existing aliases aligned too');
  const fresh=withOldNames({'megulit-version':current,'megulit-background':'{"blur":11}'});
  assert.equal(fresh[`tome-${prior}-version`],undefined,'a new snapshot omits the historical version stamp');
  assert.equal(fresh[`tome-${prior}-background`],undefined,'other intermediate aliases are only kept when they already exist');
});
test('dismissing onboarding clears the tutorial dot in a release that reads tome-onboarding',async()=>{
  const waiting=JSON.stringify({launches:3,seen:false});
  write({'tome-onboarding':waiting,[`tome-${prior}-onboarding`]:waiting});
  await dispatch({action:'onboarding_seen'});
  const seen=await dispatch({action:'ui_state'});
  for(const key of ['megulit-onboarding','tome-onboarding',`tome-${prior}-onboarding`])assert.deepEqual(JSON.parse(seen[key]),{launches:3,seen:true},key);
});
test('a saved background blur is read back when a higher-priority alias already exists',()=>{
  const {Settings}=require('../services/settings.cjs');
  write({[`tome-${prior}-background`]:JSON.stringify({blur:9})});
  const settings=new Settings(root);
  assert.equal(settings.read('background').blur,9);
  settings.save({scope:'background',values:{blur:11}});
  assert.equal(settings.read('background').blur,11,'reopening settings shows the saved blur');
  assert.equal(JSON.parse(read()[`tome-${prior}-background`]).blur,11,'the old release shows the same blur');
});
test('a saved panel background is read back when both higher-priority aliases already exist',()=>{
  const {Settings}=require('../services/settings.cjs');
  const image=JSON.stringify({surfaces:{menu:'image'}});
  write({[`${prior}-menu-background`]:image,[`tome-${prior}-menu-background`]:image});
  const settings=new Settings(root);
  assert.equal(settings.read('panels').surfaces.menu,'image');
  settings.save({scope:'panels',values:{'surfaces.menu':'glass'}});
  assert.equal(settings.read('panels').surfaces.menu,'glass','reopening settings shows the saved panel background');
  const saved=read();
  for(const key of [`${prior}-menu-background`,`tome-${prior}-menu-background`])assert.equal(JSON.parse(saved[key]).surfaces.menu,'glass',key);
});
test('resetting settings restores default backgrounds even with legacy aliases',async()=>{
  const {Settings}=require('../services/settings.cjs');
  const values={'megulit-background':'{"blur":9}',[`${prior}-background`]:'{"blur":9}',[`tome-${prior}-background`]:'{"blur":9}','tome-background':'{"blur":9}',
    'megulit-menu-background':'{"surfaces":{"menu":"glass"}}',[`${prior}-menu-background`]:'{"surfaces":{"menu":"glass"}}',
    [`tome-${prior}-menu-background`]:'{"surfaces":{"menu":"glass"}}','tome-menu-background':'{"surfaces":{"menu":"glass"}}','megulit-ui-language':'ja'};
  write(values);
  const settings=new Settings(root);
  assert.equal(settings.read('background').blur,9);
  assert.equal(settings.read('panels').surfaces.menu,'glass');
  const {id}=await dispatch({action:'settings_reset'});
  assert.deepEqual([settings.read('background').blur,settings.read('panels').surfaces.menu],[0,'image'],'both settings return to their defaults');
  assert.deepEqual(read(),{'megulit-ui-language':'ja'});
  await dispatch({action:'settings_reset_undo',id});
  assert.deepEqual(read(),values);
});
