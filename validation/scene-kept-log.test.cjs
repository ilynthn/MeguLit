// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 旧句有时压在标题画面上，日志里看不出场景探针有没有看过。看过玩家的点击、画面变了却没收台词时，留下原因和看到的数；画面没变的普通点击不记。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{execFileSync}=require('node:child_process');
const csc=['C:/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe'].find(f=>fs.existsSync(f));

test('点击以后画面变了而台词没收：说出原因；画面没变：不说',{skip:!csc&&'no csc'},()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-kept-')),exe=path.join(dir,'t.exe'),main=path.join(dir,'main.cs');
 fs.writeFileSync(main,`using System;using System.Drawing;using System.Drawing.Imaging;
static class M{static DateTime t=new DateTime(2026,1,1);static GameSceneProbe p;
 static Bitmap Pic(Color scene,Color box){var b=new Bitmap(640,360,PixelFormat.Format32bppArgb);using(var g=Graphics.FromImage(b)){g.Clear(scene);using(var br=new SolidBrush(box))g.FillRectangle(br,0,252,640,108);}return b;}
 static void Run(Bitmap b,int ms){for(int i=0;i<ms/170+1;i++){t=t.AddMilliseconds(170);p.Step(b,t);}}
 static string Play(Bitmap line,Bitmap after){p=new GameSceneProbe{ClickPages=true,Full=false};p.Line(t);Run(line,2400);p.Input(t);Run(after,3500);return p.Hidden?"hidden":p.Reason.StartsWith("kept")?p.Reason:"quiet";}
 static void Main(){var dark=Color.FromArgb(8,8,20);using(var day=Pic(Color.SkyBlue,dark))using(var title=Pic(Color.Orange,Color.Orange))Console.Write(Play(day,day)+"|"+Play(day,title));}}`);
 try{execFileSync(csc,['/nologo','/target:exe','/platform:x64','/reference:System.Drawing.dll','/out:'+exe,...['native/GameCapture.cs','native/GameSceneProbe.cs'].map(f=>path.join(__dirname,'..',f)),main],{windowsHide:true});
  const [still,title]=execFileSync(exe,[],{windowsHide:true,timeout:30000,encoding:'utf8'}).split('|');
  assert.equal(still,'quiet');
  assert.match(title,/^kept: asked, not over the line \d+ ms after the input, \d+ pictures, picture \d+\/\d+\/\d+% box \d+\/\d+%$/);}
 finally{fs.rmSync(dir,{recursive:true,force:true});}
});
