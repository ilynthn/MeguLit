// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 实机（BGI 引擎，快速存档）：游戏自己弹出「存好了」的提示，把画面压暗，一秒后阅读层让开；提示过一会儿自己消失，中间没有
   点击。以前只在点击后的 2.5 秒里看画面，提示消失时没人看，框里空着等到下一次点击。现在从被盖住那一刻起再看一阵。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFileSync}=require('node:child_process');
const ROOT=path.join(__dirname,'..'),csc=path.join(process.env.SystemRoot||'C:\\Windows','Microsoft.NET','Framework64','v4.0.30319','csc.exe');
test('游戏自己弹出又自己收起的提示：收起以后还有画面可看，台词回得来；玩家藏起文字框的不多看',{skip:!fs.existsSync(csc)&&'requires the Windows .NET Framework compiler',timeout:120000},t=>{
 const work=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-page-return-'));t.after(()=>fs.rmSync(work,{recursive:true,force:true}));
 const source=fs.readFileSync(path.join(ROOT,'native','CaptureSchedule.cs'),'utf8'),exe=path.join(work,'replay.exe');
 execFileSync(csc,['/nologo','/langversion:5','/codepage:65001',...(/public void Page\(/.test(source)?['/define:PAGE']:[]),'/out:'+exe,path.join(ROOT,'native','CaptureSchedule.cs'),path.join(ROOT,'validation','helpers','PageReturnReplay.cs')],{windowsHide:true});
 const [page,hidden]=execFileSync(exe,[],{windowsHide:true,encoding:'utf8'}).trim().split(/\r?\n/).map(l=>l.split(' ').slice(1).map(Number));
 /* the notice closed 2.5 s after the click; the probe shows the line on the second picture with it back */
 assert.ok(page.filter(ms=>ms>2600&&ms<3200).length>=2,'提示收起以后立刻有两张画面');
 assert.ok(page.at(-1)<7200,'一直开着的页面不会一直截图');
 assert.ok(hidden.length>0&&hidden.at(-1)<2500,'别的隐藏和以前一样只看点击后的一阵');
 assert.match(fs.readFileSync(path.join(ROOT,'native','GalWindowBridge.cs'),'utf8'),/if\(Scene\.BoxHidden&&Scene\.Page\)ProbeFrames\.Page\(Scene\.InputMillis,DateTime\.UtcNow\)/);
});
