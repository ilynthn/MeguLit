// SPDX-License-Identifier: GPL-3.0-or-later
/* validation/bridge-input-replay.test.cjs: compiled with the reader bridge's sources. Drives its hook procedures and its pointer property
   directly; no key is pressed, no window is shown. */
using System;using System.Collections;using System.Collections.Generic;using System.Reflection;using System.Runtime.InteropServices;using System.Windows.Forms;
static class BridgeInputReplay{
 [DllImport("user32.dll",CharSet=CharSet.Unicode)]static extern IntPtr GetProp(IntPtr window,string name);
 const BindingFlags All=BindingFlags.Static|BindingFlags.Instance|BindingFlags.Public|BindingFlags.NonPublic;
 static object Get(string n){return typeof(GalWindowBridge).GetField(n,All).GetValue(null);}
 static void Set(string n,object v){typeof(GalWindowBridge).GetField(n,All).SetValue(null,v);}
 static object Call(Type t,string n,params object[] a){return t.GetMethod(n,All).Invoke(null,a);}
 /* the pointer is over a place whose presses are the game's, on this window; a desktop without input has no pointer position to ask for */
 static void Passed(IntPtr window){var mark=typeof(GalWindowBridge).GetMethod("MarkPassed",All);if(mark!=null)mark.Invoke(null,new object[]{window});else Call(typeof(GalWindowBridge),"ShowPassed");}
 static readonly System.Text.StringBuilder Out=new System.Text.StringBuilder();
 static void Say(string n,object v){Out.Append(Out.Length==0?"":",").Append('"').Append(n).Append("\":").Append(v is bool?((bool)v?"true":"false"):v.ToString());}
 /* two presses 1.7 s apart that the main loop handles together, then two 100 ms apart: how often the layer was toggled */
 static int Toggles(string proc,int message,Func<uint,byte[]> info,int up){
  int count=0;bool before=(bool)Get("CoverEnabled");
  foreach(uint time in new uint[]{5000,6700,9000,9100}){var bytes=info(time);IntPtr p=Marshal.AllocHGlobal(bytes.Length);Marshal.Copy(bytes,0,p,bytes.Length);
   /* whatever modifiers are held on this machine right now are the hotkey's */
   ((uint[])typeof(BridgeHotkeys).GetField("Mods",All).GetValue(null))[1]=(uint)Call(typeof(BridgeHotkeys),"ModsNow");
   Call(typeof(BridgeHotkeys),proc,0,new IntPtr(message),p);Call(typeof(BridgeHotkeys),proc,0,new IntPtr(up),p);Marshal.FreeHGlobal(p);}
  Set("CoverToggled",false);
  /* the main loop's own drain (GalWindowBridge.Main), with the time a queued entry carries, or now when it carries none */
  var queue=(IEnumerable)typeof(BridgeHotkeys).GetField("Fired",All).GetValue(null);
  foreach(object entry in queue){var time=entry.GetType().GetField("Time");Call(typeof(GalWindowBridge),"ToggleCover",time==null?unchecked((uint)Environment.TickCount):(uint)time.GetValue(entry));
   bool now=(bool)Get("CoverEnabled");if(now!=before)count++;before=now;}
  while(((ICollection)queue).Count>0){var args=new object[]{null};queue.GetType().GetMethod("TryDequeue").Invoke(queue,args);}
  return count;
 }
 static void Put(byte[] b,int at,uint v){BitConverter.GetBytes(v).CopyTo(b,at);}
 [STAThread]static int Main(){
  var output=Console.Out;Console.SetOut(System.IO.TextWriter.Null);
  BridgeHotkeys.InFront=delegate{return true;};BridgeHotkeys.KeyLive=delegate{return true;};
  BridgeHotkeys.Configure(new Dictionary<string,object>{{"menuMods",0},{"menuKey",0},{"menuMouse",0},{"coverMods",0},{"coverKey",0},{"coverMouse",2},{"bindMods",0},{"bindKey",0},{"bindMouse",0}});
  Say("mouse",Toggles("HookProc",0x20B,t=>{var b=new byte[40];Put(b,8,1u<<16);Put(b,16,t);return b;},0x20C));
  /* a key alone is not a choice the settings take; here it stands for the modifiers no one holds */
  foreach(var set in new[]{new{Name="Mods",Value=0u},new{Name="Keys",Value=0x87u},new{Name="Mouse",Value=0u}})((uint[])typeof(BridgeHotkeys).GetField(set.Name,All).GetValue(null))[1]=set.Value;
  Say("key",Toggles("KeyProc",0x100,t=>{var b=new byte[32];Put(b,0,0x87);Put(b,12,t);return b;},0x101));
  using(var first=new Form())using(var second=new Form()){
   IntPtr a=first.Handle,z=second.Handle;var wide=new GalWindowBridge.Rect(-60000,-60000,60000,60000);
   {/* without its constructor: that starts the real mouse hook */
    var gate=System.Runtime.Serialization.FormatterServices.GetUninitializedObject(typeof(ReaderPointerGate));Set("PointerGate",gate);
    var context=typeof(ReaderPointerGate).GetField("Current",All);
    Func<IntPtr,object> over=w=>new ReaderPointerGate.Context(w,IntPtr.Zero,wide,false,new GalWindowBridge.Rect[0],null,null,null,null,false,new[]{wide});
    Set("Overlay",a);context.SetValue(gate,over(a));Passed(a);Say("first",GetProp(a,"MeguLitPassed")!=IntPtr.Zero);
    Set("Overlay",z);context.SetValue(gate,over(z));Passed(z);Say("second",GetProp(z,"MeguLitPassed")!=IntPtr.Zero);
    context.SetValue(gate,null);Passed(IntPtr.Zero);Say("left",GetProp(z,"MeguLitPassed")!=IntPtr.Zero);
    Set("Overlay",IntPtr.Zero);}
  }
  output.WriteLine("{"+Out+"}");return 0;
 }
}
