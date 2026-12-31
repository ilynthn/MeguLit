// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* P0 2026-11-21: a runtime-dump pack with a known fault is never loaded, and an installed pack is not fetched again by itself.
   2026-12-26: the pack users had (contract 4, built 2026-11-28) had the game paint itself about once a second, and Direct3D 9 games flashed
   black each time (S60, S50 and S24 in the cloud runs). What decides is compiled and asked here with files on disk, as HookBridge does. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const {compileRoslyn,findRoslynCompiler}=require('./helpers/roslyn-compile.cjs');
const N=p=>fs.readFileSync(path.join(__dirname,'..','native',p),'utf8');
const CONTRACT=6;
test('a dump DLL older than the contract is not put into a game, in either of its two places',{skip:!findRoslynCompiler()&&'environment: no C# compiler'},t=>{
 const work=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-dump-pack-'));t.after(()=>fs.rmSync(work,{recursive:true,force:true}));
 const main=path.join(work,'Ask.cs'),exe=path.join(work,'Ask.exe');
 fs.writeFileSync(main,'using System;static class Ask{static void Main(string[] a){string why,d=RuntimeDumpPack.Dll(a[0],a[1],"32",out why);Console.Write((d??"none")+"\\n"+why);}}');
 compileRoslyn(['/nologo','/codepage:65001','/out:'+exe,path.join(__dirname,'..','native','HookTarget.cs'),main]);
 let n=0;const ask=({pack,packDll,beside,besideJson})=>{
  const install=path.join(work,'app'+ ++n),dir=path.join(install,'runtime','runtime-dump'),native=path.join(install,'native');fs.mkdirSync(dir,{recursive:true});fs.mkdirSync(native,{recursive:true});
  const dll=(folder,c)=>fs.writeFileSync(path.join(folder,'MeguLitDump32.dll'),Buffer.concat([Buffer.from([0x4d,0x5a,0,0xff,0x81]),Buffer.from(c?'MeguLitDump contract='+c+'\0':'an older build'),Buffer.from([0,0x9d])]));
  if(pack!=null){fs.writeFileSync(path.join(dir,'pack.json'),JSON.stringify({pack:'runtime-dump',version:'1.0.2',contract:pack}));dll(dir,packDll);}
  if(beside!=null)dll(native,beside);if(besideJson)fs.writeFileSync(path.join(native,'pack.json'),'{}');
  const r=spawnSync(exe,[install,native],{encoding:'utf8',windowsHide:true});assert.equal(r.status,0,r.stderr);const [file,why]=r.stdout.split('\n');
  return {file:file==='none'?'none':path.relative(install,file).replaceAll('\\','/'),why};};
 const PACK='runtime/runtime-dump/MeguLitDump32.dll',BESIDE='native/MeguLitDump32.dll';
 assert.deepEqual(ask({}),{file:'none',why:''},'nothing installed: nothing to say');
 const old=ask({pack:4,packDll:0});assert.equal(old.file,'none','the pack of 2026-11-28');assert.match(old.why,/contract 4 is below 6/);
 assert.equal(ask({pack:6,packDll:0}).file,'none','a new pack.json over an old DLL');
 assert.equal(ask({pack:5,packDll:5}).file,'none','the pack that searched every read on the game\'s own thread');
 assert.equal(ask({pack:6,packDll:6}).file,PACK);
 assert.equal(ask({pack:7,packDll:7}).file,PACK);
 const beside=ask({beside:0});assert.equal(beside.file,'none','an old DLL next to HookBridge');assert.match(beside.why,/beside HookBridge contract 0 is below 6/);
 assert.equal(ask({beside:6}).file,BESIDE,'a new development build');
 assert.equal(ask({pack:4,packDll:0,beside:0}).file,'none','two old ones');
 assert.equal(ask({pack:4,packDll:0,beside:6}).file,BESIDE,'the new one beside an old pack');
 assert.equal(ask({beside:6,besideJson:true}).file,'none');});
test('HookBridge loads only what that says, and every place names the same contract',()=>{
 const cs=N('HookBridge.cs');
 assert.match(cs,/static string RuntimeDumpDll\(string bit\)\{[^\n]*RuntimeDumpPack\.Dll\(/);
 assert.equal((cs.match(/"MeguLitDump"/g)||[]).length,0,'the DLL is found by RuntimeDumpPack only');
 assert.match(cs,/static void RuntimeDumpNow\([^\n]*string dll=RuntimeDumpDll\(bit\),exe="";if\(dll==null\)return;/);
 assert.match(N('HookTarget.cs'),new RegExp(`internal const int Min=${CONTRACT};`));
 assert.match(N('runtimedump/RuntimeDump.cpp'),new RegExp(`int MeguLitDumpVersion\\(\\) \\{ return ${CONTRACT}; \\}`));
 assert.match(N('runtimedump/RuntimeDump.cpp'),new RegExp(`dllexport\\) const char MeguLitDumpContract\\[\\] = "MeguLitDump contract=${CONTRACT}";`));
 assert.match(N('runtimedump/pack.ps1'),new RegExp(`contract=${CONTRACT};`));
 assert.match(N('runtimedump/pack.ps1'),/Contains\('PrintWindow'\)/,'a DLL that prints the game window is never packed');
 assert.match(N('runtimedump/pack-manifest.cjs'),new RegExp(`contract:${CONTRACT},`));});
/* asking for contract 6 while the address still gives the old zip would fetch it again at every start of a game */
test('the manifest asks for no more than the pack it points to has',()=>{
 const pack=JSON.parse(fs.readFileSync(path.join(__dirname,'..','setup','runtime.json'),'utf8').replace(/^\uFEFF/,'')).packs['runtime-dump'];
 assert.equal(pack.contract,pack.urls.some(u=>u.includes('runtime-dump-v1.0.3'))?5:CONTRACT);});
