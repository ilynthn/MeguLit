// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const repo=path.join(__dirname,'..');
/* 2026-12-04 (player, v1.4.27, ひぐらしのなく頃に奉 綿流し編: the game's line stayed under the reader's): the package had no Unity
   text plugin and Release.ps1 published it. The package check now refuses such a package. */
test('Release.ps1 refuses a package without the Unity text plugin pack',{skip:process.platform!=='win32'},()=>{
 const release=fs.readFileSync(path.join(repo,'tools','Release.ps1'),'utf8');
 const made=release.indexOf('[IO.Compression.ZipFile]::Open($zipPath,\'Create\')'),checked=release.indexOf('Assert-ReleaseUnityTextPack $Root $zipPath'),hashed=release.indexOf('$hash=(Get-FileHash $zipPath');
 assert.ok(made>0&&checked>made&&hashed>checked,'the finished package is checked before it is hashed, packaged into the installer or published');
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'megulit-release-unity-'));
 try{
  const script=path.join(dir,'check.ps1');
  fs.writeFileSync(script,[
   'param([string]$Root,[string]$Work)','$ErrorActionPreference=\'Stop\'',
   '. (Join-Path $Root \'tools/release-signing.ps1\')',
   'Add-Type -AssemblyName System.IO.Compression.FileSystem',
   'function New-Package([string]$Name,[string]$Skip,[string]$Cut){',
   ' $path=Join-Path $Work $Name;$zip=[IO.Compression.ZipFile]::Open($path,\'Create\')',
   ' try{',
   '  $base=Join-Path $Root \'setup/unity-text\'',
   '  foreach($file in Get-ChildItem -LiteralPath $base -Recurse -File){',
   '   $rel=$file.FullName.Substring($base.Length+1).Replace([char]92,[char]47);if($rel -eq $Skip){continue}',
   '   $entry=$zip.CreateEntry("MeguLit/setup/unity-text/$rel");$out=$entry.Open()',
   '   try{$bytes=[IO.File]::ReadAllBytes($file.FullName);if($rel -eq $Cut){$bytes=$bytes[0..9]};$out.Write($bytes,0,$bytes.Length)}finally{$out.Dispose()}',
   '  }',
   '  $entry=$zip.CreateEntry(\'MeguLit/MeguLit.exe\');$entry.Open().Dispose()',
   ' }finally{$zip.Dispose()}',
   ' $path',
   '}',
   'function Try-Package([string]$Name,[string]$Skip,[string]$Cut){try{Assert-ReleaseUnityTextPack $Root (New-Package $Name $Skip $Cut);"$Name ok"}catch{"$Name " + $_.Exception.Message}}',
   'Try-Package complete.zip \'\' \'\'',
   'Try-Package no-plugin.zip MeguLitUnityText.dll \'\'',
   'Try-Package no-loader.zip x86/winhttp.dll \'\'',
   'Try-Package cut-plugin.zip \'\' MeguLitUnityText.dll',
   '$empty=Join-Path $Work \'v1.4.27.zip\';$zip=[IO.Compression.ZipFile]::Open($empty,\'Create\');$zip.CreateEntry(\'MeguLit/MeguLit.exe\').Open().Dispose();$zip.Dispose()',
   'try{Assert-ReleaseUnityTextPack $Root $empty;\'v1.4.27.zip ok\'}catch{\'v1.4.27.zip \' + $_.Exception.Message}',
  ].join('\r\n'));
  const r=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',script,'-Root',repo,'-Work',dir],{encoding:'utf8',windowsHide:true,timeout:120000});
  assert.equal(r.status,0,r.stdout+r.stderr);
  assert.deepEqual(r.stdout.trim().split(/\r?\n/),[
   'complete.zip ok',
   'no-plugin.zip Package has no setup/unity-text/MeguLitUnityText.dll (Unity text plugin pack)',
   'no-loader.zip Package has no setup/unity-text/x86/winhttp.dll (Unity text plugin pack)',
   'cut-plugin.zip Package has another setup/unity-text/MeguLitUnityText.dll than pack.json lists',
   'v1.4.27.zip Package has no setup/unity-text/pack.json (Unity text plugin pack)',
  ]);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
