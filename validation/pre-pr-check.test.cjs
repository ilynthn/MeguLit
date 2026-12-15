// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* tools/pre-pr-check.cjs: the diff checks name the misplaced HANDOFF.md row and the new file without its SPDX header, and say
   how to fix them; rows in the right table and files with the header pass. Each guard it runs exists with its pattern. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {checkHandoff,checkSpdx,checkGrid,GUARDS}=require('../tools/pre-pr-check.cjs');

function repo(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-pre-pr-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const git=(...args)=>execFileSync('git',['-C',root,...args],{encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','ignore']});
 git('init','-q');git('config','user.email','test@example.invalid');git('config','user.name','test');git('config','core.autocrlf','false');
 fs.writeFileSync(path.join(root,'HANDOFF.md'),['# HANDOFF','','规矩说明。','','## 已适配的游戏','','| 游戏 | VNDB | 发行版 | 引擎 | 状态 | 谁 | PR / seed |','|---|---|---|---|---|---|---|','| 千恋＊万花 | v19073 | 待补 | KiriKiri | verified | 甲 | kirikiri/senren-banka |','','## 进行中','','| 谁 | 做什么 | issue | 分支 | 开始 | 状态 |','|---|---|---|---|---|---|','| 乙 | 旧活 | — | t3/old | 12-01 | 在做 |',''].join('\n'));
 fs.writeFileSync(path.join(root,'old.cjs'),'module.exports=1;\n');
 git('add','.');git('commit','-qm','base');
 return {root,base:git('rev-parse','HEAD').trim()};
}
const insertAfter=(root,anchor,line)=>{const f=path.join(root,'HANDOFF.md');const text=fs.readFileSync(f,'utf8');fs.writeFileSync(f,text.replace(anchor,anchor+'\n'+line));};

test('a claim row in the right table passes; one in the adapted-games table, the intro, or with missing columns is named with the fix',t=>{
 const {root,base}=repo(t);
 insertAfter(root,'| 乙 | 旧活 | — | t3/old | 12-01 | 在做 |','| 丙 | 新活 | — | t3/new | 12-07 | 在做 |');
 assert.deepEqual(checkHandoff(base,root),[]);
 insertAfter(root,'| 千恋＊万花 | v19073 | 待补 | KiriKiri | verified | 甲 | kirikiri/senren-banka |','| 丁 | 放错表的认领 | — | t3/wrong | 12-07 | 在做 |');
 insertAfter(root,'规矩说明。','| 戊 | 插进说明的认领 | — | t3/intro | 12-07 | 在做 |');
 insertAfter(root,'| 丙 | 新活 | — | t3/new | 12-07 | 在做 |','| 己 | 少列 | t3/short |');
 const problems=checkHandoff(base,root).join('\n');
 assert.match(problems,/HANDOFF\.md:11 在「已适配的游戏」表里，但有 6 列，应为 7 列/);
 assert.match(problems,/HANDOFF\.md:4 这行表格不在「进行中」或「已适配的游戏」表里（在「文件开头」下）/);
 assert.match(problems,/HANDOFF\.md:19 在「进行中」表里，但有 3 列，应为 6 列（「进行中」表：谁 \| 做什么 \| issue \| 分支 \| 开始 \| 状态）/);
 assert.doesNotMatch(problems,/新活/);
 assert.equal(checkHandoff(base,root).length,3);
});

test('an adapted game needs its VNDB number in the second column',t=>{
 const {root,base}=repo(t);
 insertAfter(root,'| 千恋＊万花 | v19073 | 待补 | KiriKiri | verified | 甲 | kirikiri/senren-banka |','| 新作 | 待查 | 体验版 | Artemis | read | 庚 | artemis/x |');
 assert.match(checkHandoff(base,root).join('\n'),/第二列应是 VNDB 作品号/);
});

test('a new source file without the SPDX header is named; one with it, an edited old file and fixtures pass',t=>{
 const {root,base}=repo(t);
 fs.writeFileSync(path.join(root,'old.cjs'),'module.exports=2;\n');
 fs.writeFileSync(path.join(root,'good.cjs'),'// SPDX-License-Identifier: GPL-3.0-or-later\nmodule.exports=1;\n');
 fs.writeFileSync(path.join(root,'tool.ps1'),'# SPDX-License-Identifier: GPL-3.0-or-later\nWrite-Host 1\n');
 fs.writeFileSync(path.join(root,'bad.cjs'),'module.exports=1;\n');
 fs.mkdirSync(path.join(root,'validation','fixtures'),{recursive:true});fs.writeFileSync(path.join(root,'validation','fixtures','game.js'),'x=1;\n');
 fs.writeFileSync(path.join(root,'notes.md'),'text\n');
 const problems=checkSpdx(base,root);
 assert.equal(problems.length,1);
 assert.match(problems[0],/^bad\.cjs 是新文件，开头缺 `\/\/ SPDX-License-Identifier: GPL-3\.0-or-later`/);
});

test('every guard names a test file and a test that exist',()=>{
 for(const g of GUARDS){
  const text=fs.readFileSync(path.join(__dirname,'..',g.file),'utf8');
  assert.ok(text.includes(g.name),g.file+' has a test named like '+g.name);
  assert.match(g.fix,/\p{Script=Han}/u);
 }
});

test('new CSS under web/ off the 4px grid or the type scale is named with its line; old values on a touched line, tokens and display type pass',t=>{
 const {root}=repo(t);const git=(...a)=>execFileSync('git',['-C',root,...a],{encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','ignore']});
 fs.mkdirSync(path.join(root,'web'),{recursive:true});fs.writeFileSync(path.join(root,'web','a.css'),'.old{padding:10px 14px;font-size:13px;color:red}\n');git('add','.');git('commit','-qm','css');const b2=git('rev-parse','HEAD').trim();
 /* recolouring a line keeps its old 10 / 14 / 13: not the author's problem */
 fs.writeFileSync(path.join(root,'web','a.css'),'.old{padding:10px 14px;font-size:13px;color:blue}\n');
 assert.deepEqual(checkGrid(b2,root),[]);
 fs.writeFileSync(path.join(root,'web','a.css'),'.old{padding:10px 14px;font-size:13px;color:blue}\n.new{padding:8px 16px;gap:var(--s3);font:600 14px/24px serif;font-size:var(--fs-body);font-size:61px}\n.bad{margin:6px 0;font-size:13.5px;line-height:21px;font:500 15px/1 sans-serif}\n');
 const problems=checkGrid(b2,root);
 assert.equal(problems.length,4,problems.join('\n'));
 assert.match(problems[0],/^web\/a\.css:3 margin:6px 0 里的 6px 不是 4 的倍数/);
 assert.match(problems[1],/font-size:13\.5px 不在字阶上/);
 assert.match(problems[2],/line-height:21px 不是 4 的倍数/);
 assert.match(problems[3],/字号 15px 不在字阶上/);
 /* files outside web/ and non-CSS files are not this check's business */
 fs.writeFileSync(path.join(root,'other.css'),'.x{padding:7px}\n');git('add','other.css');
 assert.equal(checkGrid(b2,root).length,4);
});
