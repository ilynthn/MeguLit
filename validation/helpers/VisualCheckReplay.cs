// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Reflection;
using System.Threading;
using System.Windows.Forms;

// Compiled with the bridge under test. RunOnTestDesktop isolates this synthetic game.
class VisualCheckReplay {
 static long ticks;
 static int shots;
 static bool box=true;
 static string line;
 static bool choices;
 static bool gotChoices,hidden,restored;
 static readonly int[] confirmed=new int[4];
 static readonly ManualResetEvent firstFrame=new ManualResetEvent(false),releaseFirst=new ManualResetEvent(false);
 static string slowSource;
 public static void BeforeRecognition(string source){
  if(source==slowSource){firstFrame.Set();releaseFirst.WaitOne(25000);}
 }
 static void Until(Func<bool> done,int timeout){
  var clock=Stopwatch.StartNew();
  while(!done()&&clock.ElapsedMilliseconds<timeout)Pump(20);
 }
 static void Output(object message){
  var t=message.GetType();var kind=(string)t.GetProperty("type").GetValue(message,null);
  if(kind=="hookChoiceBoxes"){
   var items=(object[])t.GetProperty("items").GetValue(message,null);
   Console.WriteLine("CHOICES "+new System.Web.Script.Serialization.JavaScriptSerializer().Serialize(message));
   gotChoices=items.Length==2 && (int)items[0].GetType().GetProperty("y0").GetValue(items[0],null)<(int)items[1].GetType().GetProperty("y0").GetValue(items[1],null);
  }
  if(kind=="hookVisual"){
   int seq=Convert.ToInt32(t.GetProperty("sequence").GetValue(message,null));
   bool valid=(bool)t.GetProperty("valid").GetValue(message,null);
   if(valid && seq>=0 && seq<confirmed.Length && (seq==0 || !(bool)t.GetProperty("matched").GetValue(message,null)))
    Interlocked.Increment(ref confirmed[seq]);
   Console.WriteLine("OBSERVED "+message);
  }
 }
 static void Observation(Form form,GameSceneProbe scene,MethodInfo observe){
  if(observe==null){var changed=scene.Tick(form.Handle,800,480);if(changed==false)hidden=true;if(changed==true)restored=true;}
  else observe.Invoke(null,new object[]{form.Handle,800,480});
 }
 static void ObserveFor(Form form,GameSceneProbe scene,MethodInfo observe,int ms){
  var t=Stopwatch.StartNew();
  while(t.ElapsedMilliseconds<ms){Observation(form,scene,observe);Pump(40);}
 }

 public static void Count(long start) {
  Interlocked.Increment(ref shots);
  Interlocked.Add(ref ticks, Stopwatch.GetTimestamp() - start);
 }
 static readonly BindingFlags flags = BindingFlags.Static | BindingFlags.NonPublic;
 static readonly MethodInfo command = typeof(GalWindowBridge).GetMethod("Command", flags);
 static GameHookVerifier verifier;
 static void Send(string type, params object[] pairs) {
  var d = new Dictionary<string, object> { { "type", type } };
  for (int i = 0; i < pairs.Length; i += 2) d.Add((string)pairs[i], pairs[i+1]);
  command.Invoke(null, new object[]{d});
 }
 static void Pump(int ms) {
  var watch = Stopwatch.StartNew();
  while (watch.ElapsedMilliseconds < ms) {
   Application.DoEvents();
   verifier.Tick();
   Thread.Sleep(10);
  }
 }
 static int Phase(string name, Action run) {
  Interlocked.Exchange(ref shots, 0); Interlocked.Exchange(ref ticks, 0);
  var process = Process.GetCurrentProcess();
  var cpu = process.TotalProcessorTime;
  var elapsed = Stopwatch.StartNew();
  run();
  var used = process.TotalProcessorTime - cpu;
  Console.WriteLine("METRIC {0} {1} {2:F3} {3:F3} {4:F3}", name, shots, elapsed.Elapsed.TotalSeconds,
      ticks * 1000.0 / Stopwatch.Frequency, used.TotalMilliseconds);
  return shots;
 }
#if CAPTURE_SCHEDULE
 static bool ScheduleRules(uint pid){
  long now=0;
  var calls=new List<long>();
  var logs=new List<string>();
  using(var gate=new CaptureSchedule(pid,logs.Add,()=>now))
  using(var other=new CaptureSchedule(pid,logs.Add,()=>now)){
   gate.Bind();
   foreach(long at in new long[]{0,1999,2000,6999,7000,36999,37000,99999}){
    now=at;gate.Next();gate.Run(CaptureSchedule.Use.Art,delegate{calls.Add(now);return false;});
   }
   bool backoff=String.Join(",",calls)=="0,2000,7000,37000"&&logs.FindAll(x=>x.Contains("stopped")).Count==1;
   Console.WriteLine("BACKOFF "+String.Join(",",calls));
   gate.Recovery(true);gate.Search(true);
   gate.Activity(true,true);
   if(gate.Run(CaptureSchedule.Use.Scene,()=>true,true))return false;
   gate.Search(false);gate.Activity(false);
   int busy=0,overlap=0,completed=0;
   using(var started=new ManualResetEvent(false)){
    var thread=new Thread(delegate(){gate.Run(CaptureSchedule.Use.Page,delegate{
     Interlocked.Increment(ref busy);started.Set();Thread.Sleep(70);
     Interlocked.Decrement(ref busy);Interlocked.Increment(ref completed);return true;
    });});
    thread.Start();started.WaitOne();
    other.Run(CaptureSchedule.Use.Choices,delegate{overlap=busy;completed++;return true;});thread.Join();
   }
   Console.WriteLine("SERIAL completed="+completed+" overlap="+overlap);
   return backoff&&overlap==0&&completed==2;
  }
 }
#endif
 [STAThread] public static int Main(string[] args) {
  Console.OutputEncoding=new System.Text.UTF8Encoding(false);
  var lines=new System.Web.Script.Serialization.JavaScriptSerializer().Deserialize<string[]>(System.IO.File.ReadAllText(args[0]));line=lines[0];
  Thread.CurrentThread.CurrentCulture = System.Globalization.CultureInfo.InvariantCulture;
  using (var form = new Form { ClientSize = new Size(800, 480), BackColor = Color.DarkBlue }) {
   form.Paint += delegate(object sender, PaintEventArgs e) {
    e.Graphics.FillRectangle(Brushes.Orange, 80, 80, 240, 140);
    if(box){e.Graphics.FillRectangle(Brushes.Black,0,335,800,145);
     using(var font=new Font("Yu Gothic",22))e.Graphics.DrawString(line,font,Brushes.White,35,350);}
    if(choices)using(var font=new Font("Yu Gothic",24)){
     e.Graphics.FillRectangle(Brushes.White,40,80,700,230);
     e.Graphics.DrawString("明日へ進む",font,Brushes.Black,80,115);
     e.Graphics.DrawString("ここで休む",font,Brushes.Black,80,205);
    }
   };
   form.Show(); form.Update();
   verifier = new GameHookVerifier(Output);
   using (var locator = new PageLocator(Output)) {
    foreach (var entry in new Dictionary<string,object>{{"HookVerifier",verifier},{"PageLocate",locator},{"Target",form.Handle}})
     typeof(GalWindowBridge).GetField(entry.Key, flags).SetValue(null, entry.Value);
    var bind=typeof(GalWindowBridge).GetMethod("BindCapture",flags);
    if(bind!=null)bind.Invoke(null,new object[]{form.Handle});
    // Warm up JIT, WinRT OCR and window capture before recording CPU time.
    Send("hookVerify", "source","これは準備です","stage","hidden","sequence",0);
    Until(()=>confirmed[0]>0,15000);
    int[] perLine=new int[3];
    var dialogue = Phase("dialogue", delegate {
     slowSource=lines[0];
     for (int i=1;i<=3;i++) {
      int before=shots;
      // The original is hidden. The frame still shows the dialogue box.
      line="";form.Refresh();Send("visualPage","settled",true);
      Send("hookVerify","source",lines[i-1],"stage","hidden","sequence",i);
      if(i==1)Until(()=>firstFrame.WaitOne(0),10000);
      else Until(()=>confirmed[i]>0,4500);
      perLine[i-1]=shots-before;
      if(i==2)releaseFirst.Set();
     }
     Until(()=>confirmed[1]>0 && confirmed[2]>0 && confirmed[3]>0,3000);
     Console.WriteLine("OBSERVED shots="+String.Join(",",perLine)+" confirmations="+String.Join(",",new[]{confirmed[1],confirmed[2],confirmed[3]}));
    });
    line=lines[2];form.Refresh();
    var cut = Phase("cutscene", delegate {
     Send("visualActivity","paused",true);
     Send("artScan","on",true);
     Pump(4200);
    });
    var page = Phase("page", delegate {
     Send("visualActivity","paused",false);
     Send("artScan","on",true);
     Pump(3400);
    });
    Send("artScan","on",false);Pump(800);
    var observe=typeof(GalWindowBridge).GetMethod("ObserveWindow",flags);
    var scene=(GameSceneProbe)typeof(GalWindowBridge).GetField("Scene",flags).GetValue(null);
    Send("captureProfile","recovery",true);Send("visualPage","settled",true);
    Phase("dialog-window",delegate{
     ObserveFor(form,scene,observe,700);
     var last=typeof(GameSceneProbe).GetField("last",BindingFlags.Instance|BindingFlags.NonPublic);
     var ready=Stopwatch.StartNew();
     while(last.GetValue(scene)==null && ready.ElapsedMilliseconds<6000){Observation(form,scene,observe);Pump(50);}
     var recovering=typeof(GalWindowBridge).GetField("Recovering",flags);
     lock(scene){scene.Input();if(recovering!=null)recovering.SetValue(null,true);}
     Console.WriteLine("OBSERVED baseline="+(last.GetValue(scene)!=null));
     box=false;form.Refresh();ObserveFor(form,scene,observe,5100);
     hidden=hidden||scene.Reason.StartsWith("text window hidden");
     box=true;form.Refresh();ObserveFor(form,scene,observe,4600);
     restored=restored||scene.Reason=="text window back";
    });
    choices=true;form.Refresh();
    var options=new System.Collections.ArrayList{"明日へ進む","ここで休む"};
    Phase("choices",delegate{
     Send("visualPage","settled",true);
     Send("choiceLocate","options",options);Pump(1900);
     Send("choiceLocate","options",options);Pump(1900);
     var wait=Stopwatch.StartNew();while(!gotChoices&&wait.ElapsedMilliseconds<3500)Pump(50);
    });
    Phase("style",delegate{
     Send("visualPage","settled",true);
     for(int i=0;i<2;i++){
      try{GameStyleProbe.Probe(new Dictionary<string,object>{{"hwnd",form.Handle.ToInt64()},{"pid",Process.GetCurrentProcess().Id},{"source",line},{"automatic",true},{"captureMode","window"}});}
      catch(OperationCanceledException){}
      Pump(500);
     }
    });
    foreach(string type in new[]{"sceneShot","sceneFrame","sceneProbe","clientShot","rawFrame"}){
     Phase(type,delegate{
      Send("visualPage","settled",true);
      Send(type,"id","1","file",System.IO.Path.Combine(System.IO.Path.GetDirectoryName(args[0]),"replay.megulit-frame"));Pump(750);
      Send(type,"id","2","file",System.IO.Path.Combine(System.IO.Path.GetDirectoryName(args[0]),"replay.megulit-frame"));Pump(750);
     });
    }
    Console.WriteLine("OBSERVED hidden={0} restored={1} twoChoices={2}",hidden,restored,gotChoices);
    Send("visualActivity","paused",true,"skip",true);
    bool manual=!String.IsNullOrEmpty(GameAudio.Screenshot(form.Handle,800,480));
    Console.WriteLine("OBSERVED manual="+manual);
    bool rules=manual;
#if CAPTURE_SCHEDULE
    rules=rules&&ScheduleRules((uint)Process.GetCurrentProcess().Id);
#endif
    return rules&&dialogue==3&&Array.TrueForAll(perLine,x=>x==1)&&confirmed[1]==1&&confirmed[2]==1&&confirmed[3]==1&&cut==0&&page==1&&hidden&&restored&&gotChoices ? 0 : 1;
   }
  }
 }
}
