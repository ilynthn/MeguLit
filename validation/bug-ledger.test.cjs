// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* The bug ledger and the property-test helper it counts (tools/bug-ledger.cjs, validation/helpers/prop.cjs):
   - every bug id a validation/prop-*.test.cjs names is a row of docs/bug-ledger.md, and that row says it has a property test
     (the ledger was regenerated after the test was added; CI checks out two commits, so this reads the ledger, not git);
   - the fix classification and the id of a commit subject;
   - the helper is reproducible (same seed, same values) and shrinks a counterexample to the smallest input. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {isFix,idOf,modulesOf}=require('../tools/bug-ledger.cjs');
const {check,gen,rng}=require('./helpers/prop.cjs');
const ROOT=path.join(__dirname,'..');

test('every bug a property test names is in the ledger, marked as having a property test', () => {
 const rows=new Map();
 for(const line of fs.readFileSync(path.join(ROOT,'docs','bug-ledger.md'),'utf8').split(/\r?\n/)){
  const cells=line.split(/(?<!\\)\|/).map(c=>c.trim());if(cells.length<8||!/^(E\d+|#\d+|[0-9a-f]{9}|HANDOFF)$/.test(cells[1]))continue;
  /* a row answers to its id, its commit and every E / # number its subject names (the issue a PR fixed) */
  const aliases=[cells[1],cells[5],...[...cells[3].matchAll(/\b(E\d{2,4})\b|(#\d{2,5})\b/g)].map(m=>m[1]||m[2])];
  for(const id of aliases)if(!rows.has(id)||cells[6].startsWith('属性'))rows.set(id,cells[6]);}
 assert.ok(rows.size>100,'the ledger has its rows');
 const missing=[],stale=[];
 for(const f of fs.readdirSync(__dirname).filter(f=>/^prop-.*\.test\.cjs$/.test(f))){
  const text=fs.readFileSync(path.join(__dirname,f),'utf8');
  for(const m of text.matchAll(/\b(E\d{2,4})\b|(#\d{2,5})\b|\bbug:([0-9a-f]{9})\b/g)){const id=m[1]||m[2]||m[3];
   if(!rows.has(id))missing.push(`${f}: ${id}`);else if(!rows.get(id).startsWith('属性'))stale.push(`${f}: ${id}`);}}
 assert.deepEqual(missing,[],'ids not in docs/bug-ledger.md (a typo, or a fix the ledger does not count)');
 assert.deepEqual(stale,[],'rows not marked 属性: run node tools/bug-ledger.cjs');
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
