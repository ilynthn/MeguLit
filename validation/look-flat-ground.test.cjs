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
