// SPDX-License-Identifier: GPL-3.0-or-later
/* #2496: tools/Build.ps1 keeps the outputs of a native component when nothing it is built from changed, and builds it
   again on the first run, when its sources, parameters or toolchain changed, or when an output is missing, altered,
   waiting for a newer copy, older than its sources or without its marker. tools/native-cache.cjs decides; these runs use a
   small git repository in a temp folder, and read Build.ps1 / Release.ps1 for the calls. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {decide,begin,record,load,save,sourceFiles,closure,entryStep}=require('../tools/native-cache.cjs');
const ROOT=path.join(__dirname,'..');

function repo(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megu-native-cache-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const put=(rel,text)=>{fs.mkdirSync(path.dirname(path.join(root,rel)),{recursive:true});fs.writeFileSync(path.join(root,rel),text);};
 const git=(...args)=>execFileSync('git',['-c','user.name=t','-c','user.email=t@example.invalid','-c','commit.gpgsign=false',...args],{cwd:root,windowsHide:true,stdio:'pipe'});
 git('init','-q');
 put('.gitignore','*.obj\n*.dll\n*.exe\n');
 put('native/fontdot/FontDot.cpp','int a;\n');put('native/fontdot/build.cmd','cl FontDot.cpp\n');put('native/shared/minhook/hook.h','// hook\n');
 put('native/Helper.cs','class A{}\n');put('native/sub/Other.cs','class B{}\n');
 put('native/native-builds.json',JSON.stringify([
  {name:'fontdot',outputs:['native/FontDot32.dll'],sources:['native/fontdot','native/shared/minhook'],build:'native/fontdot/build.cmd',selftests:[],marker:'FontDot version=2'},
  {name:'hook',outputs:['native/hook/Hook32.dll'],sources:['native/hook'],build:'native/hook/build.cmd',requires:'X:\\tree\\src'}]));
 git('add','-A');git('commit','-qm','start');
 const build=(rel,text)=>put(rel,text);
 return {root,put,git,build,file:path.join(root,'.build-cache','native.json')};
}
const helpers={name:'csharp-helpers',sources:['native/*.cs'],outputs:['native/Helper.exe'],params:'& $taskCsc /nologo /target:exe Helper.cs'};

test('first run builds; after the build is recorded, an unchanged component keeps its outputs (#2496)', t => {
 const r=repo(t),m=load(r.file);
 assert.equal(decide(helpers,m,{root:r.root,tools:'csc 4.8'}).reason,'first');
 r.build('native/Helper.exe','exe 1');
 assert.equal(record(helpers,m,{root:r.root,tools:'csc 4.8'}),true);save(r.file,m);
 assert.deepEqual(decide(helpers,load(r.file),{root:r.root,tools:'csc 4.8'}),{build:false,reason:'unchanged'});
 assert.equal(decide(helpers,load(r.file),{root:r.root,tools:'csc 4.8',full:true}).reason,'full','-Full builds anyway');
 fs.rmSync(r.file);assert.equal(decide(helpers,load(r.file),{root:r.root,tools:'csc 4.8'}).reason,'first','the record file gone');
});

test('a source changed, added or removed builds again; files git ignores and sub-folders outside the pattern do not (#2496)', t => {
 const r=repo(t),m=load(r.file),o={root:r.root,tools:'csc'};
 r.build('native/Helper.exe','exe 1');record(helpers,m,o);
 r.put('native/Helper.cs','class A{int x;}\n');assert.equal(decide(helpers,m,o).reason,'sources','content changed (not committed)');
 r.put('native/Helper.cs','class A{}\n');assert.equal(decide(helpers,m,o).reason,'unchanged','changed back');
 r.put('native/New.cs','class N{}\n');assert.equal(decide(helpers,m,o).reason,'sources','a new file');
 fs.rmSync(path.join(r.root,'native/New.cs'));assert.equal(decide(helpers,m,o).reason,'unchanged');
 fs.rmSync(path.join(r.root,'native/Helper.cs'));assert.equal(decide(helpers,m,o).reason,'sources','a tracked file removed');
 r.put('native/Helper.cs','class A{}\n');
 r.put('native/Helper.obj','object');r.put('native/sub/Other.cs','class B{int y;}\n');
 assert.equal(decide(helpers,m,o).reason,'unchanged','an ignored build product and native/sub are not native/*.cs');
 assert.deepEqual(sourceFiles(['native/*.cs'],r.root),['native/Helper.cs']);
});

test('changed parameters or toolchain build again (#2496)', t => {
 const r=repo(t),m=load(r.file);
 r.build('native/Helper.exe','exe 1');record(helpers,m,{root:r.root,tools:'csc 4.8'});
 assert.equal(decide({...helpers,params:helpers.params+' /optimize+'},m,{root:r.root,tools:'csc 4.8'}).reason,'params');
 assert.equal(decide(helpers,m,{root:r.root,tools:'csc 4.9'}).reason,'tools');
 assert.equal(decide({...helpers,outputs:['native/Helper.exe','native/Helper2.exe']},m,{root:r.root,tools:'csc 4.8'}).reason,'outputs');
 const entry=entryStep('fontdot',r.root),entries=JSON.parse(fs.readFileSync(path.join(r.root,'native/native-builds.json'),'utf8'));
 r.build('native/FontDot32.dll','... FontDot version=2 ...');record(entry,m,{root:r.root});
 entries[0].selftests=['native/fontdot/selftest/run.cmd'];r.put('native/native-builds.json',JSON.stringify(entries));
 assert.equal(decide(entryStep('fontdot',r.root),m,{root:r.root}).reason,'params','an entry of native-builds.json changed');
});

test('an output altered, missing, or with a newer copy waiting beside it builds again (#2496)', t => {
 const r=repo(t),m=load(r.file),o={root:r.root,tools:''};
 r.build('native/Helper.exe','exe 1');record(helpers,m,o);
 r.build('native/Helper.exe','exe 1 patched');assert.deepEqual(decide(helpers,m,o),{build:true,reason:'altered',file:'native/Helper.exe'});
 r.build('native/Helper.exe','exe 1');assert.equal(decide(helpers,m,o).reason,'unchanged');
 fs.rmSync(path.join(r.root,'native/Helper.exe'));assert.deepEqual(decide(helpers,m,o),{build:true,reason:'missing',file:'native/Helper.exe'});
 assert.equal(record(helpers,m,o),false,'a build without its output is not recorded');
 assert.equal(decide(helpers,m,o).reason,'first');
 r.build('native/Helper.exe','exe 2');assert.equal(record(helpers,m,o),true);
 r.build('native/Helper.updated.exe','exe 3');assert.deepEqual(decide(helpers,m,o),{build:true,reason:'pending',file:'native/Helper.exe'});
 assert.equal(record(helpers,m,o),false,'the build was staged beside the running copy: not recorded');
});

test('an entry keeps its outputs only when tools/native-stale.cjs would pass them; an entry built from outside the repository always builds (#2496)', t => {
 const r=repo(t),m=load(r.file),o={root:r.root};
 const entry=entryStep('fontdot',r.root);
 r.build('native/FontDot32.dll','old build without the string');record(entry,m,o);
 assert.equal(decide(entry,m,o).reason,'marker');
 r.build('native/FontDot32.dll','... FontDot version=2 ...');record(entry,m,o);
 assert.equal(decide(entry,m,o).reason,'unchanged');
 const past=new Date('2001-01-01T00:00:00Z');fs.utimesSync(path.join(r.root,'native/FontDot32.dll'),past,past);
 assert.equal(decide(entry,m,o).reason,'stale','older than the commit of its sources');
 assert.equal(decide(entryStep('hook',r.root),m,o).reason,'external');
});

test('two steps that write the same output agree on it, so neither rebuilds the next time (#2496)', t => {
 const r=repo(t),m=load(r.file),o={root:r.root};
 const a={name:'reader-bridge',sources:['native/*.cs'],outputs:['native/Bridge.exe'],params:'a'},b={...a,name:'galwindowbridge',params:'b',fresh:true};
 r.build('native/Bridge.exe','from a');record(a,m,o);
 assert.equal(decide(b,m,o).reason,'first');r.build('native/Bridge.exe','from b');record(b,m,o);
 assert.equal(decide(a,m,o).reason,'unchanged');assert.equal(decide(b,m,o).reason,'unchanged');
 /* the entry tests its output; when the other step writes the file again, even the same bytes, the entry builds and tests again */
 begin(a,m,o);record(a,m,o);assert.equal(decide(a,m,o).reason,'unchanged');assert.equal(decide(b,m,o).reason,'writer');
});

test('a file outside the listed sources that a build or a self-test really reads builds again (#2496)', t => {
 const r=repo(t),m=load(r.file),o={root:r.root};
 r.put('native/fontdot/FontDot.cpp','#include "../shared/SafeRead.h"\nint a;\n');r.put('native/shared/SafeRead.h','// read\n');
 r.put('native/vsx86.cmd','call vs\n');r.put('native/fontdot/build.cmd','call "%~dp0..\\vsx86.cmd"\ncl FontDot.cpp\n');
 r.put('native/hook/selftest/run-hide.cmd','rem see unrelated.h\ncall :run hide\ncl %1.cpp\nnode "%~dp0fixture.cjs"\n');
 r.put('native/hook/selftest/hide.cpp','#include "../Hide.h"\n');r.put('native/hook/Hide.h','// hide\n');r.put('native/unrelated.h','// no\n');
 r.put('native/hook/selftest/fixture.cjs',"require('../../../core/table.cjs');\n");r.put('core/table.cjs','module.exports=1;\n');
 const entries=JSON.parse(fs.readFileSync(path.join(r.root,'native/native-builds.json'),'utf8'));
 entries[0].selftests=['native/hook/selftest/run-hide.cmd'];r.put('native/native-builds.json',JSON.stringify(entries));r.git('add','-A');r.git('commit','-qm','more');
 const entry=entryStep('fontdot',r.root);
 r.build('native/FontDot32.dll','FontDot version=2');record(entry,m,o);assert.equal(decide(entry,m,o).reason,'unchanged');
 for(const file of ['native/shared/SafeRead.h','native/vsx86.cmd','native/hook/selftest/run-hide.cmd','native/hook/selftest/hide.cpp','native/hook/Hide.h','core/table.cjs']){
  const before=fs.readFileSync(path.join(r.root,file),'utf8');r.put(file,before+'// changed\n');
  assert.equal(decide(entry,m,o).reason,'sources',file);r.put(file,before);assert.equal(decide(entry,m,o).reason,'unchanged',file);}
 r.put('native/unrelated.h','// changed\n');assert.equal(decide(entry,m,o).reason,'unchanged','a file only a comment names');
});

test('the real components: what each reads outside its listed folder is covered (#2496)', () => {
 const files=name=>{const s=entryStep(name);return closure(s.sources,s.seeds);};
 const has=(name,...wanted)=>{const f=files(name);for(const w of wanted)assert.ok(f.includes(w),name+' reads '+w);};
 has('gpuhide','native/fontprobe/GlyphMatch.h','native/vsx86.cmd');
 has('krkrtext','native/shared/MeguLitSafeRead.h','native/vsx86.cmd');
 has('renpytext','native/MeguLitRenpy.py','native/vsx86.cmd');
 has('fontprobe','native/megulithook/selftest/gdihide.cpp','native/megulithook/MeguLitGdiHide.h');
 const engine=closure(['engine']);
 for(const f of ['cx-schemes','cx-hx-schemes','majiro-operands','renpy-languages'])assert.ok(engine.includes('services/original-engines/'+f+'.json'),'engine compiles in '+f);
 assert.ok(!files('gpuhide').some(f=>f.startsWith('native/krkrtext/')),'a change in another component builds only that one');
});

test('a build that fails or is stopped, also under -Full, or whose sources change meanwhile leaves no record (#2496)', t => {
 const r=repo(t),m=load(r.file),o={root:r.root};
 r.build('native/Helper.exe','exe 1');begin(helpers,m,o);assert.equal(record(helpers,m,o),true);
 assert.equal(decide(helpers,m,o).reason,'unchanged');
 begin(helpers,m,o);save(r.file,m); // built again to the same bytes, then a self-test failed: record() never ran
 assert.equal(decide(helpers,load(r.file),o).reason,'first');
 begin(helpers,m,o);r.put('native/Helper.cs','class A{int edited;}\n');
 assert.equal(record(helpers,m,o),false);assert.equal(decide(helpers,m,o).reason,'first');
 begin(helpers,m,o);assert.equal(record(helpers,m,o),true);
});

test('the command line: check exits 10 with the reason, record keeps nothing for a missing output (#2496)', t => {
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megu-native-cli-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const env={...process.env,MEGULIT_NATIVE_CACHE:path.join(dir,'native.json'),MEGULIT_NATIVE_TOOLS:'t',
  MEGULIT_NATIVE_STEP:JSON.stringify({name:'probe',sources:['tools/native-cache.cjs'],outputs:['native/.no-such-output-2496.exe'],params:'p'})};
 const run=verb=>{try{return {code:0,out:execFileSync(process.execPath,[path.join(ROOT,'tools/native-cache.cjs'),verb],{env,encoding:'utf8',windowsHide:true})};}
  catch(e){return {code:e.status,out:String(e.stdout)};}};
 assert.deepEqual(run('check'),{code:10,out:'build probe: first\n'});
 assert.equal(run('record').code,0);
 assert.deepEqual(load(env.MEGULIT_NATIVE_CACHE).components,{});
});

test('Build.ps1 builds every native component through the cache and has -Full; Release.ps1 keeps its own checks (#2496)', () => {
 const build=fs.readFileSync(path.join(ROOT,'tools/Build.ps1'),'utf8'),release=fs.readFileSync(path.join(ROOT,'tools/Release.ps1'),'utf8');
 assert.match(build,/^\uFEFF?param\([^)]*\[switch\]\$Full/,'-Full');
 /* each build command sits inside the block of an Invoke-NativeStep (braces counted from the one that opens it) */
 const inside=[],spans=[];
 for(const m of build.matchAll(/^ ?Invoke-NativeStep [^\n]*\{$/gm)){let depth=0,i=m.index+m[0].length-1;
  for(;i<build.length;i++){if(build[i]==='{')depth++;else if(build[i]==='}'&&--depth===0)break;}
  inside.push(build.slice(m.index,i+1));spans.push([m.index,i+1]);}
 const blocks=inside.join('\n');
 for(const command of [/Invoke-TaskCmd \(Join-Path \$taskRoot \$taskNb\.build\)/,/tools\/build-reader-bridge\.ps1/,/native\/Build-HookBridge\.ps1/,
  /native\/Build-GameStyleProbe\.ps1/,/native\/Build-StartupIsland\.ps1/,/GameProcess\.exe/,/\$taskHelper\[0\]/,/ColdDesk\.exe/,/engine\\Cargo\.toml/,/megulit-engine\.exe/])
  assert.match(blocks,command,'inside a step: '+command);
 const outside=spans.reduceRight((text,[from,to])=>text.slice(0,from)+text.slice(to),build);
 assert.doesNotMatch(outside,/& \$taskCsc|Invoke-TaskCmd \(Join-Path \$taskRoot \$taskNb\.build\)|engine\\Cargo\.toml/,'no native build outside a step');
 assert.match(build,/check @taskAsk/);assert.match(build,/if \(\$Full\) \{ \$taskAsk \+= '--full' \}/,'-Full drops the old record too');
 assert.match(build,/skipped"; \$script:taskSelfTestSkipped = \$true/,'a skipped self-test is not recorded as passed');
 for(const check of [/tools\/native-stale\.cjs/,/Get-ReleaseSignablePaths/,/Missing release binary/,/MeguLit_GDIHIDE armed version=2/,/\$h=EntryHash \$e/])assert.match(release,check);
 assert.doesNotMatch(release,/native-cache/,'Release.ps1 does not consult the cache');
 assert.match(fs.readFileSync(path.join(ROOT,'.gitignore'),'utf8'),/^\/\.build-cache\/$/m,'the record is not a release input');
});
