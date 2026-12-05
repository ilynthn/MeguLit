// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* ライムライト・レモネードジャム（聚光灯下的青柠恋曲）FANZA 1.10, first launch 2026-12-05: the reader showed no line, furigana or translation
   for minutes. The script model's dump (native/megulit-engine.exe, run with spawnSync) had finished in 5 s, but the game launcher
   MeguLit.exe --spawn-outside-job, created in the same second, inherited the dump's stdout/stderr pipes and kept them open as long as the
   game ran; spawnSync waited for them, and every line waited for the model. Here a stand-in engine writes its result and leaves a
   process that holds its stdout: the reader must take the result when the engine exits. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{execFileSync}=require('node:child_process');
const csc=process.platform==='win32'?path.join(process.env.SystemRoot||'C:\\Windows','Microsoft.NET','Framework64','v4.0.30319','csc.exe'):'';
const SRC=`using System;using System.IO;using System.Diagnostics;
class Engine{static int Main(string[] a){string o=null;for(int i=0;i<a.Length-1;i++)if(a[i]=="--out")o=a[i+1];
 File.WriteAllText(o,"{\\"scripts\\":[{\\"name\\":\\"a.ks\\",\\"active\\":true,\\"lines\\":[{\\"index\\":0,\\"id\\":\\"a.ks#0\\",\\"kind\\":\\"narration\\",\\"text\\":\\"\\u305d\\u3053\\"}],\\"choices\\":[]}]}");
 var held=Process.Start(new ProcessStartInfo(Path.Combine(Environment.SystemDirectory,"ping.exe"),"-n 25 127.0.0.1"){UseShellExecute=false,CreateNoWindow=true});
 File.WriteAllText(Path.Combine(Path.GetDirectoryName(Path.GetDirectoryName(o)),"held.pid"),held.Id.ToString());return 0;}}`;

test('the script reader takes the dump when the engine exits, even while another process holds its output',{skip:!csc||!fs.existsSync(csc)},()=>{
 const root=fs.mkdtempSync(path.join(process.env.MEGULIT_TMP||os.tmpdir(),'script-pipes-'));fs.mkdirSync(path.join(root,'native'));
 fs.writeFileSync(path.join(root,'engine.cs'),SRC);
 execFileSync(csc,['/nologo','/out:'+path.join(root,'native','megulit-engine.exe'),path.join(root,'engine.cs')],{cwd:root,windowsHide:true});
 const {readScripts}=require('../services/original-engines/rust-reader.cjs');const cache=path.join(root,'cache');
 const t0=Date.now();let scripts;
 try{scripts=readScripts(root,(_work,out)=>['dump',root,'--out',out],cache);}
 finally{const pid=Number(fs.readFileSync(path.join(cache,'held.pid'),'utf8'));try{process.kill(pid);}catch{}}
 const ms=Date.now()-t0;
 assert.deepEqual(scripts.map(s=>s.lines[0].text),['そこ']);
 assert.ok(ms<10000,'the reader waited '+ms+' ms for a process that is not the engine');
 fs.rmSync(root,{recursive:true,force:true});});
