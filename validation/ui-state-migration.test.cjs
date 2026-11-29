/* SPDX-License-Identifier: GPL-3.0-or-later */
'use strict';
/* The reader's remembered settings (data/ui-state.json) moved from "tomoyo-…" keys to "megulit-…" keys.
   An upgrade must not lose a setting, an older MeguLit installed again must still find its own keys, and the file is kept once before
   the first rewrite. The key rules are in services/ui-state-keys.cjs; the file is read and written by the service (bridge.cjs). */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-ui-state-'));
process.env.MEGULIT_ROOT=root;
const {dispatch,cleanUiState}=require('../services/bridge.cjs');
const keys=require('../services/ui-state-keys.cjs');
const file=path.join(root,'data','ui-state.json');
const write=v=>{fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,JSON.stringify(v));};
const read=()=>JSON.parse(fs.readFileSync(file,'utf8'));
test.after(()=>fs.rmSync(root,{recursive:true,force:true}));

test('old keys fill the new names and stay where they are',()=>{
  const old={'tomoyo-gal-settings':'{"a":1}','tomoyo-ui-language':'ja','tome-tomoyo-version':'["1.4.0","d"]','tome-background':'{"x":1}'};
  const up=keys.upgradeUiState(old);
  assert.equal(up['megulit-gal-settings'],'{"a":1}');
  assert.equal(up['megulit-ui-language'],'ja');
  assert.equal(up['megulit-version'],'["1.4.0","d"]');
  for(const k of Object.keys(old))assert.equal(up[k],old[k],k+' is kept for an older MeguLit');
  assert.equal(up['megulit-background'],'{"x":1}','a tome- key that was never a tomoyo- key is renamed too');
});
test('before a new-name client has run, the old key is the latest writer and wins every time',()=>{
  const up=keys.upgradeUiState({'tomoyo-gal-settings':'new','megulit-gal-settings':'stale','tome-tomoyo-gal-settings':'older'});
  assert.equal(up['megulit-gal-settings'],'new');
  assert.equal(keys.upgradeUiState({'tome-tomoyo-menu-tab':'t'})['megulit-menu-tab'],'t');
});
test('between old names the newest generation wins: tomoyo- over tome-tomoyo- over tome-',()=>{
  const up=keys.upgradeUiState({'tome-run':'3','tome-tomoyo-run':'2','tomoyo-run':'1'});
  assert.equal(up['megulit-run'],'1');
  assert.equal(keys.upgradeUiState({'tome-run':'3','tome-tomoyo-run':'2'})['megulit-run'],'2');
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
  const same=keys.upgradeUiState({[keys.MARK]:'1','tomoyo-gal-settings':'a','tome-gal-settings':'a','megulit-gal-settings':'a'});
  assert.equal(same['megulit-gal-settings'],'a');
  /* the new build ran (both names equal), then main was installed again and changed only the name it knows, then the new build again */
  const back=keys.upgradeUiState({[keys.MARK]:'1','megulit-gal-settings':'NEW','tome-gal-settings':'CHANGED'});
  assert.equal(back['megulit-gal-settings'],'CHANGED');
  const gap=keys.upgradeUiState({[keys.MARK]:'1','tomoyo-ui-language':'ja'});assert.equal(gap['megulit-ui-language'],'ja');
  assert.equal(keys.upgradeUiState({'megulit-x':'n','tome-x':'3','tomoyo-x':'1'})['megulit-x'],'1','of several differing copies the newest generation wins');
});
test('keys that could hold secrets or are not state keys are still dropped',()=>{
  const clean=cleanUiState({'tomoyo-ok':'1','tomoyo-api-key':'x','megulit-token-x':'x','other-thing':'x','tomoyo-big':'x'.repeat(50001),'megulit-ok':'2'});
  assert.deepEqual(Object.keys(clean).sort(),['megulit-ok','tomoyo-ok']);
});
test('ui_state hands the page the renamed keys; preserve_ui keeps the old file once and writes the upgraded one',async()=>{
  write({'tomoyo-gal-settings':'{"size":30}','tomoyo-onboarding':'{"seen":true}','tome-ui-language':'zh'});
  const seen=await dispatch({action:'ui_state'});
  assert.equal(seen['megulit-gal-settings'],'{"size":30}');
  const before=fs.readFileSync(file,'utf8');
  await dispatch({action:'preserve_ui',values:seen});
  assert.equal(fs.readFileSync(file+'.pre-megulit','utf8'),before);
  const after=read();
  assert.equal(after['megulit-gal-settings'],'{"size":30}');assert.equal(after['tomoyo-gal-settings'],'{"size":30}');
  await dispatch({action:'preserve_ui',values:{...after,'tomoyo-gal-settings':'{"size":31}'}});
  assert.equal(fs.readFileSync(file+'.pre-megulit','utf8'),before,'the saved copy is only made once');
  assert.equal(read()['megulit-gal-settings'],'{"size":31}','an old client that kept running updates the new key too');
  assert.ok(!fs.existsSync(file+'.tmp'),'no temporary file is left');
});
test('the 新手引导 record is read from either name and written to both',async()=>{
  write({'tomoyo-onboarding':JSON.stringify({launches:3})});
  await dispatch({action:'onboarding_seen'});
  let v=read();
  for(const k of ['megulit-onboarding','tomoyo-onboarding'])assert.deepEqual(JSON.parse(v[k]),{launches:3,seen:true},k);
  write({'megulit-onboarding':JSON.stringify({seen:true,launches:5}),[keys.MARK]:'1'});
  await dispatch({action:'onboarding_replay'});
  v=read();
  for(const k of ['megulit-onboarding','tomoyo-onboarding'])assert.deepEqual(JSON.parse(v[k]),{seen:true,launches:5,replay:true},k);
  write({'tomoyo-onboarding':'not json'});
  await dispatch({action:'onboarding_seen'});
  assert.deepEqual(JSON.parse(read()['megulit-onboarding']),{seen:true});
});
test('a missing or broken file stays harmless',async()=>{
  fs.rmSync(file,{force:true});fs.rmSync(file+'.pre-megulit',{force:true});
  assert.deepEqual(typeof await dispatch({action:'ui_state'}),'object');
  await dispatch({action:'preserve_ui',values:{'tomoyo-a':'1'}});
  assert.equal(read()['megulit-a'],'1');assert.ok(!fs.existsSync(file+'.pre-megulit'),'nothing to keep when there was no file');
  fs.writeFileSync(file,'{broken');
  assert.doesNotThrow(()=>keys.upgradeUiState(cleanUiState(require('../services/store.cjs').readJSON(file,{}))));
});
test('a large state is not cut because each renamed key is stored beside its old one',async()=>{
  const big={};for(let i=0;i<26;i++)big['tomoyo-big-'+i]='x'.repeat(8000);
  big['tome-menu-background']='keep';
  write(big);
  const seen=await dispatch({action:'ui_state'});
  assert.equal(Object.keys(seen).filter(k=>k.startsWith('megulit-big-')).length,26);
  await dispatch({action:'preserve_ui',values:{...seen,'tomoyo-new-setting':'1'}});
  assert.equal(read()['tomoyo-new-setting'],'1','a key created during the session is saved');
  await dispatch({action:'onboarding_seen'});
  const after=read();
  assert.equal(after['tome-menu-background'],'keep');assert.equal(after['megulit-big-25'].length,8000);assert.ok(after['tomoyo-new-setting']);
});
test('the marker only comes from a client that says it writes the new names, and the size limit cannot push it out',async()=>{
  write({[keys.MARK]:'1','megulit-a':'new','tomoyo-a':'old'});
  const seen=await dispatch({action:'ui_state'});
  assert.equal(seen[keys.MARK],'1');
  await dispatch({action:'preserve_ui',values:seen});
  assert.equal(read()[keys.MARK],undefined,'an older client that sends the file back does not keep the marker');
  await dispatch({action:'preserve_ui',values:seen,megulitKeys:2});
  assert.equal(read()[keys.MARK],'1');
  const heavy={'tomoyo-z':'x'.repeat(40000),[keys.MARK]:'1'};for(let i=0;i<12;i++)heavy['tomoyo-h'+i]='y'.repeat(40000);
  assert.equal(cleanUiState(heavy)[keys.MARK],'1');
});
test('the language of an imported older install is read from either key',()=>{
  const src=fs.readFileSync(path.join(__dirname,'..','services','store.cjs'),'utf8');
  assert.match(src,/megulit-ui-language/);assert.match(src,/tomoyo-ui-language/);
});
