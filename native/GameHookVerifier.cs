// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Threading;
public sealed class GameHookVerifier : IDisposable {
 [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
 [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
 [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr h,out GalWindowBridge.Rect r);
 readonly Action<object> Emit;volatile int Generation;volatile bool Disposed;Dictionary<string,object> Pending;IntPtr Target;DateTime Due;
 public GameHookVerifier(Action<object> emit){Emit=emit;}
 static double Num(Dictionary<string,object>d,string k,double v){object x;double n;return d.TryGetValue(k,out x)&&Double.TryParse(Convert.ToString(x,System.Globalization.CultureInfo.InvariantCulture),System.Globalization.NumberStyles.Float,System.Globalization.CultureInfo.InvariantCulture,out n)?n:v;}
 public void Request(IntPtr target,Dictionary<string,object> d){
  Generation++;Target=target;Pending=d;Due=DateTime.UtcNow.AddMilliseconds(850);
 }
 public void Cancel(){Generation++;Pending=null;}
 public void Tick(){
  if(Disposed||Pending==null||DateTime.UtcNow<Due)return;
  var request=Pending;Pending=null;IntPtr hwnd=Target;int serial=Generation;
  new Thread(delegate(){
   string source=Convert.ToString(request["source"]),stage=Convert.ToString(request["stage"]);
   long sequence=Convert.ToInt64(request["sequence"]);
   try {
    bool checkedLine=CaptureSchedule.For(hwnd).Run(CaptureSchedule.Use.Verify,delegate{
     if(Disposed||serial!=Generation)return true;
     GalWindowBridge.Rect client;
     if(!GetClientRect(hwnd,out client)||IsIconic(hwnd))throw new OperationCanceledException();
     int width=client.Right,height=client.Bottom;
     int x=(int)(width*Num(request,"scanX",5)/100),y=(int)(height*Num(request,"scanY",70)/100);
     int rw=Math.Max(1,(int)(width*Num(request,"scanWidth",92)/100)),rh=Math.Max(1,(int)(height*Num(request,"scanHeight",28)/100));
     var region=Rectangle.Intersect(new Rectangle(0,0,width,height),new Rectangle(x,y,rw,rh));
     var result=GameTextMask.ProbeOriginal(hwnd,width,height,region,source);
     if(!Disposed&&serial==Generation)Emit(new{type="hookVisual",sequence=sequence,stage=stage,sample=1,final=true,valid=true,matched=result.Matched,japaneseCharacters=result.JapaneseCharacters,recognizedCharacters=result.Characters,sourceCharacters=GameTextMask.Normalize(source).Length,checkedAt=DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),region=new{x=region.X,y=region.Y,width=region.Width,height=region.Height}});
     return true;
    });
    if(!checkedLine&&!Disposed&&serial==Generation)Emit(new{type="hookVisual",sequence=sequence,stage=stage,valid=false,skipped=true,error="本句画面检查已暂缓"});
   }catch(Exception e){if(!Disposed&&serial==Generation)Emit(new{type="hookVisual",sequence=sequence,stage=stage,valid=false,error=e.Message});}
  }){IsBackground=true,Priority=ThreadPriority.BelowNormal,Name="MeguLit hide check"}.Start();
 }
 public void Dispose(){Disposed=true;Cancel();}
}
