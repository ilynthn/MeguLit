// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Bug ledger (docs/bug-ledger.md): every fix in the history of main, with its id, what the user saw, the module the fix went
   into, the fixing commit and the regression test it has today. Regenerate after a batch of fixes or property tests:
     node tools/bug-ledger.cjs [--ref origin/main] [--out docs/bug-ledger.md] [--check]
   --check exits 1 when a property test names a ledger id the history does not have (a typo in a test's bug reference).
   Sources: the commit subjects of <ref> (fix wording, E<n> ids, (#PR) / #issue numbers), HANDOFF-done.md rows whose PR has no
   commit on <ref>, and the validation/ tests that name an id. The fix classification is a word list over the subject: it is
   a heuristic, so the ledger states it and lists a commit whose subject says nothing of a symptom under its own wording.
   Regression test, per id:
     属性 <file>  a validation/prop-*.test.cjs names the id (an invariant over generated inputs);
     例子 <file>  the fixing commit touched a validation/*.test.cjs, or a test names the id (fixed inputs);
     无           neither. */
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const {discover,isTest}=require('./test-discovery.cjs');
const ROOT=path.join(__dirname,'..');

/* a subject that reports a symptom or a repair (Chinese and English wording of this repository) */
const FIX=/修复|修正|修好|修了|修 |修：|^修|\bfix(e[sd])?\b|\bbug\b|崩溃|崩了|闪退|报错|报 [A-Z_]{4,}|回归|卡死|卡住|卡在|错位|失效|不显示|不出|消失|乱码|误判|误报|误杀|误把|漏了|漏掉|丢失|丢了|白屏|黑屏|闪烁|重复|复读|串台|没反应|打不开|无法|不能|不了|不对|变成|\bcrash|\bregress|\bbroken\b|\bwrong\b|\bstuck\b|\bno longer\b|\binstead of\b|\bnever\b|\bmissing\b|\bfails?\b|\bfailed\b|\bleak/i;
/* not a fix whatever the wording: bookkeeping and releases */
const SKIP=/^(HANDOFF|v\d+\.\d+|Merge |Revert "|WIP|登记|认领|release|chore\(release\))/i;
const SOURCE=/\.(c?js|mjs|cs|cc|cpp|c|h|hpp|rs|ps1|lua|py|css|html|json|toml)$/i;
const MODULE_SKIP=/^(validation|docs|HANDOFF|kb|side-session-notes|notes\.md|result\.md|tools\/test-timings\.json)/;

function parseArgs(argv){const o={ref:'origin/main',out:path.join(ROOT,'docs','bug-ledger.md'),check:false};
 for(let i=0;i<argv.length;i++){const a=argv[i];if(a==='--ref')o.ref=argv[++i];else if(a==='--out')o.out=path.resolve(argv[++i]);else if(a==='--check')o.check=true;else throw Error('unknown argument '+a);}return o;}
const git=args=>execFileSync('git',['-C',ROOT,...args],{encoding:'utf8',maxBuffer:1<<30,windowsHide:true});

/* commits: [{hash, date, subject, files}] newest first */
function commits(ref){
 const out=git(['log','--no-merges','--name-only','--format=%x1e%H%x09%cs%x09%s',ref]);
 return out.split('\x1e').filter(Boolean).map(block=>{const [head,...rest]=block.split('\n');const [hash,date,subject]=head.split('\t');
  return {hash,date,subject:subject||'',files:rest.map(s=>s.trim()).filter(Boolean)};});
}
/* a commit that only touched notes (HANDOFF, docs, kb, side notes) reports progress, it fixes nothing */
const bookkeeping=files=>files.length>0&&files.every(f=>/^(HANDOFF|docs\/|kb\/|side-session-notes\/|notes\.md|result\.md|README|PRODUCT|AGENTS)/.test(f));
const isFix=subject=>!SKIP.test(subject)&&FIX.test(subject);
/* the ledger id of a fix: its E number, else its PR number, else the first issue it names, else the commit */
function idOf(c){const e=/\bE(\d{2,4})\b/.exec(c.subject);if(e)return 'E'+e[1];const pr=/\(#(\d+)\)\s*$/.exec(c.subject);if(pr)return '#'+pr[1];
 const issue=/#(\d{2,5})\b/.exec(c.subject);if(issue)return '#'+issue[1];return c.hash.slice(0,9);}
/* the module a fix went into: its source files, without tests and notes, as module paths (extension dropped), at most two */
function modulesOf(files){
 const src=files.filter(f=>!MODULE_SKIP.test(f)&&(SOURCE.test(f)||f.startsWith('The Seed/')));
 const mod=f=>f.startsWith('The Seed/')?f.split('/').slice(0,3).join('/'):f.replace(/\.(c?js|mjs|cs|cc|cpp|c|h|hpp|rs|ps1|lua|py|css|html|json|toml)$/i,'');
 const count=new Map();for(const f of src){const m=mod(f);count.set(m,(count.get(m)||0)+1);}
 const list=[...count.keys()];return {list:list.slice(0,2),more:Math.max(0,list.length-2)};
}
/* the ids a test names: E215, #1128, a 9-hex commit (bare in a property test, bug:<hash> elsewhere) */
const REF=/\b(E\d{2,4})\b|(#\d{2,5})\b|\bbug:([0-9a-f]{9})\b|\b([0-9a-f]{9})\b/g;
function refs(text,bare){const out=new Set();for(const m of text.matchAll(REF)){const id=m[1]||m[2]||m[3]||(bare&&/\d/.test(m[4])&&/[a-f]/.test(m[4])?m[4]:'');if(id)out.add(id);}return out;}
/* a test's name in the ledger: its path below validation/, so two files of the same name in different folders stay apart */
const testName=file=>file.slice('validation/'.length);
const isPropTest=file=>/^prop-/.test(path.posix.basename(file));
/* which validation tests name which ids: {id -> Set(file)} for prop-* and for the rest, subfolders included */
function testIndex(root=ROOT){
 const prop=new Map(),example=new Map();
 for(const file of discover(root)){const f=testName(file),text=fs.readFileSync(path.join(root,file),'utf8');const isProp=isPropTest(file);const into=isProp?prop:example;
  for(const id of refs(text,isProp)){if(!into.has(id))into.set(id,new Set());into.get(id).add(f);}}
 return {prop,example};
}
/* the ids the property tests name against a written ledger: missing = no row, stale = a row not marked 属性 */
function propIssues(markdown,root=ROOT){
 const rows=new Map();
 for(const line of markdown.split(/\r?\n/)){
  const cells=line.split(/(?<!\\)\|/).map(c=>c.trim());if(cells.length<8||!/^(E\d+|#\d+|[0-9a-f]{9}|HANDOFF)$/.test(cells[1]))continue;
  /* a row answers to its id, its commit and every E / # number its subject names (the issue a PR fixed) */
  const aliases=[cells[1],cells[5],...[...cells[3].matchAll(/\b(E\d{2,4})\b|(#\d{2,5})\b/g)].map(m=>m[1]||m[2])];
  for(const id of aliases)if(!rows.has(id)||cells[6].startsWith('属性'))rows.set(id,cells[6]);}
 const missing=[],stale=[];
 for(const file of discover(root).filter(isPropTest)){
  const text=fs.readFileSync(path.join(root,file),'utf8');
  for(const m of text.matchAll(/\b(E\d{2,4})\b|(#\d{2,5})\b|\bbug:([0-9a-f]{9})\b/g)){const id=m[1]||m[2]||m[3];
   if(!rows.has(id))missing.push(`${testName(file)}: ${id}`);else if(!rows.get(id).startsWith('属性'))stale.push(`${testName(file)}: ${id}`);}}
 return {rows,missing,stale};
}
/* E ids the source comments name that no commit subject has: fixes from before the history (the v1.0.0 import) or recorded
   only in the code. One row per id, from its first mention: the comment text after it, the files that name it. */
function commentIds(known){
 let out='';try{out=git(['grep','-n','-I','-w','-E','E[0-9]{2,4}','--','core','services','web','native','desktop']);}catch{return [];}
 const ids=new Map();
 for(const line of out.split(/\r?\n/)){const m=/^([^:]+):(\d+):([^]*)$/.exec(line);if(!m)continue;
  for(const e of m[3].matchAll(/\b(E\d{2,4})\b/g)){const id=e[1];if(known.has(id))continue;
   if(!ids.has(id))ids.set(id,{files:new Set(),text:m[3].slice(e.index+id.length).replace(/^[\s.:,)\d]*/,'').replace(/\*\/.*$/,'').trim()});ids.get(id).files.add(m[1]);}}
 return [...ids].map(([id,v])=>({id,files:[...v.files],text:v.text}));
}
/* HANDOFF-done.md: rows `- date · who · what · issue · PR`; returns those that read as fixes */
function handoffDone(){
 const file=path.join(ROOT,'docs','HANDOFF-done.md');if(!fs.existsSync(file))return [];
 return fs.readFileSync(file,'utf8').split(/\r?\n/).filter(l=>l.startsWith('- ')).map(l=>{const cells=l.slice(2).split(' · ');
  const pr=(/#(\d+)/.exec(cells.at(-1)||'')||[])[1];const issue=(/#(\d+)/.exec(cells.at(-2)||'')||[])[1];
  return {date:cells[0],what:cells.slice(2,-2).join(' · ')||cells[2]||'',pr,issue,dropped:/放弃/.test(l)};}).filter(r=>r.what&&!r.dropped&&isFix(r.what));
}
const cell=s=>String(s).replace(/\|/g,'\\|').replace(/\s+/g,' ').trim();
const short=(s,n=110)=>{const t=[...s];return t.length>n?t.slice(0,n-1).join('')+'…':s;};

function testColumn(aliases,touched,tests){
 const prop=new Set(),example=new Set(touched);
 for(const a of aliases){for(const f of tests.prop.get(a)||[])prop.add(f);if(/^E|^#/.test(a))for(const f of tests.example.get(a)||[])example.add(f);}
 return prop.size?{test:'属性 '+[...prop].slice(0,2).join(', '),kind:'prop'}:example.size?{test:'例子 '+[...example].slice(0,2).join(', ')+(example.size>2?` 等 ${example.size} 个`:''),kind:'example'}:{test:'无',kind:'none'};
}
function build(ref){
 const all=commits(ref);const tests=testIndex();const rows=[];const seen=new Set();const prs=new Set();
 for(const c of all){const pr=/\(#(\d+)\)\s*$/.exec(c.subject);if(pr)prs.add(pr[1]);}
 const propIds=new Set(tests.prop.keys());
 for(const c of all){const short9=c.hash.slice(0,9);
  /* every id the subject names: its E numbers, its PR and the issues it fixes; a property test may cite any of them */
  const aliases=[...new Set([idOf(c),short9,...[...c.subject.matchAll(/\b(E\d{2,4})\b|(#\d{2,5})\b/g)].map(m=>m[1]||m[2])])];
  const cited=aliases.some(a=>propIds.has(a))&&!/^HANDOFF/i.test(c.subject);
  if(!cited&&(!isFix(c.subject)||bookkeeping(c.files)))continue;
  const id=idOf(c);const key=id+'|'+short9;if(seen.has(key))continue;seen.add(key);
  const {list,more}=modulesOf(c.files);
  const touched=c.files.filter(isTest).map(testName);
  rows.push({id,aliases,date:c.date,what:c.subject.replace(/\s*\(#\d+\)\s*$/,''),module:list.join(', ')+(more?` +${more}`:'')||'—',commit:short9,...testColumn(aliases,touched,tests)});}
 const known=new Set(rows.flatMap(r=>r.aliases));
 for(const c of all)for(const m of c.subject.matchAll(/\b(E\d{2,4})\b/g))known.add(m[1]);
 for(const e of commentIds(known)){const mods=modulesOf(e.files);
  rows.push({id:e.id,aliases:[e.id],date:'v1.0.0 前',what:(e.files.length>1?`批次号，${e.files.length} 个文件的注释提到；首处：`:'')+(e.text||'（代码注释）'),module:mods.list.join(', ')+(mods.more?` +${mods.more}`:'')||'—',commit:'代码注释',...testColumn([e.id],[],tests)});}
 for(const r of handoffDone()){if(r.pr&&prs.has(r.pr))continue;const id=r.pr?'#'+r.pr:r.issue?'#'+r.issue:'HANDOFF';
  rows.push({id,aliases:[id],date:r.date,what:r.what,module:'—',commit:r.pr?'PR #'+r.pr+'（无 main 提交）':'—',...testColumn([id],[],tests)});}
 return {rows,ids:new Set(rows.flatMap(r=>r.aliases)),tests,total:all.length};
}

function render({rows,total},ref){
 const count=k=>rows.filter(r=>r.kind===k).length;
 const byModule=new Map();for(const r of rows){const top=(r.module.split(',')[0]||'—').trim().replace(/^(core|services|web|native|desktop|tools|relay|site|setup|The Seed)\/([^/]+).*$/,'$1/$2');byModule.set(top,(byModule.get(top)||0)+1);}
 const hot=[...byModule].filter(([m])=>m!=='—').sort((a,b)=>b[1]-a[1]).slice(0,25);
 const lines=[
  '# Bug 台账',
  '',
  `由 \`node tools/bug-ledger.cjs\` 从 \`${ref}\` 的提交历史、源码注释里的 E 号和 docs/HANDOFF-done.md 生成，不要手改；补了属性测试或修了新 bug 后重新生成。`,
  '',
  '- **怎么算一条 bug**：提交标题里有修复或症状的说法（修复、报错、卡死、错位、不显示、fix、crash、no longer、instead of 等，见脚本里的 `FIX`），去掉 HANDOFF、发版、登记类提交。这是按措辞的启发式：个别功能提交会混进来，标题不写症状的修复会漏掉。',
  '- **编号**：标题里的 E 号；没有就用 PR 号（标题末尾的 `(#1234)`），再没有就用标题里第一个 issue 号，最后用提交哈希。测试可以用标题里出现的任何一个号引用它（E 号、PR 号、issue 号、9 位提交哈希）。E 号是批次号，一个 E 号可能对应多处修复。',
  '- **代码注释里的 E 号**：提交标题里没有、只在源码注释里出现的 E 号（多为 v1.0.0 导入前的修复），日期记为「v1.0.0 前」，现象取注释原文。',
  '- **根因模块**：修复提交改动的源码文件（不含测试和文档），最多列两个，其余写 `+n`。',
  '- **回归测试**：`属性` = 有 `validation/prop-*.test.cjs` 按编号引用它（生成输入上的不变量）；`例子` = 修复提交改了测试文件或有测试按编号引用它（固定输入）；`无` = 都没有。',
  '- 属性测试和隐含前提的对应关系见 [assumptions-audit.md](assumptions-audit.md)。',
  '',
  '## 概况',
  '',
  `| 项 | 数 |`,'|---|---|',
  `| main 上的提交（不含合并） | ${total} |`,
  `| 台账条目 | ${rows.length} |`,
  `| 有属性测试 | ${count('prop')} |`,
  `| 只有例子测试 | ${count('example')} |`,
  `| 没有回归测试 | ${count('none')} |`,
  '',
  '### 修复最多的模块',
  '',
  '| 模块 | 修复数 |','|---|---|',
  ...hot.map(([m,n])=>`| \`${cell(m)}\` | ${n} |`),
  '',
  '## 条目',
  '',
  '| 编号 | 日期 | 现象 | 根因模块 | 修复提交 | 回归测试 |',
  '|---|---|---|---|---|---|',
  ...rows.map(r=>`| ${cell(r.id)} | ${r.date} | ${cell(short(r.what))} | ${cell(r.module)} | ${cell(r.commit)} | ${cell(r.test)} |`),
  ''];
 return lines.join('\n');
}

function main(){
 const o=parseArgs(process.argv.slice(2));const ledger=build(o.ref);
 if(o.check){const bad=[];for(const [id,files] of ledger.tests.prop)if(!ledger.ids.has(id))bad.push(`${id} (${[...files].join(', ')})`);
  if(bad.length){console.error('属性测试引用了台账里没有的编号：\n  '+bad.join('\n  '));process.exit(1);}console.log(`ok: ${ledger.tests.prop.size} 个编号都在台账里`);return;}
 fs.writeFileSync(o.out,render(ledger,o.ref));
 console.log(`${ledger.rows.length} 条，写入 ${path.relative(ROOT,o.out)}`);
}
if(require.main===module)main();
module.exports={isFix,idOf,modulesOf,testIndex,propIssues,build,render,commentIds};
