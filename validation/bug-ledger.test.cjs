// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* The bug ledger and the property-test helper it counts (tools/bug-ledger.cjs, validation/helpers/prop.cjs):
   - every bug id a validation/prop-*.test.cjs names is a row of docs/bug-ledger.md, and that row says it has a property test
     (the ledger was regenerated after the test was added; CI checks out two commits, so this reads the ledger, not git);
   - the fix classification and the id of a commit subject;
   - the helper is reproducible (same seed, same values) and shrinks a counterexample to the smallest input. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {isFix,idOf,modulesOf,testIndex,propIssues}=require('../tools/bug-ledger.cjs');
const {check,gen,rng}=require('./helpers/prop.cjs');
const ROOT=path.join(__dirname,'..');

test('every bug a property test names is in the ledger, marked as having a property test', () => {
 const {rows,missing,stale}=propIssues(fs.readFileSync(path.join(ROOT,'docs','bug-ledger.md'),'utf8'));
 assert.ok(rows.size>100,'the ledger has its rows');
 assert.deepEqual(missing,[],'ids not in docs/bug-ledger.md (a typo, or a fix the ledger does not count)');
 assert.deepEqual(stale,[],'rows not marked 属性: run node tools/bug-ledger.cjs');
});

test('tests in subfolders count: their ids, a mistyped id and a row not marked 属性; fixtures, helpers and generated folders do not', () => {
 const root=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-ledger-'));
 const put=(file,text)=>{const to=path.join(root,'validation',file);fs.mkdirSync(path.dirname(to),{recursive:true});fs.writeFileSync(to,'// '+text);};
 try{
  put('prop-a.test.cjs','E301');put('plain.test.cjs','#4001');
  put('reader/prop-a.test.cjs','E302 #4999 #4003');put('reader/deep/plain.test.cjs','#4002');
  for(const dir of ['fixtures','helpers','reader/fixtures','results','x-profile-1'])put(dir+'/prop-no.test.cjs','E303');
  put('reader/prop-helper.cjs','E303');
  const {prop,example}=testIndex(root),names=(map,id)=>[...map.get(id)||[]];
  assert.deepEqual(names(prop,'E301'),['prop-a.test.cjs']);assert.deepEqual(names(example,'#4001'),['plain.test.cjs'],'the top level as before');
  assert.deepEqual(names(prop,'E302'),['reader/prop-a.test.cjs'],'a property test in a folder, told from its namesake');
  assert.deepEqual(names(example,'#4002'),['reader/deep/plain.test.cjs']);
  assert.deepEqual([names(prop,'E303'),names(example,'E303')],[[],[]],'fixtures, helpers and generated folders are not tests');
  const row=(id,tested)=>`| ${id} | 2026-12-01 | 现象 | core/x | 0123456ab | ${tested} |`;
  const {missing,stale}=propIssues([row('E301','属性 prop-a.test.cjs'),row('E302','属性 reader/prop-a.test.cjs'),row('#4003','无')].join('\n'),root);
  assert.deepEqual(missing,['reader/prop-a.test.cjs: #4999'],'an id without a row');
  assert.deepEqual(stale,['reader/prop-a.test.cjs: #4003'],'a row that does not know its property test');
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('a fix is told from bookkeeping by its subject, and gets its E number, PR or issue as id', () => {
 assert.equal(isFix('E456 选日语水平报 SERVICE_FAILED：bridge 先关了数据库'),true);
 assert.equal(isFix('fix(kana): cancel stale speech prefetch on view switch and new list'),true);
 assert.equal(isFix('Home: the heat map no longer vanishes after a draw'),true);
 assert.equal(isFix('HANDOFF：修复 xxx 认领'),false);
 assert.equal(isFix('v1.4.9-beta.39'),false);
 assert.equal(isFix('关于页致谢改成小窗口片尾滚动 (#1412)'),false);
 assert.equal(idOf({subject:'E215 repeated streams (#900)',hash:'0123456789ab'}),'E215');
 assert.equal(idOf({subject:'修复注音读错 (#917)',hash:'0123456789ab'}),'#917');
 assert.equal(idOf({subject:'fix(#468): keep the reading layer',hash:'0123456789ab'}),'#468');
 assert.equal(idOf({subject:'fix(reader): ignore stale ruby errors',hash:'0123456789ab'}),'012345678');
 assert.deepEqual(modulesOf(['validation/a.test.cjs','core/line-once.js','HANDOFF.md','The Seed/kirikiri/senren/game.json']).list,['core/line-once','The Seed/kirikiri/senren']);
});

test('the property helper repeats its values for a seed and shrinks a counterexample', () => {
 const a=rng(42),b=rng(42);for(let i=0;i<20;i++)assert.equal(a(),b());
 const g=gen.array(gen.int(0,1000),{max:30});
 assert.deepEqual(g.draw(rng(9)),g.draw(rng(9)));
 /* "no element is 500 or more" fails; the smallest counterexample is one element, shrunk to 500 */
 let err;try{check('shrink',g,xs=>xs.every(x=>x<500),{seed:3,runs:200});}catch(e){err=e;}
 assert.ok(err,'the property fails');assert.deepEqual(err.counterexample,[500]);
 assert.match(err.message,/seed 3/);
 const s=gen.string(['kana'],{min:1,max:20});let e2;try{check('no ん',s,t=>!t.includes('ん'),{seed:4,runs:500});}catch(e){e2=e;}
 assert.equal(e2.counterexample,'ん');
});
