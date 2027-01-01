// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 没校准过的游戏，云端实录：游戏自己的确认框、设置页已经盖在台词上，阅读层的旧句还压在上面。
   1. 鼠标一移上去就出来的一排菜单按钮被当成选项，对这次点击的观察就此结束，接着弹出的「ゲームを中断しますか？」没人看；
   2. 黑底上散着几行红字的设置页，变的格子不到一半，不算整页。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{execFileSync}=require('node:child_process');
const csc=['C:/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe'].find(f=>fs.existsSync(f));
const {GalNative}=require('../core/gal-native.cjs'),{OverlayPlacement}=require('../core/overlay-placement.cjs'),{profileFor}=require('../core/profiles/index.cjs');

test('截图里：菜单被当成选项以后，点出来的确认框仍然问一次；散在黑底上的设置页也问，关掉就回来',{skip:!csc&&'no csc'},()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-question-')),exe=path.join(dir,'t.exe'),main=path.join(dir,'main.cs');
 fs.writeFileSync(main,`using System;using System.Drawing;using System.Drawing.Imaging;
static class M{static DateTime t=new DateTime(2026,1,1);static GameSceneProbe p;
 static Bitmap Pic(Color scene,Color box,params int[] r){var b=new Bitmap(640,360,PixelFormat.Format32bppArgb);using(var g=Graphics.FromImage(b)){g.Clear(scene);using(var br=new SolidBrush(box))g.FillRectangle(br,0,252,640,108);for(int i=0;i<r.Length;i+=4)g.FillRectangle(Brushes.Red,r[i],r[i+1],r[i+2],r[i+3]);}return b;}
 static bool? Run(Bitmap b,int ms){bool? r=null;for(int i=0;i<ms/170+1;i++){t=t.AddMilliseconds(170);var v=p.Step(b,t);if(v.HasValue)r=v;}return r;}
 static string Play(Bitmap line,Bitmap page,bool options){p=new GameSceneProbe{ClickPages=true};p.Line(t);Run(line,2400);p.Input(t);if(options){Run(line,170);p.Options(t);}
  Run(page,1300);if(!p.Ask)return "quiet";bool box=p.Over!=null;if(!p.OverLine(p.InputMillis))return "refused";bool? early=Run(page,2000);return (box?"box":"page")+(early==true?" early":"")+(Run(line,600)==true?" back":" gone");}
 static void Main(){var dark=Color.FromArgb(8,8,20);
  using(var day=Pic(Color.SkyBlue,dark))using(var ask=Pic(Color.SkyBlue,dark,180,130,280,92))using(var face=Pic(Color.SkyBlue,dark,290,80,60,50))using(var other=Pic(Color.Orange,Color.Orange))
  using(var black=Pic(Color.Black,dark))using(var words=Pic(Color.Black,Color.Black,90,46,430,13,90,86,430,13,90,126,430,13,90,166,430,13,90,206,430,13,90,246,430,13,90,286,430,13))using(var some=Pic(Color.Black,dark,90,46,230,13,90,86,230,13))
   Console.Write(string.Join(",",new[]{Play(day,ask,true),Play(day,ask,false),Play(day,face,true),Play(day,other,true),Play(black,words,false),Play(black,some,false)}));}}`);
 try{execFileSync(csc,['/nologo','/target:exe','/platform:x64','/reference:System.Drawing.dll','/out:'+exe,...['native/GameCapture.cs','native/GameSceneProbe.cs'].map(f=>path.join(__dirname,'..',f)),main],{windowsHide:true});
  assert.deepEqual(execFileSync(exe,[],{windowsHide:true,timeout:30000,encoding:'utf8'}).split(','),
   ['box back','box back','quiet','quiet','box back','quiet'],'选项后的确认框、平常的确认框、选项后的小图、点出选项的新场景、散字的设置页、只在一处的字');}
 finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('那个框就是选项自己时，台词不收；选项在别处、框压着台词才收',()=>{
 const over=[.267,.38,.466,.24],placement=Object.assign(Object.create(OverlayPlacement.prototype),{profile:profileFor({engine:'cmvs',exe:'Z:/no/game.exe'}),client:[1280,720],rowPage:[{id:'cmvs:2',rects:[[272,304,900,32]]}],current:{id:'cmvs:2',engine:'cmvs',rects:[[272,304,900,32]]},engineSeen:true,clears:true,goneId:null});
 const ask=hookChoices=>Object.assign(Object.create(GalNative.prototype),{hooks:{state:{hookChoices}},placement}).scenePage({inputAt:5,over});
 const at=(x0,y0,x1,y1)=>({text:'x',x0,y0,x1,y1});
 assert.deepEqual(ask(null),{type:'scenePage',inputAt:5});
 assert.deepEqual(ask({items:[at(9,20,97,43),at(881,20,1058,43)],sw:1280,sh:720}),{type:'scenePage',inputAt:5},'菜单条上的按钮');
 assert.equal(ask({items:[at(400,300,800,340),at(400,360,800,400)],sw:1280,sh:720}),null,'框里就是选项');
 assert.deepEqual(ask({items:[at(400,300,800,340),at(400,360,800,400)],sw:1280,sh:720,at:4}),{type:'scenePage',inputAt:5},'点击之前就有的选项，玩家在上面又打开了东西');
 assert.equal(ask({items:[{text:'はい'},{text:'いいえ'}]}),null,'不知道选项在哪里');
});
