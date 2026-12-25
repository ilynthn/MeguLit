// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.IO.MemoryMappedFiles;
using System.Runtime.InteropServices;
using System.Threading;

// A lock the window loop also takes, held by a worker below normal priority. With every core busy such a worker gets a turn only every
// few seconds, and the loop would wait that long for the lock: while it holds the lock it runs at the loop's priority.
internal sealed class LoopLock : IDisposable {
 readonly object gate;readonly Thread thread=Thread.CurrentThread;readonly ThreadPriority own;
 internal LoopLock(object gate){this.gate=gate;own=thread.Priority;if(own<ThreadPriority.Normal)thread.Priority=ThreadPriority.Normal;Monitor.Enter(gate);}
 public void Dispose(){Monitor.Exit(gate);if(thread.Priority!=own)thread.Priority=own;}
}

// A worker the window loop starts. Thread.Start returns only once the new thread has had its first turn, and with every core busy a thread below
// normal priority gets that seconds later (2026-12-25, a full cloud machine: up to 18 s in which the reader stayed away). So it starts at the
// loop's own priority and lowers itself before it does anything.
internal static class LoopWorker {
 internal static Thread Start(ThreadStart work,string name=null,ThreadPriority priority=ThreadPriority.BelowNormal){
  var thread=new Thread(delegate(){Thread.CurrentThread.Priority=priority;work();}){IsBackground=true,Name=name};thread.Start();return thread;
 }
}

// The bridge publishes the current page and activity. All helpers share the
// same capture mutex and per-purpose cooldowns. No pixels leave the caller.
internal sealed class CaptureSchedule : IDisposable {
 internal enum Use { Verify, Art, Scene, Dialog, Choices, Page, Marker, Mask, Style, Card, Sentence, Hash, Sample, Glyph, Cg, Debug, Glass, ScriptRow, MenuTitle, MenuDescription, MenuDetail, MenuParagraphs, NamedArt,
  /* 2026-12-18 cover mode's empty-box read (GameTextMask.CoverRead): its own frame per page, so it never takes the partial mask's */
  Cover,
  /* 2026-12-18 cover mode's text check (CoverTextWatch): a frame per check, every 250 ms while a line is up under the frame, also
     while the dialogue box is away (paused, a hidden box): that is when it looks for the text to come back */
  Presence,
  /* 2026-12-18 the scene probe's own text-window hide (E578): frames after the player's input while that hide pauses the captures
     (mode 3), so the probe sees the box come back (ObservationPlan.TakeBoxReturn) */
  BoxReturn,
  /* 2026-12-23 calibrate, then hide (GameTextMask.LayoutRead): one line is read until it stands still, so it needs several frames
     of one page (its own FrameGroup) and takes none of the other readers' */
  Layout,
  /* 2026-12-25 what the game has written round its line (core/overlay-placement.cjs lookAround): its own pictures. It shared Glyph's, one a page and
     none for 30 s after three failures, and a game with a place for every character had no name and no menu told for its two-row lines */
  Around,
  /* 2026-12-25 the scene probe's pictures while options are up, only in a game whose own pages it looks for (page.coveredByPage): the backlog
     opened at a choice was not looked at, and options and line stood on it */
  Over }
 internal sealed class FrameGroup {
  internal readonly int Epoch;
  internal int Remaining;
  internal FrameGroup(int epoch,int frames){Epoch=epoch;Remaining=frames;}
 }
 [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window,out uint pid);
 [DllImport("kernel32.dll")] static extern ulong GetTickCount64();
 const int Header=32, Slot=16;
 readonly Mutex turn;
 readonly MemoryMappedFile map;
 readonly MemoryMappedViewAccessor state;
 readonly Func<long> now;
 readonly Action<string> log;
 public CaptureSchedule(uint pid,Action<string> diagnostic,Func<long> clock=null) {
  string key="Local\\MeguLit.Capture."+pid;
  turn=new Mutex(false,key+".turn");
  map=MemoryMappedFile.CreateOrOpen(key+".state",Header+32*Slot);
  state=map.CreateViewAccessor();
  now=clock??(()=>unchecked((long)GetTickCount64()));
  log=diagnostic;
 }
 static readonly object instances=new object();
 static CaptureSchedule local;static uint owner;
 internal static Action<string> Diagnostic;
 public static CaptureSchedule For(IntPtr hwnd){
  uint pid=Owner(hwnd);
  lock(instances){if(local==null||owner!=pid){owner=pid;local=new CaptureSchedule(pid,s=>{if(Diagnostic!=null)Diagnostic(s);});}return local;}
 }
 public static uint Owner(IntPtr window){uint pid;GetWindowThreadProcessId(window,out pid);return pid;}
 public void Bind(){
  returnFrames=null;
  // The owner resets cooldowns for a new binding. Epoch zero means unbound.
  for(int i=0;i<32;i++){state.Write(Header+i*Slot,0);state.Write(Header+i*Slot+4,0);state.Write(Header+i*Slot+8,0L);}
  state.Write(4,0);state.Write(8,false);state.Write(12,false);state.Write(16,0L);state.Write(24,false);state.Write(25,false);state.Write(0,Math.Abs(Epoch)+1);
 }
 public void Next(){int epoch=Epoch;if(epoch>0)state.Write(0,epoch+1);}
 /* mode 5 (2026-12-07, 素晴らしき日々 ～不連続存在～ opening quotes): a picture scene of a game whose pictures carry text while the dialogue
    box is away (profile source.ocrScenePages); mode 4 is the same scene for a game with named picture templates (draw.artPages) */
 public void Activity(bool paused,bool skip=false,bool hiddenBox=false,bool pictureScene=false,bool readScene=false,bool lineStands=false,bool looks=false){state.Write(25,looks);state.Write(4,skip?(lineStands?6:2):readScene?5:pictureScene?4:paused?(hiddenBox?3:1):0);Next();}
 public bool ChoicesVisible{get{return state.ReadBoolean(24);}}
 public void ChoicePanel(bool visible){state.Write(24,visible);}
 public void Recovery(bool allowed){state.Write(8,allowed);}
 public void CloseBinding(){state.Write(0,-Math.Abs(Epoch));}
 public int Epoch{get{return state.ReadInt32(0);}}
 public bool Paused{get{return state.ReadInt32(4)!=0;}}
 // the scene around the line is away while the engine still has the line on its page (core/gal-native.cjs lineStands)
 public bool LineStands{get{return state.ReadInt32(4)==6;}}
 public void Search(bool active){state.Write(12,active);}
 bool Blocked(Use use,bool recovery){
  // Dialogue evidence belongs to the preceding line. The choices locator
  // still takes one frame for the group and user-initiated reads stay available.
  if(ChoicesVisible&&(use==Use.Verify||use==Use.Scene||use==Use.Art||use==Use.Dialog||use==Use.Marker))return true;
  int mode=state.ReadInt32(4);
  // The scene is away and options may be what came (core/gal-native.cjs looks).
  if(use==Use.Choices&&state.ReadBoolean(25))return false;
  if(use==Use.Over)return mode!=0;
  if(mode==2||mode==6&&use!=Use.BoxReturn)return true;
  /* 2026-12-18 live test (euphoria, cover mode off: the player hid the box with a right click and showed it again): the
     probe's hide paused every capture, its own with them, so the line came back only with the next line. Never while skipping. */
  if(use==Use.BoxReturn)return false;
  /* 2026-12-18 live test (euphoria, cover mode on, the same right click): the hide paused the text check too (mode 3), so the line
     and its frame came back only with the next line */
  if(use==Use.Presence)return false;
  if(use==Use.NamedArt&&(mode==5||mode==4||mode==3||mode==0))return false;
  // The host asks for one OCR art scan per settled page of such a scene; every other capture stays paused.
  if(use==Use.Art&&mode==5)return false;
  if(mode==3&&(use==Use.Card||use==Use.Sentence))return false;
  // A catalog field is visible while the dialogue box is closed.
  if(mode==3&&(use==Use.MenuTitle||use==Use.MenuDescription||use==Use.MenuDetail||use==Use.MenuParagraphs))return state.ReadBoolean(12);
  return (mode!=0||state.ReadBoolean(12))&&!(recovery&&MayRecover);
 }
 public bool Allows(Use use){return !Blocked(use,false);}
 public bool RecoveryDue{get{return !Blocked(Use.Scene,true)&&now()>=state.ReadInt64(16);}}
 public bool MayRecover{get{return state.ReadBoolean(8);}}
 // A previous page may still be capturing when the new page's worker arrives.
 readonly System.Collections.Generic.HashSet<Tuple<Use,int>> pending=new System.Collections.Generic.HashSet<Tuple<Use,int>>();
 // A menu dismissal can take several reports. One input advances Epoch;
 // unrelated captures keep their ordinary single-frame limit.
 FrameGroup returnFrames;
 public bool ProbeReturn(Func<bool> capture){
  FrameGroup group;
  lock(pending){
   int epoch=Epoch;
   if(returnFrames==null||returnFrames.Epoch!=epoch)returnFrames=new FrameGroup(epoch,8);
   group=returnFrames;
  }
  return Run(Use.Sentence,capture,group:group,current:()=>state.ReadInt32(4)==3&&!ChoicesVisible);
 }
 // brief: the capture only takes a picture and reads nothing. A worker below normal priority then runs at the window loop's while it holds the
 // lock: with every core busy one picture that takes 25 ms kept it for 7 s (2026-12-25), and everybody else's pictures waited.
 public bool Run(Use use,Func<bool> capture,bool recovery=false,Func<bool> current=null,FrameGroup group=null,bool retryCurrent=false,bool brief=false) {
  int epoch=Epoch,delay;
  do {
   if(TryFrame(epoch,use,capture,recovery,current,group,brief,out delay))return true;
   if(!retryCurrent||delay<=0)return false;
   // A newer page can use the worker immediately, even during the 30-second cooldown.
   while(delay>0&&epoch==Epoch&&current()){int slice=Math.Min(delay,100);Thread.Sleep(slice);delay-=slice;}
  }while(epoch==Epoch&&current());
  return false;
 }
 bool TryFrame(int epoch,Use use,Func<bool> capture,bool recovery,Func<bool> current,FrameGroup group,bool brief,out int retryAfter){
  retryAfter=0;
  if(epoch<=0||Blocked(use,recovery))return false;
  var key=Tuple.Create(use,epoch);
  lock(pending)if(!pending.Add(key))return false;
  var thread=Thread.CurrentThread;var own=thread.Priority;
  try {
   if(brief&&own<ThreadPriority.Normal)thread.Priority=ThreadPriority.Normal;
   try{turn.WaitOne();}catch(AbandonedMutexException){} // Ownership transfers when the old helper exits.
   try{
    long at=now();int slot=Header+(int)use*Slot;
    if(Epoch!=epoch||Blocked(use,recovery)||(current!=null&&!current()))return false;
    if(recovery){if(!MayRecover||at<state.ReadInt64(16))return false;}
    else if(group!=null){if(group.Epoch!=epoch||group.Remaining==0)return false;}
    else if(state.ReadInt32(slot)==epoch)return false;
    long due=state.ReadInt64(slot+8);
    if(at<due){retryAfter=(int)(due-at);return false;}
    bool ok=false,cancelled=false;
    try{ok=capture();return ok;}
    catch(OperationCanceledException){cancelled=true;retryAfter=250;return false;}
    finally{
     if(!cancelled&&Epoch==epoch){
      int failures=ok?0:Math.Min(3,state.ReadInt32(slot+4)+1);state.Write(slot+4,failures);
      if(failures>0){
       int delay=failures==1?2000:failures==2?5000:30000;
       // A stable choice group owns a single localization attempt. A new group
       // may wait for the cooldown. Cancelled turns still resume above.
       retryAfter=use==Use.Choices?0:delay;state.Write(slot+8,now()+delay);
       if(log!=null)log(use+" backoff "+delay+" ms");
      }else{
       state.Write(slot,epoch);state.Write(slot+8,0L);
       if(recovery)state.Write(16,at+2000);
       if(group!=null)group.Remaining--;
      }
     }
    }
   }finally{turn.ReleaseMutex();}
  }finally{if(thread.Priority!=own)thread.Priority=own;lock(pending)pending.Remove(key);}
 }
 public void Dispose(){state.Dispose();map.Dispose();turn.Dispose();}
}

// The frames the bridge's own probes (scene change, dialog box, wait marker) get, one decision per bridge tick
// (GalWindowBridge.ObserveWindow). #1562: a page gets one frame and an input four, 825 ms apart while the scene probe
// waits for its change, so a line that only sits there costs no capture.
/* 2026-12-14 (owner, WHITE ALBUM2（白色相簿2）: 「沉浸式自动隐藏megulit文本怎么又开始不隐藏了」, the prologue's text went away
   and the title card came up under MeguLit's line). Immersion's default detection is the game's wait marker: it shows the line
   is waiting once the line has finished typing, and its leaving after a click means the dialogue is gone. The marker probe
   reads only these frames since #1562, and they were all taken before the marker appeared (it needs two pictures in a row to
   count it), so it never reported a marker and the layer never hid. While a wait-marker probe wants
   pictures, the page is watched every WatchMs on its own slot (a BitBlt of the client area, as the scene probe read every
   170 ms before #1562); everything else keeps the #1562 budget. */
internal sealed class ObservationPlan {
 public const int WatchMs=100;
 // Sample on the same clock as the frame plan. At the old 60 ms scan interval,
 // six misses took ~360 ms. At 100-200 ms per usable picture they can take
 // over a second before the reader even starts its 600 ms wait for another
 // line. Shorten the streak only for the marker on the line just advanced.
 public sealed class MarkerPresence {
  public bool? Present {get;private set;}
  int hits,misses;
  public void Reset(){Present=null;hits=misses=0;}
  public bool? Observe(bool found,bool advanced){
   if(found){hits++;misses=0;}else{misses++;hits=0;}
   if(Present!=true&&hits>=2)return Present=true;
   if(Present!=false&&misses>=(advanced?3:6))return Present=false;
   return null;
  }
 }
 /* 2026-12-18 live test (euphoria, cover mode off: right click hid the text window, a second right click showed it, MeguLit's
    line stayed away until the next line). The scene probe hides the layer when the box band alone goes away (E578) and the host
    then pauses the captures (mode 3, a hidden box), the probe's own frames too, so it never saw the box come back. While its own
    box hide is up, each input of the player (what brings a hidden box back) gets frames every ReturnMs for ReturnWindowMs; the
    probe shows the line on the second picture with the box back. No input, no frame. */
 public const int ReturnMs=170, ReturnWindowMs=2500;
 /* 2026-12-25 live (BGI: 「クイックセーブしました」 over the darkened game): the game's own notice hid the line a second after the click and closed by
    itself 2.5 s after it. No input came, so nobody looked again, and the line's box stood empty until the next click. The probe also looks
    for this long from the moment a page of the game took the line's place. */
 public const int PageWindowMs=6000;
 long page;
 // the scene probe's page hide is up, opened by the input at `input`
 public void Page(long input,DateTime now){if(input==page)return;page=input;var until=now.AddMilliseconds(PageWindowMs);if(until>returnUntil){returnUntil=until;if(returnAt<now)returnAt=now;}}
 int observed;
 CaptureSchedule.FrameGroup scene,watch,boxReturn;
 DateTime confirmAt,watchAt,returnAt,returnUntil;
 public void Reset(){observed=0;scene=watch=boxReturn=null;confirmAt=watchAt=returnAt=returnUntil=DateTime.MinValue;page=0;}
 public void Input(DateTime now){returnUntil=now.AddMilliseconds(ReturnWindowMs);returnAt=now;}
 // Whether to take a box-return frame now (the captures paused, boxHidden: the scene probe's own text-window hide is up).
 public bool TakeBoxReturn(int epoch,bool boxHidden,DateTime now,out CaptureSchedule.FrameGroup group){
  group=null;
  if(!boxHidden||now>=returnUntil||now<returnAt)return false;
  returnAt=now.AddMilliseconds(ReturnMs);
  if(boxReturn==null||boxReturn.Epoch!=epoch)boxReturn=new CaptureSchedule.FrameGroup(epoch,int.MaxValue);
  group=boxReturn;
  return true;
 }
 // Whether to take a frame now, for which use and frame group. recovery: a scene-return probe, outside the page's group.
 public bool Take(int epoch,bool recovery,bool watchMarker,DateTime now,out CaptureSchedule.Use use,out CaptureSchedule.FrameGroup group,out bool first){
  use=CaptureSchedule.Use.Scene;group=null;first=false;
  if(recovery||epoch!=observed||scene==null||scene.Remaining>0&&now>=confirmAt){
   first=epoch!=observed;
   if(first||scene==null)scene=new CaptureSchedule.FrameGroup(epoch,4);
   observed=epoch;confirmAt=DateTime.MaxValue;
   group=recovery?null:scene;
   watchAt=now.AddMilliseconds(WatchMs);
   return true;
  }
  if(!watchMarker||now<watchAt)return false;
  watchAt=now.AddMilliseconds(WatchMs);
  if(watch==null||watch.Epoch!=epoch)watch=new CaptureSchedule.FrameGroup(epoch,int.MaxValue);
  use=CaptureSchedule.Use.Marker;group=watch;
  return true;
 }
 // A scene frame that leaves the scene probe waiting for a change asks for the next one 825 ms later.
 public void Confirm(DateTime now){confirmAt=now.AddMilliseconds(825);}
}
