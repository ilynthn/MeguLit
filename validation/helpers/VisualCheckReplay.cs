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
 static readonly int[] confirmed=new int[6];
 static readonly ManualResetEvent firstFrame=new ManualResetEvent(false),releaseFirst=new ManualResetEvent(false);
 static string slowSource;
 public static void BeforeRecognition(string source){
  if(source==slowSource){firstFrame.Set();releaseFirst.WaitOne(25000);}
 }
 static void Until(Func<bool> done,int timeout){
  var clock=Stopwatch.StartNew();
  while(!done()&&clock.ElapsedMilliseconds<timeout)Pump(20);
 }
 static readonly HashSet<string> menuText=new HashSet<string>();
 static bool MenuShows(params string[] text){lock(menuText)return menuText.SetEquals(text);}
 static bool CatalogFields(){
  const string title="明日へ進む",description="ここで休む";
  Send("visualPage","settled",true);
  Send("visualActivity","paused",true,"hiddenBox",true);
  int first=Phase("catalog-fields",delegate{
   Send("menuLocate","slot","title","text",title);
   Send("menuLocate","slot","description","text",description);
   Until(()=>MenuShows(title,description),20000);
  });
  bool located=MenuShows(title,description);
  int redraw=Phase("catalog-redraw",delegate{
   Send("menuLocate","slot","title","text",title);
   Send("menuLocate","slot","description","text",description);
   Pump(1250);
  });
  bool stayed=MenuShows(title,description);
  Send("visualPage","settled",true);
  bool cleared=MenuShows();
  int reopen=Phase("catalog-reopen",delegate{
   Send("menuLocate","slot","title","text",title);
   Until(()=>MenuShows(title),20000);
  });
  Console.WriteLine("OBSERVED catalog located={0} stable={1} cleared={2} reopened={3}",located,stayed,cleared,MenuShows(title));
  bool reopened=MenuShows(title);
  Send("visualActivity","paused",true,"skip",true);
  int skip=Phase("catalog-skip",delegate{
   Send("menuLocate","slot","detail","text",description);
   Pump(1100);
  });
  Send("visualActivity","paused",false);
  int resumed=Phase("catalog-resume",delegate{
   Send("menuLocate","slot","detail","text",description);
   Until(()=>MenuShows(title,description),20000);
  });
  return first==2&&located&&redraw==0&&stayed&&cleared&&reopen==1&&reopened&&skip==0&&resumed==1&&MenuShows(title,description);
 }
 static void Output(object message){
  var t=message.GetType();var kind=(string)t.GetProperty("type").GetValue(message,null);
#if CAPTURE_SCHEDULE
  if(kind=="artText"&&(string)t.GetProperty("text").GetValue(message,null)=="タイトル")
   titleHidden=!(bool)t.GetProperty("visible").GetValue(message,null);
#endif
  if(kind=="artText" && t.GetProperty("role")!=null && (string)t.GetProperty("role").GetValue(message,null)=="menu"){
   string text=(string)t.GetProperty("text").GetValue(message,null);
   lock(menuText){
    if(!(bool)t.GetProperty("visible").GetValue(message,null))menuText.Remove(text);
    else if(((System.Collections.ICollection)t.GetProperty("rows").GetValue(message,null)).Count>0)menuText.Add(text);
   }
  }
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
 // Observe until the probe reports what the window now shows. A fixed window measured a busy machine's late
 // capture as "not restored".
 static void ObserveUntil(Form form,GameSceneProbe scene,MethodInfo observe,Func<bool> done,int ms){
  var t=Stopwatch.StartNew();
  while(!done()&&t.ElapsedMilliseconds<ms){Observation(form,scene,observe);Pump(40);}
 }

 static int cancelNextBlt;
 static long cancelledAt,resumedAt;
 public static void BeforeBlt(){
  if(Interlocked.Exchange(ref cancelNextBlt,0)==1){
   Interlocked.Exchange(ref cancelledAt,Stopwatch.GetTimestamp());
   throw new OperationCanceledException();
  }
  if(Interlocked.Read(ref cancelledAt)!=0)Interlocked.CompareExchange(ref resumedAt,Stopwatch.GetTimestamp(),0);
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
   foreach(long at in new long[]{0,1999,2000,6999,7000,36999,37000,66999,67000,96999,97000}){
    now=at;gate.Run(CaptureSchedule.Use.Art,delegate{calls.Add(now);return false;});
   }
   bool backoff=String.Join(",",calls)=="0,2000,7000,37000,67000,97000";
   Console.WriteLine("BACKOFF "+String.Join(",",calls));
   var group=new CaptureSchedule.FrameGroup(gate.Epoch,1);
   try{gate.Run(CaptureSchedule.Use.Verify,delegate{throw new OperationCanceledException();},group:group);}catch(OperationCanceledException){}
   bool retried=gate.Run(CaptureSchedule.Use.Verify,()=>true,group:group);
   Console.WriteLine("OBSERVED cancelledFrameReplaced="+retried);
   backoff=backoff&&retried&&group.Remaining==0;
   gate.Activity(true,false,false,true);
   if(!gate.Run(CaptureSchedule.Use.NamedArt,()=>true)||gate.Run(CaptureSchedule.Use.NamedArt,()=>true)
      ||gate.Run(CaptureSchedule.Use.Verify,()=>true))return false;
   gate.Recovery(true);gate.Search(true);
   gate.Activity(true,true);
   if(gate.Run(CaptureSchedule.Use.Scene,()=>true,true)||gate.Run(CaptureSchedule.Use.NamedArt,()=>true))return false;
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
 static bool ConfirmationFrames(Form form,PageLocator locator,string tape){
  var schedule=CaptureSchedule.For(form.Handle);
  var scene=(GameSceneProbe)typeof(GalWindowBridge).GetField("Scene",flags).GetValue(null);
  var observe=typeof(GalWindowBridge).GetMethod("ObserveWindow",flags);
  Send("captureProfile","recovery",false);
  Send("dialogSceneLine");Send("visualPage","settled",true);
  choices=false;box=true;form.Refresh();ObserveFor(form,scene,observe,350);
  lock(scene)scene.Input();
  schedule.Next();box=false;form.Refresh();ObserveFor(form,scene,observe,3000);
  bool sceneHidden=scene.Reason.StartsWith("text window hidden");
  Console.WriteLine("OBSERVED nonBrunsHidden="+sceneHidden);

  string raw=tape+".megulit-frame";
  Send("visualPage","settled",true);
  Func<bool,bool> sample=confirm=>{
   System.IO.File.Delete(raw);Send("rawFrame","file",raw,"id","row","scriptRowConfirm",confirm);
   Until(()=>System.IO.File.Exists(raw),1200);
   return System.IO.File.Exists(raw)&&new System.IO.FileInfo(raw).Length==800*480*4;
  };
  bool first=sample(false),second=sample(true);
  Console.WriteLine("OBSERVED scriptRowFrames="+first+","+second);

  int glassRight=0;
  using(var glass=new GlassLayer()){
   glass.Scheduler=schedule;
   glass.Emit=msg=>{
    var type=msg.GetType();
    if(type.GetProperty("image")!=null)
     Interlocked.Exchange(ref glassRight,(int)type.GetProperty("x").GetValue(msg,null)+(int)type.GetProperty("w").GetValue(msg,null));
   };
   var origin=form.PointToClient(Screen.PrimaryScreen.Bounds.Location);
   Action<int> move=x=>{glass.Set(new List<GlassLayer.Box>{new GlassLayer.Box(origin.X+x,origin.Y+40,60,60)},0);glass.Follow(form.Handle,true);};
   move(40);Until(()=>glassRight!=0,4000);Pump(350);
   move(380);Until(()=>glassRight>=origin.X+440,3500);
   bool moved=glassRight>=origin.X+440;
   Console.WriteLine("OBSERVED movedGlass="+moved);
   first=first&&moved;
  }

  var commands=new System.Web.Script.Serialization.JavaScriptSerializer().Deserialize<Dictionary<string,object>[]>(System.IO.File.ReadAllText(tape+".commands"));
  command.Invoke(null,new object[]{commands[0]});
  string hash;double score;
  // A colourful, detailed bare scene passes both image scorers.
  using(var picture=new Bitmap(800,480))using(var g=Graphics.FromImage(picture)){
   for(int y=0;y<480;y+=30)for(int x=0;x<800;x+=30)
    g.FillRectangle((x+y)%60==0?Brushes.Gold:Brushes.DarkBlue,x,y,30,30);
   using(var screen=form.CreateGraphics())screen.DrawImageUnscaled(picture,0,0);
  }
  bool card=GameAudio.SceneShot(form.Handle,800,480,out score,out hash)!="";
  bool sentence=GameAudio.SceneFrame(form.Handle,800,480,out score,out hash)!="";
  command.Invoke(null,new object[]{commands[1]});
  int cut=Phase("clean-skip",delegate{GameAudio.SceneShot(form.Handle,800,480,out score,out hash);GameAudio.SceneFrame(form.Handle,800,480,out score,out hash);});
  Console.WriteLine("OBSERVED hiddenCard="+card+" hiddenSentence="+sentence+" skipShots="+cut);
  Send("visualActivity","paused",false);
  var groups=new List<List<PageLocator.Row>>{new List<PageLocator.Row>{new PageLocator.Row("タイトル",new Rectangle(20,20,120,32))}};
  typeof(PageLocator).GetMethod("ScanReconcile",BindingFlags.NonPublic|BindingFlags.Instance,null,new[]{groups.GetType(),typeof(int),typeof(int)},null).Invoke(locator,new object[]{groups,800,480});
  int clearShots=Phase("clear-title",delegate{command.Invoke(null,new object[]{commands[2]});});
  Console.WriteLine("OBSERVED titleHidden="+titleHidden+" clearShots="+clearShots);
  return sceneHidden&&first&&second&&card&&sentence&&cut==0&&titleHidden&&clearShots==0;
 }
 static bool titleHidden;
#endif
 [System.Runtime.InteropServices.DllImport("user32.dll")] static extern IntPtr GetDesktopWindow();
 [System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
 public static IntPtr Foreground;
 // Tick may hide the window again in the same call. Observe the real HWND during
 // WM_WINDOWPOSCHANGED as well as after the return, so a one-message flash fails.
 sealed class ReplayReader : Form {
  public readonly Panel Dialogue=new Panel();
  public bool Observing,LayerShown,DialogueShown;
  public ReplayReader(){FormBorderStyle=FormBorderStyle.None;Controls.Add(Dialogue);}
  protected override void WndProc(ref Message message){
   base.WndProc(ref message);
   if(Observing&&message.Msg==0x47){
    LayerShown|=IsWindowVisible(message.HWnd);
    DialogueShown|=IsWindowVisible(Dialogue.Handle);
   }
  }
 }
 static bool ReplayReturn(bool tick,bool cover,bool dialogue,bool fullscreen){
  using(var game=new Form())using(var layer=new ReplayReader()){
   game.FormBorderStyle=FormBorderStyle.None;game.StartPosition=FormStartPosition.Manual;
   game.Bounds=Screen.PrimaryScreen.Bounds;
   if(!fullscreen)game.Size=new Size(game.Width/2,game.Height/2);
   game.Show();layer.Show();
   var bridge=typeof(GalWindowBridge);
   foreach(var pair in new Dictionary<string,object>{
    {"Target",game.Handle},{"Overlay",layer.Handle},{"OverlayPid",Process.GetCurrentProcess().Id},
    {"PreferredOverlay",layer.Handle},{"TranslationMode",true},{"IsShown",true},{"HasLastRect",false},
    {"CoverEnabled",true},{"DialogVisible",true},{"MaskLayer",new NativeMaskLayer()}
   })bridge.GetField(pair.Key,flags).SetValue(null,pair.Value);
   var guard=bridge.GetMethod("GuardLayers",flags);
   var timer=bridge.GetMethod("Tick",flags);
   Foreground=game.Handle;
   timer.Invoke(null,null); // Prime ordinary placement before the window manager hides the layer.
   if(!IsWindowVisible(layer.Dialogue.Handle)||!TopmostGuard.IsTopmost(layer.Handle))return false;
   Foreground=GetDesktopWindow();guard.Invoke(null,new object[]{3u});
   if(TopmostGuard.IsTopmost(layer.Handle))return false;
   bridge.GetField("CoverEnabled",flags).SetValue(null,cover);
   bridge.GetField("DialogVisible",flags).SetValue(null,dialogue);
   layer.Hide();
   if(IsWindowVisible(layer.Handle)||IsWindowVisible(layer.Dialogue.Handle))return false;
   layer.Observing=true;
   Foreground=game.Handle;
   if(tick)timer.Invoke(null,null);
   else guard.Invoke(null,new object[]{3u});
   bool actualLayer=IsWindowVisible(layer.Handle),actualDialogue=IsWindowVisible(layer.Dialogue.Handle);
   bool top=TopmostGuard.IsTopmost(layer.Handle)&&TopmostGuard.IsAbove(layer.Handle,game.Handle);
   // 2026-12-24: a reader window hidden from outside comes back over a windowed game too, with the next placement (GalWindowBridge.PlaceReader)
   bool expect=cover&&dialogue&&(fullscreen||tick);
   Console.WriteLine("foreground {0} cover={1} dialog={2} fullscreen={3} layerVisible={4} dialogVisible={5} observedLayer={6} observedDialog={7} aboveGame={8}",
    tick?"tick":"event",cover,dialogue,fullscreen,actualLayer,actualDialogue,layer.LayerShown,layer.DialogueShown,top);
   return actualLayer==expect&&actualDialogue==expect&&layer.LayerShown==expect&&layer.DialogueShown==expect&&(!expect||top);
  }
 }
 static int ForegroundReturn(){
  bool passed=true;
  foreach(bool tick in new[]{false,true}){
   passed&=ReplayReturn(tick,true,true,true);
   passed&=ReplayReturn(tick,false,true,true);
   passed&=ReplayReturn(tick,true,false,true);
   passed&=ReplayReturn(tick,true,true,false);
  }
  return passed?0:1;
 }
 /* 2026-12-18 live test (euphoria, cover mode off): the player hid the game's text window with a right click; the scene probe hid
    MeguLit's line and the host paused the captures for the hidden box (tape: core/gal-native.cjs's answer to that hide). A second
    right click showed the window again and the line stayed away until the next line. Each phase prints what the bridge emitted
    (its dialogScene lines, on stdout) and BOXRETURN <phase> hidden=<the probe hid the box> idle=<frames taken with no input while
    hidden> back=<the probe saw the box back> ms=<from the box back to that>. */
 static int BoxReturn(Form form,string tape){
  var bridge=typeof(GalWindowBridge);
  var observe=bridge.GetMethod("ObserveWindow",flags);
  var scene=(GameSceneProbe)bridge.GetField("Scene",flags).GetValue(null);
  var schedule=(CaptureSchedule)bridge.GetField("Schedule",flags).GetValue(null);
  var input=bridge.GetMethod("SceneInput",flags,null,new[]{typeof(DateTime)},null);
  var json=new System.Web.Script.Serialization.JavaScriptSerializer();
  var answers=json.Deserialize<Dictionary<string,Dictionary<string,object>[]>>(System.IO.File.ReadAllText(tape));
  Action<string> host=key=>{foreach(var message in answers[key])command.Invoke(null,new object[]{message});};
  // Tick's input edge (a click or key on the game); the bridge before 2026-12-18 had it inline
  Action click=()=>{
   if(input!=null){input.Invoke(null,new object[]{DateTime.UtcNow});return;}
   var recovering=bridge.GetField("Recovering",flags);
   lock(scene){scene.Input();recovering.SetValue(null,schedule.MayRecover&&scene.AwaitingChange);}
   schedule.Next();schedule.Search((bool)recovering.GetValue(null));
  };
  var last=typeof(GameSceneProbe).GetField("last",BindingFlags.Instance|BindingFlags.NonPublic);
  // the click is compared with a picture taken since this line came
  var own=typeof(GameSceneProbe).GetField("own",BindingFlags.Instance|BindingFlags.NonPublic);
  Func<string,bool,bool,bool> phase=(name,full,skip)=>{
   Send("dialogConfig","active",false,"scene",full);
   Send("dialogSceneLine");host("resume");Send("visualPage","settled",true);box=true;form.Refresh();
   ObserveUntil(form,scene,observe,()=>last.GetValue(scene)!=null&&(own==null||(bool)own.GetValue(scene)),6000);
   Pump(200);click();
   box=false;form.Refresh();
   ObserveUntil(form,scene,observe,()=>scene.Reason.StartsWith("text window hidden"),20000);
   bool hid=scene.Reason.StartsWith("text window hidden");
   host(skip?"skip":"hidden");
   // the input's own frames end; then none without an input
   ObserveFor(form,scene,observe,3000);
   int before=shots;ObserveFor(form,scene,observe,1500);int idle=shots-before;
   click();Pump(60);
   box=true;form.Refresh();
   var clock=Stopwatch.StartNew();
   ObserveUntil(form,scene,observe,()=>scene.Reason=="text window back",4000);
   bool back=scene.Reason=="text window back";
   Console.WriteLine("BOXRETURN {0} hidden={1} idle={2} back={3} ms={4}",name,hid,idle,back,back?clock.ElapsedMilliseconds:-1);
   return hid;
  };
  bool ok=phase("immersion-on",true,false);
  ok&=phase("immersion-off",false,false);
  // a game nobody calibrated (page.coveredByPage)
  Send("captureProfile","coveredByPage",true);
  ok&=phase("uncalibrated",true,false);
  Send("captureProfile","coveredByPage",false);
  ok&=phase("skipping",true,true);
  return ok?0:1;
 }
 static void ReplayCommands(string file){
  var json=new System.Web.Script.Serialization.JavaScriptSerializer();
  foreach(var message in json.Deserialize<Dictionary<string,object>[]>(System.IO.File.ReadAllText(file)))
   command.Invoke(null,new object[]{message});
 }
 public static Func<IntPtr,bool> PixelChoice;
 static int IdleChoices(Form form,string tape,bool pixels){
  choices=true;form.Refresh();
  var observe=typeof(GalWindowBridge).GetMethod("ObserveWindow",flags);
  var scene=(GameSceneProbe)typeof(GalWindowBridge).GetField("Scene",flags).GetValue(null);
  if(pixels){
   IntPtr window=form.Handle;
   var schedule=CaptureSchedule.For(window);
   Func<IntPtr,bool> read=delegate(IntPtr target){
    using(var image=new Bitmap(800,480)){
     return GameCapture.BltOnly(target,image)&&image.GetPixel(50,90).ToArgb()==Color.White.ToArgb();
    }
   };
   int pixelResult=0;
   PixelChoice=delegate(IntPtr target){
    bool ok=read(target);
    Interlocked.Exchange(ref pixelResult,ok?1:-1);
    return ok;
   };
   ReplayCommands(tape+".open");
   Until(()=>Volatile.Read(ref pixelResult)!=0,10000);
   bool initial=pixelResult==1;
   int before=shots;
   schedule.Run(CaptureSchedule.Use.Verify,()=>read(window));
   ObserveFor(form,scene,observe,2000);
   int extra=shots-before;
   ReplayCommands(tape+".close");Send("visualPage","settled",true);
   bool resumed=schedule.Run(CaptureSchedule.Use.Verify,()=>read(window));
   Console.WriteLine("IDLE pixel replay initial="+initial+" initialShots="+before+" stationaryShots="+extra+" resumed="+resumed);
   return initial&&before==1&&extra==0&&resumed?0:1;
  }
  bool ocr=Windows.Media.Ocr.OcrEngine.IsLanguageSupported(new Windows.Globalization.Language("ja"));
  if(!ocr){Console.WriteLine("IDLE Japanese OCR unavailable");return 77;}
  ReplayCommands(tape+".open");
  Until(()=>gotChoices,10000);
  int located=shots;
  // A dialogue check already queued when the panel opened must not inspect its buttons.
  Send("hookVerify","source","前の台詞","stage","hidden","sequence",1);
  ObserveFor(form,scene,observe,2000);
  int idle=shots-located;
  ReplayCommands(tape+".close");
  Send("visualPage","settled",true);
  Send("hookVerify","source","次の台詞","stage","hidden","sequence",2);
  Until(()=>confirmed[2]>0,6000);
  Console.WriteLine("IDLE located="+gotChoices+" initialShots="+located+" stationaryShots="+idle+" resumed="+(confirmed[2]>0));
  return gotChoices&&located==1&&idle==0&&confirmed[2]>0?0:1;
 }
 [STAThread] public static int Main(string[] args) {
  if(args.Length==1&&args[0]=="--foreground-return")return ForegroundReturn();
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
    if(args.Length==2&&(args[1]=="--choice-idle"||args[1]=="--choice-pixels"))return IdleChoices(form,args[0],args[1]=="--choice-pixels");
    if(args.Length==2&&args[1]=="--box-return")return BoxReturn(form,args[0]+".host");
    // Warm up JIT, WinRT OCR and window capture before recording CPU time.
    int beforeCancellation=shots;
    cancelNextBlt=1;
    Send("hookVerify", "source","これは準備です","stage","hidden","sequence",0);
    Until(()=>confirmed[0]>0,15000);
    Console.WriteLine("OBSERVED singleVerifyRequest attempts="+(shots-beforeCancellation)+" validResults="+confirmed[0]);
    long waitMs=(Interlocked.Read(ref resumedAt)-Interlocked.Read(ref cancelledAt))*1000/Stopwatch.Frequency;
    Console.WriteLine("OBSERVED cancel retry delay ms="+(confirmed[0]>0?waitMs:-1));
    // Three Windows sleeps implement the 250 ms delay; allow for timer granularity.
    bool autoResumed=shots-beforeCancellation==2&&confirmed[0]==1&&waitMs>=200;

    Send("visualPage","settled",true);
    int beforeReplacement=shots;
    cancelNextBlt=1;
    Send("hookVerify","source",lines[0],"stage","hidden","sequence",4);
    Until(()=>shots>beforeReplacement,20000);
    // Replace the pending sentence in this epoch, before its cancelled capture can retry.
    Send("hookVerify","source",lines[1],"stage","hidden","sequence",5);
    Until(()=>confirmed[5]>0,20000);
    int attempts=shots-beforeReplacement;
    Console.WriteLine("OBSERVED superseded attempts="+attempts+" oldValid="+confirmed[4]+" currentValid="+confirmed[5]);
    if(!autoResumed||attempts!=2||confirmed[4]!=0||confirmed[5]!=1)return 1;
    int[] perLine=new int[3];
    var dialogue = Phase("dialogue", delegate {
     slowSource=lines[0];
     for (int i=1;i<=3;i++) {
      int before=shots;
      // The original is hidden. The frame still shows the dialogue box.
      line="";form.Refresh();Send("visualPage","settled",true);
      Send("hookVerify","source",lines[i-1],"stage","hidden","sequence",i);
      // Count the shots once this line is really confirmed. Under load Windows OCR can take several seconds (seen: 8 s),
      // and a 4.5 s cap counted a line that was later verified once as 0 shots.
      if(i==1)Until(()=>firstFrame.WaitOne(0),20000);
      else Until(()=>confirmed[i]>0,20000);
      perLine[i-1]=shots-before;
      if(i==2)releaseFirst.Set();
     }
     Until(()=>confirmed[1]>0 && confirmed[2]>0 && confirmed[3]>0,20000);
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
     box=false;form.Refresh();ObserveUntil(form,scene,observe,()=>hidden||scene.Reason.StartsWith("text window hidden"),20000);
     hidden=hidden||scene.Reason.StartsWith("text window hidden");
     box=true;form.Refresh();ObserveUntil(form,scene,observe,()=>restored||scene.Reason=="text window back",20000);
     restored=restored||scene.Reason=="text window back";
    });
    choices=true;form.Refresh();
    var options=new System.Collections.ArrayList{"明日へ進む","ここで休む"};
    Phase("choices",delegate{
     Send("visualPage","settled",true);
     Send("choiceLocate","options",options);Pump(1900);
     Send("choiceLocate","options",options);Pump(1900);
     var wait=Stopwatch.StartNew();while(!gotChoices&&wait.ElapsedMilliseconds<20000)Pump(50);
    });
    bool catalog=CatalogFields();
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
    Send("visualActivity","paused",false);
    rules=ConfirmationFrames(form,locator,args[0])&&rules;
    rules=rules&&ScheduleRules((uint)Process.GetCurrentProcess().Id);
#endif
    return rules&&catalog&&dialogue==3&&Array.TrueForAll(perLine,x=>x==1)&&confirmed[1]==1&&confirmed[2]==1&&confirmed[3]==1&&cut==0&&page==1&&hidden&&restored&&gotChoices ? 0 : 1;
   }
  }
 }
}
