// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 云端实测 S51：开头几句的底是一整片纯色，画面上只有字。把字收起来拍的那张没有任何变化，被当成「读不到的窗口」扔掉，
   连着六句都没量到字的粗细，细体一直画到有了背景图才变粗。 */
process.env.MEGULIT_RELAY_BASE??='off';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync,spawnSync}=require('node:child_process');
const root=path.join(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,'native',f),'utf8');
test('纯色底上只有字：收起字的那张画面照样能用，底色对不上就不用',{skip:process.platform!=='win32'},t=>{
 const work=fs.mkdtempSync(path.join(os.tmpdir(),'flat-frame-'));t.after(()=>fs.rmSync(work,{recursive:true,force:true}));
 const exe=path.join(work,'flat.exe'),files=[path.join(__dirname,'helpers','FlatFrameReplay.cs'),path.join(root,'native','GlyphLook.cs'),path.join(root,'native','CaptureSchedule.cs')];
 let code=read('GameCapture.cs');
 for(const api of ['BitBlt','PrintWindow'])code=code.replace(new RegExp('\\[DllImport\\([^\\n]*?\\)\\]static extern bool '+api+'\\(([^;]+)\\);'),(_all,args)=>
  'static bool '+api+'('+args+'){return FlatFrameReplay.'+api+'('+args.split(',').map(a=>a.trim().split(' ').at(-1)).join(',')+');}');
 const capture=path.join(work,'GameCapture.cs'),entry=path.join(work,'Entry.cs');fs.writeFileSync(capture,code);
 /* the call GameTextMask.LookPicture makes */
 const call=read('GameTextMask.cs').match(/GameCapture\.LookFrame\(target,client,flat,out screen\)/);
 fs.writeFileSync(entry,'partial class FlatFrameReplay {static bool Frame(System.IntPtr hwnd,System.Drawing.Bitmap client,bool flat){bool screen;return '+call[0].replace('target','hwnd')+';}}');
 execFileSync(path.join(process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319','csc.exe'),['/nologo','/reference:System.Drawing.dll','/reference:System.Windows.Forms.dll','/out:'+exe,...files,capture,entry],{cwd:work,windowsHide:true});
 const r=spawnSync(process.execPath,[path.join(root,'tools/run-isolated.cjs'),exe],{cwd:work,encoding:'utf8',timeout:25000});
 assert.equal(r.status,0,r.stdout+r.stderr);
 const look=read('GameTextMask.cs').match(/public void Look\([\s\S]*?\n    \}/)[0];
 assert.match(look,/phase=="start"[\s\S]*?var px=take\(true\)[\s\S]*?if\(!GlyphLook\.Same\(/);
 /* S60：拍的时候前后各黑一帧。PrintWindow 会让 DirectX 游戏多交一帧黑的，这里一次都不许用 */
 assert.doesNotMatch(read('GameCapture.cs').match(/public static bool LookFrame\([\s\S]*?\n \}/)[0],/\bInto\(|PrintWindow|LayoutFrame/);assert.doesNotMatch(look,/[^.\w]Capture\(/);
});

/* 2026-12-26 竖排的一部：引擎收到「把字放出来」后约 0.25 秒才画，量字的画面张数在那之前就用完了，连着三句都说没有字，
   译文整场没有描边。每张画面自己算一轮，不会用完 */
test('游戏慢一点才把字画出来，量字的那段时间里还拿得到有字的画面',{skip:process.platform!=='win32'},t=>{
 const work=fs.mkdtempSync(path.join(os.tmpdir(),'look-frames-'));t.after(()=>fs.rmSync(work,{recursive:true,force:true}));
 const mask=read('GameTextMask.cs'),look=mask.match(/public void Look\([\s\S]*?\n    \}/)[0],group=mask.match(/byte\[\] LookPicture\([\s\S]*?group:(new CaptureSchedule\.FrameGroup\(turns\.Epoch,\d+\))/)[1].replace('turns','schedule');
 const within=Number(look.match(/else if\(t>(\d+)\)break;/)[1]),pause=Number(look.match(/was=now;System\.Threading\.Thread\.Sleep\((\d+)\)/)[1]);
 const entry=path.join(work,'Entry.cs'),exe=path.join(work,'frames.exe');
 fs.writeFileSync(entry,`using System;static class Frames{static int Main(){using(var schedule=new CaptureSchedule((uint)System.Diagnostics.Process.GetCurrentProcess().Id,null)){
  schedule.Bind();
  int after=0;for(int at=0;at<${within};at+=${pause}+5){int now=at;schedule.Run(CaptureSchedule.Use.Layout,delegate{if(now>=250)after++;return true;},group:${group});}
  Console.WriteLine(after);return after>=2?0:1;}}}`);
 execFileSync(path.join(process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319','csc.exe'),['/nologo','/out:'+exe,path.join(root,'native','CaptureSchedule.cs'),entry],{cwd:work,windowsHide:true});
 const r=spawnSync(exe,[],{cwd:work,encoding:'utf8',windowsHide:true,timeout:20000});assert.equal(r.status,0,'pictures of the text: '+r.stdout+r.stderr);
});
