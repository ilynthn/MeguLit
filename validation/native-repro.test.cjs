// SPDX-License-Identifier: GPL-3.0-or-later
/* #2496: Build.ps1 rebuilds every native program, and Release.ps1 offers a hot package only when no file in native/ changed.
   So the same sources must build to the same bytes. These checks read the build scripts (they run on any OS; whether
   Windows' compilers then give equal bytes is checked by building twice on Windows):
   - tools/build-env.ps1 gives MSVC (cl through CL, link through _LINK_) and Rust (the target's rustflags) /Brepro;
   - no native build script clears those variables;
   - every C# compiler call of a shipped build passes /deterministic+, and none of them is bound to the .NET Framework
     csc, which knows no such switch. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const ROOT=path.join(__dirname,'..');
const read=rel=>fs.readFileSync(path.join(ROOT,rel),'utf8');
const walk=(dir,keep)=>fs.readdirSync(path.join(ROOT,dir),{withFileTypes:true}).flatMap(e=>{const rel=dir+'/'+e.name;
 return e.isDirectory()?walk(rel,keep):keep(rel)?[rel]:[];});

test('build-env gives MSVC and Rust /Brepro, so time stamps and image ids are content hashes (#2496)', () => {
 const env=read('tools/build-env.ps1');
 const pairs=[...env.matchAll(/@\('([A-Z_0-9]+)','([^']+)'\)/g)].map(m=>[m[1],m[2]]);
 const has=(name,flag)=>pairs.some(([n,f])=>n===name&&f.includes(flag));
 assert.ok(has('CL','/Brepro'),'cl: CL carries /Brepro');
 assert.ok(has('_LINK_','/Brepro'),'link: _LINK_ carries /Brepro');
 assert.ok(has('CARGO_TARGET_X86_64_PC_WINDOWS_MSVC_RUSTFLAGS','link-arg=/Brepro'),'Rust: the linker gets /Brepro');
 assert.doesNotMatch(env,/\$taskCsc\s*=\s*Join-Path[^\n]*v4\.0\.30319\\csc\.exe/i,'$taskCsc is not the .NET Framework csc');
});

test('no native build script clears CL or _LINK_ (#2496)', () => {
 const scripts=walk('native',rel=>/\.(cmd|bat)$/i.test(rel)&&!/\/selftest\//i.test(rel));
 assert.ok(scripts.length>10,'the build scripts are found');
 const bad=[];
 for(const rel of scripts)for(const line of read(rel).split(/\r?\n/)){
  const m=/\bset\s+"?(CL|_CL_|LINK|_LINK_)=([^"\r\n]*)/i.exec(line);
  if(m&&!new RegExp('%'+m[1]+'%','i').test(m[2]))bad.push(`${rel}: ${line.trim()}`);}
 assert.deepEqual(bad,[]);
});

test('every C# build of a shipped program is deterministic (#2496)', () => {
 const scripts=['tools/Build.ps1','tools/build-reader-bridge.ps1',...walk('native',rel=>/\/Build-[^/]*\.ps1$/.test(rel))];
 const calls=[],missing=[],framework=[];
 for(const rel of scripts){const text=read(rel),lines=text.split(/\r?\n/);
  lines.forEach((line,i)=>{
   if(/\$\w*(csc|compiler)\w*\s*=\s*Join-Path[^\n]*v4\.0\.30319\\csc\.exe/i.test(line))framework.push(`${rel}:${i+1}`);
   const call=/&\s*\$(\w*(?:csc|compiler)\w*)\b(?!\s*-)/i.exec(line);if(!call)return;
   calls.push(`${rel}:${i+1}`);
   const splats=[...line.matchAll(/@(\w+)/g)].map(m=>m[1]);
   const viaSplat=splats.some(v=>lines.some(l=>l.includes('$'+v)&&l.includes("'/deterministic+'")));
   if(!line.includes('/deterministic+')&&!viaSplat)missing.push(`${rel}:${i+1}`);});}
 assert.ok(calls.length>=8,`the compiler calls are found (${calls.length})`);
 assert.deepEqual(missing,[],'C# calls without /deterministic+');
 assert.deepEqual(framework,[],'scripts bound to the .NET Framework csc');
});
