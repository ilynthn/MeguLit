// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.IO;
using System.Reflection;
using System.Web.Script.Serialization;

// Compiled with the reader bridge (validation/text-detect-native.test.cjs). Cover mode finds the box of a game without its area
// (GameTextMask locate, native/TextDetect.cs):
//  --fallback <dir>        no model file, then a file Windows ML cannot load: there is no detector and the box is read with Windows
//                          OCR as before (reader "ocr"; on a Windows without Japanese OCR, OCR's own message)
//  --samples <model> <dir> the annotated game pictures in <dir>/annotations.json: the box and lines found on each, with the time of
//                          every run on the GPU and on the CPU
// Prints one JSON line per check; exit 0 when the fallback holds.
static class TextDetectReplay {
 const BindingFlags Flags=BindingFlags.NonPublic|BindingFlags.Instance|BindingFlags.Static|BindingFlags.Public;
 static readonly JavaScriptSerializer Json=new JavaScriptSerializer{MaxJsonLength=int.MaxValue};
 static Dictionary<string,object> Read(object o){return Json.Deserialize<Dictionary<string,object>>(Json.Serialize(o));}
 // a game picture: a scene, a dark box at the bottom and two lines of Japanese on it
 static Bitmap Scene(){
  var image=new Bitmap(1280,720,PixelFormat.Format32bppArgb);
  using(var g=Graphics.FromImage(image)){
   using(var sky=new LinearGradientBrush(new Rectangle(0,0,1280,720),Color.FromArgb(150,180,215),Color.FromArgb(70,90,60),90f))g.FillRectangle(sky,0,0,1280,720);
   using(var box=new SolidBrush(Color.FromArgb(28,30,48)))g.FillRectangle(box,80,500,1120,200);
   g.TextRenderingHint=TextRenderingHint.AntiAliasGridFit;
   using(var font=new Font("Yu Gothic UI",30f,FontStyle.Bold,GraphicsUnit.Pixel)){
    g.DrawString("去っていく馬車を見送りながら、",font,Brushes.White,150,540);
    g.DrawString("懐のロザリオを握り締める。",font,Brushes.White,150,590);}
  }
  return image;
 }
 static object Find(Bitmap frame){
  var mask=new GameTextMask(o=>{});var find=typeof(GameTextMask).GetMethod("CoverFind",Flags);
  try{return Read(find.Invoke(mask,new object[]{frame,26}));}
  catch(TargetInvocationException error){return new Dictionary<string,object>{{"message",error.InnerException.Message}};}
 }
 static int Fallback(string dir){
  bool ok=true;var report=new Dictionary<string,object>();
  using(var frame=Scene()){
   TextDetect.Open(Path.Combine(dir,"none.onnx"),false);
   var missing=Read(Find(frame));missing["available"]=TextDetect.Available;missing["device"]=TextDetect.Device;report["missing"]=missing;
   string broken=Path.Combine(dir,"broken.onnx");File.WriteAllBytes(broken,new byte[]{1,2,3,4,5,6,7,8});
   TextDetect.Open(broken,false);
   var bad=Read(Find(frame));bad["available"]=TextDetect.Available;bad["device"]=TextDetect.Device;report["broken"]=bad;
   foreach(var r in new[]{missing,bad}){
    bool ocr=r.ContainsKey("reader")&&(string)r["reader"]=="ocr",noOcr=r.ContainsKey("message")&&((string)r["message"]).Contains("OCR");
    if((bool)r["available"]||!(ocr||noOcr))ok=false;
   }
   if((string)missing["device"]!="missing"||!((string)bad["device"]).StartsWith("failed"))ok=false;
  }
  report["ok"]=ok;Console.WriteLine("FALLBACK "+Json.Serialize(report));
  return ok?0:1;
 }
 static int Samples(string model,string dir){
  var list=Json.Deserialize<List<Dictionary<string,object>>>(File.ReadAllText(Path.Combine(dir,"annotations.json")));
  foreach(var cpu in new[]{false,true}){
   TextDetect.Open(model,cpu);if(!TextDetect.Available){Console.WriteLine("SAMPLES "+Json.Serialize(new{device=TextDetect.Device,cpu}));continue;}
   var results=new List<object>();
   foreach(var sample in list){
    using(var image=new Bitmap(Path.Combine(dir,(string)sample["file"])))
    using(var frame=image.Clone(new Rectangle(0,0,image.Width,image.Height),PixelFormat.Format32bppArgb)){
     var times=new List<double>();List<Rectangle> lines=null;
     for(int i=0;i<11;i++){lines=TextDetect.Lines(frame);times.Add(TextDetect.LastMs);}
     var found=TextDetect.Locate(frame,lines,Convert.ToInt32(sample["chars"]));
     var rows=new List<int[]>();if(found!=null)foreach(var r in found.Lines)rows.Add(new[]{r.Left,r.Top,r.Right,r.Bottom});
     results.Add(new{file=sample["file"],box=found==null?null:new[]{found.Box.Left,found.Box.Top,found.Box.Right,found.Box.Bottom},lines=rows,ms=times.GetRange(1,10)});
    }
   }
   Console.WriteLine("SAMPLES "+Json.Serialize(new{device=TextDetect.Device,cpu,results}));
  }
  return 0;
 }
 static int Main(string[] args){
  TextDetect.LogPath=null; // no log file next to a test build
  if(args.Length==2&&args[0]=="--fallback")return Fallback(args[1]);
  if(args.Length==3&&args[0]=="--samples")return Samples(args[1],args[2]);
  Console.Error.WriteLine("usage: --fallback <dir> | --samples <model> <dir>");return 2;
 }
}
