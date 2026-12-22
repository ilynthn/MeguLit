// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Pre-PR check (AGENTS.md「测试与合并」: run before opening a pull request). It runs, in well under a minute on most changes:
   1. the guard tests that pull requests kept failing on CI because the author forgot one rule (12-03..12-07: profile-summary
      labels 7 times, 「文库」 7, credits vs THIRD-PARTY 4, windowsHide 3), each with a fix the author can follow;
   2. three checks of the diff itself: a new source file carries the SPDX header, new CSS under web/ stays on the 4px grid and
      the type scale, and an added HANDOFF.md row sits in the table
      it belongs to with that table's columns;
   3. the tests the change reaches (tools/changed-tests.cjs, the same selection as Build.ps1 -TestsChanged). When the change
      would take longer than --budget seconds by CI's measured times (tools/test-timings.json, default 90), or reaches shared
      ground, only the edited test files run and CI runs the rest.
     node tools/pre-pr-check.cjs [--base <ref>] [--budget <seconds>] [--no-related]
   Exit code 0 when everything passed, 1 otherwise. */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync,execFileSync}=require('node:child_process');
const {select}=require('./changed-tests.cjs');

const ROOT=path.join(__dirname,'..');
/* Each guard: the test file, a name pattern that runs only the guard (the files hold slower browser tests too), and the fix. */
const GUARDS=[
 {file:'validation/test-windows-hidden.test.cjs',name:'every child process a validation test starts is hidden',
  fix:'测试里的 spawn / spawnSync / execFile / execFileSync / exec 都要带 {windowsHide:true}（Edge 只能 --headless 启动）。失败信息列出了文件和行号，逐个补上。'},
 {file:'validation/seed-receipt-ui.test.cjs',name:'Chinese summary has a label for every profile domain',
  fix:'core/profiles/domains.cjs 新增或改了键 / 字符串枚举值时，web/profile-summary.js 要给它和每个字符串枚举值写中文标签。失败信息里的键名就是缺的那一个。'},
 {file:'validation/credits-roll.test.cjs',name:'web/credits.json',
  fix:'THIRD-PARTY.md 新增条目后，web/credits.json 要加对应鸣谢（中英日三语标题和备注），不鸣谢的在 credits.json 写明原因；见失败信息里的条目名。'},
 {file:'validation/bookshelf-name.test.cjs',name:'小说 / Novels / 小説',
  fix:'书籍页统一叫「小说 / Novels / 小説」，界面文字只叫「库」和「来源」，不写游戏库、作品库、书架、书源、书本档案；界面文字和注释都不要写「文库」（专有名词如「青空文库」除外）。'},
 {file:'validation/bridge-actions-complete.test.cjs',name:'every service action a page asks for',
  fix:'页面新调用的服务动作要在 services/bridge.cjs 的 case 列表（或失败信息里点名的分发文件）放行，否则桌面端报 UNKNOWN_ACTION；单元测试直接调服务测不出来。失败信息列出了动作名和调用它的页面行号。'},
];
const SPDX_EXT=/\.(c?js|mjs|cs|rs|ps1)$/i;
const SPDX_SKIP=/^(validation\/fixtures|setup\/unity-text|node_modules)\/|\/(vendor|third_party|node_modules)\//;
/* HANDOFF.md tables by their heading: column count and a check of the row */
const HANDOFF_TABLES={
 '已适配的游戏':{cells:7,check:c=>/^v\d+$/.test(c[1])||'第二列应是 VNDB 作品号（如 v19073）',hint:'「已适配的游戏」表：游戏 | VNDB | 发行版 | 引擎 | 状态 | 谁 | PR / seed'},
 '进行中':{cells:6,check:()=>true,hint:'「进行中」表：谁 | 做什么 | issue | 分支 | 开始 | 状态'},
};

function parseArgs(argv){
 const o={budget:90,related:true};
 for(let i=0;i<argv.length;i++){const a=argv[i];
  if(a==='--base')o.base=argv[++i];
  else if(a==='--budget')o.budget=Number(argv[++i]);
  else if(a==='--no-related')o.related=false;
  else throw Error('unknown argument '+a+'\nusage: node tools/pre-pr-check.cjs [--base <ref>] [--budget <seconds>] [--no-related]');}
 return o;
}
const git=(args,root=ROOT)=>execFileSync('git',['-C',root,...args],{encoding:'utf8',maxBuffer:1<<28,windowsHide:true,stdio:['ignore','pipe','ignore']});

/* Runs node --test (through tools/run-isolated.cjs on Windows, like Build.ps1: tests that need a window get the test desktop) and
   returns the failed top-level tests with their first error lines. */
function runTests(files,{names=[],concurrency=1}={}){
 const args=['--test','--test-force-exit','--test-reporter=tap',`--test-concurrency=${concurrency}`,...names.map(n=>'--test-name-pattern='+n.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')),...files];
 const [cmd,argv]=process.platform==='win32'?[process.execPath,[path.join(__dirname,'run-isolated.cjs'),process.execPath,...args]]:[process.execPath,args];
 const run=spawnSync(cmd,argv,{cwd:ROOT,encoding:'utf8',maxBuffer:1<<28,windowsHide:true});
 const out=(run.stdout||'')+(run.stderr||'');
 const failed=[];const lines=out.split(/\r?\n/);
 for(let i=0;i<lines.length;i++){const m=/^not ok \d+ - (.*)$/.exec(lines[i]);if(!m)continue;
  const block=[];for(let j=i+1;j<lines.length&&!/^(not )?ok \d+ - /.test(lines[j])&&block.length<40;j++)block.push(lines[j]);
  const location=(block.join('\n').match(/location: '([^']+)'/)||[])[1]||'';
  const error=block.join('\n').match(/error: ([\s\S]*?)\n\s+(code|failureType|name|stack|expected|actual):/);
  failed.push({name:m[1],location:location.replace(/\\\\/g,'\\'),error:(error?error[1]:'').trim().split('\n').slice(0,12).join('\n')});}
 const passed=(out.match(/^# pass (\d+)/m)||[])[1];
 return {failed,status:run.status,passed:Number(passed||0),error:run.error};
}

function addedLines(root,base,file){
 let diff='';try{diff=git(['diff','-U0',base,'--',file],root);}catch{return [];}
 const out=[];let at=0;
 for(const line of diff.split(/\r?\n/)){const h=/^@@ -\S+ \+(\d+)/.exec(line);if(h){at=Number(h[1]);continue;}
  if(line.startsWith('+')&&!line.startsWith('+++')){out.push({line:at,text:line.slice(1)});at++;}}
 return out;
}
function checkHandoff(base,root=ROOT){
 const file=path.join(root,'HANDOFF.md');if(!fs.existsSync(file))return [];
 const added=addedLines(root,base,'HANDOFF.md').filter(l=>l.text.trim().startsWith('|'));if(!added.length)return [];
 const text=fs.readFileSync(file,'utf8').split(/\r?\n/);const problems=[];
 for(const {line,text:row} of added){
  let heading='';for(let i=line-1;i>=0;i--){const h=/^##\s+(.+?)\s*$/.exec(text[i]);if(h){heading=h[1];break;}}
  const cells=row.trim().replace(/^\||\|$/g,'').split('|').map(c=>c.trim());
  if(/^-+$/.test(cells[0]||''))continue;
  const table=HANDOFF_TABLES[heading];
  if(!table){problems.push(`HANDOFF.md:${line} 这行表格不在「进行中」或「已适配的游戏」表里（在「${heading||'文件开头'}」下）。挪到对应表格末尾。`);continue;}
  if(cells.length!==table.cells){problems.push(`HANDOFF.md:${line} 在「${heading}」表里，但有 ${cells.length} 列，应为 ${table.cells} 列（${table.hint}）。认领行放「进行中」，适配登记放「已适配的游戏」。`);continue;}
  const ok=table.check(cells);if(ok!==true)problems.push(`HANDOFF.md:${line} ${ok}（${table.hint}）`);
 }
 return problems;
}
/* 2026-12-14 grid tokens (web/app.css :root, megulit-ui-design 「网格与版式」): a declaration a CSS change adds or rewrites under web/
   keeps spacing on the 4px unit and type on the scale. Only declarations that are new in the diff count, so touching a long line
   does not make its old values the author's problem. Pictorial type (30px and up) is free. */
const GRID_SPACING=/^(padding|margin|gap|row-gap|column-gap)(-(top|right|bottom|left|inline|block)(-(start|end))?)?$/;
const GRID_FONT=new Set([12,14,17,22]);
const cssDecls=text=>{const out=[];for(const m of String(text).replace(/\/\*[\s\S]*?(\*\/|$)/g,'').matchAll(/([a-z-]+)\s*:\s*([^;{}]+)/gi))out.push([m[1].toLowerCase(),m[2].replace(/!important/i,'').trim()]);return out;};
const pxValues=v=>[...v.replace(/var\([^)]*\)/g,'').matchAll(/(-?\d*\.?\d+)px/g)].map(m=>Math.abs(Number(m[1])));
function gridProblems(prop,value){
 if(GRID_SPACING.test(prop)){const bad=pxValues(value).filter(n=>n%4!==0);if(bad.length)return `${prop}:${value} 里的 ${bad.join('、')}px 不是 4 的倍数（只用 4 / 8 / 12 / 16 / 24 / 32 / 48，或 var(--s1)…var(--s12)）`;}
 if(prop==='font-size'){const bad=pxValues(value).filter(n=>n<30&&!GRID_FONT.has(n));if(bad.length)return `font-size:${value} 不在字阶上（12 / 14 / 17 / 22，展示级 30 起；或 var(--fs-note|body|sub|title|display)）`;}
 if(prop==='line-height'){const bad=pxValues(value).filter(n=>n%4!==0);if(bad.length)return `line-height:${value} 不是 4 的倍数（或用 var(--lh-*)）`;}
 if(prop==='font'){const m=/(\d*\.?\d+)px(?:\s*\/\s*(\d*\.?\d+)px)?/.exec(value.replace(/var\([^)]*\)/g,''));if(m){const size=Number(m[1]),lh=m[2]?Number(m[2]):null;
  if(size<30&&!GRID_FONT.has(size))return `font:${value} 的字号 ${size}px 不在字阶上（12 / 14 / 17 / 22，展示级 30 起）`;
  if(lh!==null&&lh%4!==0)return `font:${value} 的行高 ${lh}px 不是 4 的倍数`;}}
 return null;
}
function checkGrid(base,root=ROOT){
 let files=[];try{files=git(['diff','--name-only','--diff-filter=AM',base,'--','web/'],root).split(/\r?\n/).filter(f=>/\.css$/i.test(f));}catch{return [];}
 const problems=[];
 for(const file of files){
  let diff='';try{diff=git(['diff','-U0',base,'--',file],root);}catch{continue;}
  const removed=new Set();const added=[];let at=0;
  for(const line of diff.split(/\r?\n/)){const h=/^@@ -\S+ \+(\d+)/.exec(line);if(h){at=Number(h[1]);continue;}
   if(line.startsWith('-')&&!line.startsWith('---')){for(const [p,v] of cssDecls(line.slice(1)))removed.add(p+':'+v);continue;}
   if(line.startsWith('+')&&!line.startsWith('+++')){added.push({line:at,text:line.slice(1)});at++;}}
  for(const {line,text} of added)for(const [p,v] of cssDecls(text)){if(removed.has(p+':'+v))continue;const why=gridProblems(p,v);if(why)problems.push(`${file}:${line} ${why}`);}
 }
 return problems;
}
function checkSpdx(base,root=ROOT){
 let added=[];
 try{added=git(['diff','--name-only','--diff-filter=A','-z',base],root).split('\0').concat(git(['ls-files','-z','--others','--exclude-standard'],root).split('\0'));}catch{return [];}
 return [...new Set(added.filter(Boolean).map(f=>f.replace(/\\/g,'/')))]
  .filter(f=>SPDX_EXT.test(f)&&!SPDX_SKIP.test(f)&&fs.existsSync(path.join(root,f)))
  .filter(f=>!/SPDX-License-Identifier:/.test(fs.readFileSync(path.join(root,f),'utf8').slice(0,600)))
  .map(f=>`${f} 是新文件，开头缺 \`// SPDX-License-Identifier: GPL-3.0-or-later\`（PowerShell 用 #）。移植的第三方文件保留原许可证头并登记 THIRD-PARTY.md。`);
}

function main(){
 const o=parseArgs(process.argv.slice(2));
 const started=Date.now();const report=[];let failed=false;
 let base=o.base;
 if(!base){try{base=git(['merge-base','origin/main','HEAD']).trim();}catch{console.error('找不到与 origin/main 的共同祖先：先 git fetch origin main，或用 --base 指定。');process.exit(2);}}

 /* 1. guards */
 const guards=runTests(GUARDS.map(g=>g.file),{names:GUARDS.map(g=>g.name)});
 for(const g of GUARDS){
  const hits=guards.failed.filter(f=>f.name.includes(g.name)||f.location.replace(/\\/g,'/').includes(g.file));
  if(!hits.length){report.push(`通过  守卫 ${g.file}`);continue;}
  failed=true;report.push(`失败  守卫 ${g.file}\n      怎么修：${g.fix}`);
  for(const h of hits)report.push(`      ✗ ${h.name}\n${h.error.split('\n').map(l=>'        '+l).join('\n')}`);
 }
 if(guards.status!==0&&!guards.failed.length){failed=true;report.push(`失败  守卫测试没跑起来（退出码 ${guards.status}${guards.error?'，'+guards.error.message:''}）`);}

 /* 2. diff checks */
 for(const [label,problems] of [['SPDX 头',checkSpdx(base)],['HANDOFF.md 表格',checkHandoff(base)],['网格与字阶（web/ 的 CSS）',checkGrid(base)]]){
  if(!problems.length){report.push(`通过  ${label}`);continue;}
  failed=true;report.push(`失败  ${label}`);for(const p of problems)report.push('      ✗ '+p);
 }

 /* 3. tests the change reaches */
 if(o.related){
  const sel=select({root:ROOT,base});
  const edited=sel.changed.filter(f=>/^validation\/.*\.test\.cjs$/.test(f)&&fs.existsSync(path.join(ROOT,f)));
  const guardFiles=new Set(GUARDS.map(g=>g.file));
  let files,note;
  /* CI's measured time per file; a file it has not timed yet counts 5 s */
  let timings={};try{timings=JSON.parse(fs.readFileSync(path.join(__dirname,'test-timings.json'),'utf8'));}catch{}
  const estimate=Math.round(sel.selected.reduce((sum,f)=>sum+(timings[f]??5000),0)/1000);
  if(sel.full||estimate>o.budget){
   files=edited;
   note=`改动牵涉 ${sel.full?'全部':sel.selected.length} 个测试文件${sel.full?'（'+sel.full+'）':'（按 CI 实测约 '+estimate+' 秒）'}，超出预检的 ${o.budget} 秒：只跑改到的 ${edited.length} 个测试文件，其余交 CI（要全跑：.\\Build.ps1 -TestsChanged，或加大 --budget）。`;
  }else{files=sel.selected;note=`改动牵涉 ${files.length} 个测试文件（按 CI 实测约 ${estimate} 秒），全部运行。`;}
  files=files.filter(f=>!guardFiles.has(f)||edited.includes(f));
  report.push('      '+note);
  if(files.length){
   const r=runTests(files,{concurrency:Math.max(1,Math.min(4,Math.floor((os.availableParallelism?.()||os.cpus().length)/2)))});
   if(!r.failed.length&&r.status===0)report.push(`通过  相关测试（${files.length} 个文件，${r.passed} 项）`);
   else{failed=true;report.push(`失败  相关测试（${files.length} 个文件）\n      怎么修：先单独重跑 node --test <文件>；在 origin/main 上同样失败的是 main 已有问题（docs/dev-rules.md「持续集成」），只在本分支失败的是这次改动引入的。`);
    for(const h of r.failed)report.push(`      ✗ ${h.name}  ${h.location}\n${h.error.split('\n').map(l=>'        '+l).join('\n')}`);
    if(!r.failed.length)report.push(`      测试进程退出码 ${r.status}${r.error?'：'+r.error.message:''}`);}
  }
 }
 console.log(report.join('\n'));
 console.log(`\n${failed?'有问题，修好再开 PR':'全部通过，可以开 PR'}（${((Date.now()-started)/1000).toFixed(1)} 秒）`);
 process.exitCode=failed?1:0;
}
if(require.main===module)main();
module.exports={checkHandoff,checkSpdx,checkGrid,GUARDS,HANDOFF_TABLES};
