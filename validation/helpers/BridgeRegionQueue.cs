// SPDX-License-Identifier: GPL-3.0-or-later
/* validation/bridge-region-queue.test.cjs: compiled with the reader bridge's sources. Puts reports in the bridge's queue as its input thread
   does and lets it work through them against a window of its own that is never shown; every shape that window is given is written down. */
using System;using System.Collections;using System.Collections.Generic;using System.IO;using System.Reflection;using System.Runtime.InteropServices;using System.Windows.Forms;
static class BridgeRegionQueue{
 [DllImport("user32.dll")]static extern int GetWindowRgnBox(IntPtr window,out GalWindowBridge.Rect box);
 const BindingFlags All=BindingFlags.Static|BindingFlags.Public|BindingFlags.NonPublic;
 static readonly Type Bridge=typeof(GalWindowBridge);
 static void Set(string n,object v){Bridge.GetField(n,All).SetValue(null,v);}
 static readonly List<string> Shapes=new List<string>();
 class Layer:Form{protected override void WndProc(ref Message m){base.WndProc(ref m);
  if(m.Msg==0x47){GalWindowBridge.Rect box;if(GetWindowRgnBox(Handle,out box)>1){string s=(box.Right-box.Left)+"x"+(box.Bottom-box.Top);if(Shapes.Count==0||Shapes[Shapes.Count-1]!=s)Shapes.Add(s);}}}}
 static Dictionary<string,object> Report(int seq,int width,int drag){
  var box=new Dictionary<string,object>{{"x",10},{"y",10},{"width",width},{"height",20},{"lookup",true}};var line=new Dictionary<string,object>{{"x",10},{"y",40},{"width",10},{"height",10}};
  return new Dictionary<string,object>{{"type","hitRegions"},{"seq",seq},{"menuOpen",false},{"lookupDrag",drag},{"regions",new ArrayList{box,line}}};}
 static string Run(params Dictionary<string,object>[] commands){
  Shapes.Clear();var said=new StringWriter();Console.SetOut(said);
  object queue=Bridge.GetField("Commands",All).GetValue(null);var add=queue.GetType().GetMethod("Enqueue");foreach(var c in commands)add.Invoke(queue,new object[]{c});
  var all=Bridge.GetMethod("RunCommands",All);
  if(all!=null)all.Invoke(null,null);
  else{var take=queue.GetType().GetMethod("TryDequeue");var a=new object[]{null};while((bool)take.Invoke(queue,a)){Bridge.GetMethod("Command",All).Invoke(null,new[]{a[0]});a[0]=null;}}
  Bridge.GetMethod("DrainOutput",All).Invoke(null,null);
  var seqs=new List<string>();foreach(string l in said.ToString().Split('\n'))if(l.Contains("\"regionShown\""))seqs.Add(System.Text.RegularExpressions.Regex.Match(l,"\"seq\":(\\d+)").Groups[1].Value);
  return "{\"shapes\":[\""+String.Join("\",\"",Shapes)+"\"],\"shown\":["+String.Join(",",seqs)+"]}";
 }
 [STAThread]static int Main(){
  var output=Console.Out;
  using(var layer=new Layer{FormBorderStyle=FormBorderStyle.None,ShowInTaskbar=false,Width=800,Height=600})using(var game=new Form()){
   Set("Overlay",layer.Handle);Set("Target",game.Handle);Set("TranslationMode",true);Set("Captured",true);Set("IsShown",true);
   Set("LastRect",new GalWindowBridge.Rect(0,0,800,600));Set("HasLastRect",true);
   var lines=new List<string>();
   lines.Add("\"queued\":"+Run(Report(1,100,0),Report(2,200,0),Report(3,150,0),Report(4,300,0)));
   lines.Add("\"alone\":"+Run(Report(5,120,0)));
   lines.Add("\"again\":"+Run(Report(5,120,0)));
   lines.Add("\"drag\":"+Run(Report(6,130,0),Report(7,140,0),Report(8,140,1),Report(9,140,1),Report(10,160,0),Report(11,170,0)));
   lines.Add("\"lookup\":"+Run(Report(12,180,0),new Dictionary<string,object>{{"type","lookup"},{"open",false}},Report(13,190,0)));
   output.WriteLine("{"+String.Join(",",lines)+"}");
   Set("Overlay",IntPtr.Zero);Set("Target",IntPtr.Zero);
  }
  return 0;
 }
}
