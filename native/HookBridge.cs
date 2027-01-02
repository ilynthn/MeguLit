// SPDX-License-Identifier: GPL-3.0-or-later
// Adapter to LunaHook's C ABI. See third_party/LunaHook/UPSTREAM.json.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Globalization;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Threading;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
public static partial class HookBridge {
 [StructLayout(LayoutKind.Sequential)] public struct ThreadParam {public uint processId;public ulong addr,ctx,ctx2;public string Key(){return addr.ToString("x")+":"+ctx.ToString("x")+":"+ctx2.ToString("x");}}
 [UnmanagedFunctionPointer(CallingConvention.Cdecl)] public delegate void ProcessEvent(uint pid);
 [UnmanagedFunctionPointer(CallingConvention.Cdecl)] public delegate void CreateEvent([MarshalAs(UnmanagedType.LPWStr)]string code,[MarshalAs(UnmanagedType.LPStr)]string name,ThreadParam tp,[MarshalAs(UnmanagedType.I1)]bool embed);
 [UnmanagedFunctionPointer(CallingConvention.Cdecl)] public delegate void DestroyEvent([MarshalAs(UnmanagedType.LPWStr)]string code,[MarshalAs(UnmanagedType.LPStr)]string name,ThreadParam tp);
 [UnmanagedFunctionPointer(CallingConvention.Cdecl)] public delegate void OutputEvent([MarshalAs(UnmanagedType.LPWStr)]string code,[MarshalAs(UnmanagedType.LPStr)]string name,ThreadParam tp,[MarshalAs(UnmanagedType.LPWStr)]string text);
 [UnmanagedFunctionPointer(CallingConvention.Cdecl)] public delegate void InfoEvent(int type,[MarshalAs(UnmanagedType.LPWStr)]string text);
 [UnmanagedFunctionPointer(CallingConvention.Cdecl)] public delegate void InsertEvent(uint pid,ulong address,[MarshalAs(UnmanagedType.LPWStr)]string code);
 [UnmanagedFunctionPointer(CallingConvention.Cdecl)] public delegate void EmbedEvent([MarshalAs(UnmanagedType.LPWStr)]string text,ThreadParam tp);
 [UnmanagedFunctionPointer(CallingConvention.Cdecl)] public delegate IntPtr QueryEvent([MarshalAs(UnmanagedType.LPWStr)]string text);
 [UnmanagedFunctionPointer(CallingConvention.Cdecl)] public delegate void GameEvent([MarshalAs(UnmanagedType.LPWStr)]string id,[MarshalAs(UnmanagedType.LPWStr)]string title,[MarshalAs(UnmanagedType.LPWStr)]string version);
 static string Host="LunaHost64.dll";
 [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate void DLuna_Start(ProcessEvent connected,ProcessEvent disconnected,CreateEvent create,DestroyEvent destroy,OutputEvent output,InfoEvent info,InsertEvent insert,EmbedEvent embed,QueryEvent query,GameEvent game); static DLuna_Start _Luna_Start; static void Luna_Start(ProcessEvent connected,ProcessEvent disconnected,CreateEvent create,DestroyEvent destroy,OutputEvent output,InfoEvent info,InsertEvent insert,EmbedEvent embed,QueryEvent query,GameEvent game){_Luna_Start(connected, disconnected, create, destroy, output, info, insert, embed, query, game);}
 [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate void DLuna_Settings(int delay,int codepage,int buffer,int history,[MarshalAs(UnmanagedType.I1)]bool pcHooks); static DLuna_Settings _Luna_Settings; static void Luna_Settings(int delay,int codepage,int buffer,int history,bool pcHooks){_Luna_Settings(delay, codepage, buffer, history, pcHooks);}
 [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate void DLuna_ConnectProcess(uint pid); static DLuna_ConnectProcess _Luna_ConnectProcess; static void Luna_ConnectProcess(uint pid){_Luna_ConnectProcess(pid);}
 [UnmanagedFunctionPointer(CallingConvention.Cdecl)] [return:MarshalAs(UnmanagedType.I1)] delegate bool DLuna_CheckIfNeedInject(uint pid); static DLuna_CheckIfNeedInject _Luna_CheckIfNeedInject; static bool Luna_CheckIfNeedInject(uint pid){return _Luna_CheckIfNeedInject(pid);}
 [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate void DLuna_DetachProcess(uint pid); static DLuna_DetachProcess _Luna_DetachProcess; static void Luna_DetachProcess(uint pid){_Luna_DetachProcess(pid);} [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate void DLuna_InsertHookCode(uint pid,[MarshalAs(UnmanagedType.LPWStr)]string code); static DLuna_InsertHookCode _Luna_InsertHookCode;
 [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate void DLuna_UseEmbed(ThreadParam tp,[MarshalAs(UnmanagedType.I1)]bool use); static DLuna_UseEmbed _Luna_UseEmbed;
 /* #696 review: single owner deciding whether stream `key` should have native embed enabled right now. Caller holds Gate. */
 static bool WantEmbed(string key,out ThreadParam tp){tp=default(ThreadParam);Candidate c;if(String.IsNullOrEmpty(key)||!Candidates.TryGetValue(key,out c))return false;tp=c.tp;if(!Connected||!Enabled||SeparateTmpTarget||ScriptStringsOnly||ScriptStringsHeld(c.name))return false;
  if(c.guestSite!=null){
   Candidate body;
   return c.guestWriter&&c.embed&&!c.hideOnly&&ReplacementEnabled&&GuestAllowed(c.guestSite)&&
    Candidates.TryGetValue(Selected,out body)&&body.guestSite!=null&&body.guestSite.role=="t"&&
    body.guestSite.title==c.guestSite.title&&(key==Selected||c.guestSite.role!="t");
  }
  if(key==Selected&&ArtemisPages!=null&&c.name=="EmbedArtemis"&&c.embed&&!c.hideOnly)return ReplacementRequested;
  Candidate story;if(NaninovelRedraw(tp,out story))return ReplacementRequested&&!HookTarget.ChineseKnown&&story.embed&&!story.hideOnly&&c.embed&&!c.hideOnly;
  {bool body;lock(DrawBody){body=DrawBody.Contains(key);}if(body)return DrawSkipWant(true,DrawSkippable(c),HookTarget.ChineseText,ReplacementEnabled,ProbeWanted);}if(!HideStreamAllowed(c.embed&&!c.hideOnly,DialogueHideReady.Contains(key),HookTarget.ChineseText))return false;if(key==Selected)return Armed(c)&&(ReplacementEnabled||ProbeWanted&&c.gdiProbe)&&(!DotsOwn(c)||YurisGdiOwn(key));if(!ReplacementEnabled||Selected=="")return false;Candidate sel;if(!Candidates.TryGetValue(Selected,out sel))return false;if(JaTwins.Contains(key))return sel.embed&&!sel.hideOnly&&c.embed&&c.role!=2&&c.role!=3;if(TwinEmbed.Contains(key))return c.embed&&c.role!=2;return false;}
 /* #696 review: ordered serial reconciler for native UseEmbed; never holds Gate across native calls (E560) */
 static readonly object EmbedSyncGate=new object();static readonly Queue<string> EmbedSyncQueue=new Queue<string>();static readonly HashSet<string> EmbedSyncPending=new HashSet<string>();static bool EmbedSyncRunning;static Action<Action> EmbedSyncDispatch;
 static void QueueEmbedKey(string key){lock(EmbedSyncGate){if(EmbedSyncPending.Add(key))EmbedSyncQueue.Enqueue(key);}}
 static void MarkEmbedDirty(string key){
  if(String.IsNullOrEmpty(key))return;
  QueueEmbedKey(key);
  if(key!=Selected)return;
  DrawBodyKeys(k=>{if(k!=key)QueueEmbedKey(k);});
  lock(Gate)if(GuestSites.Count!=0)foreach(var site in GuestSites.Values)
   if(site.tp.Key()!=key)QueueEmbedKey(site.tp.Key());
  if(NaninovelRedrawSite!=0)lock(Gate){
   foreach(var c in Candidates.Values)if(c.tp.ctx==NaninovelRedrawSite&&Printer(c.code))QueueEmbedKey(c.tp.Key());
  }
 }
 static void MarkAllEmbedDirty(){if(Selected!="")MarkEmbedDirty(Selected);foreach(var k in JaTwins)MarkEmbedDirty(k);foreach(var k in TwinEmbed)MarkEmbedDirty(k);}
 static void ScheduleEmbedSync(){bool start=false;lock(EmbedSyncGate){if(!EmbedSyncRunning&&EmbedSyncQueue.Count>0){EmbedSyncRunning=true;start=true;}}if(!start)return;Action run=RunEmbedSync;var dispatch=EmbedSyncDispatch;if(dispatch!=null)dispatch(run);else ThreadPool.QueueUserWorkItem(_=>run());}
 static void RunEmbedSync(){bool running=true;try{for(;;){string key;lock(EmbedSyncGate){if(EmbedSyncQueue.Count==0){EmbedSyncRunning=false;running=false;Monitor.PulseAll(EmbedSyncGate);return;}key=EmbedSyncQueue.Dequeue();EmbedSyncPending.Remove(key);}ThreadParam tp=default(ThreadParam);bool hasTp=false,want=false;lock(Gate){Candidate c;if(Candidates.TryGetValue(key,out c)){hasTp=true;want=WantEmbed(key,out tp);}}if(hasTp){try{var fn=_Luna_UseEmbed;if(fn!=null)fn(tp,want);}catch{}}}}finally{if(running)lock(EmbedSyncGate){EmbedSyncRunning=false;Monitor.PulseAll(EmbedSyncGate);}}}
 static void FlushEmbedSync(){if(EmbedSyncDispatch!=null||Monitor.IsEntered(Gate)){ScheduleEmbedSync();return;}for(;;){bool runHere=false;lock(EmbedSyncGate){if(!EmbedSyncRunning&&EmbedSyncQueue.Count==0)return;if(!EmbedSyncRunning){EmbedSyncRunning=true;runHere=true;}else Monitor.Wait(EmbedSyncGate);}if(runHere)RunEmbedSync();}}
 [UnmanagedFunctionPointer(CallingConvention.Cdecl,CharSet=CharSet.Unicode)] delegate void DLuna_EmbedCallback(ThreadParam tp,string text,string trans); static DLuna_EmbedCallback _Luna_EmbedCallback; static void Luna_EmbedCallback(ThreadParam tp,string text,string trans){
  _Luna_EmbedCallback(tp,text,trans);
  ReportWriteback(tp,text,!String.IsNullOrEmpty(trans)&&trans!=text);
 }
 static string ReportedWritebackStream,ReportedWritebackText;static bool ReportedReplaced;
 static void ReportWriteback(ThreadParam tp,string text,bool replaced){
  lock(Gate){
   string id=tp.Key();
   if(id!=Selected||String.IsNullOrEmpty(text)||text.Length>4096)return;
   if(WritebackPartsStream!=id||WritebackParts.Count>=256){WritebackParts.Clear();WritebackPartsStream=id;}WritebackParts[text.Trim()]=replaced;
   if(ReportedWritebackStream==id&&ReportedWritebackText==text&&ReportedReplaced==replaced)return;
   ReportedWritebackStream=id;ReportedWritebackText=text;ReportedReplaced=replaced;
   Emit(new{type="hookWriteback",stream=id,text=text,replaced=replaced});
   /* a yuzu stream of a method the game's diff names (draw.yuzuGuestMethods, no title-specific site): the blanked line and where
      the emulator draws the game (its render child), for the reader to draw it in the game's place (core/yuzu-placement.cjs line) */
   Candidate c;
   if(replaced&&GuestTitle!=""&&Candidates.TryGetValue(id,out c)&&c.guestSite==null&&(c.code??"").EndsWith(":JIT:YUZU",StringComparison.Ordinal)){
    int[] view=GuestViewport();
    if(view!=null)Emit(new{type="hookGuestPlace",title=GuestTitle,role="t",line=true,text=text,center=GuestCenter,view});
   }
  }
 }
 /* 2026-12-06 (#1929 review) a line the game hands over in several callbacks (EmbedSourceBatch joins them for the reader) is written
    back piece by piece; each piece is reported as it is answered, so the reader saw only the last piece and took the whole line for one
    the game draws. When the selected stream's line is sent, the batch that joined it names its pieces: the line counts as written back
    when every piece was, as drawn by the game when one was not; a piece with no answer leaves the line unreported. */
 static readonly Dictionary<string,bool> WritebackParts=new Dictionary<string,bool>();static string WritebackPartsStream="";
 static bool? LineWriteback(EmbedSourceBatch batch,Dictionary<string,bool> answers,string joined,DateTime now){
  var parts=batch.PartsOf(joined,now);if(parts==null||parts.Count<2)return null;bool all=true;
  foreach(string part in parts){bool replaced;if(!answers.TryGetValue(part,out replaced))return null;all&=replaced;}return all;}
 static void ReportLineWriteback(ThreadParam tp,string joined,string shown){lock(Gate){if(tp.Key()!=Selected||WritebackPartsStream!=Selected)return;bool? line=LineWriteback(EmbedBatch,WritebackParts,joined,DateTime.UtcNow);if(line!=null)ReportWriteback(tp,shown,line.Value);}}
 /// <summary>HookBridge --self-test: a line joined from written-back pieces counts as written back; one passed-through piece makes it the game's; a piece without an answer or a line not made of the pieces says nothing.</summary>
 static bool LineWritebackSelfTest(){DateTime now=DateTime.UtcNow;var batch=new EmbedSourceBatch();string a="「空港に着いたときから、",b="いつ泣き出すかもしれなかった空は」";batch.Add(a,now);batch.Add(b,now);
  var all=new Dictionary<string,bool>{{a,true},{b,true}};var one=new Dictionary<string,bool>{{a,true},{b,false}};var half=new Dictionary<string,bool>{{b,true}};
  return LineWriteback(batch,all,a+b,now)==true&&LineWriteback(batch,all,a+"\n"+b,now)==true&&LineWriteback(batch,one,a+b,now)==false&&LineWriteback(batch,half,a+b,now)==null&&
   LineWriteback(batch,all,b,now)==null&&LineWriteback(batch,all,"別の台詞"+b,now)==null&&LineWriteback(batch,all,a+b,now.AddSeconds(5))==null;}
 [UnmanagedFunctionPointer(CallingConvention.Cdecl,CharSet=CharSet.Unicode)] delegate void DLuna_SettingsEx(uint pid,uint wait,byte charset,[MarshalAs(UnmanagedType.I1)]bool setCharset,string font,uint display,[MarshalAs(UnmanagedType.I1)]bool skip,[MarshalAs(UnmanagedType.I1)]bool clear,[MarshalAs(UnmanagedType.I1)]bool setSize,float size,[MarshalAs(UnmanagedType.I1)]bool veh,string unitydir); static DLuna_SettingsEx _Luna_SettingsEx; static void Luna_SettingsEx(uint pid,uint wait,byte charset,bool setCharset,string font,uint display,bool skip,bool clear,bool setSize,float size,bool veh,string unitydir){_Luna_SettingsEx(pid, wait, charset, setCharset, font, display, skip, clear, setSize, size, veh, unitydir);}
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern IntPtr LoadLibraryEx(string path,IntPtr file,uint flags);
 [DllImport("kernel32.dll",CharSet=CharSet.Ansi)] static extern IntPtr GetProcAddress(IntPtr module,string name);
 [DllImport("kernel32.dll")] static extern bool FreeLibrary(IntPtr module);
 [DllImport("kernel32.dll",SetLastError=true)] static extern IntPtr OpenProcess(uint access,bool inherit,uint pid);
 [DllImport("kernel32.dll",SetLastError=true)] static extern bool IsWow64Process(IntPtr process,out bool wow);
 [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
 [DllImport("advapi32.dll",SetLastError=true)] static extern bool OpenProcessToken(IntPtr process,uint access,out IntPtr token);
 [DllImport("advapi32.dll",SetLastError=true)] static extern bool GetTokenInformation(IntPtr token,int infoClass,out uint info,uint length,out uint returned);
 [DllImport("kernel32.dll")] static extern IntPtr GetCurrentProcess();
 /* 2026-12-18 (player, 魔法少女ノ魔女裁判: security software denied MeguLit and the reader said the game ran as administrator). Access denied
    (Win32 5) carries whether the game's token is elevated (TokenElevation through PROCESS_QUERY_LIMITED_INFORMATION) and whether the
    bridge's own is; null when it cannot be read. core/hook-native.cjs retry only calls an elevated game an administrator case. */
 static object TokenElevated(IntPtr process){IntPtr token;if(process==IntPtr.Zero||!OpenProcessToken(process,0x0008,out token))return null;try{uint elevated,length;return GetTokenInformation(token,20,out elevated,4,out length)?(object)(elevated!=0):null;}finally{CloseHandle(token);}}
 static object ProcessElevated(uint pid){IntPtr process=OpenProcess(0x1000,false,pid);if(process==IntPtr.Zero)return null;try{return TokenElevated(process);}finally{CloseHandle(process);}}
 static object BridgeElevated(){return TokenElevated(GetCurrentProcess());}
 [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd,out uint pid);
 [StructLayout(LayoutKind.Sequential)] struct Rect {public int left,top,right,bottom;}
 [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr hwnd,out Rect rect);
 [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd,out Rect rect);
 static GdiRedrawFrames GdiPages;
 static bool IsTextOut(string name){return name=="TextOutW"||name=="TextOutA";}
 // Call under Gate while this stream still owns the selected page.
 static void EndGdiPages(){if(GdiPages!=null){GdiPages.Flush();GdiPages=null;}}
 static bool KeepGdiRepetition(string name,ThreadParam tp,string text){
  if(!IsTextOut(name))return false;
  lock(Gate)return Enabled&&Selected==tp.Key()&&GdiPages!=null&&GdiPages.RepeatsPreviousPage(text);
 }
 static void EmitGdiPage(string text,string name,string code,long probe){
  Rect bounds;
  Point? position=GetWindowRect(GameWindow,out bounds)?new Point(bounds.left,bounds.top):(Point?)null;
  if(GdiPages==null)GdiPages=new GdiRedrawFrames();
  GdiPages.Frame(position,(long)GetTickCount64(),text,page=>
   Emit(new{type="hookSource",text=page,sourceName=name,sourceCode=code,hookActive=true,streamProbe=probe}));
 }
 [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr hwnd);
 [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr hwnd,IntPtr dc);
 [DllImport("gdi32.dll")] static extern bool BitBlt(IntPtr dest,int x,int y,int w,int h,IntPtr src,int sx,int sy,int rop);
 static readonly object Gate=new object(),OutputGate=new object();static readonly JavaScriptSerializer Json=new JavaScriptSerializer();
 static DateTime SelectedTextAt=DateTime.MinValue;static readonly Dictionary<string,int> SameHookHits=new Dictionary<string,int>();static readonly Dictionary<string,DateTime> SameHookSeen=new Dictionary<string,DateTime>();
 class Candidate {public GuestSite guestSite;public ThreadParam tp;public string name,code,sample="",prevSample="";public bool embed,guestWriter,created,hideOnly,sourceHide,gdiProbe,glyphHide,announced;public int role;public readonly TypewriterCadence cadence=new TypewriterCadence();/* FirstGlyphEcho: the line each character first came in, the stream's last line, its number and time; firstGlyphs marks a context that only sends newly drawn glyphs */public readonly Dictionary<char,int> firstLine=new Dictionary<char,int>();public int lines;public string last="";public DateTime lastAt=DateTime.MinValue;public bool firstGlyphs;/* sameLines: a sibling that sent the selected line unchanged although a first-glyph context would have left characters out of it */public bool sameLines;/* the selected stream's line waiting for the sibling (HoldForSibling) */public HeldLine pending;/* the last line it sent, as handed to OutputFrame (a sibling's whole line taken over after it came) */public HeldLine frame;}
 static readonly Dictionary<string,Candidate> Candidates=new Dictionary<string,Candidate>();static readonly List<Delegate> Keep=new List<Delegate>();
 static bool ReceivedText,ReplacementCallback,OfficialRuntime,KnownNaninovel;static string NaninovelHide="size0";
 // Naninovel keeps its own copy of each line for the backlog and auto-advance; the printer only gets the line drawn
 // at zero size.
 static DateTime HideCheckedAt=DateTime.MinValue;
 static string HideNaninovel(string text){
  // Debug override: native\naninovel-hide.txt (re-read at most once a second, no reconnect needed).
  if((DateTime.UtcNow-HideCheckedAt).TotalSeconds>=1){HideCheckedAt=DateTime.UtcNow;try{string f=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"naninovel-hide.txt");if(File.Exists(f)){string v=File.ReadAllText(f).Trim();if(v!="")NaninovelHide=v;}}catch{}}
  switch(NaninovelHide){
   case "original":return text;
   case "space":return " ";
   case "mark":return "◆"+text;
   case "color":return "<color=#00000000>"+text+"</color>";
   case "voffset":return "<voffset=-100em>"+text+"</voffset>";
   case "alpha":return "<alpha=#00>"+text;
  }
  // Zero-size glyphs: Naninovel's reveal rewrites vertex colours, so colour/alpha tags stay visible, but it keeps sizes.
  return "<size=0>"+text+"</size>";}
 static DateTime LastHeartbeat=DateTime.MinValue;
 static bool KnownIsland;static volatile bool ScriptCaptureOnly;static bool EmbedPendingSent;static volatile bool SharedResourceStream;static ulong MagesAddress;static uint Pid;static string GameStart="";
/* #468 (ひぐらし, live: the bridge was stopped while the game ran; the next bridge found the LunaHook DLL "already injected", connected, and no stream ever spoke again: the DLL clears every hook when its host goes and its engine detection (HIJACK) runs once per process). Every hook code inserted in this game process is kept beside the stream memory with the process id and start time; a bridge that attaches to the same, already injected process inserts them again. Any engine. */
static bool Reattach=false,ReattachDone=false;static readonly HashSet<string> LiveCodes=new HashSet<string>();static readonly object LiveGate=new object();
static string LivePath(){string m=MemoryPath();return m==""?"":m.Substring(0,m.Length-5)+".hooks.live";}
static void LiveCode(string code){if(string.IsNullOrEmpty(code)||code.Length>600)return;lock(LiveGate){if(!LiveCodes.Add(code))return;}LiveSave();}
static void LiveSave(){string p=LivePath();if(p=="")return;lock(LiveGate){try{var all=new string[LiveCodes.Count];LiveCodes.CopyTo(all);File.WriteAllText(p,Json.Serialize(new Dictionary<string,object>{{"pid",Pid.ToString()},{"start",GameStart},{"codes",all},{"names",LiveNames}}));}catch{}}}
/* 2026-12-25 (G線上の魔王: the bridge was started again in the middle of a page; the hooks it put back came as UserHook1, UserHook2, so every rule that goes by an engine hook's name was off, and "back to the title?" was read as a line and stood on the title): a hook keeps the name the DLL first gave it in this process. Any engine. */
static readonly Dictionary<string,string> LiveNames=new Dictionary<string,string>();
static bool GivenBack(string name){return name!=null&&Regex.IsMatch(name,@"^UserHook\d+$");}
static string HookName(string code,string name){if(code==null||!GivenBack(name))return name;string had;lock(LiveGate)return LiveNames.TryGetValue(code,out had)?had:name;}
static bool KeepName(string code,string name){if(string.IsNullOrEmpty(code)||code.Length>600||string.IsNullOrEmpty(name)||GivenBack(name))return false;string had;lock(LiveGate){if(LiveNames.TryGetValue(code,out had)&&had==name)return false;LiveNames[code]=name;return true;}}
/* The DLL says the name with the address ("…: KiriKiri1 00540104") and, apart from that, the code with the address: a bridge that ends before the first text has the names too. */
static readonly Dictionary<ulong,string> InsertedNames=new Dictionary<ulong,string>(),InsertedCodes=new Dictionary<ulong,string>();
static bool InsertedName(ulong address,string name,string code){lock(LiveGate){if(name!=null)InsertedNames[address]=name;if(code!=null)InsertedCodes[address]=code;return InsertedNames.TryGetValue(address,out name)&&InsertedCodes.TryGetValue(address,out code)&&KeepName(code,name);}}
static bool InsertInfo(string text){var m=Regex.Match(text??"",@"[:：] (\S.*) ([0-9A-F]{8,16})$");ulong at;return m.Success&&ulong.TryParse(m.Groups[2].Value,System.Globalization.NumberStyles.HexNumber,null,out at)&&InsertedName(at,m.Groups[1].Value,null);}
static void LoadNames(object value){var names=value as Dictionary<string,object>;if(names==null)return;lock(LiveGate)foreach(var n in names){string name=Convert.ToString(n.Value);if(!LiveNames.ContainsKey(n.Key)&&!GivenBack(name))LiveNames[n.Key]=name;}}
static bool HookNameSelfTest(){string a="HW-4*14:-4*0@140104:selftest.exe",b="HQXN0@154E98:selftest.exe";try{if(!KeepName(a,"KiriKiri1")||KeepName(a,"KiriKiri1")||KeepName(b,"UserHook3")||HookName(a,"UserHook2")!="KiriKiri1"||HookName(b,"UserHook3")!="UserHook3"||HookName(a,"KiriKiri2X")!="KiriKiri2X")return false;
  LoadNames(Json.Deserialize<Dictionary<string,object>>("{\"names\":{\""+b+"\":\"KiriKiri2\",\""+a+"\":\"other\"}}")["names"]);if(HookName(b,"UserHook1")!="KiriKiri2"||HookName(a,"UserHook1")!="KiriKiri1")return false;LiveNames.Remove(a);LiveNames.Remove(b);
  if(InsertInfo("注入钩子: KiriKiri2 00548317")||!InsertedName(0x548317,null,a)||HookName(a,"UserHook1")!="KiriKiri2"||InsertedName(0x554e98,null,b)||!InsertInfo("注入钩子: tTVPNativeBaseBitmap::DrawText 00554E98")||InsertInfo("注入钩子: UserHook1 00548317"))return false;
  return HookName(a,"UserHook1")=="KiriKiri2"&&HookName(b,"UserHook2")=="tTVPNativeBaseBitmap::DrawText";}finally{lock(LiveGate){LiveNames.Remove(a);LiveNames.Remove(b);foreach(ulong x in new ulong[]{0x548317,0x554e98}){InsertedNames.Remove(x);InsertedCodes.Remove(x);}}}}
static void ReattachHooks(){if(!Reattach||ReattachDone||_Luna_InsertHookCode==null)return;ReattachDone=true;ThreadPool.QueueUserWorkItem(_=>{try{string p=LivePath();if(p==""||!File.Exists(p)){Diagnostic("reattach: no hook list of this process");return;}var d=Json.Deserialize<Dictionary<string,object>>(File.ReadAllText(p));if(Convert.ToString(d["pid"])!=Pid.ToString()||Convert.ToString(d["start"])!=GameStart){Diagnostic("reattach: hook list is of another process");return;}object names;if(d.TryGetValue("names",out names))LoadNames(names);var codes=d["codes"] as System.Collections.IEnumerable;int n=0;if(codes!=null)foreach(var c in codes){string code=Convert.ToString(c);if(string.IsNullOrEmpty(code))continue;try{_Luna_InsertHookCode(Pid,code);n++;}catch{}}Diagnostic("reattach: inserted "+n+" hooks the previous bridge had in this process");}catch(Exception e){Diagnostic("reattach failed "+e.Message);}});}static string Selected="",ProcessStarted="",BoundProcess="";static IntPtr GameWindow;static bool Enabled,Started,ReplacementRequested;static bool ReplacementEnabled{get{return ReplacementRequested&&!HookTarget.ChineseText&&!ProfileKeepGameDialogue;}set{ReplacementRequested=value;}}static int Codepage=932;static volatile bool Connected,Quit;static Dictionary<string,object> Resume;static bool FromMemory,MemorySaved;/* E609 dialogue rivals and Japanese twins (see OnText) */static volatile bool ManualPick;static string RememberedCode="";class DialogueRival{public int hits;public string last="";public DateTime at=DateTime.MinValue;}static readonly Dictionary<string,DialogueRival> DialogueRivals=new Dictionary<string,DialogueRival>();static string LastSelectedLine="";static DateTime LastSelectedLineAt=DateTime.MinValue;static readonly Dictionary<string,KeyValuePair<string,DateTime>> OtherLines=new Dictionary<string,KeyValuePair<string,DateTime>>();static readonly Dictionary<string,int> JaTwinHits=new Dictionary<string,int>();static readonly HashSet<string> JaTwins=new HashSet<string>();static DateTime JaTwinHiddenAt=DateTime.MinValue;static string JaTwinHiddenLine="";static int ProbePending;static WaitRenderHook WaitHook;
 /* 2026-11-20 (CHAOS;CHILD froze when the log drive filled): Emit used to write stdout in the caller's thread, often the
    pipe reader that the game's hook thread waits on. When MeguLit stopped reading (its main thread stuck on a full disk),
    the pipe to MeguLit filled, Emit blocked, the hook pipe stopped draining and the game hung. Now the caller only queues
    the line; one writer thread talks to stdout, in order. Nothing on the game's path waits for MeguLit or a disk. */
 static readonly System.Collections.Concurrent.ConcurrentQueue<string> OutQueue=new System.Collections.Concurrent.ConcurrentQueue<string>();static readonly AutoResetEvent OutSignal=new AutoResetEvent(false);static Thread OutWriter;
 internal static System.IO.TextWriter OutTarget;
 static void Emit(object value){OutQueue.Enqueue(Json.Serialize(value));if(OutWriter==null)StartOutWriter();OutSignal.Set();}
 static void StartOutWriter(){lock(OutputGate){if(OutWriter!=null)return;AppDomain.CurrentDomain.ProcessExit+=(s,e)=>{var t=new Thread(DrainOutput){IsBackground=true};t.Start();t.Join(2000);};var w=new Thread(()=>{while(true){OutSignal.WaitOne(250);DrainOutput();}}){IsBackground=true,Name="stdout"};OutWriter=w;w.Start();}}
 static void DrainOutput(){lock(OutputGate){string line;var o=OutTarget??Console.Out;while(OutQueue.TryDequeue(out line)){try{o.WriteLine(line);}catch{}}try{o.Flush();}catch{}}}
 /* Paths relative to the MeguLit.V3 root (this exe lives in native\). */
 /* 2026-12-15 the game never draws MeguLit's text: LunaHook's Unity font loader is never pointed at LunaTranslator's Chinese TMP
    fonts (the write-back is a veil or blanks), so no game component gets another font */
 // LunaHook's clearText bypasses OnEmbed and rewrites script and resource strings too.
 // E215.4: every runtime waits up to 1 s for the reply (the bridge always answers, usually within 1 ms; 200 ms lost lines

 // under load), and holding Ctrl/Shift no longer skips the replacement (fastskipignore showed the original, user: STEINS;GATE).

 /* 2026-11-19: the longest a game thread waits for a hide answer (was 1000 ms; the answer comes in a few ms, and a line
    that is not answered in time is drawn unchanged, as before) */
 const uint HideWaitMs=100;
 static void ApplySettings(){Luna_SettingsEx(Pid,HideWaitMs,0,false,"",0,false,false,false,1,false,"");Diagnostic("settings clearText=False; guarded callbacks; mode=hide");}
static bool Printer(string code){return (code??"").Contains(":Naninovel.UI:RevealableText:SetTextValue:");}
/* the console emulators' streams (a PC Unity game's IL2CPP hooks are :JIT:UNITY and stay as they are) */
static bool EmulatorStream(string code){code=code??"";foreach(var em in new[]{":JIT:YUZU",":JIT:PPSSPP",":JIT:VITA3K",":JIT:PCSX2"})if(code.EndsWith(em,StringComparison.Ordinal))return true;return false;}
static volatile bool ProfileEmulatorGuestWrite;
 /* The emulator reports whether its reader can write a whole string. Keep that
    capability separate from the current permission. A polled address, a custom
    reader and a stream disabled by the embed guard must stay read-only. */
 static bool LiveGuestStream(string code){
  return EmulatorStream(code)&&!code.EndsWith(":JIT:PPSSPP",StringComparison.Ordinal);
 }
 // Each output is a run of whole strings; the live guest streams have readers of their own that say what a call was.
 static bool WholeCalls(string code){return EmulatorStream(code)&&!LiveGuestStream(code);}
 // A layout is registered by the active title's native reader. Neither a saved
 // stream nor a user layer can register a hook or turn a read-only row into one.
 sealed class GuestSite {
  public string title,code,role,text;
  public ThreadParam tp;
  public int[] view;
  public uint token;
  public bool returning;
 }
 // A focus change can redraw both labels using an earlier native reply.
 // Keep only this menu's accepted labels, shared by its two renderers.
 static readonly Dictionary<uint,string> GuestOptions=new Dictionary<uint,string>();
 static string GuestTitle="";
 // the last "MeguLit_YUZU center <0|1>" of a named method (YuzuEngine.cpp SetterRead): the line that follows it is drawn centred
 static bool GuestCenter;
 static readonly Dictionary<ulong,GuestSite> GuestSites=new Dictionary<ulong,GuestSite>();
 static Dictionary<string,object> GuestTitles=new Dictionary<string,object>();
 static Dictionary<string,object> GuestChoiceSources;
 static bool GuestAllowed(GuestSite site){
  object roles;
  return site==null?ProfileEmulatorGuestWrite:site.title==GuestTitle&&GuestTitles.TryGetValue(site.title,out roles)&&
   roles is string&&((string)roles).Contains(site.role);
 }
 static GuestSite GuestSiteFor(string code,string name,ThreadParam tp){
  GuestSite site;
  return tp.ctx==0&&tp.ctx2==0&&GuestSites.TryGetValue(tp.addr,out site)&&site.code==code&&site.title==name?site:null;
 }
 static void GuestGame(string id,string title,string version){
  Diagnostic("game "+id+" | "+title+" | "+version);
  lock(Gate){
   GuestTitle=id??"";
   Emit(new{type="hookGuestPlace",reset=true});
   GuestSites.Clear();GuestOptions.Clear();
   foreach(var pair in Candidates){
    var c=pair.Value;
    if(c.guestSite==null)continue;
    c.guestSite.text=null;c.guestWriter=c.embed=false;
    MarkEmbedDirty(pair.Key);
   }
  }
  ScheduleEmbedSync();
 }
 static void AnnounceGuest(ulong address,string code){
  GuestSite site;
  lock(Gate){
   if(!GuestSites.TryGetValue(address,out site)||site.code!=code||site.title!=GuestTitle||
      !GuestTitles.ContainsKey(site.title)||Candidates.ContainsKey(site.tp.Key()))return;
  }
  CreateStream(code,site.title,site.tp,true,true);
  bool pick=false;
  lock(Gate){
   Candidate c,prior;
   if(!Candidates.TryGetValue(site.tp.Key(),out c)||c.guestSite!=site)return;
   if(site.role=="t"&&!ManualPick&&(Selected==""||Candidates.TryGetValue(Selected,out prior)&&prior.guestSite!=null&&prior.code==code)){
    pick=true;
    if(SelectGen==0)SelectGen++;
    if(Resume!=null&&Convert.ToString(Resume["code"])==code)Resume=null;
   }else MarkEmbedDirty(site.tp.Key());
  }
  if(pick){
   Emit(new{type="hookMemory",name=site.title,code=code,origin="seed"});
   Select(site.tp.Key(),false);
  }else FlushEmbedSync();
 }
 [DllImport("user32.dll")]static extern int MapWindowPoints(IntPtr from,IntPtr to,ref Rect rect,uint count);
 // Qt keeps menu/status bars outside the render child. Measure the child,
 // then fit the console's 16:9 canvas. Never infer the window from pixels.
 static int[] GuestViewport(){
  Rect client;uint owner;
  if(GameWindow==IntPtr.Zero||GetWindowThreadProcessId(GameWindow,out owner)==0||owner!=Pid||!GetClientRect(GameWindow,out client))return null;
  int w=client.right,h=client.bottom;
  if(w<320||h<180||w>16384||h>16384)return null;
  Rect best=new Rect();
  EnumChildProc visit=delegate(IntPtr child,IntPtr unused){
   Rect r;uint pid;
   if(!IsWindowVisible(child)||GetWindowThreadProcessId(child,out pid)==0||pid!=Pid||!GetClientRect(child,out r)||
      r.right<w*3/4||r.bottom<h*3/4||r.right>w||r.bottom>h)return true;
   MapWindowPoints(child,GameWindow,ref r,2);
   if(r.left<0||r.top<0||r.right>w||r.bottom>h)return true;
   if((r.right-r.left)*(r.bottom-r.top)>(best.right-best.left)*(best.bottom-best.top))best=r;
   return true;
  };
  EnumChildWindows(GameWindow,visit,IntPtr.Zero);GC.KeepAlive(visit);
  if(best.right==0)return null;
  return new[]{w,h,best.left,best.top,best.right-best.left,best.bottom-best.top};
 }
 static uint GuestToken(string text){
  uint token=2166136261;
  foreach(char c in text)token=unchecked((token^c)*16777619);
  return token;
 }
 static bool GuestInfo(string s){
  const string prefix="MeguLit_YUZU ";
  if(s==null||!s.StartsWith(prefix,StringComparison.Ordinal))return false;
  string[] a=s.Substring(prefix.Length).Split(' ');
  /* the hook came in after the boot call (2026-12-18, Eden 1.0.0 live: the code offset was known and the method was hooked, but
     LunaHook never called GuestGame): the title comes from the emulator's log (YuzuEngine.cpp CurrentTitle). Without it GuestTitle
     stays empty and no line of a named method is placed */
  if(a[0]=="title"&&a.Length>=2&&System.Text.RegularExpressions.Regex.IsMatch(a[1],"^[0-9A-F]{16}$")){
   bool known;lock(Gate)known=GuestTitle==a[1];
   if(!known)GuestGame(a[1],"","");
   return true;
  }
  if(a[0]!="role"&&a[0]!="placed"&&a[0]!="clear"&&a[0]!="window"&&a[0]!="center")return false;
  lock(Gate){
   if(a[0]=="center"){GuestCenter=a.Length==2&&a[1]=="1";return true;}
   ulong address;
   if(a[0]=="window"){
    if(a.Length!=3||a[1]!=GuestTitle||GuestTitle==""||GuestSites.Count==0)return true;
    if(a[2]=="history-open"||a[2]=="history-close")
     Emit(new{type="hookGuestPlace",title=GuestTitle,history=a[2]=="history-open"});
    else if(a[2]=="confirm-open"||a[2]=="confirm-close")
     Emit(new{type="hookGuestPlace",title=GuestTitle,confirmation=a[2]=="confirm-open"});
    else if(a[2]=="option-hide"||a[2]=="option-show")
     Emit(new{type="hookGuestPlace",title=GuestTitle,optionVisible=a[2]=="option-show"});
    else if(a[2]=="option-start"||a[2]=="option-end"){
     GuestOptions.Clear();
     Emit(new{type="hookGuestPlace",title=GuestTitle,role="o",clear=true});
    }
    else if(a[2]=="no-name")Emit(new{type="hookGuestPlace",title=GuestTitle,role="n",clear=true});
    else if(a[2]=="dialogue-end"){
     foreach(string role in new[]{"t","n"})Emit(new{type="hookGuestPlace",title=GuestTitle,role=role,clear=true});
    }
    return true;
   }
   if(a[0]=="role"){
    if(a.Length!=6||a[1]!=GuestTitle||a[1].Length!=16||!GuestAddress(a[2],out address)||address==0||
       !System.Text.RegularExpressions.Regex.IsMatch(a[3],"^[A-F0-9]{8}$")||
       !(a[5]=="o"?a[4]=="15":(a[5]=="t"||a[5]=="n")&&System.Text.RegularExpressions.Regex.IsMatch(a[4],"^[0-7]$")))return true;
    GuestSites[address]=new GuestSite{title=a[1],role=a[5],code="EXBVXN"+a[4]+"@"+a[3]+":JIT:YUZU",tp=new ThreadParam{processId=Pid,addr=address}};
    return true;
   }
   GuestSite site;
   if(a.Length<2||!GuestAddress(a[1],out address)||!GuestSites.TryGetValue(address,out site))return true;
   if(a[0]=="clear"){
    site.text=null;
    if(site.role=="o"){
     int index,count;
     if(a.Length==4&&Int32.TryParse(a[2],out index)&&Int32.TryParse(a[3],out count)&&
        count>=2&&count<=4&&index>=0&&index<count)
      Emit(new{type="hookGuestPlace",title=site.title,role=site.role,clear=true,x=index,y=count});
    }else Emit(new{type="hookGuestPlace",title=site.title,role=site.role,clear=true});
    return true;
   }
   ulong token;
   int x,y,l0,l1,l2;
   if(a.Length!=8||!GuestAllowed(site)||!GuestAddress(a[2],out token)||token>UInt32.MaxValue||
      !Int32.TryParse(a[3],out x)||!Int32.TryParse(a[4],out y)||!Int32.TryParse(a[5],out l0)||
      !Int32.TryParse(a[6],out l1)||!Int32.TryParse(a[7],out l2))return true;
   string line;
   int[] view=site.view;
   if(site.role=="o"){
    if(y<2||y>4||x<0||x>=y||l1!=0||l2!=0||!GuestOptions.TryGetValue((uint)token,out line))return true;
    if(view==null)view=GuestViewport();
   }else{
    if(site.text==null||token!=site.token)return true;
    line=site.text;
   }
   if(view==null||l0+l1+l2!=line.Length)return true;
   Emit(new{type="hookGuestPlace",title=site.title,role=site.role,text=line,x,y,rows=new[]{l0,l1,l2},view});
   ReportWriteback(site.tp,line,true);
   // A repeat can use the existing native blank without asking again. Keep
   // the last authorised answer for this stream only. A new question, a
   // revoked role or a title change invalidates it. Its token and current
   // row lengths must still match the native confirmation.
   LastReplaceAt=DateTime.UtcNow;ReplacementCallback=true;
  }
  return true;
 }
 static bool GuestAddress(string hex,out ulong value){
  return UInt64.TryParse(hex,System.Globalization.NumberStyles.HexNumber,System.Globalization.CultureInfo.InvariantCulture,out value);
 }
 static bool GuestAnswer(ThreadParam tp,string text){
  GuestSite site;
  lock(Gate){
   if(!GuestSites.TryGetValue(tp.addr,out site)||tp.ctx!=0||tp.ctx2!=0)return false;
  }
  var view=GuestViewport();
  string reply="";
  lock(Gate){
   ThreadParam target;
   site.text=null;
   GuestSite current;
   if(view!=null&&GuestSites.TryGetValue(tp.addr,out current)&&current==site&&!SkipHeld&&!EngineDialogHidden&&!LineStays&&WantEmbed(tp.Key(),out target)&&!String.IsNullOrWhiteSpace(text)&&text.Length<=72){
    // A typed speaker or button may be very short or only an ellipsis.
    reply=SafeReply(site.code,text,site.role=="t"?EmbedTextPolicy.Hide(text):EmbedTextPolicy.HideSpoken(text),site.title);
    if(!String.IsNullOrEmpty(reply)&&reply!=text){
     site.text=text;site.view=view;site.token=GuestToken(text);
     if(site.role=="o"){
      string previous;
      if(GuestOptions.TryGetValue(site.token,out previous)?previous!=text:GuestOptions.Count>=4)reply="";
      else GuestOptions[site.token]=text;
     }
    }else reply="";
   }
  }
  // A positive reply is not itself confirmation. TalkPlaced reports
  // whether the bytes were unchanged and actually replaced.
  _Luna_EmbedCallback(tp,text,reply);
  if(String.IsNullOrEmpty(reply))ReportWriteback(tp,text,false);
  return true;
 }

 static void ApplyGuestProfile(Dictionary<string,object> d){
  object av;
  bool changed=false;
  lock(Gate){
   bool was=ProfileEmulatorGuestWrite;
   ProfileEmulatorGuestWrite=d!=null&&d.TryGetValue("emulatorGuestWrite",out av)&&true.Equals(av);
   var titles=d!=null&&d.TryGetValue("yuzuTitles",out av)?av as Dictionary<string,object>:null;
   if(was==ProfileEmulatorGuestWrite&&GuestTitles.Count==0&&titles==null)return;
   GuestTitles=titles??new Dictionary<string,object>();
   GuestChoiceSources=d!=null&&d.TryGetValue("yuzuChoiceSources",out av)?av as Dictionary<string,object>:null;
   foreach(var pair in Candidates){
    Candidate c=pair.Value;
    if(!c.guestWriter)continue;
    bool enabled=GuestAllowed(c.guestSite);
    if(enabled==c.embed)continue;
    c.embed=enabled;
    if(c.guestSite!=null)c.guestSite.returning=!enabled&&c.guestSite.role=="t"&&c.guestSite.text!=null;
    if(!enabled&&c.guestSite!=null){
     c.guestSite.text=null;
     if(c.guestSite.role=="o")GuestOptions.Clear();
    }
    MarkEmbedDirty(pair.Key);
    changed=true;
   }
   if(changed)List();
  }
  if(changed)FlushEmbedSync();
 }

 /* 2026-11-15 write guard (EmbedTextPolicy.GuardWrite): nothing the engine could read back as garbage is written; a refused
    reply goes back empty, so the game keeps its own line and MeguLit only reads it. */
 /* hide.rawBlank: a marked answer (RawBlankReply) is guarded without its marker, and keeps the marker only when the guard lets the answer through unchanged:
    the hook writes that answer, or the engine's own string with that answer's blanks in it (native/megulithook/MeguLitBlankMerge.h) */
 static string SafeReply(string code,string text,string reply,string who){string why;bool raw=!String.IsNullOrEmpty(reply)&&reply[0]==RawBlankMarker;string body=raw?reply.Substring(1):reply;string safe=EmbedTextPolicy.GuardWrite(code,Codepage,text,body,out why);if(why.Length>0)Diagnostic("write-guard refused "+who+" ("+why+") code="+(code??"")+" chars="+(text??"").Length);return raw&&safe.Length>0&&safe==body&&safe!=text?RawBlankMarker+safe:safe;}
 static string Under(params string[] parts){var all=new List<string>{AppDomain.CurrentDomain.BaseDirectory,".."};all.AddRange(parts);string full=Path.GetFullPath(Path.Combine(all.ToArray()));try{Directory.CreateDirectory(Path.GetDirectoryName(full));}catch{}return full;}
 // E243: a multilingual container (every language track in one string) reached the hook. Keep a raw sample with the
 // code points of its separators, at most one per stream every 30 s, so the hook point can be fixed from real bytes.
 static readonly Dictionary<string,DateTime> ContainerSeen=new Dictionary<string,DateTime>();
 static void ContainerSample(string name,string text){try{DateTime last;string k=name??"";lock(Gate){if(ContainerSeen.TryGetValue(k,out last)&&(DateTime.UtcNow-last).TotalSeconds<30)return;ContainerSeen[k]=DateTime.UtcNow;}var marks=new SortedSet<string>();foreach(char ch in text){var cat=Char.GetUnicodeCategory(ch);if(ch=='?'||ch=='？'||ch=='�'||ch=='%'||ch==';'||cat==System.Globalization.UnicodeCategory.PrivateUse||cat==System.Globalization.UnicodeCategory.Surrogate||cat==System.Globalization.UnicodeCategory.OtherNotAssigned||cat==System.Globalization.UnicodeCategory.Control||cat==System.Globalization.UnicodeCategory.Format)marks.Add(((int)ch).ToString("x4"));}Diagnostic("container "+k+" chars="+text.Length+" marks="+String.Join(",",marks)+" raw="+Json.Serialize(text.Length>400?text.Substring(0,400):text));}catch{}}
 // E293 KiriKiri Z games with strong archive encryption (サノバウィッチ): MeguLitScn<bit>.dll saves the scene files the
 // engine itself decrypts to cache\kirikiri-scn (native\scncapture\ScnCapture.cpp). Only for games with .xp3 archives next to
 // the program; any failure is only logged and the hook carries on as before.
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr process,uint flags,System.Text.StringBuilder path,ref int size);
 static void ScnCapture(string bit,string loader,string[] args){try{string dll=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"MeguLitScn"+bit+".dll"),exe="";if(!File.Exists(dll))return;IntPtr h=OpenProcess(0x1000,false,Pid);if(h==IntPtr.Zero)return;try{var sb=new System.Text.StringBuilder(32768);int size=sb.Capacity;if(QueryFullProcessImageName(h,0,sb,ref size))exe=sb.ToString();}finally{CloseHandle(h);}
  if(exe==""||Directory.GetFiles(Path.GetDirectoryName(exe),"*.xp3").Length==0)return;var start=new ProcessStartInfo(loader,Pid+" "+args[1]+" \""+args[2]+"\" "+args[3]+" \""+dll+"\""){UseShellExecute=false,CreateNoWindow=true,RedirectStandardError=true};
  using(var child=Process.Start(start)){if(!child.WaitForExit(12000)){Diagnostic("scene capture load timed out");return;}Diagnostic(child.ExitCode==0?"scene capture loaded":"scene capture failed: "+child.StandardError.ReadToEnd().Trim());}}catch(Exception e){Diagnostic("scene capture skipped: "+e.Message);}}
 // Runtime dump (native\runtimedump\RuntimeDump.cpp): MeguLitDump<bit>.dll saves the scripts and translation packs a game
 // decrypts in its own memory, whatever the cipher. Loaded for every game (on by default) unless switched off with cache\runtime-dump\<key>\off
 // (key: FNV-1a of the lower-case game folder, services/runtime-dump.cjs); any failure is only logged.
 static string RuntimeDumpKey(string dir){uint h=2166136261;foreach(char ch in dir){uint c=ch;if(c>=65&&c<=90)c+=32;h=unchecked((h^c)*16777619);}return h.ToString("x8");}
 // The DLL comes from the cold runtime pack runtime\\runtime-dump (docs/runtime-dump-pack.md), else next to HookBridge (dev builds).
 // On a first run the pack may still be downloading: a background thread waits for it (up to 15 min, while the game runs).
 // An older build is as good as none, wherever it lies: the dump stays off until a fixed one is in place (RuntimeDumpPack in HookTarget.cs).
 static bool DumpStaleNoted;
 static string RuntimeDumpDll(string bit){string beside=AppDomain.CurrentDomain.BaseDirectory,why,dll=RuntimeDumpPack.Dll(Path.GetDirectoryName(beside.TrimEnd('\\')),beside,bit,out why);
  if(why!=null&&dll==null&&!DumpStaleNoted){DumpStaleNoted=true;Diagnostic(why);}return dll;}
 static void RuntimeDump(string bit,string loader,string[] args){if(RuntimeDumpDll(bit)!=null){RuntimeDumpNow(bit,loader,args);return;}new Thread(()=>{try{for(int i=0;i<900&&!Quit;i++){Thread.Sleep(1000);if(RuntimeDumpDll(bit)!=null){Thread.Sleep(1500);RuntimeDumpNow(bit,loader,args);return;}}}catch{}}){IsBackground=true}.Start();}
 static void RuntimeDumpNow(string bit,string loader,string[] args){try{string dll=RuntimeDumpDll(bit),exe="";if(dll==null)return;IntPtr h=OpenProcess(0x1000,false,Pid);if(h==IntPtr.Zero)return;try{var sb=new System.Text.StringBuilder(32768);int size=sb.Capacity;if(QueryFullProcessImageName(h,0,sb,ref size))exe=sb.ToString();}finally{CloseHandle(h);}
  if(exe=="")return;string root=Environment.GetEnvironmentVariable("MEGULIT_RUNTIME_DUMP");if(String.IsNullOrEmpty(root))root=Path.Combine(Path.GetDirectoryName(AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\')),"cache","runtime-dump");
  if(File.Exists(Path.Combine(root,RuntimeDumpKey(Path.GetDirectoryName(exe).TrimEnd('\\')),"off"))||Environment.GetEnvironmentVariable("MEGULIT_RUNTIME_DUMP_OFF")=="1")return;
  /* The game never has MeguLit's environment: the DLL reads the dump root from root.txt next to itself (review 2026-11-13 item 9). */
  try{File.WriteAllText(Path.Combine(Path.GetDirectoryName(dll),"root.txt"),root,new System.Text.UTF8Encoding(false));}catch{}var start=new ProcessStartInfo(loader,Pid+" "+args[1]+" \""+args[2]+"\" "+args[3]+" \""+dll+"\""){UseShellExecute=false,CreateNoWindow=true,RedirectStandardError=true};
  using(var child=Process.Start(start)){if(!child.WaitForExit(12000)){Diagnostic("runtime dump load timed out");return;}Diagnostic(child.ExitCode==0?"runtime dump loaded":"runtime dump failed: "+child.StandardError.ReadToEnd().Trim());}}catch(Exception e){Diagnostic("runtime dump skipped: "+e.Message);}}
 /* 2026-11-19 (アマカノ2 "卡卡的"): the log is written by a background thread; a caller (often holding Gate, which OnEmbed waits
    for while the game thread waits for OnEmbed) only queues the line */
 static readonly System.Collections.Concurrent.ConcurrentQueue<string> DiagQueue=new System.Collections.Concurrent.ConcurrentQueue<string>();static readonly AutoResetEvent DiagSignal=new AutoResetEvent(false);static readonly object DiagFlushGate=new object();static Thread DiagWriter;
 static void Diagnostic(string value){DiagQueue.Enqueue(DateTime.UtcNow.ToString("o")+" "+value+Environment.NewLine);if(DiagWriter==null)StartDiagWriter();DiagSignal.Set();}
 static void StartDiagWriter(){lock(DiagFlushGate){if(DiagWriter!=null)return;AppDomain.CurrentDomain.ProcessExit+=(s,e)=>FlushDiagnostics();var t=new Thread(()=>{while(true){DiagSignal.WaitOne(250);FlushDiagnostics();}}){IsBackground=true,Priority=ThreadPriority.BelowNormal};DiagWriter=t;t.Start();}}
 static void FlushDiagnostics(){lock(DiagFlushGate){string line;var all=new System.Text.StringBuilder();while(DiagQueue.TryDequeue(out line))all.Append(line);if(all.Length==0)return;try{string file=Under("logs","hook-diagnostics.log");if(!File.Exists(file)||new FileInfo(file).Length<1048576){if(DiagDropped>0)all.Insert(0,DateTime.UtcNow.ToString("o")+" log: dropped "+DiagDropped+" lines (log drive not writable)"+Environment.NewLine);File.AppendAllText(file,all.ToString());DiagDropped=0;}}catch{/* full or read-only drive: drop, count, say so once it writes again */DiagDropped+=LineCount(all);}}}
 sealed class StuckWriter:System.IO.TextWriter{public readonly ManualResetEvent Open=new ManualResetEvent(false);public readonly System.Collections.Generic.List<string> Lines=new System.Collections.Generic.List<string>();public override System.Text.Encoding Encoding{get{return System.Text.Encoding.UTF8;}}public override void WriteLine(string v){Open.WaitOne();lock(Lines)Lines.Add(v);}}
 /* stdout stuck (MeguLit not reading, as with its log drive full): 5000 Emits must not wait for it, and every line must come out in order once it reads */
 static string OutputNonblockSelfTest(){var w=new StuckWriter();OutTarget=w;
  /* the old Emit never returns here (the writer is stuck); the new one finishes in serialisation time */
  var emitter=new Thread(()=>{for(int i=0;i<5000;i++)Emit(new{i});}){IsBackground=true};emitter.Start();if(!emitter.Join(15000))return "Emit blocked with stdout stuck";
  var gate=new ManualResetEvent(false);var emitter2=new Thread(()=>{DiskLater(()=>gate.WaitOne());for(int i=0;i<500;i++)DiskLater(()=>{});}){IsBackground=true};emitter2.Start();if(!emitter2.Join(5000))return "DiskLater waited for a stuck drive";
  var drained=new ManualResetEvent(false);DiskLater(()=>drained.Set());gate.Set();if(!drained.WaitOne(5000))return "disk queue did not drain";
  w.Open.Set();for(int k=0;k<100;k++){lock(w.Lines)if(w.Lines.Count==5000)break;Thread.Sleep(50);}
  lock(w.Lines){if(w.Lines.Count!=5000)return "lines after release: "+w.Lines.Count;for(int i=0;i<5000;i++)if(w.Lines[i]!="{\"i\":"+i+"}")return "order at "+i+": "+w.Lines[i];}
  var b=new System.Text.StringBuilder("a\nb\nc\n");if(LineCount(b)!=3)return "line count";return "";}
 /* 2026-11-20: files written from the hook callbacks (unsafe-stream memory, glyph state, GPU calibration) are written by
    this one thread, in order; the callback only queues. A slow or full drive costs nothing on the game's path. */
 static readonly System.Collections.Concurrent.BlockingCollection<Action> DiskQueue=new System.Collections.Concurrent.BlockingCollection<Action>(new System.Collections.Concurrent.ConcurrentQueue<Action>());static Thread DiskThread;
 internal static void DiskLater(Action a){if(DiskThread==null)lock(DiskQueue){if(DiskThread==null){var t=new Thread(()=>{foreach(var job in DiskQueue.GetConsumingEnumerable()){try{job();}catch{}}}){IsBackground=true,Name="disk",Priority=ThreadPriority.BelowNormal};t.Start();DiskThread=t;}}if(DiskQueue.Count>2000)return;DiskQueue.Add(a);}
 static long DiagDropped;static int LineCount(System.Text.StringBuilder b){int n=0;for(int i=0;i<b.Length;i++)if(b[i]=='\n')n++;return n;}
 // E244 per-game stream memory: the dialogue stream that last replaced text is remembered per game executable (name + size),
 // so the next launch pre-arms it and embeds from the first line. Written only after a real replacement; ignored on mismatch.
 static string MemoryPath(){try{using(var p=Process.GetProcessById((int)Pid)){var f=new FileInfo(p.MainModule.FileName);string key=System.Text.RegularExpressions.Regex.Replace(f.Name,"[^A-Za-z0-9._-]","_")+"-"+f.Length;return Under("data","hook-streams",key+".json");}}catch{return "";}}
 /* 2026-11-13 signature memory: the exact build's file first. Another build of the same executable (updated, patched, other release) is
    only a candidate (CrossMemory) when it carries a real signature; it becomes the remembered stream only after the signature is found
    at the same place in this build. Moved: inserted later as an ordinary candidate (read-only until the normal dialogue check). */
 static string MemoryFile(){return MemoryPath();}
 static Dictionary<string,object> CrossMemory;static bool SignatureInserted;
 static Dictionary<string,object> OtherBuildMemory(){string exact=MemoryPath();if(exact==""||File.Exists(exact))return null;try{string dir=Path.GetDirectoryName(exact),stem=Path.GetFileNameWithoutExtension(exact);stem=stem.Substring(0,stem.LastIndexOf('-')+1);Dictionary<string,object> best=null;DateTime bestAt=DateTime.MinValue;
   foreach(string f in Directory.GetFiles(dir,stem+"*.json")){long n;if(!Int64.TryParse(Path.GetFileNameWithoutExtension(f).Substring(stem.Length),out n))continue;DateTime at=File.GetLastWriteTimeUtc(f);if(at<=bestAt)continue;Dictionary<string,object> d;try{d=Json.Deserialize<Dictionary<string,object>>(File.ReadAllText(f));}catch{continue;}if(HookSignature.FromMemory(d)==null)continue;best=d;bestAt=at;}
   if(best!=null)Diagnostic("stream memory candidate from another build");return best;}catch{return null;}}
 /* Runs right after injection, cross-build memory only. Never inserts at the same place (engine detection does, E520 matches it) and never inserts over a hook already there. */
 /* review 9: the module read and scan run on the thread pool, the other injections do not wait */
 static void PreArmSignature(){ThreadPool.QueueUserWorkItem(_=>PreArmSignatureNow());}
 static void PreArmSignatureNow(){Dictionary<string,object> mem;lock(Gate){mem=CrossMemory;CrossMemory=null;}if(mem==null||KnownIsland||MagesAddress!=0)return;try{var sig=HookSignature.FromMemory(mem);ulong offset;ulong addr=HookSignature.Relocate(Pid,sig,out offset);if(addr==0){Diagnostic("signature not found in "+sig.Module+": automatic search");return;}
   string code=Convert.ToString(mem["code"]),next=HookSignature.Rewrite(code,Convert.ToUInt64(Convert.ToString(mem["addr"]),16),sig.Offset,addr,offset);if(next==null){Diagnostic("signature found but code has no address "+code);return;}
   /* review 8: another build is matched by exe name only (Game.exe, SiglusEngine.exe, BGI.exe are shared by many games): never restored as the remembered stream; at the same place engine detection hooks it and the normal dialogue check decides */
   if(offset==sig.Offset){Diagnostic("signature same place "+sig.Module+"+"+offset.ToString("x")+": left to engine detection");return;}
   if(_Luna_InsertHookCode==null)return;
   ThreadPool.QueueUserWorkItem(_=>{try{Thread.Sleep(2500);/* engine detection first: its own hook (text/embed functions a code string cannot carry) wins */lock(Gate){if(SignatureInserted||Selected!="")return;foreach(var k in Candidates.Values)if(k.tp.addr==addr){Diagnostic("signature target already hooked by engine");return;}int first=HookSignature.ReadByte(Pid,addr);if(first<0||first==0xE9||first==0xEB){Diagnostic("signature target already patched");return;}SignatureInserted=true;}
     _Luna_InsertHookCode(Pid,next);Diagnostic("signature relocated "+sig.Module+"+"+sig.Offset.ToString("x")+" -> +"+offset.ToString("x")+" "+next+" (ordinary candidate)");Emit(new{type="hookSignature",found=true,module=sig.Module,moved=true,code=next});}catch(Exception e){Diagnostic("signature failed "+e.Message);}});}catch(Exception e){Diagnostic("signature failed "+e.Message);}}
 /* Called under Gate: only a snapshot here; the module read and the file write run on the thread pool (E320 timing). */
 static void RememberStream(){if(MemorySaved)return;MemorySaved=true;try{Candidate c;if(Selected==""||!Candidates.TryGetValue(Selected,out c)||!c.embed||c.code==null)return;string code=c.code,name=c.name;ThreadParam tp=c.tp;uint pid=Pid;
   ThreadPool.QueueUserWorkItem(_=>{try{string file=MemoryPath();if(file=="")return;var sig=HookSignature.Capture(pid,tp.addr);/* signature of this build, refreshed every launch that replaces text */File.WriteAllText(file,Json.Serialize(new Dictionary<string,object>{{"code",code},{"addr",tp.addr.ToString("x")},{"ctx",tp.ctx.ToString("x")},{"ctx2",tp.ctx2.ToString("x")},{"name",name},{"embeddable",true},{"at",DateTime.UtcNow.ToString("o")},{"sigModule",sig==null?"":sig.Module},{"sigOffset",sig==null?"":sig.Offset.ToString("x")},{"sigPattern",sig==null?"":sig.Pattern},{"sigLead",sig==null?0:sig.Lead}}));Diagnostic("stream remembered "+name+" "+code);}catch{}});}catch{}}
 /* 2026-12-25 (うたわれるもの, every start: the first line 「ゥ‥‥ア‥‥‥」 stayed the game's own, because the memory above is only kept
    for a stream that writes back and this one is read only): the read-only stream that gave three dialogue lines is kept beside
    it, and at the next start its first text chooses it whatever its length. A text without any mark of a sentence (a title
    menu's labels go through the same stream) still does not. addr and the upper part of ctx move with the module; the lower
    16 bits do not. */
 static Dictionary<string,object> ReadMemory;static string ReadSaved="";
 static string ReadMemoryPath(){string m=MemoryPath();return m==""?"":m.Substring(0,m.Length-5)+".read.json";}
 static bool RememberedRead(Candidate c,string text){var m=ReadMemory;if(m==null||c==null||c.embed||c.code==null||EmbedTextPolicy.Unmarked(text))return false;
  try{return Convert.ToString(m["code"])==c.code&&Convert.ToString(m["name"])==c.name&&Convert.ToString(m["ctx"])==(c.tp.ctx&0xffff).ToString("x")&&Convert.ToString(m["ctx2"])==(c.tp.ctx2&0xffff).ToString("x");}catch{return false;}}
 static void LoadReadMemory(){try{string f=ReadMemoryPath();if(f==""||!File.Exists(f))return;ReadMemory=Json.Deserialize<Dictionary<string,object>>(File.ReadAllText(f));Diagnostic("read stream memory loaded "+Convert.ToString(ReadMemory["name"])+" "+Convert.ToString(ReadMemory["code"]));}catch{ReadMemory=null;}}
 static Dictionary<string,object> ReadRecord(Candidate c){return new Dictionary<string,object>{{"code",c.code},{"name",c.name},{"ctx",(c.tp.ctx&0xffff).ToString("x")},{"ctx2",(c.tp.ctx2&0xffff).ToString("x")}};}
 /* a stream whose glyphs a hide layer blanks is marked embed once that is confirmed, and still writes nothing back */
 static bool ReadsOnly(Candidate c){return !c.embed||c.hideOnly||c.gdiProbe;}
 /* Called under Gate. */
 static void RememberRead(){Candidate c;if(SelectedReadableRun<3||ReadSaved==Selected||Selected==""||!Candidates.TryGetValue(Selected,out c)||!ReadsOnly(c)||c.code==null)return;ReadSaved=Selected;var record=ReadRecord(c);
  ThreadPool.QueueUserWorkItem(_=>{try{string f=ReadMemoryPath();if(f=="")return;File.WriteAllText(f,Json.Serialize(record));Diagnostic("read stream remembered "+Convert.ToString(record["name"])+" "+Convert.ToString(record["code"]));}catch{}});}
 /* The same line on a first start: a groan or a gasp has kana and pauses (two marks or more together) and is too short for the
    count of four. No other sign may be in it. */
 static bool ShortSpoken(string text){string t=(text??"").Trim();return t.Length<=600&&Regex.IsMatch(t,"[ぁ-ゖァ-ヺ]")&&Regex.IsMatch(t,"[…‥―—・]{2}")&&!Regex.IsMatch(t,"[^\\sぁ-ゖァ-ヺーｦ-ﾟ㐀-鿿…‥―—・、。，．！？～〜「」『』（）]");}
 static bool FirstReadSelfTest(){bool was=ProfileFirstSentence;string selected=Selected;var memory=ReadMemory;try{Selected="";ReadMemory=null;ProfileFirstSentence=true;
  var reads=new Candidate{name="engine",code="HVN4@E0FB4:game.exe",tp=new ThreadParam{processId=1,addr=0x4e0fb4,ctx=0x7ff61234,ctx2=0}};var other=new Candidate{name="engine",code="HVN4@236FA:game.exe",tp=new ThreadParam{processId=1,addr=0x4236fa}};
  if(!FirstDialoguePiece(reads,"　ゥ‥‥ア‥‥‥"))return false;
  foreach(string label in new[]{"‥‥‥‥","ロード","ア…","ロｰﾄﾞ…10%","NEW――","BGM‥‥ア"})if(FirstDialoguePiece(reads,label))return false;
  ProfileFirstSentence=false;if(FirstDialoguePiece(reads,"　ゥ‥‥ア‥‥‥"))return false;
  ReadMemory=Json.Deserialize<Dictionary<string,object>>(Json.Serialize(ReadRecord(reads)));reads.tp.ctx=0x7ff51234;reads.tp.addr=0x5e0fb4;
  if(!FirstDialoguePiece(reads,"‥‥‥‥")||!FirstDialoguePiece(reads,"「あ」")||FirstDialoguePiece(reads,"ロード")||FirstDialoguePiece(other,"‥‥‥‥"))return false;
  if(!ReadsOnly(reads)||!ReadsOnly(new Candidate{embed=true,hideOnly=true})||ReadsOnly(new Candidate{embed=true}))return false;
  Selected="x";return !FirstDialoguePiece(reads,"‥‥‥‥");}finally{ProfileFirstSentence=was;Selected=selected;ReadMemory=memory;}}
 static DateTime LastSourceAt=DateTime.MinValue;
 /* 2026-12-06 (#1872 WHITE ALBUM2, first run on a PC, hook-diagnostics 21:06:21.19 "auto-select Leaf" + "source id=45151f chars=11", .21
    "select id=451554 name=EmbedLeaf"; the reader then stayed on the sentence before, 「あ…」, drawn over the game's 「とうとう、降ってきた。」).
    A line made the bridge select the read-only stream and, in the same click, move to its writable sibling. The sibling's history still
    ended with the previous sentence (its copy of the new one was on its way), Rescan sent that as the line on screen, and the reader
    took the real line that followed for a repeat. A stream's history is the line on screen only while the game has shown nothing since:
    after a live line of this click (EngineBatchMs, one click's texts) it is older than what the reader already has. */
 static DateTime LastLiveSourceAt=DateTime.MinValue;
 /* source.historyAfterLive of the game profile: false = the rule above; left out = the kernel (the history is sent as before) */
 static volatile bool ProfileHistoryAfterLive=true;
 static bool HistoryCurrent(DateTime lastLive,DateTime now){return (now-lastLive).TotalMilliseconds>=EngineBatchMs;}
 static bool ScriptWindowSelfTest(){bool kept=ProfileScriptWindow,stood=EngineScriptStopped;try{ApplyProfile(Json.Deserialize<Dictionary<string,object>>("{\"scriptWindow\":true}"));EngineScriptStopped=true;ApplyProfile(Json.Deserialize<Dictionary<string,object>>("{\"scriptWindow\":true}"));if(!EngineScriptStopped)return false;ApplyProfile(Json.Deserialize<Dictionary<string,object>>("{}"));return !EngineScriptStopped;}finally{ProfileScriptWindow=kept;EngineScriptStopped=stood;}}
 /// <summary>HookBridge --self-test: a stream's history is taken when no live line came in this click, not right after one.</summary>
 static bool HistoryCurrentSelfTest(){DateTime now=DateTime.UtcNow;bool kept=ProfileHistoryAfterLive;try{ApplyProfile(Json.Deserialize<Dictionary<string,object>>("{\"historyAfterLive\":false}"));if(ProfileHistoryAfterLive)return false;ApplyProfile(Json.Deserialize<Dictionary<string,object>>("{}"));if(!ProfileHistoryAfterLive)return false;}finally{ProfileHistoryAfterLive=kept;}return HistoryCurrent(DateTime.MinValue,now)&&HistoryCurrent(now.AddMilliseconds(-EngineBatchMs),now)&&!HistoryCurrent(now.AddMilliseconds(-16),now)&&!HistoryCurrent(now,now);}
 /* 2026-11-15 (user group, 1.4.9, 時計仕掛けのレイライン: the reader stayed on old lines with names glued on, "満琉憂緒鍔姫", while the game showed the next line; log: the backlog was opened, its pages came through the same hook's role-0 context, three of them "left the dialogue-less stream" and that context was remembered). The stream the engine itself marks as the displayed dialogue (role 1) is never left for an unmarked context of the same hook. */static bool EngineDialogueSibling(Candidate cur,Candidate sib){return cur!=null&&sib!=null&&cur.role==1&&sib.role==0&&cur.code!=null&&cur.code==sib.code&&cur.tp.addr==sib.tp.addr;}
 static bool SameHookSibling(Candidate cur,Candidate sib){return cur!=null&&sib!=null&&cur!=sib&&cur.code!=null&&cur.code==sib.code&&cur.tp.addr==sib.tp.addr&&cur.role==sib.role&&sib.role!=2&&sib.role!=3;}
 /* 2026-11-28 (user, アオイトリ（青鸟）: the reader showed the translation of the short line first, then the whole line's). Profile
    source.firstGlyphSiblings (the CMVS engine layer): while the selected stream has a sibling of the same hook not yet classified, a line of its
    first few in which every character is new to it could be a first-glyph echo. It waits up to SiblingHoldMs for the sibling's whole line, which
    takes the selection (FirstGlyphSwitch); the wait ends as soon as the sibling answers, and the line is then handled as usual. No wait when the
    sibling's line came first (the two contexts race, either may be first). One line waits per stream: the next line of that stream first
    handles the waiting one, so lines keep their order */
 sealed class HeldLine{public string code,name,text;public ThreadParam tp;public long probe;public DateTime at;}
 static volatile bool ProfileFirstGlyphSiblings;static readonly object HoldGate=new object();
 const int SiblingHoldMs=60,SiblingHoldLines=8;internal static Action<Action> HoldLater=a=>System.Threading.Tasks.Task.Delay(SiblingHoldMs).ContinueWith(_=>a());
 static HeldLine HoldForSibling(string code,string name,ThreadParam tp,string text,long probe){lock(Gate){Candidate c;if(!ProfileFirstGlyphSiblings||Selected==""||Selected!=tp.Key()||!Candidates.TryGetValue(Selected,out c)||c.firstGlyphs||c.pending!=null||c.lines>=SiblingHoldLines||!AllNewGlyphs(c.firstLine,text))return null;
  bool sibling=false;DateTime now=DateTime.UtcNow;foreach(var kv in Candidates)if(kv.Value!=c&&kv.Value.lines>0&&!kv.Value.firstGlyphs&&!kv.Value.sameLines&&SameHookSibling(c,kv.Value)){/* its line for this one came first (the same line, or the whole line of this one): decided at once in FirstGlyphLine */if(SiblingAnswered(c,kv.Value,text,now))return null;sibling=true;}if(!sibling)return null;
  var h=new HeldLine{code=code,name=name,tp=tp,text=text,probe=probe,at=now};c.pending=h;
  /* the waiting line is the selected stream's line already: no other stream takes the selection because the selected one went quiet (the
     same-hook follow) or gave no dialogue line (E609) while it waits */SelectedTextAt=h.at;SameHookHits.Clear();if(DialogueLike(text)){DialogueRivals.Clear();LastSelectedLine=text;LastSelectedLineAt=h.at;}
  Diagnostic("hold "+c.name+" "+tp.Key()+" up to "+SiblingHoldMs+" ms for its sibling's whole line");return h;}}
 /* under Gate: the sibling's last line, under a second old, is this line of the selected stream c, or its whole line */
 static bool SiblingAnswered(Candidate c,Candidate b,string text,DateTime now){return (now-b.lastAt).TotalSeconds<1&&(b.last==text||FirstGlyphEcho(text,c.firstLine,c.lines+1,b.last));}
 /* handles the line waiting on stream key (only when it is still `only`, if given), at most once */
 static void ReleaseHeld(string key,HeldLine only){lock(HoldGate){HeldLine h;lock(Gate){Candidate c;if(!Candidates.TryGetValue(key,out c)||c.pending==null||only!=null&&c.pending!=only)return;h=c.pending;c.pending=null;}
  try{OutputFrame(h.code,h.name,h.tp,h.text,h.probe,true);}catch(Exception e){Diagnostic("held line failed "+e.Message);}}}
 /* OnOutput: a line of a stream first handles that stream's waiting line; a line of a sibling answers the wait */
 static void OutputInOrder(string code,string name,ThreadParam tp,string text,long probe){if(!ProfileFirstGlyphSiblings){OutputFrame(code,name,tp,text,probe);return;}string key=tp.Key();ReleaseHeld(key,null);OutputFrame(code,name,tp,text,probe);
  var answered=new List<string>();lock(Gate){Candidate from;if(Candidates.TryGetValue(key,out from))foreach(var kv in Candidates)if(kv.Value.pending!=null&&SameHookSibling(kv.Value,from))answered.Add(kv.Key);}foreach(string k in answered)ReleaseHeld(k,null);}
 /* the selected stream's current line: the waiting one, else the last handled; line is its number in the stream */
 static string CurrentLine(Candidate s,out int line,out DateTime at){if(s.pending!=null){line=s.lines+1;at=s.pending.at;return s.pending.text;}line=s.lines;at=s.lastAt;return s.last;}
 /* 2026-11-28 (user, アオイトリ（青鸟）, CMVS: the first selected context sent each line without the characters already on screen before, 19 of 23; the same
    hook's other context sent the whole line 1-10 ms before or after it). Every line a stream sends is noted here when it is handled, before
    anything may leave it out (a label, the window title), so the character table holds every glyph the stream reported. With profile
    source.firstGlyphSiblings, a context of the same hook whose line, within a second of the other's, is exactly the other's line with every
    repeated character left out (FirstGlyphEcho) only reports glyphs drawn for the first time and is marked firstGlyphs; when it is the selected
    one, the whole line's context takes the selection (FirstGlyphSwitch), whichever of the two lines came first. A context marked so is never
    taken by the auto-select, the same-hook follows, E609 or the stream probe (a manual pick, a remembered stream or an engine-specific rule
    still can); a stream the player picked by hand is never left for it. -> the sibling's line to handle again as the selected stream's (its line came first), else null */
 static HeldLine FirstGlyphLine(string code,string name,ThreadParam tp,string text,long probe){if(!ProfileFirstGlyphSiblings)return null;lock(Gate){Candidate c,s;if(!Candidates.TryGetValue(tp.Key(),out c))return null;NoteLine(c,text);c.frame=new HeldLine{code=code,name=name,tp=tp,text=text,probe=probe,at=c.lastAt};NoteSameLines(c);
  if(Selected==""||c.firstGlyphs||!Candidates.TryGetValue(Selected,out s))return null;DateTime now=DateTime.UtcNow;
  if(c==s){Candidate whole=null;string wholeKey=null;foreach(var kv in Candidates){Candidate b=kv.Value;if(!SameHookSibling(s,b)||b.firstGlyphs||b.frame==null||(now-b.lastAt).TotalSeconds>=1)continue;
    /* the sibling's whole line came first */if(whole==null&&FirstGlyphSwitch(s.last,s.firstLine,s.lines,b.last)){whole=b;wholeKey=kv.Key;}
    /* the sibling's first-glyph line came first */else if(FirstGlyphEcho(b.last,b.firstLine,b.lines,s.last)){b.firstGlyphs=true;Diagnostic(b.name+" "+kv.Key+" only sends glyphs drawn for the first time");}}
   if(whole==null||ManualPick)return null;TakeWholeLine(s,whole,wholeKey);return whole.frame;}
  if(!SameHookSibling(s,c))return null;int line;DateTime at;string cur=CurrentLine(s,out line,out at);if((now-at).TotalSeconds>=1)return null;
  if(FirstGlyphEcho(c.last,c.firstLine,c.lines,cur)){c.firstGlyphs=true;Diagnostic(c.name+" "+tp.Key()+" only sends glyphs drawn for the first time");}
  else if(!ManualPick&&FirstGlyphSwitch(cur,s.firstLine,line,c.last))TakeWholeLine(s,c,tp.Key());
  return null;}}
 /* under Gate: the selected first-glyph context `was` gives the selection to its whole-line sibling, which takes over what it was verified as */
 static void TakeWholeLine(Candidate was,Candidate c,string key){was.firstGlyphs=true;c.embed=was.embed;c.hideOnly=was.hideOnly;c.sourceHide=was.sourceHide;c.gdiProbe=was.gdiProbe;c.glyphHide=was.glyphHide;FromMemory=false;MemorySaved=false;Diagnostic("prefer "+c.name+" "+key+": "+Selected+" only sends glyphs drawn for the first time");Select(key);}
 /* every character of text is new to the stream and none repeats: what a first-glyph context sends */
 internal static bool AllNewGlyphs(Dictionary<char,int> firstLine,string text){if(text==null||text.Length<2)return false;var seen=new HashSet<char>();foreach(char ch in text)if(firstLine.ContainsKey(ch)||!seen.Add(ch))return false;return true;}
 /* under Gate, once for every line a candidate sends while profile source.firstGlyphSiblings is on (FirstGlyphLine) */static void NoteLine(Candidate c,string text){c.lines++;foreach(char ch in text)if(!c.firstLine.ContainsKey(ch))c.firstLine[ch]=c.lines;c.last=text;c.lastAt=DateTime.UtcNow;}
 /* text, line `line` of a stream, has a character a first-glyph context leaves out: one sent on an earlier line, or a repeat */
 internal static bool OldGlyphs(Dictionary<char,int> firstLine,int line,string text){var seen=new HashSet<char>();foreach(char ch in text??""){int f;if(firstLine.TryGetValue(ch,out f)&&f<line||!seen.Add(ch))return true;}return false;}
 /* under Gate after NoteLine(c): a sibling and the selected stream sending the same line within a second, when that line has characters a
    first-glyph context would have left out, are two whole-line contexts: the selected stream's lines no longer wait for that sibling */
 static void NoteSameLines(Candidate c){Candidate s;if(c==null||Selected==""||!Candidates.TryGetValue(Selected,out s))return;DateTime now=DateTime.UtcNow;
  if(c!=s){if(!c.sameLines&&SameHookSibling(s,c)&&c.last==s.last&&(now-s.lastAt).TotalSeconds<1&&OldGlyphs(s.firstLine,s.lines,s.last)){c.sameLines=true;Diagnostic(c.name+" "+c.tp.Key()+" sends the selected stream's lines unchanged");}return;}
  foreach(var kv in Candidates){Candidate b=kv.Value;if(!b.sameLines&&SameHookSibling(s,b)&&b.last==s.last&&(now-b.lastAt).TotalSeconds<1&&OldGlyphs(s.firstLine,s.lines,s.last)){b.sameLines=true;Diagnostic(b.name+" "+kv.Key+" sends the selected stream's lines unchanged");}}}
 /* shorter is line `line` of a stream; true when it is longer with each character already sent by that stream on an earlier line, or earlier in longer, left out, and at least one left out for an earlier line (a glyph cache lasts across lines; a doubled line does not) */
 internal static bool FirstGlyphEcho(string shorter,Dictionary<char,int> firstLine,int line,string longer){if(String.IsNullOrEmpty(shorter)||shorter.Length<2||longer==null||longer.Length<=shorter.Length||longer.Length>600)return false;var kept=new System.Text.StringBuilder();var seen=new HashSet<char>();bool earlier=false;foreach(char ch in longer){int f;if(firstLine.TryGetValue(ch,out f)&&f<line){earlier=true;continue;}if(!seen.Add(ch))continue;kept.Append(ch);}return earlier&&kept.ToString()==shorter;}
 /* the selected stream (shorter, line `line`) only sends first-drawn glyphs and its sibling has the whole line: FirstGlyphEcho, and shorter is
    not one piece of longer. A first-glyph context leaves characters out from inside the line; a sibling that adds text around it (a name
    glued on, 満琉「えへ」, or the page so far, ある日のこと。「えへ」) is not the whole line of it and never takes the selection */
 internal static bool FirstGlyphSwitch(string shorter,Dictionary<char,int> firstLine,int line,string longer){return FirstGlyphEcho(shorter,firstLine,line,longer)&&longer.IndexOf(shorter,StringComparison.Ordinal)<0;}
 /* one short spoken line in 「」 or 『』 with kana in it (a first line like 『ねえ』 has too few characters for the auto-select) */
 internal static bool QuotedLine(string text){string t=(text??"").Trim();if(t.Length<3||t.Length>42||t.IndexOf('\n')>=0)return false;bool pair=t[0]=='「'&&t[t.Length-1]=='」'||t[0]=='『'&&t[t.Length-1]=='』';return pair&&System.Text.RegularExpressions.Regex.IsMatch(t.Substring(1,t.Length-2),"[぀-ヿ]");}
 internal static bool FirstGlyphSelfTest(){var first=new Dictionary<char,int>();int lines=0;string[] whole={"『ねこ』","『あいうあえ、ねこかな』","『あいう、きく』"},glyphs={"『ねこ』","あいうえ、かな","きく"};
  for(int i=0;i<whole.Length;i++){if(i>0&&!FirstGlyphEcho(glyphs[i],first,lines+1,whole[i]))return false;lines++;foreach(char ch in glyphs[i])if(!first.ContainsKey(ch))first[ch]=lines;}
  /* the line itself, a different line, a name glued on, and a stream that never left anything out are not echoes */
  if(FirstGlyphEcho("『ねこ』",new Dictionary<char,int>(),1,"『ねこ』")||FirstGlyphEcho("あいう",new Dictionary<char,int>(),1,"『かきく』")||FirstGlyphEcho("あいう",new Dictionary<char,int>(),1,"たろう「あいう」")||FirstGlyphEcho("はい",new Dictionary<char,int>(),1,"はいはい"))return false;
  if(!QuotedLine("『ねえ』")||!QuotedLine(" 「はい」 ")||QuotedLine("はい")||QuotedLine("「」")||QuotedLine("「OK」")||QuotedLine("「はい」です")||QuotedLine("『はい」"))return false;
  /* the two live pairs (アオイトリ): the selected stream's line leaves the quotes, the second て and の out from inside the sibling's whole line and
     hands the selection over; the sibling's 抱い is one piece of the selected whole line, an echo that marks the sibling but never a switch */
  var q=new Dictionary<char,int>{{'『',1},{'』',1}};if(!FirstGlyphSwitch("どうしてあの時、私を助けくれなかった？",q,2,"『どうしてあの時、私を助けてくれなかったの？』"))return false;
  var r=new Dictionary<char,int>();foreach(char ch in "『どうして、私をくれなかったの？』")r[ch]=1;if(!FirstGlyphEcho("抱い",r,2,"『どうして、私を抱いてくれなかったの？』")||FirstGlyphSwitch("抱い",r,2,"『どうして、私を抱いてくれなかったの？』"))return false;
  /* a name glued on, or the page so far, leaves the line whole inside it: an echo by its characters, never a switch */
  foreach(string before in new[]{"満琉は笑った。","ある日のこと。"}){var f=new Dictionary<char,int>();foreach(char ch in before)f[ch]=1;string longer=before=="満琉は笑った。"?"満琉「えへ」":"ある日のこと。「えへ」";if(!FirstGlyphEcho("「えへ」",f,2,longer)||FirstGlyphSwitch("「えへ」",f,2,longer))return false;
   if(OldGlyphs(f,2,"「えへ」")||!OldGlyphs(f,2,before.Substring(0,2))||OldGlyphs(f,1,before))return false;}
  if(!OldGlyphs(new Dictionary<char,int>(),1,"はいはい"))return false;
  return true;}
 /* --self-test: two contexts of one CMVS hook with profile source.firstGlyphSiblings, and what the bridge emits to MeguLit (hookSource SRC,
    hookAuxText AUX). The short quoted first line selects a stream; a selected context that only sends the glyphs drawn for the first time
    gives the selection to the context with the whole line within the same line, and its fragments never become a source line */
 static bool CmvsFirstGlyphFlowSelfTest(){string saved=SessionFileFor;SessionFileFor=Path.GetTempFileName();
  var settings=_Luna_Settings;var settingsEx=_Luna_SettingsEx;var useEmbed=_Luna_UseEmbed;var embedCallback=_Luna_EmbedCallback;var history=_Luna_QueryThreadHistory;var insert=_Luna_InsertHookCode;
  _Luna_Settings=(delay,codepage,buffer,hist,pcHooks)=>{};_Luna_SettingsEx=(pid,wait,charset,setCharset,font,display,skip,clear,setSize,size,veh,unitydir)=>{};_Luna_UseEmbed=(t,use)=>{};_Luna_EmbedCallback=(t,text,trans)=>{};_Luna_QueryThreadHistory=(t,latest,callback)=>{};_Luna_InsertHookCode=(pid,c)=>{};
  var held=new List<Action>();var hold=HoldLater;HoldLater=x=>held.Add(x);var outSaved=OutTarget;var cap=new SelfTestOutput();
  const string code="HA8:-14@550C0:fixture.exe";ThreadParam a=default(ThreadParam),b=default(ThreadParam);ulong n=0,bctx2=0x1af9bc;string stage="";
  Func<string> drain=()=>{DrainOutput();var got=new List<string>();lock(OutputGate){foreach(string raw in cap.ToString().Split('\n')){string line=raw.Trim();if(line=="")continue;Dictionary<string,object> d=null;try{d=Json.Deserialize<Dictionary<string,object>>(line);}catch{}object ty,tx;if(d==null||!d.TryGetValue("type",out ty)||!d.TryGetValue("text",out tx))continue;if((ty as string)=="hookSource")got.Add("SRC "+tx);else if((ty as string)=="hookAuxText")got.Add("AUX "+tx);}cap.GetStringBuilder().Clear();}return String.Join(" ; ",got.ToArray());};
  Func<string,string,bool> emitted=(step,want)=>{string got=drain();if(got==want)return true;Console.Error.WriteLine("FAIL CMVS first-glyph siblings ("+stage+", "+step+"): emitted ["+got+"], expected ["+want+"]");return false;};
  Func<string,string,int,bool> state=(step,want,holds)=>{if(Selected==want&&held.Count==holds)return true;Console.Error.WriteLine("FAIL CMVS first-glyph siblings ("+stage+", "+step+"): selected "+Selected+" held "+held.Count+", expected "+want+" held "+holds);return false;};
  Action<string,bool> reset=(name,on)=>{stage=name;ApplyProfile(on?new Dictionary<string,object>{{"firstGlyphSiblings",true}}:new Dictionary<string,object>());lock(Gate){Candidates.Clear();DialogueRivals.Clear();SameHookHits.Clear();SameHookSeen.Clear();OtherLines.Clear();}lock(CleanLines){CleanLines.Clear();CleanStreamOf.Clear();}
   EmbedBatch.Clear();SourceFrames.Clear();Selected="";SelectedTextAt=DateTime.MinValue;LastSelectedLine="";LastSelectedLineAt=DateTime.MinValue;RememberedCode="";ManualPick=false;FromMemory=false;ReceivedText=false;SelectedUnreadableRun=0;SelectedReadableRun=0;LastSourceAt=DateTime.UtcNow;LastLiveSourceAt=DateTime.MinValue;Interlocked.Exchange(ref StreamProbe,0);StreamProbePending=false;held.Clear();
   n+=2;a=new ThreadParam{processId=Pid,addr=0x4550c0,ctx=0x55700+n,ctx2=0x1afd3c};b=new ThreadParam{processId=Pid,addr=0x4550c0,ctx=0x55800+n,ctx2=bctx2};OnCreate(code,"CMVS",a,false);OnCreate(code,"CMVS",b,false);drain();};
  Action<ThreadParam,string> say=(tp,s)=>OnOutput(code,"CMVS",tp,s);
  /* two seconds pass: every line so far is older than the pairing window */
  Action pause=()=>{lock(Gate){foreach(var x in Candidates.Values){if(x.lastAt>DateTime.MinValue.AddDays(1))x.lastAt=x.lastAt.AddSeconds(-2);if(x.pending!=null)x.pending.at=x.pending.at.AddSeconds(-2);}}};
  /* the live flow up to the switch: a is the first-glyph context, b the whole line's */
  Func<bool> aoitori=()=>{say(a,"『ねこ』");say(b,"『ねこ』");if(!emitted("first line","SRC 『ねこ』 ; AUX 『ねこ』")||!state("short quoted first line",a.Key(),0))return false;
   say(a,"あいうえ、かな");if(!emitted("fragment waits","")||!state("all-new line waits for the sibling",a.Key(),1))return false;
   say(b,"『あいうあえ、ねこかな』");if(!emitted("whole line","SRC 『あいうあえ、ねこかな』 ; AUX あいうえ、かな")||!state("whole line takes the selection",b.Key(),1))return false;
   held[0]();return emitted("the wait ends after the answer","")&&state("after the wait",b.Key(),1);};
  try{lock(Gate){Candidates.Clear();}Pid=42;Selected="";SelectGen=0;Enabled=true;HookTarget.SetSourceLanguage("ja");HookTarget.ExePath=Path.Combine(Path.GetTempPath(),"fixture.exe");DrainOutput();OutTarget=cap;
   reset("アオイトリ flow",true);if(!aoitori())return false;
   say(a,"きくけこさしすせ");say(b,"『きくけこさしすせ、あいう』");if(!emitted("next line","AUX きくけこさしすせ ; SRC 『きくけこさしすせ、あいう』")||!state("next line",b.Key(),1))return false;
   /* the live order (アオイトリ 14:54:26-14:54:59Z): the first-glyph context wins the identical first line, then the sibling's whole line
      comes 2.5 ms before the fragment, then the other way round; from line 2 on only whole lines are sources, nothing waits for a timer */
   reset("live order",true);say(a,"『ねえ』");say(b,"『ねえ』");if(!emitted("first line","SRC 『ねえ』 ; AUX 『ねえ』")||!state("first-glyph context selected",a.Key(),0))return false;
   say(b,"『どうしてあの時、私を助けてくれなかったの？』");Thread.Sleep(3);say(a,"どうしてあの時、私を助けくれなかった？");
   if(!emitted("sibling first","AUX 『どうしてあの時、私を助けてくれなかったの？』 ; SRC 『どうしてあの時、私を助けてくれなかったの？』 ; AUX どうしてあの時、私を助けくれなかった？")||!state("whole line taken at once",b.Key(),0))return false;
   say(a,"抱い");Thread.Sleep(1);say(b,"『どうして、私を抱いてくれなかったの？』");say(b,"『どうして、私を見捨てたの？』");Thread.Sleep(1);say(a,"見捨");say(a,"わけじゃない。");say(b,"見捨てたわけじゃない。");
   {string got=drain();if(got!="AUX 抱い ; SRC 『どうして、私を抱いてくれなかったの？』 ; SRC 『どうして、私を見捨てたの？』 ; AUX 見捨 ; AUX わけじゃない。 ; SRC 見捨てたわけじゃない。"){Console.Error.WriteLine("FAIL CMVS first-glyph siblings (live order, later lines): emitted ["+got+"]");return false;}}if(!state("later lines",b.Key(),0))return false;
   /* a fragment the reader never shows (a label, 見捨) still counts for the character table: the next line's fragment is matched with it */
   reset("label fragment",true);say(a,"『ねえ』");say(b,"『ねえ』");drain();say(a,"見捨");say(b,"『どうして、私を見捨てたの？』");
   if(!emitted("label line","AUX 『どうして、私を見捨てたの？』")||!state("a piece of the line: no switch",a.Key(),1))return false;
   say(a,"てたわけ、ない。");say(b,"見捨てたわけ、見捨てない。");if(!emitted("next line","SRC 見捨てたわけ、見捨てない。 ; AUX てたわけ、ない。")||!state("switch on the next line",b.Key(),2))return false;
   /* profile off: the kernel rule, every line at once on the stream first selected */
   reset("profile off",false);say(a,"『ねこ』");say(b,"『ねこ』");say(a,"あいうえ、かな");say(b,"『あいうあえ、ねこかな』");say(a,"きくけこさしすせ");say(b,"『きくけこさしすせ、あいう』");
   if(!emitted("lines","SRC あいうえ、かな ; AUX 『あいうあえ、ねこかな』 ; SRC きくけこさしすせ ; AUX 『きくけこさしすせ、あいう』")||!state("no wait, no switch",a.Key(),0))return false;
   /* the short quoted first line selects only with the key on; off, the first line with four kana or kanji does (the kernel rule) */
   reset("quoted first line, off",false);say(a,"「はい」");say(b,"これは長い台詞です");if(!emitted("lines","SRC これは長い台詞です")||!state("kernel auto-select",b.Key(),0))return false;
   reset("quoted first line, on",true);say(a,"「はい」");say(b,"これは長い台詞です");if(!emitted("lines","SRC 「はい」 ; AUX これは長い台詞です")||!state("quoted line selects",a.Key(),0))return false;
   /* the key turned off during a session: no more waiting on what was noted before */
   reset("key turned off",true);say(a,"『ねこ』");say(b,"『ねこ』");drain();ApplyProfile(new Dictionary<string,object>());say(a,"あいうえ、かな");say(b,"『あいうあえ、ねこかな』");
   if(!emitted("lines","SRC あいうえ、かな ; AUX 『あいうあえ、ねこかな』")||!state("no wait, no switch",a.Key(),0))return false;
   /* profile off: a context that echoes the selected whole line is not marked, so E609 still takes it for a remembered code after a pause */
   reset("profile off, echo",false);say(b,"『ねこ』");say(a,"『ねこ』");say(b,"『あいうあえ、ねこかな』");say(a,"あいうえ、かな");RememberedCode=code;LastSelectedLineAt=DateTime.UtcNow.AddSeconds(-4);say(a,"さしすせそたちつてと");
   if(!emitted("lines","SRC 『あいうあえ、ねこかな』 ; AUX あいうえ、かな ; SRC さしすせそたちつてと")||!state("E609 as before",a.Key(),0))return false;
   /* only a stream's first lines wait: from its eighth line on, an all-new line is handled at once */
   reset("first lines only",true);say(a,"「はい」");say(b,"「はい」");foreach(string k in new[]{"一","二","三","四","五","六","七"})say(a,"「はい、"+k+"」");say(a,"みるくちゃん");
   if(!emitted("lines","SRC 「はい」 ; AUX 「はい」 ; SRC 「はい、一」 ; SRC 「はい、二」 ; SRC 「はい、三」 ; SRC 「はい、四」 ; SRC 「はい、五」 ; SRC 「はい、六」 ; SRC 「はい、七」 ; SRC みるくちゃん")||!state("no wait",a.Key(),0))return false;
   /* a switch after the first lines (nothing waited): the context left is marked at the switch, so E609 does not take it back */
   reset("late switch",true);say(a,"『ねこ』");say(b,"『ねこ』");foreach(string k in new[]{"一","二","三","四","五","六","七"})say(a,"『ほ"+k+"』");drain();say(a,"あいうえ、かな");say(b,"『あいうあえ、ねこかな』");
   RememberedCode=code;LastSelectedLineAt=DateTime.UtcNow.AddSeconds(-4);say(a,"さしすせそたちつてと");say(b,"『さしすせそたちつてと、あい』");
   if(!emitted("lines","SRC あいうえ、かな ; SRC 『あいうあえ、ねこかな』 ; AUX さしすせそたちつてと ; SRC 『さしすせそたちつてと、あい』")||!state("whole line stays",b.Key(),0))return false;
   /* the whole-line context selected first: the echo marks its sibling and nothing waits afterwards */
   reset("whole line first",true);say(b,"『ねこ』");say(a,"『ねこ』");say(b,"『あいうあえ、ねこかな』");say(a,"あいうえ、かな");say(b,"さしすせ");
   if(!emitted("lines","SRC 『ねこ』 ; AUX 『ねこ』 ; SRC 『あいうあえ、ねこかな』 ; AUX あいうえ、かな ; SRC さしすせ")||!state("no wait once the echo is known",b.Key(),0))return false;
   /* the whole-line context selected, the echo first: marked when the whole line comes */
   reset("whole line first, echo first",true);say(b,"『ねこ』");say(a,"『ねこ』");say(a,"あいうえ、かな");say(b,"『あいうあえ、ねこかな』");say(b,"さしすせ");
   if(!emitted("lines","SRC 『ねこ』 ; AUX 『ねこ』 ; AUX あいうえ、かな ; SRC 『あいうあえ、ねこかな』 ; SRC さしすせ")||!state("no wait once the echo is known",b.Key(),0))return false;
   RememberedCode=code;LastSelectedLineAt=DateTime.UtcNow.AddSeconds(-4);say(a,"たちつてとなにぬねの");say(b,"『たちつてと、なにぬねの』");
   if(!emitted("E609","AUX たちつてとなにぬねの ; SRC 『たちつてと、なにぬねの』")||!state("the echo is not taken by E609",b.Key(),0))return false;
   /* no sibling line within the wait: the held line is handled once, on its own stream */
   reset("no answer",true);say(a,"『ねこ』");say(b,"『ねこ』");say(a,"あいうえ");if(!state("held",a.Key(),1))return false;held[0]();
   if(!emitted("lines","SRC 『ねこ』 ; AUX 『ねこ』 ; SRC あいうえ"))return false;lock(Gate){if(Candidates[a.Key()].lines!=2||Candidates[a.Key()].last!="あいうえ")return state("held line noted once",a.Key(),-1);}
   /* a sibling that glues the speaker's name on, or holds the page so far, keeps the line whole inside its own: no switch */
   foreach(string page in new[]{"満琉","ある日のこと。"}){bool named=page=="満琉";reset(named?"name glued on":"page so far",true);string first=named?"満琉は笑った。":"ある日のこと。";
    say(a,first);say(b,first);say(a,"「えへ」");/* read at the pace of a player, at the start of a session */lock(Gate){SameHookSeen[b.Key()]=DateTime.UtcNow.AddSeconds(-1);}say(b,named?"満琉「えへ」":first+"「えへ」");say(a,"「うん、そうだね」");say(b,named?"満琉「うん、そうだね」":first+"「えへ」「うん、そうだね」");
    if(!emitted("lines","SRC "+first+" ; AUX "+first+" ; AUX "+(named?"満琉「えへ」":first+"「えへ」")+" ; SRC 「えへ」 ; SRC 「うん、そうだね」 ; AUX "+(named?"満琉「うん、そうだね」":first+"「えへ」「うん、そうだね」"))||!state("the clean stream stays",a.Key(),1))return false;}
   /* a second line of the stream while one waits: the waiting one goes first, its timer then does nothing */
   reset("two lines in a row",true);say(a,"「はい、そうです」");say(b,"「はい、そうです」");say(a,"みるく");say(a,"「おはよう、ございます」");
   if(!emitted("lines","SRC 「はい、そうです」 ; AUX 「はい、そうです」 ; SRC みるく ; SRC 「おはよう、ございます」")||!state("one wait",a.Key(),1))return false;held[0]();if(!emitted("stale timer",""))return false;
   say(a,"ねこ");say(a,"とり");if(!emitted("two waits","SRC ねこ")||!state("second wait",a.Key(),3))return false;held[1]();if(!emitted("first timer","")) return false;held[2]();if(!emitted("second timer","SRC とり"))return false;
   /* a sibling sending the same line with characters a first-glyph context leaves out is a second whole-line context: no more waiting */
   reset("identical sibling",true);say(a,"「はい、そうです」");say(b,"「はい、そうです」");say(a,"「はい、そうですね」");say(b,"「はい、そうですね」");say(a,"みるくちゃん");
   if(!emitted("lines","SRC 「はい、そうです」 ; AUX 「はい、そうです」 ; SRC 「はい、そうですね」 ; AUX 「はい、そうですね」 ; SRC みるくちゃん")||!state("no wait",a.Key(),0))return false;
   /* E609 while a line waits: the waiting line is the selected stream's dialogue line, a remembered-code sibling does not take over */
   reset("E609 during a wait",true);RememberedCode=code;say(a,"「はい、そうです」");say(b,"「はい、そうです」");LastSelectedLineAt=DateTime.UtcNow.AddSeconds(-4);say(a,"ねえ聞くの？君ちゃん");say(b,"満琉ねえ聞くの？君ちゃん");
   if(!emitted("lines","SRC 「はい、そうです」 ; AUX 「はい、そうです」 ; AUX 満琉ねえ聞くの？君ちゃん ; SRC ねえ聞くの？君ちゃん")||!state("no steal",a.Key(),1))return false;
   /* the first-glyph context is never taken by E609 (a remembered code, a reading pause) or the stream probe */
   reset("E609 after the switch",true);if(!aoitori())return false;RememberedCode=code;LastSelectedLineAt=DateTime.UtcNow.AddSeconds(-4);say(a,"さしすせそたちつてと");say(b,"『さしすせそたちつてと、あい』");
   if(!emitted("lines","AUX さしすせそたちつてと ; SRC 『さしすせそたちつてと、あい』")||!state("whole line stays",b.Key(),1))return false;
   reset("stream probe after the switch",true);if(!aoitori())return false;ProbeStreams(Interlocked.Read(ref StreamProbe)+1);drain();say(a,"さしすせそたちつてと");say(b,"『さしすせそたちつてと、あい』");
   if(!emitted("lines","SRC 『さしすせそたちつてと、あい』")||!state("probe takes the whole line",b.Key(),1))return false;
   /* identical contexts, the sibling's line first: answered already, nothing waits */
   reset("identical sibling first",true);say(a,"「はい、そうです」");say(b,"「はい、そうです」");say(b,"みるくちゃん");say(a,"みるくちゃん");
   if(!emitted("lines","SRC 「はい、そうです」 ; AUX 「はい、そうです」 ; AUX みるくちゃん ; SRC みるくちゃん")||!state("no wait",a.Key(),0))return false;
   /* nothing to wait for: no line from the sibling yet, or a line with a repeat a first-glyph context never sends */
   reset("no sibling line yet",true);say(a,"『ねこ』");say(a,"あいうえ");if(!emitted("lines","SRC 『ねこ』 ; SRC あいうえ")||!state("no wait",a.Key(),0))return false;
   reset("repeat in the line",true);say(a,"『ねこ』");say(b,"『ねこ』");say(a,"みみずく");if(!emitted("lines","SRC 『ねこ』 ; AUX 『ねこ』 ; SRC みみずく")||!state("no wait",a.Key(),0))return false;
   /* a stream the player picked is never left for its sibling */
   reset("manual pick",true);say(a,"『ねこ』");say(b,"『ねこ』");ManualPick=true;drain();say(a,"あいうえ、かな");say(b,"『あいうあえ、ねこかな』");
   if(!emitted("fragment first","AUX 『あいうあえ、ねこかな』 ; SRC あいうえ、かな")||!state("kept",a.Key(),1))return false;
   say(b,"『きくけこ、さしすせ』");say(a,"きくけこさしすせ");if(!emitted("sibling first","AUX 『きくけこ、さしすせ』 ; SRC きくけこさしすせ")||!state("kept",a.Key(),1))return false;
   /* the whole line's context takes over what the first-glyph context was verified as (write-back, hide only, GDI probe, glyph hide) */
   reset("verified as",true);say(a,"『ねこ』");say(b,"『ねこ』");lock(Gate){var x=Candidates[a.Key()];x.embed=x.hideOnly=x.gdiProbe=x.glyphHide=true;}say(b,"『あいうあえ、ねこかな』");say(a,"あいうえ、かな");
   lock(Gate){var y=Candidates[b.Key()];if(Selected!=b.Key()||!y.embed||!y.hideOnly||!y.gdiProbe||!y.glyphHide){Console.Error.WriteLine("FAIL CMVS first-glyph siblings (verified as): selected "+Selected+" embed="+y.embed+" hideOnly="+y.hideOnly+" gdiProbe="+y.gdiProbe+" glyphHide="+y.glyphHide);return false;}}
   /* the first-glyph context is never followed when the whole line's context is quiet (8 s), never auto-selected after unreadable lines,
      and never followed as a new context of the hook (#115, same ctx2) */
   reset("quiet follow",true);if(!aoitori())return false;SelectedTextAt=DateTime.MinValue;foreach(string s in new[]{"さしすせそたちつてと","なにぬねのはひふへほ"}){lock(Gate){SameHookSeen[a.Key()]=DateTime.UtcNow.AddSeconds(-1);}say(a,s);}
   if(!emitted("lines","AUX さしすせそたちつてと ; AUX なにぬねのはひふへほ")||!state("not followed",b.Key(),1))return false;
   reset("unreadable run",true);if(!aoitori())return false;SelectedUnreadableRun=2;SelectedReadableRun=0;say(a,"さしすせそたちつてと");
   if(!emitted("lines","AUX さしすせそたちつてと")||!state("not auto-selected",b.Key(),1))return false;
   bctx2=0x1afd3c;reset("new context, same ctx2",true);bctx2=0x1af9bc;if(!aoitori())return false;LastSourceAt=DateTime.UtcNow.AddSeconds(-4);say(a,"さしすせそたちつてと");
   if(!emitted("lines","AUX さしすせそたちつてと")||!state("not followed",b.Key(),1))return false;
   /* lines pair only within a second: an old line of the other context is never this line's partner */
   reset("old whole line",true);say(a,"『ねこ』");say(b,"『ねこ』");pause();say(b,"『あいうあえ、ねこかな』");pause();say(a,"あいうえ、かな");
   if(!emitted("fragment waits","SRC 『ねこ』 ; AUX 『ねこ』 ; AUX 『あいうあえ、ねこかな』")||!state("waits",a.Key(),1))return false;held[0]();if(!emitted("timer","SRC あいうえ、かな")||!state("no switch",a.Key(),1))return false;
   reset("old fragment",true);say(a,"『ねこ』");say(b,"『ねこ』");foreach(string k in new[]{"一","二","三","四","五","六","七"})say(a,"『ほ"+k+"』");drain();say(a,"あいうえ、かな");pause();say(b,"『あいうあえ、ねこかな』");
   if(!emitted("lines","SRC あいうえ、かな ; AUX 『あいうあえ、ねこかな』")||!state("no switch",a.Key(),0))return false;
   reset("old echo",true);say(b,"『ねこ』");say(a,"『ねこ』");say(a,"あいうえ、かな");pause();say(b,"『あいうあえ、ねこかな』");say(b,"さしすせ");
   if(!emitted("lines","SRC 『ねこ』 ; AUX 『ねこ』 ; AUX あいうえ、かな ; SRC 『あいうあえ、ねこかな』")||!state("not marked: the next line waits",b.Key(),1))return false;
   return true;}
  finally{HoldLater=hold;ApplyProfile(new Dictionary<string,object>());DrainOutput();OutTarget=outSaved;lock(Gate){Candidates.Clear();DialogueRivals.Clear();}Selected="";RememberedCode="";LastSelectedLine="";LastSelectedLineAt=DateTime.MinValue;Interlocked.Exchange(ref StreamProbe,0);StreamProbePending=false;Enabled=false;try{File.Delete(SessionFileFor);}catch{}SessionFileFor=saved;_Luna_Settings=settings;_Luna_SettingsEx=settingsEx;_Luna_UseEmbed=useEmbed;_Luna_EmbedCallback=embedCallback;_Luna_QueryThreadHistory=history;_Luna_InsertHookCode=insert;}}
 static bool SameHookNewContext(Candidate cur,Candidate sib){return cur!=null&&sib!=null&&cur.code!=null&&cur.code==sib.code&&cur.tp.addr==sib.tp.addr&&cur.tp.ctx2==sib.tp.ctx2&&cur.tp.ctx!=sib.tp.ctx&&cur.embed==sib.embed&&cur.role==sib.role&&sib.role!=2&&sib.role!=3;}
 static readonly List<KeyValuePair<DateTime,string>> CleanLines=new List<KeyValuePair<DateTime,string>>();static readonly Dictionary<string,string> CleanStreamOf=new Dictionary<string,string>();
 static void RememberClean(string key,string text){lock(CleanLines){CleanLines.Add(new KeyValuePair<DateTime,string>(DateTime.UtcNow,text));CleanStreamOf[text]=key;if(CleanLines.Count>24)CleanLines.RemoveAt(0);}}
 /* the clean line this text interleaves: all its characters are the line's, nearly every character of the line (4 in 5; the last frame may be cut) is in it, and it is at least half as long again */
 /* 2026-11-27 (ファタモルガーナの館 prologue: KiriKiri2 sent 「私」「を呼ぶ声が」「……届いた」 as pieces 0.1 s apart, KiriKiri1 interleaved the whole
    line 「を私呼ぶ私を声呼がぶ私を…」) the clean line may also be up to PIECES pieces one stream sent in a row, each within 1.5 s of the last */
 const int PIECES=4;
 internal static string InterleavedTwin(string key,string text){lock(CleanLines){string best=null;var cutoff=DateTime.UtcNow.AddSeconds(-2.5);
  for(int i=0;i<CleanLines.Count;i++){var e=CleanLines[i];if(e.Key<cutoff)continue;string from;if(!CleanStreamOf.TryGetValue(e.Value,out from)||from==key)continue;
   string c="";var last=e.Key;int n=0;for(int j=i;j<CleanLines.Count&&n<PIECES;j++){var p=CleanLines[j];string pk;if(!CleanStreamOf.TryGetValue(p.Value,out pk)||pk!=from)continue;if((p.Key-last).TotalSeconds>1.5)break;last=p.Key;n++;c+=p.Value;
    if(Interleaves(text,c)&&(n==1||Covers(text,c))&&(best==null||c.Length>best.Length))best=c;}}
  return best;}}
 /* 2026-11-27 (ファタモルガーナの館 prologue, cold run: 「深い絶望を抱き……」 from KiriKiri2, then 「深い深絶望深いを絶抱望い深をき深絶…」 from the
    selected KiriKiri1 reached the reader): a clean line was remembered only when DialogueLike (8 kana / kanji), so a short clean line
    never cleaned its interleaved twin (「……けれど……」 has 3). Any clean text with a kana or kanji is remembered now, a piece 「私」 too (a
    line still needs 4 characters before it cleans anything: Interleaves) */
 static bool CleanCandidate(string text){return text!=null&&text.Length<=600&&System.Text.RegularExpressions.Regex.IsMatch(text,"[぀-ヿ一-鿿]");}
 /* the clean line a per-glyph frame interleaves, or the text itself (remembered as a clean line when it looks like one) */
 internal static string CleanOrRemember(string key,string text){string clean=InterleavedTwin(key,text);if(clean!=null)return clean;if(CleanCandidate(text))RememberClean(key,text);return text;}
 public static bool InterleaveSelfTest(){lock(CleanLines){CleanLines.Clear();CleanStreamOf.Clear();}
  /* the prologue line: 7 kana / kanji, clean on KiriKiri2, interleaved on KiriKiri1 */
  if(CleanOrRemember("kk2","深い絶望を抱き……")!="深い絶望を抱き……")return false;
  if(CleanOrRemember("kk1","深い深絶望深いを絶抱望い深をき深絶…い望抱を…絶き望…抱を…き望…抱を…き…抱…き……")!="深い絶望を抱き……")return false;
  if(CleanOrRemember("kk2","……けれど……")!="……けれど……")return false;
  if(CleanOrRemember("kk1","………けれ……どけ…れ…………どけ…れ…どけ……れ…どけ……れど……")!="……けれど……")return false;
  /* a line sent in pieces by one stream (a piece of another stream between them is passed over) */
  CleanOrRemember("kk2","私");CleanOrRemember("kk2","を呼ぶ声が");CleanOrRemember("dt","を呼ぶ");CleanOrRemember("kk2","……届いた");
  if(CleanOrRemember("kk1","を私呼ぶ私を声呼がぶ私を…私声呼が…をぶ届呼声…いぶが…た声届…")!="私を呼ぶ声が……届いた")return false;
  /* a dialogue-length line, as before */
  if(CleanOrRemember("kk2","その瞬間、私は死体を見下ろしていた。")!="その瞬間、私は死体を見下ろしていた。")return false;
  if(CleanOrRemember("kk1","そその瞬の瞬間間、、私は私は死体を死体を見下ろ見下ろしていたしていた。。")!="その瞬間、私は死体を見下ろしていた。")return false;
  /* a line of the same stream, or one that is not made of the clean line's characters, stays as it is */
  if(CleanOrRemember("kk2","深い深絶望深いを絶抱望い深をき深絶…い望抱を…絶き望")!="深い深絶望深いを絶抱望い深をき深絶…い望抱を…絶き望")return false;
  if(CleanOrRemember("kk1","別の台詞がここに来る。")!="別の台詞がここに来る。")return false;
  /* three characters are too few to stand for a line */
  lock(CleanLines){CleanLines.Clear();CleanStreamOf.Clear();}CleanOrRemember("kk2","そう。");if(CleanOrRemember("kk1","そそううそう。。")!="そそううそう。。")return false;
  lock(CleanLines){CleanLines.Clear();CleanStreamOf.Clear();}return true;}
  /* a line made of pieces: every character of it is in the frame (an unrelated earlier piece must not ride along) */
 internal static bool Covers(string text,string clean){var seen=new HashSet<char>(text);foreach(char ch in clean)if(ch!='　'&&ch!=' '&&!seen.Contains(ch))return false;return true;}
 internal static bool Interleaves(string text,string clean){if(text==null||clean==null)return false;string t=text.Replace("　","").Replace(" ","").Trim(),c=clean.Replace("　","").Replace(" ","").Trim();if(c.Length<4||t.Length<c.Length*3/2)return false;var set=new HashSet<char>(c);foreach(char ch in t)if(!set.Contains(ch))return false;var seen=new HashSet<char>(t);int hit=0;foreach(char ch in set)if(seen.Contains(ch))hit++;return hit*5>=set.Count*4;}
 /* #696 review: a stream left behind takes its line state along. Its twins are marked dirty for the embed reconciler and switched off outside Gate; a newly selected former twin reconciles to its new selected state instead of being turned off out of order. Caller holds Gate. */static void LeaveSelected(){LeaveGen++;foreach(var k in JaTwins)MarkEmbedDirty(k);foreach(var k in TwinEmbed)MarkEmbedDirty(k);JaTwins.Clear();JaTwinHits.Clear();DialogueRivals.Clear();OtherLines.Clear();UnitySiblings.Clear();TwinCrowdSeen.Clear();SelectGen++;LastEmbedText="";LastEmbedCovered=false;}
 /* E609: caller holds Gate; the stream is switched to embedding outside the lock *//* 2026-11-21 (user, Aokana: the game's own line stayed under MeguLit's). Aokana sets the line twice through TMP_Text.set_text from two contexts: the selected one is written back, the second about 0.5 s later puts the line back on screen. That second context only ever reached OnOutput (aux), so ManyUnityContexts, which looks at embed callbacks, never saw it. A context of the selected Unity text setter itself (same hook, same name) that repeats the selected line is a twin too, at its first repeat, so the opening lines are hidden as well. The repeat must be the line itself or a typewriter buffer of it (SameLine), never a page that merely holds it, so a backlog page is no twin; a lone backlog row or save preview that shows the line within 1.5 s of it is (and is veiled while it shows that line); with embedding on, it asks OnEmbedAnswer for every line itself: the hook caches answers per stream (MeguLitEmbedWait.h Key), so no other context is written back from the selected stream's answer and TwinCrowd sees every twin (#696 review). Repeats are compared without tags: a read line comes back wrapped in a grey <color>. The typewriter context that draws the line while it is typed is handled in OnOutput and OnEmbedAnswer (SameLine). */static void JaTwinHit(string key,List<ThreadParam> on){Candidate c;if(!Candidates.TryGetValue(key,out c)||!c.embed||c.role==2||c.role==3)return;int n;JaTwinHits.TryGetValue(key,out n);JaTwinHits[key]=++n;Candidate sel;if(!Candidates.TryGetValue(Selected,out sel)||!sel.embed)return;/* #696 review: no twin is switched on while the selected stream does not write back (cover mode) */string code=c.code??"";bool own=code==(sel.code??"");if(own&&!(UnitySetter(code)&&c.name==sel.name))return;if(n>=(own?1:2)&&JaTwins.Add(key)){on.Add(c.tp);MarkEmbedDirty(key);Diagnostic("japanese twin embedding on "+c.name+" id="+key+" (repeats the selected line)");}}/* 2026-11-19 (千恋＊万花, back from the settings page: the selection followed KiriKiriZ's per-character context and the reader got 「「「「「「「「……「…): a sibling context whose new line only grows (or shrinks to) its previous one is typing glyph by glyph, which is no dialogue evidence */
static bool Typing(string before,string now){if(String.IsNullOrEmpty(before)||String.IsNullOrEmpty(now))return false;string a=before.TrimEnd('…'),b=now.TrimEnd('…');return a.Length>0&&b.Length>0&&a!=b&&(b.StartsWith(a)||a.StartsWith(b));}
static bool DialogueLike(string text){return text!=null&&text.Length<=600&&!EmbedTextPolicy.Misdecoded(text)&&System.Text.RegularExpressions.Regex.IsMatch(text,"[぀-ヿ]")&&System.Text.RegularExpressions.Regex.Matches(text,"[぀-ヿ一-鿿]").Count>=8;}
 // the profile's names for it, "|" between them: "RealLive", or with the role the engine gives it, "EmbedFVP:1"
 static bool BodyStream(string name,int role){foreach(string s in ProfileBodyStream.Split('|'))if(s==name||s==name+":"+role)return true;return false;}
/* 2026-12-23 (euphoria, no seed: the opening line 「――…………………。」 has no kana, so its stream was chosen only at the second
   line, 66 s later; until then the game's own first line stood there and the reader was empty) profile source.firstSentence: with
   no stream chosen yet, a line of a stream that writes back (it sits on the engine's display call) chooses it when it ends as a
   sentence, whatever it is made of. A label, a path or a file name (any Latin letter, digit or sign) is not such a line, nor is a
   sentence with Han and no kana: a Chinese patch's 「你好。」 would choose its stream (the kana rule kept it out before). */
 static volatile bool ProfileFirstSentence;
 static bool FirstSentence(Candidate c,string text){if(!ProfileFirstSentence||Selected!=""||c==null||!c.embed)return false;string t=(text??"").Trim();return t.Length>=2&&t.Length<=600&&"。！？」』）".IndexOf(t[t.Length-1])>=0&&!Regex.IsMatch(t,"[\\x21-\\x7e]")&&(!Regex.IsMatch(t,"[㐀-鿿豈-﫿]")||Regex.IsMatch(t,"[ぁ-ゖァ-ヺ]"));}
 static bool FirstSentenceSelfTest(){bool was=ProfileFirstSentence;string selected=Selected;try{Selected="";
  var writes=new Candidate{embed=true,name="EmbedYURISMessage"};var reads=new Candidate{embed=false,name="YU-RIS"};string pause="――…………………。";
  ProfileFirstSentence=false;if(FirstDialoguePiece(writes,pause))return false;/* the kernel: such a line never chooses a stream */
  if(!FirstDialoguePiece(writes,"ここは…どこだ。"))return false;
  ProfileFirstSentence=true;if(!FirstDialoguePiece(writes,pause)||!FirstDialoguePiece(writes,"「……！」")||!FirstDialoguePiece(writes,"「誰？　私は」")||!FirstDialoguePiece(writes,"ここは…どこだ。"))return false;
  if(FirstDialoguePiece(reads,pause))return false;/* a read-only stream speaks from anywhere: the kana rule stays */
  foreach(string label in new[]{"……","―","。","LOAD。","bg01.png","(C)2011。","第1章。","セーブ","你好。","第一章。","「什么？」"})if(FirstDialoguePiece(writes,label))return false;
  Selected="self-test";return !FirstSentence(writes,pause);}finally{ProfileFirstSentence=was;Selected=selected;}}
 static bool FirstDialoguePiece(Candidate c,string text){
  if(FirstSentence(c,text))return true;
  if(Selected==""&&(RememberedRead(c,text)||ProfileFirstSentence&&ShortSpoken(text)))return true;
  // NScripterText.Show can hide even the short piece before the first click wait.
  // Only the explicitly enabled scenario stream has that guarantee.
  if(ProfileNscripterBody&&Selected==""&&c.name=="NScripter"&&c.embed&&c.role==1)return true;
  if(ProfileBodyStream!=""&&Selected==""&&c.role!=2&&(c.name!="RealLive"||RealLiveDialogue!=0&&c.tp.ctx==RealLiveDialogue)&&BodyStream(c.name,c.role))return true;
  if(Selected==""&&c.embed&&BodyMessageStream(c.name))return true;
  return Regex.IsMatch(text,"[぀-ヿ]")&&(Regex.Matches(text,"[぀-ヿ一-鿿]").Count>=4||ProfileFirstGlyphSiblings&&Selected==""&&QuotedLine(text));
 }
 /* glyph dots (all): the remembered stream must stay selected from the first line on (caching engines), so a
    stream that happens to speak first (title menus) never displaces it */
 static bool StaleMemory(){return FromMemory&&!ReceivedText&&!(GlyphAll);}
 static void SaveSelection(Candidate c){try{File.WriteAllText(SessionFileFor??Under("cache","hook-session.json"),Json.Serialize(new{pid=Pid,started=ProcessStarted,code=c.code,addr=c.tp.addr.ToString("x"),ctx=c.tp.ctx.ToString("x"),ctx2=c.tp.ctx2.ToString("x"),name=c.name,embeddable=c.embed}));}catch{}}
 static bool InitialReplacement(string[] args){return !(args.Length==5&&args[4]=="--read-only");}
 static bool TryIslandThread(bool known,uint pid,ulong address,string code,out ThreadParam tp){
  tp=new ThreadParam();if(!known||address!=0x503af0||String.IsNullOrEmpty(code)||!code.StartsWith("E",StringComparison.Ordinal))return false;
  tp=new ThreadParam{processId=pid,addr=address,ctx=0,ctx2=1};return true;
 }
 static void ScriptCapture(){if(ScriptCaptureOnly)return;ScriptCaptureOnly=true;Emit(new{type="hookEngineFeature",framework="siglus"});Diagnostic("script VM hooks are capture only");}
 static bool UnityPluginHooks;
 static volatile HashSet<string> NaninovelUiCodes = new HashSet<string>(StringComparer.Ordinal);
 static volatile HashSet<string> NaninovelUiRequested = new HashSet<string>(StringComparer.Ordinal);
 const string NaninovelTmpText="HMF2@Unity.TextMeshPro:TMPro:TMP_Text:SetText:1:JIT:UNITY";
 static volatile HashSet<string> NaninovelMenuSites=new HashSet<string>();
 static readonly object NaninovelUiGate = new object();
 static HashSet<string> ReadNaninovelUiCodes(object value) {
  var codes=new HashSet<string>(StringComparer.Ordinal);
  var entries=value as System.Collections.IEnumerable;
  if(entries==null||value is string)return codes;
  int count=0;
  foreach(object entry in entries){
   if(++count>8)break;
   string code=entry as string;
   if(code!=null&&System.Text.RegularExpressions.Regex.IsMatch(code,
      @"\AHMF2@[A-Za-z_][A-Za-z0-9_.-]{0,39}:[A-Za-z_][A-Za-z0-9_.-]{0,39}:[A-Za-z_][A-Za-z0-9_]{0,39}:[A-Za-z_][A-Za-z0-9_]{0,39}:1:JIT:UNITY\z"))
    codes.Add(code);
  }
  return codes;
 }
 // A tail call to TMP.SetText has no return address in the page method.
 // Only install its managed-string read site for the matching GameAssembly build.
 static string NaninovelAssemblyHash;
 static bool NaninovelAssemblyMatches(Dictionary<string,object> profile){
  object hash;
  if(profile==null||!profile.TryGetValue("naninovelAssemblySha256",out hash)||Pid==0)return false;
  if(NaninovelAssemblyHash==null){
   try{
    using(var process=Process.GetProcessById((int)Pid))
    using(var sha=System.Security.Cryptography.SHA256.Create())
    using(var file=File.OpenRead(Path.Combine(Path.GetDirectoryName(process.MainModule.FileName),"GameAssembly.dll")))
     NaninovelAssemblyHash=BitConverter.ToString(sha.ComputeHash(file)).Replace("-","").ToLowerInvariant();
   }catch(Exception e){Diagnostic("Naninovel GameAssembly check unavailable: "+e.GetType().Name);return false;}
  }
  return NaninovelAssemblyHash.Equals(hash);
 }
 static void AddNaninovelParagraphLoads(HashSet<string> codes,Dictionary<string,object> profile){
  object entries;
  if(profile==null||!profile.TryGetValue("naninovelParagraphLoads",out entries)||!(entries is System.Collections.IEnumerable)||
     !NaninovelAssemblyMatches(profile))return;
  foreach(object entry in (System.Collections.IEnumerable)entries){
   string code=entry as string;
   if(code!=null&&System.Text.RegularExpressions.Regex.IsMatch(code,@"\AHMF2@[A-F0-9]{1,8}:GameAssembly\.dll\z"))codes.Add(code);
  }
 }
 static volatile uint NaninovelStorySite,NaninovelRedrawSite;
 static void ConfigureNaninovelPrinter(Dictionary<string,object> profile){
  uint story=0,redraw=0;
  object storyValue,redrawValue;
  if(profile!=null&&profile.TryGetValue("naninovelStorySite",out storyValue)&&profile.TryGetValue("naninovelRedrawSite",out redrawValue)&&
     NaninovelAssemblyMatches(profile)){
   uint a,b;
   if(UInt32.TryParse(storyValue as string,NumberStyles.AllowHexSpecifier,CultureInfo.InvariantCulture,out a)&&
      UInt32.TryParse(redrawValue as string,NumberStyles.AllowHexSpecifier,CultureInfo.InvariantCulture,out b)&&a!=0&&b!=0&&a!=b){story=a;redraw=b;}
  }
  lock(Gate){
   if(story==NaninovelStorySite&&redraw==NaninovelRedrawSite)return;
   foreach(var c in Candidates.Values)if(Printer(c.code)&&(c.tp.ctx==NaninovelRedrawSite||c.tp.ctx==redraw))MarkEmbedDirty(c.tp.Key());
   NaninovelStorySite=story;NaninovelRedrawSite=redraw;
  }
  ScheduleEmbedSync();
  AnnounceNaninovelStory();
 }
 /* 2026-12-03 (owner, test pack combined-1203b, 魔法少女ノ魔女裁判: the first line of a new game, 「――ここは牢獄だ。」, stayed in the original under
    the reader's line until the player advanced). A stream exists for the bridge only once its first text went out: hook-diagnostics of
    that run has the printer hook inserted at 08:03:38.530, its first SetTextValue call making the stream at 08:06:22.195, the stream
    selected at 22.212 and the line arriving at 22.411. That call wrote its text before anything could be switched on, so a hide that
    writes the text back had nothing to act on. The stream's identity is the hook's address and the call site of the story printer,
    and this game's version Seed names that call site (draw.engineTable.printerStorySite, checked against the assembly hash): with
    both known the stream is announced when the hook is inserted, like a stream the hook reported. The reader selects and switches it
    on as it does any dialogue stream, so the first call already asks the bridge. The hook's own report of it later changes nothing. */
 static ulong NaninovelPrinterAddress;static string NaninovelPrinterCode="";
 static void AnnounceNaninovelStory(){
  ulong address;uint site;string code;
  lock(Gate){address=NaninovelPrinterAddress;site=NaninovelStorySite;code=NaninovelPrinterCode;}
  if(address==0||site==0||Pid==0)return;
  var tp=new ThreadParam{processId=Pid,addr=address,ctx=site,ctx2=0};
  lock(Gate){if(Candidates.ContainsKey(tp.Key()))return;}
  Diagnostic("naninovel story stream "+tp.Key()+" announced at its hook: the Seed names its call site");
  CreateStream(code,"Naninovel:RevealableText.SetTextValue",tp,true,true);
  /* like a remembered stream found at its hook (E520, OnInsert): selected here and told to the reader as known in advance, which
     switches replacement on before the first line. A stream already chosen (by the player, from memory) is left alone. */
  bool pick;lock(Gate){pick=Selected==""&&!ManualPick&&Resume==null;if(pick&&SelectGen==0)SelectGen++;}
  if(!pick)return;
  Emit(new{type="hookMemory",name="Naninovel:RevealableText.SetTextValue",code=code,origin="seed"});
  Select(tp.Key());
 }
 // SetMessages redraws the current box on a locale change. AddMessage owns story progression.
 static bool JapanesePrinterText(Candidate story,string text){
  // The same kanji-only sentence or punctuation can be redrawn without any language marker.
  string line=(text??"").Trim();
  if(line.Length==0||HookTarget.ChineseKnown)return false;
  if(!HookTarget.ChineseText&&(LastEmbedCovered&&line==(LastEmbedText??"").Trim()||
     !ReplacementRequested&&line==(story.sample??"").Trim()))return true;
  return HookTarget.JapaneseLine(line);
 }
 static bool NaninovelPrinterPair(Candidate story,Candidate redraw){
  return NaninovelStorySite!=0&&story.tp.ctx==NaninovelStorySite&&redraw.tp.ctx==NaninovelRedrawSite&&
   story.tp.processId==Pid&&redraw.tp.processId==Pid&&Printer(story.code)&&SameHookNewContext(story,redraw);
 }
 static bool NaninovelRedraw(ThreadParam tp,out Candidate story){
  story=null;
  Candidate redraw;
  return NaninovelRedrawSite!=0&&tp.ctx==NaninovelRedrawSite&&tp.processId==Pid&&Candidates.TryGetValue(tp.Key(),out redraw)&&
   Candidates.TryGetValue(Selected,out story)&&NaninovelPrinterPair(story,redraw);
 }
 // Four current menu fields, shared only with the bound game's existing canvas observer.
 // The generation is odd during publication and echoed with every geometry reply.
 static readonly string[] CatalogNames={"title","description","detail","paragraphs"};
 const int CatalogHeader=192,CatalogSlot=8108;
 static Dictionary<string,object> CatalogSlots,CatalogLabels;
 static string[] CatalogRoot;
 static System.IO.MemoryMappedFiles.MemoryMappedFile CatalogMap;
 static System.IO.MemoryMappedFiles.MemoryMappedViewAccessor CatalogView;
 static readonly object CatalogGate=new object();
 sealed class CatalogField{
  public string Code,Ctx,Text;public int Generation;public Timer Fallback;public bool UsedOcr;
  public List<int[]> Rows=new List<int[]>(),Controls=new List<int[]>();
 }
 static readonly CatalogField[] CatalogFields=new CatalogField[4];
 static int CatalogGeneration=Environment.TickCount&0x3ffffffe;
 static void CatalogConfig(Dictionary<string,object> profile){
  object obj;var cfg=profile!=null&&profile.TryGetValue("naninovelCatalog",out obj)?obj as Dictionary<string,object>:null;
  lock(CatalogGate){
   CatalogSlots=cfg==null?null:(Dictionary<string,object>)cfg["slots"];
   CatalogLabels=cfg==null?null:(Dictionary<string,object>)cfg["labels"];
   CatalogRoot=cfg==null?null:new[]{(string)cfg["assembly"],(string)cfg["namespace"],(string)cfg["root"]};
  }
 }
 static void CatalogClear(){
  lock(CatalogGate)for(int i=0;i<CatalogFields.Length;i++){
   var f=CatalogFields[i];if(f!=null&&f.Fallback!=null)f.Fallback.Dispose();
   CatalogFields[i]=null;if(CatalogView!=null)CatalogView.Write(CatalogHeader+i*CatalogSlot,0);
  }
 }
 static bool CatalogRequest(string code,string ctx,string text){
  lock(CatalogGate){
   object name,label;string key=code==NaninovelTmpText?code+"#"+ctx:code;
   if(CatalogSlots==null||!CatalogSlots.TryGetValue(key,out name)||!CatalogLabels.TryGetValue(key,out label))return false;
   int i=Array.IndexOf(CatalogNames,name as string);if(i<0)return false;
   if(CatalogView==null){
    CatalogMap=System.IO.MemoryMappedFiles.MemoryMappedFile.CreateOrOpen("Local\\MeguLitCatalog-"+Pid,CatalogHeader+4*CatalogSlot);
    CatalogView=CatalogMap.CreateViewAccessor();
    for(int j=0;j<4;j++)CatalogView.Write(CatalogHeader+j*CatalogSlot,0);
    for(int j=0;j<3;j++){
     var bytes=System.Text.Encoding.ASCII.GetBytes(CatalogRoot[j]+"\0");
     CatalogView.WriteArray(j*64,bytes,0,bytes.Length);
    }
   }
   var previous=CatalogFields[i];
   if(previous!=null&&previous.Text==text&&previous.Code==code&&(code!=NaninovelTmpText||previous.Ctx==ctx))return true;
   if(previous!=null&&previous.Fallback!=null)previous.Fallback.Dispose();
   var f=new CatalogField{Code=code,Ctx=ctx,Text=text,Generation=CatalogGeneration+=2};CatalogFields[i]=f;
   int offset=CatalogHeader+i*CatalogSlot;
   CatalogView.Write(offset,f.Generation-1);
   var raw=System.Text.Encoding.Unicode.GetBytes(text);
   CatalogView.Write(offset+4,text.Length);CatalogView.WriteArray(offset+8,raw,0,raw.Length);
   var selector=System.Text.Encoding.ASCII.GetBytes((string)label+"\0");
   CatalogView.WriteArray(offset+8012,selector,0,selector.Length);
   Thread.MemoryBarrier();CatalogView.Write(offset,f.Generation);
   // Older hook DLLs have no canvas observer. Keep their existing OCR route.
   f.Fallback=new Timer(_=>{lock(CatalogGate){if(CatalogFields[i]==f&&f.Fallback!=null)CatalogMiss(f);}},null,1600,Timeout.Infinite);
   return true;
  }
 }
 static void CatalogMiss(CatalogField f){
  if(f.Fallback!=null){f.Fallback.Dispose();f.Fallback=null;}
  if(!f.UsedOcr){f.UsedOcr=true;Emit(new{type="hookNaninovelUi",code=f.Code,ctx=f.Ctx,text=f.Text});}
 }
 static object CatalogReply(string record){
  string[] parts=record.Split(' ');int i,gen;
  if(parts.Length<3||!int.TryParse(parts[1],out i)||i<0||i>=4||!int.TryParse(parts[2],out gen))return null;
  lock(CatalogGate){
   var f=CatalogFields[i];if(f==null||f.Generation!=gen)return null;
   if(parts[0]=="accepted"){if(f.Fallback!=null){f.Fallback.Dispose();f.Fallback=null;}return null;}
   if(parts[0]=="miss"){CatalogMiss(f);return null;}
   if(parts[0]=="begin"){f.Rows.Clear();f.Controls.Clear();return null;}
   if(parts[0]=="control"&&parts.Length==7){
    var box=new int[4];for(int k=0;k<4;k++)if(!int.TryParse(parts[3+k],out box[k]))return null;
    if(box[2]>box[0]&&box[3]>box[1]&&f.Controls.Count<48)f.Controls.Add(box);
    return null;
   }
   if(parts[0]=="row"&&parts.Length==9){
    var row=new int[6];for(int k=0;k<6;k++)if(!int.TryParse(parts[3+k],out row[k]))return null;
    if(row[0]>=0&&row[1]>row[0]&&row[1]<=f.Text.Length)f.Rows.Add(row);
    return null;
   }
   int sw,sh;
   bool lost=parts[0]=="lost";
   if((!lost&&parts[0]!="end")||parts.Length!=10||!int.TryParse(parts[3],out sw)||!int.TryParse(parts[4],out sh)||sw<=0||sh<=0)return null;
   int count;if(!int.TryParse(parts[9],out count)||count!=f.Rows.Count){CatalogMiss(f);return null;}
   var viewport=new int[4];for(int k=0;k<4;k++)if(!int.TryParse(parts[5+k],out viewport[k]))return null;
   if(f.Fallback!=null){f.Fallback.Dispose();f.Fallback=null;}
   f.UsedOcr=false;
   if(lost){CatalogFields[i]=null;CatalogView.Write(CatalogHeader+i*CatalogSlot,0);}
   return new{type="hookNaninovelUi",code=f.Code,ctx=f.Ctx,text=f.Text,geometry=new{sw,sh,viewport,rows=f.Rows.ToArray(),controls=f.Controls.ToArray()}};
  }
 }
 static bool NaninovelUiCode(string code){return code!=null&&(NaninovelUiCodes.Contains(code)||NaninovelUiRequested.Contains(code));}
 static bool CatalogTransportSelfTest(){
  uint savedPid=Pid;Pid=(uint)Process.GetCurrentProcess().Id;
  const string key="HMF2@Game:UI:Catalog:SetText:1:JIT:UNITY",caption="表示";
  try{
   var config=new Dictionary<string,object>{
    {"assembly","Game"},{"namespace","UI"},{"root","Catalog"},{"slots",new Dictionary<string,object>{{key,"title"}}},
    {"labels",new Dictionary<string,object>{{key,"Title._label"}}}};
   CatalogConfig(new Dictionary<string,object>{{"naninovelCatalog",config}});
   if(!CatalogRequest(key,"0",caption))return false;
   int gen=CatalogView.ReadInt32(CatalogHeader);
   var root=new byte[8];CatalogView.ReadArray(128,root,0,root.Length);
   if(System.Text.Encoding.ASCII.GetString(root)!="Catalog\0"||CatalogView.ReadInt32(CatalogHeader+4)!=2)return false;
   var selector=new byte[12];CatalogView.ReadArray(CatalogHeader+8012,selector,0,selector.Length);
   if(System.Text.Encoding.ASCII.GetString(selector)!="Title._label")return false;
   string tag=" 0 "+gen;
   CatalogReply("accepted"+tag);CatalogReply("begin"+tag);CatalogReply("row"+tag+" 0 2 10 20 60 45");CatalogReply("control"+tag+" 700 20 780 60");
   var reply=Json.Serialize(CatalogReply("end"+tag+" 800 600 0 0 800 600 1"));
   return reply.Contains("\"hookNaninovelUi\"")&&reply.Contains("[0,2,10,20,60,45]")&&reply.Contains("\"controls\":[[700,20,780,60]]")&&CatalogFields[0].Fallback==null;
  }finally{
   CatalogClear();CatalogConfig(null);
   if(CatalogView!=null){CatalogView.Dispose();CatalogView=null;}
   if(CatalogMap!=null){CatalogMap.Dispose();CatalogMap=null;}
   Pid=savedPid;
  }
 }
 static bool NaninovelUiSelfTest(){
  const string hook="HMF2@Game:UI:Printer:SetBody:1:JIT:UNITY";
  var allowed=ReadNaninovelUiCodes(new object[]{hook,hook,"E"+hook,hook.Replace(":1:",":2:"),hook+"\n"});
  return allowed.SetEquals(new[]{hook})&&ReadNaninovelUiCodes(hook).Count==0&&CatalogTransportSelfTest();
 }
 static void InsertNaninovelUiHooks(){
  if(!KnownNaninovel||_Luna_InsertHookCode==null)return;
  foreach(string code in NaninovelUiCodes){
   lock(NaninovelUiGate){
    if(NaninovelUiRequested.Contains(code))continue;
    NaninovelUiRequested=new HashSet<string>(NaninovelUiRequested,StringComparer.Ordinal){code};
   }
   ThreadPool.QueueUserWorkItem(_=>{
    if(Quit||!NaninovelUiCodes.Contains(code))return;
    try{_Luna_InsertHookCode(Pid,code);Diagnostic("naninovel ui body requested "+code);}
    catch(Exception e){Diagnostic("naninovel ui body insert error "+e.Message);}
   });
  }
 }
 static readonly string[] UnityPluginEntries={"EHMF2@TextTypewriterEffect:TextTypewriterEffect:TextTypewriterEffect:StartText:7:JIT:UNITY","EHMF2@TextTypewriterEffect:TextTypewriterEffect:TextTypewriterEffect:StartText:5:JIT:UNITY","EHMF2@TextTypewriterEffect:TextTypewriterEffect:TextTypewriterEffect:SetTextImmediate:1:JIT:UNITY"};
 // Reserve the selection before the restore worker or another callback can run.
 static void BeginResumeSelection(){lock(Gate){if(SelectGen==0)SelectGen++;Resume=null;}}
 static void OnInsert(uint pid,ulong address,string code){Diagnostic("insert "+code);if(pid!=Pid)return;if(Printer(code)){lock(Gate){NaninovelPrinterAddress=address;NaninovelPrinterCode=code;}AnnounceNaninovelStory();}if(NaninovelUiCode(code))return;LiveCode(code);if(InsertedName(address,null,code))LiveSave();GpuLittlecheeseHookInserted(code);GpuSact2HookInserted(code);/* E531 (CLANNAD: "暂时不能隐藏原文" on the title menu) an embed-capable hook (code E...) is in, its stream just has not spoken yet */if((code??"").StartsWith("E")&&!EmbedPendingSent){EmbedPendingSent=true;Emit(new{type="hookEmbedPending",code=code});}
  /* 2026-11-13 (DDLC Plus: the dialogue box never reached TMP_Text.set_text, only the history panel did): Unity games often
     feed their dialogue box through a typewriter/text plugin that builds the TMP mesh itself. Once the Unity JIT hooks are in,
     the entry methods of known text plugins are inserted as well (a method the game does not have simply never resolves). */
  if((code??"").Contains(":JIT:UNITY")&&!UnityPluginHooks&&_Luna_InsertHookCode!=null){UnityPluginHooks=true;ThreadPool.QueueUserWorkItem(_=>{foreach(string h in UnityPluginEntries){try{_Luna_InsertHookCode(Pid,h);Diagnostic("unity plugin hook "+h);}catch(Exception e){Diagnostic("unity plugin hook failed "+h+" "+e.Message);}}});}
  if(Printer(code)){if(!KnownNaninovel){KnownNaninovel=true;ThreadPool.QueueUserWorkItem(_=>{try{ApplySettings();}catch{}});}Emit(new{type="hookEngineFeature",framework="naninovel"});InsertNaninovelUiHooks();
   // The built-in printer hook is kept as is. Swapping it for an unfiltered copy at the same address (and removing
   // the String hooks) froze the game after quick MeguLit restarts; 9 rapid restarts without the swap stayed responsive.
   }
  // A remembered JIT address can be recycled by another title. Wait for
  // OnCreate to report the real reader, title and current write permission.
  if(LiveGuestStream(code)){AnnounceGuest(address,code);return;}
    try{ThreadParam tp;string name;if(Resume!=null&&code!=null&&code.StartsWith("E")&&Convert.ToString(Resume["code"])==code&&(Convert.ToString(Resume["addr"])==address.ToString("x")||FromMemory&&!KnownIsland&&MagesAddress==0/* E520: the same hook code inserted at another address (module relocated, game updated in place) is the same hook: the address the code resolved to now is used */)){tp=new ThreadParam{processId=pid,addr=address,ctx=Convert.ToUInt64(Convert.ToString(Resume["ctx"]),16),ctx2=Convert.ToUInt64(Convert.ToString(Resume["ctx2"]),16)};name=Convert.ToString(Resume["name"]);BeginResumeSelection();/* 2026-12-26 (KEMCO on Unity: the save list's text setter, remembered from an earlier launch, was the dialogue again although the profile already named it) a remembered stream is an automatic choice too */if(AutoSelectSkipped(name))return;{int resumeRole=EmbedTextPolicy.Role(true,tp.ctx2);if(!EmbedTextPolicy.Writable(resumeRole)||Unsafe(name,resumeRole))return;}}
   // Upstream EmbedBGI2 sets ctx=0 and ctx2=ScenarioRole (1).
   // Pre-arm this verified dialogue role only; names (2) remain untouched.
   else if(Resume==null&&Selected==""&&TryIslandThread(KnownIsland,pid,address,code,out tp)){name="EmbedToMeCS2_DrawPreserve";Emit(new{type="hookEngineFeature",framework="cs2"});}
   else if(Resume==null&&Selected==""&&ReplacementEnabled&&MagesAddress!=0&&address==MagesAddress&&code!=null&&code.StartsWith("E")){tp=new ThreadParam{processId=Pid,addr=address,ctx=0,ctx2=0};name="EmbedMAGES_SteinsGate";}
   else if(Resume==null&&Selected==""&&ReplacementEnabled&&String.Equals(BoundProcess,"BGI",StringComparison.OrdinalIgnoreCase)&&code!=null&&code.StartsWith("EXHSXN8:20@")&&code.EndsWith(":BGI.exe",StringComparison.OrdinalIgnoreCase)){tp=new ThreadParam{processId=pid,addr=address,ctx=0,ctx2=1};name="EmbedBGI";}
   else return;lock(Gate){if(name=="EmbedToMeCS2_DrawPreserve"||name=="EmbedEuphoria474_DrawHide_TEST2")Luna_Settings(0,932,4000,4000,false);Candidates[tp.Key()]=new Candidate{tp=tp,code=code,name=name,embed=true};}Select(tp.Key());}catch{Resume=null;}
 }
 static void CaptureProbe(){try{uint owner;GetWindowThreadProcessId(GameWindow,out owner);Rect rect;if(owner!=Pid||!GetClientRect(GameWindow,out rect)||rect.right<1||rect.bottom<1||rect.right>7680||rect.bottom>4320)return;using(var image=new Bitmap(rect.right,rect.bottom,PixelFormat.Format32bppArgb)){using(var graphics=Graphics.FromImage(image)){IntPtr dc=graphics.GetHdc();try{if(!CaptureSchedule.For(GameWindow).Run(CaptureSchedule.Use.Debug,delegate{var src=GetDC(GameWindow);if(src==IntPtr.Zero)return false;try{return BitBlt(dc,0,0,rect.right,rect.bottom,src,0,0,0x00CC0020);}finally{ReleaseDC(GameWindow,src);}}))return;}finally{graphics.ReleaseHdc(dc);}}int top=rect.bottom*55/100;using(var crop=image.Clone(new Rectangle(0,top,rect.right,rect.bottom-top),PixelFormat.Format32bppArgb)){string folder=Under("logs","work-diagnostics","x");folder=Path.GetDirectoryName(folder);Directory.CreateDirectory(folder);crop.Save(Path.Combine(folder,"hook-game.png"),ImageFormat.Png);}}}catch(Exception e){Diagnostic("probe "+e.Message);}}
 static void Status(string message){lock(Gate){Emit(new{type="hookStatus",hookMessage=message,hookActive=Enabled&&Selected!=""&&Connected,processAttached=Connected,streamSelected=Selected!="",receivedText=ReceivedText,replacementState=!ReplacementEnabled?"disabled":ReplacementCallback?"callback-acknowledged":Enabled&&Selected!=""&&Candidates.ContainsKey(Selected)&&Candidates[Selected].embed?"clear-requested":"unverified"});}}
 static void Heartbeat(){if((DateTime.UtcNow-LastHeartbeat).TotalSeconds<2)return;LastHeartbeat=DateTime.UtcNow;lock(Gate){if(GdiPages!=null)GdiPages.FlushExpired((long)GetTickCount64());List();Emit(new{type="hookHeartbeat",hookActive=Enabled&&Selected!=""&&Connected,processAttached=Connected,streamSelected=Selected!="",receivedText=ReceivedText,replacementState=!ReplacementEnabled?"disabled":ReplacementCallback?"callback-acknowledged":Enabled&&Selected!=""&&Candidates.ContainsKey(Selected)&&Candidates[Selected].embed?"clear-requested":"unverified"});}}
 static void Rescan(){Candidate c=null;long probe;lock(Gate){List();if(StreamProbePending)return;probe=StreamProbe;if(Selected!=""&&Candidates.ContainsKey(Selected)&&Candidates[Selected].created)c=Candidates[Selected];}if(c!=null&&c.name!="EmbedToMeCS2_DrawPreserve"&&c.name!="EmbedEuphoria474_DrawHide_TEST2"){
 HistoryEvent history=s=>{if(ScriptStringsOnly||ScriptStringsUnanswered(c.name))return;s=SetterHistory(c.code,c.name,s);lock(Gate){if(probe==StreamProbe&&Selected==c.tp.Key()&&!ReceivedText&&!String.IsNullOrWhiteSpace(s)&&!(ProfileLabelRecheck&&UnshownLabel(s))){if(!ProfileHistoryAfterLive&&!HistoryCurrent(LastLiveSourceAt,DateTime.UtcNow)){Diagnostic("history not sent "+c.name+": a live line of this click is newer");return;}ReceivedText=true;Emit(new{type="hookSource",text=s,origin="history",sourceName=c.name,sourceCode=c.code,hookActive=true,glyphWatch=GlyphWatching()});}}};QueryHistoryLater(c.tp,history);}}
 /* 2026-12-26 (ランス03: once at the start of a session the game froze, its main thread in a write to the hook pipe that nobody read): LunaHost runs
    OnOutput under its output lock, and its pipe reader waits for that lock (an embed line, a console line) while it holds the list of threads.
    A stream selected inside OnOutput asked for its history there, which needs that list: each waited for the other, the pipe filled up and the
    game stood in its write for good. The history is asked for from a thread that holds neither lock. */
 static void QueryHistoryLater(ThreadParam tp,HistoryEvent history){ThreadPool.QueueUserWorkItem(_=>{try{Luna_QueryThreadHistory(tp,true,history);}catch(Exception e){Diagnostic("history query failed "+e.Message);}GC.KeepAlive(history);});}
 /* the two locks of LunaHost as above: an output callback selects a stream while the pipe reader is inside an embed line */
 static string HistoryLockSelfTest(){object output=new object(),threads=new object();var tp=new ThreadParam{processId=42,addr=0x401000,ctx=1,ctx2=0};
  var old=_Luna_QueryThreadHistory;var saved=OutTarget;var cap=new System.IO.StringWriter();try{DrainOutput();OutTarget=cap;Pid=42;Selected="";Enabled=true;ReceivedText=false;lock(Gate){Candidates.Clear();Candidates[tp.Key()]=new Candidate{tp=tp,code="HS0@1000:game.exe",name="UserHook1",created=true};}
   _Luna_QueryThreadHistory=(t,latest,done)=>{lock(threads){}done("「読み終えた本を閉じる」");};
   var inOutput=new ManualResetEvent(false);var inReader=new ManualResetEvent(false);
   var writer=new Thread(()=>{lock(output){inOutput.Set();inReader.WaitOne();Select(tp.Key());}}){IsBackground=true};
   var reader=new Thread(()=>{inOutput.WaitOne();lock(threads){inReader.Set();lock(output){}}}){IsBackground=true};
   writer.Start();reader.Start();if(!writer.Join(5000)||!reader.Join(5000))return "the pipe reader and the output callback wait for each other";
   for(int i=0;i<100;i++){DrainOutput();lock(OutputGate)if(cap.ToString().Contains("\"origin\":\"history\""))return "";Thread.Sleep(50);}return "the history of the selected stream never came";
  }finally{_Luna_QueryThreadHistory=old;DrainOutput();OutTarget=saved;}}
 static long StreamProbe, SelectingProbe;
 static bool StreamProbePending;
 static void ProbeStreams(long id){
  lock(Gate){
   if(id<=StreamProbe)return;
   EndGdiPages();
   bool littlecheeseStarting=GpuLittlecheeseStarting();
   Interlocked.Exchange(ref StreamProbe,id);
   StreamProbePending=true;
   ReceivedText=false;
   FromMemory=false;
   Resume=null;
   ManualPick=false;
   EmbedBatch.Clear();
   SourceFrames.Clear();
   lock(CleanLines){CleanLines.Clear();CleanStreamOf.Clear();}
   if(littlecheeseStarting||GpuSact2Ready)SyncGpuRenderers();
  }
  Status("正在探测正文文本流，请在游戏里推进一句");
 }
 static bool AcceptProbeFrame(long probe,ThreadParam tp,string text){
  if(probe==0)return Interlocked.Read(ref StreamProbe)==0;
  lock(Gate){
   if(probe!=StreamProbe)return false;
   if(!StreamProbePending)return true;
   Candidate candidate;
   if(SelectingProbe==probe||EngineDialogHidden||!Candidates.TryGetValue(tp.Key(),out candidate)||
      candidate.role==2||candidate.role==3||candidate.firstGlyphs||(tp.Key()!=Selected&&Regex.IsMatch(candidate.name??"",AutoSkip,RegexOptions.IgnoreCase))||
      !ProbeDialogue(text,GameCaption()))return false;
   SelectingProbe=probe;
  }
  try{
   Select(tp.Key(),false);
   lock(Gate){if(probe!=StreamProbe)return false;StreamProbePending=false;SyncGpuRenderers();return true;}
  }catch(Exception error){Diagnostic("text stream probe selection failed: "+error.Message);return false;}
  finally{lock(Gate){if(SelectingProbe==probe)SelectingProbe=0;}}
 }
 static bool ProbeDialogue(string text,string caption){
  text=text.Trim();
  if(text.Length<2||text.Length>600||EmbedTextPolicy.Unreadable(text)||EmbedTextPolicy.AuxNoise(text,caption))return false;
  if(SpokenPiece(text))return true;
  if(EmbedTextPolicy.Label(text))return false;
  return DialogueLike(text)||Regex.IsMatch(text,@"^[「『][぀-ヿ一-鿿]{2,}[」』]$")||
    (HookTarget.ChineseText&&Regex.IsMatch(text,@"\p{IsCJKUnifiedIdeographs}{4,}"))||
    Regex.IsMatch(text,@"[A-Za-z]{2,}\s+[A-Za-z]{2,}.*[.!?]$");
 }
 static bool StreamProbeSelfTest(){
  return ProbeDialogue("俺たちは登り始める。","CLANNAD")&&ProbeDialogue("『お客さん』","")&&
    ProbeDialogue("「はい」","")&&!ProbeDialogue("タイトルメニュー","CLANNAD タイトルメニュー")&&
    !ProbeDialogue("『『『『『『おお『お『おお客客『お客『『おお客客ささ","");
 }
 [UnmanagedFunctionPointer(CallingConvention.Cdecl)]delegate void HistoryEvent([MarshalAs(UnmanagedType.LPWStr)]string text);
 [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate void DLuna_QueryThreadHistory(ThreadParam tp,[MarshalAs(UnmanagedType.I1)]bool latest,HistoryEvent callback); static DLuna_QueryThreadHistory _Luna_QueryThreadHistory; static void Luna_QueryThreadHistory(ThreadParam tp,bool latest,HistoryEvent callback){_Luna_QueryThreadHistory(tp, latest, callback);}
 static readonly EmbedSourceBatch EmbedBatch=new EmbedSourceBatch();
 static DateTime LastEmbedAt=DateTime.MinValue;static string LastEmbedText="";
 /* when the bridge last decided a line of the selected stream itself (skip bursts). LastEmbedAt also moves when a line shown again is answered from the memo (#696: its twins follow it); a per-frame redraw every 500 ms must not make the next line look like a burst */
 static DateTime LastDecidedAt=DateTime.MinValue;
 /* E560 (月に寄りそう乙女の作法, Unity UI.Text): a typewriter sets the box once per character, 20-60 ms apart; each step extends the
    previous text (rich-text tags aside), so it is the same line being typed, not a skip burst, and is hidden like any line. */
 static string Bare(string s){return System.Text.RegularExpressions.Regex.Replace(s??"",@"<[^<>]*>|<[^<>]*$|\s","");}
 /* the same line without tags or whitespace; a stream that buffered several redraws of it into one output (a typewriter that
    sets the whole line once per frame, Aokana) matches on any of its rows */
 /* 2026-11-21 review (#696): the line itself (tags and line breaks aside), or a typewriter buffer of it: frames one per row,
     each a start of the line, the last the whole line. A backlog page that holds the line among others is not the line. */
 static bool SameLine(string other,string line){string b=Bare(line);if(b.Length==0)return false;if(Bare(other)==b)return true;var rows=(other??"").Split((char)10);int last=rows.Length-1;while(last>0&&Bare(rows[last]).Length==0)last--;if(last==0||Bare(rows[last])!=b)return false;for(int i=0;i<last;i++){string r=Bare(rows[i]);if(r.Length>0&&!b.StartsWith(r,StringComparison.Ordinal))return false;}return true;}
 /* E560 for twins (#696 review): Aokana writes each line from two twins of the selected setter (the second setter and the
     typewriter). Counts the twins writing the shown line within 2 s. Three is Aokana's two and a backlog row that shows the line: cover mode for
     this run, not remembered. Four or more is the many-context box of 月に寄りそう乙女の作法, whose contexts all written back froze
     the game: cover mode, remembered, as ManyUnityContexts does for contexts that are no twins. */
 static readonly Dictionary<string,DateTime> TwinCrowdSeen=new Dictionary<string,DateTime>();
 static int TwinCrowd(string key,DateTime now){TwinCrowdSeen[key]=now;var old=new List<string>();foreach(var kv in TwinCrowdSeen)if((now-kv.Value).TotalSeconds>2)old.Add(kv.Key);foreach(var k in old)TwinCrowdSeen.Remove(k);return TwinCrowdSeen.Count;}
 /* E560 (月に寄りそう乙女の作法): a Unity JIT setter hook (UI.Text.set_text …) reports one stream per call context, and this game
    writes the box it shows from several contexts at once (9 for one NVL page). Replacing only the selected one leaves the
    others on screen, and replacing them all froze or crashed the game. When two or more other contexts of the selected Unity
    setter write the same box within 2 s, the box cannot be hidden from the hook: embed is marked unsafe (cover mode). */
 static readonly Dictionary<string,DateTime> UnitySiblings=new Dictionary<string,DateTime>();
 static bool SameUnitySetter(string key,string text){Candidate a,b;if(Selected==""||LastEmbedText==""||!SameBox(LastEmbedText,text)||!Candidates.TryGetValue(key,out a)||!Candidates.TryGetValue(Selected,out b))return false;string code=b.code??"";return code.EndsWith(":JIT:UNITY")&&code==(a.code??"")&&a.name==b.name;}
 static bool ManyUnityContexts(string key,string text){if(!SameUnitySetter(key,text))return false;DateTime now=DateTime.UtcNow;UnitySiblings[key]=now;var old=new List<string>();foreach(var kv in UnitySiblings)if((now-kv.Value).TotalSeconds>2)old.Add(kv.Key);foreach(var k in old)UnitySiblings.Remove(k);return UnitySiblings.Count>=2;}
 /* the same box: one text is the start of the other (typewriter, page growing) or both open with the same 8 visible characters */
 static bool SameBox(string x,string y){string a=Bare(x),b=Bare(y);if(a.Length==0||b.Length==0)return false;if(a.StartsWith(b,StringComparison.Ordinal)||b.StartsWith(a,StringComparison.Ordinal))return true;int n=Math.Min(8,Math.Min(a.Length,b.Length));return n>=8&&String.CompareOrdinal(a,0,b,0,n)==0;}
 static bool UnitySetter(string code){code=code??"";return code.EndsWith(":JIT:UNITY")&&(code.Contains(":UnityEngine.UI:Text:set_text:")||code.Contains(":TMP_Text:set_text:")||code.Contains(":TextMeshProUGUI:set_text:")||code.Contains(":TextMeshPro:set_text:"));}
 static bool TypewriterStep(string before,string after){string a=Bare(before),b=Bare(after);return a.Length>0&&b.Length>a.Length&&b.StartsWith(a,StringComparison.Ordinal);}
/* E422 (user, WoH 1.3.8: "原文有时还是会露出来"; log: "typemoon skip burst" then passthrough for 3-7 lines). A page shows
   groups of lines without a click between them (script wait 0: up to 7 lines; 21521 single, 865 pairs, 166 threes ...),
   which arrive within a few ms like a skip. Only a held skip key (reported by the reader) or a run longer than any such
   group is a skip; every other line is hidden as usual. */
static volatile bool SkipHeld;static int BurstRun;const int BurstSkipLines=8;static bool SkipNoted;
 static string LastTwinText="";static bool LastEmbedCovered;/* #696 review: the selected stream's last line (LastEmbedText) was written back (replaced or veiled), not passed through */static readonly HashSet<string> TwinEmbed=new HashSet<string>();
 static bool ForeignTwin(string text){if(String.IsNullOrWhiteSpace(text)||text.Length<24||text.Length>600)return false;if(System.Text.RegularExpressions.Regex.IsMatch(text,"[\u3040-\u30ff\u4e00-\u9fff]"))return false;return System.Text.RegularExpressions.Regex.IsMatch(text,"\\p{L}{2,}[,;]?[ \\t]+\\p{L}{2,}[,;]?[ \\t]+\\p{L}{2,}");}
 /* 2026-11-19 cache generation (native/megulithook/MeguLitEmbedWait.h): the hook caches every answer, also "unchanged", per
    generation. When anything that changes the answer changes (selected stream, mode, replacement, marks, glyph dots, skip,
    text window, the stream's hide state) the bridge bumps CommonSharedMem::hash (offset 16, unused upstream) and the hook
    drops its cache, so switching hiding on later still works. */
 static System.IO.MemoryMappedFiles.MemoryMappedFile EmbedMem;static System.IO.MemoryMappedFiles.MemoryMappedViewAccessor EmbedView;static long EmbedGen;static string EmbedState="";static bool EmbedGenNoted;static readonly object EmbedGenGate=new object();
 /* #696 review: the hook keeps every answer only 500 ms (MeguLitEmbedWait.h AnswerTtlMs), twins' hide answers too, so a pause past the 1.5 s twin window asks the bridge again. The selected stream's redraws then ask again as well; they are answered here from what the same line got under the same state (the selection, every switch in EmbedStateKey, LeaveGen, the generation the hook sees), without the work of a first answer (the skip-burst count, marks, status lines). Any change of state misses, as the hook's own cache did. Only the selected stream and non-empty answers: a twin is always decided again, an empty answer is often "not yet" (embedded translation pending, a skip burst).
    The line on screen is still the selected stream's line: a hit sets LastEmbedText, LastEmbedAt and LastEmbedCovered as the first answer did, so the twins of a line shown again (A, B, then A once more) are decided by A, not by B (#696 review). An answer that left them alone (glyph pass-through, a veil read back) leaves them alone again. */
 sealed class MemoAnswer{public string reply;public bool line,covered;}
 static readonly Dictionary<string,MemoAnswer> MemoAnswers=new Dictionary<string,MemoAnswer>();static string MemoState="";
 static string AnswerState(){try{return EmbedStateKey()+"|"+LeaveGen+"|"+Interlocked.Read(ref EmbedGen);}catch{return null;}}
 /* askedState: AnswerState() when the line was asked; an answer is remembered only if nothing changed since. line: the first answer set the selected line (LastEmbedText), covered: what it set LastEmbedCovered to */
 static void RememberAnswer(ThreadParam tp,string text,string reply,string askedState,bool line,bool covered){if(String.IsNullOrEmpty(reply))return;lock(Gate){if(tp.Key()!=Selected)return;string now=AnswerState();if(now==null||now!=askedState)return;if(MemoState!=now||MemoAnswers.Count>=4096){MemoAnswers.Clear();MemoState=now;}MemoAnswers[text]=new MemoAnswer{reply=reply,line=line,covered=covered};}}
 static bool AnswerFromMemo(ThreadParam tp,string text){lock(Gate){MemoAnswer m;if(tp.Key()!=Selected||MemoState!=AnswerState()||!MemoAnswers.TryGetValue(text,out m))return false;Luna_EmbedCallback(tp,text,m.reply);if(m.line){LastEmbedAt=DateTime.UtcNow;LastEmbedText=text;LastEmbedCovered=m.covered;}return true;}}
 static string EmbedStateKey(){lock(Gate){Candidate c=null;if(Selected!="")Candidates.TryGetValue(Selected,out c);return Selected+"|"+Enabled+"|"+Connected+"|"+SeparateTmpTarget+"|"+ScriptStringsOnly+"|"+ScriptStringsWait+"|"+ProfileSettled+"|"+ProfileMade+"|"+ReplacementEnabled+"|"+MarksMode+"|"+MarksPaused+"|"+GlyphAll+"|"+SkipHeld+"|"+EngineDialogHidden+"|"+LineStays+"|"+HookTarget.ChineseText+"|"+(c==null?"-":c.embed+"|"+c.hideOnly+"|"+c.glyphHide+"|"+c.gdiProbe);}}
 static void SyncEmbedGeneration(){if(!Connected)return;string key;try{key=EmbedStateKey();}catch{return;}lock(EmbedGenGate){if(key==EmbedState)return;try{if(EmbedView==null){EmbedMem=System.IO.MemoryMappedFiles.MemoryMappedFile.OpenExisting("EMBED_SHARED_MEM"+Pid);EmbedView=EmbedMem.CreateViewAccessor(16,8);}EmbedView.Write(0,++EmbedGen);EmbedState=key;}catch(Exception e){EmbedView=null;if(!EmbedGenNoted){EmbedGenNoted=true;Diagnostic("embed generation unavailable "+e.Message);}}}}
 /* 2026-11-20 how long the bridge takes to answer a line the game thread waits for (OnEmbed), reported every 30 s with the slowest line: the game-side histogram ("MeguLit embed waits") says the game waited, this one says whether the bridge was the slow part */
 static readonly long[] EmbedAnswerBuckets=new long[6];static long EmbedAnswerWorstTicks;static DateTime EmbedAnswerReported=DateTime.UtcNow;static readonly object EmbedAnswerGate=new object();
 internal static int EmbedAnswerBucket(double ms){return ms<1?0:ms<5?1:ms<20?2:ms<50?3:ms<100?4:5;}
 static void EmbedAnswerNote(long ticks){double ms=ticks*1000.0/System.Diagnostics.Stopwatch.Frequency;string line=null;lock(EmbedAnswerGate){EmbedAnswerBuckets[EmbedAnswerBucket(ms)]++;if(ticks>EmbedAnswerWorstTicks)EmbedAnswerWorstTicks=ticks;if((DateTime.UtcNow-EmbedAnswerReported).TotalSeconds>=30){EmbedAnswerReported=DateTime.UtcNow;line="embed answer ms <1:"+EmbedAnswerBuckets[0]+" <5:"+EmbedAnswerBuckets[1]+" <20:"+EmbedAnswerBuckets[2]+" <50:"+EmbedAnswerBuckets[3]+" <100:"+EmbedAnswerBuckets[4]+" >=100:"+EmbedAnswerBuckets[5]+" worst="+(EmbedAnswerWorstTicks*1000.0/System.Diagnostics.Stopwatch.Frequency).ToString("0.0");Array.Clear(EmbedAnswerBuckets,0,6);EmbedAnswerWorstTicks=0;}}if(line!=null)Diagnostic(line);}
 static void OnEmbed(string text,ThreadParam tp){long t0=System.Diagnostics.Stopwatch.GetTimestamp();try{OnEmbedAnswer(text,tp);}finally{EmbedAnswerNote(System.Diagnostics.Stopwatch.GetTimestamp()-t0);}HandWhole(text,tp);}
 /* 2026-12-26 (cloud runs of YU-RIS and CatSystem2 games: the reader's line came 0.1 s after the game would have shown its own first letter).
    The game asks what to write in place of its message before it draws any of it, and that question holds the whole message
    (WholeMessage). The same text comes a second time through the text host, which keeps every stream back until it has been quiet for a
    while: the line is read off the question, and the host's copy of it is dropped. Not while the player skips: those lines go by unread
    and the host's batches spare the reader most of them. */
 const int HandedMs=2000,HandedAgainMs=650;
 sealed class HandedText{public string key,text;public DateTime at;}
 static readonly List<HandedText> Handed=new List<HandedText>();static readonly Queue<Action> HandQueue=new Queue<Action>();static bool HandRunning;
 internal static Action<Action> HandDispatch=run=>ThreadPool.QueueUserWorkItem(_=>run());
 static void HandWhole(string text,ThreadParam tp){
  string code,name,packed=Packed(text??"");if(packed.Length==0||SkipHeld)return;
  lock(Gate){Candidate c;if(!Enabled||!Connected||tp.Key()!=Selected||!Candidates.TryGetValue(Selected,out c)||!WholeMessage(c))return;code=c.code;name=c.name;}
  lock(HandQueue){
   DateTime now=DateTime.UtcNow;string key=tp.Key();
   Handed.RemoveAll(h=>(now-h.at).TotalMilliseconds>HandedMs);
   bool again=Handed.Exists(h=>h.key==key&&h.text==packed&&(now-h.at).TotalMilliseconds<HandedAgainMs);
   Handed.Add(new HandedText{key=key,text=packed,at=now});
   if(again)return;/* the engine sets one message twice */
   HandQueue.Enqueue(()=>OnOutput(code,name,tp,text,true));
   if(HandRunning)return;HandRunning=true;
  }
  HandDispatch(RunHanded);
 }
 static void RunHanded(){for(;;){Action one;lock(HandQueue){if(HandQueue.Count==0){HandRunning=false;return;}one=HandQueue.Dequeue();}try{one();}catch(Exception e){Diagnostic("handed line failed "+e.Message);}}}
 /* the host's copy: one message, or several it took together. Anything else in it is news */
 static bool HandedAlready(ThreadParam tp,string text){
  lock(HandQueue){
   if(Handed.Count==0)return false;
   string rest=Packed(text??""),key=tp.Key();DateTime now=DateTime.UtcNow;var used=new List<HandedText>();
   foreach(var h in Handed)if(h.key==key&&(now-h.at).TotalMilliseconds<=HandedMs&&rest.StartsWith(h.text,StringComparison.Ordinal)){used.Add(h);rest=rest.Substring(h.text.Length);if(rest.Length==0)break;}
   if(used.Count==0||rest.Length>0)return false;
   foreach(var h in used)Handed.Remove(h);
   return true;
  }
 }
 /* draw.unityLines (native/megulithook/UnityLines.h): while the hook covers the dialogue component itself, the setters' and the
    printer's strings go back as they are: nothing of the game's text is rewritten, so there is no veil a typewriter could read
    back and no colour inside a line that could show through it. */
 static volatile bool UnityLinesOn,UnityLineStands;static string UnityLinePage="";static long UnityLineAt;
 static void UnityLinesInfo(string s){
  if(s=="ToMe_UNITYLINE on")UnityLinesOn=true;
  else if(s=="ToMe_UNITYLINE off"){UnityLinesOn=false;UnityLineStands=false;}
  else if(s!=null&&s.StartsWith("ToMe_UNITYLINE cells\tline\t",StringComparison.Ordinal)){string page=s.Split('\t')[2];if(page!=UnityLinePage){UnityLinePage=page;Interlocked.Exchange(ref UnityLineAt,DateTime.UtcNow.Ticks);}UnityLineStands=true;}
  else if(s=="ToMe_UNITYLINE lost"||s!=null&&s.StartsWith("ToMe_UNITYLINE gone\tline\t",StringComparison.Ordinal))UnityLineStands=false;
 }
 /* 2026-12-25 (Artemis, cloud run): the engine side says the sentence the selected stream gave last is still on the screen. The hints of the
    buttons the pointer went over counted as five sentences of another stream meanwhile, which was taken for the dialogue: the hide went off */
 static bool SelectedLineStands(){return UnityLineStands&&(LastSelectedLineAt.Ticks-Interlocked.Read(ref UnityLineAt))/10000.0>-1500;}
 /* 2026-12-25 (Artemis, cloud run): a backlog on a stream of its own tells pages of sentences. Three turns of the wheel counted as three lines
    of dialogue the selected stream did not give, and the reader stayed on the backlog's stream when the page closed. A page that holds two
    sentences the selected stream gave, or that moved on by some of what stood on it (sentences from before a save was loaded), is no new line */
 static readonly Queue<string> ToldLines=new Queue<string>();
 static string Packed(string text){var b=new System.Text.StringBuilder(text.Length);foreach(char c in text)if(!char.IsWhiteSpace(c))b.Append(c);return b.ToString();}
 static void Told(string text){string line=Packed(text);if(line.Length<5||line.Length>300||ToldLines.Contains(line))return;ToldLines.Enqueue(line);if(ToldLines.Count>200)ToldLines.Dequeue();}
 static bool ToldPage(string text){string page=Packed(text);int found=0;foreach(string line in ToldLines)if(line.Length<page.Length&&page.IndexOf(line,StringComparison.Ordinal)>=0&&++found==2)return true;return false;}
 static bool Scrolled(string before,string text){
  const int Shared=12;string a=Packed(before),b=Packed(text);
  if(a.Length<Shared||b.StartsWith(a,StringComparison.Ordinal))return false;/* a page that grows by its next sentence */
  for(int i=0;i+Shared<=a.Length;i++)if(b.IndexOf(a.Substring(i,Shared),StringComparison.Ordinal)>=0)return a!=b;
  return false;
 }
 /* so what a write-back into such a setter once broke (a colour of its own per character) says nothing about the component being covered */
 static bool UnsafeFor(string name,int role,string code){return !(UnityLinesOn&&(UnitySetter(code)||Printer(code)))&&Unsafe(name,role);}
 static bool UnityLinesAnswer(ThreadParam tp,string text){
  if(!UnityLinesOn)return false;
  bool selected;
  lock(Gate){
   Candidate candidate;
   if(!Candidates.TryGetValue(tp.Key(),out candidate)||!(UnitySetter(candidate.code)||Printer(candidate.code)))return false;
   Luna_EmbedCallback(tp,text,"");
   selected=tp.Key()==Selected;
   if(selected){ReplacementCallback=true;ReceivedText=true;}
  }
  if(selected)RememberStream();
  return true;
 }
 static void OnEmbedAnswer(string text,ThreadParam tp){SyncEmbedGeneration();
  bool redraw=false;
  if(NaninovelRedrawSite!=0)lock(Gate){
   Candidate story;
   redraw=NaninovelRedraw(tp,out story);
   if(redraw&&(!ReplacementRequested||HookTarget.ChineseKnown||!story.embed||story.hideOnly||!JapanesePrinterText(story,text))){
    Luna_EmbedCallback(tp,text,"");return;
   }
  }
  // An in-flight request from before a profile change must also preserve the original TMP string.
  if(SeparateTmpTarget||ScriptStringsOnly){Luna_EmbedCallback(tp,text,"");return;}
  {bool held;lock(Gate){Candidate copy;held=Candidates.TryGetValue(tp.Key(),out copy)&&ScriptStringsHeld(copy.name);}if(held){Luna_EmbedCallback(tp,text,"");return;}}
  // An indexed IET page has a Japanese counterpart even when the selected game language is Chinese.
  // Only this selected printer's verified body pieces may be hidden. The other streams keep their language policy.
  if(ArtemisPages!=null)lock(Gate){
   Candidate ietSource;
   if(tp.Key()==Selected&&Candidates.TryGetValue(Selected,out ietSource)&&ietSource.name=="EmbedArtemis"&&ietSource.embed&&!ietSource.hideOnly){
    bool body=ArtemisPages.BodyPiece(text,DateTime.UtcNow.Ticks/TimeSpan.TicksPerMillisecond);
    if(body)Interlocked.Increment(ref IetPagePieces);
    bool hide=body&&ReplacementRequested&&Enabled&&Connected&&!SkipHeld&&!EngineDialogHidden&&!LineStays;
    string reply=hide?SafeReply(ietSource.code,text,EmbedTextPolicy.HideSpoken(text),ietSource.name):"";
    Luna_EmbedCallback(tp,text,reply);EmbedBatch.Add(text,DateTime.UtcNow);
    LastEmbedText=text;LastEmbedAt=DateTime.UtcNow;LastEmbedCovered=reply.Length>0;
    if(LastEmbedCovered){LastReplaceAt=LastEmbedAt;ReplacementCallback=true;ReceivedText=true;}
    Diagnostic("IET "+(LastEmbedCovered?"hidden":"preserved")+" chars="+text.Length);
    return;
   }
  }
  if(GuestAnswer(tp,text))return;
  if(UnityLinesAnswer(tp,text))return;
  if(AnswerFromMemo(tp,text))return;if((tp.Key()==Selected||redraw)&&DialogueLike(text)){bool wasZh=HookTarget.ChineseText;HookTarget.ConfirmJapanese(text);if(HookTarget.ChineseText!=wasZh){lock(Gate)MarkAllEmbedDirty();ScheduleEmbedSync();}}
  string askedState=AnswerState();
  if(GlyphAll&&Selected!=""&&tp.Key()==Selected&&GlyphAllOk(text)){ReportWriteback(tp,text,false);GlyphLine(text);GlyphDrain(8);try{Luna_EmbedCallback(tp,text,text);}catch(Exception e){Diagnostic("glyph dots embed passthrough failed "+e.Message);return;}RememberAnswer(tp,text,text,askedState,false,false);lock(Gate){ReceivedText=true;ReplacementCallback=true;}RememberStream();/* the next launch pre-selects this stream before the first line, so caching engines never rasterise a real dialogue glyph */return;}
  lock(Gate){
   Candidate candidate;
   if(!redraw){
   /* 2026-11-13 (9-nine in English: the Japanese came from the multi-language container stream, the game drew the English
      line through another stream, TextRender, so hiding the selected stream left the English on screen). With the game set
      to another language, the line it draws is the foreign twin of the selected line: a Latin prose line (no kana or kanji)
      on another writable stream within 1.5 s of the selected stream's line (embed or source) is hidden too, and so are its redraws. */
   if(ReplacementEnabled&&Enabled&&Connected&&tp.Key()!=Selected&&Selected!=""&&Candidates.TryGetValue(tp.Key(),out candidate)&&candidate.embed&&candidate.role!=2&&ForeignTwin(text)){
    DateTime twinNow=DateTime.UtcNow;bool twin=text==LastTwinText||Math.Abs((twinNow-LastSourceAt).TotalMilliseconds)<1500||Math.Abs((twinNow-LastEmbedAt).TotalMilliseconds)<1500;if(!twin)Diagnostic("foreign line not near the selected line "+candidate.name+" chars="+text.Length);
    string hidden=twin?EmbedTextPolicy.Hide(text):"";
    if(hidden.Length>0&&hidden!=text){LastTwinText=text;Luna_EmbedCallback(tp,text,hidden);Diagnostic("foreign twin hidden "+candidate.name+" chars="+text.Length);return;}
   }
   /* E609 Japanese twin: hidden like the selected line while the selected stream itself is written back *//* #696 review: only when the selected stream's line was written back itself (LastEmbedCovered): a line it passed through (a skip burst) leaves its twins alone too, so does the text window hidden (EngineDialogHidden) */if(tp.Key()!=Selected&&JaTwins.Contains(tp.Key())){Candidate sel;if(ReplacementEnabled&&Enabled&&Connected&&LastEmbedCovered&&!SkipHeld&&!EngineDialogHidden&&Candidates.TryGetValue(tp.Key(),out candidate)&&Candidates.TryGetValue(Selected,out sel)&&!sel.hideOnly&&((DateTime.UtcNow-LastEmbedAt).TotalMilliseconds<1500||(DateTime.UtcNow-JaTwinHiddenAt).TotalMilliseconds<1500)&&Bare(text)==Bare(LastEmbedText)/* E610 (live DDLC Plus: the twin StartText(string,...) overload calls the selected StartText overload; blanking it first handed the selected stream nothing but spaces and the line was lost): only after the selected stream wrote this line back. One call is one frame: the whole line, never a part of it (a typewriter that reads its text back and appends would build on blanks). JaTwinHiddenAt keeps a typewriter longer than 1.5 s hidden, for this line only. */){int crowd=TwinCrowd(tp.Key(),DateTime.UtcNow);if(crowd>2){Luna_EmbedCallback(tp,text,"");/* #696 review: exactly three is Aokana's two and a backlog row, cover mode for this run; a fourth is the many-context box of E560, remembered as ManyUnityContexts does. The selected stream's own embed is not in the gate, so the count goes on after the third put it in cover mode */if(crowd==3){Diagnostic("three japanese twins write the shown line; cover mode for this run (not remembered)");QueueMarkUnsafe("japanese-twin-crowd",false);}else if(crowd==4){Diagnostic("four japanese twins write the shown line; cover mode remembered");RememberUnsafe(sel,"japanese-twin-crowd");}return;}if(!sel.embed){Luna_EmbedCallback(tp,text,"");return;}string twinHidden=UnitySetter(candidate.code)?EmbedTextPolicy.UnityVeil(text):EmbedTextPolicy.Hide(text);/* 2026-11-21 Aokana: a typewriter frame colours each character itself (<color=#6e6e6e><alpha=#ff>「おい、泣<alpha=#eb>く…), so no outer colour hides it. It rebuilds the frame from its own line every time and never reads the text back, so its characters are blanked and every tag and alpha stays as it was. */if(twinHidden.Length==0&&UnitySetter(candidate.code)&&EmbedTextPolicy.HasInnerColor(text))twinHidden=EmbedTextPolicy.Hide(text);twinHidden=SafeReply(candidate.code,text,twinHidden,candidate.name);if(twinHidden.Length>0&&twinHidden!=text){Luna_EmbedCallback(tp,text,twinHidden);JaTwinHiddenAt=DateTime.UtcNow;/* once per line: a typewriter asks for every frame */string line=Bare(LastEmbedText);if(line!=JaTwinHiddenLine){JaTwinHiddenLine=line;Diagnostic("japanese twin hidden "+candidate.name+" chars="+text.Length);}return;}}/* #696 review: a twin the gate does not let through is left as it is. Only TwinCrowd counts twins: ManyUnityContexts would take Aokana's own two (the second setter and the typewriter) for a many-context box and remember cover mode for every later launch */Luna_EmbedCallback(tp,text,"");return;}if(ReplacementEnabled&&Enabled&&Connected&&tp.Key()!=Selected&&ManyUnityContexts(tp.Key(),text)){Luna_EmbedCallback(tp,text,"");Diagnostic("several contexts of the selected Unity setter write the shown box; embed marked unsafe (cover mode)");UnitySiblings.Clear();QueueMarkUnsafe("unity-many-contexts");return;}
   }
   // Apply the story printer's normal write policy, but answer and cache only for the actual caller.
   if(!ReplacementEnabled||!Enabled||!Connected||
      (redraw?!NaninovelRedraw(tp,out candidate)||candidate.hideOnly:tp.Key()!=Selected||!Candidates.TryGetValue(tp.Key(),out candidate))||!candidate.embed){
    Luna_EmbedCallback(tp,text,"");return;
   }
   /* draw.unityComponents: the Unity text plugin hides this NGUI label itself; the stream is only read */
   if(EmbedTextPolicy.UnityPluginHides(candidate.code,ProfileUnityPluginHides)){Luna_EmbedCallback(tp,text,"");return;}
   {string piece=GlyphPieceReply(candidate.name,text,SkipHeld||EngineDialogHidden||LineStays);if(piece!=null){EmbedBatch.AddPiece(text,DateTime.UtcNow);Luna_EmbedCallback(tp,text,piece);LastEmbedCovered=piece.Length>0;Diagnostic("glyph piece "+(piece.Length>0?"hidden ":"passthrough ")+candidate.name+" chars="+text.Length);return;}}
   if(ProfileNumberedOptions&&NumberedRow(text)){EmbedBatch.Add(text,DateTime.UtcNow);Luna_EmbedCallback(tp,text,"");Diagnostic("option left to the game "+Json.Serialize(text));return;}
   EmbedBatch.Add(text,DateTime.UtcNow);if(WholeCalls(candidate.code))EmbedBatch.Known(text);
   bool printer=Printer(candidate.code);
   bool veil=!printer&&UnitySetter(candidate.code);
   /* E560: the game handed our veil back (its typewriter reads Text.text and appends): it builds on what it reads, which froze
      月に寄りそう乙女の作法. The original goes back unveiled and writeback stops for this stream (cover mode). */
   if(veil&&text.IndexOf(EmbedTextPolicy.UnityVeilOpen,StringComparison.Ordinal)>=0){Luna_EmbedCallback(tp,text,EmbedTextPolicy.Unveil(text));RememberAnswer(tp,text,EmbedTextPolicy.Unveil(text),askedState,false,false);Diagnostic(candidate.name+" reads its text back (veil returned); embed marked unsafe (cover mode)");QueueMarkUnsafe("unity-readback");return;}string replacement=printer?HideNaninovel(text):veil?EmbedTextPolicy.UnityVeil(text):MarksMode&&MarksLive()?EmbedTextPolicy.Mark(text):EmbedTextPolicy.Hide(text);/* 2026-11-19 (live 素晴らしき日々, BGI 「やっぱり……いい女には、」「たばこと」「屋上と」「…似合うのよ」): a short piece is a label to Hide, but an all-hiragana one was a line to the reader (drawn twice) and one inside an open 「 was lost from the reader and left to the game. SpokenPiece is the one rule for both sides: such a piece is a line, drawn by the reader and hidden in the game */if(replacement.Length==0&&!printer&&!veil&&!(MarksMode&&MarksLive())&&SpokenPiece(text))replacement=EmbedTextPolicy.HideSpoken(text);
   if(veil&&replacement.Length==0&&EmbedTextPolicy.HasInnerColor(text)&&EmbedTextPolicy.Hide(EmbedTextPolicy.Unveil(text)).Length>0){Diagnostic(candidate.name+" colours each character itself: the Unity veil cannot hide it; embed marked unsafe (cover mode)");Luna_EmbedCallback(tp,text,"");QueueMarkUnsafe("unity-colour-reveal");return;}
   /* E320 (魔法使いの夜): the game stopped with "Micro Thread ... [0x80000012]" right after a skip burst that was written back line by line (several lines within 2-40 ms). While the game skips, its lines go back unchanged; hiding resumes at the first line read at normal speed; a redraw of the same line is not a burst. */
   DateTime embedNow=DateTime.UtcNow;bool quick=(embedNow-LastDecidedAt).TotalMilliseconds<250&&text!=LastEmbedText&&!TypewriterStep(LastEmbedText,text);BurstRun=quick?BurstRun+1:0;bool burst=quick&&(SkipHeld||BurstRun>=BurstSkipLines);LastDecidedAt=LastEmbedAt=embedNow;LastEmbedText=text;LastEmbedCovered=false;
   /* (user 2026-11-12: サイコロジック closed with a text-size error while skipping; "never let this reach other games") the skip
      guard is no longer typemoon-only: while any game skips, its lines go back unchanged and nothing is written. */
   if(LineStays)replacement="";
   if((EngineDialogHidden||EngineScriptStopped)&&replacement.Length>0){replacement="";Diagnostic(candidate.name+(EngineDialogHidden?" art text (text window hidden) goes back unchanged":" text drawn while the script stands goes back unchanged"));}
   /* the one exception to E463 below: a stream listed in hide.skipHidden (its hide never writes the game's string) keeps its hide through a skip, so the line the game stops on is hidden already; [] (every game without the key) = this line does nothing */
   bool skipHidden=burst&&replacement.Length>0&&SkipKeepsHidden(candidate.name);if(skipHidden){burst=false;if(!SkipHiddenNoted){SkipHiddenNoted=true;Diagnostic(candidate.name+" skip burst: lines stay hidden (hide.skipHidden), answered at once");}}else if(!burst)SkipHiddenNoted=false;
   if(burst&&replacement.Length>0){replacement="";if(!SkipNoted){SkipNoted=true;Diagnostic(candidate.name+" skip burst: lines go back unchanged until the game stops skipping");}}else if(!burst)SkipNoted=false;
   if(!printer&&replacement.Length>0&&IsSharedResourceStream(candidate.name)&&!IsCurrentDialogue(text))replacement="";
   if(replacement.Length>0&&EmbedTextPolicy.Unreadable(text)&&SelectedReadableRun<2){replacement="";Diagnostic(candidate.name+" unreadable line goes back unchanged chars="+text.Length);}
   replacement=RawBlankReply(replacement,printer,veil,MarksMode&&MarksLive());
   replacement=SafeReply(candidate.code,text,replacement,candidate.name);
   Luna_EmbedCallback(tp,text,replacement==text?"":replacement);LastEmbedCovered=replacement.Length>0&&replacement!=text;RememberAnswer(tp,text,replacement==text?"":replacement,askedState,true,LastEmbedCovered);
   if(MarksMode&&!MarksPaused&&replacement.Length>0&&replacement!=text)MarksLine("embed",text,replacement);
   Diagnostic("guarded "+(replacement.Length==0||replacement==text?"passthrough ":"replace ")+candidate.name+" chars="+text.Length+(replacement.Length==0?" raw="+Json.Serialize(text.Length>160?text.Substring(0,160):text):""));
   if(replacement.Length==0||replacement==text)return;
   LastReplaceAt=DateTime.UtcNow;ReplacementCallback=true;ReceivedText=true;RememberStream();Status("已收到内嵌原文并应答替换；画面效果待验证");
  }
 }

 // Unity games create one stream per String call site; the selected and embeddable ones go first and the list is
 // capped so one status line stays small.
 static void List(){var result=new List<object>();var items=new List<KeyValuePair<string,Candidate>>(Candidates);items.Sort((a,b)=>((b.Key==Selected?2:0)+(b.Value.embed?1:0)).CompareTo((a.Key==Selected?2:0)+(a.Value.embed?1:0)));if(items.Count>80)items.RemoveRange(80,items.Count-80);foreach(var item in items){var c=item.Value;if(c.role==2||c.role==3)continue;result.Add(new{id=item.Key,name=c.name,code=c.code,sample=c.sample,embeddable=c.embed,textTarget=SeparateTmpTarget&&TmpTextTarget(c),hideTrying=item.Key==Selected&&c.gdiProbe&&!c.hideOnly&&(ReplacementEnabled||ProbeWanted)&&!GlyphCached,hideOnly=c.hideOnly,selected=item.Key==Selected,drawSkipped=item.Key==Selected?Interlocked.Read(ref DrawSkipped):0});}Emit(new{type="hookThreads",hookThreads=result});}
 /* E578 hide probe (live beta38, ダストマニア: the reader stays in read mode for a stream that cannot write back, so replacement was never
   enabled and neither the GDI hide nor the glyph hide ever ran): while the reader still wants the game text hidden it sends probe on;
   the selected stream the GDI hide probes (GdiProbeable) is then switched on in the game without replacement. A reported hidden draw
   (GdiHideHit) makes it hide-only, the reader sees an embeddable stream and enables replacement as for any other engine. */
static volatile bool ProbeWanted;
static void ConvertedOff(){if(ProfileConvertedGpu&&!ReplacementEnabled&&!ProbeWanted&&!GpuWanted())GpuDisarm();}
static void Probe(){if(HookTarget.ChineseText)return;bool on;string name;lock(Gate){Candidate c;if(!Connected||!Enabled||Selected==""||!Candidates.TryGetValue(Selected,out c)||!c.gdiProbe)return;on=(ReplacementEnabled||ProbeWanted)&&(!DotsOwn(c)||YurisGdiOwn(Selected));name=c.name;MarkEmbedDirty(Selected);}FlushEmbedSync();Diagnostic("hide probe "+(on?"on ":"off ")+name);}
static void Deactivate(string reason){if(WaitHook!=null)WaitHook.Disable();lock(Gate){ReplacementEnabled=false;ReplacementCallback=false;if(Selected!="")MarkEmbedDirty(Selected);foreach(var k in JaTwins)MarkEmbedDirty(k);foreach(var k in TwinEmbed)MarkEmbedDirty(k);}FlushEmbedSync();Diagnostic("replacement disabled; reason="+reason+"; selected="+Selected);GlyphOff();SyncGpuHoldKnown();LayersGiveWay(reason);Status("原文清空已关闭；所选文本流仍可读取");}
 /* GDI hide (MeguLitHook MeguLitGdiHide.h): a selected dialogue stream that cannot write back is still switched on in the game,
    so the hook DLL can leave out the GDI text calls (TextOut/ExtTextOut/DrawText) that draw that line (BRUNS: libscr.dll TextOutW).
    Engine-agnostic. The stream becomes hide-only only after the DLL reports a hidden string ("MeguLit_GDIHIDE hit"),
    so engines that do not draw through GDI keep today's behaviour. */
 static bool Armed(Candidate c){return c!=null&&(c.embed||c.gdiProbe);}
 /* 2026-11-20 (#470, a game read only through kernel32 MultiByteToWideChar/WideCharToMultiByte: "游戏界面没有文字了只有标点符号"): a string conversion or C runtime copy is not a draw call; the game uses its output for everything (script, paths, every string it draws), so blanking it there left only punctuation on screen. Only text the game draws or measures (gdi32/user32/dwrite/d2d1 and engine hooks) may be probed for hiding. */
static bool ConversionHook(string code){return System.Text.RegularExpressions.Regex.IsMatch(code??"",@"(?i):(kernel32|kernelbase|msvcr\w*|msvcp\w*|ucrtbase|vcruntime\w*)\.dll:");}
/* 2026-12-25 (an OpenGL game read through WideCharToMultiByte: every line read and translated, none hidden, the GPU layer hooked and never
   told a line): a conversion's output is never blanked, but that it was called with the line says that the line is about to be drawn. The GPU
   layer leaves out draw calls of the picture and touches no string, so it can take its line from such a stream. The stream stays read-only:
   it never becomes a probe (gdiProbe) nor hide-only. hide.gpuByConvertedText, and only while the original is to be hidden */
static volatile bool ProfileConvertedGpu;
static bool ConvertedLine(Candidate c){return ProfileConvertedGpu&&(ReplacementEnabled||ProbeWanted)&&c!=null&&!c.embed&&ConversionHook(c.code)&&c.role!=2&&c.role!=3&&!LoadUnsafe().ContainsKey(UnsafeKey(c.name,c.role));}
static bool GdiProbeable(Candidate c){return c!=null&&!c.embed&&!ConversionHook(c.code)&&!LiveGuestStream(c.code)&&c.role!=2&&c.role!=3&&!LoadUnsafe().ContainsKey(UnsafeKey(c.name,c.role));}
 static void GdiHideHit(string info){Candidate c;lock(Gate){if(Selected==""||!Candidates.TryGetValue(Selected,out c)||!c.gdiProbe||c.embed)return;c.embed=true;c.hideOnly=true;List();}Diagnostic("gdi hide confirmed for "+c.name+" "+c.code+": hide-only ("+info+")");}
 static bool OldBgiCharHook(Candidate c){return c!=null&&c.name=="BGI"&&c.code!=null&&c.code.StartsWith("H")&&c.code.EndsWith(":BGI.exe",StringComparison.OrdinalIgnoreCase)&&String.Equals(BoundProcess,"BGI",StringComparison.OrdinalIgnoreCase);}
 /* E560 (月に寄りそう乙女の作法 froze when the selection followed a new context): LunaHost's UseEmbed waits for the game's hook,
    and a game thread inside our embed callback waits for Gate, so UseEmbed is called only after Gate is released. */
 static void Select(string id,bool readHistory=true){try{lock(Gate){
  Candidate requested;
  if(NaninovelRedrawSite!=0&&Candidates.TryGetValue(id,out requested)&&requested.tp.ctx==NaninovelRedrawSite){
   foreach(var story in Candidates.Values)if(NaninovelPrinterPair(story,requested)){id=story.tp.Key();break;}
  }
  if(id!=Selected)LeaveSelected();
  if(id!=Selected||!Enabled)EndGdiPages();
  Candidate c;if(!Candidates.TryGetValue(id,out c)||c.tp.processId!=Pid){
   // LeaveSelected ended startup when the requested stream disappeared.
   SyncGpuRenderers();
   throw new Exception("请选择支持内嵌的对话文本流");
  }SelectGen++;if(Selected==id&&Enabled){SyncGpuRenderers();MarkAllEmbedDirty();List();Diagnostic("select retained id="+id+" replacement="+ReplacementEnabled);Status("文本流已选择；"+(ReplacementEnabled&&c.embed?"等待内嵌替换回调":"仅读取，不清空游戏原文"));return;}if(Selected!="")MarkEmbedDirty(Selected);EmbedBatch.Clear();Selected=id;Enabled=true;c.cadence.Reset();ReceivedText=false;ReplacementCallback=false;/* E417 old BGI: the per-character hook of the stream chosen as dialogue can blank its own glyphs (MeguLitHook BGI1Text); it can hide but not write a translation, and only the selected dialogue stream is ever switched on */if(!c.embed&&OldBgiCharHook(c)){c.embed=true;c.hideOnly=true;Diagnostic("old BGI character hook "+c.code+": hide-only (glyphs blanked, no write-back)");}if(GdiProbeable(c)){c.gdiProbe=true;Diagnostic("gdi hide probe on "+c.name+" "+c.code);}if(WholeMessage(c)||ReaderFlushDelay(c,GlyphAll,GpuPageOn)==180)FlushFit();SyncGpuRenderers();MarkEmbedDirty(id);SaveSelection(c);List();Diagnostic("select id="+id+" name="+c.name+" embed="+c.embed+" replacement="+ReplacementEnabled);}Status("文本流已选择；"+(ReplacementEnabled&&Candidates[id].embed?"等待内嵌替换回调":"仅读取，不清空游戏原文"));if(readHistory)Rescan();}finally{FlushEmbedSync();}}
 static void OnConnect(uint pid){if(pid!=Pid)return;Connected=true;ReattachHooks();ApplySettings();StartGuard();
  lock(Gate){
   if(!Quit&&GpuRendererDisconnected){GpuRendererDisconnected=false;SyncGpuRenderers();}
   if(Selected!="")MarkEmbedDirty(Selected);
  }
  FlushEmbedSync();Status("进程已附加，等待对话流与实际文本");
 }
 static void OnDisconnect(uint pid){if(pid!=Pid)return;
  CatalogClear();
  // Restore the game text before waiting for the process or collecting crash evidence.
  lock(Gate){GpuRendererDisconnected=true;SyncGpuRenderers();}
  CheckCrash();try{if(GameProcess!=null&&GameProcess.WaitForExit(1500)){TextPathCanary.Exited(GameProcess.ExitCode);CrashWitnessCollect(Pid,unchecked((uint)GameProcess.ExitCode));}}catch{}
  lock(Gate){EndGdiPages();Connected=false;Enabled=false;ReceivedText=false;ReplacementCallback=false;Quit=true;NaninovelPrinterAddress=0;SyncGpuRenderers();}
  Status("游戏连接已断开，Hook 清空已停止");
 }
 static bool IsSharedResourceStream(string name){return String.Equals(name,"EmbedLeaf",StringComparison.OrdinalIgnoreCase)||String.Equals(name,"Leaf",StringComparison.OrdinalIgnoreCase);}
 // Leaf/EmbedLeaf pass dialogue and resource names (grp.pak, "grp,", tone curves) through one hook point. Only strings that
 // read as dialogue are replaced; every other string goes back to the engine unchanged (E213, after E212 made it read-only).
 // Shared streams also draw the game's own backlog. Only the newest line (and its redraws) is replaced; a line seen
 // before that is no longer the newest is a backlog entry and is left intact.
 static string LatestLeaf="";static DateTime LatestLeafAt;static string Norm(string s){return System.Text.RegularExpressions.Regex.Replace(s??"",@"s|　","");}static bool Same(string a,string b){a=Norm(a);b=Norm(b);return a.Length>0&&(a==b||a.Contains(b)||b.Contains(a));}
 static readonly Dictionary<string,bool> SeenDialogue=new Dictionary<string,bool>();static string LatestDialogue="";
 static bool IsCurrentDialogue(string text){if(text==LatestDialogue)return true;if(SeenDialogue.ContainsKey(text))return false;if(SeenDialogue.Count>2000)SeenDialogue.Clear();SeenDialogue[text]=true;LatestDialogue=text;return true;}
 static bool IsDialogueText(string text){return EmbedTextPolicy.Hide(text).Length>0||EmbedTextPolicy.Container(text);}
 // E215 self-healing embed guard, for every engine: if the game opens an error dialog (#32770) within 20 s of an answered
 // replacement, or exits with a failure code within 30 s of one, the selected stream's writeback is switched off at once
 // and remembered for this game (cache\embed-unsafe.json); reading continues. The user sees at most one error, once.
 static DateTime LastReplaceAt=DateTime.MinValue;static Thread Guard;static Process GameProcess;
 delegate bool EnumWindowsProc(IntPtr hwnd,IntPtr lparam);
 [DllImport("user32.dll")]static extern bool EnumWindows(EnumWindowsProc callback,IntPtr lparam);
 [DllImport("user32.dll")]static extern bool IsWindowVisible(IntPtr hwnd);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)]static extern int GetClassName(IntPtr hwnd,System.Text.StringBuilder text,int max);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)]static extern int GetWindowText(IntPtr hwnd,System.Text.StringBuilder text,int max);
 // E215.2: only a dialog that actually reports an error counts. The game's own dialogs (quit confirmation, settings)
 // also use #32770 and are titled with the game name; one of those disabled CLANNAD HD's working stream.
 delegate bool EnumChildProc(IntPtr hwnd,IntPtr lparam);
 [DllImport("user32.dll")]static extern bool EnumChildWindows(IntPtr parent,EnumChildProc callback,IntPtr lparam);
 static string DialogText(IntPtr dialog){var all=new System.Text.StringBuilder();var title=new System.Text.StringBuilder(256);GetWindowText(dialog,title,256);all.Append(title).Append(' ');EnumChildProc child=(h,l)=>{var t=new System.Text.StringBuilder(512);GetWindowText(h,t,512);if(t.Length>0)all.Append(t).Append(' ');return true;};EnumChildWindows(dialog,child,IntPtr.Zero);GC.KeepAlive(child);return all.ToString().Trim();}
 /* A Shift-JIS game on a Chinese-locale system shows its message box as GBK mojibake ("僥僉僗僩撪晹僄儔乕" is テキスト内部エラー):
    the text is also read back through code page 936 -> 932 before matching. */
 internal static string Unmojibake(string text){try{if(String.IsNullOrEmpty(text))return "";var gbk=System.Text.Encoding.GetEncoding(936,System.Text.EncoderFallback.ExceptionFallback,System.Text.DecoderFallback.ReplacementFallback);return System.Text.Encoding.GetEncoding(932).GetString(gbk.GetBytes(text));}catch{return "";}}
 internal static bool IsErrorDialog(string text){return ErrorWords(text)||ErrorWords(Unmojibake(text));}
 static bool ErrorWords(string text){return System.Text.RegularExpressions.Regex.IsMatch(text??"",@"エラー|不正|失敗|例外|異常|短すぎ|長すぎ|見つかりません|できません|致命|错误|異常終了|error|exception|fail|invalid|too long|access violation|runtime",System.Text.RegularExpressions.RegexOptions.IgnoreCase);}
 static string UnsafeFileFor,SessionFileFor;/* TwinAnswerSelfTest's own files */static string UnsafeFile(){return UnsafeFileFor??Under("cache","embed-unsafe.json");}
 static string UnsafeExe;/* E477: learned per game folder, not per process name */static string UnsafeKey(string name,int role){if(UnsafeExe==null){string exe="";try{exe=BoundExe();}catch{}if(exe=="")return EmbedTextPolicy.UnsafeKey(BoundProcess,"",name,role);UnsafeExe=exe;}return EmbedTextPolicy.UnsafeKey(BoundProcess,UnsafeExe,name,role);}
 static Dictionary<string,object> UnsafeMemo;static int UnsafeWrites;static readonly object UnsafeMemoGate=new object();
 static Dictionary<string,object> LoadUnsafe(){lock(UnsafeMemoGate){if(UnsafeMemo!=null)return new Dictionary<string,object>(UnsafeMemo);}try{string f=UnsafeFile();if(File.Exists(f)){var v=Json.Deserialize<Dictionary<string,object>>(File.ReadAllText(f));if(v!=null)return v;}}catch{}return new Dictionary<string,object>();}
 /* E320: an entry only counts under the hiding rules it was learned with; 魔法使いの夜 was marked unsafe while every ruby line went back unchanged. */static bool Unsafe(string name,int role){object v;if(!LoadUnsafe().TryGetValue(UnsafeKey(name,role),out v))return false;var d=v as Dictionary<string,object>;object p;if(d==null||!d.TryGetValue("policy",out p))return false;try{return Convert.ToInt32(p)>=EmbedTextPolicy.Version;}catch{return false;}}
 static void RememberUnsafe(Candidate c,string reason){var all=LoadUnsafe();all[UnsafeKey(c.name,c.role)]=new Dictionary<string,object>{{"reason",reason},{"at",DateTime.UtcNow.ToString("o")},{"policy",EmbedTextPolicy.Version}};string unsafeJson=Json.Serialize(all),unsafeFile=UnsafeFile();lock(UnsafeMemoGate){UnsafeMemo=all;UnsafeWrites++;}DiskLater(()=>{try{File.WriteAllText(unsafeFile,unsafeJson);}catch{}lock(UnsafeMemoGate){if(--UnsafeWrites==0)UnsafeMemo=null;}});}
 static long SelectGen;
 /* #696 review: counts selections left (LeaveSelected), not reselections. A pending embedded translation is bound to it: an answer for a stream that was left (A->B, also A->B->A) is dropped, while reselecting the same stream (sourceLanguage, the UI sending the same id again) keeps the native wait on and its answer still goes back. */
 static long LeaveGen;
 static Action<Action> QueueUnsafeWork;
 /* #696 review: caller holds Gate; bind queued cover-mode work to the stream and selection generation at trigger time */
 static void QueueMarkUnsafe(string reason,bool remember=true){string target=Selected;long gen=SelectGen;Action work=()=>MarkUnsafe(reason,remember,target,gen);var q=QueueUnsafeWork;if(q!=null)q(work);else ThreadPool.QueueUserWorkItem(_=>work());}
 static void MarkUnsafe(string reason,bool remember=true,string expectedSelected=null,long expectedGen=0){Candidate c;lock(Gate){if(Selected==""||(expectedSelected!=null&&(Selected!=expectedSelected||SelectGen!=expectedGen))||!Candidates.TryGetValue(Selected,out c)||!c.embed)return;c.glyphHide=false;c.embed=false;c.guestWriter=false;if(c.gdiProbe){c.gdiProbe=false;c.hideOnly=false;}/* #696 review: its twins stop writing back too, so they no longer wait for the bridge on every line. They stay twins: a crowd goes on counting them, JaTwinHit adds none while covered, and Select forgets them */MarkEmbedDirty(Selected);foreach(var k in JaTwins)MarkEmbedDirty(k);ReplacementCallback=false;/* remember: later launches start in cover mode; a twin crowd is for this run only */if(remember)RememberUnsafe(c,reason);List();}
  ScheduleEmbedSync();Diagnostic("embed-guard disabled writeback "+c.name+" role "+c.role+": "+reason);GlyphOff();Emit(new{type="hookEmbedUnsafe",name=c.name,role=c.role,reason=reason});Status(remember?"游戏在内嵌替换后报错，已自动停用这个文本流的写回并记住；继续读取文字":"多个文本流同时写出当前这句，已停用这个文本流的写回；继续读取文字");}
 static void StartGuard(){if(Guard!=null)return;try{GameProcess=Process.GetProcessById((int)Pid);}catch{}var seen=new HashSet<IntPtr>();bool first=true;
  Guard=new Thread(()=>{while(!Quit){try{var now=new List<IntPtr>();EnumWindowsProc callback=(h,l)=>{uint owner;GetWindowThreadProcessId(h,out owner);if(owner==Pid&&IsWindowVisible(h)){var cls=new System.Text.StringBuilder(64);GetClassName(h,cls,64);if(cls.ToString()=="#32770")now.Add(h);}return true;};EnumWindows(callback,IntPtr.Zero);GC.KeepAlive(callback);
   foreach(IntPtr h in now){if(seen.Add(h)&&!first&&(DateTime.UtcNow-LastReplaceAt).TotalSeconds<20){string text=DialogText(h);if(IsErrorDialog(text))MarkUnsafe("error dialog \""+(text.Length>120?text.Substring(0,120):text)+"\"");if(KrkrHide!=null&&!KrkrHideBroken&&IsErrorDialog(text)){KrkrHideBroken=true;try{KrkrHide.Reset();}catch{}Diagnostic("krkr invisible drawing stopped for this run: the game showed an error");}else Diagnostic("embed-guard ignored dialog \""+(text.Length>120?text.Substring(0,120):text)+"\"");}}first=false;}catch{}Thread.Sleep(400);}});
  Guard.IsBackground=true;Guard.Start();}
 static void CheckCrash(){try{if(GameProcess==null||(DateTime.UtcNow-LastReplaceAt).TotalSeconds>30)return;if(!GameProcess.WaitForExit(1500))return;int code=GameProcess.ExitCode;if(code!=0)MarkUnsafe("game exited with 0x"+code.ToString("x8")+" shortly after a replacement");}catch{}}
 static void OnCreate(string code,string name,ThreadParam tp,bool embed){if(tp.processId==Pid)GpuLineComing(tp.Key(),true);if(tp.processId==Pid&&KeepName(code,name))LiveSave();CreateStream(code,HookName(code,name),tp,embed,false);}
 static void CreateStream(string code,string name,ThreadParam tp,bool embed,bool announced){if(tp.processId!=Pid||NaninovelUiCode(code)||SadisticPageRedraw(name,tp))return;
  /* the hook now reports the stream the bridge announced from the Seed's story call site (AnnounceNaninovelStory): it is already there */
  if(!announced){bool known=false;lock(Gate){Candidate c;if(Candidates.TryGetValue(tp.Key(),out c)&&c.announced&&(c.guestSite==null||embed&&c.name==name&&c.code==code)){c.announced=false;known=true;}}if(known){Diagnostic("thread "+name+" "+code+" embed="+embed+": announced before its first line");return;}}
  /* 2026-12-08 an emulator stream (:JIT:<emulator>) writes into the game's own string only when the profile turns it on (core/profiles
     source.emulatorGuestWrite, off by default): off, it stays read-only and the hook reads and filters exactly as before (GuestTextHook.h) */
  // PPSSPP retains the creation-time policy.
  bool liveGuest=LiveGuestStream(code);
  if(!liveGuest&&embed&&EmulatorStream(code)&&!ProfileEmulatorGuestWrite)embed=false;
  int role=EmbedTextPolicy.Role(embed,tp.ctx2);
  // GuestNameSplit is a read-only side stream, so it has no EMBED_ABLE role.
  if(liveGuest&&tp.ctx2==0x4E414D45&&code.EndsWith(":JIT:YUZU",StringComparison.Ordinal))role=2;
  // AVG32's streams cannot write back; what each character is comes from the engine (native/megulithook/Avg32Body.h).
  if((name=="avg3216d"||name=="avg3217d")&&tp.ctx2>=1&&tp.ctx2<=3)role=(int)tp.ctx2;
  if(embed&&!EmbedTextPolicy.Writable(role)){embed=false;Diagnostic("role "+role+" "+name+" read-only: the engine marks it as name/other text, not the displayed dialogue");}if(embed&&UnsafeFor(name,role,code)){embed=false;Diagnostic("embed unsafe (learned) "+name+" role "+role+": read-only");}if(IsSharedResourceStream(name)){bool first=!SharedResourceStream;SharedResourceStream=true;Diagnostic("shared stream "+name+": dialogue-only embed");if(first&&Connected)ApplySettings();}if(tp.processId!=Pid)return;if((code??"").Contains(":Naninovel.UI:RevealableText:SetTextValue:"))name="Naninovel:RevealableText.SetTextValue";
  lock(Gate){
   bool guestWriter=liveGuest&&embed;
   GuestSite guestSite=liveGuest?GuestSiteFor(code,name,tp):null;
   if(guestWriter&&!GuestAllowed(guestSite)){embed=false;Diagnostic("emulator stream "+name+" "+code+" read-only: no write permission");}
   if(embed||!(code??"").Contains("@mscorlib:System:String:"))Diagnostic("thread "+name+" "+code+" embed="+embed);
   Candidates[tp.Key()]=new Candidate{tp=tp,name=name,code=code,embed=embed,guestWriter=guestWriter,guestSite=guestSite,created=true,role=role,announced=announced};
   if(SourceHideEarly.Remove(tp.Key())&&SourceHideApply(Candidates[tp.Key()]))Diagnostic("source hide confirmed before the first text of "+name+" "+tp.Key()+": hide-only");
  Candidate previous;
  if(NaninovelStorySite!=0&&tp.ctx==NaninovelStorySite&&Candidates.TryGetValue(Selected,out previous)&&NaninovelPrinterPair(Candidates[tp.Key()],previous))Select(tp.Key(),false);
  if(GpuLittlecheeseStarting()&&String.Equals(code,GpuLittlecheeseSourceCode,StringComparison.OrdinalIgnoreCase))SyncGpuRenderers();
  if(KnownIsland&&embed&&name=="EmbedToMeCS2_DrawPreserve"&&tp.addr==0x503af0&&tp.ctx==0&&tp.ctx2==1&&Selected=="")Select(tp.Key());if((embed&&String.Equals(name,"EmbedEuphoria474_DrawHide_TEST2",StringComparison.Ordinal))||(BoundProcess=="euphoriaHD"&&name=="YU-RIS6"&&tp.addr==0x41e3a4)){ThreadPool.QueueUserWorkItem(_=>{try{Select(tp.Key());}catch(Exception e){Diagnostic("test-select-error "+e.Message);}});}if((Selected==tp.Key()||NaninovelRedrawSite!=0&&tp.ctx==NaninovelRedrawSite&&Printer(code))&&embed)MarkEmbedDirty(tp.Key());List();if(!(announced&&liveGuest)&&Resume!=null&&!AutoSelectSkipped(name)&&!RealLiveExtra(name,tp)&&Convert.ToString(Resume["code"])==code&&(!liveGuest||Convert.ToString(Resume["name"])==name)&&(Convert.ToString(Resume["addr"])==tp.addr.ToString("x")||liveGuest&&FromMemory)&&Convert.ToString(Resume["ctx"])==tp.ctx.ToString("x")&&Convert.ToString(Resume["ctx2"])==tp.ctx2.ToString("x")){BeginResumeSelection();ThreadPool.QueueUserWorkItem(_=>{try{Select(tp.Key());}catch(Exception e){Diagnostic("restore-error "+e.Message);}});}}ScheduleEmbedSync();if(!(announced&&liveGuest))ThreadPool.QueueUserWorkItem(_=>{try{Rescan();}catch{}});}
 static void OnDestroy(string code,string name,ThreadParam tp){if(tp.processId!=Pid||NaninovelUiCode(code))return;lock(Gate){
  var site=GuestSiteFor(code,name,tp);
  if(site!=null){site.text=null;GuestSites.Remove(tp.addr);}
  Candidates.Remove(tp.Key());if(Selected==tp.Key()){LeaveSelected();EndGdiPages();Selected="";Enabled=false;FlushFit();SyncGpuRenderers();Status("所选文本流已移除，请重新选择");}List();}ScheduleEmbedSync();}
 const string AutoSkip="^String:|name|speaker|mail|choice|select|ruby|GDI|TextOut|GlyphOutline|DrawText|Console|Clipboard|Stuff|Window|Menu";
 /* 2026-11-26 (オルフレール, KiriKiri without KAG3: its own cメッセージ system calls Layer.drawText per character, so global.kag never
    exists and native/krkrtext reports "wait kag" for good; the dialogue reached only tTVPNativeBaseBitmap::DrawText, every character
    twice ("私私もも頑頑張張…"), and was dropped as aux noise while a name field stream ("クレレアア") held the selection). A KiriKiri game
    whose KAG DLL said "wait kag" and nothing else for KrkrNoKagMs: that DrawText stream may be auto-selected (it is the only dialogue
    source there) and its per-character doubling is undone. A KAG game (any other status) is never affected. */
 const string KrkrDrawText="tTVPNativeBaseBitmap::DrawText";const double KrkrNoKagMs=20000;static long KrkrWaitKagAt=0;static bool KrkrKagSeen=false;
 static void KrkrKagStatus(string said){if((said??"").StartsWith("wait kag",StringComparison.Ordinal)){if(!KrkrKagSeen)Interlocked.CompareExchange(ref KrkrWaitKagAt,DateTime.UtcNow.Ticks,0);}else{KrkrKagSeen=true;Interlocked.Exchange(ref KrkrWaitKagAt,0);}}
 static bool KrkrNoKag(){long at=Interlocked.Read(ref KrkrWaitKagAt);return at!=0&&!KrkrKagSeen&&(DateTime.UtcNow-new DateTime(at,DateTimeKind.Utc)).TotalMilliseconds>=KrkrNoKagMs;}
 static bool KrkrNoKagSelfTest(){long keep=KrkrWaitKagAt;bool seen=KrkrKagSeen;try{
  if(UndoublePrefix("昇昇りり始始めめ感感じ、ゆっくり")!="昇り始め感じ、ゆっくり"||UndoublePrefix("首首都都―――アアンン")!="首都――アン"||UndoublePrefix("はいはい")!="はいはい"||UndoublePrefix("ここここはは")!="ここは"||KrkrRank("KiriKiri2")<=KrkrRank(KrkrDrawText))return false;
  if(KrkrSplitOptions("……本当は、お優しい方なのかしら……本当に、几帳面な方なのね")!="……本当は、お優しい方なのかしら\n……本当に、几帳面な方なのね"||KrkrSplitOptions("「はい」と言った。")!="「はい」と言った。"||KrkrSplitOptions("クレア")!="クレア"||KrkrSplitOptions("いる。海に面しているため、貿易事業")!="いる。海に面しているため、貿易事業")return false;
  {var tpx=new ThreadParam{processId=1,addr=0x9999,ctx=7,ctx2=1};if(KrkrJoinPiece("c","KiriKiri2",tpx,"「",0)!=null||KrkrJoinPiece("c","KiriKiri2",tpx,"こんな",0)!=null||KrkrJoinPiece("c","KiriKiri2",tpx,"ことが？」",0)!="「こんなことが？」"||KrkrJoinPiece("c","KiriKiri2",tpx,"一文。",0)!="一文。"||KrkrJoinPiece("c","KiriKiri2",tpx,"途中まで",0)!=null||KrkrJoinPiece("c","KiriKiri2",tpx,"「次の行",0)!="途中まで"||KrkrJoinPiece("c","KiriKiri2",tpx,"です」",0)!="「次の行です」"||UndoubleChars("ここ",2)!="こ")return false;}
  if(UndoubleChars("私私もも頑頑張張るる")!="私も頑張る"||UndoubleChars("はいはい")!="はいはい"||UndoubleChars("クレレアア")!="クレレアア")return false;
  KrkrWaitKagAt=0;KrkrKagSeen=false;if(!AutoSkipped(KrkrDrawText))return false;KrkrKagStatus("wait kag");if(!AutoSkipped(KrkrDrawText))return false;/* not yet 20 s */
  KrkrWaitKagAt=DateTime.UtcNow.AddSeconds(-30).Ticks;if(AutoSkipped(KrkrDrawText)||!AutoSkipped("GDI TextOutW")||!AutoSkipped("KiriKiri name"))return false;
  if(KrkrDrawnLabels("KiriKiri1","コンフィグを開くコンフィグを開くメッセージウィンドウを隠すセーブロード"))return false;/* no KAG for sure: any text may be the line */
  KrkrKagStatus("ok layers=2");if(!AutoSkipped(KrkrDrawText))return false;foreach(string label in new[]{"コンフィグを開くコンフィグを開くメッセージウィンドウを隠すセーブロード","宇佐美 ハル浅井 花音美輪 椿姫","タイトル画面に戻ります。本当に宜しいですか？","クイックセーブします。宜しいですか？","ゲームを終了しますか？"})if(!KrkrDrawnLabels("KiriKiri1",label)||!KrkrDrawnLabels("KiriKiri2",label)||KrkrDrawnLabels("KiriKiri4",label))return false;if(KrkrDrawnLabels("KiriKiri1","　十月もなかばを過ぎたばかりだというのに、")||KrkrDrawnLabels("KiriKiri1","「データを上書きしてもいいですか？」")||KrkrDrawnLabels("KiriKiri1","いいですか？"))return false;KrkrKagStatus("wait kag");return AutoSkipped(KrkrDrawText);/* a KAG game stays a KAG game */
 }finally{KrkrWaitKagAt=keep;KrkrKagSeen=seen;}}
 /* 2026-12-25 (KiriKiri 2.2x, the game started a second time: the hooks were in before the title, and the button hints it lays out there,
    「コンフィグを開くコンフィグを開くメッセージウィンドウを隠す…」, then its list of names, came through a stream that sees every text the engine
    rasterises. The hints were chosen as the first dialogue line, stood over the menu, and the story's own stream was no longer chosen:
    its first line came 2 s late). Such a stream is chosen by a text with a sentence's marks only; a game without KAG, whose lines have no
    other way in, after KrkrNoKag as before */
 static bool KrkrDrawnLabels(string name,string text){return KrkrRank(name)>0&&!KrkrNoKag()&&(EmbedTextPolicy.Unmarked(text)||EmbedTextPolicy.ConfirmBox(text));}
 static bool AutoSkipped(string name){if(String.Equals(name,KrkrDrawText,StringComparison.Ordinal)&&KrkrNoKag())return false;return System.Text.RegularExpressions.Regex.IsMatch(name??"",AutoSkip,System.Text.RegularExpressions.RegexOptions.IgnoreCase);}
 /* 2026-11-26 source no-draw (MeguLitHook MeguLitDrawSkip.h; オルフレール: the original stayed on screen because the stream read
    cannot write back, the GPU hide layer missed the per-character glyphs and the GDI hide never applies to KiriKiri's own glyphs).
    The hook DLL announces a draw call that can draw nothing ("MeguLit_DRAWSKIP ready addr="). Behind the no-KAG gate only, a stream
    of that call whose text is part of the dialogue (the selected stream's recent text, or the selected stream itself) is locked as a
    dialogue context and switched on while the reader wants the original hidden; the DLL then hands the game an empty text there and
    locks that drawing object, so the other lines of the message layer go too, and menus, buttons, the name entry and choices on other
    layers stay. The DLL counts what it did not draw ("MeguLit_DRAWSKIP hit n="): the first count confirms the selected stream
    hide-only (as a GDI hide hit does), the count is listed on the selected stream (drawSkipped) and in the status line. */
 static readonly HashSet<ulong> DrawSkipAddrs=new HashSet<ulong>();static readonly HashSet<string> DrawBody=new HashSet<string>();static readonly Dictionary<string,string> DrawPieces=new Dictionary<string,string>();
 static string DrawBodyText="";static long DrawSkipped=0;static bool DrawSkipConfirmed=false;const int DrawBodyKeep=1200,DrawBodyMin=4;
 static bool DrawSkippable(Candidate c){if(c==null)return false;lock(DrawSkipAddrs){if(!DrawSkipAddrs.Contains(c.tp.addr))return false;}return KrkrNoKag();}
 internal static bool DrawSkipWant(bool body,bool skippable,bool chinese,bool replacement,bool probe){return body&&skippable&&!chinese&&(replacement||probe);}
 internal static string DrawPiece(string text){return System.Text.RegularExpressions.Regex.Replace(text??"",@"[\s　]+","");}
 internal static bool DrawBodyMatch(string body,string piece){piece=DrawPiece(piece);return piece.Length>=DrawBodyMin&&DrawPiece(body).Contains(piece);}
 internal static ulong DrawSkipReadyAddr(string line){var m=System.Text.RegularExpressions.Regex.Match(line??"",@"^MeguLit_DRAWSKIP ready addr=([0-9a-fA-F]{1,16})\s*$");ulong a;return m.Success&&UInt64.TryParse(m.Groups[1].Value,System.Globalization.NumberStyles.HexNumber,null,out a)?a:0;}
 internal static long DrawSkipHitCount(string line){var m=System.Text.RegularExpressions.Regex.Match(line??"",@"^MeguLit_DRAWSKIP hit n=(\d{1,12})\b");long n;return m.Success&&Int64.TryParse(m.Groups[1].Value,out n)?n:-1;}
 static void DrawBodyKeys(Action<string> each){List<string> keys;lock(DrawBody){keys=new List<string>(DrawBody);}foreach(var k in keys)each(k);}
 /* one undoubled piece of a no-KAG KiriKiri stream; caller holds Gate. -> true when a dialogue context was locked now */
 static bool DrawBodySeen(string key,string text){bool added=false;Candidate c;if(!Candidates.TryGetValue(key,out c))return false;
  if(key==Selected){DrawBodyText=DrawBodyText+DrawPiece(text);if(DrawBodyText.Length>DrawBodyKeep)DrawBodyText=DrawBodyText.Substring(DrawBodyText.Length-DrawBodyKeep);
   if(DrawSkippable(c))lock(DrawBody){added|=DrawBody.Add(key);}
   foreach(var kv in new List<KeyValuePair<string,string>>(DrawPieces)){if(!DrawBodyMatch(DrawBodyText,kv.Value))continue;lock(DrawBody){added|=DrawBody.Add(kv.Key);}DrawPieces.Remove(kv.Key);MarkEmbedDirty(kv.Key);Diagnostic("draw skip: dialogue context locked "+kv.Key);}
   if(added)MarkEmbedDirty(key);return added;}
  if(!DrawSkippable(c))return false;lock(DrawBody){if(DrawBody.Contains(key))return false;}
  string was;DrawPieces.TryGetValue(key,out was);string run=DrawPieceRun(was,text);
  if(DrawBodyMatch(DrawBodyText,text)||DrawBodyMatch(DrawBodyText,run)){lock(DrawBody){DrawBody.Add(key);}DrawPieces.Remove(key);MarkEmbedDirty(key);Diagnostic("draw skip: dialogue context locked "+key);return true;}
  DrawPieces[key]=run;return false;}
 /* 1225 row 14: a game that types its line one character a call sends this stream one or two characters at a time (30 ms reads, 70 ms a
    character), and a piece under DrawBodyMin was dropped, so the dialogue layer was never locked and nothing was ever left out. The pieces
    of one sentence are kept together and compared as one; a sentence that ended starts the next one afresh, so an earlier line that never
    matched does not stand in front of the next one */
 internal static string DrawPieceRun(string was,string text){string p=DrawPiece(text);if(was==null||SentenceEnd(was))was="";string run=was+p;return run.Length>200?run.Substring(run.Length-200):run;}
 static void DrawSkipReady(string line){ulong a=DrawSkipReadyAddr(line);if(a==0)return;lock(DrawSkipAddrs){DrawSkipAddrs.Add(a);}Diagnostic("draw skip ready at "+a.ToString("x"));}
 static void DrawSkipHit(string line){long n=DrawSkipHitCount(line);if(n<0)return;bool first=false;string name="",code="";
  lock(Gate){Interlocked.Exchange(ref DrawSkipped,n);Candidate c;if(!DrawSkipConfirmed&&Selected!=""&&Candidates.TryGetValue(Selected,out c)){DrawSkipConfirmed=true;first=true;name=c.name;code=c.code;if(!c.embed){c.embed=true;c.hideOnly=true;}}List();}
  if(first)Diagnostic("draw skip confirmed for "+name+" "+code+": hide-only (the game draws nothing on the dialogue layer)");
  Diagnostic("draw skip: "+n+" characters not drawn");Status("原文源头不画：已跳过 "+n+" 字");}
 /* the hide is off and the hook DLL saw the dialogue drawn again (the line left out made again, or the next one by the game): only this lets the
    reader step aside (core/hook-native.cjs gameDrewAgain) */
 internal static long DrawSkipDrawnCount(string line){var m=System.Text.RegularExpressions.Regex.Match(line??"",@"^MeguLit_DRAWSKIP drawn n=(\d{1,12})\s*$");long n;return m.Success&&Int64.TryParse(m.Groups[1].Value,out n)?n:-1;}
 static void DrawSkipDrawn(string line){if(DrawSkipDrawnCount(line)>0)Emit(new{type="hookGameDrew"});}
 /* draw.sourceHide on an engine layer that says when it left the dialogue undrawn (RealLive: every character of every text area goes through one
    routine, native/megulithook/RealliveDraw.h): "MeguLit_SRCHIDE hit engine=<e> stream=<addr>:<ctx>:<ctx2> n=<count>". The stream it names (the
    message window's, never a name or history stream) becomes hide-only: MeguLit draws the line, nothing is written back. The generic GDI / glyph
    probe stands down for it: the engine layer owns the hide, and a glyph left out there would be cached blank by the engine. */
 internal static string SourceHideStream(string line){var m=System.Text.RegularExpressions.Regex.Match(line??"",@"^MeguLit_SRCHIDE hit engine=[a-z0-9]{1,16} stream=([0-9a-f]{1,16}:[0-9a-f]{1,16}:[0-9a-f]{1,16}) n=\d{1,12}\s*$");return m.Success?m.Groups[1].Value:"";}
 /* caller holds Gate. -> true when the stream turned hide-only now */
 static bool SourceHideApply(Candidate c){if(c==null||c.role==2||c.role==3||c.embed&&!c.hideOnly)return false;bool first=!c.embed;c.embed=true;c.hideOnly=true;c.sourceHide=true;c.gdiProbe=false;c.glyphHide=false;return first;}
 /* streams whose hit came before their first text (a launch with the hide already on: the first character is left undrawn before LunaHook
    has sent anything); OnCreate applies it. One bridge serves one game process, so the keys never outlive it */
 static readonly HashSet<string> SourceHideEarly=new HashSet<string>();
 /* a RealLive game nobody measured (draw.engineBody): the hidden character names its caller, the typewriter. From then on only that stream is
    the dialogue, as with a measured build's realliveDialogue */
 static void LearnRealLiveDialogue(string line,string key){uint site;if(!BodyStream("RealLive",0)||RealLiveDialogue!=0||!line.StartsWith("MeguLit_SRCHIDE hit engine=reallive ",StringComparison.Ordinal)||!UInt32.TryParse(key.Split(':')[1],System.Globalization.NumberStyles.HexNumber,null,out site))return;RealLiveDialogue=RealLiveLearned=site;DropSkippedSelection();}
 static void SourceHideHit(string line){string key=SourceHideStream(line);if(key=="")return;LearnRealLiveDialogue(line,key);Candidate c;bool first,selected;
  lock(Gate){if(!Candidates.TryGetValue(key,out c)){SourceHideEarly.Add(key);return;}first=SourceHideApply(c);selected=key==Selected;if(first){if(selected)MarkEmbedDirty(key);List();}}
  if(!first)return;if(selected)GlyphOff();FlushEmbedSync();Diagnostic("source hide confirmed for "+c.name+" "+key+": hide-only (the engine leaves the dialogue undrawn)");}
 static bool SourceHideSelfTest(){
  if(SourceHideStream("MeguLit_SRCHIDE hit engine=reallive stream=415b00:0:1 n=1")!="415b00:0:1"||SourceHideStream("MeguLit_SRCHIDE hit engine=reallive stream=415b00:0:1 n=1 x")!=""||SourceHideStream("MeguLit_SRCHIDE hit engine=reallive stream=415b00:0 n=1")!=""||SourceHideStream("MeguLit_GDIHIDE hit fn=reallive size=0 n=1")!=""||SourceHideStream("MeguLit_SRCHIDE hit engine=RealLive stream=415B00:0:1 n=1")!="")return false;
  /* a read-only stream under the generic probe turns hide-only once and the probe stands down; a second hit changes nothing */
  var read=new Candidate{gdiProbe=true,glyphHide=true};if(!SourceHideApply(read)||!read.embed||!read.hideOnly||read.gdiProbe||read.glyphHide||SourceHideApply(read))return false;
  /* a stream that writes back keeps writing back; a name or history stream is never the dialogue */
  var writes=new Candidate{embed=true};if(SourceHideApply(writes)||writes.hideOnly)return false;
  if(SourceHideApply(new Candidate{role=2})||SourceHideApply(new Candidate{role=3})||SourceHideApply(null))return false;
  /* hide.engineAlone: the font layer blanks nothing of a line the engine left out; without the key, or for a stream the engine does not hide, as before */
  bool alone=ProfileEngineAlone,on=Enabled,all=GlyphAll,hides=ReplacementEnabled,cached=GlyphCached;string sel=Selected,use=GlyphUse;const string key="selftest:source";
  try{lock(Gate){Enabled=ReplacementEnabled=GlyphAll=true;GlyphCached=false;GlyphUse="";Selected=key;if(HookTarget.ChineseText||GpuSact2Ready||EngineHideOn>0)return true;
    Candidates[key]=read;ProfileEngineAlone=false;if(!GlyphWanted())return false;ProfileEngineAlone=true;if(GlyphWanted())return false;Candidates[key]=new Candidate();return GlyphWanted();}}
  finally{lock(Gate){Candidates.Remove(key);ProfileEngineAlone=alone;Enabled=on;GlyphAll=all;ReplacementEnabled=hides;GlyphCached=cached;Selected=sel;GlyphUse=use;}}}
 /* 1225 row 14: a game that types its line one character a call. The dialogue layer's stream is locked from its one-character pieces,
    whichever of the two streams sends a character first, and a sentence of it that the selected stream never had does not stand in the
    way of the next one */
 static bool DrawBodyTypedSelfTest(){
  long keep=KrkrWaitKagAt;bool seen=KrkrKagSeen;string sel=Selected,body=DrawBodyText;var pieces=new Dictionary<string,string>(DrawPieces);
  var s=new Candidate{tp=new ThreadParam{processId=1,addr=0xdead5eedUL,ctx=0,ctx2=0x21}};var a=new Candidate{tp=new ThreadParam{processId=1,addr=0xdead5ef0UL,ctx=0,ctx2=0x14}};var b=new Candidate{tp=new ThreadParam{processId=1,addr=0xdead5ef0UL,ctx=0,ctx2=0x42}};
  string sk=s.tp.Key(),ak=a.tp.Key(),bk=b.tp.Key();
  Func<string,bool> locked=k=>{lock(DrawBody){return DrawBody.Contains(k);}};
  try{lock(Gate){
   lock(DrawSkipAddrs){DrawSkipAddrs.Add(0xdead5ef0UL);}KrkrWaitKagAt=DateTime.UtcNow.AddSeconds(-30).Ticks;KrkrKagSeen=false;
   Candidates[sk]=s;Candidates[ak]=a;Candidates[bk]=b;Selected=sk;DrawBodyText="";DrawPieces.Clear();
   /* the layer's piece first, then the selected stream's, one character each */
   foreach(char ch in "電車はいつもより混んでいた。"){DrawBodySeen(ak,ch.ToString());DrawBodySeen(sk,ch.ToString());}
   if(!locked(ak))return false;
   /* a sentence on the other row the selected stream never sent (a menu caption), then the next line typed there, selected stream first */
   foreach(char ch in "設定を開く。")DrawBodySeen(bk,ch.ToString());
   if(locked(bk))return false;
   foreach(char ch in "「今日はどこへ行こうか」"){DrawBodySeen(sk,ch.ToString());DrawBodySeen(bk,ch.ToString());}
   if(!locked(bk))return false;
   /* pieces of one sentence are kept together; an ended sentence starts the next run afresh */
   if(DrawPieceRun(null,"電")!="電"||DrawPieceRun("電車","は")!="電車は"||DrawPieceRun("設定を開く。","「今")!="「今")return false;}
  }finally{lock(Gate){Candidates.Remove(sk);Candidates.Remove(ak);Candidates.Remove(bk);Selected=sel;DrawBodyText=body;DrawPieces.Clear();foreach(var kv in pieces)DrawPieces[kv.Key]=kv.Value;}
   lock(DrawBody){DrawBody.Remove(ak);DrawBody.Remove(bk);DrawBody.Remove(sk);}lock(DrawSkipAddrs){DrawSkipAddrs.Remove(0xdead5ef0UL);}KrkrWaitKagAt=keep;KrkrKagSeen=seen;
   lock(EmbedSyncGate){foreach(var k in new[]{ak,bk,sk})EmbedSyncPending.Remove(k);var rest=new List<string>(EmbedSyncQueue);EmbedSyncQueue.Clear();foreach(var k in rest)if(k!=ak&&k!=bk&&k!=sk)EmbedSyncQueue.Enqueue(k);}}
  return true;}
 static bool DrawSkipSelfTest(){
  if(DrawSkipReadyAddr("MeguLit_DRAWSKIP ready addr=538f14")!=0x538f14UL||DrawSkipReadyAddr("MeguLit_DRAWSKIP ready addr=")!=0||DrawSkipReadyAddr("MeguLit_GDIHIDE hit fn=x")!=0)return false;
  if(DrawSkipHitCount("MeguLit_DRAWSKIP hit n=128 self=1a2b on=1")!=128||DrawSkipHitCount("MeguLit_DRAWSKIP hit n=x")!=-1||DrawSkipHitCount("MeguLit_DRAWSKIP ready addr=1")!=-1)return false;
  if(DrawSkipDrawnCount("MeguLit_DRAWSKIP drawn n=12")!=12||DrawSkipDrawnCount("MeguLit_DRAWSKIP hit n=12 self=1 on=1")!=-1||DrawSkipHitCount("MeguLit_DRAWSKIP drawn n=12")!=-1)return false;
  if(!DrawBodyMatch("　昇り始めた陽の光を感じ、ゆっくりと瞼を開く。","ゆっくりと瞼")||DrawBodyMatch("　昇り始めた陽の光を感じ、ゆっくりと瞼を開く。","クレア")||DrawBodyMatch("ここはアンゼリア国。","はじめから")||DrawBodyMatch("abc","ab"))return false;
  /* switched on only for a locked dialogue context of a skippable stream, never for Chinese text, only while the reader wants the original hidden */
  if(!DrawSkipWant(true,true,false,true,false)||!DrawSkipWant(true,true,false,false,true)||DrawSkipWant(false,true,false,true,true)||DrawSkipWant(true,false,false,true,true)||DrawSkipWant(true,true,true,true,true)||DrawSkipWant(true,true,false,false,false))return false;
  /* the gate: a skippable address is skippable only behind the no-KAG gate (a KAG game never switches it on) */
  long keep=KrkrWaitKagAt;bool seen=KrkrKagSeen;var probe=new Candidate{tp=new ThreadParam{processId=1,addr=0xdead5eedUL,ctx=0,ctx2=0x90}};try{
   lock(DrawSkipAddrs){DrawSkipAddrs.Add(0xdead5eedUL);}KrkrWaitKagAt=DateTime.UtcNow.AddSeconds(-30).Ticks;KrkrKagSeen=false;if(!DrawSkippable(probe))return false;
   /* the font layer is no witness for a line whose draw is skipped, from the first line on; it is one while the game draws itself */
   if(GlyphWitness(probe,true,true,false)||GlyphWitness(probe,true,false,true)||!GlyphWitness(probe,false,true,false)||GlyphWitness(new Candidate{tp=probe.tp,embed=true,hideOnly=true},false,true,false)||GlyphWitness(null,false,true,false))return false;
   KrkrKagSeen=true;if(!GlyphWitness(probe,true,true,false))return false;if(DrawSkippable(probe))return false;KrkrKagSeen=false;probe.tp.addr=0xdead5eeeUL;if(DrawSkippable(probe))return false;
  }finally{lock(DrawSkipAddrs){DrawSkipAddrs.Remove(0xdead5eedUL);}KrkrWaitKagAt=keep;KrkrKagSeen=seen;}
  return DrawBodyTypedSelfTest();}
 /* every character twice in a row ("私私もも" -> "私も"); anything else unchanged */
 /* a typewriter that draws every glyph twice, completed by a click: the doubled prefix once, the rest as it is ("昇昇りり始始め
    めたた感感じ、ゆっくり" -> "昇り始めた感じ、ゆっくり"). One stray character between pairs is kept (a dash drawn three times). Needs two
    doubled pairs at the start; anything else unchanged */
 internal static string UndoublePrefix(string text){if(text==null||text.Length<4||text[0]!=text[1]||text[2]!=text[3])return text;var sb=new System.Text.StringBuilder(text.Length);int i=0;
  while(i+1<text.Length){if(text[i]==text[i+1]){sb.Append(text[i]);i+=2;continue;}if(i+2<text.Length&&text[i+1]==text[i+2]){sb.Append(text[i]);i+=1;continue;}break;}
  sb.Append(text.Substring(i));return sb.ToString();}
 /* which KiriKiri hook stream carries whole lines when there is no KAG: the line hook, then the glyph hooks */
 /* YU-RIS streams (LunaHook Yuris.cpp) and which of them carries the dialogue when they repeat glyphs: the TextOutA call, then the
    other glyph hook, then yuris7's two-character pieces; yuris8/yuris9 (script strings, resource names) never take it this way */
 static bool YurisStream(string name){return System.Text.RegularExpressions.Regex.IsMatch(name??"",@"^(YU-RIS\d*|yuris\d+|EmbedYURIS\d*)$");}
 // The repeated-outline fast path makes its own selection before the normal stream ranking.
 static bool YurisAutoLine(string name,string text){return !AutoSelectSkipped(name)&&DialogueLike(text)&&SentenceEnd(text);}
 static int YurisRank(string name){return name=="YU-RIS2"?3:name=="YU-RIS"?2:name=="yuris7"?1:0;}
 static readonly Dictionary<string,int> YurisFolds=new Dictionary<string,int>();
 /* 2026-11-26 (Monochrome Empire r1: the folded lines reached the reader, the original stayed: the glyph layer got each joined line
    after the typewriter had drawn it, placed=0): YU-RIS2 is the TextOutA call itself, so the DLL's GDI hide (MeguLitGdiHide.h) sees
    each glyph fed by that hook just before the same call draws it, and leaves it undrawn. A selected folded YU-RIS2 stream is switched on
    for it like a write-back stream (gdiProbe streams are otherwise left to the GPU / glyph layers, DotsOwn) */
 static bool YurisGdiOwn(string key){Candidate c;return key!=null&&YurisFolded(key)&&Candidates.TryGetValue(key,out c)&&c.name=="YU-RIS2";}
 static bool YurisFolded(string key){lock(YurisFolds){return key!=null&&YurisFolds.ContainsKey(key);}}
 /* the stream's repeat factor: learned once from a text that is nothing but runs of a common length N (N >= 3 over two runs, or N = 2
    over four), kept for the stream; 0 while none was seen */
 static int YurisFoldOf(string key,string name,string text){int n;lock(YurisFolds){if(YurisFolds.TryGetValue(key,out n))return n;n=RepeatFold(text);if(n<2)return 0;YurisFolds[key]=n;}Diagnostic("yuris: "+name+" id="+key+" repeats every character "+n+" times; folded from now on");return n;}
 internal static int RepeatFold(string text){if(text==null||text.Length<4)return 0;int g=0,runs=0;for(int i=0;i<text.Length;){int j=i;while(j<text.Length&&text[j]==text[i])j++;int k=j-i;if(k<2)return 0;g=Gcd(g,k);runs++;i=j;}
  if(g<2||runs<2||g==2&&runs<4)return 0;return g;}
 static int Gcd(int a,int b){while(b!=0){int t=a%b;a=b;b=t;}return a;}
 /* a run of k characters is k / n of them; what is left over counts as one more when it is over half of n (a run cut by the flush:
    「んんんんんんて」), and as itself when the run is shorter than n (a glyph drawn once among the repeated ones: "っ", "お", "……") */
 internal static string Unfold(string text,int n){if(text==null||n<2)return text;var sb=new System.Text.StringBuilder(text.Length);for(int i=0;i<text.Length;){int j=i;while(j<text.Length&&text[j]==text[i])j++;int k=j-i,q=k/n,r=k%n;sb.Append(text[i],q+(r==0?0:r>n/2?1:q==0?r:0));i=j;}return sb.ToString();}
 /* a name plate drawn by a string call per glyph: each pass reads the name from every glyph on ("朽木" + "木"), N passes:
    「朽木木朽木木朽木木…」 → 朽木 at `at`, `len` characters of the text; null when there is none (three passes at least) */
 internal static string YurisNameChain(string text,out int at,out int len,int reps=3){at=0;len=0;if(text==null)return null;
  for(int i=0;i+2*reps<=text.Length;i++)for(int m=2;m<=8;m++){if(i+m>text.Length)break;var b=new System.Text.StringBuilder();for(int s=0;s<m;s++)b.Append(text,i+s,m-s);string block=b.ToString();
   int k=0;while(i+(k+1)*block.Length<=text.Length&&String.CompareOrdinal(text,i+k*block.Length,block,0,block.Length)==0)k++;
   if(k>=reps){string who=text.Substring(i,m);if(who.Trim(who[0]).Length>0&&System.Text.RegularExpressions.Regex.IsMatch(who,@"^[぀-ヿ一-鿿Ａ-ｚＡ-Ｚ・ー]+$")){at=i;len=k*block.Length;return who;}}}
  return null;}
 static bool YurisFoldSelfTest(){
  {int at,len;string who=YurisNameChain("朽木木朽木木朽木木朽木木朽木木朽木木朽木木朽木木（あれ？）",out at,out len);if(who!="朽木"||at!=0||len!=24)return false;
   who=YurisNameChain("ものが言えない。浩平平浩平平浩平平浩平平浩平平浩平平浩平平浩平平「おい」",out at,out len);if(who!="浩平"||at!=8||len!=24)return false;
   if(YurisNameChain("「はいはい、そうですね」",out at,out len)!=null||YurisNameChain("ここここここ",out at,out len)!=null||YurisNameChain("ーーーーーーーーーーーー",out at,out len)!=null)return false;}
  {int at,len;if(YurisNameChain("主神神主神神「ほう」",out at,out len)!=null||YurisNameChain("主神神主神神「ほう」",out at,out len,2)!="主神"||len!=6)return false;}
  if(JoinEnd("「あの、私。")||!JoinEnd("「あの、私。これから」")||!JoinEnd("あの。")||JoinEnd("『ああ（いい）。")||!JoinEnd("いい）。")||JoinEnd("「あの、私……"))return false;
  if(RepeatFold("誕誕誕誕誕誕誕誕生生生生生生生生")!=8||Unfold("誕誕誕誕誕誕誕誕生生生生生生生生",8)!="誕生")return false;
  if(RepeatFold("心心心心心心心心")!=0||Unfold("心心心心心心心心",8)!="心"||Unfold("お",8)!="お"||Unfold("……",8)!="……"||Unfold("――――――――――――――――ああああああああ",8)!="――あ"||Unfold("んんんんんんて",8)!="んて"||Unfold("怒怒怒怒怒怒怒怒怒りを",8)!="怒りを")return false;
  if(RepeatFold("ここここはは")!=0||RepeatFold("私私もも頑頑張張るる")!=2||RepeatFold("はいはい")!=0||RepeatFold("ああああ")!=0||RepeatFold("「おはよう」")!=0||RepeatFold("ーーーー")!=0)return false;
  if(Unfold("スマスにも、プレゼントはいらなかった。",8)!="スマスにも、プレゼントはいらなかった。")return false;
  if(!YurisStream("YU-RIS2")||!YurisStream("yuris9")||!YurisStream("EmbedYURIS6")||YurisStream("KiriKiri2")||YurisStream(KrkrDrawText))return false;
  if(YurisRank("YU-RIS2")<=YurisRank("YU-RIS")||YurisRank("YU-RIS")<=YurisRank("yuris7")||YurisRank("yuris9")!=0||YurisRank("yuris8")!=0)return false;
  string key="yuris-self-test";lock(YurisFolds){YurisFolds.Remove(key);}try{
   if(YurisFoldOf(key,"YU-RIS2","お")!=0||YurisFoldOf(key,"YU-RIS2","誕誕誕誕誕誕誕誕生生生生生生生生")!=8||YurisFoldOf(key,"YU-RIS2","お")!=8||!YurisFolded(key))return false;
  }finally{lock(YurisFolds){YurisFolds.Remove(key);}}
  return true;}
 static int KrkrRank(string name){return name=="KiriKiri2"?3:name=="KiriKiri1"?2:name==KrkrDrawText?1:0;}
 static readonly Dictionary<string,DateTime> KrkrLineAt=new Dictionary<string,DateTime>();
 /* a no-KAG KiriKiri stream flushed piece by piece at reading pace (LunaHook ends a frame at every pause of the typewriter: 「「 / ここ /
    んん / … / に話を…ないかな？」): the pieces of one stream are one line up to a sentence end, or KrkrJoinMs without a piece */
 const int KrkrJoinMs=1200,KrkrJoinMax=400;class KrkrPending{public System.Text.StringBuilder text=new System.Text.StringBuilder();public System.Threading.Timer timer;public string code,name;public ThreadParam tp;public long probe;}
 static readonly Dictionary<string,KrkrPending> KrkrJoin=new Dictionary<string,KrkrPending>();[ThreadStatic] static bool KrkrJoinFlush;
 static void KrkrJoinDue(object state){string key=(string)state;KrkrPending p;lock(KrkrJoin){if(!KrkrJoin.TryGetValue(key,out p))return;KrkrJoin.Remove(key);}try{p.timer.Dispose();}catch{}
  string text=p.text.ToString();if(text.Length==0)return;KrkrJoinFlush=true;try{Diagnostic("krkr no-KAG: joined (quiet) "+p.name+" chars="+text.Length);OutputFrame(p.code,p.name,p.tp,text,p.probe);}catch(Exception e){Diagnostic("krkr join error "+e.Message);}finally{KrkrJoinFlush=false;}}
 /* -> the whole line to handle now, or null when the piece was kept for later */
 static string KrkrJoinPiece(string code,string name,ThreadParam tp,string text,long probe){string key=tp.Key();lock(KrkrJoin){KrkrPending p;
  if(!KrkrJoin.TryGetValue(key,out p)){if(JoinEnd(text))return text;p=new KrkrPending{code=code,name=name,tp=tp,probe=probe};p.timer=new System.Threading.Timer(KrkrJoinDue,key,Timeout.Infinite,Timeout.Infinite);KrkrJoin[key]=p;}
  /* a piece that opens a new line (「『（ or the full-width indent), or a line already KrkrJoinMax long (fast-forward: no closing
     punctuation for a long time, 4036 characters on オルフレール), closes what was kept before it */
  if(p.text.Length>0&&("「『（　".IndexOf(text[0])>=0||p.text.Length+text.Length>KrkrJoinMax)){string before=p.text.ToString();p.text.Clear().Append(text);p.timer.Change(KrkrJoinMs,Timeout.Infinite);Diagnostic("krkr no-KAG: joined (next line) "+name+" chars="+before.Length);return before;}
  p.text.Append(text);string all=p.text.ToString();if(JoinEnd(all)){KrkrJoin.Remove(key);try{p.timer.Dispose();}catch{}if(all.Length>text.Length)Diagnostic("krkr no-KAG: joined "+name+" chars="+all.Length);return all;}
  p.timer.Change(KrkrJoinMs,Timeout.Infinite);return null;}}
  /* オルフレール's two options came as one text (LunaHook flushed both draws at once: "……本当は、お優しい方なのかしら……本当に、几帳面
    な方なのね"), so the kernel saw one candidate and no choice reached the reader. A short text without a sentence end whose opening mark
    (…… … 「 『 （ ・ ― or the first two characters) comes again later is split there, one option per line (the bridge's batch format) */
 internal static string KrkrSplitOptions(string text){string t=(text??"").Trim();if(t.Length<6||t.Length>160||t.IndexOf('\n')>=0||SentenceEnd(t))return text;
  string mark=null;foreach(string m in new[]{"……","…","「","『","（","・","―"})if(t.StartsWith(m,StringComparison.Ordinal)){mark=m;break;}if(mark==null)return text;/* only an explicit opening mark: "the first two characters" cut narration at a repeated 「いる」 */
  var parts=new List<string>();int from=0;for(int i=mark.Length+2;i<=t.Length-mark.Length;i++){if(String.CompareOrdinal(t,i,mark,0,mark.Length)!=0)continue;if(i>0&&mark.Length>0&&t[i-1]==mark[0])continue;parts.Add(t.Substring(from,i-from));from=i;i+=mark.Length;}
  parts.Add(t.Substring(from));if(parts.Count<2||parts.Count>6)return text;foreach(string x in parts)if(x.Trim().Length<mark.Length+2)return text;return String.Join("\n",parts);}
/* 2026-11-26 (Monochrome Empire: a 。 inside 「…」 closed the line and the quote reached the reader as two lines; オルフレール the same:
   「盗賊団に…ってね……。 / この村は大丈夫かねえ。 / 不安だよ……」 came 0.6 s and 0.4 s apart, too short to be read, Cardinal row 0.886): the
   joiner ends a line at a sentence end only when every 「『（ in it is closed. The quiet timer (KrkrJoinMs) and KrkrJoinMax still end an
   unclosed one, so a quote running over two pages reaches the reader page by page, KrkrJoinMs late */
 internal static bool JoinEnd(string t){if(!SentenceEnd(t))return false;int a=0,b=0,c=0;foreach(char ch in t??""){if(ch=='「')a++;else if(ch=='」')a--;else if(ch=='『')b++;else if(ch=='』')b--;else if(ch=='（')c++;else if(ch=='）')c--;}return a<=0&&b<=0&&c<=0;}
/* closing punctuation only: a typed 「― or 「… is a pause inside the line, not its end */static bool SentenceEnd(string t){t=(t??"").TrimEnd();return t.Length>0&&"。！？!?」』）)".IndexOf(t[t.Length-1])>=0;}
 internal static string UndoubleChars(string text,int min=4){if(text==null||text.Length<min||text.Length<2||text.Length%2!=0)return text;for(int i=0;i<text.Length;i+=2)if(text[i]!=text[i+1])return text;var sb=new System.Text.StringBuilder(text.Length/2);for(int i=0;i<text.Length;i+=2)sb.Append(text[i]);return sb.ToString();}
 // SACT2 uses one hook for sprite text. The map label can speak twice before the
 // first named dialogue line and take the selected context with it.
 const string Sact2TextHook="HS-4:-10@B1E0:SACT2.dll";
 static bool Sact2DialogueStream(Candidate candidate){
  return candidate!=null&&candidate.role==0&&!candidate.embed&&
   candidate.tp.ctx==0xf139&&(candidate.tp.ctx2==12||candidate.tp.ctx2==14)&&
   String.Equals(candidate.code,Sact2TextHook,StringComparison.OrdinalIgnoreCase);
 }
 static bool Sact2Speech(Candidate candidate,string text){
  if(!Sact2DialogueStream(candidate))return false;
  string line=(text??"").Trim();
  if(PageDump(line))return false;
  return Regex.IsMatch(line,@"\A【[^】\r\n]{1,40}】[ \t\u3000]*(?:「[^」]+」|『[^』]+』|（[^【】\r\n]+）)\z");
 }
 static bool PreferSact2Speech(Candidate current,Candidate next,string text,bool manual){
  return !manual&&current!=null&&next!=null&&current.tp.addr==next.tp.addr&&current.tp.ctx==next.tp.ctx&&
   current.tp.ctx2!=next.tp.ctx2&&String.Equals(current.code,next.code,StringComparison.OrdinalIgnoreCase)&&Sact2Speech(next,text);
 }
 static bool Sact2SpeechSelfTest(){
  const string code="HS-4:-10@B1E0:SACT2.dll", place="     【洞窟】          通路";
  const string dialogue="【勇者】「やりましたね、先生」";
  var current=new Candidate{name="System40",code=code,sample=place,tp=new ThreadParam{addr=0x401000,ctx=0xf139,ctx2=8}};
  var next=new Candidate{name="System40",code=code,tp=new ThreadParam{addr=0x401000,ctx=0xf139,ctx2=12}};
  if(!PreferSact2Speech(current,next,dialogue,false)||PreferSact2Speech(current,next,dialogue,true)||
     PreferSact2Speech(current,next,place,false)||PreferSact2Speech(current,next,dialogue+"【案内】「戻る」",false))return false;
  var aside=new Candidate{name="System40",code=code,tp=new ThreadParam{addr=0x401000,ctx=0xf139,ctx2=14}};
  const string monologue="【勇者】（この暗い道の先に　何があるの（たぶん出口）だろう）";
  if(!PreferSact2Speech(next,aside,monologue,false)||!PreferSact2Speech(aside,next,dialogue,false)||
     PreferSact2Speech(next,aside,monologue,true)||PreferSact2Speech(next,aside,monologue+monologue,false)||
     !Sact2DrawWanted(true,false,false,false,true,aside))return false;
  if(!Sact2DrawWanted(true,false,false,false,false,current)||!Sact2DrawWanted(true,false,false,false,true,next)||
     Sact2DrawWanted(false,false,false,false,false,next)||Sact2DrawWanted(true,true,false,false,false,next)||
     Sact2DrawWanted(true,false,true,false,false,next)||Sact2DrawWanted(true,false,false,true,false,next)||
     Sact2DrawWanted(true,false,false,false,true,current)||!Sact2GenericHideSelfTest(next))return false;
  next.tp.ctx=0x1000;
  if(PreferSact2Speech(current,next,dialogue,false))return false;
  next.tp.ctx=0xf139;
  current.code=next.code="HS-4:-10@B1E0:another.dll";
  return !PreferSact2Speech(current,next,dialogue,false);
 }
 static void FollowSact2Speech(ThreadParam tp,string text){
  lock(Gate){
   Candidate current,next;
   if(!Enabled||tp.Key()==Selected||!Candidates.TryGetValue(Selected,out current)||
      !Candidates.TryGetValue(tp.Key(),out next)||!PreferSact2Speech(current,next,text,ManualPick))return;
   FromMemory=false;
   MemorySaved=false;
   Select(tp.Key(),false);
  }
 }
 static readonly HookSourceFrames SourceFrames=new HookSourceFrames();
 static bool HigurashiSceneInfo(string info){
  const string prefix="MeguLit07th scene [";
  if(info==null||!info.StartsWith(prefix,StringComparison.Ordinal)||!info.EndsWith("]",StringComparison.Ordinal))return false;
  string image=info.Substring(prefix.Length,info.Length-prefix.Length-1);
  Emit(new{type="hookArtScene",image});
  Diagnostic("script art scene "+(image.Length==0?"cleared":image));
  return true;
 }
 static bool TmpTextTarget(Candidate c){return c.embed&&UnitySetter(c.code)&&c.code.Contains(":TMPro:");}
 static bool SeparateTmpTarget;
 /* textTarget "alicesoft": the engine's observer hides the sentence itself. The only writable stream of these games is the script
    machine's string copy, so a blank written there also reaches the names the script looks its objects up by */
 static volatile bool ScriptStringsOnly;
 /* 2026-12-26 (ランス03, one start of eleven: its own message box "loadPlayer: no such key" and a black window): the stream remembered from
    the last launch was written back while the game was still loading its data, before the profile and the observer had answered. Until both
    have (scriptStringsWait: the observer is asked for and has said neither on nor off), these copies are only read */
 static volatile bool ScriptStringsWait;
 static bool ScriptStringCopy(string name){return name=="System43"||name=="EmbedSysmtem44";}
 /* 2026-12-26 the same kind of hook in other engines: every string of the program goes through it, not the drawn ones only (Unicorn's string
    assign, SysAllocString, the program's lua_tolstring calls, Python's string format). Nothing is written there before the profile of this run
    is made; its engine may stay unknown (profileMade: core/hook-native.cjs), which profileSettled never says */
 static volatile bool ProfileMade;
 static bool ProgramStringCopy(string name){return name=="EMbedUnicornOther"||name=="SRPGStudio"||name=="debonosu"||name=="PyUnicode_Format";}
 /* and they are no dialogue until then either (ランス03, one start of ten: three pages of the data the game was loading counted as three lines
    without a place, so the observer was given up for the whole run: core/hook-native.cjs NO_PLACES) */
 static bool ScriptStringsUnanswered(string name){return (!ProfileSettled||ScriptStringsWait)&&ScriptStringCopy(name);}
 static bool ScriptStringsHeld(string name){return ScriptStringsUnanswered(name)||!ProfileMade&&ProgramStringCopy(name);}
 static volatile bool NitroplusDrawTarget;
 static uint ScriptGeneration;
 static bool ScriptBox(string frame,uint generation){
  if(!frame.StartsWith("box ",StringComparison.Ordinal))return false;
  var fields=frame.Substring(4).Split(' ');
  int[] v=new int[7];
  if(fields.Length==7){
   for(int i=0;i<v.Length;i++)if(!Int32.TryParse(fields[i],out v[i]))return true;
   if(v[2]>v[0]&&v[3]>v[1]&&v[4]>0&&v[5]>0&&v[6]>0)
    Emit(new{type="hookTextPos",engine="unity_tmp_adv_v1",line=generation,x0=v[0],y0=v[1],x1=v[2],y1=v[3],size=v[4],sw=v[5],sh=v[6],at=DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()});
  }
  return true;
 }
 static void HigurashiOutput(ThreadParam tp,string text,long probe){
  if(tp.processId!=Pid)return;
  string key=tp.Key();
  if(!SeparateTmpTarget){
   lock(Gate){if(ManualPick&&Selected!=key)return;}
   if(Selected!=key)Select(key,false);
  }
  lock(Gate){
   if(!SeparateTmpTarget&&Selected!=key)return;
   foreach(string frame in SourceFrames.Feed(key,text)){
    if(ScriptBox(frame,ScriptGeneration)||frame.StartsWith("seq ",StringComparison.Ordinal))continue;
    string[] fields=frame.Split(new[]{'\t'},5);uint generation,mode,language;
    if(fields.Length!=5||!UInt32.TryParse(fields[0],out generation)||!UInt32.TryParse(fields[1],out mode)||mode>4||!UInt32.TryParse(fields[2],out language)||language>1||fields[3].Length>200||fields[4].Length>4000)continue;
    fields[4]=fields[4].Replace("\\n","\n"); // the hook writes a line break as a backslash and n (UnityEngine.cpp higurashi_text)
    if(!String.IsNullOrWhiteSpace(fields[4])){ReceivedText=true;LastSourceAt=DateTime.UtcNow;}
    ScriptGeneration=generation;
    Emit(new{type="hookSource",sourceName="MeguLitHigurashi",text=fields[4],higurashiGeneration=generation,higurashiMode=mode,higurashiLanguage=language,higurashiSpeaker=fields[3],streamProbe=probe});
   }
  }
 }
 static readonly NaninovelDropLog NaninovelDrops = new NaninovelDropLog();
 /* 2026-12-18 ときめきメモリアル Girl's Side 4th Heart（心跳回忆 GS4）, on Eden: a Unity setter the guest scan found (native/megulithook/YuzuEngine.cpp)
    ends each call with U+001E, because LunaHost appends the calls of one stream within its flush delay into one output and a typewriter
    sets the growing line each step. Each call is a text of its own; a call the next call of the same output grows is a step of that
    typewriter, and only the line it grew into is kept (the same rule PC Unity relies on: a setter call is the whole text) */
 internal static List<string> SetterCalls(string text){var kept=new List<string>();var calls=(text??"").Split('\u001e');
  for(int i=0;i<calls.Length;i++){string c=calls[i];if(c.Length==0)continue;int j=i+1;while(j<calls.Length&&calls[j].Length==0)j++;
   if(j<calls.Length&&calls[j].StartsWith(c,StringComparison.Ordinal))continue;kept.Add(c);}return kept;}
 static bool GuestSetterStream(string code,string name){return (code??"").EndsWith(":JIT:YUZU",StringComparison.Ordinal)&&(name??"").StartsWith("Unity:",StringComparison.Ordinal);}
 /* the stream's history (Rescan) is the host's last output as it was stored: the line on screen is its last call */
 static string SetterHistory(string code,string name,string text){if(text==null||text.IndexOf('\u001e')<0||!GuestSetterStream(code,name))return text;var calls=SetterCalls(text);return calls.Count>0?calls[calls.Count-1]:"";}
 /* 2026-12-18 ときめきメモリアル Girl's Side 4th Heart（心跳回忆 GS4）: a click during the typewriter finishes the line through another call
    site of the same text component (「…俺は暫くひとり」 on the typewriter's stream, the whole line on a second stream, taken as a hint).
    The hook keeps one stream per component and caller (GuestIl2cpp.h StreamOf: the component in the low 39 bits of ctx2) so a hint the
    game writes into the dialogue box stays apart; a caller whose first call grows the line that component shows (or is the start of
    it: the two callers' outputs are flushed apart and may come in either order) is that line's stream from then on */
 static readonly Dictionary<string,ThreadParam> SetterJoins=new Dictionary<string,ThreadParam>();
 static readonly HashSet<string> SetterCallers=new HashSet<string>();
 static readonly Dictionary<string,KeyValuePair<ThreadParam,string>> SetterLines=new Dictionary<string,KeyValuePair<ThreadParam,string>>();
 static ThreadParam SetterStream(ThreadParam tp,string text){lock(Gate){ThreadParam to;string key=tp.Key();if(SetterJoins.TryGetValue(key,out to))tp=to;else{
    KeyValuePair<ThreadParam,string> shown;string component=tp.addr.ToString("x")+":"+tp.ctx.ToString("x")+":"+(tp.ctx2&((1UL<<39)-1)).ToString("x");
    if(SetterCallers.Add(key)&&SetterLines.TryGetValue(component,out shown)&&shown.Key.Key()!=key&&Math.Min(shown.Value.Length,text.Length)>=2&&shown.Value.Length!=text.Length&&(text.StartsWith(shown.Value,StringComparison.Ordinal)||shown.Value.StartsWith(text,StringComparison.Ordinal))){SetterJoins[key]=shown.Key;Diagnostic("setter caller "+key+" finishes the line of "+shown.Key.Key()+": one stream");tp=shown.Key;}
    SetterLines[component]=new KeyValuePair<ThreadParam,string>(tp,text);return tp;}
   string joined=tp.addr.ToString("x")+":"+tp.ctx.ToString("x")+":"+(tp.ctx2&((1UL<<39)-1)).ToString("x");SetterLines[joined]=new KeyValuePair<ThreadParam,string>(tp,text);return tp;}}
 static bool SetterStreamSelfTest(){const ulong component=0x1231da54a0UL;var steps=new ThreadParam{processId=1,addr=0x5f630,ctx=0,ctx2=component|(0x1c27ca2UL<<39)};var skip=steps;skip.ctx2=component|(0xf5c731UL<<39);var hint=steps;hint.ctx2=component|(0x123UL<<39);var late=steps;late.ctx2=component|(0x77UL<<39);
  try{if(SetterStream(steps,"で、父さんたちは").Key()!=steps.Key()||SetterStream(skip,"で、父さんたちはまだアッチで仕事してる。").Key()!=steps.Key()||SetterStream(skip,"それより。").Key()!=steps.Key())return false;
   return SetterStream(hint,"決定").Key()==hint.Key()&&SetterStream(steps,"決定する？").Key()==steps.Key()&&SetterStream(late,"決定す").Key()==steps.Key();}
  finally{lock(Gate){foreach(var t in new[]{steps,skip,hint,late}){SetterCallers.Remove(t.Key());SetterJoins.Remove(t.Key());}SetterJoins.Remove(hint.Key());SetterLines.Remove("5f630:0:"+component.ToString("x"));}}}
 static bool SetterCallsSelfTest(){var a=SetterCalls("（わ\u001e（わた\u001e（わたし\u001e");var b=SetterCalls("決定\u001eキャンセル\u001e");var c=SetterCalls("一行目\n二行目\u001e");
  return a.Count==1&&a[0]=="（わたし"&&b.Count==2&&b[0]=="決定"&&b[1]=="キャンセル"&&c.Count==1&&c[0]=="一行目\n二行目"&&SetterCalls("同じ\u001e同じ\u001e").Count==1&&SetterCalls("\u001e").Count==0&&SetterHistory("EXBQXN1@8206B210:JIT:YUZU","Unity:TextMesh.set_text","（わ\u001e（わた\u001e")=="（わた"&&SetterHistory("HS0@0:JIT:YUZU","Yuzu","a\u001eb")=="a\u001eb";}
 static void OnOutput(string code, string name, ThreadParam tp, string text) {try{OnOutput(code,name,tp,text,false);}finally{GpuLineComing(tp.Key(),false);}}
 static void OnOutput(string code, string name, ThreadParam tp, string text, bool handed) {
  if(!handed&&HandedAlready(tp,text))return;
  name=HookName(code,name);
  if(text!=null&&text.IndexOf('\u001e')>=0&&GuestSetterStream(code,name)){foreach(var call in SetterCalls(text))OnOutput(code,name,tp,call);return;}
  if(GuestSetterStream(code,name))tp=SetterStream(tp,text??"");
  if(LogStream(tp.Key(),text))return;
  // During skip the system.dll font callbacks flood stream selection
  // under Gate, which the heartbeat also needs. The draw rows and buttons
  // arrive independently through EngineInfo. Keep explicit probes usable.
  if((NitroplusDrawTarget||ScriptStringsUnanswered(name))&&!StreamProbePending)return;
  long probe = Interlocked.Read(ref StreamProbe);
  if(tp.processId==Pid&&LiveGuestStream(code))lock(Gate){
   GuestSite guest=GuestSiteFor(code,name,tp);
   if(guest!=null&&guest.role=="o")return;
   // The first new line after undo is game ink. The role can only be
   // returned by this previously active stream, never a saved JIT address.
   if(guest!=null&&guest.returning&&Selected==tp.Key()&&!GuestAllowed(guest)&&!String.IsNullOrWhiteSpace(text)&&text.Length<=72){
    Emit(new{type="hookGuestPlace",title=guest.title,role="t",restored=true,text});
    guest.returning=false;
   }
   object source;
   if(name==GuestTitle&&GuestChoiceSources!=null&&GuestChoiceSources.TryGetValue(name,out source)&&code==source as string){
    // The script command batches every label twice. Only a confirmed
    // display renderer owns choices, never this auxiliary stream.
    foreach(var site in GuestSites.Values)if(site.role=="o"&&GuestAllowed(site))return;
   }
   if(guest!=null&&guest.role=="n"){
    if(!StreamProbePending&&!SkipHeld&&!String.IsNullOrWhiteSpace(text)&&text.Length<=32)Emit(new{type="hookName",text=text});
    return;
   }
  }
  if (name == "MeguLitHigurashi") { HigurashiOutput(tp, text, probe); return; }
  if (SadisticPageRedraw(name, tp)) return;
  if (RealLiveExtra(name,tp) && (!ManualPick || Selected!=tp.Key())) return;
  NoteBodyStream(tp);
  // An opted-in UI body stays outside stream selection and the write-back pipeline.
  if (NaninovelUiCode(code)) {
   bool probing;
   lock(Gate)probing=StreamProbePending;
   string ctx=tp.ctx.ToString("x");
   if(KnownNaninovel&&tp.processId==Pid&&!probing&&!SkipHeld&&NaninovelUiCodes.Contains(code)&&!String.IsNullOrWhiteSpace(text)&&text.Length<=4000&&
      (code!=NaninovelTmpText||NaninovelMenuSites.Contains(ctx)))
    if(!CatalogRequest(code,ctx,text))Emit(new{type="hookNaninovelUi",code,ctx,text});
   return;
  }
  if (KnownNaninovel && !Printer(code)) {
   if (tp.processId == Pid) NaninovelDrops.Record(code, name, tp, text, Diagnostic);
   return;
  }
  if (KnownNaninovel) {
   Diagnostic("out " + tp.Key() + " " + Json.Serialize(text != null && text.Length > 300 ? text.Substring(0, 300) : text));
   lock (Gate) {
    Candidate current;
    if (NaninovelRedraw(tp,out current)) {
     if (!JapanesePrinterText(current,text)) {
      if (!String.IsNullOrWhiteSpace(text)&&text.Length<=200&&Regex.IsMatch(text,"[一-鿿]"))
       Emit(new{type="hookAuxText",text=text.Trim(),sourceName=name,role=current.role});
      return;
     }
     tp=current.tp;
    }
    else if (Selected != "" && Candidates.TryGetValue(Selected, out current) && !Printer(current.code)) Select(tp.Key());
   }
  }
  if (name == "EmbedToMeCS2_DrawPreserve" || name == "EmbedEuphoria474_DrawHide_TEST2") {
   lock (Gate) {
    foreach (string frame in SourceFrames.Feed(tp.Key(), text)) OutputFrame(code, name, tp, frame, probe);
   }
   return;
  }
  OutputInOrder(code, name, tp, text, probe);
 }
 /* E500 the game window's own title, read at most every 2 s: a stream that carries it is not choice text */ static string CaptionText="";static DateTime CaptionAt=DateTime.MinValue;static string GameCaption(){if((DateTime.UtcNow-CaptionAt).TotalSeconds<2)return CaptionText;CaptionAt=DateTime.UtcNow;try{using(var p=System.Diagnostics.Process.GetProcessById((int)Pid))CaptionText=p.MainWindowTitle??"";}catch{CaptionText="";}return CaptionText;}
 static void OutputFrame(string code,string name,ThreadParam tp,string text,long probe,bool held=false,bool replay=false){if(tp.processId!=Pid||String.IsNullOrWhiteSpace(text))return;/* 2026-11-12 a file path the game opens is never text to read (EmbedTextPolicy.StripPaths) */{string kept=EmbedTextPolicy.StripPaths(text);if(kept.Length!=text.Length){Diagnostic("paths dropped "+name+" chars="+(text.Length-kept.Length));text=kept;if(String.IsNullOrWhiteSpace(text))return;}}if(!AcceptProbeFrame(probe,tp,text))return;
  if(!held){HeldLine h=HoldForSibling(code,name,tp,text,probe);if(h!=null){string key=tp.Key();HoldLater(()=>ReleaseHeld(key,h));return;}}
  /* a whole line that came before this first-glyph line is handled again, now as the selected stream's line */if(!replay){HeldLine again=FirstGlyphLine(code,name,tp,text,probe);if(again!=null)OutputFrame(again.code,again.name,again.tp,again.text,again.probe,true,true);}
  if(String.Equals(code,Sact2TextHook,StringComparison.OrdinalIgnoreCase))FollowSact2Speech(tp,text);
  if(KrkrRank(name)>0&&KrkrNoKag()){string once=UndoubleChars(text,2);if(once==text)once=UndoublePrefix(text);text=once;{bool locked;lock(Gate){locked=DrawBodySeen(tp.Key(),text);}if(locked)FlushEmbedSync();}
   if(!KrkrJoinFlush){string whole=KrkrJoinPiece(code,name,tp,text,probe);if(whole==null)return;text=whole;}
   /* the stream that carries whole lines takes the selection: a complete sentence there, and the selected stream ranks lower or has
      had no complete line for 10 s (a name field context of the same hook). Same rank never moves twice within 10 s */
   if(DialogueLike(text)&&SentenceEnd(text)){string key=tp.Key();bool move=false;var now0=DateTime.UtcNow;lock(Gate){KrkrLineAt[key]=now0;Candidate cur;DateTime at;
     if(Selected!=key){int mine=KrkrRank(name),theirs=Selected!=""&&Candidates.TryGetValue(Selected,out cur)?KrkrRank(cur.name):0;bool quiet=!KrkrLineAt.TryGetValue(Selected,out at)||(now0-at).TotalSeconds>10;move=Selected==""||mine>theirs||mine==theirs&&quiet;}}
    if(move){Diagnostic("krkr no-KAG: dialogue stream "+name+" id="+key);FromMemory=false;MemorySaved=false;Select(key);}}}
  /* 2026-11-26 YU-RIS (Monochrome Empire): the game draws each glyph eight times with TextOutA (an outline), so YU-RIS2 (the TextOutA
     call) and YU-RIS see every character N times ("誕誕誕誕誕誕誕誕生生生生生生生生"), flushed two characters at a time while the line types,
     and the rest at once on a click; yuris7 carries the same pieces once; the stream LunaHook found first (yuris9) holds only script
     resource names ("ysr003"). Once a YU-RIS stream shows a repeat factor (all runs a multiple of N), its text is folded back by N,
     its pieces are joined into lines (KrkrJoinPiece: up to a sentence end, a new opening mark, or 1.2 s without a piece), and a
     complete line there takes the selection from a lower ranked read-only stream. A YU-RIS game whose streams never repeat is unchanged */
  if(YurisStream(name)){int fold=YurisFoldOf(tp.Key(),name,text);if(fold>=2){text=Unfold(text,fold);if(text.Length==0)return;{int at,len;string who=YurisNameChain(text,out at,out len);if(who!=null){/* the name plate: what came before it is the end of the last line, the name goes to the reader as the speaker, the rest goes on */if(at>0)OutputFrame(code,name,tp,text.Substring(0,at),probe);bool sel;lock(Gate){sel=tp.Key()==Selected;}if(sel){Diagnostic("yuris: name "+who);Emit(new{type="hookName",text=who});}text=text.Substring(at+len);if(text.Length==0)return;}}
    if(!KrkrJoinFlush){string whole=KrkrJoinPiece(code,name,tp,text,probe);if(whole==null)return;text=whole;
     /* 2026-11-26 (Monochrome Empire r4: 「貴方は……？」主神神主神神…「ほう。…」 reached the reader as one line): a name plate cut by the
        flushes leaves fewer than three passes in each piece, so the joined line is searched again, two passes being enough there */
     {int at2,len2;string who2;while((who2=YurisNameChain(text,out at2,out len2,2))!=null){if(at2>0){KrkrJoinFlush=true;try{OutputFrame(code,name,tp,text.Substring(0,at2),probe);}finally{KrkrJoinFlush=false;}}
       bool sel2;lock(Gate){sel2=tp.Key()==Selected;}if(sel2){Diagnostic("yuris: name "+who2+" (joined line)");Emit(new{type="hookName",text=who2});}text=text.Substring(at2+len2);if(text.Length==0)return;}}}
    if(YurisAutoLine(name,text)){string key=tp.Key();bool move=false;var now0=DateTime.UtcNow;lock(Gate){KrkrLineAt[key]=now0;Candidate cur;DateTime at;
      if(Selected!=key){bool has=Selected!=""&&Candidates.TryGetValue(Selected,out cur);cur=has?Candidates[Selected]:null;int mine=YurisRank(name),theirs=has&&YurisFolded(Selected)?YurisRank(cur.name):-1;bool writable=has&&cur.embed&&!cur.hideOnly;bool quiet=!KrkrLineAt.TryGetValue(Selected,out at)||(now0-at).TotalSeconds>10;move=!writable&&(Selected==""||mine>theirs||mine==theirs&&quiet);}}
     if(move){Diagnostic("yuris: dialogue stream "+name+" id="+key+" (folded x"+fold+")");FromMemory=false;MemorySaved=false;Select(key);}}}}
  ObserveReaderCadence(tp,text);
  /* 2026-12-06 (#1872 WHITE ALBUM2 opening, core/movie-track.cjs) a script string that plays a video the game's seed has a subtitle track
     for (source.movieTracks cue, sent as movieCues): reported as hookCue, from whichever stream of the hook carries it, selected or not.
     The string itself is handled below as before (a label: passed back unchanged, not a line). No cues = nothing is reported. */
  {string cue=MovieCue(text);if(cue!=null){Diagnostic("movie cue "+name+" "+Json.Serialize(cue));Emit(new{type="hookCue",cue=cue,stream=tp.Key()});}}
  // QuoteOpen is updated below with the incoming line, which may close this quotation.
  bool bgiTail=ProfileBgiQuoteSpans&&name=="EmbedBGI"&&tp.ctx2==1&&tp.Key()==Selected&&!SkipHeld&&QuoteOpen;
  /* 2026-11-12 (user, ファタモルガーナの館: "又出现复读"): a per-glyph draw stream (tTVPNativeBaseBitmap::DrawText, KiriKiri1) interleaves the frames of the typewriter, "そうそすれうそばす、れう…", about 0.2 s after a clean stream sent the line. Such a frame is the clean line, wherever it comes from and whichever stream is selected. */{string clean=CleanOrRemember(tp.Key(),text);if(clean!=text)Diagnostic("interleave "+name+" chars="+text.Length+" -> "+clean.Length);text=clean;}/* 2026-11-12 (ファタモルガーナの館: the scenario stream also carries image, music and menu names, "選択ライン", "女中のテーマピアノソロ"): what EmbedTextPolicy.Label calls a label is passed back unchanged and is not a line to show either; a short all-hiragana line ("なるほど") is still a line. */bool wasSelected,chosenHere=false;{bool selected;lock(Gate){selected=tp.Key()==Selected;}wasSelected=selected;if(selected&&UnshownLabel(text)){bool probeOnly;lock(Gate){DialogueHideReady.Remove(tp.Key());Candidate lc;Candidates.TryGetValue(tp.Key(),out lc);probeOnly=LabelStopsEmbed(lc);}if(!GpuLittlecheeseLine(text))GlyphOff();/* 2026-11-19 (live 素晴らしき日々, BGI: one label "屋上と" turned the selected writable stream's embed off and only the GDI probe is ever turned back on, so every later line stayed on screen under the reader): a writable stream decides per line in OnEmbed and keeps its embed; only a probe stream is switched off */if(probeOnly){MarkEmbedDirty(tp.Key());FlushEmbedSync();}Diagnostic("label not shown "+name+" "+Json.Serialize(text));return;}if(selected)QuoteOpen=QuoteState(text,QuoteOpen);}bool ietPacket=ProfileArtemisIet&&name=="EmbedArtemis";if(!ietPacket){string clean=EmbedSourceBatch.Unrepeat(text);if(clean!=text&&!KeepGdiRepetition(name,tp,text))text=clean;}/* E501 (live CLANNAD beta.24: 「タイトルメニュー」 still reached the reader as the first line, from the stream the reader reads, not only from aux): text that is part of the game window title is never a line, whatever stream sends it */{string tt=text.Trim(),cap=GameCaption();if(tt.Length>=2&&tt.Length<=40&&cap.Length>0&&cap.Contains(tt)){Diagnostic("window caption not shown "+name+" "+Json.Serialize(tt));return;}}{Candidate nameStream;bool isName;lock(Gate){isName=Candidates.TryGetValue(tp.Key(),out nameStream)&&nameStream.role==2;}BodyMessageLine(nameStream,text);if(isName){
   if(text.Length<=40){
    Emit(new{type="hookName",text=text});
    if(GlyphNames&&GlyphWanted())GlyphSend("EXTRA n "+System.Text.RegularExpressions.Regex.Replace(text,@"[\r\n\u2028\u2029]+"," "));
   }
   return;
  }}if(EmbedTextPolicy.Container(text))ContainerSample(name,text);/* #115 (user: after syncing the prologue once, entering it again needed another sync and its first lines were lost): some engines (Type-Moon) open a new thread context of the very same hook per chapter. A dialogue-length line from such a sibling, while the chosen stream has been quiet for 3 s, moves the selection there before the line is handled, and the new stream is remembered. */{bool follow=false;lock(Gate){Candidate sib,cur;follow=Enabled&&Selected!=""&&tp.Key()!=Selected&&Candidates.TryGetValue(tp.Key(),out sib)&&Candidates.TryGetValue(Selected,out cur)&&SameHookNewContext(cur,sib)&&!sib.firstGlyphs&&(DateTime.UtcNow-LastSourceAt).TotalSeconds>=3&&DialogueLike(text)&&!Typing(sib.prevSample,text);}if(follow){Diagnostic("follow new context of the selected hook "+name+" id="+tp.Key());MemorySaved=false;chosenHere=true;Select(tp.Key());}}/* E609 (DDLC Plus in Japanese, beta.41: "不捕捉不替换"; log: the remembered stream TMP_Text.set_text only carried menu labels and English OS text in this build, every story line came through TextTypewriterEffect.StartText and was shown as aux, so nothing was read, hidden or replaced). Any engine: while the selected stream gives no dialogue-like line, a readable stream that is not a name stream and gives three different dialogue-like lines in a row, paced like reading (0.35 s or more apart, so a backlog dump does not count), takes over; a stream that cannot write back needs five when the selected one can. A stream the player picked by hand is never left. */{bool steal=false;string was="";int got=0;string cap=GameCaption();var twinOn=new List<ThreadParam>();lock(Gate){Candidate rv;DateTime now=DateTime.UtcNow;if(tp.Key()==Selected){Told(text);if(DialogueLike(text)){DialogueRivals.Clear();LastSelectedLine=text;LastSelectedLineAt=now;foreach(var kv in OtherLines)if(Math.Abs((now-kv.Value.Value).TotalMilliseconds)<1500&&SameLine(kv.Value.Key,text))JaTwinHit(kv.Key,twinOn);}}/* 2026-11-21 (user, Aokana: the line was typed out in the original, then vanished). Its typewriter sets the whole line every frame with a
   per-character <alpha> fade; LunaHook buffers those frames into one output, often over the 600 characters DialogueLike allows. A stream
   whose output repeats the selected line row by row is still a twin. */else if(Enabled&&Selected!=""&&Candidates.TryGetValue(tp.Key(),out rv)&&rv.embed&&rv.role!=2&&rv.role!=3&&!DialogueLike(text)&&DialogueLike(LastSelectedLine)&&Math.Abs((now-LastSelectedLineAt).TotalMilliseconds)<1500&&SameLine(text,LastSelectedLine))JaTwinHit(tp.Key(),twinOn);else if(Enabled&&Selected!=""&&Candidates.TryGetValue(tp.Key(),out rv)&&rv.role!=2&&rv.role!=3&&DialogueLike(text)&&Candidates.ContainsKey(Selected)){/* the same line on another writable stream (a second setter of the same box) within 1.5 s of the selected line, twice: a Japanese twin, hidden with the selected line (OnEmbed) */if(rv.embed){OtherLines[tp.Key()]=new KeyValuePair<string,DateTime>(text,now);if(Math.Abs((now-LastSelectedLineAt).TotalMilliseconds)<1500&&SameLine(text,LastSelectedLine))JaTwinHit(tp.Key(),twinOn);}Candidate cur=Candidates[Selected];if(!ManualPick&&!JaTwins.Contains(tp.Key())&&!rv.firstGlyphs&&(now-LastSelectedLineAt).TotalSeconds>=3&&!KeepStream(cur.name)&&!SameHookNewContext(cur,rv)&&!EngineDialogueSibling(cur,rv)&&!SelectedLineStands()&&!ToldPage(text)&&!(YurisFolded(Selected)&&YurisRank(rv.name)>0)&&!AutoSkipped(rv.name)&&!KrkrDrawnLabels(rv.name,text)&&!AutoSelectSkipped(rv.name)&&!EmbedTextPolicy.Unreadable(text)&&!EmbedTextPolicy.AuxNoise(text,cap)){DialogueRival r;if(!DialogueRivals.TryGetValue(tp.Key(),out r)){r=new DialogueRival();DialogueRivals[tp.Key()]=r;}if(Scrolled(r.last,text))r.last=text;else if(text!=r.last&&(now-r.at).TotalSeconds>=0.35){r.hits++;r.last=text;r.at=now;}/* E610 (live DDLC Plus: the remembered plugin stream was resumed, then the stale-memory auto-select took a menu label stream before the story began): the remembered stream takes the selection back with its first dialogue line */if(r.hits>=(RememberedCode!=""&&rv.code==RememberedCode?1:rv.embed||!cur.embed?3:5)){steal=true;was=Selected;got=r.hits;DialogueRivals.Clear();}}}}if(twinOn.Count>0)ScheduleEmbedSync();if(steal){string wasCode="";lock(Gate){Candidate w;if(Candidates.TryGetValue(was,out w))wasCode=w.code??"";}Diagnostic("leave dialogue-less stream "+was+" for "+name+" id="+tp.Key()+" ("+got+" dialogue lines there, none on the selected stream)");Emit(new{type="hookStreamLeft",id=was,code=wasCode,to=tp.Key()});FromMemory=false;MemorySaved=false;SelectedUnreadableRun=0;SelectedReadableRun=0;chosenHere=true;Select(tp.Key());/* 2026-11-21 (user, Aokana: the first lines showed the original): the line that won the switch is the selected line, so its own twins repeating it moments later (another context of the same setter, the typewriter) are recognised on this line, not on the next */lock(Gate){if(DialogueLike(text)){LastSelectedLine=text;LastSelectedLineAt=DateTime.UtcNow;}}}}/* E407 choices: short Japanese text from any stream other than the dialogue and name streams goes to the reader as auxiliary text (read-only, never written back); the reader keeps only what OCR finds drawn as separate rows. */{Candidate aux=null;bool other;lock(Gate){other=(Selected!=""&&tp.Key()!=Selected||Selected==""&&AutoSelectSkipped(name))&&Candidates.TryGetValue(tp.Key(),out aux)&&aux.role!=2;}/* #468 a longer multi-line text of another stream (the whole text box as the game holds it, TMP set_text of an NVL page) is page evidence only: core/hook-native.cjs auxPage */if(other&&text.Length>200&&text.Length<=4000&&text.IndexOf((char)10)>=0&&System.Text.RegularExpressions.Regex.IsMatch(text,"[぀-ヿ一-鿿]"))Emit(new{type="hookPageText",text=text,sourceName=name});if(other&&text.Length<=200&&System.Text.RegularExpressions.Regex.IsMatch(text,"[぀-ヿ一-鿿]")&&EmbedTextPolicy.AuxNoise(text,GameCaption())){Diagnostic("aux noise "+name+" "+Json.Serialize(text.Length>40?text.Substring(0,40):text));}else if(other&&text.Length<=200&&System.Text.RegularExpressions.Regex.IsMatch(text,"[぀-ヿ一-鿿]")){Diagnostic("aux "+name+" role "+aux.role+" chars="+text.Length+" text="+(text.Length>60?text.Substring(0,60):text).Replace("\n","/"));{string auxOut=(KrkrRank(name)>0||(name??"").StartsWith("KiriKiri",StringComparison.Ordinal))&&KrkrNoKag()?KrkrSplitOptions(text):text;if(auxOut!=text)Diagnostic("krkr no-KAG: options split "+name+" "+auxOut.Replace("\n"," | "));Emit(new{type="hookAuxText",text=auxOut,sourceName=name,role=aux.role});}}}/* 2026-11-13 foreign twin (see OnEmbed): a writable stream that is not selected only reaches OnEmbed once embedding is on for it, so it is switched on the first time it carries Latin prose while hiding is active. */{Candidate twin;bool on=false;lock(Gate){on=ReplacementEnabled&&Enabled&&Connected&&Selected!=""&&tp.Key()!=Selected&&Candidates.TryGetValue(tp.Key(),out twin)&&twin.embed&&twin.role!=2&&ForeignTwin(text)&&TwinEmbed.Add(tp.Key());if(on)MarkEmbedDirty(tp.Key());}if(on){ScheduleEmbedSync();Diagnostic("foreign twin embedding on "+name+" id="+tp.Key());}}if(name=="Leaf"){LatestLeaf=text;LatestLeafAt=DateTime.UtcNow;}lock(Gate){Candidate c;if(Candidates.TryGetValue(tp.Key(),out c)){string sample=text.Length>100?text.Substring(0,100)+"…":text;if(c.sample!=sample){c.prevSample=c.sample;c.sample=sample;List();}}if(c!=null&&c.embed&&c.name=="EmbedCS2"&&c.tp.ctx2==1&&Selected!=""&&Candidates.ContainsKey(Selected)&&Candidates[Selected].name=="EmbedCS2"&&Candidates[Selected].tp.ctx2!=1){chosenHere=true;Select(tp.Key());Diagnostic("auto-upgrade CatSystem scenario role; history role is not the rendered dialogue");}/* the selected stream went quiet and the same hook (same code) now carries the dialogue in a new context (after a name-entry screen): follow it after two such lines */if(Selected!=""&&tp.Key()==Selected){SelectedTextAt=DateTime.UtcNow;SameHookHits.Clear();}else if(Selected!=""&&c!=null&&Candidates.ContainsKey(Selected)&&Candidates[Selected].code==c.code&&c.role!=2&&c.role!=3&&!c.firstGlyphs&&(DateTime.UtcNow-SelectedTextAt).TotalSeconds>8&&SameHookLine(text)){/* 2026-11-19 (素晴らしき日々, user test 11:17Z: the game's LOG screen drew 50 old lines through this hook in another context in 0.3 s; it was followed, and on the way back the dialogue context had lost its write-back: read-only, no hiding, no names). Lines that come as a burst (under 0.35 s apart: a LOG, backlog or recollection page) never count; only lines paced like reading do, one line each (a text holding a page of lines is a dump) */int hits;DateTime seen;double since=SameHookSeen.TryGetValue(tp.Key(),out seen)?(DateTime.UtcNow-seen).TotalSeconds:double.MaxValue;SameHookSeen[tp.Key()]=DateTime.UtcNow;SameHookHits.TryGetValue(tp.Key(),out hits);hits=SameHookPace(hits,since,text);SameHookHits[tp.Key()]=hits;if(hits>=2){SameHookHits.Clear();SelectedTextAt=DateTime.UtcNow;Candidate was=Candidates[Selected];c.embed=was.embed;c.hideOnly=was.hideOnly;c.sourceHide=was.sourceHide;c.gdiProbe=was.gdiProbe;c.glyphHide=was.glyphHide;/* the context left keeps what it was verified as: when the dialogue comes back to it, it writes back again (it used to be set read-only here) *//* same hook, same nature: the new context takes over what the old one was verified as, so no ranking pulls the selection back */Diagnostic("follow "+c.name+": the selected context went quiet, the same hook carries the dialogue in "+tp.Key());chosenHere=true;Select(tp.Key());}}/* 2026-12-01 制服カノジョ3（制服女友3）: the first stream of the run (a mscorlib String hook, float vectors on the WARNING screen) was taken as the dialogue only for being alone; a stream the profile names in source.autoSelectSkip is never auto-selected, the lone-stream shortcut included *//* nor on a printf template, the name of our own event included (Fate/stay night REMASTERED: the sentences of the whole run never came) */if((Selected==""||StaleMemory())&&!EmbedTextPolicy.PrintfTemplate(text)&&Candidates.Count==1){Candidate only;if(Candidates.TryGetValue(tp.Key(),out only)&&SoleCandidatePick(only.name)){FromMemory=false;chosenHere=true;Select(tp.Key());}}
   // Several streams (MAGES engines send each line twice): the first engine stream that carries a real Japanese line
   // is taken; name, mail, choice and plain GDI/API drawing streams are not.
   else if(Selected!=""&&c!=null&&c.embed&&tp.Key()!=Selected&&Candidates.ContainsKey(Selected)&&!Candidates[Selected].embed&&Candidates[Selected].sample==c.sample&&!String.IsNullOrWhiteSpace(c.sample)){Diagnostic("prefer embeddable "+c.name+" over "+Candidates[Selected].name);chosenHere=true;Select(tp.Key());}
   else if((Selected==""||(StaleMemory()&&tp.Key()!=Selected)||(tp.Key()!=Selected&&SelectedUnreadableRun>=2&&SelectedReadableRun<2))&&!EngineScriptStopped&&c!=null&&c.role!=2&&c.role!=3&&!c.firstGlyphs&&!AutoSkipped(c.name)&&!AutoSelectSkipped(c.name)&&!KrkrDrawnLabels(c.name,text)&&text.Length<=600&&FirstDialoguePiece(c,text)&&!EmbedTextPolicy.Unreadable(text,c.code)){bool leave=Selected!=""&&SelectedUnreadableRun>=2;FromMemory=false;if(leave){MemorySaved=false;Diagnostic("leave unreadable stream "+Selected+" ("+SelectedUnreadableRun+" lines in a row) for "+c.name);}SelectedUnreadableRun=0;SelectedReadableRun=0;chosenHere=true;Select(tp.Key());Diagnostic("auto-select "+c.name+" (first dialogue stream of "+Candidates.Count+")");/* 2026-12-06 (#1872 WHITE ALBUM2, a PC with no remembered stream: the line that chose EmbedLeaf was already answered unchanged before the choice; the reader took it for written back and drew a second Japanese line over the game's) the line that selects its stream is reported as not written back */ReportWriteback(tp,text,false);}/* 2026-11-15 (沙耶の唄: the auto-select took Nitroplus3, whose every line is UTF-8 read as Shift-JIS, and the Japanese NitroPlus stream stayed aux): a stream is never auto-selected on an unreadable line, and a selected stream that gives two unreadable lines in a row is left for the next stream with a readable dialogue line */if(Enabled&&tp.Key()==Selected){if(EmbedTextPolicy.Unreadable(text,c==null?"":c.code))SelectedUnreadableRun++;else{SelectedUnreadableRun=0;SelectedReadableRun++;}}if(Enabled&&tp.Key()==Selected&&DialogueLike(text))RememberRead();
/* 2026-12-22 (TRUE REMEMBRANCE: the reader chose Krkr2wcs on another thread while that stream was handing over the sound file name
   「水滴」; the label check above had run before the choice, so the name was drawn as the line): asked again where the line goes out,
   in a game whose profile asks for it (source.labelRecheck). 2027-01-02 (QLIE, after a restart: its script's word for nothing, 「none」,
   was the first text of the only stream, chose it and stood on the title as the line): a text that chose its own stream is asked too
   when it has no Japanese letter; a short Japanese one (old BGI 「《特別被災地区》──」) goes out as before */
   if(ProfileLabelRecheck&&!wasSelected&&(!chosenHere||WithoutJapanese(text))&&Enabled&&tp.Key()==Selected&&UnshownLabel(text)){Diagnostic("label not shown "+name+" "+Json.Serialize(text)+" (stream chosen while it was read)");return;}
   if(ProfileNumberedOptions&&Enabled&&tp.Key()==Selected){int optionsAt;List<string> options=NumberedList(text,out optionsAt);if(options!=null){Diagnostic("options on the line stream "+Json.Serialize(options));Emit(new{type="hookAuxText",text=String.Join("\n",options),sourceName=name+" batch",role=0});text=text.Substring(0,optionsAt).TrimEnd();if(text.Length==0)return;}}
   if(Enabled&&tp.Key()==Selected){if(WholeCalls(code)){string whole=EmbedBatch.LastWhole(text);if(whole!=text){Diagnostic("several strings of the game in one output chars="+text.Length+" last="+whole.Length);text=whole;}else EmbedBatch.Known(text);}string latest=EmbedBatch.LastLine(text,DateTime.UtcNow);string final=ProfileArtemisQuoteSpans&&name=="Artemis64x"&&!SkipHeld?EmbedBatch.ArtemisQuoteLine(text,DateTime.UtcNow):latest;bool artemisJoined=final!=latest;
    bool bgiJoined=bgiTail&&latest!=text&&EmbedBatch.ClosesQuotedTail(text,DateTime.UtcNow,ref final);
    if(ietPacket){final=text;artemisJoined=true;}if(final!=text){Diagnostic("coalesced source batch chars="+text.Length+" final="+final.Length);if(!artemisJoined)ChoiceBatch(name,EmbedBatch.Recent(DateTime.UtcNow));text=final;}string joined=text;var utage=TakeUtageRead(code,text);if(text.Length>4000)text=text.Substring(0,4000);text=StripCodes(text);{bool wasZh=HookTarget.ChineseText;HookTarget.ObserveLanguage(text);if(HookTarget.ChineseText!=wasZh){MarkAllEmbedDirty();ScheduleEmbedSync();}}ReceivedText=true;LastSourceAt=DateTime.UtcNow;LastLiveSourceAt=LastSourceAt;Diagnostic("source id="+tp.Key()+" chars="+text.Length);GlyphLine(text);ReportLineWriteback(tp,joined,text);
    if(utage!=null)EmitUtageSource(code,name,text,probe,utage);
    else {
     List<string> pageParts=null;double pageAge=0;
     if(final==text&&!SkipHeld&&!artemisJoined)pageParts=bgiJoined?null:EmbedBatch.Parts(text,DateTime.UtcNow,out pageAge);
     if(pageParts!=null){Diagnostic("source parts="+pageParts.Count+" age="+(int)pageAge);Emit(new{type="hookSource",text=text,sourceName=name,sourceCode=code,hookActive=true,glyphWatch=GlyphWatching(),streamProbe=probe,parts=pageParts.ToArray(),partsAgeMs=(int)pageAge});}
     else if(ietPacket)Emit(new{type="hookSource",text=text,sourceName=name,sourceCode=code,hookActive=true,glyphWatch=GlyphWatching(),streamProbe=probe,ietPages=Interlocked.Exchange(ref IetPagePieces,0)});
     else if(IsTextOut(name))EmitGdiPage(text,name,code,probe);
     else Emit(new{type="hookSource",text=text,sourceName=name,sourceCode=code,hookActive=true,glyphWatch=GlyphWatching(),streamProbe=probe});
    }
    if(File.Exists(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"enable-hook-probe.flag"))&&Interlocked.Exchange(ref ProbePending,1)==0)new Thread(delegate(){try{Thread.Sleep(250);CaptureProbe();}finally{ProbePending=0;}}){IsBackground=true,Priority=ThreadPriority.BelowNormal}.Start();}}}
 /* 2026-11-13 (ファタモルガーナの館: the two options 「……おはよう……」「…………」 came on the dialogue stream itself, one right after
    the other, and the batch merge kept only the last as a line). A batch of 2-8 short pieces (at most 30 characters, no
    sentence end, labels left out) is also handed to the reader as choice candidates, read-only; OCR still decides. */
 /* choice.numbered: the options of a question as the engine hands them over, 「１．…」 and on. Two rows at least, numbered in order, at the
    end of the text; what stands before them is the line. */
 static volatile bool ProfileNumberedOptions;
 internal static bool NumberedRow(string text){return System.Text.RegularExpressions.Regex.IsMatch(text??"",@"^\s*[１-９]．\S");}
 internal static List<string> NumberedList(string text,out int at){
  at=(text??"").LastIndexOf("１．",StringComparison.Ordinal);if(at<0)return null;
  var rows=new List<string>();int from=at;
  for(int n=2;;n++){
   int next=n>9?-1:text.IndexOf((char)('０'+n)+"．",from+2,StringComparison.Ordinal);
   string row=text.Substring(from,(next<0?text.Length:next)-from).Trim();
   if(row.Length<3||row.Length>80)return null;
   rows.Add(row);if(next<0)break;from=next;
  }
  return rows.Count<2?null:rows;
 }
 internal static bool NumberedSelfTest(){int at;var rows=NumberedList("女は初めてだった。１．苦手だ、こいつ２．なんとなく心地良い",out at);
  return rows!=null&&at==9&&rows.Count==2&&rows[0]=="１．苦手だ、こいつ"&&rows[1]=="２．なんとなく心地良い"&&NumberedList("１．そのとおり、と答えた。",out at)==null&&NumberedList("「１１月も終わりだからな」",out at)==null&&NumberedRow("１．苦手だ、こいつ")&&!NumberedRow("「もう１１月」");}
 static void ChoiceBatch(string name,List<string> lines){var pieces=new List<string>();foreach(string raw in lines){string t=(raw??"").Trim();if(t.Length==0||pieces.Contains(t)||EmbedTextPolicy.Label(t))continue;pieces.Add(t);}
  if(pieces.Count<2||pieces.Count>8)return;foreach(string t in pieces)if(t.Length>30||System.Text.RegularExpressions.Regex.IsMatch(t,"[。」』！？!?]$"))return;
  if(!pieces.Exists(t=>System.Text.RegularExpressions.Regex.IsMatch(t,"[぀-ヿ一-鿿]")))return;
  Diagnostic("choice batch "+name+" "+Json.Serialize(pieces));Emit(new{type="hookAuxText",text=String.Join("\n",pieces),sourceName=name+" batch",role=0});}
 static void Input(){string line;while(!Quit&&(line=Console.ReadLine())!=null){try{StartHoldTouch();var d=Json.Deserialize<Dictionary<string,object>>(line);string type=Convert.ToString(d["type"]);if(type=="rescan")Rescan();else if(type=="learned"){object lt;if(d.TryGetValue("text",out lt)&&lt is string&&Convert.ToString(d["layer"])=="gpu")SetGpuKnown((string)lt);}else if(type=="gpuRead"){GpuReadOnly(Convert.ToBoolean(d["on"]));}else if(type=="probeStreams"){long probe;if(d.ContainsKey("id")&&Int64.TryParse(Convert.ToString(d["id"]),out probe))ProbeStreams(probe);}else if(type=="profile"){ApplyProfile(d);}else if(type=="wheelHold"){SetReaderWheel(Convert.ToInt32(d["mode"]));}else if(type=="engineGiveWay"){object ms;double v=d.TryGetValue("ms",out ms)?Convert.ToDouble(ms):3000;Interlocked.Exchange(ref GiveWayUntil,DateTime.UtcNow.AddMilliseconds(Math.Max(0,Math.Min(10000,v))).Ticks);}else if(type=="sourceLanguage"){object lv;string lang=d.TryGetValue("value",out lv)?Convert.ToString(lv):"";if(lang=="zh"||lang=="zh!"||lang=="ja"){HookTarget.SetSourceLanguage(lang);GlyphOff();if(Selected!="")Select(Selected);else SyncGpuRenderers();}}else if(type=="waitMarker"){if(WaitHook!=null){if(SharedResourceStream)WaitHook.Disable();else WaitHook.Update(d,Enabled&&Connected);}}else if(type=="probe"){object pv;ProbeWanted=!ProfileKeepGameDialogue&&d.TryGetValue("on",out pv)&&Convert.ToBoolean(pv);Probe();ConvertedOff();}else if(type=="glyphMarks"){object ov;GlyphMarks=d.TryGetValue("on",out ov)&&Convert.ToBoolean(ov);GlyphSend(GlyphMarks?"MARK on":"MARK off");}else if(type=="codepage"){object cv;int cp;if(d.TryGetValue("value",out cv)&&Int32.TryParse(Convert.ToString(cv),out cp)&&(cp==932||cp==936||cp==950||cp==65001)&&cp!=Codepage){Codepage=cp;if(Started)Luna_Settings(180,cp,4000,4000,false);Emit(new{type="hookCodepage",codepage=cp});}}else if(type=="glyphExtras"){object nv,cv;SetGlyphNames(d.TryGetValue("names",out nv)&&Convert.ToBoolean(nv));if(d.TryGetValue("choices",out cv)){GlyphSend("EXTRA-CLEAR o");var items=cv as System.Collections.IList;if(items!=null&&GlyphWanted())foreach(object it in items){string t=Convert.ToString(it)??"";t=System.Text.RegularExpressions.Regex.Replace(t,@"[\r\n\u2028\u2029]+"," ").Trim();if(t.Length>0&&t.Length<=200)GlyphSend("EXTRA o "+t);}}}else if(type=="glyphMode"){object mv,av,bv;GlyphAll=d.TryGetValue("all",out av)&&Convert.ToBoolean(av);GlyphBlind=d.TryGetValue("blind",out bv)&&Convert.ToBoolean(bv);GlyphModeSet(d.TryGetValue("mode",out mv)?Convert.ToString(mv):"",true);}else if(type=="glyphUse"){object uv;object wv;GlyphWaits=d.TryGetValue("waits",out wv)&&true.Equals(wv);GlyphUseSet(d.TryGetValue("use",out uv)?Convert.ToString(uv):"");SyncGdiWatch();}else if(type=="dialogAway"){object av;bool away=d.TryGetValue("away",out av)&&Convert.ToBoolean(av);bool was=OverlayGate.DialogAway;OverlayGate.DialogAway=away;if(away!=was)Diagnostic("reading layer away with the game's text window: "+(OverlayGate.DialogAway?"the game's text stays hidden":"over"));}else if(type=="lineStays"){object ls;LineStays=d.TryGetValue("on",out ls)&&Convert.ToBoolean(ls);}else if(type=="skipHeld"){object hv;SetSkipHeld(d.TryGetValue("held",out hv)&&Convert.ToBoolean(hv));}else if(type=="select"){ReplacementEnabled=!SafeMode&&d.ContainsKey("replace")&&Convert.ToBoolean(d["replace"]);string chosen=Convert.ToString(d["id"]);if(chosen!=Selected)MemorySaved=false;ManualPick=d.ContainsKey("manual")&&Convert.ToBoolean(d["manual"]);Select(chosen);}else if(type=="disable"){object why;string reason=d.TryGetValue("reason",out why)?Convert.ToString(why):"";Deactivate(reason=="script-vm-capture-only"||reason=="reader-preflight"||reason=="layout-calibration"||reason=="reader-profile"||reason=="reader-unbound"||reason=="cover-disabled"?reason:"client-request");}else if(type=="cover"){SetCover(Convert.ToBoolean(d["on"]));}else if(type=="enable"){ReplacementEnabled=!SafeMode;ApplySettings();if(Selected!="")Select(Selected);else SyncGpuRenderers();}else if(type=="glyphConv"){object ov;bool ok=d.TryGetValue("ok",out ov)&&Convert.ToBoolean(ov);/* oss-universal conv source: only the compositor confirms it (it saw the marks) or turns it off */GlyphSend(ok?"CONV ok":"CONV off");Diagnostic("glyph conv "+(ok?"ok":"off")+" (compositor)");}else if(type=="textMarks"){object mv;SetMarks(d.TryGetValue("on",out mv)&&Convert.ToBoolean(mv));}else if(type=="quit"){Quit=true;break;}}catch(Exception e){Diagnostic("input-error "+e.Message);Status("Hook 设置未生效，请重新选择对话文本流");}}SetReaderWheel(0);Quit=true;}
 /* 2026-11-20 (#483 Fate/stay night REMASTERED, Steam: "打开就闪退"; every failed run was injected 1-3 s after the process
    started, the one good run long after: the GPU layer's threads never ran and a later LoadLibrary timed out, so the loader
    lock stayed taken once LunaHook put its generic kernel32/user32 hooks on a game still loading its modules). A game in its
    first seconds is injected only once it has loaded a graphics module (a GDI game has none to load, StartupSettle in HookTarget.cs) and its
    window answers, or after StartupSettleMs at most; a game already running is injected at once. */
 const int StartupSettleMs=10000;
 [DllImport("kernel32.dll",SetLastError=true)] static extern IntPtr CreateToolhelp32Snapshot(uint flags,uint pid);
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] static extern bool Module32FirstW(IntPtr snap,ref ModuleEntry32 e);
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] static extern bool Module32NextW(IntPtr snap,ref ModuleEntry32 e);
 [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)] struct ModuleEntry32{public uint dwSize,th32ModuleID,th32ProcessID,GlblcntUsage,ProccntUsage;public IntPtr modBaseAddr;public uint modBaseSize;public IntPtr hModule;[MarshalAs(UnmanagedType.ByValTStr,SizeConst=256)]public string szModule;[MarshalAs(UnmanagedType.ByValTStr,SizeConst=260)]public string szExePath;}
 [DllImport("user32.dll")] static extern IntPtr SendMessageTimeoutW(IntPtr h,uint msg,IntPtr w,IntPtr l,uint flags,uint timeout,out IntPtr result);
 static List<string> ModuleNames(uint pid){var names=new List<string>();IntPtr snap=CreateToolhelp32Snapshot(0x18,pid);if(snap==IntPtr.Zero||snap==new IntPtr(-1))return names;try{var e=new ModuleEntry32();e.dwSize=(uint)Marshal.SizeOf(typeof(ModuleEntry32));if(Module32FirstW(snap,ref e))do names.Add(e.szModule);while(Module32NextW(snap,ref e));}finally{CloseHandle(snap);}return names;}
 [DllImport("user32.dll")] static extern bool IsHungAppWindow(IntPtr h);
 /* the wait is only for the generic-hook path: no remembered stream or engine-specific address, no Unity/KiriKiri runtime next to
    the program, and no thread of the game still suspended (MeguLit's own suspended start injects before the game runs) */
 internal static bool UnknownEngine(bool resume,bool island,ulong mages,string unity,string remembered,string exe){if(resume||island||mages!=0||(unity??"")!=""||(remembered??"")!="")return false;
  return EngineFileNear(exe)=="";}
 /* an engine MeguLit knows from the game's own files on first play (the names services/engine-fingerprint.cjs reads, plus BGI,
    CatSystem2 and MAGES archives): such a game keeps the early injection its engine hook needs */
 internal static readonly System.Text.RegularExpressions.Regex EngineFile=new System.Text.RegularExpressions.Regex(@"(\.(xp3|ain|ypf|rpa|rgssad|rgss2a|rgss3a|wolf|cpz|iga|int|mpk|cpk|rio|pck|arc|dat\.pck)$)|^(unityplayer\.dll|gameassembly\.dll|scene\.pck|gameexe\.dat|nw\.dll|package\.nw|siglus\w*\.exe)$",System.Text.RegularExpressions.RegexOptions.IgnoreCase);
 internal static string EngineFileNear(string exe){try{string dir=Path.GetDirectoryName(exe??"");if(dir=="")return "";foreach(var f in Directory.GetFiles(dir)){string n=Path.GetFileName(f);if(EngineFile.IsMatch(n))return n;}foreach(var d in Directory.GetDirectories(dir))if(d.EndsWith("_Data",StringComparison.OrdinalIgnoreCase))return Path.GetFileName(d);}catch{}return "";}
 /* 2026-12-25 hide.startHold (native/fontprobe/StartHold.h): a game MeguLit starts waits at its first window, before it draws a
    sentence, until this event is set. Set once every layer's DLL is in, the reader's settled profile has arrived, and neither the reader
    nor the engine side has said anything for StartHoldQuietMs: the engine observers look at their control file every 250 ms. A game
    that is not held has no such event. */
 const int StartHoldQuietMs=300;static System.Threading.EventWaitHandle StartHold;static long StartHoldAt;
 static void StartHoldTouch(){Interlocked.Exchange(ref StartHoldAt,DateTime.UtcNow.Ticks);}
 static void StartHoldFind(){try{StartHold=System.Threading.EventWaitHandle.OpenExisting("MeguLitHold-"+Pid);StartHoldTouch();Diagnostic("start hold: the game waits at its first window");}catch(System.Threading.WaitHandleCannotBeOpenedException){}catch(Exception e){Diagnostic("start hold: "+e.Message);}}
 internal static bool StartHoldOver(bool settled,double quietMs){return settled&&quietMs>=StartHoldQuietMs;}
 static void StartHoldEnd(string why){var held=Interlocked.Exchange(ref StartHold,null);if(held==null)return;try{held.Set();}catch{}held.Dispose();Diagnostic("start hold ends: "+why);}
 static void StartHoldTick(){if(StartHold!=null&&StartHoldOver(ProfileSettled,(DateTime.UtcNow.Ticks-Interlocked.Read(ref StartHoldAt))/10000.0))StartHoldEnd("the hooks are in and the reader's settings are applied");}
 static bool StartedSuspended(uint pid){try{foreach(ProcessThread t in Process.GetProcessById((int)pid).Threads)if(t.ThreadState==System.Diagnostics.ThreadState.Wait&&t.WaitReason==ThreadWaitReason.Suspended)return true;}catch{}return false;}
 /* 2026-12-25 (KAG3 with its scripts in a plain data folder, cloud run): no archive beside the program, so the start waited for Direct3D and
    let the held game go; its first sentence stayed the game's own on every start. The package rule is KrkrText's */
 static string KnownByFiles(string exe){string f=EngineFileNear(exe);if(f!="")return "engine file "+f;try{return KrkrPackage(exe)?"KiriKiri package":"";}catch{return "";}}
 static bool GenericHookStart(){string why=Resume!=null?"remembered stream":KnownIsland?"known island":MagesAddress!=0?"MAGES address":(RememberedCode??"")!=""?"remembered hook code":"";if(why=="")why=KnownByFiles(HookTarget.ExePath);if(why==""&&StartedSuspended(Pid))why="started suspended";if(why!=""){Diagnostic("startup settle not needed ("+why+")");return false;}return true;}
 static void WaitStartupSettled(uint pid){try{var p=Process.GetProcessById((int)pid);double age=(DateTime.Now-p.StartTime).TotalMilliseconds;if(age>=StartupSettleMs)return;var sw=Stopwatch.StartNew();
  var draws=StartupSettle.DrawsWith(HookTarget.ExePath);Diagnostic("startup settle: generic-hook game "+(int)age+" ms old, draws with "+draws+", waiting for "+(draws==StartupSettle.Draws.Gdi?"":"graphics module + ")+"answering window (at most "+StartupSettleMs+" ms)");
  /* held at its first window: the thread that would load modules stands outside the loader, so nothing has to settle. A graphics module that
     only comes after the window cannot come while the game is held */
  if(StartHold!=null){if(StartupSettle.ModulesReady(draws,ModuleNames(pid))){Diagnostic("startup settle not needed (the game is held)");return;}StartHoldEnd("the graphics module comes after the window");}
  string missing=StartupSettle.Wait(draws,age,StartupSettleMs,()=>sw.Elapsed.TotalMilliseconds,()=>p.HasExited,()=>{p.Refresh();IntPtr w=p.MainWindowHandle,r;
   return w==IntPtr.Zero?"no main window":IsHungAppWindow(w)?"window hung":SendMessageTimeoutW(w,0,IntPtr.Zero,IntPtr.Zero,2/* SMTO_ABORTIFHUNG */,500,out r)==IntPtr.Zero?"window does not answer":"";},()=>ModuleNames(pid),Thread.Sleep);
  Diagnostic(missing==""?"startup settled: waited "+sw.ElapsedMilliseconds+" ms, process "+(int)(age+sw.ElapsedMilliseconds)+" ms old":"startup settle: waited "+sw.ElapsedMilliseconds+" ms, still "+missing+"; injecting as before");}catch(Exception e){Diagnostic("startup settle skipped "+e.Message);}}
 /* 2026-11-20 (#483 fallback while the root cause is an inference): a game that vanishes within QuickVanishMs of being joined,
    with no line read and no exit code seen, twice in a row, runs in the safe mode from then on: no GPU layer, nothing hidden
    or written in the game, MeguLit only reads (and says so). A run that lasts or reads a line clears the count. Kept in the
    game's GPU canary record ("vanish"). */
 /* the hook status has no language of its own: the safe-mode notice is given in all three UI languages */
 internal const string SafeModeMessage="这部游戏前两次刚启动就退出了，为了不影响游戏，已对它关闭「隐藏游戏原文」和 GPU 隐藏层，只读取文字 / このゲームは前回・前々回とも起動直後に終了したため、ゲームへの影響を避けて「原文を隠す」と GPU 非表示レイヤーをオフにし、文字の読み取りだけを行います / This game closed right after starting twice in a row, so to keep it safe MeguLit has turned off hiding the game's text and the GPU hide layer for it and only reads the text";
 const int QuickVanishMs=60000,QuickVanishLimit=2;static DateTime SessionStart=DateTime.MinValue;static volatile bool SafeMode;
 internal static int QuickVanishNext(int count,double ranMs,bool exited,bool readText){if(!exited)return count;return ranMs<QuickVanishMs&&!readText?count+1:0;}
 static void QuickVanishNote(){if(SessionStart==DateTime.MinValue)return;bool exited=false;try{exited=GameProcess!=null&&GameProcess.HasExited;}catch{}string f=GpuCanaryFile();if(f=="")return;var d=GpuCanaryRead(f);object v;int count=d.TryGetValue("vanish",out v)?Convert.ToInt32(v):0;double ran=(DateTime.UtcNow-SessionStart).TotalMilliseconds;int next=QuickVanishNext(count,ran,exited,ReceivedText);if(next==count)return;d["vanish"]=next;GpuCanaryWrite(f,d);if(next>0)Diagnostic("quick vanish "+next+"/"+QuickVanishLimit+": the game ended "+(int)ran+" ms after it was joined, no line read");}
 static void QuickVanishCheck(){string f=GpuCanaryFile();if(f=="")return;object v;var d=GpuCanaryRead(f);if(!(d.TryGetValue("vanish",out v)&&Convert.ToInt32(v)>=QuickVanishLimit))return;SafeMode=true;ReplacementEnabled=false;Diagnostic("safe mode: the game vanished right after start "+v+" times; nothing is hidden or drawn into the game, MeguLit only reads");Status(SafeModeMessage);}
 static readonly string[] Exports={"Luna_Start","Luna_Settings","Luna_SettingsEx","Luna_ConnectProcess","Luna_CheckIfNeedInject","Luna_UseEmbed","Luna_EmbedCallback","Luna_DetachProcess","Luna_QueryThreadHistory"};
 static IntPtr Probe(string root){string dll=Path.Combine(root,Host);if(!File.Exists(dll))throw new Exception("缺少 LunaHost64.dll，请导入官方 LunaTranslator 的 Hook 组件");IntPtr module=LoadLibraryEx(dll,IntPtr.Zero,8);if(module==IntPtr.Zero)throw new Exception("无法加载 LunaHost64.dll（位数、依赖或版本不匹配）");foreach(string name in Exports)if(GetProcAddress(module,name)==IntPtr.Zero){FreeLibrary(module);throw new Exception("LunaHook 接口版本不兼容，缺少 "+name);}_Luna_Start=(DLuna_Start)Marshal.GetDelegateForFunctionPointer(GetProcAddress(module,"Luna_Start"),typeof(DLuna_Start));_Luna_Settings=(DLuna_Settings)Marshal.GetDelegateForFunctionPointer(GetProcAddress(module,"Luna_Settings"),typeof(DLuna_Settings));_Luna_ConnectProcess=(DLuna_ConnectProcess)Marshal.GetDelegateForFunctionPointer(GetProcAddress(module,"Luna_ConnectProcess"),typeof(DLuna_ConnectProcess));_Luna_CheckIfNeedInject=(DLuna_CheckIfNeedInject)Marshal.GetDelegateForFunctionPointer(GetProcAddress(module,"Luna_CheckIfNeedInject"),typeof(DLuna_CheckIfNeedInject));_Luna_DetachProcess=(DLuna_DetachProcess)Marshal.GetDelegateForFunctionPointer(GetProcAddress(module,"Luna_DetachProcess"),typeof(DLuna_DetachProcess));{IntPtr ins=GetProcAddress(module,"Luna_InsertHookCode");if(ins!=IntPtr.Zero)_Luna_InsertHookCode=(DLuna_InsertHookCode)Marshal.GetDelegateForFunctionPointer(ins,typeof(DLuna_InsertHookCode));}_Luna_UseEmbed=(DLuna_UseEmbed)Marshal.GetDelegateForFunctionPointer(GetProcAddress(module,"Luna_UseEmbed"),typeof(DLuna_UseEmbed));_Luna_EmbedCallback=(DLuna_EmbedCallback)Marshal.GetDelegateForFunctionPointer(GetProcAddress(module,"Luna_EmbedCallback"),typeof(DLuna_EmbedCallback));_Luna_SettingsEx=(DLuna_SettingsEx)Marshal.GetDelegateForFunctionPointer(GetProcAddress(module,"Luna_SettingsEx"),typeof(DLuna_SettingsEx));_Luna_QueryThreadHistory=(DLuna_QueryThreadHistory)Marshal.GetDelegateForFunctionPointer(GetProcAddress(module,"Luna_QueryThreadHistory"),typeof(DLuna_QueryThreadHistory));return module;}
 static bool IsSupportedIsland(string[] args){if(args.Length<4||!String.Equals(args[2],"ISLAND",StringComparison.OrdinalIgnoreCase))return false;try{using(var p=Process.GetProcessById(Int32.Parse(args[0])))using(var hash=System.Security.Cryptography.SHA256.Create())using(var stream=File.OpenRead(p.MainModule.FileName))return BitConverter.ToString(hash.ComputeHash(stream)).Replace("-","")=="474CC11D875D7BE9DF9581F3A55D64698CCF4E760C44013DF403CCED85E505F1";}catch{return false;}}
 // E216: Siglus engine processes use the Siglus-only build whose scenario search also covers newer Steam builds (register-agnostic compare, longer function).
 /* the MeguLitHook32.dll of this runtime folder contains the marker an adapter logs (ToMeCS2_DRAW, ToMeSG_EMBED); false for any other folder */
 static bool MainRuntimeHas(string root,string marker){try{if(!String.Equals(Path.GetFileName(root),"megulithook",StringComparison.OrdinalIgnoreCase))return false;byte[] dll=File.ReadAllBytes(Path.Combine(root,"MeguLitHook32.dll")),m=System.Text.Encoding.ASCII.GetBytes(marker);for(int i=0;i+m.Length<=dll.Length;i++){int k=0;while(k<m.Length&&dll[i+k]==m[k])k++;if(k==m.Length)return true;}}catch{}return false;}
 /* E252 + 2026-11-19 one hook runtime. Our own full MeguLitHook build (runtime/megulithook) is the runtime of every game, the
    ISLAND and STEINS;GATE adapters included (engines of MeguLitHook32, native/megulithook/MeguLitEngines.h). The dedicated folders
    the base runtime pack still carries (hook, hook-island, hook-mages[-e201], hook-siglus) are used only when MeguLitHook is
    missing or is an older build without that adapter (euphoria HD sits in its Yuris.cpp). Exercised by --runtime-choice-self-test. */
 static string ChooseRuntime(string runtime,bool euphoria,bool island,bool steinsGate,bool siglus){return ChooseRuntime(runtime,euphoria,island,steinsGate,siglus,Environment.GetEnvironmentVariable("MEGULIT_UNIFIED_ADAPTERS")=="1");}
 /* unified: ISLAND, STEINS;GATE and euphoria HD on MeguLitHook too. Their adapters are in MeguLitHook32 but were never run on a
    real game there, so by default they keep their dedicated folders; MEGULIT_UNIFIED_ADAPTERS=1 switches them for that check */
 static string ChooseRuntime(string runtime,bool euphoria,bool island,bool steinsGate,bool siglus,bool unified){
  Func<string,string> at=name=>Path.Combine(runtime,name);
  string root=File.Exists(Path.Combine(at("megulithook"),"MeguLitHook32.dll"))?at("megulithook"):at("hook-readonly");
  if(euphoria&&Directory.Exists(at("hook"))&&(!unified||!MainRuntimeHas(root,"EmbedEuphoria474_DrawHide_TEST2")))root=at("hook");
  if(island&&Directory.Exists(at("hook-island"))&&(!unified||!MainRuntimeHas(root,"ToMeCS2_DRAW")))root=at("hook-island");
  if(steinsGate&&Directory.Exists(at("hook-mages"))&&(!unified||!MainRuntimeHas(root,"ToMeSG_EMBED")))root=Directory.Exists(at("hook-mages-e201"))?at("hook-mages-e201"):at("hook-mages");
  if(siglus&&Path.GetFileName(root)=="hook-readonly"&&File.Exists(Path.Combine(at("hook-siglus"),"MeguLitHook32.dll")))root=at("hook-siglus");
  return root;}
 /* 12-18 adapt component packs (services/adapt-components.cjs): MeguLit verified this launch's signed MeguLitHook build and wrote it to
    <install>\adapt-native\..., which carries the installation's protection. It replaces the unified runtime's DLL only; a dedicated
    legacy folder (hook, hook-island, hook-mages, hook-siglus, hook-readonly) keeps its own. The bridge checks again on its own: the file
    and its LunaTmpFontLoader.dll lie under <install>\adapt-native with no junction or link on the way, and their bytes match the hashes
    MeguLit passed (MEGULIT_ADAPT_HOOK_SHA256) while this process holds them against writing and deleting until it exits. */
 static readonly List<FileStream> AdaptLocks=new List<FileStream>();
 static string AdaptHook(string root,string bit){return AdaptHook(root,bit,Path.GetFullPath(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"..")));}
 static string AdaptHook(string root,string bit,string install){
  string dir=Environment.GetEnvironmentVariable("MEGULIT_ADAPT_HOOK");if(String.IsNullOrEmpty(dir)||!String.Equals(Path.GetFileName(root),"megulithook",StringComparison.OrdinalIgnoreCase))return null;
  var hashes=new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase);foreach(string pair in (Environment.GetEnvironmentVariable("MEGULIT_ADAPT_HOOK_SHA256")??"").Split(';')){int eq=pair.IndexOf('=');if(eq>0)hashes[pair.Substring(0,eq)]=pair.Substring(eq+1).ToLowerInvariant();}
  string name="MeguLitHook"+bit+".dll";if(!hashes.ContainsKey(name))return null;
  var held=new List<FileStream>();
  try{
   string store=Path.GetFullPath(Path.Combine(install,"adapt-native"))+Path.DirectorySeparatorChar,dll=Path.GetFullPath(Path.Combine(dir,name));
   if(!dll.StartsWith(store,StringComparison.OrdinalIgnoreCase)){Diagnostic("adapt component hook refused: outside "+store);return null;}
   /* every directory from the installation down, the store and the file: none may be a junction or a link */
   for(string at=Path.GetDirectoryName(dll);;at=Path.GetDirectoryName(at)){if((File.GetAttributes(at)&FileAttributes.ReparsePoint)!=0){Diagnostic("adapt component hook refused: link at "+at);return null;}if(at.Length<=store.Length-1)break;}
   foreach(var file in new[]{name,"LunaTmpFontLoader.dll"}){
    string path=Path.Combine(Path.GetDirectoryName(dll),file);if(file!=name&&!hashes.ContainsKey(file))continue;
    if((File.GetAttributes(path)&FileAttributes.ReparsePoint)!=0){Diagnostic("adapt component hook refused: link "+file);return null;}
    var stream=new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.Read);held.Add(stream);
    string sha;using(var h=System.Security.Cryptography.SHA256.Create())sha=BitConverter.ToString(h.ComputeHash(stream)).Replace("-","").ToLowerInvariant();
    if(sha!=hashes[file]){Diagnostic("adapt component hook refused: "+file+" hash");return null;}
   }
   AdaptLocks.AddRange(held);held.Clear();Diagnostic("adapt component hook "+dll);return dll;
  }catch(Exception e){Diagnostic("adapt component hook refused: "+e.Message);return null;}
  finally{foreach(var stream in held)stream.Dispose();}}
 static int RuntimeChoiceSelfTest(){
  string dir=Path.Combine(Path.GetTempPath(),"megulit-runtime-choice-"+Process.GetCurrentProcess().Id);
  Action<string,string> dll=(name,content)=>{Directory.CreateDirectory(Path.Combine(dir,name));File.WriteAllText(Path.Combine(dir,name,"MeguLitHook32.dll"),content);};
  Func<string,string> leaf=r=>Path.GetFileName(r);var fails=new List<string>();
  Action<string,string,string> expect=(what,got,want)=>{if(got!=want)fails.Add(what+": "+got+" (want "+want+")");};
  try{
   /* new runtime with the adapters, the old pack folders present */
   dll("megulithook","...ToMeCS2_DRAW...ToMeSG_EMBED...EmbedEuphoria474_DrawHide_TEST2...");foreach(var d in new[]{"hook","hook-island","hook-mages","hook-mages-e201","hook-readonly"})Directory.CreateDirectory(Path.Combine(dir,d));dll("hook-siglus","x");
   expect("new, island by default",leaf(ChooseRuntime(dir,false,true,false,false,false)),"hook-island");expect("new, island unified",leaf(ChooseRuntime(dir,false,true,false,false,true)),"megulithook");expect("new, steins;gate by default",leaf(ChooseRuntime(dir,false,false,true,false,false)),"hook-mages-e201");expect("new, steins;gate unified",leaf(ChooseRuntime(dir,false,false,true,false,true)),"megulithook");
   expect("new, siglus",leaf(ChooseRuntime(dir,false,false,false,true,false)),"megulithook");expect("new, other",leaf(ChooseRuntime(dir,false,false,false,false,false)),"megulithook");expect("new, euphoria by default",leaf(ChooseRuntime(dir,true,false,false,false,false)),"hook");expect("new, euphoria unified",leaf(ChooseRuntime(dir,true,false,false,false,true)),"megulithook");
   /* an older MeguLitHook without the adapters: the dedicated folders as before */
   dll("megulithook","older build");
   expect("old, island unified",leaf(ChooseRuntime(dir,false,true,false,false,true)),"hook-island");expect("old, steins;gate unified",leaf(ChooseRuntime(dir,false,false,true,false,true)),"hook-mages-e201");expect("old, other",leaf(ChooseRuntime(dir,false,false,false,false,false)),"megulithook");expect("old, euphoria unified",leaf(ChooseRuntime(dir,true,false,false,false,true)),"hook");
   /* the old pack folders gone (a runtime without them): MeguLitHook for all */
   dll("megulithook","...ToMeCS2_DRAW...ToMeSG_EMBED...EmbedEuphoria474_DrawHide_TEST2...");foreach(var d in new[]{"hook","hook-island","hook-mages","hook-mages-e201","hook-siglus"})Directory.Delete(Path.Combine(dir,d),true);
   expect("no pack, island",leaf(ChooseRuntime(dir,false,true,false,false,false)),"megulithook");expect("no pack, steins;gate",leaf(ChooseRuntime(dir,false,false,true,false,false)),"megulithook");expect("no pack, euphoria",leaf(ChooseRuntime(dir,true,false,false,false,false)),"megulithook");
   /* no MeguLitHook at all: the read-only runtime, Siglus with its own when present */
   Directory.Delete(Path.Combine(dir,"megulithook"),true);dll("hook-siglus","x");
   expect("no megulithook, siglus",leaf(ChooseRuntime(dir,false,false,false,true,false)),"hook-siglus");expect("no megulithook, other",leaf(ChooseRuntime(dir,false,false,false,false,false)),"hook-readonly");
  }finally{try{Directory.Delete(dir,true);}catch{}}
  if(fails.Count>0){Console.WriteLine("FAIL runtime choice: "+String.Join("; ",fails.ToArray()));return 1;}
  Console.WriteLine("PASS runtime choice: ISLAND, STEINS;GATE and euphoria HD keep their folders unless MEGULIT_UNIFIED_ADAPTERS=1 (then MeguLitHook when it carries the adapter); Siglus on MeguLitHook, its folder only without it");return 0;}
 /* --adapt-hook-self-test: the checks of AdaptHook on a scratch installation */
 static int AdaptHookSelfTest(){
  string install=Path.Combine(Path.GetTempPath(),"megulit-adapt-hook-"+Process.GetCurrentProcess().Id),runtime=Path.Combine(install,"runtime","megulithook"),pack=Path.Combine(install,"adapt-native","kirikiri","all","1-0123456789abcdef","runtime","megulithook"),outside=Path.Combine(install,"data","fake");
  var fails=new List<string>();Func<string,string> sha=text=>{using(var h=System.Security.Cryptography.SHA256.Create())return BitConverter.ToString(h.ComputeHash(System.Text.Encoding.UTF8.GetBytes(text))).Replace("-","").ToLowerInvariant();};
  string was=Environment.GetEnvironmentVariable("MEGULIT_ADAPT_HOOK"),wasSha=Environment.GetEnvironmentVariable("MEGULIT_ADAPT_HOOK_SHA256");
  Action<string,string,string> env=(d,h,f)=>{Environment.SetEnvironmentVariable("MEGULIT_ADAPT_HOOK",d);Environment.SetEnvironmentVariable("MEGULIT_ADAPT_HOOK_SHA256",h+(f==null?"":";LunaTmpFontLoader.dll="+f));};
  Action<string,string,string> expect=(what,got,want)=>{if(got!=want)fails.Add(what+": "+(got??"null")+" (want "+(want??"null")+")");AdaptLocks.ForEach(x=>x.Dispose());AdaptLocks.Clear();};
  try{
   foreach(var d in new[]{runtime,pack,outside,Path.Combine(install,"runtime","hook-siglus")})Directory.CreateDirectory(d);
   File.WriteAllText(Path.Combine(pack,"MeguLitHook32.dll"),"pack");File.WriteAllText(Path.Combine(pack,"LunaTmpFontLoader.dll"),"font");File.WriteAllText(Path.Combine(outside,"MeguLitHook32.dll"),"pack");
   string ok="MeguLitHook32.dll="+sha("pack"),want=Path.Combine(pack,"MeguLitHook32.dll");
   env(pack,ok,sha("font"));expect("verified pack hook",AdaptHook(runtime,"32",install),want);
   env(pack,ok,sha("font"));if(AdaptHook(runtime,"32",install)!=null){try{File.WriteAllText(want,"swap");fails.Add("held hook still writable");}catch(IOException){}}expect("held",null,null);
   env(pack,ok,sha("font"));expect("other bitness not shipped",AdaptHook(runtime,"64",install),null);
   env(pack,ok,sha("font"));expect("dedicated folder keeps its own",AdaptHook(Path.Combine(install,"runtime","hook-siglus"),"32",install),null);
   env(pack,"MeguLitHook32.dll="+sha("other"),sha("font"));expect("hook hash mismatch",AdaptHook(runtime,"32",install),null);
   env(pack,ok,sha("other"));expect("font loader hash mismatch",AdaptHook(runtime,"32",install),null);
   env(outside,ok,null);expect("outside adapt-native",AdaptHook(runtime,"32",install),null);
   env(Path.Combine(pack,"..","..","..","..","..","..","data","fake"),ok,null);expect("dot segments out of adapt-native",AdaptHook(runtime,"32",install),null);
   env("",ok,null);expect("no package",AdaptHook(runtime,"32",install),null);
   /* a junction inside adapt-native that leads to user-writable data */
   string link=Path.Combine(install,"adapt-native","kirikiri","v1");var mk=Process.Start(new ProcessStartInfo("cmd.exe","/c mklink /J \""+link+"\" \""+outside+"\""){UseShellExecute=false,CreateNoWindow=true});mk.WaitForExit();
   if(!Directory.Exists(link))fails.Add("junction fixture missing");else{env(link,ok,null);expect("junction",AdaptHook(runtime,"32",install),null);Directory.Delete(link);}
  }finally{Environment.SetEnvironmentVariable("MEGULIT_ADAPT_HOOK",was);Environment.SetEnvironmentVariable("MEGULIT_ADAPT_HOOK_SHA256",wasSha);AdaptLocks.ForEach(x=>x.Dispose());AdaptLocks.Clear();try{Directory.Delete(install,true);}catch{}}
  if(fails.Count>0){Console.WriteLine("FAIL adapt hook: "+String.Join("; ",fails.ToArray()));return 1;}
  Console.WriteLine("PASS adapt hook: only a held file under <install>\\adapt-native with matching hashes, no junction, unified runtime only");return 0;}
 static bool IsSiglusProcess(string[] args){if(args.Length<3)return false;string name=(args[2]??"").ToLowerInvariant();if(name.Contains("siglusengine")||name.StartsWith("siglus~"))return true;try{uint pid;if(!UInt32.TryParse(args[0],out pid))return false;using(var process=Process.GetProcessById((int)pid))return File.Exists(Path.Combine(Path.GetDirectoryName(process.MainModule.FileName),"SiglusEngine.exe"));}catch{return false;}}
 static bool IsSupportedSteinsGate(string[] args){
  if(args.Length!=5||!String.Equals(args[2],"Game",StringComparison.OrdinalIgnoreCase))return false;
  try{uint pid;if(!UInt32.TryParse(args[0],out pid))return false;using(var process=Process.GetProcessById((int)pid)){string file=process.MainModule.FileName;
   using(var hash=System.Security.Cryptography.SHA256.Create())using(var stream=File.OpenRead(file)){bool supported=BitConverter.ToString(hash.ComputeHash(stream)).Replace("-","")=="CBBC5DAB18EDC344D05C01D4D08819FBC0A68A78741956831752986009B69E16";if(supported)MagesAddress=(ulong)(process.MainModule.BaseAddress.ToInt64()+0x4970d);return supported;}}}catch{return false;}
 }
 // E300/E301 page sentence positions. Engine DLLs report each sentence of a full-screen page when its first character is
 // drawn (begin) and at its click wait or clear (end), in game-screen pixels, as ToMe_<ENGINE> lines over a named pipe:
 // KRKR = KiriKiri KAG message layers (MeguLitKrkr32.dll, native\krkrtext), RENPY = Ren'Py NVL pages (MeguLitRenpy32/64.dll
 // + MeguLitRenpy.py, native\renpytext). The engine name becomes hookEngineLine.engine (krkr / renpy).
 static object PageInfo(string s){
  var m=System.Text.RegularExpressions.Regex.Match(s??"",@"^ToMe_(KRKR|RENPY) (begin|end) line=(\d+) same=([01]) nvl=([01]) x0=(-?\d+) y0=(-?\d+) x1=(-?\d+) y1=(-?\d+) size=(\d+) sw=(\d+) sh=(\d+) n=(\d+)(?: color=([0-9a-f]{6}))?(?: paint=([0-9a-fes:,.\-]{1,120}))?(?: text=(.*))?$");
  if(!m.Success)return null;string text=m.Groups[16].Success?m.Groups[16].Value.Replace('\u001f','\n'):"";if(text.Length>4000)text=text.Substring(0,4000);Func<int,long> n=i=>Int64.Parse(m.Groups[i].Value);
  return new{type="hookEngineLine",engine=m.Groups[1].Value.ToLowerInvariant(),phase=m.Groups[2].Value,line=n(3),same=m.Groups[4].Value=="1",nvl=m.Groups[5].Value=="1",x0=n(6),y0=n(7),x1=n(8),y1=n(9),size=n(10),sw=n(11),sh=n(12),count=n(13),color=m.Groups[14].Success?"#"+m.Groups[14].Value:null,paint=m.Groups[15].Success?m.Groups[15].Value:null,text=text,at=DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()};
 }
 static bool PageSelfTest(){
  var b=Json.Deserialize<Dictionary<string,object>>(Json.Serialize(PageInfo("ToMe_KRKR begin line=7 same=0 nvl=1 x0=120 y0=96 x1=1160 y1=96 size=30 sw=1280 sh=720 n=0")));
  var e=Json.Deserialize<Dictionary<string,object>>(Json.Serialize(PageInfo("ToMe_KRKR end line=7 same=1 nvl=0 x0=-4 y0=96 x1=1100 y1=150 size=30 sw=1280 sh=720 n=41 text=空は青い。\u001f = 二行目")));
  var r=Json.Deserialize<Dictionary<string,object>>(Json.Serialize(PageInfo("ToMe_RENPY end line=3 same=1 nvl=1 x0=120 y0=80 x1=316 y1=118 size=28 sw=1920 sh=1080 n=14 text=春の風が吹いた。\u001f二行目です。")));
  return Convert.ToString(b["type"])=="hookEngineLine"&&Convert.ToString(b["engine"])=="krkr"&&Convert.ToString(b["phase"])=="begin"&&Convert.ToInt64(b["line"])==7&&!Convert.ToBoolean(b["same"])&&Convert.ToBoolean(b["nvl"])&&Convert.ToString(b["text"])==""&&Convert.ToInt64(b["x1"])==1160
   &&Convert.ToString(e["phase"])=="end"&&Convert.ToBoolean(e["same"])&&!Convert.ToBoolean(e["nvl"])&&Convert.ToInt64(e["x0"])==-4&&Convert.ToInt64(e["count"])==41&&Convert.ToString(e["text"])=="空は青い。\n = 二行目"
   &&Convert.ToString(r["engine"])=="renpy"&&Convert.ToInt64(r["sw"])==1920&&Convert.ToInt64(r["y1"])==118&&Convert.ToString(r["text"])=="春の風が吹いた。\n二行目です。"
   &&Convert.ToString(Json.Deserialize<Dictionary<string,object>>(Json.Serialize(PageInfo("ToMe_KRKR end line=8 same=1 nvl=1 x0=1 y0=2 x1=3 y1=4 size=30 sw=1280 sh=720 n=2 color=a0b0ff text=既読")))["color"])=="#a0b0ff"&&Convert.ToString(Json.Deserialize<Dictionary<string,object>>(Json.Serialize(PageInfo("ToMe_KRKR end line=9 same=1 nvl=0 x0=1 y0=2 x1=3 y1=4 size=30 sw=1280 sh=720 n=2 color=ffff00 paint=f:ffff00ff,e:000000ff:2,s:00000080:2:-2 text=既読")))["paint"])=="f:ffff00ff,e:000000ff:2,s:00000080:2:-2"&&PageInfo("ToMe_KRKR status ok layers=4")==null&&PageInfo("ToMe_RENPY status ok")==null&&PageInfo("ToMe_KRKR end line=x")==null&&PageInfo("ToMe_OTHER end line=1 same=0 nvl=1 x0=0 y0=0 x1=0 y1=0 size=9 sw=1 sh=1 n=0")==null;
 }
 // The DLL (or, for Ren'Py, the game's own Python) writes to \.\pipe\<name><pid>; one connection at a time, reconnecting
 // after the game side drops it. tag: KRKR / RENPY, the protocol prefix; status lines only go to the diagnostics log.
 /* 2026-11-12 KiriKiri draws its message text at opacity 0 while this event is set (MeguLitKrkr __megulitKrkrHide, which also
    needs the pipe connected): set while replacement is on, so MeguLit's text is the only text and the engine still lays it out. */
 static System.Threading.EventWaitHandle KrkrHide;
 // The reader's existing 0/all/up decision, published only for this KiriKiri process.
 // The DLL opens a read-only view for a nonzero wheel sample and releases it immediately.
 // Losing the bridge therefore also releases the wheel, even on an unclean exit.
 static readonly object KrkrWheelGate=new object();
 static int ReaderWheelMode;
 static System.IO.MemoryMappedFiles.MemoryMappedFile KrkrWheelMap;
 static System.IO.MemoryMappedFiles.MemoryMappedViewAccessor KrkrWheelView;
 static void BindKrkrWheel(){
  lock(KrkrWheelGate){
   if(KrkrWheelView!=null)return;
   try{
    KrkrWheelMap=System.IO.MemoryMappedFiles.MemoryMappedFile.CreateOrOpen(@"Local\MeguLitKrkrWheel-"+Pid,4);
    KrkrWheelView=KrkrWheelMap.CreateViewAccessor(0,4);
    KrkrWheelView.Write(0,ReaderWheelMode);
   }catch(Exception e){
    if(KrkrWheelView!=null)KrkrWheelView.Dispose();KrkrWheelView=null;
    if(KrkrWheelMap!=null)KrkrWheelMap.Dispose();KrkrWheelMap=null;
    Diagnostic("krkr wheel control unavailable: "+e.Message);
   }
  }
 }
 static void SetReaderWheel(int mode){
  lock(KrkrWheelGate){ReaderWheelMode=mode==1||mode==2?mode:0;if(KrkrWheelView!=null)KrkrWheelView.Write(0,ReaderWheelMode);}
 }
 /* 2026-11-12 while the engine has hidden its text window, a line it draws elsewhere (an opening title) is art text: written back unchanged */
 /* page.scriptWindow (native/krkrtext/script.inc st.stopTick): the game's script has stopped and the message layers get nothing; text drawn now is a settings page's or a title's */
 static volatile bool EngineScriptStopped;
 static volatile bool EngineDialogHidden; static volatile bool KrkrHideBroken;
 /* core/glyph-look.cjs: the line on the screen is the game's own while its look is measured. The engine's layer lets it through, and what an engine that takes its
    text from here is answered then is the text of the next line, before the next line hides it: written back blank it stood on nobody's screen, the reader
    knew no place for it and drew it where the last one had been (2026-12-25, S28) */
 static volatile bool LineStays;
 /* 2026-11-21 (ファタモルガーナの館: the game drew its lines invisible and MeguLit drew none of some): the reader asks the engine hide to give
    way while it has a hidden line it cannot draw (no boxes, no text); the game draws its own text until then. Never an empty box. */
 static long GiveWayUntil;
 /* Text architecture ③ (docs/text-architecture.md): the same invisible drawing for Ren'Py (MeguLitRenpy.py draws the say Text's
    Render at alpha 0 while Local\MeguLitRenpyHide-<pid> is set). Each engine path is armed in the crash canary
    (TextPathCanary.cs) the first time it hides, and stays off for a game that died right after. */
 static readonly Dictionary<string,System.Threading.EventWaitHandle> EngineHides=new Dictionary<string,System.Threading.EventWaitHandle>();
 static void StartKrkrHide(){StartEngineHide("KRKR");}
 static void StartEngineHide(string tag){string path=tag.ToLowerInvariant();System.Threading.EventWaitHandle hide;lock(EngineHides){if(EngineHides.ContainsKey(tag))return;EngineHides[tag]=null;}
  if(!TextPathCanary.Allowed(path)){Diagnostic(path+" invisible drawing off for this game (crash canary): "+TextPathCanary.Why(path));return;}
  try{hide=new System.Threading.EventWaitHandle(false,System.Threading.EventResetMode.ManualReset,"Local\\MeguLit"+tag.Substring(0,1)+path.Substring(1)+"Hide-"+Pid);}catch(Exception e){Diagnostic(path+" hide event "+e.Message);return;}
  /* The event outlives a bridge that was killed while hiding (the game holds it open): a new bridge starts from "the game draws", or a
     read-only session after a crash left the dialogue invisible with nobody drawing it (live ファタモルガーナの館 2026-11-19). */
  try{hide.Reset();}catch{}
  lock(EngineHides)EngineHides[tag]=hide;if(tag=="KRKR")KrkrHide=hide;
  /* E472 (user: fullscreen ファタモルガーナの館 showed no text at all): the game's text may only be invisible while MeguLit's own
     text is on screen. MeguLit's reading layer has to be a visible window above the game (exclusive fullscreen, a hidden or
     unbound layer, a layer under a fullscreen game all fail); 0.6 s shown before hiding. 2026-11-19 (user: Alt+T switched the game's text box on and off): 1.6 s missing before the game draws
     again, not 0.4 s. This gate infers from the z-order, and the z-order moves whenever the Alt+T menu opens or closes or the keyboard
     goes between MeguLit and the game; handing the text back to the game is the one thing such a moment must never do (an engine
     with a glyph cache keeps the holes). OverlayGate.Track holds the rule, --overlay-gate-self-test checks it. */
  new Thread(()=>{bool last=false,over=false;int ok=0,bad=0;string why="";while(!Quit){string reason;IntPtr live=OverlayGate.Live(GameWindow,Pid);if(live!=GameWindow){GameWindow=live;Diagnostic("game window replaced: the bound window is gone, following the game's present window");}int seen=OverlayGate.Seen(OverlayGate.Check(GameWindow,out reason));bool was=over;over=OverlayGate.Track(over,ref ok,ref bad,seen);if(over)why="";else if(seen==0||was)why=reason;
   bool want=ReplacementEnabled&&!KrkrHideBroken&&over&&DateTime.UtcNow.Ticks>=Interlocked.Read(ref GiveWayUntil);if(!want&&over&&ReplacementEnabled&&!KrkrHideBroken)why="the reader cannot draw a hidden line";if(want!=last){last=want;if(want)Interlocked.Increment(ref EngineHideOn);else Interlocked.Decrement(ref EngineHideOn);if(!want)EnginePassConfirmed=true;if(want)TextPathCanary.Arm(path);if(!ProfileEngineResync)try{if(want)hide.Set();else hide.Reset();}catch{}Diagnostic(path+" draws its text "+(want?"invisible (MeguLit draws it)":"itself"+(ReplacementEnabled&&!KrkrHideBroken&&why!=""?" ("+why+")":"")));}if(ProfileEngineResync)EngineHideKeep(hide,want);if(want)TextPathCanary.Alive(path);Thread.Sleep(200);}try{hide.Reset();}catch{}}){IsBackground=true}.Start();}
 /* 2026-12-22 (TRUE REMEMBRANCE live, two launches in five): LayersGiveWay clears the event at once, this gate samples every 200 ms. A hide
    switched off and on again in between (85 ms at the reader's preflight) looked unchanged here, the event stayed cleared, and the game
    drew every line of the run itself under MeguLit's. The event is what the game reads, so it is brought in line at every sample, in a
    game whose profile asks for it (hide.engineResync). */
 static volatile bool ProfileEngineResync,ProfileLabelRecheck,ProfileKrkrAnyPackage,ProfileKrkrStdcall,ProfileSettled,ProfileRgssLines,ProfileScriptWindow;static volatile bool RgssReady;
 static void EngineHideKeep(System.Threading.EventWaitHandle hide,bool want){try{if(hide.WaitOne(0)==want)return;if(want)hide.Set();else hide.Reset();}catch{}}
 static object PageSays(string line,string tag){string who="ToMe_"+tag+" who text=",lost="ToMe_"+tag+" lost what=";if(tag!="RENPY"&&tag!="RGSS")return null;
  if(line.StartsWith(who,StringComparison.Ordinal)&&line.Length>who.Length&&line.Length<=80)return new{type="hookName",text=line.Substring(who.Length)};
  if(line=="ToMe_DRAWRUN engine="+tag.ToLowerInvariant()+" ready")return new{type="hookEngineDraw",engine=tag.ToLowerInvariant(),line=line};
  if(line==lost+"line"||line==lost+"run"){Diagnostic(tag.ToLowerInvariant()+" lost "+line.Substring(lost.Length));return new{type="hookEngineLost",engine=tag.ToLowerInvariant(),what=line.Substring(lost.Length)};}
  return null;}
 /* draw.rgssLines (RPG Maker XP, VX, VX Ace): the script the hook DLL puts into the game's Ruby writes into this pipe. The hide event comes with it,
    so only a game whose profile asks for it has one; a profile that asks later starts it then */
 static int RgssPiped;
 static void RgssText(){if(ProfileRgssLines&&Pid!=0&&Interlocked.Exchange(ref RgssPiped,1)==0)PagePipe("MeguLitRgss-","RGSS");}
 static void PagePipe(string name,string tag){string label=tag.ToLowerInvariant(),status="ToMe_"+tag+" status ";if(tag=="KRKR"||tag=="RENPY"||tag=="RGSS")StartEngineHide(tag);new Thread(()=>{while(!Quit){try{using(var pipe=new System.IO.Pipes.NamedPipeServerStream(name+Pid,System.IO.Pipes.PipeDirection.In,1,System.IO.Pipes.PipeTransmissionMode.Byte,System.IO.Pipes.PipeOptions.None,65536,0)){pipe.WaitForConnection();EngineLineBegins=0;EngineScriptStopped=false;Diagnostic(label+" positions connected");using(var reader=new StreamReader(pipe,new System.Text.UTF8Encoding(false))){string line;while((line=reader.ReadLine())!=null){if(line.Length<=28000&&line.StartsWith("ToMe_CHARS ",StringComparison.Ordinal)&&line.IndexOf(" hidden=1 ",StringComparison.Ordinal)>0)EngineHideProof(label);if(line.StartsWith("ToMe_CHARS ",StringComparison.Ordinal)){if(line.Length<=28000)Emit(new{type="hookChars",line=line});continue;}if(line.Length>12000)continue;EngineLineMark(line);/* the backlog channel (docs/hide-layers.md): an engine page DLL says when the game's backlog page is up; the same parser as the hook DLL's lines */if(line.StartsWith("ToMe_ENGINE_LOG ",StringComparison.Ordinal)){var log=EngineInfo(line);if(log!=null)Emit(log);continue;}if(line.StartsWith(status,StringComparison.Ordinal)){string said=line.Substring(status.Length);if(tag=="KRKR")KrkrKagStatus(said);if(tag=="KRKR")EngineBlankSeen(said);Diagnostic(label+" "+said);continue;}/* a game nobody calibrated (native/MeguLitRenpy.py #clearline, native/megulithook/RgssPage.rb.h): the speaker of the next sentence; a sentence or a game the script cannot follow */{var said=PageSays(line,tag);if(said!=null){Emit(said);continue;}}/* what the glyph colour sampler saw for a sentence (native/krkrtext/script.inc): log only */if(line.StartsWith("ToMe_KRKR colorlog ",StringComparison.Ordinal)){Diagnostic(label+" "+line.Substring(10));continue;}/* the game's own read flag at a click wait (KAG getCurrentRead): the sentence on screen is read / new, also when it was written back hidden and nothing is drawn */if(line=="ToMe_KRKR read v=0"||line=="ToMe_KRKR read v=1"||line=="ToMe_RENPY read v=0"||line=="ToMe_RENPY read v=1"){Emit(new{type="hookEngineRead",engine=label,read=line.EndsWith("1",StringComparison.Ordinal)});continue;}if(line.StartsWith("ToMe_SCRIPT ",StringComparison.Ordinal)){var script=EngineInfo(line);if(script!=null){EngineScriptStopped=line.IndexOf(" stopped=1 ",StringComparison.Ordinal)>0;Diagnostic(label+" script stopped="+(EngineScriptStopped?"1":"0"));Emit(script);}continue;}var info=PageInfo(line);if(info!=null)Emit(info);else{var dialog=System.Text.RegularExpressions.Regex.Match(line,@"^ToMe_DIALOG engine=(\w+) visible=([01])$");if(dialog.Success){/* KiriKiri draws its line hidden itself, and types into a layer it shows later: its lines are taken and written as ever, only the reader leaves with the layer */if(tag!="KRKR")EngineDialogHidden=dialog.Groups[2].Value=="0";Diagnostic(label+" dialog visible="+dialog.Groups[2].Value);Emit(new{type="hookDialog",engine=dialog.Groups[1].Value,visible=dialog.Groups[2].Value=="1"});}else{var font=System.Text.RegularExpressions.Regex.Match(line,@"^ToMe_KRKR font size=(\d+) bold=([01])(?: pfont=(\S{1,80}))? face=(.{1,64})$");if(font.Success){/* a Japanese game on a Chinese system reads its own font name through code page 936: read it back as 932 */string face=font.Groups[4].Value,back=Unmojibake(face);if(back.Length>0&&back!=face&&System.Text.RegularExpressions.Regex.IsMatch(back,"[ぁ-ヿＡ-Ｚ]|ゴシック|明朝"))face=back;Diagnostic(label+" font "+face+" "+font.Groups[1].Value+"px");Emit(new{type="hookFont",engine=label,face=face,size=Int32.Parse(font.Groups[1].Value),bold=font.Groups[2].Value=="1",prerendered=font.Groups[3].Value});}}}}}}}catch(Exception e){Diagnostic(label+" pipe "+e.Message);Thread.Sleep(1000);}}}){IsBackground=true}.Start();}
 static string BoundExe(){string exe="";IntPtr h=OpenProcess(0x1000,false,Pid);if(h==IntPtr.Zero)return "";try{var sb=new System.Text.StringBuilder(32768);int size=sb.Capacity;if(QueryFullProcessImageName(h,0,sb,ref size))exe=sb.ToString();}finally{CloseHandle(h);}return exe;}
 static void PageDll(string dll,string pipe,string tag,string loader,string[] args){string label=tag.ToLowerInvariant();PagePipe(pipe,tag);var start=new ProcessStartInfo(loader,Pid+" "+args[1]+" \""+args[2]+"\" "+args[3]+" \""+dll+"\""){UseShellExecute=false,CreateNoWindow=true,RedirectStandardError=true};
  using(var child=Process.Start(start)){if(!child.WaitForExit(12000)){Diagnostic(label+" positions load timed out");return;}Diagnostic(child.ExitCode==0?label+" positions loaded":label+" positions failed: "+child.StandardError.ReadToEnd().Trim());}}
 /* A KiriKiri game keeps its files in .xp3 archives next to the program, in one archive appended to the program itself
    (TRUE REMEMBRANCE: a single 50 MB exe), or in a plain data folder. The engine looks for an appended archive at every 16
    bytes; it follows the last PE section, so only the start of the appended data is read. */
 static bool KrkrPackage(string exe){string dir=Path.GetDirectoryName(exe);if(Directory.GetFiles(dir,"*.xp3").Length>0||File.Exists(Path.Combine(dir,"startup.tjs"))||File.Exists(Path.Combine(dir,"data","startup.tjs")))return true;
  using(var f=new FileStream(exe,FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete)){var head=new byte[4096];int n=f.Read(head,0,head.Length);if(n<0x40||head[0]!='M'||head[1]!='Z')return false;int pe=BitConverter.ToInt32(head,0x3c);if(pe<0||pe+24>n||BitConverter.ToInt32(head,pe)!=0x4550)return false;
   int sections=BitConverter.ToUInt16(head,pe+6),table=pe+24+BitConverter.ToUInt16(head,pe+20);long end=0;for(int i=0;i<sections;i++){int at=table+i*40;if(at+40>n)return false;end=Math.Max(end,(long)BitConverter.ToUInt32(head,at+16)+BitConverter.ToUInt32(head,at+20));}
   end&=~15L;if(end<=0||end>=f.Length)return false;f.Position=end;var data=new byte[4*1024*1024];int got=0,r;while(got<data.Length&&(r=f.Read(data,got,data.Length-got))>0)got+=r;
   var sig=new byte[]{0x58,0x50,0x33,0x0d,0x0a,0x20,0x0a,0x1a,0x8b,0x67,0x01};for(int at=0;at+sig.Length<=got;at+=16){int k=0;while(k<sig.Length&&data[at+k]==sig[k])k++;if(k==sig.Length)return true;}return false;}}
 static bool KrkrPackageSelfTest(){string dir=Path.Combine(Path.GetTempPath(),"megulit-krkr-package-"+Guid.NewGuid().ToString("N"));try{Directory.CreateDirectory(dir);string exe=Path.Combine(dir,"game.exe");
   Action<int,bool> write=(at,sig)=>{var b=new byte[0x800];b[0]=(byte)'M';b[1]=(byte)'Z';b[0x3c]=0x80;b[0x80]=(byte)'P';b[0x81]=(byte)'E';b[0x86]=1;b[0x94]=0xe0;int s=0x80+24+0xe0;b[s+17]=2;b[s+21]=2;if(sig)new byte[]{0x58,0x50,0x33,0x0d,0x0a,0x20,0x0a,0x1a,0x8b,0x67,0x01}.CopyTo(b,at);File.WriteAllBytes(exe,b);};
   write(0,false);if(KrkrPackage(exe)||KnownByFiles(exe)!="")return false;/* the engine's own copy of the signature, inside a section, is not a package */write(0x300,true);if(KrkrPackage(exe))return false;write(0x440,true);if(!KrkrPackage(exe))return false;
   write(0,false);File.WriteAllText(Path.Combine(dir,"data.xp3"),"");if(!KrkrPackage(exe))return false;File.Delete(Path.Combine(dir,"data.xp3"));Directory.CreateDirectory(Path.Combine(dir,"data"));File.WriteAllText(Path.Combine(dir,"data","startup.tjs"),"");/* its engine is known before the start is waited for */return KrkrPackage(exe)&&KnownByFiles(exe)=="KiriKiri package";}finally{try{Directory.Delete(dir,true);}catch{}}}
 // Loaded like the scene capture: only into games with a KiriKiri package (KrkrPackage); failures are only logged.
 static void KrkrText(string bit,string loader,string[] args){try{string dll=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"MeguLitKrkr"+bit+".dll");/* E321 (user, 2026-11-10: ライムライト never switched to page layout and nothing said why) *//* 64-bit KiriKiri Z games get MeguLitKrkr64.dll (same source, native/krkrtext/build.cmd). */if(!File.Exists(dll)){Diagnostic("krkr positions unavailable: "+Path.GetFileName(dll)+" missing");return;}string exe=BoundExe();
  /* no KiriKiri package by either rule below: not a KiriKiri game, nothing to choose and nothing to wait for */
  if(exe==""||!KrkrPackage(exe)){Diagnostic("krkr positions skipped: no KiriKiri package at "+(exe==""?"(unbound)":Path.GetFileName(exe)));return;}
  /* 2026-12-22 the package names the engine of a game the library had none for (core/hook-native.cjs hookEnginePackage): its profile,
     remade for KiriKiri, can then settle. The engine's own name (ToMe_CHARS engine=krkr) only comes from the DLL loaded below. */
  if(KrkrWaitForProfile(bit,loader,args)){Emit(new{type="hookEnginePackage",engine="krkr"});return;}
  /* draw.krkrAnyPackage: any KiriKiri package (KrkrPackage, above); else, as always, .xp3 archives next to the program */
  if(!ProfileKrkrAnyPackage&&Directory.GetFiles(Path.GetDirectoryName(exe),"*.xp3").Length==0){Diagnostic("krkr positions skipped: no .xp3 next to "+Path.GetFileName(exe));return;}
  KrkrStdEvent(bit);BindKrkrWheel();PageDll(dll,"MeguLitKrkr-","KRKR",loader,args);}catch(Exception e){Diagnostic("krkr positions skipped: "+e.Message);}}
 /* 2026-12-22 the package rule and the stdcall event are chosen once, for the game's life: only from a settled profile (MeguLit sends
    profileSettled once the profile is this game's and, for an uncalibrated one, made with the exe hash: core/hook-native.cjs
    profileSettled). Before that KrkrText waits; the profile message that settles it starts it. */
 static readonly object KrkrWait=new object();static object[] KrkrWaiting;
 static bool KrkrWaitForProfile(string bit,string loader,string[] args){lock(KrkrWait){if(ProfileSettled)return false;KrkrWaiting=new object[]{bit,loader,args};}Diagnostic("krkr positions wait for this game's profile");return true;}
 static object[] KrkrTakeWaiting(){lock(KrkrWait){if(!ProfileSettled)return null;var w=KrkrWaiting;KrkrWaiting=null;return w;}}
 static void KrkrSettled(){var w=KrkrTakeWaiting();if(w!=null)new Thread(()=>KrkrText((string)w[0],(string)w[1],(string[])w[2])){IsBackground=true}.Start();}
 /* draw.krkrStdcall: MeguLitKrkr32.dll hands a KiriKiri 2 engine before 2.25 to MeguLitKrkr32Std.dll only while this event exists
    (native/krkrtext/KrkrText.cpp HandOverWanted); the bridge holds it for the game's life */
 static System.Threading.EventWaitHandle KrkrStd;
 static void KrkrStdEvent(string bit){if(!ProfileKrkrStdcall||bit!="32"||KrkrStd!=null)return;try{KrkrStd=new System.Threading.EventWaitHandle(false,System.Threading.EventResetMode.ManualReset,"Local\\MeguLitKrkrStd-"+Pid);Diagnostic("krkr: an engine before 2.25 goes to MeguLitKrkr32Std.dll");}catch(Exception e){Diagnostic("krkr stdcall event "+e.Message);}}
 // Ren'Py: a game folder with renpy\ and game\ beside the program (Ren'Py 7/8 put the real program there; older
 // builds run lib\windows-*\ python, so the parents are checked too). The DLL needs MeguLitRenpy.py next to it.
 static bool IsRenpyFolder(string exe){try{var dir=new DirectoryInfo(Path.GetDirectoryName(exe));for(int i=0;i<3&&dir!=null;i++,dir=dir.Parent)if(Directory.Exists(Path.Combine(dir.FullName,"renpy"))&&Directory.Exists(Path.Combine(dir.FullName,"game")))return true;}catch{}return false;}
 static void RenpyText(string bit,string loader,string[] args){try{string folder=AppDomain.CurrentDomain.BaseDirectory,dll=Path.Combine(folder,"MeguLitRenpy"+bit+".dll");if(!File.Exists(dll)||!File.Exists(Path.Combine(folder,"MeguLitRenpy.py")))return;string exe=BoundExe();
  if(exe==""||!IsRenpyFolder(exe))return;PageDll(dll,"MeguLitRenpy-","RENPY",loader,args);}catch(Exception e){Diagnostic("renpy positions skipped: "+e.Message);}}
 /* MeguLitFont<bit>.dll (native/fontprobe, user 2026-11-13: 自动读内存来导入游戏字体): loaded into every bound game; reports the
    font that draws the most Japanese characters (GDI, GDI+, DirectWrite) and the private fonts the game loads from memory or files. */
 static void FontProbe(string bit,string loader,string[] args){try{string dll=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"MeguLitFont"+bit+".dll");if(!File.Exists(dll)){Diagnostic("font probe unavailable: "+Path.GetFileName(dll)+" missing");return;}
  new Thread(()=>{while(!Quit){try{using(var pipe=new System.IO.Pipes.NamedPipeServerStream("MeguLitFont-"+Pid,System.IO.Pipes.PipeDirection.In,1)){pipe.WaitForConnection();using(var reader=new StreamReader(pipe,new System.Text.UTF8Encoding(false))){string line;while((line=reader.ReadLine())!=null){var info=FontInfo(line);if(info!=null){Emit(info);BlindSeed(line);}else if(line.StartsWith("ToMe_GLYPHHIDE ",StringComparison.Ordinal))GlyphReport(line.Substring(15));else if(line.StartsWith("ToMe_GLYPHDOT ",StringComparison.Ordinal))GlyphDots(line.Substring(14));else if(line.StartsWith("ToMe_FONT status ",StringComparison.Ordinal))Diagnostic("font probe "+line.Substring(17));}}}}catch(Exception e){Diagnostic("font pipe "+e.Message);Thread.Sleep(1000);}}}){IsBackground=true}.Start();
  GlyphControl();
  var start=new ProcessStartInfo(loader,Pid+" "+args[1]+" \""+args[2]+"\" "+args[3]+" \""+dll+"\""){UseShellExecute=false,CreateNoWindow=true,RedirectStandardError=true};using(var child=Process.Start(start)){if(!child.WaitForExit(12000)){Diagnostic("font probe load timed out");return;}Diagnostic(child.ExitCode==0?"font probe loaded":"font probe failed: "+child.StandardError.ReadToEnd().Trim());}}catch(Exception e){Diagnostic("font probe skipped: "+e.Message);}}
 /* Glyph hide (native/fontprobe/GlyphMatch.h, user 2026-11-14: 为什么不能不适配就替换): the generic fallback when the selected
    dialogue stream cannot write back and no engine-specific embed hook exists (the same streams the GDI hide probes,
    GdiProbeable, with replacement on). Every line of that stream is pushed to MeguLitFont<bit>.dll at once, before
    MeguLit gets it, and the DLL leaves the game's own drawing of it out at the GDI glyph/string, GDI+ and Direct2D
    layer. The stream becomes hide-only only after the DLL reports a hidden draw (like the GDI hide); a glyph cache
    report undoes that, stops the pushes and is remembered for this game, so the next launch keeps today's behaviour.
    The dialogue font the DLL learned is remembered per game too and seeds the next launch from the first glyph. */
 static readonly object GlyphGate=new object();static StreamWriter GlyphCtl;static bool GlyphSent,GlyphCached;static string GlyphSeed;static string GlyphFile;
 static void GlyphControl(){try{GlyphFile=MemoryPath();if(GlyphFile!="")GlyphFile=Path.Combine(Path.GetDirectoryName(Path.GetDirectoryName(GlyphFile)),"glyph-hide",Path.GetFileName(GlyphFile));if(GlyphFile!=""&&File.Exists(GlyphFile)){var d=Json.Deserialize<Dictionary<string,object>>(File.ReadAllText(GlyphFile));object v;bool here=LearnedHere(d,BridgeBuild());if(!here&&(d.ContainsKey("cached")||d.ContainsKey("allFailed")))Diagnostic("glyph hide memory from another build: trying the hide again");if(here&&d.TryGetValue("cached",out v)&&Convert.ToBoolean(v)){GlyphCached=true;Diagnostic("glyph hide off for this game: it reuses rasterised glyphs (learned)");}else if(d.ContainsKey("leak")){/* the engine keeps the glyphs it rasterised: that does not change with the bridge build, and trying again costs the first lines of every update */GlyphPassLeaked=true;GlyphAllFailed=true;Diagnostic("glyph pass-through off for this game: the engine keeps glyphs it has rasterised (learned); lines are written back hidden");}else if(here&&d.TryGetValue("allFailed",out v)){GlyphAllFailedVersion=Convert.ToInt32(v);Diagnostic("glyph pass-through off for this game: its glyphs were not blanked last time (learned, layer version "+GlyphAllFailedVersion+")");}else if(d.TryGetValue("face",out v)){GlyphProven=!d.ContainsKey("from");string face=Convert.ToString(v);int size=Convert.ToInt32(d["size"]);if(face.Length>0&&face.Length<=64&&size>0&&size<1000)GlyphSeed="FONT "+size+" "+face;}}}catch(Exception e){Diagnostic("glyph hide memory "+e.Message);}
  new Thread(()=>{while(!Quit){try{using(var pipe=new System.IO.Pipes.NamedPipeServerStream("MeguLitFontCtl-"+Pid,System.IO.Pipes.PipeDirection.Out,1)){pipe.WaitForConnection();var w=new StreamWriter(pipe,new System.Text.UTF8Encoding(false)){AutoFlush=true,NewLine="\n"};lock(GlyphGate){GlyphCtl=w;GlyphPipe=pipe;GlyphSent=false;w.WriteLine(GlyphModeLine());if(GlyphMarks)w.WriteLine("MARK on");if(ProfileGlyphAfterLine)w.WriteLine("AFTERLINE on");if(GlyphSeed!=null)w.WriteLine(GlyphSeed);}Diagnostic("glyph hide connected"+(GlyphSeed!=null?" ("+GlyphSeed+")":""));string fontBlank="FONTBLANK off";while(!Quit){lock(GlyphGate){if(GlyphCtl!=w)break;string want=GlyphFontBlankLine(ProfileGlyphFontBlank,ReplacementEnabled&&!SafeMode);if(want!=fontBlank){fontBlank=want;try{w.WriteLine(want);}catch{}Diagnostic("glyph "+want);}}Thread.Sleep(500);}}}catch(Exception e){lock(GlyphGate){GlyphCtl=null;}Diagnostic("glyph control "+e.Message);Thread.Sleep(1000);}}}){IsBackground=true}.Start();}
 /* 2026-11-19: the glyph dots line reaches the font DLL before the game draws: wait until the DLL has read the pipe (was a
    fixed Sleep(8) on every line), at most ms */
 static System.IO.Pipes.NamedPipeServerStream GlyphPipe;
 static void GlyphDrain(int ms){System.IO.Pipes.NamedPipeServerStream p;lock(GlyphGate){p=GlyphCtl!=null?GlyphPipe:null;}if(p==null)return;try{System.Threading.Tasks.Task.Run(()=>{try{p.WaitForPipeDrain();}catch{}}).Wait(ms);}catch{}}
 static void SetGlyphNames(bool on){lock(GlyphGate){if(GlyphNames==on)return;GlyphNames=on;if(!on)GlyphSend("EXTRA-CLEAR n");}}
 static void GlyphSend(string line){lock(GlyphGate){if(GlyphCtl==null||!GlyphNames&&line.StartsWith("EXTRA n ",StringComparison.Ordinal))return;try{GlyphCtl.WriteLine(line);}catch{GlyphCtl=null;}}}
 public static bool ChineseHideSelfTest(){bool chinese=HookTarget.ChineseText,request=ReplacementRequested;try{ReplacementEnabled=true;HookTarget.ChineseText=true;if(ReplacementEnabled||GlyphWanted()||GpuWanted()||HideStreamAllowed(true,true,true)||HideStreamAllowed(false,false,false)||!HideStreamAllowed(false,true,false)||!HideStreamAllowed(true,false,false))return false;GpuArm("test","テストの台詞。");lock(GpuGate){if(GpuSent)return false;}GlyphLine("テストの台詞。");lock(GlyphGate){if(GlyphSent)return false;}HookTarget.ConfirmJapanese("这就是一个纯中文句子。");if(!HookTarget.ChineseText)return false;HookTarget.ConfirmJapanese("設定");if(!HookTarget.ChineseText)return false;HookTarget.SetSourceLanguage("zh!");HookTarget.ConfirmJapanese("これは日本語の台詞です。");if(!HookTarget.ChineseText)return false;HookTarget.SetSourceLanguage("zh");HookTarget.ConfirmJapanese("これは日本語の台詞です。");return ReplacementEnabled;}finally{HookTarget.ChineseText=chinese;ReplacementRequested=request;}}
 static readonly HashSet<string> DialogueHideReady=new HashSet<string>();
 static volatile bool QuoteOpen;
 static bool QuoteState(string text,bool open){string t=text??"";int o=t.LastIndexOfAny(new[]{'「','『'}),c=t.LastIndexOfAny(new[]{'」','』'});return o<0&&c<0?open:o>c;}
 static bool SpokenPiece(string text){return EmbedTextPolicy.ShortSpoken(text)||(QuoteOpen&&EmbedTextPolicy.QuotedPiece(text));}
 /* a menu, file or resource name: never a line, neither live nor from a stream's history */
 static bool WithoutJapanese(string text){return !HookTarget.ChineseText&&!Regex.IsMatch(text,"[\u3005-\u3007\u3041-\u30ff\u3400-\u9fff\uf900-\ufaff\uff66-\uff9d]");}
 static bool UnshownLabel(string text){return EmbedTextPolicy.Label(text)&&!SpokenPiece(text);}
 static bool LabelStopsEmbed(Candidate c){return !(c!=null&&c.embed&&!c.hideOnly&&!c.gdiProbe);}
 /* #696 review: the twin rules run here, not only as source text */
 public static bool TwinSelfTest(){string line="「でも……」";
  if(!SameLine(line,line)||!SameLine("<color=#6e6e6e>"+line+"</color>",line))return false;
  if(!SameLine("<alpha=#ff>「で<alpha=#00>も……」\n<alpha=#ff>「でも……」\n",line)||!SameLine("「で\n「でも…\n「でも……」",line))return false;
  if(!SameLine("「おい、泣くなよ。\nそういうのはナシだって」","「おい、泣くなよ。そういうのはナシだって」"))return false;
  if(SameLine("「ああ、じゃあ元気で」\n"+line,line)||SameLine(line+"\n「ああ、じゃあ元気で」",line)||SameLine(line+"\n"+line+"x",line))return false;
  lock(Gate){var crowd=new Dictionary<string,DateTime>(TwinCrowdSeen);string was=Selected;var cands=new Dictionary<string,Candidate>(Candidates);var twins=new HashSet<string>(JaTwins);var hits=new Dictionary<string,int>(JaTwinHits);
   try{DateTime t=DateTime.UtcNow;TwinCrowdSeen.Clear();if(TwinCrowd("a",t)!=1||TwinCrowd("b",t)!=2||TwinCrowd("a",t.AddMilliseconds(500))!=2||TwinCrowd("c",t.AddSeconds(1))!=3||TwinCrowd("d",t.AddSeconds(1))!=4)return false;
    TwinCrowdSeen.Clear();if(TwinCrowd("a",t)!=1||TwinCrowd("b",t)!=2||TwinCrowd("c",t.AddSeconds(3))!=1)return false;
    string tmp="EXHMXF2@Unity.TextMeshPro:TMPro:TMP_Text:set_text:1:JIT:UNITY",game="EXHMXF2@Assembly-CSharp:Novel:Say:1:JIT:UNITY";var on=new List<ThreadParam>();
    Candidates.Clear();JaTwins.Clear();JaTwinHits.Clear();Selected="sel";Candidates["sel"]=new Candidate{code=tmp,name="t",embed=true};Candidates["own"]=new Candidate{code=tmp,name="t",embed=true};Candidates["renamed"]=new Candidate{code=tmp,name="u",embed=true};Candidates["other"]=new Candidate{code=game,name="g",embed=true};
    JaTwinHit("own",on);if(!JaTwins.Contains("own"))return false;
    JaTwinHit("renamed",on);JaTwinHit("renamed",on);if(JaTwins.Contains("renamed"))return false;
    JaTwinHit("other",on);if(JaTwins.Contains("other"))return false;JaTwinHit("other",on);if(!JaTwins.Contains("other"))return false;
    /* a JIT:UNITY hook that is no text setter: its own contexts are no twins */
    Candidates["sel"]=new Candidate{code=game,name="g",embed=true};Candidates["own2"]=new Candidate{code=game,name="g",embed=true};JaTwinHit("own2",on);JaTwinHit("own2",on);if(JaTwins.Contains("own2"))return false;
    return true;}
   finally{TwinCrowdSeen.Clear();foreach(var kv in crowd)TwinCrowdSeen[kv.Key]=kv.Value;Selected=was;Candidates.Clear();foreach(var kv in cands)Candidates[kv.Key]=kv.Value;JaTwins.Clear();foreach(var k in twins)JaTwins.Add(k);JaTwinHits.Clear();foreach(var kv in hits)JaTwinHits[kv.Key]=kv.Value;}}}
 /* #696 review: OnEmbedAnswer for Aokana's selected setter S and its two twins (T the second setter, W the typewriter: the same
    hook and name), the answers recorded. A twin the gate does not let through (skip held, 1.6 s late) is left alone and never
    turns on cover mode; a line the
    selected stream passed through (a skip burst) leaves its twins alone; a third twin within 2 s (a backlog row, grey) is cover
    mode for this run only and switches the twins off. */
 public static bool TwinAnswerSelfTest(){string tmp="EXHMXF2@Unity.TextMeshPro:TMPro:TMP_Text:set_text:1:JIT:UNITY",line="「おい、泣くなよ。そういうのはナシだって」",file=Path.Combine(Path.GetTempPath(),"megulit-twin-answer-"+Guid.NewGuid().ToString("n")+".json"),session=Path.ChangeExtension(file,".session.json");
  var S=new ThreadParam{processId=Pid,addr=0x1000,ctx=1};var T=new ThreadParam{processId=Pid,addr=0x1000,ctx=2};var W=new ThreadParam{processId=Pid,addr=0x1000,ctx=3};var R=new ThreadParam{processId=Pid,addr=0x1000,ctx=4};var Q=new ThreadParam{processId=Pid,addr=0x1000,ctx=5};
  var answers=new Dictionary<string,string>();var off=new List<string>();var calls=new List<string>();var nativeOn=new Dictionary<string,bool>();DLuna_EmbedCallback cb=_Luna_EmbedCallback;DLuna_UseEmbed ue=_Luna_UseEmbed;Action<Action> prevDispatch=EmbedSyncDispatch;
  string was;Dictionary<string,Candidate> cands;HashSet<string> twins;Dictionary<string,int> hits;lock(Gate){was=Selected;cands=new Dictionary<string,Candidate>(Candidates);twins=new HashSet<string>(JaTwins);hits=new Dictionary<string,int>(JaTwinHits);}
  bool conn=Connected,hidden=EngineDialogHidden,en=Enabled,rep=ReplacementEnabled,skip=SkipHeld,memory=MemorySaved,chinese=HookTarget.ChineseText,callback=ReplacementCallback,received=ReceivedText;DateTime replaceAt=LastReplaceAt;
  Func<string,ThreadParam,string> ask=(text,tp)=>{OnEmbedAnswer(text,tp);lock(answers){string a;return answers.TryGetValue(tp.Key(),out a)?a:null;}};
  Func<bool> cover=()=>{Thread.Sleep(300);FlushEmbedSync();lock(Gate){return !Candidates[S.Key()].embed;}};
  Action reset=()=>{FlushEmbedSync();lock(Gate){Candidates.Clear();foreach(var tp in new[]{S,T,W,R,Q})Candidates[tp.Key()]=new Candidate{tp=tp,code=tmp,name="TMP_Text.set_text",embed=true};Selected=S.Key();JaTwins.Clear();JaTwins.Add(T.Key());JaTwins.Add(W.Key());JaTwinHits.Clear();TwinCrowdSeen.Clear();UnitySiblings.Clear();LastEmbedAt=LastDecidedAt=DateTime.MinValue;LastEmbedText="";LastEmbedCovered=false;JaTwinHiddenAt=DateTime.MinValue;BurstRun=0;SkipHeld=false;EngineDialogHidden=false;ReplacementEnabled=true;MemoAnswers.Clear();MemoState="";}lock(answers){answers.Clear();}lock(off){off.Clear();calls.Clear();nativeOn.Clear();}};
  try{_Luna_EmbedCallback=(tp,text,trans)=>{lock(answers){answers[tp.Key()]=trans;}};_Luna_UseEmbed=(tp,use)=>{lock(off){calls.Add(tp.Key()+(use?"+":"-"));nativeOn[tp.Key()]=use;if(!use)off.Add(tp.Key());}};
   UnsafeFileFor=file;SessionFileFor=session;MemorySaved=true;Connected=true;Enabled=true;ReplacementEnabled=true;HookTarget.ChineseText=false;
   /* the selected line veiled, both twins veiled with it */
   reset();if(String.IsNullOrEmpty(ask(line,S))||String.IsNullOrEmpty(ask(line,T))||String.IsNullOrEmpty(ask(line,W))||cover())return false;
   /* draw.unityLines: the hook covers the component, so the same line goes back as it is, also with a colour of its own inside; off again = the veil */
   reset();UnityLinesInfo("ToMe_UNITYLINE on");
   if(ask(line,S)!=""||ask(line,T)!=""||ask("<color=#ff0000>"+line.Substring(0,4)+"</color>"+line.Substring(4),S)!=""||cover())return false;
   /* a setter an earlier run learned not to write back to is still the dialogue the hook covers */
   MarkUnsafe("self-test");if(!Unsafe("TMP_Text.set_text",0)||UnsafeFor("TMP_Text.set_text",0,tmp))return false;
   UnityLinesInfo("ToMe_UNITYLINE off");if(!UnsafeFor("TMP_Text.set_text",0,tmp))return false;var written=new ManualResetEvent(false);DiskLater(()=>written.Set());if(!written.WaitOne(5000))return false;File.Delete(file);reset();if(String.IsNullOrEmpty(ask(line,S)))return false;
   /* #696 review: the hook keeps every answer 500 ms, so the selected line's redraws ask again. They get the same answer from the memo without the work of a first answer (the skip-burst count stays as it was: a first answer of a line already shown sets it to 0); a twin asking the same line is decided again every time (its JaTwinHiddenAt moves); LeaveGen, the generation or a switch in the state misses */
   reset();{string first=ask(line,S);if(String.IsNullOrEmpty(first))return false;lock(Gate)BurstRun=5;lock(answers)answers.Clear();
    if(ask(line,S)!=first)return false;lock(Gate){if(BurstRun!=5)return false;}
    DateTime twinAt;if(String.IsNullOrEmpty(ask(line,T)))return false;lock(Gate)twinAt=JaTwinHiddenAt;Thread.Sleep(20);if(String.IsNullOrEmpty(ask(line,T)))return false;lock(Gate){if(JaTwinHiddenAt==twinAt)return false;}
    lock(Gate){LeaveGen++;BurstRun=5;}if(ask(line,S)!=first)return false;lock(Gate){if(BurstRun!=0)return false;BurstRun=5;}
    Interlocked.Increment(ref EmbedGen);if(ask(line,S)!=first)return false;lock(Gate){if(BurstRun!=0)return false;}
    EngineDialogHidden=true;if(ask(line,S)!="")return false;EngineDialogHidden=false;
    LineStays=true;try{if(ask(line,S)!="")return false;}finally{LineStays=false;}if(String.IsNullOrEmpty(ask(line,S)))return false;}
   /* the memo of an older state is dropped when a line is remembered under a newer one: the first line asked again is decided again */
   reset();{string second="「じゃあ、また明日な。遅れるなよ」";if(String.IsNullOrEmpty(ask(line,S)))return false;lock(Gate)LeaveGen++;Thread.Sleep(300);if(String.IsNullOrEmpty(ask(second,S)))return false;Thread.Sleep(300);lock(Gate)BurstRun=5;ask(line,S);lock(Gate){if(BurstRun!=0)return false;}}
   /* #696 review: the selected stream shows A, then B, then A again from the memo: A is the line on screen again, so a twin
      drawing A is hidden with it (it was left showing the original while the bridge still held B) */
   reset();{string second="「じゃあ、また明日な。遅れるなよ」",first=ask(line,S);if(String.IsNullOrEmpty(first))return false;Thread.Sleep(300);if(String.IsNullOrEmpty(ask(second,S)))return false;Thread.Sleep(300);
    /* B went back unchanged (a skip burst): A shown again is covered again */
    lock(Gate){BurstRun=5;LastEmbedCovered=false;}lock(answers)answers.Clear();if(ask(line,S)!=first)return false;
    lock(Gate){if(BurstRun!=5||LastEmbedText!=line||!LastEmbedCovered)return false;}if(String.IsNullOrEmpty(ask(line,T)))return false;
    /* a new line right after a redraw answered from the memo is not a skip burst: the last line the bridge decided was 300 ms ago (a game redrawing every frame reaches the bridge every 500 ms) */
    lock(Gate)BurstRun=5;if(String.IsNullOrEmpty(ask("「明日は晴れるといいね、本当に」",S)))return false;lock(Gate){if(BurstRun!=0)return false;}}
   /* a foreign twin hidden within the 1.5 s window */
   {string prevTwin=LastTwinText;try{reset();ask(line,S);if(String.IsNullOrEmpty(ask("Good morning, the weather is really nice today.",R)))return false;}finally{LastTwinText=prevTwin;}}
   /* skip held: the twins are left alone, no cover mode */
   reset();SkipHeld=true;ask(line,S);if(ask(line,T)!=""||ask(line,W)!=""||cover())return false;
   /* the text window hidden after the selected line was written back (the engine reports it): the twins are left alone */
   reset();ask(line,S);EngineDialogHidden=true;if(ask(line,T)!=""||ask(line,W)!=""||cover())return false;
   /* 1.6 s after the selected line: left alone, no cover mode */
   reset();ask(line,S);LastEmbedAt=DateTime.UtcNow.AddMilliseconds(-1600);if(ask(line,T)!=""||ask(line,W)!=""||cover())return false;
   /* a skip burst passes the selected line through: its twins are left alone */
   reset();LastEmbedAt=LastDecidedAt=DateTime.UtcNow;LastEmbedText="「前の台詞はここまで、次へ進む」";LastEmbedCovered=true;BurstRun=BurstSkipLines;if(ask(line,S)!=""||ask(line,T)!=""||ask(line,W)!=""||cover())return false;
   /* a backlog row R shows the line, grey, 0.9 s later: a third twin, cover mode for this run, not remembered, every twin switched off and no new one switched on */
   reset();lock(Gate)JaTwins.Add(R.Key());ask(line,S);ask(line,T);ask(line,W);LastEmbedAt=DateTime.UtcNow.AddMilliseconds(-900);if(ask("<color=#6e6e6e>"+line+"</color>",R)!=""||!cover()||File.Exists(file))return false;
   lock(off){if(!off.Contains(S.Key())||!off.Contains(T.Key())||!off.Contains(W.Key())||!off.Contains(R.Key()))return false;}
   lock(Gate){var on=new List<ThreadParam>();JaTwinHit(Q.Key(),on);JaTwinHit(Q.Key(),on);if(on.Count>0||JaTwins.Contains(Q.Key()))return false;}
   /* a fourth twin Q shows the line in the same 2 s, asking after the third put the stream in cover mode: the many-context box of E560, remembered */
   reset();lock(Gate){JaTwins.Add(R.Key());JaTwins.Add(Q.Key());}ask(line,S);ask(line,T);ask(line,W);LastEmbedAt=DateTime.UtcNow.AddMilliseconds(-900);if(ask("<color=#6e6e6e>"+line+"</color>",R)!=""||!cover()||ask(line,Q)!="")return false;
   for(int i=0;i<40&&!File.Exists(file);i++)Thread.Sleep(50);if(!File.Exists(file))return false;Thread.Sleep(100);try{File.Delete(file);}catch{}
   /* a former twin T selected by hand: the old twins and the old selected stream are switched off, T ends switched on, and the line left behind is forgotten, so the old streams still asking before they are switched off are no contexts of the new setter (ManyUnityContexts would remember cover mode) */
   reset();lock(Gate)JaTwins.Add(R.Key());ask(line,S);ask(line,T);Select(T.Key());
   lock(off){if(!off.Contains(S.Key())||!off.Contains(W.Key())||!off.Contains(R.Key())||calls.LastIndexOf(T.Key()+"+")<0||calls.LastIndexOf(T.Key()+"+")<calls.LastIndexOf(T.Key()+"-"))return false;}
   lock(Gate){if(JaTwins.Count>0||LastEmbedText!=""||LastEmbedCovered||UnitySiblings.Count>0||TwinCrowdSeen.Count>0)return false;}
   if(ask(line,W)!=""||ask(line,R)!=""||ask(line,S)!="")return false;Thread.Sleep(300);lock(Gate){if(!Candidates[T.Key()].embed)return false;}if(File.Exists(file))return false;
   /* with replacement off a former twin selected by hand ends switched off: the selected stream writes nothing back */
   reset();ReplacementEnabled=false;Select(T.Key());lock(off){if(calls.LastIndexOf(T.Key()+"-")<0||calls.LastIndexOf(T.Key()+"-")<calls.LastIndexOf(T.Key()+"+")||!off.Contains(W.Key()))return false;}ReplacementEnabled=true;
   /* control: a remembered reason is written to the file */
   reset();MarkUnsafe("self-test");for(int i=0;i<40&&!File.Exists(file);i++)Thread.Sleep(50);if(!File.Exists(file))return false;
   /* in cover mode a twin showing the line is left alone */
   LastEmbedAt=DateTime.UtcNow;LastEmbedText=line;LastEmbedCovered=true;if(ask(line,T)!="")return false;
   /* #696 review: queued MarkUnsafe bound to trigger selection: A queues -> switch to B -> queued task runs -> B stays embeddable */
   {var queued=new List<Action>();Action<Action> prevQueue=QueueUnsafeWork;
    try{QueueUnsafeWork=a=>queued.Add(a);
     reset();lock(Gate)JaTwins.Add(R.Key());ask(line,S);ask(line,T);ask(line,W);LastEmbedAt=DateTime.UtcNow.AddMilliseconds(-900);
     if(ask("<color=#6e6e6e>"+line+"</color>",R)!=""||queued.Count!=1)return false;
     Select(Q.Key());
     lock(off){off.Clear();calls.Clear();}
     foreach(var work in queued)work();
     Thread.Sleep(100);
     lock(Gate){if(Selected!=Q.Key()||!Candidates[Q.Key()].embed||!Candidates[S.Key()].embed)return false;}
     lock(off){if(off.Contains(Q.Key()))return false;}
     /* A queues -> switch to B -> switch back to A -> stale task runs -> A stays embeddable */
     queued.Clear();reset();lock(Gate)JaTwins.Add(R.Key());ask(line,S);ask(line,T);ask(line,W);LastEmbedAt=DateTime.UtcNow.AddMilliseconds(-900);
     if(ask("<color=#6e6e6e>"+line+"</color>",R)!=""||queued.Count!=1)return false;
     Select(Q.Key());Select(S.Key());
     lock(off){off.Clear();calls.Clear();}
     foreach(var work in queued)work();
     Thread.Sleep(100);
     lock(Gate){if(Selected!=S.Key()||!Candidates[S.Key()].embed)return false;}
     lock(off){if(off.Contains(S.Key()))return false;}
     /* control: when the selection stays on A, the queued task still switches A to cover mode */
     queued.Clear();reset();lock(Gate)JaTwins.Add(R.Key());ask(line,S);ask(line,T);ask(line,W);LastEmbedAt=DateTime.UtcNow.AddMilliseconds(-900);
     if(ask("<color=#6e6e6e>"+line+"</color>",R)!=""||queued.Count!=1)return false;
     foreach(var work in queued)work();
     bool sOff=false;for(int i=0;i<20&&!sOff;i++){lock(off)sOff=off.Contains(S.Key());if(!sOff)Thread.Sleep(25);}
     lock(Gate){if(Candidates[S.Key()].embed||!sOff)return false;}}
    finally{QueueUnsafeWork=prevQueue;}}
   /* #696 review: ordered native UseEmbed reconciler regressions */
   {var syncWork=new List<Action>();
    try{
     /* 1. A (S) marked unsafe -> user selects A's twin B (T) -> A's deferred native disable runs -> native B stays ON and matches bridge */
     reset();lock(Gate)JaTwins.Add(R.Key());
     EmbedSyncDispatch=a=>{lock(syncWork)syncWork.Add(a);};
     MarkUnsafe("japanese-twin-crowd",false);
     if(syncWork.Count!=1)return false;
     Select(T.Key());
     var toRun=new List<Action>(syncWork);syncWork.Clear();
     foreach(var w in toRun)w();
     EmbedSyncDispatch=null;FlushEmbedSync();
     lock(off){if(!nativeOn.ContainsKey(T.Key())||!nativeOn[T.Key()]||nativeOn[S.Key()]||nativeOn[W.Key()]||nativeOn[R.Key()]||off.Contains(T.Key()))return false;}
     /* 2. rapid off->on and on->off dirty marks on the same stream coalesce and converge to current bridge state */
     reset();EmbedSyncDispatch=a=>{lock(syncWork)syncWork.Add(a);};
     lock(Gate){ReplacementEnabled=false;MarkEmbedDirty(S.Key());ReplacementEnabled=true;MarkEmbedDirty(S.Key());}
     ScheduleEmbedSync();
     if(syncWork.Count!=1)return false;
     syncWork[0]();syncWork.Clear();
     lock(off){if(calls.Count!=1||calls[0]!=S.Key()+"+"||!nativeOn[S.Key()])return false;calls.Clear();}
     lock(Gate){ReplacementEnabled=true;MarkEmbedDirty(S.Key());ReplacementEnabled=false;MarkEmbedDirty(S.Key());}
     ScheduleEmbedSync();
     if(syncWork.Count!=1)return false;
     syncWork[0]();syncWork.Clear();
     lock(off){if(calls.Count!=1||calls[0]!=S.Key()+"-"||nativeOn[S.Key()])return false;}
     /* 3. twin enable (JaTwinHit) -> cover mode disable -> leave selected / switch stream -> Deactivate -> re-enable retained Select restores twin */
     EmbedSyncDispatch=null;reset();lock(Gate){JaTwins.Clear();}
     {var on=new List<ThreadParam>();lock(Gate){JaTwinHit(T.Key(),on);}FlushEmbedSync();}
     lock(off){if(!nativeOn.ContainsKey(T.Key())||!nativeOn[T.Key()])return false;}
     Deactivate("self-test");
     lock(off){if(nativeOn[S.Key()]||nativeOn[T.Key()])return false;}
     ReplacementEnabled=true;Select(S.Key());
     lock(off){if(!nativeOn[S.Key()]||!nativeOn[T.Key()])return false;}
     MarkUnsafe("japanese-twin-crowd",false);FlushEmbedSync();
     lock(off){if(nativeOn[S.Key()]||nativeOn[T.Key()])return false;}
     Select(Q.Key());
     lock(off){if(!nativeOn[Q.Key()])return false;}
     /* 4. calling Select while holding outer Gate never calls native UseEmbed under Gate and never deadlocks */
     bool calledUnderGate=false;
     DLuna_UseEmbed prevNative=_Luna_UseEmbed;
     _Luna_UseEmbed=(tp,use)=>{if(Monitor.IsEntered(Gate))calledUnderGate=true;prevNative(tp,use);};
     try{lock(Gate){Select(T.Key());}FlushEmbedSync();}
     finally{_Luna_UseEmbed=prevNative;}
     lock(off){if(calledUnderGate||!nativeOn[T.Key()]||nativeOn[Q.Key()])return false;}
     Deactivate("self-test");
     lock(off){if(nativeOn[T.Key()])return false;}}
    finally{EmbedSyncDispatch=prevDispatch;FlushEmbedSync();}}
   reset();return HideOnlySyncSelfTest(nativeOn);}
  finally{EmbedSyncDispatch=prevDispatch;FlushEmbedSync();Thread.Sleep(200);lock(Gate){MemoAnswers.Clear();MemoState="";}_Luna_EmbedCallback=cb;_Luna_UseEmbed=ue;UnsafeFileFor=null;SessionFileFor=null;MemorySaved=memory;Connected=conn;EngineDialogHidden=hidden;Enabled=en;ReplacementEnabled=rep;SkipHeld=skip;HookTarget.ChineseText=chinese;ReplacementCallback=callback;ReceivedText=received;LastReplaceAt=replaceAt;
   lock(Gate){Selected=was;Candidates.Clear();foreach(var kv in cands)Candidates[kv.Key]=kv.Value;JaTwins.Clear();foreach(var k in twins)JaTwins.Add(k);JaTwinHits.Clear();foreach(var kv in hits)JaTwinHits[kv.Key]=kv.Value;TwinCrowdSeen.Clear();UnitySiblings.Clear();LastEmbedAt=LastDecidedAt=DateTime.MinValue;LastEmbedText="";LastEmbedCovered=false;BurstRun=0;}
   lock(UnsafeMemoGate)UnsafeMemo=null;try{File.Delete(file);}catch{}try{File.Delete(session);}catch{}}}
 // Exercise the native switch, not just WantEmbed: an engine can be
 // eligible for hiding and still be left off after a label or preflight.
 static bool HideOnlySyncSelfTest(Dictionary<string,bool> nativeOn) {
  const string code="HAXC:-14@25900:BGI.exe",line="「今日はいい天気ですね。」";
  var text=new ThreadParam{processId=Pid,addr=0x425900,ctx=0x2884b,ctx2=0x19d434};
  var name=new ThreadParam{processId=Pid,addr=0x425900,ctx=0x2884b,ctx2=0x19d224};
  var gdi=new ThreadParam{processId=Pid,addr=0x5100,ctx=0x24};
  var process=BoundProcess;bool cached=GlyphCached,quote=QuoteOpen;
  Func<ThreadParam,bool> on=t=>{bool v;return nativeOn.TryGetValue(t.Key(),out v)&&v;};
  Func<string,bool> fail=why=>{Console.Error.WriteLine("FAIL hide-only sync: "+why);return false;};
  try {
   BoundProcess="BGI";QuoteOpen=false;
   lock(Gate){
    Candidates[text.Key()]=new Candidate{tp=text,code=code,name="BGI"};
    Candidates[name.Key()]=new Candidate{tp=name,code=code,name="BGI",role=2};
    Candidates[gdi.Key()]=new Candidate{tp=gdi,code="HBXN-20*0@3D1F7:Game.exe",name="Ciel"};
   }
   Select(text.Key(),false);
   if(!Candidates[text.Key()].hideOnly||Candidates[text.Key()].gdiProbe||on(text)||on(name))return fail("no dialogue before confirmation");
   Deactivate("reader-preflight");
   OutputFrame(code,"BGI",text,"ロード",0);
   ReplacementEnabled=true;Select(text.Key(),false);
   if(on(text)||on(name))return fail("a label is not dialogue");
   GlyphLine(line);FlushEmbedSync();
   if(!on(text)||on(name))return fail("after preflight only the confirmed BGI body should be hidden");
   OutputFrame(code,"BGI",text,"ロード",0);
   if(on(text)||on(name))return fail("a menu must release the body stream");
   GlyphLine(line);FlushEmbedSync();
   if(!on(text)||on(name))return fail("next scene should restore dialogue hiding");
   Deactivate("self-test");GlyphLine(line);FlushEmbedSync();
   if(on(text)||on(name))return fail("read mode must not arm a stream");

   // Delay native delivery until the selected stream has changed.
   ReplacementEnabled=true;Select(text.Key(),false);
   OutputFrame(code,"BGI",text,"ロード",0);
   var queued=new List<Action>();
   EmbedSyncDispatch=work=>queued.Add(work);
   GlyphLine(line);
   Select(gdi.Key(),false);
   EmbedSyncDispatch=null;
   foreach(var work in queued)work();
   FlushEmbedSync();
   if(queued.Count!=1||on(text)||on(name)||on(gdi))return fail("stale BGI work must not arm either stream");
   // A regular GDI probe still uses its own gate. Cached glyphs leave
   // the existing GDI path in charge of hiding the confirmed dialogue.
   GlyphCached=true;GlyphLine(line);Probe();FlushEmbedSync();
   if(!on(gdi)||on(text)||on(name))return fail("ordinary GDI dialogue must still hide");
   Deactivate("self-test");
   return !on(gdi)&&!on(text)&&!on(name);
  } finally {
   EmbedSyncDispatch=null;
   BoundProcess=process;GlyphCached=cached;QuoteOpen=quote;
   lock(Gate){DialogueHideReady.Remove(text.Key());DialogueHideReady.Remove(gdi.Key());}
  }
 }
 public static bool LabelEmbedSelfTest(){return !LabelStopsEmbed(new Candidate{embed=true})&&LabelStopsEmbed(new Candidate{embed=true,gdiProbe=true})&&LabelStopsEmbed(new Candidate{embed=true,hideOnly=true})&&LabelStopsEmbed(new Candidate{embed=false})&&LabelStopsEmbed(null)&&EmbedTextPolicy.HideSpoken("たばこと")=="　　　　"&&EmbedTextPolicy.HideSpoken("屋上と")=="　　　"&&QuoteState("「やっぱり……いい女には、",false)&&QuoteState("屋上と",true)&&!QuoteState("ヒラヒラ服だわね……」",true)&&!QuoteState("　地の文。",false)&&EmbedTextPolicy.QuotedPiece("屋上と")&&!EmbedTextPolicy.QuotedPiece("■自動車（車内")&&!EmbedTextPolicy.QuotedPiece("bgm01")&&EmbedTextPolicy.Hide("たばこと")==""&&EmbedTextPolicy.Hide("ロード")=="";}
 static bool HideStreamAllowed(bool writable,bool dialogue,bool chinese){return !chinese&&(writable||dialogue);}
 public static bool ShortHideSelfTest(){string saved=Selected,key="self-test-dialogue";bool existed=DialogueHideReady.Contains(key);try{Selected=key;DialogueHideReady.Remove(key);if(HideDialogueLine("はい"))return false;DialogueHideReady.Add(key);if(!(HideDialogueLine("はい")&&HideDialogueLine("「はい」")&&HideDialogueLine("……")&&!HideDialogueLine("ロード")&&!HideDialogueLine("最初から")))return false;/* a line the game writes as noise (沙耶の唄, recorded): hidden once the stream has spoken two readable lines, as the front end draws it; labels stay */int run=SelectedReadableRun;try{string noise="『ナニﾖｸC。凬5ﾕーとシタコトナﾁw蚪/1ノガソンwP1麓ﾃ思議？』";SelectedReadableRun=2;if(!HideDialogueLine(noise)||HideDialogueLine("ロード")||HideDialogueLine("最初から")||HideDialogueLine("bgm01.ogg"))return false;SelectedReadableRun=0;if(HideDialogueLine(noise)!=IsDialogueText(noise))return false;DialogueHideReady.Remove(key);SelectedReadableRun=2;if(HideDialogueLine(noise)!=IsDialogueText(noise))return false;return true;}finally{SelectedReadableRun=run;}}finally{Selected=saved;if(!existed)DialogueHideReady.Remove(key);}}
 /* 2026-11-19 (user, 沙耶の唄 1.4.17: "换页后的第一句偶发不替换"; log 13:18:51Z: 『ナニﾖｸC。凬5ﾕーとシタコトナ…』, gpu page armed=0, own=2..36).
    The game writes some lines as noise on purpose. The front end takes such a line of a stream that has spoken readable Japanese as the
    script's text and draws it (core/hook-native.cjs "script noise line kept"); this side asked EmbedTextPolicy.Hide, which sees a
    resource string in some of them and says no, and the layers stood down for that line: the game's copy stayed and MeguLit drew a
    second one. One rule for both sides: on a selected stream that has been hidden before and has had two readable lines, a line of
    dialogue length with kana (DialogueLike) is a line, whatever else is in it. Short labels (ロード, 最初から) are not. */
 static bool ProvenStreamLine(string text){return SelectedReadableRun>=2&&DialogueLike(text);}
 /* hide.twoDotLine: a short line written with the two-dot leader (水‥‥) is a line as one with … is; the reader draws it either way */
 static volatile bool ProfileTwoDotLine;
 static bool HideDialogueLine(string text){if(ProfileTwoDotLine&&text!=null)text=text.Replace('\u2025','\u2026');if(IsDialogueText(text))return true;lock(Gate){return Selected!=""&&DialogueHideReady.Contains(Selected)&&(System.Text.RegularExpressions.Regex.IsMatch(text??"", "^[ぁ-ゖー～っ…‥。！？!?、　 \t]+$")||ProvenStreamLine(text));}}
 /* 2026-11-19 (user, 素晴らしき日々 again: the original kept showing in pieces and some lines jumped to the top of the window). After the
    pass-through was taken back every line was still handed to the font layer (GlyphLine on each source): log "glyph hide line seq=5 ...
    placed=0 requested=2", "seq=7 placed=1 requested=1". It went on serving blank glyphs into the engine's cache and reporting places of
    one or two characters, which the reader took for the line's place. A writable stream whose glyphs leak is written back hidden and
    has nothing for the font layer to do. A profile that declines the trial must also leave the probe disarmed: otherwise a
    later backlog or menu can be the first caller to request the same glyphs. Already proven and read-only layers still work. */
 static bool GlyphLineStandDown(Candidate c){return c!=null&&c.embed&&!c.hideOnly&&(GlyphPassLeaked||!ProfileGlyphTrial&&!GlyphProven);}
 /* the engine side already draws this line invisible (hide.engineAlone): a glyph blanked as well stays blank in the engine's glyph cache */
 static volatile bool ProfileEngineAlone;
 static volatile bool ProfileEngineOnly;
 /* 2026-12-24 (RealLive, NeXAS and LiveMaker games nobody calibrated): an engine that leaves the selected stream's line undrawn at the source
    (SourceHideApply) says so as well as one with a hide event. With the font layer still armed the last page of the backlog, the line itself,
    asked for its kanji again and got blanks: the page lost them until it was typed anew */
 static bool EngineAlone(Candidate c){return ProfileEngineAlone&&(c!=null&&c.sourceHide||Volatile.Read(ref EngineHideOn)>0&&!EngineTrialFailed);}
 /* {type:"glyphUse"}: a game whose places are read off its own picture first (placement.calibrateThenHide, core/layout-learn.cjs).
    A glyph blanked for an engine that keeps its bitmaps stays blank until the game is restarted, so blanking is not tried there:
    "watch" the game draws the line, the font layer only counts what it rasterises (WATCH); "keep" the hide is on without this
    layer; "blank" as in every other game, once the counts allow it; "" the game is not calibrated. */
 static volatile string GlyphUse="";
 /* the same rule for the GDI hide of the hook DLL (MeguLitGdiHide.h Mode), in Local\MeguLitGdiWatch-<pid> {magic 'MGGW', version 1, mode}:
    1 while the game draws its line itself, 2 while its text is hidden, 0 for a game that is not calibrated */
 static volatile bool GlyphWaits;static System.IO.MemoryMappedFiles.MemoryMappedFile GdiWatchMap;
 static uint GdiWatchMode{get{return GlyphUse==""?0u:GlyphWaits?1u:2u;}}
 static void SyncGdiWatch(){if(Pid==0)return;try{if(GdiWatchMap==null)GdiWatchMap=System.IO.MemoryMappedFiles.MemoryMappedFile.CreateOrOpen("Local\\MeguLitGdiWatch-"+Pid,12);
  using(var v=GdiWatchMap.CreateViewAccessor(0,12)){v.Write(8,GdiWatchMode);v.Write(4,1u);v.Write(0,0x5747474Du);}}catch(Exception e){Diagnostic("gdi watch map "+e.Message);}}
 public static bool GdiWatchSelfTest(){uint pid=Pid;string u=GlyphUse;bool w=GlyphWaits;var map=GdiWatchMap;try{Pid=43;GdiWatchMap=null;Func<uint> read=()=>{using(var m=System.IO.MemoryMappedFiles.MemoryMappedFile.OpenExisting("Local\\MeguLitGdiWatch-43"))using(var v=m.CreateViewAccessor(0,12))return v.ReadUInt32(0)==0x5747474Du&&v.ReadUInt32(4)==1?v.ReadUInt32(8):99u;};
  GlyphUse="";GlyphWaits=false;SyncGdiWatch();if(read()!=0)return false;GlyphUse="watch";GlyphWaits=true;SyncGdiWatch();if(read()!=1)return false;GlyphUse="keep";SyncGdiWatch();if(read()!=1)return false;GlyphWaits=false;SyncGdiWatch();return read()==2;
  }finally{if(GdiWatchMap!=null)GdiWatchMap.Dispose();GdiWatchMap=map;Pid=pid;GlyphUse=u;GlyphWaits=w;}}
 static bool GlyphRests{get{return GlyphUse=="watch"||GlyphUse=="keep";}}
 static void GlyphUseSet(string use){use=use=="watch"||use=="keep"||use=="blank"?use:"";if(use==GlyphUse)return;bool watched=GlyphUse=="watch";GlyphUse=use;Diagnostic("glyph use "+(use==""?"free":use));if(watched)GlyphSend("OFF");else if(GlyphRests)GlyphOff();}
 public static bool GlyphUseSelfTest(){string u=GlyphUse;bool p=GlyphProven,e=EngineTrialFailed;int on=EngineHideOn;try{if(GpuWanted())return true;EngineHideOn=0;GlyphProven=true;GlyphUse="";if(!GlyphAllOk("一行目。"))return false;GlyphUse="keep";if(GlyphAllOk("二行目。")||GlyphWanted()||!GlyphCannotBlank())return false;GlyphUse="blank";return GlyphAllOk("三行目。");}finally{GlyphUse=u;GlyphProven=p;EngineTrialFailed=e;EngineHideOn=on;}}
 static bool GlyphWanted(){lock(Gate){Candidate c;return !GlyphRests&&!GpuSact2Ready&&!HookTarget.ChineseText&&!GlyphCached&&Enabled&&(ReplacementEnabled||ProbeWanted)&&Selected!=""&&Candidates.TryGetValue(Selected,out c)&&!EngineAlone(c)&&(c.gdiProbe||GlyphAll||RememberedHide(c));}}
 /* is the font layer in the game connected and armed for the selected stream's lines? Sent with every hookSource line (glyphWatch):
    only then can a missing glyph mean that the game did not draw the line (core/drawn-proof.cjs). Read mode, the floating frame, no
    window, hiding off, a layer that stood down or never loaded: false, and the line is shown as it comes. */
 static bool GlyphWatching(){lock(GlyphGate){if(GlyphCtl==null)return false;}if(SkipHeld||!GlyphWanted()||GlyphLineDisabled())return false;
  lock(Gate){Candidate c;bool body;if(!Candidates.TryGetValue(Selected,out c))return false;lock(DrawBody){body=DrawBody.Contains(Selected);}return GlyphWitness(c,body,ReplacementEnabled,ProbeWanted);}}
 /* 2026-12-23 (KiriKiri 2 without KAG: the first two lines stood in neither the game nor the reader) no glyph is made of a line whose
    draw MeguLit itself keeps from happening: a stream confirmed hide-only (GDI hide, draw skip, source hide), or one whose draw call
    is switched to an empty text already, before the DLL has counted its first hit. The font layer is no witness for it. */
 static bool GlyphWitness(Candidate c,bool body,bool replacement,bool probe){return c!=null&&!c.hideOnly&&!DrawSkipWant(body,DrawSkippable(c),false,replacement,probe);}
 static bool GlyphLineDisabled(){lock(Gate){Candidate c;return Selected!=""&&Candidates.TryGetValue(Selected,out c)&&GlyphLineStandDown(c);}}
 /* 2026-11-15 (user, 沙耶の唄: 「保存了设置的游戏从开游戏开始就绑定，第一句就替换」): a stream the front end selects with replacement on that cannot
    write back (a hide-only stream remembered from an earlier run) is hidden by the glyph / GPU layers from its first line; the probe is not
    needed again, and switching it off no longer leaves the original on screen. */
 static bool RememberedHide(Candidate c){return ReplacementEnabled&&c!=null&&!c.embed&&GdiProbeable(c);}
 /* Called with every line of the selected stream; line breaks do not matter to the DLL (it ignores blanks). */
 /* A read-only stream's text reaches the bridge only after LunaHook's flush delay (180 ms of quiet), i.e. after the game
    rasterised the line (AdvHD), so it could never be matched glyph by glyph. While glyph placement covers every stream
    (GlyphAll) and the selected stream cannot write back, the delay is cut to 30 ms (enough for a line hooked in one go;
    an engine that hooks one character per typewriter step would split, so it is only for that case). Back to 180
    otherwise. Embed hooks that set their own delay (0) are not touched. */
 /* Streams with whole-line callbacks can place glyphs at 30 ms. A run of regularly spaced single
    Japanese characters indicates that the native host is flushing between typewriter steps. */
 sealed class TypewriterCadence {
  int count, minGap, maxGap, pairs;
  long last;
  public void Reset(){count=0;pairs=0;}
  /* 2026-12-25 (a game of no known engine, blind test: 「…かき回される。」 was read as 「。。」): GDI is asked twice for every character, once for its
     size and once for its picture, so a flush between two typewriter steps holds one to a few characters, each of them doubled. No whole
     line comes in four such pieces in a row. */
  static bool Doubled(string text){
   if(text.Length<2||text.Length>32||text.Length%2!=0||!Regex.IsMatch(text,"[ぁ-ヿ㐀-鿿、。！？「」…]"))return false;
   for(int i=0;i<text.Length;i+=2)if(text[i]!=text[i+1])return false;
   return true;
  }
  public bool Observe(string text,long now){
   text=text.Trim();
   if(Doubled(text)){long pause=now-last;last=now;count=0;pairs=pairs==0||pause>250?1:pairs+1;return pairs>=4;}
   pairs=0;
   if(text.Length!=1 || !Regex.IsMatch(text,@"^[ぁ-ヿ㐀-鿿｡-ﾟ、。！？「」…]$")){Reset();return false;}
   long gap=now-last;
   last=now;
   if(count==0||gap<45||gap>160){count=1;minGap=160;maxGap=45;return false;}
   minGap=Math.Min(minGap,(int)gap);
   maxGap=Math.Max(maxGap,(int)gap);
   if(maxGap-minGap>45){count=2;minGap=maxGap=(int)gap;return false;}
   return ++count>=4;
  }
 }
 static readonly HashSet<string> ReaderTypewriters=new HashSet<string>(StringComparer.Ordinal);
 static string ReaderTypewriterFile="";
 static string ReaderStreamKey(Candidate c){
  return String.IsNullOrEmpty(c.code)?"":c.code+"|"+c.tp.ctx.ToString("x")+"|"+c.tp.ctx2.ToString("x");
 }
 static void LoadReaderTypewriters(string memoryPath){
  ReaderTypewriterFile=Path.ChangeExtension(memoryPath,".reader-timing.json");
  try{
   if(!File.Exists(ReaderTypewriterFile)||new FileInfo(ReaderTypewriterFile).Length>65536)return;
   foreach(string key in Json.Deserialize<string[]>(File.ReadAllText(ReaderTypewriterFile))){
    if(!String.IsNullOrEmpty(key)&&key.Length<=512&&ReaderTypewriters.Count<64)ReaderTypewriters.Add(key);
   }
  }catch{}
 }
 /* profile source.stripCodes (2026-11-27 アイキス3 sexy, NeXAS @t0650 / @k in the hook text): removed from the selected stream's line
    before the glyph hide, the reader and translation see it; a pattern's first capture group is kept (ruby base) */
 static System.Text.RegularExpressions.Regex[] ProfileStripCodes=new System.Text.RegularExpressions.Regex[0];
 static string StripCodes(string t){if(String.IsNullOrEmpty(t))return t;foreach(var r in ProfileStripCodes){try{t=r.Replace(t,m=>m.Groups.Count>1?m.Groups[1].Value:"");}catch{}}return t;}
 static volatile bool EngineLayoutReady,ProfileEngineBody,ProfileTypedStream;
 static bool WholeMessage(Candidate c){return c!=null&&c.embed&&!c.hideOnly&&BodyMessageStream(c.name);}
 static int ReaderFlushDelay(Candidate selected,bool glyphAll,bool gpuPage){
  /* source.typedStream: each character comes as the game types it, a shorter wait would cut the line up */
  if(ProfileTypedStream)return 180;
  /* 2026-12-26 (cloud runs of two YU-RIS games and a CatSystem2 one: every line stood empty 0.2 s longer than the game's own): the stream is
     the engine's message itself (BodyMessageStream). Its hook is called once, with the finished message; no typing can cut it up, and every
     millisecond of quiet waited for is one the player looks at a box the original has already left */
  if(WholeMessage(selected))return 30;
  /* the engine's own text layout reports the line it left undrawn at once (`ToMe_DRAWRUN engine=<e> ready`): the reader has its place and
     waits for its text; the engine's write-back hook hands the message over in one go */
  if(selected!=null&&EngineLayoutReady&&ProfileEngineBody&&selected.embed&&!ReaderTypewriters.Contains(ReaderStreamKey(selected)))return 30;
  return selected!=null&&(glyphAll||gpuPage)&&(!selected.embed||gpuPage)&&
    !LittlecheeseDialogue(selected)&&!ReaderTypewriters.Contains(ReaderStreamKey(selected))?30:180;
 }
 static void ObserveReaderCadence(ThreadParam tp,string text){
  lock(Gate){
   Candidate c;
   if(!Enabled||tp.Key()!=Selected||!Candidates.TryGetValue(Selected,out c))return;
   if(SkipHeld||FlushMs!=30||ReaderFlushDelay(c,GlyphAll,GpuPageOn)!=30){c.cadence.Reset();return;}
   string key=ReaderStreamKey(c);
   if(key.Length==0||!c.cadence.Observe(text,(long)GetTickCount64()))return;
   ReaderTypewriters.Add(key);
   Diagnostic("hook typewriter cadence learned "+Selected+" "+c.name);
   FlushFit();
   if(ReaderTypewriterFile!=""&&key.Length<=512&&ReaderTypewriters.Count<=64){
    string[] keys=new string[ReaderTypewriters.Count];
    ReaderTypewriters.CopyTo(keys);
    DiskLater(()=>{try{File.WriteAllText(ReaderTypewriterFile,Json.Serialize(keys));}catch{}});
   }
  }
 }
 static bool ReaderFlushSelfTest(){
  var unknown=new Candidate{name="unknown renderer",code="HAX-8@123:test.exe",tp=new ThreadParam{ctx=1}};
  var otherContext=new Candidate{name=unknown.name,code=unknown.code,tp=new ThreadParam{ctx=2}};
  var wholeLine=new Candidate{name="AdvHD",code="HSA@456:test.exe"};
  var hinted=new Candidate{name="littlecheese",code="HAX-8@1DA3C:test.exe",tp=new ThreadParam{ctx=0x31221}};
  var ruf=new Candidate{name="Ruf",code="HA-C@17C78:test.exe",tp=new ThreadParam{ctx=0x1db20}};
  var otherRuf=new Candidate{name="Ruf",code="HA-C@abc:test.exe"};
  if(ReaderFlushDelay(unknown,true,false)!=30||ReaderFlushDelay(hinted,true,false)!=180||ReaderFlushDelay(ruf,true,false)!=180||ReaderFlushDelay(otherRuf,true,false)!=30)return false;
  long tick=100;
  foreach(string line in new[]{"さ","き","今はまだこのままで。","と","か","話したい。"}){
   if(wholeLine.cadence.Observe(line,tick)||ReaderFlushDelay(wholeLine,true,false)!=30)return false;
   tick+=94;
  }
  {var typed=new Candidate{name="MultiByteToWideChar"}.cadence;long at=100;int learned=0;
   foreach(string piece in new[]{"深深","いい","ままどど","ろろみみをを"}){at+=60;if(typed.Observe(piece,at))learned++;}
   if(learned!=1||!typed.Observe("打打",at+60)||typed.Observe("今日はいい天気。",at+120)||typed.Observe("はは",at+180)||typed.Observe("……",at+1200)||typed.Observe("「「",at+2400)||typed.Observe("。。",at+3600))return false;}
  var cadence=unknown.cadence;
  if(cadence.Observe("社",100)||cadence.Observe("会",130)||cadence.Observe("待",330)||
     cadence.Observe("長い行",422)||cadence.Observe("社",516)||cadence.Observe("会",610)||
     cadence.Observe("か",706))return false;
  if(!cadence.Observe("ら",798))return false;
  ReaderTypewriters.Add(ReaderStreamKey(unknown));
  try{
   var engineLine=new Candidate{embed=true};bool body=ProfileEngineBody,layout=EngineLayoutReady,fast;
   try{ProfileEngineBody=true;EngineLayoutReady=false;fast=ReaderFlushDelay(engineLine,false,false)==180;EngineLayoutReady=true;fast=fast&&ReaderFlushDelay(engineLine,false,false)==30;ProfileEngineBody=false;fast=fast&&ReaderFlushDelay(engineLine,false,false)==180;}
   finally{ProfileEngineBody=body;EngineLayoutReady=layout;}
   bool typed=ProfileTypedStream;try{ProfileTypedStream=true;fast=fast&&ReaderFlushDelay(engineLine,true,false)==180&&ReaderFlushDelay(otherContext,true,true)==180;}finally{ProfileTypedStream=typed;}
   if(!fast)return false;
   return ReaderFlushDelay(unknown,true,false)==180&&ReaderFlushDelay(unknown,false,true)==180&&
    ReaderFlushDelay(otherContext,true,false)==30&&ReaderFlushDelay(wholeLine,false,true)==30&&
    ReaderFlushDelay(new Candidate{embed=true},true,false)==180&&ReaderFlushDelay(null,true,true)==180;
  }finally{ReaderTypewriters.Clear();}
 }
 static int FlushMs=180;
 static void FlushFit(){
  lock(Gate){
   Candidate c=null;
   if(Selected!="")Candidates.TryGetValue(Selected,out c);
   int want=ReaderFlushDelay(c,GlyphAll,GpuPageOn);
   if(want==FlushMs)return;
   try{
    Luna_Settings(want,932,4000,4000,false);
    FlushMs=want;
    Diagnostic("hook flush delay "+want+" ms"+(want!=30?"":WholeMessage(c)?" (the stream hands over whole messages)":" (read-only stream under glyph placement)"));
   }catch{}
  }
 }
 /* lines of the selected stream: unreadable in a row / readable since selection (a readable stream's noise lines are the game's own text) */static int SelectedUnreadableRun,SelectedReadableRun;
 /* 2026-11-15 (user: holding Ctrl to fast-forward "works once per launch"). While the skip key is held the game runs through
    its lines; the hide layers (glyph font, layer 4) left every one of them out and the reader is hidden for the skip, so
    nothing moved on screen and the fast-forward looked dead. The key is only read, never taken from the game. Held: the
    layers stand down at once and stay down (the game shows its own fast-forward); released: the next line arms them again.
    Write-back streams already pass a skip through (E422). */
 static int SkipStandDowns;
 public static void SetSkipHeld(bool held){bool was=SkipHeld;SkipHeld=held;if(held!=was)SyncGpuRenderers();if(held&&!was){SkipStandDowns++;Diagnostic("skip key held: hide layers stand down, the game shows its own fast-forward");GlyphOff();}else if(!held&&was)Diagnostic("skip key released: the next line arms the hide layers again");}
 /// <summary>HookBridge --self-test: press, release, press ... three times; armed layers go down on every press and no line arms them while held.</summary>
 public static bool SkipSelfTest(){bool keepSkip=SkipHeld;int keepDowns=SkipStandDowns;try{SkipHeld=false;
   for(int i=1;i<=3;i++){lock(GpuGate){GpuSent=true;}lock(GlyphGate){GlyphSent=true;} /* a line is hidden */
    SetSkipHeld(true);bool gpu,glyph;lock(GpuGate){gpu=GpuSent;}lock(GlyphGate){glyph=GlyphSent;}
    if(!SkipHeld||gpu||glyph||SkipStandDowns!=keepDowns+i)return false; /* press i: both layers down */
    SetSkipHeld(true);if(SkipStandDowns!=keepDowns+i)return false; /* the key repeating is not a new press */
    lock(GpuGate){GpuSent=true;}lock(GlyphGate){GlyphSent=true;}GlyphLine("\u30c6\u30b9\u30c8\u306e\u53f0\u8a5e\u3002");lock(GpuGate){gpu=GpuSent;}lock(GlyphGate){glyph=GlyphSent;}
    if(gpu||glyph)return false; /* a line that arrives while the key is held arms nothing */
    SetSkipHeld(false);if(SkipHeld)return false;}
   return true;}catch{return false;}finally{SkipHeld=keepSkip;SkipStandDowns=keepDowns;lock(GpuGate){GpuSent=false;}lock(GlyphGate){GlyphSent=false;}}}
 /* 2026-11-15 (user group, 1.4.9: 時計仕掛けのレイライン and others, "原文隐藏不了…翻译文本有时消失", ".48 都是完美隐藏的"; log: the selected Pal
    stream was writable, yet no "guarded replace" line and no glyph hit: "all" passed every line back unchanged and waited for the font
    layer to blank the glyphs, but SoftPal rasterises its text itself, so nothing hid the original). Pass-through needs proof that a
    layer hides the line: the GPU layer is wanted, or the font layer has blanked / reported glyphs of this game (now, or remembered).
    Without proof the line is written back hidden as before 1.4.9. A game that draws through GDI (font probe) gets one trial line; no
    glyph report by the next line = not blankable, remembered per game for this layer version. */
 /* 2026-12-06 (WHITE ALBUM2, Leaf; hook-diagnostics "font probe draws with Segoe UI 12px (gdi, 30 chars)", then "glyph pass-through trial
    line chars=4"): the only GDI glyphs of that game are its window menu bar; its dialogue comes from its own font sheets. The trial line
    was passed back unchanged, nothing could blank it, and the first line after every binding showed the game's Japanese under
    MeguLit's. hide.glyphTrial=false of the game profile ({"glyphTrial":false}) says the text never goes through Windows glyph calls:
    no trial line, the writable stream is written back hidden from its first line. Not sent = the kernel rule above. */
 // Placement of choices / backlog alone leaves the game's own dialogue visible even if a GDI stream is selected.
 static volatile bool ProfileKeepGameDialogue;
 static volatile bool ProfileGlyphTrial=true;
 static volatile string[] ProfileMovieCues=new string[0];
 static string MovieCue(string text){var cues=ProfileMovieCues;if(cues.Length==0||text==null||text.Length>48)return null;string t=text.Trim();foreach(string c in cues)if(c==t)return c;return null;}
 static string[] MovieCuesFrom(object v){var list=new List<string>();var items=v as System.Collections.IEnumerable;if(items!=null&&!(v is string))foreach(object o in items){string c=o as string;if(c!=null&&list.Count<16&&System.Text.RegularExpressions.Regex.IsMatch(c,"^[A-Za-z0-9_.-]{1,40}$")&&!list.Contains(c))list.Add(c);}return list.ToArray();}
 /// <summary>HookBridge --self-test: only the profile's cue names are reported, whole strings only; no list reports nothing.</summary>
 static bool MovieCueSelfTest(){var saved=ProfileMovieCues;try{ProfileMovieCues=MovieCuesFrom(Json.Deserialize<object>("[\"mv01\",\"bad cue\",7,\"mv01\"]"));
   if(ProfileMovieCues.Length!=1||MovieCue("mv01")!="mv01"||MovieCue(" mv01 ")!="mv01"||MovieCue("mv010")!=null||MovieCue("sepia.AMP")!=null||MovieCue(null)!=null)return false;
   ProfileMovieCues=MovieCuesFrom(null);return MovieCue("mv01")==null;}finally{ProfileMovieCues=saved;}}
 static volatile bool GlyphProven,GdiFontSeen,GlyphAllFailed;static int GlyphVersion,GlyphAllFailedVersion=-1;static DateTime GlyphTrialAt;static string GlyphTrialText;static bool GlyphAllNoted;
 /* 2026-11-19 (user, 素晴らしき日々 / BGI 1.647: "点了校准之后字就不替换了", black text after calibrating). Its EmbedBGI stream is writable
    and was written back hidden (guarded replace, nothing Japanese on screen). The first calibration showed the original, the font
    layer saw GDI glyphs for the first time, one trial line brought a "hit" and every later line was passed to the game unchanged
    (pass-through proven). BGI keeps the glyphs it rasterised: the lines' own reports said so at once (repeat=2 missing=2, later
    "cache seq=15 missing=3 of 3"), kana and common kanji stayed on screen, some of them as the black outline pass alone, and the
    calibration then measured that leftover as the game's text colour. A hit says the layer reached a glyph, not that the line is
    gone. The proof is now taken back by what the layer itself reports: a cache report, or a line with glyphs it could not blank.
    Lines of a writable stream go back to write-back hidden, which worked; the verdict is remembered for the game like a failed trial. */
 static volatile bool GlyphPassLeaked;static int GlyphLeakLines;
 static void GlyphPassLeak(string why){if(GlyphPassLeaked)return;GlyphPassLeaked=true;GlyphProven=false;GlyphAllFailed=true;GlyphAllNoted=false;
  GlyphSave(new Dictionary<string,object>{{"allFailed",GlyphVersion},{"bridge",BridgeBuild()},{"leak",why},{"at",DateTime.UtcNow.ToString("o")}});GlyphAllNote("the engine keeps glyphs it has rasterised ("+why+"), the font layer cannot blank them");
  /* said once: the verdict is remembered for the game, so the next run starts written back and never gets here */
  Status("这款游戏首次适配时前几句可能显示不全：开个新存档推进几句，再回标题重新开始即可");GlyphFontOff();Probe();}
 static void GlyphLineReport(string s){var m=System.Text.RegularExpressions.Regex.Match(s,@"^line seq=\d{1,9} chars=\d{1,6} placed=\d{1,6} hidden=\d{1,6} requested=\d{1,6} repeat=\d{1,6} missing=(\d{1,6})$");if(!m.Success)return;
  if(m.Groups[1].Value=="0")return;/* one such line is enough: every further passed line puts more blank glyphs into the engine's cache, and those stay until the game is restarted */Interlocked.Increment(ref GlyphLeakLines);GlyphPassLeak("a line with glyphs that were not blanked ("+s.Substring(5)+")");}
 /// <summary>HookBridge --self-test: a hit proves the pass-through and clean lines keep it; the first line with glyphs that were not blanked, or a cache report, takes the proof back, and later hits do not bring it back.</summary>
 public static bool GlyphLeakSelfTest(){bool p=GlyphProven,g=GdiFontSeen,f=GlyphAllFailed,c=GlyphCached,n=GlyphAllNoted,l=GlyphPassLeaked;int fv=GlyphAllFailedVersion,gv=GlyphVersion,ll=GlyphLeakLines;string file=GlyphFile,mode=GlyphMode;try{
   if(GpuWanted())return true;GlyphFile="";GlyphMode="blank";GlyphCached=false;GdiFontSeen=true;GlyphAllFailed=false;GlyphAllFailedVersion=-1;GlyphVersion=3;
   for(int kind=0;kind<2;kind++){GlyphProven=false;GlyphAllFailed=false;GlyphPassLeaked=false;GlyphLeakLines=0;GlyphAllProof("hit");if(!GlyphAllOk("一行目。")||!DotsOwn(new Candidate{gdiProbe=true}))return false; /* a layer that blanks keeps the GDI probe off */
    GlyphLineReport("line seq=4 chars=24 placed=10 hidden=10 requested=12 repeat=0 missing=0");GlyphLineReport("line seq=5 chars=6 placed=4 hidden=4 requested=4 repeat=0 missing=0");if(GlyphPassLeaked||!GlyphAllOk("二行目。"))return false; /* clean lines keep it */
    if(kind==0)GlyphLineReport("line seq=6 chars=13 placed=2 hidden=2 requested=3 repeat=2 missing=2");else GlyphDots("cache seq=15 missing=3 of 3");
    if(!GlyphPassLeaked||GlyphAllOk("三行目。")||DotsOwn(new Candidate{gdiProbe=true}))return false; /* one that cannot hands the stream to the DLL's GDI hide */GlyphAllProof("hit");if(GlyphProven||GlyphAllOk("四行目。"))return false;}
   /* dot mode owns the cache itself (the compositor replaces the dots): no verdict there */
   GlyphProven=true;GlyphAllFailed=false;GlyphPassLeaked=false;GlyphLeakLines=0;GlyphMode="dot";GlyphDots("cache seq=15 missing=3 of 3");if(GlyphPassLeaked)return false;
   /* after the verdict a writable stream is not handed to the font layer; a stream that cannot write back still is */
   if(GlyphLineStandDown(new Candidate{embed=true}))return false;GlyphPassLeaked=true;if(!GlyphLineStandDown(new Candidate{embed=true})||GlyphLineStandDown(new Candidate{embed=true,hideOnly=true})||GlyphLineStandDown(new Candidate{embed=false})||GlyphLineStandDown(null))return false;
   return true;}catch{return false;}finally{GlyphProven=p;GdiFontSeen=g;GlyphAllFailed=f;GlyphCached=c;GlyphAllNoted=n;GlyphPassLeaked=l;GlyphAllFailedVersion=fv;GlyphVersion=gv;GlyphLeakLines=ll;GlyphFile=file;GlyphMode=mode;}}
 static void GlyphAllProof(string by){if(GlyphProven||GlyphPassLeaked)return;GlyphProven=true;GlyphAllFailed=false;Diagnostic("glyph pass-through proven ("+by+"): the font layer handles this game's glyphs");}
 static void GlyphAllNote(string why){if(GlyphAllNoted)return;GlyphAllNoted=true;Diagnostic("glyph pass-through off: "+why+"; lines are written back hidden");}
 /* 2026-11-19 (live 千恋＊万花, hide mode: read lines stayed white; log "glyph pass-through off: the trial line brought no glyph report;
    lines are written back hidden"). A game on the engine text path (KiriKiri TextRender / KAG, Ren'Py) is hidden by the engine side
    itself: the text is drawn at opacity 0 and each line is confirmed with ToMe_CHARS hidden=1. That is a layer that hides the line
    as much as the GPU or the font layer, and it was not counted: 千恋's renderer rasterises by itself, brings no GDI glyph report, and
    its lines were written back hidden, so the renderer drew nothing and the glyph colour had nothing to read. 死に逝く君 kept its
    lines and its colours. Now: a hidden=1 confirmation proves pass-through for this run; while the engine hide is switched on and
    nothing is proven yet, one trial line is passed (as for GDI), and a next line without a confirmation ends the trial for this run. */
 /* The proof has to stay true: a passed line that the game side does not hide is the original on screen under MeguLit's own text (the
    double text fixed in 4e2bd3f8). While the engine hide is on, every passed line is expected to be confirmed; two lines in a row
    without a confirmation take the proof back for the run and lines are written back hidden again, as before this change. With the
    engine hide off (MeguLit's layer is not over the game) the game draws its lines itself on purpose and nothing is counted.
    Only the dialogue stream goes through here: menus and settings pages are neither passed nor written back (script.inc trOwn, E980). */
 /* 2026-11-19 (live 千恋＊万花, log 05:55:15.50 proven -> 05:55:16.35 "two lines in a row were not confirmed"): the proof was taken back
    0.85 s after it was given, and the trial before it had ended the same way. One click of the game brings several texts of the
    selected stream within a few milliseconds (the scene label ■自動車（車内／走行）, the name 【 将臣 】 twice, the sentence), and every one
    of them was counted as a line of its own; the game side confirms one thing per click, the sentence it drew. A line is now a click:
    the texts that arrive within EngineBatchMs of the first one, their repeats and their typewriter steps. Not counted: the engine hide
    off, the skip key held (the layers stand down), and what was passed before the hide layers gave way (LayersGiveWay). */
 static volatile bool EngineHideProven,EngineTrialFailed,EnginePassConfirmed;static int EngineHideOn,EngineUnconfirmed;static DateTime EngineBatchAt;static string EngineTrialText;
 static readonly List<string> EngineBatch=new List<string>();const int EngineBatchMs=400;
 /* 2026-11-21 layered game profile (core/profiles, hide.engineTrial.*): the running game's diff, from MEGULIT_PROFILE at start and
    {"type":"profile","engineTrial":{...}} when it changes (core/hook-native.cjs bridgeProfile). A key the diff leaves out keeps the
    kernel rule: trial on, 2 unconfirmed lines end the proof, one click = EngineBatchMs, labels and name plates pass aside. */
 static volatile int ProfileTrial=-1,ProfileUnconfirmed=2,ProfileClickMs=EngineBatchMs;static volatile bool ProfileSkipAside=true,ProfileOpenLine;static int EngineLineBegins;static string EngineLineAt="";
 static volatile bool ProfileArtemisQuoteSpans,ProfileArtemisIet,ProfileBgiQuoteSpans;static volatile string[] ProfileUnityPluginHides=new string[0];
 static volatile bool ProfileNscripterBody;
 /* draw.engineBody (core/engine-body.cjs): the engine leaves its dialogue undrawn from the first line and says where it stood; the stream of
    that very text routine is the dialogue from its first line, however short it is (a name read by the same hook is role 2) */
 static volatile string ProfileBodyStream="";
 /* draw.yurisBody (core/yuris-draw.cjs): the engine hides its message from the script instruction on and reports where each character
    goes, so the message stream is the dialogue from its first line, whatever that line looks like (euphoria opens with 「――…………。」) */
 static volatile bool ProfileYurisBody;
 /* This build's message stream has given a line. From then on the font streams are never the dialogue (each outline pass, save previews);
    until then they may be: 0.555 (Monochrome Empire) runs its scenario with macros, no RETURNCODE ends a message, YU-RIS2 is all there is */
 static volatile bool BodyMessageSpoke;
 /* draw.cs2Plane (core/cs2-plane.cjs): CatSystem2's line as its message window's text plane is given it. The script stream is ahead of
    the screen and the glyph streams see every plane, so once this one has spoken no other stream is the dialogue */
 static volatile bool ProfileCs2Plane;
 static bool BodyMessageStream(string name){return ProfileYurisBody&&name=="EmbedYURISMessage"||ProfileCs2Plane&&name=="EmbedCS2Plane";}
 static bool BesideBodyMessage(string name){return BodyMessageSpoke&&(ProfileYurisBody&&(name=="YU-RIS"||name=="YU-RIS2")||ProfileCs2Plane&&name!="EmbedCS2Plane");}
 static void BodyMessageLine(Candidate c,string text){if(BodyMessageSpoke||c==null||!c.embed||!BodyMessageStream(c.name)||String.IsNullOrWhiteSpace(text))return;
  BodyMessageSpoke=true;DropSkippedSelection();}
 static volatile ArtemisIetPages ArtemisPages;
 /* page pieces the IET printer drew since its last source packet: 0 means the packet is the game's own UI (a dialog's question and buttons) */
 static int IetPagePieces;
 static string ArtemisIndexPath="",ArtemisOriginalPath="";
 /* #1143 (euphoria HD: its first screen is a choice, drawn on YU-RIS2 / YU-RIS before any dialogue; auto-select took YU-RIS2 as the
    dialogue stream, the options went out as one dialogue line and the reader dropped them as part of it). The version layer's
    source.autoSelectSkip names streams (RegExp on the stream name) never auto-selected as the dialogue; their text stays auxiliary
    (choice candidates) even before a dialogue stream is chosen. Empty (the kernel default) = every stream may be auto-selected. */
 static volatile System.Text.RegularExpressions.Regex[] ProfileAutoSelectSkip=new System.Text.RegularExpressions.Regex[0];
 /* --self-test: the profile list (Json array of RegExp sources) names the skipped streams; a bad pattern is left out, no list skips nothing */
 static bool AutoSelectSkipSelfTest(){var saved=ProfileAutoSelectSkip;try{ProfileAutoSelectSkip=AutoSelectSkipFrom(Json.Deserialize<object>("[\"^YU-RIS2?$\",\"(\"]"));if(YurisAutoLine("YU-RIS2","「今日はいい天気ですね。」")||ProfileAutoSelectSkip.Length!=1||!AutoSelectSkipped("YU-RIS2")||!AutoSelectSkipped("YU-RIS")||AutoSelectSkipped("YU-RIS6")||AutoSelectSkipped("yuris9"))return false;ProfileAutoSelectSkip=AutoSelectSkipFrom(null);if(AutoSelectSkipped("YU-RIS2")||!YurisAutoLine("YU-RIS2","「今日はいい天気ですね。」"))return false;ProfileAutoSelectSkip=AutoSelectSkipFrom("^YU-RIS2?$");return !AutoSelectSkipped("YU-RIS2");}finally{ProfileAutoSelectSkip=saved;}}
 /* 2026-11-27 (ファタモルガーナの館, cold runs: a fresh session left Krkr2wcs during the prologue, where that stream has no dialogue, for the
    per-glyph KiriKiri1; the main story then came on KiriKiri1 and the KAG page hide never ran: the original showed. The installed app kept
    Krkr2wcs only because its session file remembered it) source.keepStream names streams (RegExp on the stream name) that, once
    selected, are never left for a stream with more dialogue lines. Empty (the kernel default) = the selected stream may be left */
 static volatile System.Text.RegularExpressions.Regex[] ProfileKeepStream=new System.Text.RegularExpressions.Regex[0];
 /* 2026-12-18 ときめきメモリアル Girl's Side 4th Heart（心跳回忆 GS4）, on Eden: a Unity text the game fills with its middleware's log
    ([CRIWARE] warnings, its file loader's Japanese lines) was the first stream with Japanese and was selected before the dialogue.
    source.logStreamLines names lines of such a log; a stream (one component at one caller, its key) that ever shows one is a log
    console from then on: never selected, never sent to the reader, left if it was chosen automatically. A stream the user picked stays */
 static volatile System.Text.RegularExpressions.Regex[] ProfileLogLines=new System.Text.RegularExpressions.Regex[0];
 static readonly HashSet<string> LogStreams=new HashSet<string>();
 static bool LogStream(string key,string text){var rules=ProfileLogLines;bool marked=false;lock(Gate){if(ManualPick&&Selected==key)return false;if(LogStreams.Contains(key))return true;if(rules.Length==0)return false;
   foreach(var line in (text??"").Split('\n')){foreach(var r in rules)if(r.IsMatch(line.TrimEnd('\r'))){marked=LogStreams.Add(key);break;}if(marked)break;}}
  if(!marked)return false;Diagnostic("log console "+key+": a line the profile's logStreamLines names");DropSkippedSelection();return true;}
 static bool LogStreamSelfTest(){var saved=ProfileLogLines;string s=Selected;bool m=ManualPick;try{ProfileLogLines=AutoSelectSkipFrom(Json.Deserialize<object>("[\"^\\\\[CRIWARE\\\\] \"]"));ManualPick=false;Selected="";
   if(LogStream("self-test-dialogue","（わたしも明日から高校一年生。")||!LogStream("self-test-log","FileMgr 読み込み開始\n[CRIWARE] Warning:W2016041302:Output buffer underrun.")||!LogStream("self-test-log","Step Change -> 読み込み完了"))return false;
   ProfileLogLines=new System.Text.RegularExpressions.Regex[0];return LogStream("self-test-log","読み込み")&&!LogStream("self-test-other","[CRIWARE] Warning");}
  finally{ProfileLogLines=saved;Selected=s;ManualPick=m;lock(Gate){LogStreams.Remove("self-test-log");LogStreams.Remove("self-test-other");LogStreams.Remove("self-test-dialogue");}}}
 static bool KeepStream(string name){if(name=="MeguLitHigurashi")return true;foreach(var r in ProfileKeepStream)if(r.IsMatch(name??""))return true;return false;}
 /* the NeXAS codes of core/profiles/engines/nexas.cjs on the アイキス3 sexy line; no list = the line unchanged */
static bool StripCodesSelfTest(){var saved=ProfileStripCodes;try{ProfileStripCodes=AutoSelectSkipFrom(Json.Deserialize<object>("[\"@[rR]([^@]*)@[^@]*@\",\"@・@\",\"@[vh][\\\\w-]+\",\"@t\\\\d+\",\"@[nkdgb]\"]"));
 string raw="「蓮君もついに３年生。色々なことがありました。@t0650ありましたね……？」@k@r漢字@かんじ@@vAYA_0001";
 if(StripCodes(raw)!="「蓮君もついに３年生。色々なことがありました。ありましたね……？」漢字")return false;if(AfterLineOptions("１・ちょっと教えて欲しい２・当然みんなの事はちゃんと知ってる")!="１・ちょっと教えて欲しい\n２・当然みんなの事はちゃんと知ってる"||AfterLineOptions("アヤメちゃん")!="アヤメちゃん"||AfterLineOptions("２年目の春")!="２年目の春")return false;ProfileStripCodes=new System.Text.RegularExpressions.Regex[0];return StripCodes(raw)==raw;}finally{ProfileStripCodes=saved;}}
 /* 2026-11-27 (ハミダシクリエイティブ, Artemis2 made writable): the stream is the engine's layout call, one glyph or one ruby base per
    call (「兄」「北条氏康」「欲」…), never the whole line; LunaHook joins the pieces into the line afterwards. Hide's label rule passed every
    short kanji / katakana piece back unchanged and only the hiragana went blank, so half of the original stayed on screen.
    source.embedGlyphPieces names such streams (RegExp on the stream name): every short piece is blanked while the line is hidden,
    and goes back unchanged while the game skips or its text window is hidden. [] = the kernel: pieces follow Hide */
 static volatile System.Text.RegularExpressions.Regex[] ProfileGlyphPieces=new System.Text.RegularExpressions.Regex[0];
 /* 2026-12-08 (女装山脈, YU-RIS message stream: after Ctrl was let go the line the game stopped on stayed in the game's own text under
    MeguLit's until the next line). E422 / E320 give every line of a skip burst back unchanged, and a stream that asks once per line
    (the engine draws the answer into its text layer and never asks again for that line) keeps the stopped line as the game drew it.
    hide.skipHidden names streams (RegExp on the stream name) whose hide answer never writes into the game's own string (an engine
    layer that blanks at its rasterizer or leaves the draw out): their burst lines are answered hidden at once, never waiting on an
    embedded translation, so the stopped line is hidden already and the reader draws it when the burst settles.
    [] = the kernel: burst lines go back unchanged (E320 / サイコロジック: a skip written back into the script's own string crashed) */
 static volatile System.Text.RegularExpressions.Regex[] ProfileSkipHidden=new System.Text.RegularExpressions.Regex[0];
 static bool SkipHiddenNoted;
 static bool SkipKeepsHidden(string name){foreach(var r in ProfileSkipHidden)if(r.IsMatch(name??""))return true;return false;}
 const int GlyphPieceMax=12;
 static bool GlyphPieceStream(string name){foreach(var r in ProfileGlyphPieces)if(r.IsMatch(name??""))return true;return false;}
 /* null: not a glyph piece (the usual rules decide); "": back unchanged; otherwise the blanked piece */
 static string GlyphPieceReply(string name,string text,bool hold){string t=text??"";if(!GlyphPieceStream(name)||t.Length==0||t.Length>GlyphPieceMax||t.Trim().Length==0||EmbedTextPolicy.AuxNoise(t,""))return null;return hold?"":EmbedTextPolicy.HideSpoken(t);}
static bool GlyphPieceSelfTest(){var saved=ProfileGlyphPieces;try{ProfileGlyphPieces=AutoSelectSkipFrom(Json.Deserialize<object>("[\"^Artemis2$\"]"));
  if(GlyphPieceReply("Artemis2","北条氏康",false)!="　　　　"||GlyphPieceReply("Artemis2","兄",false)!="　"||GlyphPieceReply("Artemis2","Ｓ",false)!="　")return false;
  if(GlyphPieceReply("Artemis2","兄",true)!=""||GlyphPieceReply("KiriKiri1","兄",false)!=null||GlyphPieceReply("Artemis2","「お兄が北条氏康ちゃんを欲しがる気持ちは」",false)!=null||GlyphPieceReply("Artemis2"," ",false)!=null)return false;
  ProfileGlyphPieces=new System.Text.RegularExpressions.Regex[0];return GlyphPieceReply("Artemis2","兄",false)==null;}finally{ProfileGlyphPieces=saved;}}
static bool KeepStreamSelfTest(){var saved=ProfileKeepStream;try{ProfileKeepStream=AutoSelectSkipFrom(Json.Deserialize<object>("[\"^Krkr2wcs$\"]"));if(!KeepStream("Krkr2wcs")||KeepStream("KiriKiri1")||KeepStream("Krkr2wcsX"))return false;ProfileKeepStream=new System.Text.RegularExpressions.Regex[0];return !KeepStream("Krkr2wcs");}finally{ProfileKeepStream=saved;}}
 // The RealLive character reader labels every caller identically. Keep
 // automatic selection on the typewriter across backlog, save and reload.
 static volatile uint RealLiveDialogue,RealLiveLearned;
 static bool RealLiveExtra(string name,ThreadParam tp){
  uint site=RealLiveDialogue;
  return site!=0&&name=="RealLive"&&tp.ctx!=site;
 }
 // FVP marks its dialogue only once the reader asks for the places (native/megulithook/FvpBody.h Kind). A stream of that hook chosen
 // before, without a role, says nothing from then on: the marked one takes its place when it first speaks.
 static volatile string BodyStreamSpoke="";
 static bool BodyStreamUnmarked(Candidate c){string body=BodyStreamSpoke;return body!=""&&c.role==0&&body.StartsWith(c.name+":",StringComparison.Ordinal);}
 static void NoteBodyStream(ThreadParam tp){if(ProfileBodyStream=="")return;lock(Gate){Candidate c;if(!Candidates.TryGetValue(tp.Key(),out c)||c.role==0||c.name+":"+c.role==BodyStreamSpoke||!BodyStream(c.name,c.role))return;BodyStreamSpoke=c.name+":"+c.role;}DropSkippedSelection();}
 static bool AutoSelectSkipped(string name){if(BesideBodyMessage(name))return true;foreach(var r in ProfileAutoSelectSkip)if(r.IsMatch(name??""))return true;return false;}
 /* 2026-12-01 制服カノジョ3（制服女友3）, test pack 1201a: the game profile reached HookBridge 0.3 s after the lone-stream shortcut had
    taken the mscorlib String stream (spawned before the reader resolved the game), so its float vectors stayed the dialogue up to the
    title. A list that arrives late applies to the stream already chosen too: an automatic choice it names is left (as when the stream
    goes away) and the next dialogue line chooses again; the reader clears the line that stream gave (core hookStreamLeft). A stream the
    user picked stays. */
 static void DropSkippedSelection(){string left="",code="",reason="autoSelectSkip";lock(Gate){Candidate c;if(Selected==""||ManualPick||!Candidates.TryGetValue(Selected,out c)||(!AutoSelectSkipped(c.name)&&!RealLiveExtra(c.name,c.tp)&&!BodyStreamUnmarked(c)&&!LogStreams.Contains(Selected)))return;if(LogStreams.Contains(Selected))reason="logStream";left=Selected;code=c.code??"";MarkEmbedDirty(Selected);LeaveSelected();EndGdiPages();Selected="";Enabled=false;FromMemory=false;MemorySaved=false;ReceivedText=false;SelectedUnreadableRun=0;SelectedReadableRun=0;FlushFit();SyncGpuRenderers();List();}
  if(reason=="logStream")Diagnostic("leave "+left+": a log console (the profile's logStreamLines)");else Diagnostic("leave "+left+": the profile's autoSelectSkip names it");Emit(new{type="hookStreamLeft",id=left,code=code,to="",reason=reason});Status("文本流已按作品配置撤下，等待台词文本流");ScheduleEmbedSync();}
 // DrainOutput releases OutputGate before its caller resumes. Check every self-test
 // read deterministically instead of relying on a concurrent append to corrupt a snapshot.
 sealed class SelfTestOutput : StringWriter {
  public string Snapshot(){lock(OutputGate){DrainOutput();return ToString();}}
  public override string ToString(){
   if(!Monitor.IsEntered(OutputGate))throw new InvalidOperationException("Self-test read outside the output writer lock");
   return base.ToString();
  }
 }
 static bool LateSkipSelfTest(){string saved=SessionFileFor;SessionFileFor=Path.GetTempFileName();
  var settings=_Luna_Settings;var settingsEx=_Luna_SettingsEx;var useEmbed=_Luna_UseEmbed;var embedCallback=_Luna_EmbedCallback;var history=_Luna_QueryThreadHistory;var insert=_Luna_InsertHookCode;
  _Luna_Settings=(delay,codepage,buffer,hist,pcHooks)=>{};_Luna_SettingsEx=(pid,wait,charset,setCharset,font,display,skip,clear,setSize,size,veh,unitydir)=>{};_Luna_UseEmbed=(t,use)=>{};_Luna_EmbedCallback=(t,text,trans)=>{};_Luna_QueryThreadHistory=(t,latest,callback)=>{};_Luna_InsertHookCode=(pid,c)=>{};
  var outSaved=OutTarget;var cap=new SelfTestOutput();const string S="HMF1@mscorlib:System:String:IndexOf:1:JIT:UNITY",T="EXHMXF2@Unity.TextMeshPro:TMPro:TMP_Text:set_text:1:JIT:UNITY",SN="String:String:String:String:",TN="TMP_Text:TMP_Text:ring:String:String:String:String:String:";
  var a=new ThreadParam{processId=42,addr=0x2a4a98447a0,ctx=0x4773,ctx2=0};var b=new ThreadParam{processId=42,addr=0x2a4ab442700,ctx=0x34eb,ctx2=0};
  Func<string,bool> fail=m=>{Console.Error.WriteLine("FAIL late autoSelectSkip: "+m+" (selected "+Selected+")");return false;};
  try{ApplyProfile(new Dictionary<string,object>());lock(Gate){Candidates.Clear();DialogueRivals.Clear();}Pid=42;Selected="";ManualPick=false;FromMemory=false;Enabled=true;HookTarget.SetSourceLanguage("ja");HookTarget.ExePath=Path.Combine(Path.GetTempPath(),"SEIFUKU3.exe");DrainOutput();OutTarget=cap;
   // The generic callbacks must not select streams or compete with the
   // first paint of a choice while the engine supplies all its text.
   ApplyProfile(new Dictionary<string,object>{{"textTarget","nitroplus"}});
   OnCreate(S,SN,a,false);
   OnOutput(S,SN,a,"「最初の台詞です」");
   if(Selected!="")return fail("the drawing profile discards generic input before selection");
   ApplyProfile(new Dictionary<string,object>{{"textTarget","alicesoft"}});
   OnCreate(S,SN,a,false);
   OnOutput(S,SN,a,"「最初の台詞です」");
   if(Selected!="")return fail("the AliceSoft observer profile discards generic input before selection");
   /* ランス03: the stream remembered from the last launch is the script machine's own copy routine, and a key written back blank named no object */
   ApplyProfile(new Dictionary<string,object>());OnCreate(S,SN,a,true);lock(Gate)Selected=a.Key();
   {bool replacing=ReplacementEnabled,connected=Connected;string answer=null;ThreadParam asked;var callback=_Luna_EmbedCallback;_Luna_EmbedCallback=(t,text,reply)=>answer=reply;
    ReplacementEnabled=true;Connected=true;const string key="「最初の台詞です、長い一行。」";
    OnEmbedAnswer(key,a);if(String.IsNullOrEmpty(answer))return fail("a selected writable stream is written back while no observer owns the text");
    answer=null;ApplyProfile(new Dictionary<string,object>{{"textTarget","alicesoft"}});OnEmbedAnswer(key,a);
    bool wanted;lock(Gate)wanted=WantEmbed(a.Key(),out asked);
    if(answer!=""||wanted)return fail("nothing is written into the script's strings while the AliceSoft observer owns the text");
    /* the same stream while the game loads: read only until the profile is settled and the observer has answered, then written back */
    const string S43="EDNHSN4:-14@1D3D75:game.exe";ApplyProfile(new Dictionary<string,object>());OnCreate(S43,"System43",b,true);lock(Gate)Selected=b.Key();
    Func<Dictionary<string,object>,string> ask=profile=>{ApplyProfile(profile);answer=null;OnEmbedAnswer(key,b);ThreadParam t;bool on;lock(Gate)on=WantEmbed(b.Key(),out t);return (String.IsNullOrEmpty(answer)?"kept":"written")+" "+on;};
    if(ask(new Dictionary<string,object>())!="kept False")return fail("a remembered script string copy is written back before the profile is settled");
    if(ask(new Dictionary<string,object>{{"profileSettled",true},{"scriptStringsWait",true}})!="kept False")return fail("a script string copy is written back before the observer has answered");
    if(ask(new Dictionary<string,object>{{"profileSettled",true}})!="written True")return fail("a script string copy is written back once no observer takes the text");
    /* and read: what the game loads is no line until then */
    Func<Dictionary<string,object>,string,bool> read=(profile,line)=>{ApplyProfile(profile);OnOutput(S43,"System43",b,line);return cap.Snapshot().Contains(line);};
    if(read(new Dictionary<string,object>(),"「まだ読み込み中の文字列です」"))return fail("a script string copy is read as dialogue before the profile is settled");
    if(read(new Dictionary<string,object>{{"profileSettled",true},{"scriptStringsWait",true}},"「観察器の返事を待つ文字列です」"))return fail("a script string copy is read as dialogue before the observer has answered");
    if(!read(new Dictionary<string,object>{{"profileSettled",true}},"「観察器のないゲームの台詞です」"))return fail("a script string copy is read once no observer takes the text");
    foreach(string copyName in new[]{"EMbedUnicornOther","SRPGStudio","debonosu","PyUnicode_Format"}){
     lock(Gate){Selected="";Candidates.Clear();}ApplyProfile(new Dictionary<string,object>());OnCreate("E@"+copyName+":game.exe",copyName,b,true);lock(Gate)Selected=b.Key();
     if(ask(new Dictionary<string,object>())!="kept False")return fail(copyName+" is written back before the profile of this run is made");
     if(ask(new Dictionary<string,object>{{"profileMade",true}})!="written True")return fail(copyName+" is written back once the profile is made, its engine unknown");}
    _Luna_EmbedCallback=callback;ReplacementEnabled=replacing;Connected=connected;lock(Gate){Selected="";Candidates.Clear();}}
   ApplyProfile(new Dictionary<string,object>());
   /* the WARNING screen: one stream so far, the profile not there yet */
   OnCreate(S,SN,a,false);OnOutput(S,SN,a,"0.330.111.51.50.330.331.51.50.10.11.401298E-45");if(Selected!=a.Key())return fail("the lone stream is taken while no list is known");
   /* the game profile arrives */
   ApplyProfile(new Dictionary<string,object>{{"autoSelectSkip",new List<object>{"^String:"}}});if(Selected!="")return fail("the late list leaves the stream it names");
   string left=cap.Snapshot();
   if(!left.Contains("\"type\":\"hookStreamLeft\"")||!left.Contains("\"reason\":\"autoSelectSkip\""))return fail("the reader is told the stream was left");
   OnOutput(S,SN,a,"10.10.11.401298E-4510.070.07");if(Selected!="")return fail("the String stream is not taken again");
   OnCreate(T,TN,b,false);OnOutput(T,TN,b,"「衣装おっけー！　ウエストぴったりでよかった～」");if(Selected!=b.Key())return fail("the TMP dialogue stream is chosen");
   // A long scripted logsp page reaches the conversion stream even when
   // its sprite is left to the game. Skipped calls cannot win on repetition.
   const string conv="MultiByteToWideChar",cv="HSC@0:kernel32.dll:MultiByteToWideChar";
   var log=new ThreadParam{processId=42,addr=0x5100,ctx=0x150,ctx2=0};
   ApplyProfile(new Dictionary<string,object>{{"autoSelectSkip",new List<object>{"^MultiByteToWideChar$"}}});
   OnCreate(cv,conv,log,false);
   LastSelectedLineAt=DateTime.MinValue;
   for(int n=0;n<6;n++){
    OnOutput(cv,conv,log,"「記録された"+(n+1)+"ページ目の文章です。」");
    lock(Gate){DialogueRival hit;if(DialogueRivals.TryGetValue(log.Key(),out hit))hit.at=DateTime.MinValue;}
   }
   if(Selected!=b.Key())return fail("backlog conversion took the dialogue stream after several pages");
   /* a visual novel that waits on its sentence: what the buttons under the pointer say, on a stream of their own, is no story */
   const string tipCode="HVXN-24@19C120:game.exe";var tips=new ThreadParam{processId=42,addr=0x5180,ctx=0x160,ctx2=0};
   ApplyProfile(new Dictionary<string,object>());OnCreate(tipCode,"Artemis",tips,false);
   Action<string> tip=t=>{for(int n=0;n<6;n++){OnOutput(tipCode,"Artemis",tips,t+(n+1)+"番目を開きます。");lock(Gate){DialogueRival hit;if(DialogueRivals.TryGetValue(tips.Key(),out hit))hit.at=DateTime.MinValue;}}};
   OnOutput(T,TN,b,"「そのため、神の島とも呼ばれている」");UnityLinesInfo("ToMe_UNITYLINE cells\tline\t7\t1\t1280\t720\t24\tffffff\t0\t1\t40,500,24,24,305d;");
   LastSelectedLineAt=DateTime.UtcNow.AddSeconds(-5);UnityLineAt=LastSelectedLineAt.Ticks;tip("設定画面の");
   if(Selected!=b.Key())return fail("hints beside a sentence that stands took the dialogue stream");
   UnityLinesInfo("ToMe_UNITYLINE gone\tline\t7");UnityLinesInfo("ToMe_UNITYLINE cells\tline\t8\t1\t1280\t720\t24\tffffff\t0\t1\t40,500,24,24,305d;");tip("彼女は静かに本の");
   if(Selected!=tips.Key())return fail("the story went on without the selected stream, and the one that tells it is not taken");
   /* the game's backlog, a page at a time on its stream, while the sentence is off the screen with its window */
   foreach(bool known in new[]{true,false}){
    Select(b.Key());lock(Gate){ToldLines.Clear();DialogueRivals.Clear();}
    var entries=new[]{"「はやく片付けてくれないか」","「もう少しだけ待ってほしい」","彼女は窓の外を眺めている。","「夕飯は何がいいと思うの？」","「なんでもいいよ、本当に」","返事はどこか上の空だった。"};
    if(known)foreach(string one in entries)OnOutput(T,TN,b,one);else OnOutput(T,TN,b,"「ロードした場面の続きです」");
    UnityLinesInfo("ToMe_UNITYLINE gone\tline\t8");LastSelectedLineAt=DateTime.UtcNow.AddSeconds(-5);
    foreach(int top in new[]{3,2,1,0,1,2,3}){OnOutput(tipCode,"Artemis",tips,entries[top]+entries[top+1]+entries[top+2]);lock(Gate){DialogueRival hit;if(DialogueRivals.TryGetValue(tips.Key(),out hit))hit.at=DateTime.MinValue;}}
    if(Selected!=b.Key())return fail("the pages of the backlog took the dialogue stream"+(known?"":" after a save was loaded"));
   }
   foreach(string one in new[]{"夜が明けても雨は降りつづいた。","「傘を持っていったほうがいい」","彼は黙ってうなずいて外へ出た。"}){OnOutput(tipCode,"Artemis",tips,one);lock(Gate){DialogueRival hit;if(DialogueRivals.TryGetValue(tips.Key(),out hit))hit.at=DateTime.MinValue;}}
   if(Selected!=tips.Key())return fail("the story goes on beside the closed backlog, and the stream that tells it is not taken");
   UnityLinesInfo("ToMe_UNITYLINE off");ApplyProfile(new Dictionary<string,object>{{"autoSelectSkip",new List<object>{"^Artemis$"}}});Select(b.Key());
   /* the stream remembered from the last launch comes back, unless the list names it */
   foreach(string list in new[]{"^String:","^TMP_Text:"}){
    ApplyProfile(new Dictionary<string,object>{{"autoSelectSkip",new List<object>{list}}});lock(Gate){Selected="";ManualPick=false;}
    Resume=new Dictionary<string,object>{{"code",T},{"addr",b.addr.ToString("x")},{"ctx",b.ctx.ToString("x")},{"ctx2","0"},{"name",TN}};OnInsert(42,b.addr,T);
    if(Selected!=(list=="^String:"?b.Key():""))return fail("the remembered stream, list "+list);}
   /* a stream the user picked stays whatever the list says */
   ManualPick=true;Select(a.Key());ApplyProfile(new Dictionary<string,object>{{"autoSelectSkip",new List<object>{"^String:"}}});if(Selected!=a.Key())return fail("a manual pick stays");
   const string rl="HA14:-14@15B00:RealLive.exe";
   var page=new ThreadParam{processId=42,addr=0x415b00,ctx=0xc2977,ctx2=33};
   var body=new ThreadParam{processId=42,addr=0x415b00,ctx=0x9a595,ctx2=44};
   OnCreate(rl,"RealLive",page,false);
   OnCreate(rl,"RealLive",body,false);
   Select(page.Key());
   var layout=new Dictionary<string,object>{{"realliveDialogue",0x9a595}};
   ApplyProfile(layout);
   if(Selected!=page.Key())return fail("a manually chosen RealLive page stays");
   ManualPick=false;ApplyProfile(layout);
   if(Selected!="")return fail("a previous automatic RealLive redraw is released");
   OnOutput(rl,"RealLive",page,"「前のページです！」");
   if(Selected!="")return fail("backlog or restored page cannot become the live sentence");
   OnOutput(rl,"RealLive",body,"「今日もよろしくお願いします！」");
   if(Selected!=body.Key())return fail("the RealLive dialogue remains selectable");
   // FVP: the stream chosen before its dialogue was marked gives way to the marked one; names and menus never take over.
   const string fv="HS4@32D30:World.exe";
   var before=new ThreadParam{processId=42,addr=0x432d30,ctx=0x4381a0,ctx2=0};
   var said=new ThreadParam{processId=42,addr=0x432d30,ctx=0x4381a0,ctx2=1};
   var other=new ThreadParam{processId=42,addr=0x432d30,ctx=0x4381a0,ctx2=3};
   ApplyProfile(new Dictionary<string,object>());Selected="";
   OnCreate(fv,"EmbedFVP",before,true);OnOutput(fv,"EmbedFVP",before,"「おはようございます、先輩」");
   if(Selected!=before.Key())return fail("an unmarked FVP stream is chosen by its text");
   ApplyProfile(new Dictionary<string,object>{{"bodyStream","EmbedFVP:1"}});
   OnCreate(fv,"EmbedFVP",other,true);OnOutput(fv,"EmbedFVP",other,"設定の変更を保存しますか？");
   if(Selected!=before.Key())return fail("text beside the dialogue does not take the stream");
   OnCreate(fv,"EmbedFVP",said,true);OnOutput(fv,"EmbedFVP",said,"夜。");
   if(Selected!=said.Key())return fail("the marked FVP dialogue takes over from its first line");
   ApplyProfile(layout);Selected=body.Key();
   // The emulator's read-only side stream has a split, not an embed flag.
   const string guest="HQXN2@817E7DA8:JIT:YUZU";
   var actor=new ThreadParam{processId=42,addr=0x5200,ctx2=0x4E414D45};
   OnCreate(guest,"Yuzu",actor,false);
   OnOutput(guest,"Yuzu",actor,"葵");
   string names=cap.Snapshot();
   if(Candidates[actor.Key()].role!=2||Candidates[actor.Key()].embed||Selected!=body.Key()||
      !names.Contains("\"type\":\"hookName\",\"text\":\"葵\""))return fail("a side name is metadata and cannot win dialogue selection");
    /* Fate/stay night REMASTERED, started a second time (2027-01-02): the first and only stream so far was the game's printf call with the name of our own event */
    const string printf="HQ-24@0:user32.dll:wvsprintfW",convert="HQ-4C@0:kernel32.dll:WideCharToMultiByte",opening="それは、稲妻のような切っ先だった。";
    var print=new ThreadParam{processId=42,addr=0x91f7000,ctx=0x46fec};var story=new ThreadParam{processId=42,addr=0x90e2670,ctx=0x2b786d};
    ApplyProfile(new Dictionary<string,object>());lock(Gate){Candidates.Clear();DialogueRivals.Clear();Selected="";ManualPick=false;FromMemory=false;SelectedUnreadableRun=0;SelectedReadableRun=0;}
    OnCreate(printf,"wvsprintfW",print,false);OnOutput(printf,"wvsprintfW",print,"MeguLitHold-%lu");
    if(Selected!="")return fail("a printf template is taken as the dialogue for being alone");
    OnCreate(convert,"WideCharToMultiByte",story,false);OnOutput(convert,"WideCharToMultiByte",story,opening);
    if(Selected!=story.Key())return fail("the first sentence does not choose its stream after a printf template");
    /* selected all the same, it is left at the first sentence, whatever type its hook has */
    lock(Gate)Candidates.Clear();OnCreate(printf,"wvsprintfW",print,false);Select(print.Key());SelectedUnreadableRun=0;SelectedReadableRun=0;
    OnOutput(printf,"wvsprintfW",print,"MeguLitHold-%lu");OnOutput(printf,"wvsprintfW",print,"%s: %d");
    OnCreate(convert,"WideCharToMultiByte",story,false);OnOutput(convert,"WideCharToMultiByte",story,opening);
    if(Selected!=story.Key())return fail("a stream of printf templates keeps the place of the dialogue");
   return true;}
  finally{ApplyProfile(new Dictionary<string,object>());DrainOutput();OutTarget=outSaved;lock(Gate){Candidates.Clear();DialogueRivals.Clear();}Selected="";ManualPick=false;FromMemory=false;Enabled=false;try{File.Delete(SessionFileFor);}catch{}SessionFileFor=saved;_Luna_Settings=settings;_Luna_SettingsEx=settingsEx;_Luna_UseEmbed=useEmbed;_Luna_EmbedCallback=embedCallback;_Luna_QueryThreadHistory=history;_Luna_InsertHookCode=insert;}}
 /* The order recorded from 魔法少女ノ魔女裁判 on 2026-12-03 (test pack combined-1203b): the printer hook is inserted at the title screen, the
    first SetTextValue call of the story comes minutes later. With the Seed's story call site the stream is there, selectable and
    switched on before that call, and the call's question is answered with the line hidden. */
 static bool StoryAnnounceSelfTest(){string saved=SessionFileFor;SessionFileFor=Path.GetTempFileName();
  const string P="EHMXF2@Elringus.Naninovel.Runtime:Naninovel.UI:RevealableText:SetTextValue:1:JIT:UNITY",FIRST="――ここは牢獄だ。";
  var settings=_Luna_Settings;var settingsEx=_Luna_SettingsEx;var useEmbed=_Luna_UseEmbed;var embedCallback=_Luna_EmbedCallback;var history=_Luna_QueryThreadHistory;var insert=_Luna_InsertHookCode;Action<Action> dispatch=EmbedSyncDispatch;
  var on=new List<string>();var answers=new Dictionary<string,string>();var outSaved=OutTarget;var cap=new SelfTestOutput();
  uint pid=Pid,story=NaninovelStorySite,redraw=NaninovelRedrawSite;bool conn=Connected,en=Enabled,rep=ReplacementEnabled,chinese=HookTarget.ChineseText;
  var tp=new ThreadParam{processId=42,addr=0x7ffba0807510,ctx=0x49d036,ctx2=0};
  Func<string,bool> fail=m=>{Console.Error.WriteLine("FAIL naninovel story stream announced at its hook: "+m+" (selected "+Selected+")");return false;};
  try{_Luna_Settings=(delay,codepage,buffer,hist,pcHooks)=>{};_Luna_SettingsEx=(p,wait,charset,setCharset,font,display,skip,clear,setSize,size,veh,unitydir)=>{};_Luna_QueryThreadHistory=(t,latest,callback)=>{};_Luna_InsertHookCode=(p,c)=>{};
   _Luna_UseEmbed=(t,use)=>{lock(on){on.Add(t.Key()+(use?"+":"-"));}};_Luna_EmbedCallback=(t,text,trans)=>{lock(answers){answers[text]=trans;}};
   ApplyProfile(new Dictionary<string,object>());lock(Gate){Candidates.Clear();DialogueRivals.Clear();NaninovelPrinterAddress=0;NaninovelStorySite=0;NaninovelRedrawSite=0;}
   Pid=42;Selected="";ManualPick=false;FromMemory=false;Connected=true;Enabled=true;ReplacementEnabled=true;HookTarget.ChineseText=false;HookTarget.SetSourceLanguage("ja");HookTarget.ExePath=Path.Combine(Path.GetTempPath(),"manosaba.exe");DrainOutput();OutTarget=cap;
   /* without a story call site nothing is announced: the stream comes with its first text, as always */
   OnInsert(42,tp.addr,P);lock(Gate){if(Candidates.Count!=0)return fail("no call site, yet a stream was announced");}
   /* the version Seed's call sites arrive (ConfigureNaninovelPrinter sets them once the assembly hash matches) */
   lock(Gate){NaninovelStorySite=0x49d036;NaninovelRedrawSite=0x49cd2b;}AnnounceNaninovelStory();FlushEmbedSync();
   string announcement=cap.Snapshot();
   Candidate announced;lock(Gate){if(!Candidates.TryGetValue(tp.Key(),out announced)||!announced.embed)return fail("the story stream is there before its first line");}
   if(announced.name!="Naninovel:RevealableText.SetTextValue"||announced.code!=P)return fail("it carries the printer's name and code");
   if(!announcement.Contains(tp.Key()))return fail("the reader is told about it");
   if(Selected!=tp.Key())return fail("it is selected before its first line");
   if(!announcement.Contains("\"type\":\"hookMemory\"")||!announcement.Contains("\"origin\":\"seed\""))return fail("the reader is told the stream is known in advance, from the Seed");
   /* hiding is on: the hook is told before any text */
   lock(on){if(!on.Contains(tp.Key()+"+"))return fail("the stream is switched on in the game before its first line");}
   /* the first SetTextValue call of the story asks; the answer hides the line */
   OnEmbedAnswer(FIRST,tp);string reply;lock(answers){if(!answers.TryGetValue(FIRST,out reply))return fail("the first line's question is answered");}
   /* the printer's line keeps its text for the reveal and is drawn at size 0 */
   if(reply!="<size=0>"+FIRST+"</size>")return fail("the first line is written back hidden, got \""+reply+"\"");
   /* then the hook reports the stream and the line: the same stream, still selected */
   OnCreate(P,"RevealableText:SetTextValue",tp,true);Candidate after;lock(Gate){if(!Candidates.TryGetValue(tp.Key(),out after)||!Object.ReferenceEquals(after,announced))return fail("the hook's own report keeps the announced stream");}
   OnOutput(P,"RevealableText:SetTextValue",tp,FIRST+"\n");if(Selected!=tp.Key())return fail("it stays selected");
   /* a second report (the hook inserted again) is an ordinary one */
   OnCreate(P,"RevealableText:SetTextValue",tp,true);lock(Gate){if(Object.ReferenceEquals(Candidates[tp.Key()],announced))return fail("only the first report is taken for the announced stream");}
   return true;}
  finally{EmbedSyncDispatch=dispatch;FlushEmbedSync();ApplyProfile(new Dictionary<string,object>());DrainOutput();OutTarget=outSaved;lock(Gate){Candidates.Clear();DialogueRivals.Clear();NaninovelPrinterAddress=0;NaninovelStorySite=story;NaninovelRedrawSite=redraw;MemoAnswers.Clear();MemoState="";}Selected="";ManualPick=false;FromMemory=false;Pid=pid;Connected=conn;Enabled=en;ReplacementEnabled=rep;HookTarget.ChineseText=chinese;try{File.Delete(SessionFileFor);}catch{}SessionFileFor=saved;_Luna_Settings=settings;_Luna_SettingsEx=settingsEx;_Luna_UseEmbed=useEmbed;_Luna_EmbedCallback=embedCallback;_Luna_QueryThreadHistory=history;_Luna_InsertHookCode=insert;}}
 static bool SoleCandidatePick(string name){return !System.Text.RegularExpressions.Regex.IsMatch(name??"","name|speaker",System.Text.RegularExpressions.RegexOptions.IgnoreCase)&&!AutoSelectSkipped(name);}
 static bool SoleCandidateSelfTest(){var saved=ProfileAutoSelectSkip;try{ProfileAutoSelectSkip=AutoSelectSkipFrom(null);if(!SoleCandidatePick("String:String:String:String:")||SoleCandidatePick("NameBox"))return false;ProfileAutoSelectSkip=AutoSelectSkipFrom(Json.Deserialize<object>("[\"^String:\"]"));return !SoleCandidatePick("String:String:String:String:")&&SoleCandidatePick("TMP_Text:TMP_Text:ring:String:String:String:String:String:");}finally{ProfileAutoSelectSkip=saved;}}
 static System.Text.RegularExpressions.Regex[] AutoSelectSkipFrom(object v){var list=new List<System.Text.RegularExpressions.Regex>();var items=v as System.Collections.IEnumerable;if(items==null||v is string)return list.ToArray();foreach(var o in items){var s=o as string;if(String.IsNullOrEmpty(s)||s.Length>100||list.Count>=16)continue;try{list.Add(new System.Text.RegularExpressions.Regex(s,System.Text.RegularExpressions.RegexOptions.None,TimeSpan.FromMilliseconds(50)));}catch(Exception e){Diagnostic("profile autoSelectSkip ignored "+s+": "+e.Message);}}return list.ToArray();}
 static volatile bool SadisticTrialLayout;
 // This caller redraws the entire NVL page while the player is idle. Repeated output
 // from it must not replace the real scenario thread when that thread goes quiet.
 static bool SadisticPageRedraw(string name,ThreadParam tp){return SadisticTrialLayout&&name=="NNNhook"&&tp.ctx==0xd838a&&tp.ctx2==0;}
 /* 2026-11-27 (アイキス3 sexy, NeXAS: options drawn in the dialogue font after the line were blanked) profile hide.glyphAfterLine: the font DLL stops hiding glyphs that come after the whole line was drawn (GlyphMatch.h AfterLineNew); false = the kernel rule */
 static bool ProfileGlyphAfterLine=false;
 /* 2026-12-15 hide.rawBlank (native/megulithook/MeguLitBlankMerge.h): the selected stream's hidden answer asks the hook to put it back into the
    engine's string as read before the hook's filter, so codes the filter took out stay; false = the kernel: the filtered line goes back blank */
 static bool ProfileRawBlank=false;
 const char RawBlankMarker='\uE0FF';
 /* 2026-12-16 (どすこい！女雪相撲 体験版, Liar-soft CodeX: the engine keeps every glyph it has rasterised, so the per-line glyph hide left
    glyphs first drawn before it visible for good) profile hide.glyphFontBlank (the dialogue font's pixel size): while replacement is on, the font
    DLL serves every glyph of that size blank (FONTBLANK, native/fontprobe/FontProbe.cpp), so the engine only ever caches blank dialogue glyphs;
    "" = the kernel: only the pushed line is hidden */
 static string ProfileGlyphFontBlank="";
 static string GlyphFontBlankFont(object v){if(!(v is int||v is long||v is double||v is decimal))return "";double px=Convert.ToDouble(v);return px>=6&&px<=200&&px==Math.Floor(px)?((int)px).ToString():"";}
 static string GlyphFontBlankLine(string font,bool replacement){return font!=""&&replacement?"FONTBLANK "+font:"FONTBLANK off";}
 static bool GlyphFontBlankSelfTest(){return GlyphFontBlankFont(24)=="24"&&GlyphFontBlankFont(24L)=="24"&&GlyphFontBlankFont(24.0)=="24"&&GlyphFontBlankFont(24.5)==""&&GlyphFontBlankFont("24")==""&&GlyphFontBlankFont(null)==""&&GlyphFontBlankFont(0)==""&&GlyphFontBlankFont(500)==""&&GlyphFontBlankFont(true)==""&&GlyphFontBlankLine("24",true)=="FONTBLANK 24"&&GlyphFontBlankLine("24",false)=="FONTBLANK off"&&GlyphFontBlankLine("",true)=="FONTBLANK off";}
 static string RawBlankReply(string reply,bool printer,bool veil,bool marks){return ProfileRawBlank&&reply.Length>0&&!printer&&!veil&&!marks?RawBlankMarker+reply:reply;}
 static bool RawBlankSelfTest(){bool was=ProfileRawBlank;try{ProfileRawBlank=false;if(RawBlankReply("　　",false,false,false)!="　　")return false;ProfileRawBlank=true;if(RawBlankReply("　　",false,false,false)!="\uE0FF　　"||RawBlankReply("",false,false,false)!=""||RawBlankReply("　",true,false,false)!="　"||RawBlankReply("　",false,true,false)!="　"||RawBlankReply("・",false,false,true)!="・")return false;/* the marked answer goes through the code-page guard: kept when the answer is writable, refused when not, unmarked when it is the line itself */const string sjis="HS932#0@0:game.exe";if(SafeReply(sjis,"あいう",RawBlankReply("　　　",false,false,false),"self-test")!="\uE0FF　　　"||SafeReply(sjis,"あいう",RawBlankReply("这这这",false,false,false),"self-test")!=""||SafeReply(sjis,"あいう",RawBlankReply("あいう",false,false,false),"self-test")!="あいう")return false;return true;}finally{ProfileRawBlank=was;}}
/* 2026-11-29 name plates, per engine (群友: 「人名也会被隐藏」; owner: 分引擎): an engine whose hook text starts with the speaker in brackets
   (Ciel: 【隼人】「…」) declares the pair in its profile (hide.nameChannel 'inline', hide.nameBrackets; core bridgeProfile nameBrackets).
   The GDI hide of the hook DLL then leaves that name out of the text it hides (native/megulithook/MeguLitGdiHide.h Brackets), so the
   game's name plate keeps it. Handed over once per game in Local\MeguLitNameSpan-<pid> {magic 'MGNB', version 1, open, close}; the
   profile can come before the game's pid is known: written once it is. No declaration: open 0, the DLL's path is unchanged. */
static string ProfileNameBrackets="";static System.IO.MemoryMappedFiles.MemoryMappedFile NameSpanMap;
static void SetNameBrackets(string pair){pair=pair!=null&&pair.Length==2?pair:"";bool changed=pair!=ProfileNameBrackets;ProfileNameBrackets=pair;if(changed)Diagnostic("profile nameBrackets "+(pair==""?"off":pair));SyncNameSpan();}
static void SyncNameSpan(){if(Pid==0)return;try{if(NameSpanMap==null){/* also without brackets: a bridge started again clears what an earlier one declared to a DLL that keeps its view */NameSpanMap=System.IO.MemoryMappedFiles.MemoryMappedFile.CreateOrOpen("Local\\MeguLitNameSpan-"+Pid,12);}
 using(var v=NameSpanMap.CreateViewAccessor(0,12)){v.Write(8,ProfileNameBrackets==""?'\0':ProfileNameBrackets[0]);v.Write(10,ProfileNameBrackets==""?'\0':ProfileNameBrackets[1]);v.Write(4,1u);v.Write(0,0x424E474Du);}}catch(Exception e){Diagnostic("name span map "+e.Message);}}
 static bool GpuDrawProbe=true;
 static void ApplyProfile(Dictionary<string,object> d){object av;
  uint liveSite;
  RealLiveDialogue=d!=null&&d.TryGetValue("realliveDialogue",out av)&&UInt32.TryParse(Convert.ToString(av),out liveSite)?liveSite:0;
  ProfileKeepGameDialogue=d!=null&&d.TryGetValue("keepGameDialogue",out av)&&true.Equals(av);
  ProfileNscripterBody=d!=null&&d.TryGetValue("nscripterBody",out av)&&true.Equals(av);
  BodyStreamSpoke="";ProfileBodyStream=d!=null&&d.TryGetValue("bodyStream",out av)&&av is string&&((string)av).Length<=40?(string)av:"";
  if(RealLiveDialogue==0&&BodyStream("RealLive",0))RealLiveDialogue=RealLiveLearned;
  {bool body=ProfileYurisBody,plane=ProfileCs2Plane;
   ProfileYurisBody=d!=null&&d.TryGetValue("yurisBody",out av)&&true.Equals(av);
   ProfileCs2Plane=d!=null&&d.TryGetValue("cs2Plane",out av)&&true.Equals(av);
   if(body!=ProfileYurisBody||plane!=ProfileCs2Plane)FlushFit();}
  ApplyGuestProfile(d);
  ProfileBgiQuoteSpans=d!=null&&d.TryGetValue("bgiQuoteSpans",out av)&&true.Equals(av);
  {bool body=d!=null&&d.TryGetValue("engineBody",out av)&&true.Equals(av);bool typed=d!=null&&d.TryGetValue("typedStream",out av)&&true.Equals(av);if(body!=ProfileEngineBody||typed!=ProfileTypedStream){ProfileEngineBody=body;ProfileTypedStream=typed;FlushFit();}}
  {var hides=new List<string>();var list=d!=null&&d.TryGetValue("unityPluginHides",out av)?av as System.Collections.IList:null;if(list!=null)foreach(object f in list){string n=Convert.ToString(f);if(n=="ngui"&&!hides.Contains(n))hides.Add(n);}ProfileUnityPluginHides=hides.ToArray();}
  ProfileArtemisIet=d!=null&&d.TryGetValue("artemisIetPages",out av)&&true.Equals(av);
  string ietPath=ProfileArtemisIet&&d.TryGetValue("artemisIndex",out av)?Convert.ToString(av):"";
  string originalPath=ietPath!=""&&d.TryGetValue("artemisOriginalIndex",out av)?Convert.ToString(av):"";
  if(ietPath!=ArtemisIndexPath||originalPath!=ArtemisOriginalPath){
   ArtemisIetPages next=null;
   if(ietPath!=""&&originalPath!=""){
    var parser=new JavaScriptSerializer{MaxJsonLength=Int32.MaxValue};
    var runtime=parser.Deserialize<ArtemisIetPages.Index>(File.ReadAllText(ietPath));
    var original=parser.Deserialize<ArtemisIetPages.Index>(File.ReadAllText(originalPath));
    next=new ArtemisIetPages(runtime,original.lines);
   }
   lock(Gate){ArtemisPages=next;ArtemisIndexPath=ietPath;ArtemisOriginalPath=originalPath;MarkAllEmbedDirty();}
   ScheduleEmbedSync();
  }
  GpuDrawProbe=!(d!=null&&d.TryGetValue("gpuDrawProbe",out av)&&false.Equals(av));
  {bool was=ProfileHistoryAfterLive;ProfileHistoryAfterLive=!(d!=null&&d.TryGetValue("historyAfterLive",out av)&&false.Equals(av));if(was!=ProfileHistoryAfterLive)Diagnostic("profile historyAfterLive "+ProfileHistoryAfterLive);}
  {var cues=d!=null&&d.TryGetValue("movieCues",out av)?MovieCuesFrom(av):new string[0];if(String.Join(",",cues)!=String.Join(",",ProfileMovieCues))Diagnostic("profile movieCues "+cues.Length);ProfileMovieCues=cues;}
  {bool was=ProfileEngineAlone;ProfileEngineAlone=d!=null&&d.TryGetValue("engineAlone",out av)&&true.Equals(av);if(was!=ProfileEngineAlone)Diagnostic("profile engineAlone "+ProfileEngineAlone);}
  {bool was=ProfileEngineOnly;ProfileEngineOnly=d!=null&&d.TryGetValue("engineOnly",out av)&&true.Equals(av);if(was!=ProfileEngineOnly)Diagnostic("profile engineOnly "+ProfileEngineOnly);}
  {bool was=ProfileEngineResync;ProfileEngineResync=d!=null&&d.TryGetValue("engineResync",out av)&&true.Equals(av);if(was!=ProfileEngineResync)Diagnostic("profile engineResync "+ProfileEngineResync);}
  {bool was=ProfileNumberedOptions;ProfileNumberedOptions=d!=null&&d.TryGetValue("numberedOptions",out av)&&true.Equals(av);if(was!=ProfileNumberedOptions)Diagnostic("profile numberedOptions "+ProfileNumberedOptions);}
  {bool was=ProfileLabelRecheck;ProfileLabelRecheck=d!=null&&d.TryGetValue("labelRecheck",out av)&&true.Equals(av);if(was!=ProfileLabelRecheck)Diagnostic("profile labelRecheck "+ProfileLabelRecheck);}
  {bool was=ProfileKrkrAnyPackage;ProfileKrkrAnyPackage=d!=null&&d.TryGetValue("krkrAnyPackage",out av)&&true.Equals(av);if(was!=ProfileKrkrAnyPackage)Diagnostic("profile krkrAnyPackage "+ProfileKrkrAnyPackage);}
  {bool was=ProfileKrkrStdcall;ProfileKrkrStdcall=d!=null&&d.TryGetValue("krkrStdcall",out av)&&true.Equals(av);if(was!=ProfileKrkrStdcall)Diagnostic("profile krkrStdcall "+ProfileKrkrStdcall);}
  {bool was=ProfileRgssLines;ProfileRgssLines=d!=null&&d.TryGetValue("rgssLines",out av)&&true.Equals(av);if(was!=ProfileRgssLines)Diagnostic("profile rgssLines "+ProfileRgssLines);if(RgssReady)RgssText();}
  {bool was=ProfileConvertedGpu;ProfileConvertedGpu=d!=null&&d.TryGetValue("gpuByConvertedText",out av)&&true.Equals(av);if(was!=ProfileConvertedGpu)Diagnostic("profile gpuByConvertedText "+ProfileConvertedGpu);}
  {bool was=ProfileRetrial;ProfileRetrial=d!=null&&d.TryGetValue("engineRetrial",out av)&&true.Equals(av);if(was!=ProfileRetrial)Diagnostic("profile engineRetrial "+ProfileRetrial);}
  {bool was=ProfileOpenLine;ProfileOpenLine=d!=null&&d.TryGetValue("engineOpenLine",out av)&&true.Equals(av);if(was!=ProfileOpenLine)Diagnostic("profile engineOpenLine "+ProfileOpenLine);}
  {bool was=ProfileScriptWindow;ProfileScriptWindow=d!=null&&d.TryGetValue("scriptWindow",out av)&&true.Equals(av);if(was!=ProfileScriptWindow)Diagnostic("profile scriptWindow "+ProfileScriptWindow);}
  /* #window gone in the run (advice turned off, the exe hash met a seed): a stop the plugin said before is not the script's any more; kept, it held the stream choice and every write-back for the rest of the run */
  if(!ProfileScriptWindow&&EngineScriptStopped){EngineScriptStopped=false;Diagnostic("script stop dropped: the profile no longer asks for #window");}
  bool settledBefore=ProfileSettled,madeBefore=ProfileMade;ProfileMade=d!=null&&d.TryGetValue("profileMade",out av)&&true.Equals(av);
  {bool was=ProfileSettled;lock(KrkrWait)ProfileSettled=d!=null&&d.TryGetValue("profileSettled",out av)&&true.Equals(av);if(was!=ProfileSettled)Diagnostic("profile settled "+ProfileSettled);if(ProfileSettled)KrkrSettled();}
  {bool was=ProfileGlyphTrial;ProfileGlyphTrial=!(d!=null&&d.TryGetValue("glyphTrial",out av)&&false.Equals(av));if(was!=ProfileGlyphTrial)Diagnostic("profile glyphTrial "+ProfileGlyphTrial);}
  string target=d!=null&&d.TryGetValue("textTarget",out av)?Convert.ToString(av):"";
  NitroplusDrawTarget=target=="nitroplus"||target=="alicesoft";
  bool rendererOnly=target=="unityTmp";
  bool scriptStrings=target=="alicesoft";
  bool stringsWait=d!=null&&d.TryGetValue("scriptStringsWait",out av)&&true.Equals(av);
  if(rendererOnly!=SeparateTmpTarget||scriptStrings!=ScriptStringsOnly||stringsWait!=ScriptStringsWait||settledBefore!=ProfileSettled||madeBefore!=ProfileMade){
   lock(Gate){SeparateTmpTarget=rendererOnly;ScriptStringsOnly=scriptStrings;ScriptStringsWait=stringsWait;MarkAllEmbedDirty();}
   SyncEmbedGeneration();ScheduleEmbedSync();
  }
  ProfileStripCodes=d!=null&&d.TryGetValue("stripCodes",out av)?AutoSelectSkipFrom(av):new System.Text.RegularExpressions.Regex[0];{bool was=ProfileRawBlank;ProfileRawBlank=d!=null&&d.TryGetValue("rawBlank",out av)&&av is bool&&(bool)av;if(was!=ProfileRawBlank)Diagnostic("profile rawBlank "+ProfileRawBlank);}{string was=ProfileGlyphFontBlank;object fv;ProfileGlyphFontBlank=d!=null&&d.TryGetValue("glyphFontBlank",out fv)?GlyphFontBlankFont(fv):"";if(was!=ProfileGlyphFontBlank)Diagnostic("profile glyphFontBlank "+(ProfileGlyphFontBlank==""?"off":ProfileGlyphFontBlank));}{bool was=ProfileGlyphAfterLine;ProfileGlyphAfterLine=d!=null&&d.TryGetValue("glyphAfterLine",out av)&&av is bool&&(bool)av;if(was!=ProfileGlyphAfterLine){GlyphSend(ProfileGlyphAfterLine?"AFTERLINE on":"AFTERLINE off");Diagnostic("profile glyphAfterLine "+ProfileGlyphAfterLine);}}{bool was=ProfileFirstGlyphSiblings;ProfileFirstGlyphSiblings=d!=null&&d.TryGetValue("firstGlyphSiblings",out av)&&av is bool&&(bool)av;if(was!=ProfileFirstGlyphSiblings)Diagnostic("profile firstGlyphSiblings "+ProfileFirstGlyphSiblings);}{bool was=ProfileFirstSentence;ProfileFirstSentence=d!=null&&d.TryGetValue("firstSentence",out av)&&av is bool&&(bool)av;if(was!=ProfileFirstSentence)Diagnostic("profile firstSentence "+ProfileFirstSentence);}SadisticTrialLayout=d!=null&&d.TryGetValue("sadisticTrialLayout",out av)&&av is bool&&(bool)av;ProfileArtemisQuoteSpans=d!=null&&d.TryGetValue("artemisQuoteSpans",out av)&&av is bool&&(bool)av;ProfileAutoSelectSkip=d!=null&&d.TryGetValue("autoSelectSkip",out av)?AutoSelectSkipFrom(av):new System.Text.RegularExpressions.Regex[0];DropSkippedSelection();ProfileLogLines=d!=null&&d.TryGetValue("logStreamLines",out av)?AutoSelectSkipFrom(av):new System.Text.RegularExpressions.Regex[0];if(ProfileLogLines.Length>0)Diagnostic("profile logStreamLines "+ProfileLogLines.Length);ProfileKeepStream=d!=null&&d.TryGetValue("keepStream",out av)?AutoSelectSkipFrom(av):new System.Text.RegularExpressions.Regex[0];ProfileGlyphPieces=d!=null&&d.TryGetValue("embedGlyphPieces",out av)?AutoSelectSkipFrom(av):new System.Text.RegularExpressions.Regex[0];if(ProfileGlyphPieces.Length>0)Diagnostic("profile embedGlyphPieces "+ProfileGlyphPieces.Length);ProfileSkipHidden=d!=null&&d.TryGetValue("skipHidden",out av)?AutoSelectSkipFrom(av):new System.Text.RegularExpressions.Regex[0];if(ProfileSkipHidden.Length>0)Diagnostic("profile skipHidden "+ProfileSkipHidden.Length);if(ProfileAutoSelectSkip.Length>0)Diagnostic("profile autoSelectSkip "+ProfileAutoSelectSkip.Length);object t;var e=d!=null&&d.TryGetValue("engineTrial",out t)?t as Dictionary<string,object>:null;int trial=-1,un=2,ms=EngineBatchMs;bool aside=true;
  if(e!=null){object v;if(e.TryGetValue("enabled",out v)&&v is bool)trial=(bool)v?1:0;if(e.TryGetValue("unconfirmedLines",out v)&&v is int&&(int)v>=1&&(int)v<=10)un=(int)v;
   if(e.TryGetValue("clickMs",out v)&&v is int&&(int)v>=100&&(int)v<=10000)ms=(int)v;if(e.TryGetValue("skipAside",out v)&&v is bool)aside=(bool)v;}
  var sites=new HashSet<string>();
  if(d!=null&&d.TryGetValue("naninovelMenuSites",out av)&&av is System.Collections.IEnumerable)
   foreach(object item in (System.Collections.IEnumerable)av)if(item is string)sites.Add((string)item);
  NaninovelMenuSites=sites;CatalogConfig(d);
  ConfigureNaninovelPrinter(d);
  var uiCodes=ReadNaninovelUiCodes(d!=null&&d.TryGetValue("naninovelUi",out av)?av:null);
  AddNaninovelParagraphLoads(uiCodes,d);
  NaninovelUiCodes=uiCodes;
  InsertNaninovelUiHooks();
  SetGpuOption(ref GpuIndexRead,"indexRead",d!=null&&d.TryGetValue("gpuIndexRead",out av)&&true.Equals(av));
  SetGpuOption(ref GpuDrawBatches,"drawBatches",d!=null&&d.TryGetValue("gpuDrawBatches",out av)&&true.Equals(av));
  ProfileTwoDotLine=d!=null&&d.TryGetValue("twoDotLine",out av)&&true.Equals(av);
  ProfileBoxLineWave=d!=null&&d.TryGetValue("boxLineWave",out av)&&true.Equals(av);
  ProfileBracketRuby=d!=null&&d.TryGetValue("bracketRuby",out av)&&true.Equals(av);
  SetGpuOption(ref GpuRemember,"remember",d!=null&&d.TryGetValue("gpuRemember",out av)&&true.Equals(av));
  SetGpuOption(ref GpuFollowText,"followText",d!=null&&d.TryGetValue("gpuFollowText",out av)&&true.Equals(av));
  SetGpuOption(ref GpuPageAdds,"pageAdds",d!=null&&d.TryGetValue("gpuPageAdds",out av)&&true.Equals(av));
  SetGpuOption(ref GpuTargetMap,"targetMap",d!=null&&d.TryGetValue("gpuTargetMap",out av)&&true.Equals(av));
  SetGpuOption(ref GpuInk,"ink",d!=null&&d.TryGetValue("gpuInk",out av)&&true.Equals(av));
  ProfileGpuHoldKnown=d!=null&&d.TryGetValue("gpuHoldKnown",out av)&&true.Equals(av);SyncGpuHoldKnown();
  ProfileGpuHold=d!=null&&d.TryGetValue("gpuHoldLine",out av)&&true.Equals(av);
  SetGpuBodyRecheck(d!=null&&d.TryGetValue("gpuBodyRecheck",out av)&&av is bool&&(bool)av);
  SetNameBrackets(d!=null&&d.TryGetValue("nameBrackets",out av)?av as string:null);
  ProfileTrial=trial;ProfileUnconfirmed=un;ProfileClickMs=ms;ProfileSkipAside=aside;Diagnostic("profile engineTrial enabled="+(trial<0?"kernel":trial==1?"on":"off")+" unconfirmed="+un+" clickMs="+ms+" skipAside="+(aside?"1":"0"));}
 static void ProfileFromEnv(){string raw=Environment.GetEnvironmentVariable("MEGULIT_PROFILE");if(String.IsNullOrEmpty(raw)||raw.Length>8192)return;try{ApplyProfile(Json.Deserialize<Dictionary<string,object>>(raw));}catch(Exception e){Diagnostic("profile env ignored: "+e.Message);}}
 static void EngineHideProof(string by){EnginePassConfirmed=true;EngineUnconfirmed=0;if(EngineHideProven||EngineTrialFailed&&EngineTrialText==null)return;EngineHideProven=true;EngineTrialFailed=false;EngineRetrials=0;Diagnostic("engine pass-through proven ("+by+"): the game side draws its lines invisible");}
 /* hide.engineRetrial (2027-01-02, 千恋＊万花: the first line of the run was the sample sentence of the settings page, or the first line after a load
    that was still fading in. It was not confirmed in time, every later line was written back blank, TextRender laid out spaces and no line had
    a place any more until the game was closed). TextRender saying that it laid out a blank line proves that the engine side is there and only saw
    what MeguLit wrote: the next line is a trial again, at most three times between two confirmations. */
 static volatile bool ProfileRetrial;static int EngineRetrials;
 static void EngineBlankSeen(string said){if(!ProfileRetrial||!EngineTrialFailed||EngineRetrials>=3||!(said??"").StartsWith("trwhy blank=",StringComparison.Ordinal))return;
  EngineRetrials++;EngineHideProven=false;EngineTrialText=null;EngineUnconfirmed=0;lock(EngineBatch){EngineBatch.Clear();}EngineTrialFailed=false;Diagnostic("engine pass-through: trial again "+EngineRetrials+" (the engine side laid out a blank line)");}
 static bool EngineSameClick(string text,DateTime now){lock(EngineBatch){if(EngineBatch.Count==0)return false;
   /* hide.engineOpenLine (2026-12-23, KiriKiri 2): a message drawn slowly came in three pieces over 1.5 s, the engine side confirms it once,
      at its click wait. The pieces were taken for two lines nobody hid, the proof was taken back and every later line was written back blank:
      nothing to draw back when MeguLit lets go. While the engine side has the line open, what arrives belongs to it. */
   if(ProfileOpenLine&&EngineLineBegins>0&&EngineLineBegins<=3){if(EngineBatch.Count<16&&!EngineBatch.Contains(text))EngineBatch.Add(text);return true;}
   if((now-EngineBatchAt).TotalMilliseconds<ProfileClickMs){if(EngineBatch.Count<16&&!EngineBatch.Contains(text))EngineBatch.Add(text);return true;}
   foreach(string b in EngineBatch)if(text==b||TypewriterStep(b,text))return true;return false;}}
 /* A line opened by the engine side and not ended yet. A name plate is a line of its own that no click wait ends (its begin, then the
    sentence's), so a few begins may stand; more of them say that this engine side does not tell where its lines end, and then they count for nothing. */
 static void EngineLineMark(string line){bool begin=line.StartsWith("ToMe_KRKR begin ",StringComparison.Ordinal);if(!begin){if(line.StartsWith("ToMe_KRKR end ",StringComparison.Ordinal)){EngineLineBegins=0;EngineLineAt="";}return;}
  string at=line.Split(' ')[2];if(at==EngineLineAt)return;EngineLineAt=at;EngineLineBegins++;}
 static void EngineNewClick(string text,DateTime now){lock(EngineBatch){EngineBatch.Clear();EngineBatch.Add(text);EngineBatchAt=now;}EnginePassConfirmed=false;}
 /* 2026-11-21 (owner incr9, 千恋＊万花 22:54:04Z: the trial line was the scene label ■自動車（車内／走行）, which the game never draws, so no
    hidden record could confirm it; the sentence came 0.6 s later as a new click and the trial failed. The fallback wrote every line back
    blank, TextRender laid out spaces, no ToMe_CHARS was sent and the reader had no place: the Japanese was gone for the whole opening).
    A scene label or a name plate is never the line the game side confirms: it passes, starts no trial and is no click of its own. */
 static readonly System.Text.RegularExpressions.Regex EngineNamePlate=new System.Text.RegularExpressions.Regex(@"^\s*【[^】
]{1,16}】\s*$");
 static bool EngineAside(string text){return text.Length>0&&(EngineNamePlate.IsMatch(text)||EmbedTextPolicy.Label(text)&&!SpokenPiece(text));}
 static bool EngineAllOk(string text){text=text??"";DateTime now=DateTime.UtcNow;
  if(ProfileEngineOnly)return true; /* hide.engineOnly: the stream is a string the game goes on using, it is never written back */
  if(ProfileTrial==0)return false; /* this game's diff: no engine pass-through, lines are written back hidden */
  if(ProfileSkipAside&&Volatile.Read(ref EngineHideOn)>0&&!EngineTrialFailed&&EngineAside(text))return true;
  if(EngineHideProven){
   if(Volatile.Read(ref EngineHideOn)>0&&!SkipHeld&&!EngineSameClick(text,now)){
    bool pending;lock(EngineBatch){pending=EngineBatch.Count>0;}
    if(pending&&!EnginePassConfirmed){if(++EngineUnconfirmed>=ProfileUnconfirmed){EngineHideProven=false;EngineTrialFailed=true;EngineTrialText=null;lock(EngineBatch){EngineBatch.Clear();}Diagnostic("engine pass-through off: two lines in a row were not confirmed hidden by the game side; lines are written back hidden");return false;}}
    EngineNewClick(text,now);}
   return true;}
  if(EngineTrialFailed||Volatile.Read(ref EngineHideOn)<=0)return false;
  if(EngineTrialText==null){EngineTrialText=text;EngineNewClick(text,now);Diagnostic("engine pass-through trial line chars="+EngineTrialText.Length);return true;}
  if(EngineSameClick(text,now))return true;
  EngineTrialFailed=true;Diagnostic("engine pass-through off: the trial line was not confirmed hidden by the game side");return false;}
 /* One place where every layer that hides the game's own text gives way (2026-11-19, user: calibrating 千恋＊万花 in hide mode flashed
    for a minute; the screenshots had no game text in the dialogue box). The layers are: write-back (the line is written back hidden),
    the engine side (KiriKiri / Ren'Py draw at opacity 0 while Local\MeguLit<Engine>Hide-<pid> is set), the font layer and the GPU
    layer. The calibration preflight, the reader profile and a disabled cover all end here; the engine events are reset at once and
    not at the hide thread's next 200 ms poll, and the state of every layer is logged in one line. The proof of the engine
    pass-through is kept (the game side has not changed), so "enable" hides again from the next line without a new trial. A line that
    is already on screen stays as it was drawn: one written back hidden or drawn at opacity 0 comes back with the next line, a
    TextRender text layer at once (script.inc trHide). */
 static string LayerState(){bool glyph,gpu,engine=false;lock(GlyphGate){glyph=GlyphSent;}lock(GpuGate){gpu=GpuSent;}lock(EngineHides){foreach(var h in EngineHides.Values)if(h!=null){try{if(h.WaitOne(0))engine=true;}catch{}}}
  return "write-back="+(ReplacementEnabled?"on":"off")+" engine="+(engine?"on":"off")+" glyph="+(glyph?"on":"off")+" gpu="+(gpu?"on":"off");}
 static string LayersGiveWay(string reason){lock(Gate){ReplacementEnabled=false;ReplacementCallback=false;}SyncGpuRenderers();
  lock(EngineHides){foreach(var h in EngineHides.Values)if(h!=null){try{h.Reset();}catch{}}}
  EnginePassConfirmed=true; /* what was passed before is not a miss of the game side */
  GlyphOff();string state=LayerState();Diagnostic("hide layers give way ("+reason+"): "+state);return state;}
 /// <summary>HookBridge --self-test: with every layer on and the engine pass-through proven, giving way leaves no layer on, keeps the proof, counts nothing while away, and the first line after coming back is not a miss.</summary>
 public static bool GiveWaySelfTest(){bool r=ReplacementEnabled,rc=ReplacementCallback,p=EngineHideProven,f=EngineTrialFailed,pc=EnginePassConfirmed,gs,ps;int on=EngineHideOn,un=EngineUnconfirmed;DateTime ba=EngineBatchAt;string tt=EngineTrialText;string[] batch;lock(EngineBatch){batch=EngineBatch.ToArray();}lock(GlyphGate){gs=GlyphSent;}lock(GpuGate){ps=GpuSent;}
  var ev=new System.Threading.EventWaitHandle(true,System.Threading.EventResetMode.ManualReset);try{
   lock(EngineHides){EngineHides["SELFTEST"]=ev;}ReplacementEnabled=true;lock(GlyphGate){GlyphSent=true;}lock(GpuGate){GpuSent=true;}
   EngineHideProven=true;EngineTrialFailed=false;EngineHideOn=1;EngineUnconfirmed=0;lock(EngineBatch){EngineBatch.Clear();}
   if(LayerState()!="write-back=on engine=on glyph=on gpu=on")return false;
   if(!EngineAllOk("一行目。"))return false; /* passed, not confirmed yet */
   if(LayersGiveWay("self-test")!="write-back=off engine=off glyph=off gpu=off"||ReplacementEnabled||ev.WaitOne(0))return false;
   EngineHideKeep(ev,true);if(!ev.WaitOne(0))return false;EngineHideKeep(ev,true);if(!ev.WaitOne(0))return false;EngineHideKeep(ev,false);if(ev.WaitOne(0))return false; /* wanted again before the gate's next sample: the event comes back */
   EngineHideOn=0;if(!EngineAllOk("二行目。")||!EngineAllOk("三行目。")||!EngineAllOk("四行目。"))return false; /* the game draws them itself */
   if(!EngineHideProven||EngineUnconfirmed!=0)return false;
   EngineHideOn=1;EngineBatchAt=DateTime.UtcNow.AddSeconds(-5);if(!EngineAllOk("五行目。")||EngineUnconfirmed!=0||!EngineHideProven)return false; /* back: a fresh line, no miss carried over */
   return true;}catch{return false;}finally{lock(EngineHides){EngineHides.Remove("SELFTEST");}ev.Dispose();ReplacementEnabled=r;ReplacementCallback=rc;EngineHideProven=p;EngineTrialFailed=f;EnginePassConfirmed=pc;EngineHideOn=on;EngineUnconfirmed=un;EngineBatchAt=ba;EngineTrialText=tt;lock(EngineBatch){EngineBatch.Clear();EngineBatch.AddRange(batch);}lock(GlyphGate){GlyphSent=gs;}lock(GpuGate){GpuSent=ps;}}}
 public static bool GlyphAllOk(string text){
  if(GpuWanted())return true;
  if(EngineAllOk(text))return true;
  if(GlyphRests){GlyphAllNote("this game's glyphs are not blanked while its text is calibrated");return false;}
  if(GlyphCached){GlyphAllNote("the engine reuses rasterised glyphs");return false;}
  if(GlyphPassLeaked)return false;
  if(GlyphProven)return true;
  if(GlyphAllFailed||GlyphAllFailedVersion>=0&&(GlyphVersion==0||GlyphAllFailedVersion==GlyphVersion)){GlyphAllNote("this game's glyphs were not blanked");return false;}
  if(!ProfileGlyphTrial){GlyphAllNote("this game's profile says its text is never drawn through Windows glyph calls");return false;}
  if(!GdiFontSeen){GlyphAllNote("no GDI glyphs seen from this game yet");return false;}
  DateTime now=DateTime.UtcNow;
  if(GlyphTrialText==null){GlyphTrialAt=now;GlyphTrialText=text??"";GlyphAllNoted=false;Diagnostic("glyph pass-through trial line chars="+GlyphTrialText.Length);return true;}
  if(text==GlyphTrialText||TypewriterStep(GlyphTrialText,text)||(now-GlyphTrialAt).TotalMilliseconds<400)return true;
  GlyphAllFailed=true;GlyphAllNoted=false;GlyphSave(new Dictionary<string,object>{{"allFailed",GlyphVersion},{"bridge",BridgeBuild()},{"at",now.ToString("o")}});GlyphAllNote("the trial line brought no glyph report");return false;}
 /// <summary>HookBridge --self-test: pass-through only with proof; no GDI glyphs = write-back; one trial line, then write-back; proof turns it on.</summary>
 /// <summary>HookBridge --self-test: no engine hide = no trial; engine hide on = one trial line, its redraw passes, a second line without a confirmation ends it; a confirmation proves it.</summary>
 /// <summary>HookBridge --self-test: hide.engineTrial.* of the game profile reach the engine pass-through; an empty profile is the kernel rule.</summary>
 public static bool ProfileSelfTest(){bool p=EngineHideProven,f=EngineTrialFailed,pc=EnginePassConfirmed,sk=SkipHeld;int on=EngineHideOn,un=EngineUnconfirmed;DateTime ba=EngineBatchAt;string tt=EngineTrialText;
  bool requested=ReplacementRequested;
  try{
   ReplacementEnabled=true;
   ApplyProfile(Json.Deserialize<Dictionary<string,object>>("{\"keepGameDialogue\":true}"));
   if(ReplacementEnabled||!ReplacementRequested||GlyphWanted()||GpuWanted())return false;
   ApplyProfile(new Dictionary<string,object>());
   if(!ReplacementEnabled)return false;
  }finally{ProfileKeepGameDialogue=false;ReplacementRequested=requested;}
  if(!ConvertedGpuSelfTest()){Console.Error.WriteLine("FAIL profile gpuByConvertedText");return false;}
  if(!GpuBodyRecheckSelfTest()){Console.Error.WriteLine("FAIL profile gpuBodyRecheck control pipe");return false;}
  try{SkipHeld=false;Func<string,bool> reset=j=>{ApplyProfile(Json.Deserialize<Dictionary<string,object>>(j));EngineHideProven=false;EngineTrialFailed=false;EngineHideOn=1;EngineTrialText=null;EnginePassConfirmed=false;EngineUnconfirmed=0;lock(EngineBatch){EngineBatch.Clear();}return true;};
   reset("{}");if(EngineAlone(null))return false; /* hide.engineAlone: only on request, only while the engine side hides and its proof stands */
   reset("{\"engineAlone\":true}");if(!EngineAlone(null))return false;EngineHideOn=0;if(EngineAlone(null))return false;EngineHideOn=1;EngineTrialFailed=true;if(EngineAlone(null))return false;
   /* the bridge switches for a game nobody calibrated: off unless the profile says true */
   reset("{}");if(ProfileEngineResync||ProfileLabelRecheck||ProfileKrkrAnyPackage||ProfileKrkrStdcall)return false;
   reset("{\"engineResync\":true,\"labelRecheck\":true,\"krkrAnyPackage\":true,\"krkrStdcall\":true}");if(!ProfileEngineResync||!ProfileLabelRecheck||!ProfileKrkrAnyPackage||!ProfileKrkrStdcall)return false;
   /* the one-time KiriKiri choices wait for a settled profile, and the message that settles it hands the wait over once */
   reset("{\"krkrAnyPackage\":true}");if(ProfileSettled||!KrkrWaitForProfile("32","loader",new string[0])||KrkrTakeWaiting()!=null)return false;
   lock(KrkrWait)ProfileSettled=true;if(KrkrWaitForProfile("32","loader",new string[0]))return false;var handed=KrkrTakeWaiting();if(handed==null||(string)handed[0]!="32"||KrkrTakeWaiting()!=null)return false;
   lock(KrkrWait){ProfileSettled=false;KrkrWaiting=null;}
   reset("{}");if(ProfileTrial!=-1||ProfileUnconfirmed!=2||ProfileClickMs!=EngineBatchMs||!ProfileSkipAside||!EngineAllOk("「一行目。」"))return false;
   reset("{\"engineTrial\":{\"enabled\":false}}");if(EngineAllOk("「一行目。」"))return false;
   reset("{\"rgssLines\":true}");if(!ProfileRgssLines||RgssPiped!=0)return false;reset("{}");if(ProfileRgssLines)return false;
   foreach(string tag in new[]{"RENPY","RGSS"}){string pre="ToMe_"+tag+" ",engine=tag.ToLowerInvariant();Func<string,Dictionary<string,object>> says=l=>Json.Deserialize<Dictionary<string,object>>(Json.Serialize(PageSays(l,tag)));
    var said=says(pre+"who text=アリス");if(said==null||(string)said["type"]!="hookName"||(string)said["text"]!="アリス")return false;
    said=says(pre+"lost what=line");if(said==null||(string)said["type"]!="hookEngineLost"||(string)said["engine"]!=engine||(string)said["what"]!="line")return false;
    said=says("ToMe_DRAWRUN engine="+engine+" ready");if(said==null||(string)said["type"]!="hookEngineDraw"||(string)said["engine"]!=engine)return false;
    if(PageSays(pre+"who text=",tag)!=null||PageSays("ToMe_DRAWRUN engine=bgi ready",tag)!=null)return false;}
   if(PageSays("ToMe_KRKR who text=アリス","KRKR")!=null)return false;
   reset("{\"engineOnly\":true}");EngineHideOn=0;EngineTrialFailed=true;if(!EngineAllOk("「一行目。」")||!EngineAllOk("「二行目。」"))return false;reset("{}");if(ProfileEngineOnly)return false;
   reset("{\"engineTrial\":{\"skipAside\":false}}");if(!EngineAllOk("■自動車（車内／走行）")||EngineTrialText!="■自動車（車内／走行）")return false;
   reset("{\"engineTrial\":{\"unconfirmedLines\":1,\"clickMs\":200}}");if(ProfileUnconfirmed!=1||ProfileClickMs!=200)return false;
   EngineHideProven=true;if(!EngineAllOk("「一行目。」"))return false;EngineBatchAt=DateTime.UtcNow.AddSeconds(-5);if(EngineAllOk("「二行目。」")||!EngineTrialFailed)return false;
   /* one message in three pieces, slower than clickMs: with openLine they are one line until the engine side ends it, without it the proof is lost */
   Func<bool> slow=()=>{EngineHideProven=true;EngineLineBegins=0;bool all=EngineAllOk("「一つ目。");EngineLineMark("ToMe_KRKR begin line=1 same=0");EngineLineMark("ToMe_KRKR begin line=2 same=0");foreach(string piece in new[]{"二つ目。","三つ目。」"}){EngineBatchAt=DateTime.UtcNow.AddSeconds(-5);all&=EngineAllOk(piece);}EngineHideProof("self-test");EngineLineMark("ToMe_KRKR end line=2 same=0");return all&&!EngineTrialFailed;};
   reset("{}");if(slow())return false;reset("{\"engineOpenLine\":true}");if(!slow())return false;
   /* the ended line is judged as before, and an engine side that never ends its lines gains nothing */
   for(int i=0;i<2;i++){EngineBatchAt=DateTime.UtcNow.AddSeconds(-5);if(!EngineAllOk("行"+i+"。"))return false;}EngineBatchAt=DateTime.UtcNow.AddSeconds(-5);if(EngineAllOk("行三。"))return false;
   reset("{\"engineOpenLine\":true}");EngineHideProven=true;bool passed=true;for(int i=0;i<9;i++){EngineBatchAt=DateTime.UtcNow.AddSeconds(-5);passed=EngineAllOk("行"+i+"。");EngineLineMark("ToMe_KRKR begin line="+i+" ");}if(passed)return false;EngineLineBegins=0;
   Func<string,bool> missed=j=>{reset(j);EngineRetrials=0;EngineAllOk("見本の文。");EngineBatchAt=DateTime.UtcNow.AddSeconds(-5);return !EngineAllOk("一行目。")&&EngineTrialFailed;};
   if(!missed("{}"))return false;EngineBlankSeen("trwhy blank=1 sent=0");if(EngineAllOk("二行目。"))return false; /* the kernel: one miss ends it for the run */
   if(!missed("{\"engineRetrial\":true}"))return false;EngineBlankSeen("trwhy unshown=1 sent=0");if(EngineAllOk("二行目。"))return false; /* no blank line was laid out */
   EngineBlankSeen("trwhy blank=1 sent=0");if(!EngineAllOk("三行目。"))return false;EngineHideProof("self-test");EngineBatchAt=DateTime.UtcNow.AddSeconds(-5);if(!EngineAllOk("四行目。")||!EngineHideProven||EngineRetrials!=0)return false;
   if(!missed("{\"engineRetrial\":true}"))return false;for(int i=0;i<4;i++){EngineBlankSeen("trwhy blank=2 sent=0");if(EngineAllOk("行"+i+"。")!=(i<3))return false;EngineBatchAt=DateTime.UtcNow.AddSeconds(-5);if(EngineAllOk("次"+i+"。"))return false;} /* three times, then written back */
   reset("{\"engineTrial\":{\"unconfirmedLines\":99,\"clickMs\":5}}");if(ProfileUnconfirmed!=2||ProfileClickMs!=EngineBatchMs)return false;
   /* hide.nameBrackets: the mapping the hook DLL reads carries the declared pair, and a profile without it clears the pair */
   uint pid0=Pid;if(Pid==0)Pid=42;string got=null,gone=null;try{reset("{\"nameBrackets\":\"【】\"}");Func<string> read=()=>{using(var m=System.IO.MemoryMappedFiles.MemoryMappedFile.OpenExisting("Local\\MeguLitNameSpan-"+Pid))using(var v=m.CreateViewAccessor(0,12)){return v.ReadUInt32(0)==0x424E474Du&&v.ReadUInt32(4)==1u?new string(new[]{v.ReadChar(8),v.ReadChar(10)}).TrimEnd('\0'):"?";}};got=read();reset("{}");gone=read();}finally{Pid=pid0;}
   if(got!="【】"||gone!=""){Console.Error.WriteLine("FAIL profile nameBrackets map: "+got+" / "+gone);return false;}return true;}
  catch{return false;}finally{ApplyProfile(null);EngineRetrials=0;EngineHideProven=p;EngineTrialFailed=f;EnginePassConfirmed=pc;SkipHeld=sk;EngineHideOn=on;EngineUnconfirmed=un;EngineBatchAt=ba;EngineTrialText=tt;lock(EngineBatch){EngineBatch.Clear();}}}
 public static bool EngineAllSelfTest(){bool p=EngineHideProven,f=EngineTrialFailed,pc=EnginePassConfirmed,sk=SkipHeld;int on=EngineHideOn,un=EngineUnconfirmed;DateTime ba=EngineBatchAt;string tt=EngineTrialText;string[] batch;lock(EngineBatch){batch=EngineBatch.ToArray();}try{
   Action next=()=>{EngineBatchAt=DateTime.UtcNow.AddSeconds(-1);}; /* the next text belongs to a later click */
   SkipHeld=false;EngineHideProven=false;EngineTrialFailed=false;EngineHideOn=0;EngineTrialText=null;EnginePassConfirmed=false;EngineUnconfirmed=0;lock(EngineBatch){EngineBatch.Clear();}
   if(EngineAllOk("一行目。"))return false; /* the engine hide is not on: nothing to wait for */
   /* the trial is one click: the scene label, the name and the sentence arrive together, the name and the typewriter come again later */
   EngineHideOn=1;if(!EngineAllOk("■自動車（車内／走行）")||!EngineAllOk("【 将臣 】")||!EngineAllOk("【 将臣 】")||!EngineAllOk("「あっ、")||EngineTrialFailed)return false;
   next();if(!EngineAllOk("【 将臣 】")||!EngineAllOk("「あっ、はい。なんですか？」")||EngineTrialFailed)return false; /* repeats and typewriter steps of that click */
   if(EngineAllOk("二行目。")||!EngineTrialFailed||EngineAllOk("三行目。"))return false; /* the next click came without a confirmation: off for this run */
   /* incr9: the label arrives alone and the sentence 0.6 s later: the sentence is the trial, the label never was */
   EngineTrialFailed=false;EngineTrialText=null;lock(EngineBatch){EngineBatch.Clear();}if(!EngineAllOk("■自動車（車内／走行）")||EngineTrialText!=null)return false;next();if(!EngineAllOk("【運転手】")||EngineTrialText!=null)return false;next();if(!EngineAllOk("「お客さんってば」")||EngineTrialFailed||EngineTrialText!="「お客さんってば」")return false;EngineHideProof("self-test");if(!EngineHideProven)return false;
   EngineHideProven=false;EngineTrialFailed=true;EngineTrialText=null;lock(EngineBatch){EngineBatch.Clear();}
   EngineTrialFailed=false;EngineTrialText=null;if(!EngineAllOk("一行目。"))return false;EngineHideProof("self-test");next();if(!EngineAllOk("二行目。"))return false;next();if(!EngineAllOk("三行目。"))return false; /* confirmed: every line passes */
   EngineHideProof("self-test");EngineHideOn=0;next();if(!EngineAllOk("四行目。"))return false;next();if(!EngineAllOk("五行目。"))return false;next();if(!EngineAllOk("六行目。")||!EngineHideProven||EngineUnconfirmed!=0)return false; /* hide off: the game draws on purpose, nothing is counted */
   /* live 千恋＊万花: three clicks of label + name + sentence, each confirmed once: the proof stays */
   EngineHideOn=1;lock(EngineBatch){EngineBatch.Clear();}EngineUnconfirmed=0;
   for(int i=0;i<3;i++){next();if(!EngineAllOk("■自動車（車内／走行）")||!EngineAllOk("【運転手】")||!EngineAllOk("【運転手】")||!EngineAllOk("台詞"+i+"。"))return false;EngineHideProof("self-test");}
   if(!EngineHideProven||EngineUnconfirmed!=0)return false;
   /* the skip key held: the layers stand down, nothing is counted */
   SkipHeld=true;for(int i=0;i<4;i++){next();if(!EngineAllOk("早送り"+i+"。"))return false;}SkipHeld=false;if(!EngineHideProven||EngineUnconfirmed!=0)return false;
   /* confirmed lines keep the proof; two unconfirmed clicks in a row take it back, and it stays off for the run */
   next();if(!EngineAllOk("七行目。"))return false;EngineHideProof("self-test");next();if(!EngineAllOk("八行目。"))return false;EngineHideProof("self-test");
   next();if(!EngineAllOk("九行目。")||!EngineAllOk("九行目。"))return false;next();if(!EngineAllOk("十行目。"))return false; /* 九 unconfirmed: one miss is tolerated, its redraw is not a new line */
   next();if(EngineAllOk("十一行目。")||EngineHideProven||!EngineTrialFailed)return false; /* 十 unconfirmed too: proof taken back */
   if(EngineAllOk("十二行目。"))return false;EngineHideProof("late");if(EngineHideProven||EngineAllOk("十三行目。"))return false; /* a late confirmation does not bring it back in this run */
   return true;}finally{SkipHeld=sk;EngineHideProven=p;EngineTrialFailed=f;EnginePassConfirmed=pc;EngineHideOn=on;EngineUnconfirmed=un;EngineBatchAt=ba;EngineTrialText=tt;lock(EngineBatch){EngineBatch.Clear();EngineBatch.AddRange(batch);}}}
 public static bool GlyphAllSelfTest(){bool p=GlyphProven,g=GdiFontSeen,f=GlyphAllFailed,c=GlyphCached,n=GlyphAllNoted;int fv=GlyphAllFailedVersion,gv=GlyphVersion;DateTime ta=GlyphTrialAt;string tt=GlyphTrialText,file=GlyphFile;try{GlyphFile="";GlyphCached=false;GlyphProven=false;GdiFontSeen=false;GlyphAllFailed=false;GlyphAllFailedVersion=-1;GlyphVersion=3;GlyphTrialText=null;
   if(GpuWanted())return true; /* a layer is armed in this process: nothing to judge */
   if(GlyphAllOk("一行目。"))return false; /* SoftPal case: no GDI glyphs, writable stream = write-back */
   GdiFontSeen=true;if(!GlyphAllOk("一行目。")||!GlyphAllOk("一行目。"))return false; /* trial line and its redraw pass */
   GlyphTrialAt=DateTime.UtcNow.AddSeconds(-1);if(GlyphAllOk("二行目。")||!GlyphAllFailed||GlyphAllOk("三行目。"))return false; /* no report by the next line: off, stays off */
   GlyphAllProof("self-test");if(!GlyphAllOk("四行目。"))return false; /* a glyph report turns it on */
   GlyphProven=false;GlyphAllFailed=false;GlyphTrialText=null;GlyphAllFailedVersion=3;if(GlyphAllOk("五行目。"))return false; /* remembered failure of this layer version */
   GlyphAllFailedVersion=2;if(!GlyphAllOk("五行目。"))return false; /* a newer layer tries again */
   GlyphCached=true;GlyphProven=true;if(GlyphAllOk("六行目。"))return false; /* cached glyphs cannot be blanked */
   /* hide.glyphTrial=false: GDI glyphs seen (a menu bar), yet no trial line; the kernel rule comes back when the profile leaves it out */
   GlyphCached=false;GlyphProven=false;GlyphAllFailed=false;GlyphAllFailedVersion=-1;GlyphTrialText=null;GdiFontSeen=true;
   ApplyProfile(Json.Deserialize<Dictionary<string,object>>("{\"glyphTrial\":false}"));if(ProfileGlyphTrial||GlyphAllOk("七行目。")||GlyphTrialText!=null)return false;
   /* A blanked line must not arm the first glyph probe against a later redraw of the backlog. */
   var writable=new Candidate{embed=true};
   if(!GlyphLineStandDown(writable)||GlyphLineStandDown(new Candidate{embed=false})||
      GlyphLineStandDown(new Candidate{embed=true,hideOnly=true})||GlyphLineStandDown(null))return false;
   GlyphProven=true;if(GlyphLineStandDown(writable)||!GlyphAllOk("七行目。"))return false;
   GlyphProven=false;
   ApplyProfile(Json.Deserialize<Dictionary<string,object>>("{}"));if(!ProfileGlyphTrial||!GlyphAllOk("七行目。")||GlyphTrialText!="七行目。")return false;
   if(GlyphLineStandDown(writable))return false;
   return true;}catch{return false;}finally{GlyphProven=p;GdiFontSeen=g;GlyphAllFailed=f;GlyphCached=c;GlyphAllNoted=n;GlyphAllFailedVersion=fv;GlyphVersion=gv;GlyphTrialAt=ta;GlyphTrialText=tt;GlyphFile=file;}}
 // A label or preflight can leave a hide-only stream switched off.
 // On the first confirmed line, queue that stream by key. The existing
 // reconciler rechecks selection and permissions at delivery time.
 static void ConfirmDialogueHide(){
  lock(Gate){
   Candidate c;
   if(Selected==""||!DialogueHideReady.Add(Selected)||!Candidates.TryGetValue(Selected,out c))return;
   if(c.gdiProbe){ThreadPool.QueueUserWorkItem(_=>Probe());return;}
   if(!c.hideOnly)return;
   MarkEmbedDirty(Selected);
  }
  ScheduleEmbedSync();
 }
 /* source.bracketRuby: [漢字*よみ] in a game's text is a word with its reading. The layers that match the drawn characters get the word; the
    line goes out as it came, so the reader keeps the reading (core/source-ruby.cjs) */
 static volatile bool ProfileBracketRuby,ProfileBoxLineWave;
 static string BracketRubyBase(string t){return !ProfileBracketRuby||t==null||t.IndexOf('*')<0?t:System.Text.RegularExpressions.Regex.Replace(t,@"\[([^\[\]*]{1,16})\*[\u3041-\u30ff]{1,32}\]","$1");}
 /* source.boxLineWave: a font that draws a long wave dash from the cells of └ ─ ┐; the same number of characters, read as the dash they show */
 static string BoxLineWave(string t){return !ProfileBoxLineWave||t==null||t.IndexOf('\u2514')<0?t:System.Text.RegularExpressions.Regex.Replace(t,"\u2514\u2500*\u2510",m=>new string('\uff5e',m.Length));}
 static void GlyphLine(string text){FlushFit();text=BoxLineWave(BracketRubyBase(text));GpuLastText="";if(GlyphUse=="watch"&&Enabled&&!String.IsNullOrWhiteSpace(text)&&HideDialogueLine(text))GlyphSend("WATCH "+System.Text.RegularExpressions.Regex.Replace(text,@"[\r\n\u2028\u2029]+"," "));if(GpuLittlecheeseLine(text))return;if(!HideDialogueLine(text)){GlyphOff();return;}ConfirmDialogueHide();GpuSkipped(text);if(HookTarget.ChineseText){GlyphOff();return;}if(SkipHeld){GlyphOff();return;}/* 2026-11-15 a line no one can read stays the game's own (EmbedTextPolicy.Unreadable) */string selCode;lock(Gate){Candidate sc;selCode=Selected!=""&&Candidates.TryGetValue(Selected,out sc)?sc.code:"";}if(EmbedTextPolicy.Unreadable(text)&&SelectedReadableRun<2&&!EmbedTextPolicy.EngineText(selCode)){Diagnostic("unreadable line left to the game chars="+(text??"").Length);GlyphOff();return;}GpuLine(text);if(GlyphWanted()&&!GlyphLineDisabled()){lock(GlyphGate){GlyphSent=true;}GlyphSend("LINE "+System.Text.RegularExpressions.Regex.Replace(text??"",@"[\r\n\u2028\u2029]+"," "));}else GlyphFontOff();}
 /* 2026-11-15 (沙耶の唄: every LINE to the GPU layer was followed by OFF): a game whose glyphs the font layer cannot blank (GlyphCached, learned
    once and saved) turned the font layer off per line through GlyphOff, which also disarmed layer 4. Only the font layer goes off here. */
 static void GlyphFontOff(){bool was;lock(GlyphGate){was=GlyphSent;GlyphSent=false;}if(was)GlyphSend("OFF");}
 static void GlyphOff(){GpuDisarm();bool was;lock(GlyphGate){was=GlyphSent;GlyphSent=false;}if(was)GlyphSend("OFF");}
 /* Glyph dots (docs/text-architecture.md): MODE dot makes MeguLitFont<bit>.dll serve dot glyphs (same metrics, one small
    square per character) instead of blank ones, for MeguLit's capture compositor to find and replace; MODE blank is the
    version 2 behaviour and stays the default. Chosen by the front end ({"type":"glyphMode","mode":"dot"|"blank"}) or
    MEGULIT_GLYPH_MODE=dot for tests. In dot mode the LunaHook GDI hide (MeguLitGdiHide.h) is not switched on for the
    stream, because a string it leaves out would never reach the dots. Every dot is forwarded as a hookGlyphDots event. */
 static string GlyphMode=GlyphModeName(Environment.GetEnvironmentVariable("MEGULIT_GLYPH_MODE"));
 /* place: blank glyphs (same metrics, no coverage) plus the same per-character records, each with its cell origin on screen,
    for the reader overlay that draws MeguLit's text where the game's would be. Since spec 3 every mode reports (blank =
    the old place); "place" is accepted as an alias of blank. */
 static string GlyphModeName(string m){return m=="dot"?"dot":"blank";}
 /* names / choices as extra lines (front end: {"type":"glyphExtras","names":true,"choices":[...]}); off until the reader overlay draws them */
 /* locating marks for GetGlyphOutline engines (MARK on; docs "Locating marks"): only while the reader captures to find them */
 static volatile bool GlyphMarks=Environment.GetEnvironmentVariable("MEGULIT_GLYPH_MARKS")=="1";
 static volatile bool GlyphNames=Environment.GetEnvironmentVariable("MEGULIT_GLYPH_NAMES")=="1";
 static volatile bool GlyphAll=Environment.GetEnvironmentVariable("MEGULIT_GLYPH_ALL")=="1";
 /* blind: dots for every glyph under the dialogue font without waiting for the line (streams whose text arrives after
    the glyphs are drawn, e.g. AdvHD); the line still follows and the front end maps dots to it by reading order. */
 static volatile bool GlyphBlind=Environment.GetEnvironmentVariable("MEGULIT_GLYPH_BLIND")=="1";
 /* blind dots need the dialogue font before the first glyph (caching engines draw every character once): the font the
    probe reports as leading is remembered per game (glyph-hide memory, the same file the hide's learned key uses) and
    seeds the next launch at connect. */
 static void BlindSeed(string line){if(!GlyphBlind)return;var m=System.Text.RegularExpressions.Regex.Match(line??"",@"^ToMe_FONT src=gdi size=(\d{1,4}) weight=\d{1,4} chars=\d+ face=([^\t]{1,64})(?:\t.*)?$");if(!m.Success)return;string next="FONT "+m.Groups[1].Value+" "+m.Groups[2].Value;if(next==GlyphSeed)return;/* the probe re-reports when another font overtakes the leader (AdvHD: the 17 px name box first, the 20 px dialogue after): the latest leader is remembered */GlyphSeed=next;GlyphSend(GlyphSeed);GlyphSave(new Dictionary<string,object>{{"face",m.Groups[2].Value},{"size",Int32.Parse(m.Groups[1].Value)},{"at",DateTime.UtcNow.ToString("o")},{"from","probe"}});Diagnostic("glyph dots: dialogue font seeded from the probe ("+GlyphSeed+")");}
 static string GlyphModeLine(){return GlyphBlind?"MODE "+GlyphMode+"-blind":"MODE "+GlyphMode;}
 /* all: write-back streams too. Their embed callback stays on, but in dot mode it pushes the line to the DLL first and then
    hands the text back unchanged, so the line is known before the game draws it (the text output arrives too late for that). */
 /* たいせつなきみのために、ぼくにできるいちばんのこと (the game draws each character with TextOutA, twice: shadow, then body): the font
    layer blanks only glyphs GDI has not rasterised yet; the game's lines report missing glyphs at once ("glyph pass-through off: the
    engine keeps glyphs it has rasterised"), so most of every line stayed on screen, and nothing else hid it because the stream was
    left to that layer. Once the layer has shown it cannot blank this game (leak, cache report, or the verdict remembered for the
    game) the stream is switched on in the game again and the DLL leaves out the GDI calls that draw the line (MeguLitGdiHide.h),
    which does not depend on any glyph cache. */
 static bool GlyphCannotBlank(){return GlyphPassLeaked||GlyphCached||GlyphAllFailed||GlyphAllFailedVersion>=0&&(GlyphVersion==0||GlyphAllFailedVersion==GlyphVersion)||GlyphRests;}
 static bool DotsOwn(Candidate c){return c!=null&&c.gdiProbe&&!GlyphCannotBlank();} /* text marks on a per-character argument hook: the DLL marks only a stream that is switched on (check_embed_able), so dots no longer keep it off */
 static void GlyphModeSet(string mode,bool force=false){mode=GlyphModeName(mode);if(mode==GlyphMode&&!force)return;GlyphMode=mode;GlyphSend(GlyphModeLine());Diagnostic("glyph mode "+mode);string id;lock(Gate){id=Enabled?Selected:"";}if(id!="")Select(id);}
 static List<object> GlyphList(string v){var list=new List<object>();foreach(string e in v.Split(';')){var f=e.Split(':');int i,h,b,a,x,y,sd,cp,px=0,py=0;if(f.Length!=9&&f.Length!=12||f[8].Length!=1||f.Length==12&&(!Int32.TryParse(f[9],out px)||!Int32.TryParse(f[10],out py)||!System.Text.RegularExpressions.Regex.IsMatch(f[11],@"^(-|c|g|[mt]\d{1,5}x\d{1,5})$"))||!Int32.TryParse(f[0],out i)||!Int32.TryParse(f[1],System.Globalization.NumberStyles.HexNumber,null,out cp)||!Int32.TryParse(f[2],out h)||!Int32.TryParse(f[3],out b)||!Int32.TryParse(f[4],out a)||!Int32.TryParse(f[5],out x)||!Int32.TryParse(f[6],out y)||!Int32.TryParse(f[7],out sd)||cp<1||cp>0xffff)continue;if(f.Length==12&&f[11]!="-")list.Add(new{i=i,ch=((char)cp).ToString(),h=h,b=b,a=a,x=x,y=y,s=sd,k=f[8],at=new{x=px,y=py,space=f[11]}});else list.Add(new{i=i,ch=((char)cp).ToString(),h=h,b=b,a=a,x=x,y=y,s=sd,k=f[8]});}return list;}
 static void GlyphDots(string s){
  /* extra lines (names, choices; records 4): announced once per id, then their own records */
  var ex=System.Text.RegularExpressions.Regex.Match(s,@"^extra id=(\d{1,9}) kind=([no]) text=(.*)$");if(ex.Success){Emit(new{type="hookGlyphExtra",state="line",id=Int64.Parse(ex.Groups[1].Value),kind=ex.Groups[2].Value,text=ex.Groups[3].Value});return;}
  var xd=System.Text.RegularExpressions.Regex.Match(s,@"^xdots id=(\d{1,9}) path=(\w{1,8}) list=(.*)$");if(xd.Success){Emit(new{type="hookGlyphExtra",state="dots",id=Int64.Parse(xd.Groups[1].Value),path=xd.Groups[2].Value,dots=GlyphList(xd.Groups[3].Value)});return;}
  /* the colour the game hands the text API for the line (native/fontprobe ServeColor): evidence that survives the blank glyphs */
  var col=System.Text.RegularExpressions.Regex.Match(s,@"^color seq=(\d{1,9}) rgb=([0-9a-f]{6}) a=([0-9a-f]{2}) src=(\w{1,8})$");if(col.Success){Emit(new{type="hookGlyphColor",seq=Int64.Parse(col.Groups[1].Value),color="#"+col.Groups[2].Value,alpha=Convert.ToInt32(col.Groups[3].Value,16),src=col.Groups[4].Value});return;}
  var line=System.Text.RegularExpressions.Regex.Match(s,@"^line seq=(\d{1,9}) text=(.*)$");if(line.Success){Emit(new{type="hookGlyphDots",state="line",seq=Int64.Parse(line.Groups[1].Value),text=line.Groups[2].Value});return;}
  var dots=System.Text.RegularExpressions.Regex.Match(s,@"^dots seq=(\d{1,9}) path=(\w{1,8}) list=(.*)$");if(dots.Success){var list=GlyphList(dots.Groups[3].Value);if(list.Count>0)GlyphAllProof("dots");
   Emit(new{type="hookGlyphDots",state="dots",seq=Int64.Parse(dots.Groups[1].Value),path=dots.Groups[2].Value,dots=list});return;}
  if(s.StartsWith("cache ",StringComparison.Ordinal)){Diagnostic("glyph dots: the engine reuses rasterised glyphs ("+s.Substring(6)+"); dots go on");if(GlyphMode!="dot")GlyphPassLeak("cache "+s.Substring(6));Emit(new{type="hookGlyphDots",state="cached"});return;}
  /* locating marks refused: the engine keeps glyphs (cache), marks would come back in later lines */
  var mo=System.Text.RegularExpressions.Regex.Match(s,@"^status marks-off cache=([01]) hits=(\d{1,6})/(\d{1,6})$");if(mo.Success){Diagnostic("glyph marks off: the engine does not rasterise repeated characters again ("+mo.Groups[2].Value+"/"+mo.Groups[3].Value+(mo.Groups[1].Value=="1"?", cache seen":"")+")");Emit(new{type="hookGlyphDots",state="status",status="marks-off",served=0});return;}
  /* compositor heartbeat gate (docs/text-architecture.md): paused | live | needs-relaunch served=<n> */
  var st=System.Text.RegularExpressions.Regex.Match(s,@"^status (paused|live|needs-relaunch)(?: served=(\d{1,9}))?$");if(st.Success){Diagnostic("glyph dots "+s);Emit(new{type="hookGlyphDots",state="status",status=st.Groups[1].Value,served=st.Groups[2].Success?Int64.Parse(st.Groups[2].Value):0});}}
 static string GlyphKey;
 /* 2026-11-19 (user test copy: 千恋＊万花 learned "cannot hide" before its hide was fixed that day): a learned negative verdict
    (cached glyphs, no glyph blanked) belongs to the bridge build that learned it. A record from another build, or one written
    before the stamp existed, is tried again once; a failure under this build is learned again with its stamp. */
 static string BridgeBuild(){try{return System.Reflection.Assembly.GetExecutingAssembly().ManifestModule.ModuleVersionId.ToString("N");}catch{return "";}}
 static bool LearnedHere(Dictionary<string,object> d,string build){object b;return d!=null&&build!=""&&d.TryGetValue("bridge",out b)&&Convert.ToString(b)==build;}
 public static bool LearnedSelfTest(){string me=BridgeBuild();if(me.Length!=32||me!=BridgeBuild())return false;
  if(!LearnedHere(new Dictionary<string,object>{{"cached",true},{"bridge",me}},me))return false;
  if(LearnedHere(new Dictionary<string,object>{{"cached",true}},me))return false; /* written before the stamp: tried again */
  if(LearnedHere(new Dictionary<string,object>{{"allFailed",3},{"bridge","0123456789abcdef0123456789abcdef"}},me))return false; /* another build */
  return !LearnedHere(new Dictionary<string,object>{{"cached",true},{"bridge",""}},"");}
 /* Pure rule of the same-hook follow above, for the self-test: a line counts only when it comes 0.35 s or more after the previous
    one of that context; a burst sets the count back */
 public static int SameHookPace(int hits,double sinceLast,string text){return PageDump(text)?0:sinceLast>=0.35?hits+1:0;}
 /* What counts there at all: four kana or kanji. 2026-12-24 (a KiriKiri game without a seed): the name plate has a context of its own
    and is drawn twice, 「児童１児童１」, 「児童２児童２」, at the pace of the sentences; two speakers made it the dialogue, and the name stood
    where the sentence belongs. Where the profile asks (source.labelRecheck), a label is no line here either. */
 static bool SameHookLine(string text){return !EmbedTextPolicy.Misdecoded(text)&&System.Text.RegularExpressions.Regex.Matches(text,"[\u3040-\u30ff\u4e00-\u9fff]").Count>=4&&!(ProfileLabelRecheck&&UnshownLabel(text));}
 /* several lines in one text: two or more line breaks, two or more opening brackets, or longer than a message box holds */
 public static bool PageDump(string text){string t=text??"";int breaks=0,quotes=0;foreach(char ch in t){if(ch=='\n')breaks++;else if(ch=='「'||ch=='『')quotes++;}return breaks>=2||quotes>=2||t.Length>160;}
 public static bool SameHookSelfTest(){int h=0;foreach(double gap in new[]{9.0,0.03,0.02,0.04,0.03})h=SameHookPace(h,gap,"「お？」");if(h>=2)return false; /* a LOG page: 50 lines in 0.3 s never follow */
  h=0;foreach(double gap in new[]{9.0,2.1})h=SameHookPace(h,gap,"　週の終わり、だからこそもっとも忙しい昼。");if(h<2)return false;
  h=0;foreach(double gap in new[]{9.0,2.1})h=SameHookPace(h,gap,"【由岐】「V系だ！」【ざくろ】「な、なにが？」");if(h>=2)return false; /* LOG pages a scroll apart: dumps */
  bool was=ProfileLabelRecheck;try{ProfileLabelRecheck=false;if(!SameHookLine("児童２児童２")||SameHookLine("児童２"))return false; /* the kernel: any four characters */
   ProfileLabelRecheck=true;if(SameHookLine("児童１児童１")||SameHookLine("児童２児童２")||!SameHookLine("「ほんとだ。もう帰らなくちゃね」")||!SameHookLine("　週の終わり、だからこそもっとも忙しい昼。"))return false;}finally{ProfileLabelRecheck=was;}
  return !PageDump("「そこに覆い被さる……重く真っ青な空は、\nいつでも当たり前の姿を私達に見せてくれる。」");}
 static void GlyphSave(object value){if(String.IsNullOrEmpty(GlyphFile))return;string file=GlyphFile,json=Json.Serialize(value);DiskLater(()=>{try{Directory.CreateDirectory(Path.GetDirectoryName(file));File.WriteAllText(file,json);}catch{}});}
 /* 2026-11-27 (アイキス3 sexy, NeXAS: the options have no hook stream of their own) the dialogue-font text the font DLL saw drawn after
   a finished line (hide.glyphAfterLine) goes to the reader as auxiliary text, the choice candidates its OCR then places; numbered
   options drawn in one go (「１・…２・…」) are split per number */
static string AfterLineOptions(string t){t=(t??"").Trim();var parts=System.Text.RegularExpressions.Regex.Split(t,@"(?<=.)(?=[１-９1-9][・．.:：])");return parts.Length>=2?String.Join("\n",parts):t;}
static void AfterLineText(string s){if(!s.StartsWith("afterline text ",StringComparison.Ordinal))return;string t=AfterLineOptions(s.Substring(15));if(t.Length<2||t.Length>400||!System.Text.RegularExpressions.Regex.IsMatch(t,"[぀-ヿ一-鿿]"))return;Emit(new{type="hookAuxText",text=t,sourceName="glyph after line",role=0});}
 static void GlyphReport(string s){Diagnostic("glyph hide "+s);GlyphLineReport(s);AfterLineText(s);
  var look=System.Text.RegularExpressions.Regex.Match(s,@"^watch seq=\d{1,9} fresh=(\d{1,6}) late=(\d{1,6}) repeat=(\d{1,6}) kept=(\d{1,6})$");if(look.Success){Emit(new{type="hookGlyphHide",state="watch",fresh=Int32.Parse(look.Groups[1].Value),late=Int32.Parse(look.Groups[2].Value),repeat=Int32.Parse(look.Groups[3].Value),kept=Int32.Parse(look.Groups[4].Value)});return;}
  var ready=System.Text.RegularExpressions.Regex.Match(s,@"^ready version=(\d{1,4})");if(ready.Success){GlyphVersion=Int32.Parse(ready.Groups[1].Value);Emit(new{type="hookGlyphHide",state="ready",version=Int32.Parse(ready.Groups[1].Value)});return;}
  var key=System.Text.RegularExpressions.Regex.Match(s,@"^key size=(\d{1,4}) face=(.{1,64})$");if(key.Success){GlyphKey=key.Groups[1].Value+"|"+key.Groups[2].Value;Emit(new{type="hookGlyphHide",state="key",face=key.Groups[2].Value,size=Int32.Parse(key.Groups[1].Value)});return;}
  var hit=System.Text.RegularExpressions.Regex.Match(s,@"^hit path=(\w+) size=(\d{1,4})");if(hit.Success){GlyphAllProof("hit");bool fresh=false;lock(Gate){Candidate c;if(Selected!=""&&Candidates.TryGetValue(Selected,out c)&&c.gdiProbe&&!c.embed){c.glyphHide=true;fresh=true;}}GdiHideHit("glyph "+s.Substring(4));if(fresh){Emit(new{type="hookGlyphHide",state="hit",path=hit.Groups[1].Value,size=Int32.Parse(hit.Groups[2].Value)});Status("通用字形隐藏已生效：游戏原文由 MeguLit 接管显示");}string k=GlyphPassLeaked?null:GlyphKey;if(k!=null){int bar=k.IndexOf('|');GlyphSave(new Dictionary<string,object>{{"face",k.Substring(bar+1)},{"size",Int32.Parse(k.Substring(0,bar))},{"at",DateTime.UtcNow.ToString("o")}});}return;}
  if(s.StartsWith("cache ",StringComparison.Ordinal)){Candidate c=null;lock(Gate){GlyphCached=true;if(Selected!=""&&Candidates.TryGetValue(Selected,out c)&&c.glyphHide){c.glyphHide=false;c.embed=false;c.hideOnly=false;List();}else c=null;}GlyphOff();Probe();GlyphSave(new Dictionary<string,object>{{"cached",true},{"bridge",BridgeBuild()},{"at",DateTime.UtcNow.ToString("o")}});Emit(new{type="hookGlyphHide",state="cached"});Diagnostic("glyph hide stopped: the engine reuses rasterised glyphs"+(c!=null?"; "+c.name+" back to read-only":""));if(c!=null)Status("这个游戏会复用已画好的字形，通用隐藏已停用，改为只读");}}
 static object FontInfo(string line){if((line??"").StartsWith("ToMe_FONT src=gdi ",StringComparison.Ordinal))GdiFontSeen=true;
  var m=System.Text.RegularExpressions.Regex.Match(line??"",@"^ToMe_FONT src=(gdi|gdip|dwrite) size=(\d{1,4}) weight=(\d{1,4}) chars=(\d+) face=([^\t]{1,64})(?:\tdrawn=(.{1,64}))?$");
  if(m.Success){string face=m.Groups[6].Success?m.Groups[6].Value:m.Groups[5].Value,back=Unmojibake(face);if(back.Length>0&&back!=face&&System.Text.RegularExpressions.Regex.IsMatch(back,"[ぁ-ヿＡ-Ｚ]|ゴシック|明朝"))face=back;int weight=Int32.Parse(m.Groups[3].Value);Diagnostic("font probe draws with "+face+" "+m.Groups[2].Value+"px w"+weight+" ("+m.Groups[1].Value+", "+m.Groups[4].Value+" chars"+(m.Groups[6].Success?", asked for "+m.Groups[5].Value:"")+")");
   return new{type="hookFont",engine=m.Groups[1].Value,probe=true,face=face,size=Int32.Parse(m.Groups[2].Value),weight=weight,bold=weight>=600,chars=Int64.Parse(m.Groups[4].Value),prerendered=""};}
  var file=System.Text.RegularExpressions.Regex.Match(line??"",@"^ToMe_FONTFILE kind=(mem|file) path=(.{4,900})$");
  if(file.Success){Diagnostic("font probe "+file.Groups[1].Value+" font "+file.Groups[2].Value);return new{type="hookFontFile",kind=file.Groups[1].Value,path=file.Groups[2].Value};}
  return null;}
 // The native uGUI setter runs before LunaHost flushes the selected line. Bind its
 // page verdict to that text in the same bridge, before the script maps it to Japanese.
 sealed class UtageReadSample {
  public uint Token;
  public bool Read;
  public string Color;
 }
 static UtageReadSample pendingUtageRead;
 static bool UtageReadInfo(string line){
  const string prefix="ToMe_UTAGE_READ ";
  if(line==null||!line.StartsWith(prefix,StringComparison.Ordinal))return false;
  string[] fields=line.Substring(prefix.Length).Split(' ');
  uint token;int read,ink;
  lock(Gate){
   pendingUtageRead=null;
   if(fields.Length==3&&UInt32.TryParse(fields[0],out token)&&Int32.TryParse(fields[1],out read)&&
      (read==0||read==1)&&Int32.TryParse(fields[2],out ink)&&ink>=-1&&ink<=0xffffff)
    pendingUtageRead=new UtageReadSample{Token=token,Read=read==1,Color=read==1&&ink>=0?"#"+ink.ToString("x6"):null};
  }
  return true;
 }
 static UtageReadSample TakeUtageRead(string code,string text){
  lock(Gate){
   if(pendingUtageRead==null||!(code??"").EndsWith(":UnityEngine.UI:Text:set_text:1:JIT:UNITY",StringComparison.Ordinal))return null;
   uint hash=2166136261;
   int end=text.Length;
   while(end>0&&(text[end-1]=='\r'||text[end-1]=='\n'))end--;
   for(int i=0;i<end;i++)if(text[i]!='\r')hash=unchecked((hash^text[i])*16777619);
   if(hash!=pendingUtageRead.Token)return null;
   var sample=pendingUtageRead;pendingUtageRead=null;return sample;
  }
 }
 static void EmitUtageSource(string code,string name,string text,long probe,UtageReadSample utage){
  var message=new Dictionary<string,object>{{"type","hookSource"},{"text",text},{"sourceName",name},
   {"sourceCode",code},{"hookActive",true},{"streamProbe",probe},{"hookSourceRead",utage.Read}};
  if(utage.Color!=null)message["hookReadColor"]=utage.Color;
  Emit(message);
 }
 static object EngineInfo(string s){
    const string catalogPrefix="ToMe_NANICATALOG ";
    if(s!=null&&s.StartsWith(catalogPrefix,StringComparison.Ordinal))return CatalogReply(s.Substring(catalogPrefix.Length));
    const string menuPrefix="ToMe_NANIUI ";
    if(s!=null&&s.StartsWith(menuPrefix,StringComparison.Ordinal)){
     string[] data=s.Substring(menuPrefix.Length).Split('\t');
     if(data.Length==3){
      if(data[2]=="0"&&CatalogRoot!=null&&data[1]==CatalogRoot[1]+"."+CatalogRoot[2])CatalogClear();
      return new{type="hookNaninovelMenu",panel=data[0],component=data[1],visible=data[2]=="1"};
     }
     return null;
    }
    if(s!=null&&s.Length<=490&&s.StartsWith("ToMe_CHARS engine=unity ",StringComparison.Ordinal)&&s.Contains(" role=log id=Nlog:"))return new{type="hookChars",line=s};
    const string choicePrefix="ToMe_NANICHOICE ";
    if(s!=null&&s.StartsWith(choicePrefix,StringComparison.Ordinal)){
     if(s.Length>500)return null;
     string[] fields=s.Substring(choicePrefix.Length).Split('\t');
     if(fields.Length<2||!System.Text.RegularExpressions.Regex.IsMatch(fields[1],@"\A[0-9A-Fa-f]{1,16}\z"))return null;
     string action=fields[0];
     switch(action){
      case "box": {
       int sw,sh,size,offset,count;
       if(fields.Length!=10||fields[2].Length==0||!Int32.TryParse(fields[3],out sw)||!Int32.TryParse(fields[4],out sh)||
          !Int32.TryParse(fields[6],out size)||!Int32.TryParse(fields[7],out offset)||!Int32.TryParse(fields[8],out count)||
          sw<=0||sh<=0||size<=0||offset<0||count<=0||count>320)return null;
       var button=ChoiceRect(fields[5]);if(button==null)return null;
       var glyphs=new List<int[]>();
       foreach(string box in fields[9].Split(';')){var glyph=ChoiceRect(box);if(glyph==null)return null;glyphs.Add(glyph);}
       if(offset>count-glyphs.Count)return null;
       return new{type="hookNaninovelChoice",panel=fields[1],@event=action,id=fields[2],sw,sh,size,offset,count,button,glyphs};
      }
      case "add": if(fields.Length!=4||fields[2].Length==0||fields[3].Length==0)return null;break;
      case "covered": case "uncovered": case "lost": case "remove": if(fields.Length!=3||fields[2].Length==0)return null;break;
      case "clear": case "hide": case "show": if(fields.Length!=2)return null;break;
      default: return null;
     }
     return new{type="hookNaninovelChoice",panel=fields[1],@event=action,id=fields.Length>2?fields[2]:"",text=fields.Length>3?fields[3]:""};
    }
    // engine-draw MAGES (native/megulithook/MagesDraw.h): the engine's dialogue page records go to the kernel as they are;
    // core/mages-draw.cjs turns them into ToMe_CHARS (one line per page between clears)
    if((s??"").StartsWith("ToMe_DRAWRUN engine=mages ",StringComparison.Ordinal)||(s??"").StartsWith("ToMe_DRAWBOX engine=mages ",StringComparison.Ordinal))return s.Length<=1000?new{type="hookEngineDraw",engine="mages",line=s}:null;
    if(s!=null && s.Length<=490 && s.StartsWith("ToMe_DRAWRUN engine=nitroplus run=",StringComparison.Ordinal))
        return new{type="hookEngineDraw",engine="nitroplus",line=s};
    // engine-draw YU-RIS (native/megulithook/YurisBody.h): the hidden message's characters at the engine's pens; the observation runs (run=) stay diagnostics
    if(s!=null && s.Length<=490 && s.StartsWith("ToMe_DRAWRUN engine=yuris body=",StringComparison.Ordinal))
      return new{type="hookEngineDraw",engine="yuris",line=s};
    // CatSystem2 (native/megulithook/CS2Plane.h): this build does not show its lines where the layer reads them
    if(s=="ToMe_DRAWRUN engine=cs2 plane=off")return new{type="hookEngineDraw",engine="cs2",line=s};
    // Nitroplus N2System text blocks (native/megulithook/N2Text.h): the observer's state, each block's sprite and each
    // paragraph's cells; core/n2system-draw.cjs puts them on the screen
    if(s!=null && s.Length<=490 && s.StartsWith("ToMe_DRAWRUN engine=n2system ",StringComparison.Ordinal))
        return new{type="hookEngineDraw",engine="n2system",line=s};
    // engine-draw AliceSoft System4 (native/megulithook/AliceDraw.h): the message pieces, their placed characters and what went away go to the kernel
    // as they are (core/alice-draw.cjs). Its on / off notes go too: from "on" the observer is the only source of the sentence, or the settings page's
    // resource names (ランス03（兰斯03）, one growing stream) reach the reader before the first line of the game does
    if(s!=null && s.Length<=1000 && (s.StartsWith("ToMe_DRAWRUN engine=alicesoft ev=",StringComparison.Ordinal)||s.StartsWith("ToMe_DRAWRUN engine=alicesoft on:",StringComparison.Ordinal)||s.StartsWith("ToMe_DRAWRUN engine=alicesoft off:",StringComparison.Ordinal)))
      return new{type="hookEngineDraw",engine="alicesoft",line=s};
    if(s!=null && s.Length<=420 && s.StartsWith("ToMe_DRAWRUN engine=reallive line=",StringComparison.Ordinal))
      return new{type="hookEngineDraw",engine="reallive",line=s};
    if(s!=null && s.Length<=420 && s.StartsWith("ToMe_DRAWRUN engine=spikechunsoft ",StringComparison.Ordinal))
      return new{type="hookEngineDraw",engine="spikechunsoft",line=s};
    // the dialogue component's characters and places (native/megulithook/UnityLines.h -> core/unity-lines.cjs); on / off stay the bridge's (UnityLinesInfo)
    if(s!=null&&s.Length<=490&&(s.StartsWith("ToMe_UNITYLINE cells\t",StringComparison.Ordinal)||s.StartsWith("ToMe_UNITYLINE gone\t",StringComparison.Ordinal)||s.StartsWith("ToMe_UNITYLINE who\t",StringComparison.Ordinal)||s=="ToMe_UNITYLINE lost"||s=="ToMe_UNITYLINE known"))
      return new{type="hookEngineDraw",engine="unity",line=s};
    // draw.engineBody (core/engine-body.cjs): the hidden dialogue's characters, readings and page end; the observation rows (run=) stay diagnostics
    // a game the library names no engine for: its exe is on DxLib alone (native/megulithook/DxLibBody.h), known once it runs
    if(s=="ToMe_DRAWRUN engine=dxlib found")return new{type="hookEnginePackage",engine="dxlib"};
    if(s=="ToMe_DRAWRUN engine=lightvn found")return new{type="hookEnginePackage",engine="lightvn"};if(s=="ToMe_DRAWRUN engine=horkeye found")return new{type="hookEnginePackage",engine="horkeye"};if(s=="ToMe_DRAWRUN engine=med found")return new{type="hookEnginePackage",engine="med"};if(s=="ToMe_DRAWRUN engine=qlie found")return new{type="hookEnginePackage",engine="qlie"};if(s=="ToMe_DRAWRUN engine=luca found")return new{type="hookEnginePackage",engine="luca"};if(s=="ToMe_DRAWRUN engine=hunex found")return new{type="hookEnginePackage",engine="hunex"};if(s=="ToMe_DRAWRUN engine=silky found")return new{type="hookEnginePackage",engine="silky"};if(s=="ToMe_DRAWRUN engine=gdi found")return new{type="hookEnginePackage",engine="gdi"};if(s=="ToMe_DRAWRUN engine=keptglyphs found")return new{type="hookEnginePackage",engine="keptglyphs"};
    {var ready=Regex.Match(s??"",@"^ToMe_DRAWRUN engine=([a-z]{2,16}) (?:ready(?: stream=own)?|lost)$");if(ready.Success)return new{type="hookEngineDraw",engine=ready.Groups[1].Value,line=s};}
    // what a layer that knows no engine worked out about this exe, and where a BGI, QLIE, Light.vn or Artemis game has its messages (native/megulithook/EngineLearned.h): core/engine-learned.cjs keeps it for the next start
    {var learned=Regex.Match(s??"",@"^ToMe_DRAWRUN engine=(gdi|keptglyphs|lightvn|bgi|qlie|artemis) learned (?:none|v=1 [-\w.,:;= ]{1,890})$");if(learned.Success)return new{type="hookEngineDraw",engine=learned.Groups[1].Value,line=s};}
    {var body=Regex.Match(s??"","^ToMe_DRAWRUN engine=(bgi|majiro|malie|nexas|reallive|softpal|advhd|fvp|nscripter|wolf|livemaker|dxlib|cmvs|ddsystem|lightvn|horkeye|med|qlie|luca|hunex|silky|rugp|gdi|leaf|keptglyphs) (?:body|shown|typing|ruby|cleared|restored|window|loaded|font)=[0-9]");
     if(body.Success)return s.Length<=1000?new{type="hookEngineDraw",engine=body.Groups[1].Value,line=s}:null;}
    // engine-draw SiglusEngine (native/megulithook/SiglusDraw.h): runs, clears, screen origins and choice items go to the kernel as they are
    // (core/siglus-draw.cjs); the hook's own on / off notes stay diagnostics
    if((s??"").StartsWith("ToMe_DRAWRUN engine=siglus ",StringComparison.Ordinal)){string rest=s.Substring(27);return s.Length<=1000&&(rest.StartsWith("run=",StringComparison.Ordinal)||rest.StartsWith("late run=",StringComparison.Ordinal)||rest=="window=0"||rest=="window=1"||rest.StartsWith("clear id=",StringComparison.Ordinal)||rest.StartsWith("restored id=",StringComparison.Ordinal)||rest.StartsWith("origin ",StringComparison.Ordinal)||rest.StartsWith("sel ",StringComparison.Ordinal))?new{type="hookEngineDraw",engine="siglus",line=s}:null;}
    var layout=System.Text.RegularExpressions.Regex.Match(s??"",@"^ToMe_CS2_LAYOUT line=(\d+) token=(\d+) x0=(-?\d+) y0=(-?\d+) x1=(-?\d+) y1=(-?\d+) size=(\d+) n=(\d+) hidden=([01])(?: color=([0-9a-f]{8}))?");
    if(layout.Success)return new{type="hookTextPos",engine="cs2_screen_v2",line=Int64.Parse(layout.Groups[1].Value),token=Int64.Parse(layout.Groups[2].Value),x0=Int64.Parse(layout.Groups[3].Value),y0=Int64.Parse(layout.Groups[4].Value),x1=Int64.Parse(layout.Groups[5].Value),y1=Int64.Parse(layout.Groups[6].Value),size=Int64.Parse(layout.Groups[7].Value),count=Int64.Parse(layout.Groups[8].Value),replacementRequested=layout.Groups[9].Value=="1",color=layout.Groups[10].Success?"#"+layout.Groups[10].Value.Substring(6,2)+layout.Groups[10].Value.Substring(4,2)+layout.Groups[10].Value.Substring(2,2):null,at=DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()};
    var pos=System.Text.RegularExpressions.Regex.Match(s??"",@"^ToMe_TEXTPOS engine=(\w+) line=(-?\d+) x0=(-?\d+) y0=(-?\d+) x1=(-?\d+) y1=(-?\d+) size=(-?\d+) n=(\d+)(?: token=(\d+))?");
    if(pos.Success)return new{type="hookTextPos",engine=pos.Groups[1].Value,line=Int64.Parse(pos.Groups[2].Value),x0=Int64.Parse(pos.Groups[3].Value),y0=Int64.Parse(pos.Groups[4].Value),x1=Int64.Parse(pos.Groups[5].Value),y1=Int64.Parse(pos.Groups[6].Value),size=Int64.Parse(pos.Groups[7].Value),count=Int64.Parse(pos.Groups[8].Value),token=pos.Groups[9].Success?Int64.Parse(pos.Groups[9].Value):-1,at=DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()};
    // Whether the new line joins the lines already on the game's page (several lines per page) or starts a new page.
    var page=System.Text.RegularExpressions.Regex.Match(s??"",@"^ToMe_PAGE engine=(\w+) line=(-?\d+) same=([01])(?: token=(\d+))?");
    if(page.Success)return new{type="hookPage",engine=page.Groups[1].Value,line=Int64.Parse(page.Groups[2].Value),same=page.Groups[3].Value=="1",token=page.Groups[4].Success?Int64.Parse(page.Groups[4].Value):-1,at=DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()};
    var dialog=System.Text.RegularExpressions.Regex.Match(s??"",@"^ToMe_DIALOG engine=(\w+) visible=([01])$");
    if(dialog.Success)return new{type="hookDialog",engine=dialog.Groups[1].Value,visible=dialog.Groups[2].Value=="1"};
    var script=System.Text.RegularExpressions.Regex.Match(s??"",@"^ToMe_SCRIPT engine=(\w+) stopped=([01]) ran=([01])$");
    if(script.Success)return new{type="hookScript",engine=script.Groups[1].Value,stopped=script.Groups[2].Value=="1",ran=script.Groups[3].Value=="1"};
    // Artemis: what the game's own tags did to a layer (native/megulithook/ArtemisTags.h). Which layer is the text window is the profile's to say (core/artemis-dialog-layer.cjs).
    // NScripter: where the text routine starts drawing a piece, canvas pixels (native/megulithook/NScripterText.h); read by core/hook-native.cjs.
    /* native/megulithook/RgssLines.h: its script did not go into this RPG Maker game, so the streams are its lines */
    if((s??"").StartsWith("ToMe_RGSSLINE off",StringComparison.Ordinal))return new{type="hookEngineLost",engine="rgss",what="run"};
    if((s??"").StartsWith("ToMe_NSCRIPTER_POS ",StringComparison.Ordinal))return s.Length<=200?new{type="hookNscripterPos",line=s}:null;
    var layer=System.Text.RegularExpressions.Regex.Match(s??"",@"^ToMe_ARTEMIS_LAYER ev=(?:(visible) id=([0-9A-Za-z._-]{1,23}) value=([01])|(del|msg) id=([0-9A-Za-z._-]{1,23})|(boot))$");
    if(layer.Success)return layer.Groups[1].Success?(object)new{type="hookArtemisLayer",ev="visible",id=layer.Groups[2].Value,visible=layer.Groups[3].Value=="1"}:layer.Groups[4].Success?(object)new{type="hookArtemisLayer",ev=layer.Groups[4].Value,id=layer.Groups[5].Value}:new{type="hookArtemisLayer",ev="boot"};
    // An engine hook's own text rows beside the dialogue line (name row, choice labels) with their place on the game's canvas; read by core/engine-text-rows.cjs.
    if((s??"").StartsWith("ToMe_ENGINE_TEXT engine=",StringComparison.Ordinal)&&s.IndexOf(" ev=",StringComparison.Ordinal)>0)return s.Length<=400?new{type="hookEngineText",line=s}:null;
    // The game's own backlog page opened or closed (core/engine-log.cjs, docs/hide-layers.md "Backlog channel"): the reader's line goes away under it.
    if(System.Text.RegularExpressions.Regex.IsMatch(s??"",@"^ToMe_ENGINE_LOG engine=[a-z0-9]{2,12} ev=(?:open|close)$"))return new{type="hookEngineLog",line=s};
    return null;
 }
 static int[] ChoiceRect(string field){
  var values=field.Split(',');if(values.Length!=4)return null;
  var rect=new int[4];for(int i=0;i<4;i++)if(!Int32.TryParse(values[i],out rect[i]))return null;
  return rect;
 }
 static bool EngineInfoSelfTest(){
  const string spike="ToMe_DRAWRUN engine=spikechunsoft line=1 tag=82d95b1c n=1 at=0 cells=36,388,32,32";
  if(EngineInfo(spike)==null||EngineInfo("ToMe_DRAWRUN engine=spikechunsoft clear=1")==null||EngineInfo(spike+new string('0',420))!=null)return false;
  const string logRow="ToMe_CHARS engine=unity line=3 hidden=1 sw=800 sh=600 vx=0 vy=0 vw=800 vh=600 n=1 rects=40,60,20,24 role=log id=Nlog:19_0 text=声";
  const string unityLine="ToMe_UNITYLINE cells\tline\t1\t1\t1280\t720\t24\tffffff\t0\t1\t100,500,24,24,54b2;";
  if(!Json.Serialize(EngineInfo("ToMe_RGSSLINE off: not in this game")).Contains("\"what\":\"run\"")||EngineInfo("ToMe_RGSSLINE on")!=null)return false;
  if(EngineInfo(unityLine)==null||EngineInfo("ToMe_UNITYLINE gone\tline\t1")==null||EngineInfo("ToMe_UNITYLINE who\t82b9;")==null||EngineInfo("ToMe_UNITYLINE on")!=null||EngineInfo("ToMe_UNITYLINE known")==null||EngineInfo("ToMe_DRAWRUN engine=artemis learned v=1 line=1.80.mw.adv_text whole=1")==null||EngineInfo(unityLine+new string('0',450))!=null)return false;
  if(EngineInfo(logRow)==null||EngineInfo(logRow.Replace("Nlog:","Other:"))!=null)return false;
  const string ui="UnityEngine.UI:UnityEngine.UI:Text:set_text:1:JIT:UNITY",line="駅に着いた。";
  const uint token=994590436u;
  UtageReadInfo("ToMe_UTAGE_READ "+token+" 1 9750252");
  if(TakeUtageRead("another stream",line)!=null||TakeUtageRead(ui,"次の駅。")!=null)return false;
  var seen=TakeUtageRead(ui,line+"\n");
  if(seen==null||!seen.Read||seen.Color!="#94c6ec"||TakeUtageRead(ui,line)!=null)return false;
  UtageReadInfo("ToMe_UTAGE_READ "+token+" 0 -1");
  var fresh=TakeUtageRead(ui,line);
  if(fresh==null||fresh.Read||fresh.Color!=null)return false;
  UtageReadInfo("ToMe_UTAGE_READ "+token+" 1 9750252");
  UtageReadInfo("ToMe_UTAGE_READ 2166136261 -1 -1");
  if(TakeUtageRead(ui,line)!=null)return false;
  var box=Json.Deserialize<Dictionary<string,object>>(Json.Serialize(EngineInfo("ToMe_NANICHOICE box\t01AF\ta\t800\t600\t100,90,300,150\t24\t0\t2\t140,100,164,124;164,100,188,124")));
  if(box==null||Convert.ToString(box["event"])!="box"||Convert.ToInt32(box["count"])!=2||Convert.ToInt32(box["size"])!=24)return false;
  var choice=Json.Deserialize<Dictionary<string,object>>(Json.Serialize(EngineInfo("ToMe_NANICHOICE add\t01AF\ta\tレイアを庇った")));
  if(Convert.ToString(choice["type"])!="hookNaninovelChoice"||Convert.ToString(choice["text"])!="レイアを庇った"||
     EngineInfo("ToMe_NANICHOICE remove\t01AF\ta")==null||EngineInfo("ToMe_NANICHOICE clear\t01AF")==null||
     EngineInfo("ToMe_NANICHOICE hide\t01AF")==null||EngineInfo("ToMe_NANICHOICE show\t01AF")==null||
     EngineInfo("ToMe_NANICHOICE add\t01AF\ta")!=null||EngineInfo("ToMe_NANICHOICE clear\tbad panel")!=null)return false;
  const string nitroRow="ToMe_DRAWRUN engine=nitroplus run=1 site=1 role=line win=1 n=2 x0=20 y0=18 x1=44 y1=18 hid=1 acp=932 raw=8140c4e3";
  var nitroRun=Json.Deserialize<Dictionary<string,object>>(Json.Serialize(EngineInfo(nitroRow)));
  if(nitroRun==null||Convert.ToString(nitroRun["type"])!="hookEngineDraw"||Convert.ToString(nitroRun["engine"])!="nitroplus"||
     Convert.ToString(nitroRun["line"])!=nitroRow||EngineInfo("ToMe_DRAWRUN engine=nitroplus on: diagnostic")!=null||
     EngineInfo(nitroRow+new string('a',500))!=null)return false;
  const string n2Row="ToMe_DRAWRUN engine=n2system end id=1 line=2";
  var n2Run=Json.Deserialize<Dictionary<string,object>>(Json.Serialize(EngineInfo(n2Row)));
  if(n2Run==null||Convert.ToString(n2Run["type"])!="hookEngineDraw"||Convert.ToString(n2Run["engine"])!="n2system"||
     Convert.ToString(n2Run["line"])!=n2Row||EngineInfo("ToMe_DRAWRUN engine=n2systems end id=1 line=2")!=null||
     EngineInfo(n2Row+new string('a',500))!=null)return false;
  const string aliceRow="ToMe_DRAWRUN engine=alicesoft ev=g m=3 hid=1 g=4001:0:1:120:560:28:28 text=\u3042";
  var aliceRun=Json.Deserialize<Dictionary<string,object>>(Json.Serialize(EngineInfo(aliceRow)));
  if(aliceRun==null||Convert.ToString(aliceRun["type"])!="hookEngineDraw"||Convert.ToString(aliceRun["engine"])!="alicesoft"||Convert.ToString(aliceRun["line"])!=aliceRow||
     EngineInfo("ToMe_DRAWRUN engine=alicesoft on: parts=PartsEngine@e86d0 log=AnteaterADVEngine@3db80")==null||EngineInfo("ToMe_DRAWRUN engine=alicesoft ev=gone ids=1,2")==null||EngineInfo("ToMe_DRAWRUN engine=alicesoft off: hook failed at 1")==null||
     EngineInfo(aliceRow+new string('a',1000))!=null)return false;
  var siglusRun=Json.Deserialize<Dictionary<string,object>>(Json.Serialize(EngineInfo("ToMe_DRAWRUN engine=siglus clear id=16b77234")));
  if(Convert.ToString(siglusRun["type"])!="hookEngineDraw"||Convert.ToString(siglusRun["engine"])!="siglus"||Convert.ToString(siglusRun["line"])!="ToMe_DRAWRUN engine=siglus clear id=16b77234"||
     EngineInfo("ToMe_DRAWRUN engine=siglus on: push e54a00")!=null||EngineInfo("ToMe_DRAWRUN engine=siglus off: no bracket check")!=null||EngineInfo("ToMe_DRAWRUN engine=siglus sel gone id=1")==null||EngineInfo("ToMe_DRAWRUN engine=siglus restored id=1616bce4")==null||EngineInfo("ToMe_DRAWRUN engine=siglus origin gone id=1")==null||EngineInfo("ToMe_DRAWRUN engine=siglus late run=17 ruby=0:2:ゆづき")==null||EngineInfo("ToMe_DRAWRUN engine=siglus window=0")==null||EngineInfo("ToMe_DRAWRUN engine=siglus window=1")==null||EngineInfo("ToMe_DRAWRUN engine=siglus origin id=1 ox=2 oy=3")==null||
     EngineInfo("ToMe_DRAWRUN engine=siglus run=1 role=line "+new string('a',1000))!=null)return false;
  foreach(string engine in new[]{"bgi","majiro","malie","nexas","reallive","softpal","advhd","fvp","nscripter","wolf","livemaker","dxlib","cmvs","ddsystem","lightvn","horkeye","med","qlie","luca","hunex","silky","rugp","gdi","keptglyphs"}){
   string row="ToMe_DRAWRUN engine="+engine+" body=3 at=0 canvas=1280,720 size=27 color=ffffffff pen=238,520,25;263,520,25 text=ドア";
   var run=Json.Deserialize<Dictionary<string,object>>(Json.Serialize(EngineInfo(row)));
   if(Convert.ToString(run["type"])!="hookEngineDraw"||Convert.ToString(run["engine"])!=engine||Convert.ToString(run["line"])!=row||
      EngineInfo("ToMe_DRAWRUN engine="+engine+" cleared=3")==null||EngineInfo(row.Replace(" body="," typing="))==null||EngineInfo(row.Replace(" body="," shown="))==null||EngineInfo("ToMe_DRAWRUN engine="+engine+" run=1 row=0 n=2 text=ドア")!=null)return false;}
  {string was=ProfileBodyStream,sel=Selected;try{Selected="";var body=new Candidate{name="EmbedBGI",embed=true,role=1};
   ProfileBodyStream="";if(FirstDialoguePiece(body,"……。"))return false;
   ProfileBodyStream="EmbedBGI:1";if(!FirstDialoguePiece(body,"……。")||FirstDialoguePiece(new Candidate{name="EmbedBGI",embed=true,role=0},"……。")||FirstDialoguePiece(new Candidate{name="BGI",embed=true,role=1},"……。"))return false;
   ProfileBodyStream="RealLive|avg3217d:1";if(!FirstDialoguePiece(new Candidate{name="avg3217d",role=1},"……。")||FirstDialoguePiece(new Candidate{name="avg3217d",role=3},"……。")||FirstDialoguePiece(new Candidate{name="avg3217d",role=0},"……。"))return false;
   ProfileBodyStream="EmbedBGI";if(!FirstDialoguePiece(body,"……。")||FirstDialoguePiece(new Candidate{name="EmbedBGI",embed=true,role=2},"……。"))return false;
   Selected="x";if(FirstDialoguePiece(body,"……。"))return false;
   /* RealLive: every caller has the same name; the first hidden character says which one is the dialogue */
   uint site=RealLiveDialogue;try{Selected="";ProfileBodyStream="RealLive";RealLiveDialogue=0;var type=new Candidate{name="RealLive",tp=new ThreadParam{ctx=0x9a595}};
    if(FirstDialoguePiece(type,"……。"))return false;string hit="MeguLit_SRCHIDE hit engine=reallive stream=415b00:9a595:19fd80 n=1";LearnRealLiveDialogue(hit,SourceHideStream(hit));
    if(RealLiveDialogue!=0x9a595||!FirstDialoguePiece(type,"……。")||FirstDialoguePiece(new Candidate{name="RealLive",tp=new ThreadParam{ctx=0xc2977}},"……。")||!RealLiveExtra("RealLive",new ThreadParam{ctx=0xc2977}))return false;
    RealLiveDialogue=0;ProfileBodyStream="";LearnRealLiveDialogue(hit,SourceHideStream(hit));if(RealLiveDialogue!=0)return false;
   }finally{RealLiveDialogue=site;RealLiveLearned=0;}
  }finally{ProfileBodyStream=was;Selected=sel;}}
  foreach(string ready in new[]{"bgi","majiro","siglus","mages","malie","nexas","reallive","softpal","advhd","fvp","nscripter","wolf","livemaker","dxlib","cmvs","ddsystem","lightvn","horkeye","med","qlie","luca","hunex","silky","rugp","gdi","keptglyphs"}){var said=Json.Deserialize<Dictionary<string,object>>(Json.Serialize(EngineInfo("ToMe_DRAWRUN engine="+ready+" ready")));
   if(said==null||Convert.ToString(said["type"])!="hookEngineDraw"||Convert.ToString(said["engine"])!=ready||Convert.ToString(said["line"])!="ToMe_DRAWRUN engine="+ready+" ready")return false;}
  if(EngineInfo("ToMe_DRAWRUN engine=bgi ready ")!=null||EngineInfo("ToMe_DRAWRUN engine=reallive ready stream=own")==null)return false;
  {var found=Json.Deserialize<Dictionary<string,object>>(Json.Serialize(EngineInfo("ToMe_DRAWRUN engine=dxlib found")));if(found==null||Convert.ToString(found["type"])!="hookEnginePackage"||Convert.ToString(found["engine"])!="dxlib"||EngineInfo("ToMe_DRAWRUN engine=lightvn found")==null||EngineInfo("ToMe_DRAWRUN engine=horkeye found")==null||EngineInfo("ToMe_DRAWRUN engine=med found")==null||EngineInfo("ToMe_DRAWRUN engine=qlie found")==null||EngineInfo("ToMe_DRAWRUN engine=luca found")==null||EngineInfo("ToMe_DRAWRUN engine=hunex found")==null||EngineInfo("ToMe_DRAWRUN engine=silky found")==null||EngineInfo("ToMe_DRAWRUN engine=gdi found")==null||EngineInfo("ToMe_DRAWRUN engine=keptglyphs found")==null||EngineInfo("ToMe_DRAWRUN engine=gdi learned v=1 at=1a2b,60 w=800")==null||EngineInfo("ToMe_DRAWRUN engine=keptglyphs learned none")==null||EngineInfo("ToMe_DRAWRUN engine=gdi lost")==null||EngineInfo("ToMe_DRAWRUN engine=bgi learned v=1 at=16,12,300,560,800,116,9ef88;0,0,1,-2,8,9,a")==null||EngineInfo("ToMe_DRAWRUN engine=qlie learned v=1 at=304,919,42,1920,1080")==null||EngineInfo("ToMe_DRAWRUN engine=lightvn learned v=1 at=139.0,600.0,167.0,628.0 em=30.0 canvas=1280,720")==null||EngineInfo("ToMe_DRAWRUN engine=majiro learned none")!=null||EngineInfo("ToMe_DRAWRUN engine=gdi learned v=1 a=\"b\"")!=null||EngineInfo("ToMe_DRAWRUN engine=wolf found")!=null)return false;}
  var mages=Json.Deserialize<Dictionary<string,object>>(Json.Serialize(EngineInfo("ToMe_DRAWRUN engine=mages ev=clear page=0 seq=1")));
  if(Convert.ToString(mages["type"])!="hookEngineDraw"||Convert.ToString(mages["line"])!="ToMe_DRAWRUN engine=mages ev=clear page=0 seq=1"||EngineInfo("ToMe_DRAWRUN engine=yuris run=1")!=null)return false;
  string yurisBody="ToMe_DRAWRUN engine=yuris body=3 at=0 layer=1a2b3c size=20,21 canvas=800,600 pen=62,484;83,484 text=ドア";
  var yurisRun=Json.Deserialize<Dictionary<string,object>>(Json.Serialize(EngineInfo(yurisBody)));
  if(Convert.ToString(yurisRun["type"])!="hookEngineDraw"||Convert.ToString(yurisRun["engine"])!="yuris"||Convert.ToString(yurisRun["line"])!=yurisBody||EngineInfo(yurisBody+new string('0',490))!=null)return false;
  {bool was=ProfileYurisBody;string sel=Selected;try{Selected="";var message=new Candidate{name="EmbedYURISMessage",embed=true};
   ProfileYurisBody=false;if(FirstDialoguePiece(message,"――…………。"))return false;
   ProfileYurisBody=true;if(!FirstDialoguePiece(message,"――…………。")||FirstDialoguePiece(new Candidate{name="YU-RIS2",embed=true},"――…………。")||FirstDialoguePiece(new Candidate{name="EmbedYURISMessage"},"――…………。"))return false;
   Selected="x";if(FirstDialoguePiece(message,"――…………。"))return false;}finally{ProfileYurisBody=was;Selected=sel;}}
  if(EngineInfo("ToMe_DRAWRUN engine=cs2 plane=off")==null||EngineInfo("ToMe_DRAWRUN engine=cs2 plane=on")!=null)return false;
  var layout=Json.Deserialize<Dictionary<string,object>>(Json.Serialize(EngineInfo("ToMe_CS2_LAYOUT line=3 token=11 x0=230 y0=160 x1=800 y1=190 size=28 n=30 hidden=1 color=ffffe2b0")));
  var p=Json.Deserialize<Dictionary<string,object>>(Json.Serialize(EngineInfo("ToMe_TEXTPOS engine=cs2_screen_v1 line=2 x0=28 y0=43 x1=306 y1=74 size=28 n=20 token=4294967295")));
  var page=Json.Deserialize<Dictionary<string,object>>(Json.Serialize(EngineInfo("ToMe_PAGE engine=cs2 line=2 same=1 token=4294967295")));
  var hide=Json.Deserialize<Dictionary<string,object>>(Json.Serialize(EngineInfo("ToMe_DIALOG engine=cs2 visible=0")));
  var show=Json.Deserialize<Dictionary<string,object>>(Json.Serialize(EngineInfo("ToMe_DIALOG engine=cs2 visible=1")));
  {var stood=Json.Deserialize<Dictionary<string,object>>(Json.Serialize(EngineInfo("ToMe_SCRIPT engine=krkr stopped=1 ran=0")));if(Convert.ToString(stood["type"])!="hookScript"||!true.Equals(stood["stopped"])||!false.Equals(stood["ran"])||EngineInfo("ToMe_SCRIPT engine=krkr stopped=2 ran=0")!=null)return false;}
  var layerHidden=Json.Deserialize<Dictionary<string,object>>(Json.Serialize(EngineInfo("ToMe_ARTEMIS_LAYER ev=visible id=900 value=0")));
  var layerGone=Json.Deserialize<Dictionary<string,object>>(Json.Serialize(EngineInfo("ToMe_ARTEMIS_LAYER ev=del id=900")));
  var layerBoot=Json.Deserialize<Dictionary<string,object>>(Json.Serialize(EngineInfo("ToMe_ARTEMIS_LAYER ev=boot")));
  if(Convert.ToString(layerHidden["type"])!="hookArtemisLayer"||Convert.ToString(layerHidden["ev"])!="visible"||Convert.ToString(layerHidden["id"])!="900"||Convert.ToBoolean(layerHidden["visible"])||
     Convert.ToString(layerGone["ev"])!="del"||Convert.ToString(layerGone["id"])!="900"||layerGone.ContainsKey("visible")||Convert.ToString(layerBoot["ev"])!="boot"||layerBoot.ContainsKey("id")||
     EngineInfo("ToMe_ARTEMIS_LAYER hooks installed")!=null||EngineInfo("ToMe_ARTEMIS_LAYER ev=visible id=900 value=2")!=null||EngineInfo("ToMe_ARTEMIS_LAYER ev=del id=9 00")!=null)return false;
  var engineRow=Json.Deserialize<Dictionary<string,object>>(Json.Serialize(EngineInfo("ToMe_ENGINE_TEXT engine=demo ev=text role=name id=1 x=228 y=578 size=24 canvas=1280x720 hidden=1 text=咲")));
  {var log=EngineInfo("ToMe_ENGINE_LOG engine=yuris ev=open");if(log==null||Convert.ToString(Json.Deserialize<Dictionary<string,object>>(Json.Serialize(log))["type"])!="hookEngineLog"||EngineInfo("ToMe_ENGINE_LOG engine=yuris ev=close")==null||EngineInfo("ToMe_ENGINE_LOG engine=yuris ev=opened")!=null||EngineInfo("ToMe_ENGINE_LOG engine=Yuris ev=close")!=null||EngineInfo("ToMe_ENGINE_LOG engine=yuris ev=open x")!=null)return false;}
  if(Convert.ToString(engineRow["type"])!="hookEngineText"||Convert.ToString(engineRow["line"])!="ToMe_ENGINE_TEXT engine=demo ev=text role=name id=1 x=228 y=578 size=24 canvas=1280x720 hidden=1 text=咲"||
     EngineInfo("ToMe_ENGINE_TEXT engine=demo commands found")!=null||EngineInfo("ToMe_ENGINE_TEXT engine=demo on")!=null||EngineInfo("ToMe_ENGINE_TEXT engine=demo ev=text "+new string('a',400))!=null)return false;
  var penLine="ToMe_NSCRIPTER_POS line=3 x0=26 y0=50 x1=390 y1=76 size=24 n=14 canvas=640x480";
  var pen=Json.Deserialize<Dictionary<string,object>>(Json.Serialize(EngineInfo(penLine)));
  if(Convert.ToString(pen["type"])!="hookNscripterPos"||Convert.ToString(pen["line"])!=penLine||EngineInfo("ToMe_NSCRIPTER pen: col=1 row=2")!=null||EngineInfo("ToMe_NSCRIPTER_POS "+new string('1',200))!=null)return false;
  return Convert.ToString(layout["engine"])=="cs2_screen_v2"&&Convert.ToString(layout["color"])=="#b0e2ff"&&Convert.ToBoolean(layout["replacementRequested"])&&Convert.ToInt64(layout["y1"])==190&&Convert.ToString(p["type"])=="hookTextPos"&&Convert.ToInt64(p["token"])==4294967295L&&Convert.ToInt64(p["x1"])==306&&Convert.ToString(page["type"])=="hookPage"&&Convert.ToBoolean(page["same"])&&!Convert.ToBoolean(hide["visible"])&&Convert.ToBoolean(show["visible"])&&EngineInfo("ToMe_TEXTPOS_DUMP engine=cs2 line=1 record=1234")==null;
 }
 static Exception InjectorFailure(string stderr){
  // A previous load may already have delivered OnConnect for this PID.
  // Only that live connection wins over a late negative load result.
  if(Connected&&!Quit&&stderr=="Game could not load LunaHook DLL")return null;
  var error=Regex.Match(stderr,@"\AWin32 code=([0-9]+)\r?\n");
  int code;
  if(error.Success&&Int32.TryParse(error.Groups[1].Value,out code))
   return new Win32Exception(code,"LunaHook 加载失败："+stderr.Substring(error.Length));
  return new Exception("LunaHook 加载失败："+stderr);
 }
 public static int Main(string[] args){
  CaptureSchedule.Diagnostic=Diagnostic;
  Console.OutputEncoding=new System.Text.UTF8Encoding(false);Console.InputEncoding=new System.Text.UTF8Encoding(false);
  if(args.Length==1&&args[0]=="--self-test"){
   const string loadFailed="Game could not load LunaHook DLL";
   if(InjectorFailure(loadFailed)==null)return 3;
   if(!ScriptWindowSelfTest()){Console.Error.WriteLine("FAIL a script stop kept after the profile dropped #window");return 3;}
   Connected=true;
   try{
    if(InjectorFailure(loadFailed)!=null){Console.Error.WriteLine("FAIL late loader result drops an established game connection");return 3;}
    if(InjectorFailure("Win32 code=5\r\nUnable to open bound game")==null)return 3;
   }finally{Connected=false;}
   var injectorFailure=InjectorFailure("Win32 code=5\r\nUnable to open bound game") as Win32Exception;if(injectorFailure==null||injectorFailure.NativeErrorCode!=5||!injectorFailure.Message.EndsWith("Unable to open bound game")||InjectorFailure("legacy injector error") is Win32Exception)throw new Exception("Injector failure protocol mismatch");{var self=BridgeElevated();if(self==null||!Equals(ProcessElevated((uint)Process.GetCurrentProcess().Id),self)){Console.Error.WriteLine("FAIL token elevation of a process cannot be read");return 3;}}if(!ReaderFlushSelfTest()){Console.Error.WriteLine("FAIL reader flush for per-character streams");return 3;}if(!StreamProbeSelfTest()){Console.Error.WriteLine("FAIL fresh text-stream probe");return 3;}if(!LineWritebackSelfTest()){Console.Error.WriteLine("FAIL a line written back in pieces");return 3;}if(!AutoSelectSkipSelfTest()){Console.Error.WriteLine("FAIL profile autoSelectSkip");return 3;}if(!FirstSentenceSelfTest()){Console.Error.WriteLine("FAIL profile firstSentence");return 3;}if(!HookNameSelfTest()){Console.Error.WriteLine("FAIL a hook put back keeps its name");return 3;}if(!FirstReadSelfTest()){Console.Error.WriteLine("FAIL first line of a read-only stream");return 3;}if(!SoleCandidateSelfTest()){Console.Error.WriteLine("FAIL lone stream autoSelectSkip");return 3;}if(!LateSkipSelfTest())return 3;if(!HookTarget.LanguageSelfTest()){Console.Error.WriteLine("FAIL text language hide policy");return 3;}if(!TextPathCanary.SelfTest()){Console.Error.WriteLine("FAIL text path canary");return 3;}if(!HookSignature.SelfTest()){Console.Error.WriteLine("FAIL hook signature relocation");return 3;}if(!GpuCanarySelfTest()){Console.Error.WriteLine("FAIL gpu hide crash canary");return 3;}if(!ShortHideSelfTest()){Console.Error.WriteLine("FAIL short dialogue hide");return 3;}if(!NumberedSelfTest()){Console.Error.WriteLine("FAIL numbered options");return 3;}if(!LabelEmbedSelfTest()){Console.Error.WriteLine("FAIL label: a writable stream keeps its embed after a label line, and a short all-hiragana line the reader shows is hidden");return 3;}if(!KeepStreamSelfTest()){Console.Error.WriteLine("FAIL profile keepStream");return 3;}if(!LogStreamSelfTest()){Console.Error.WriteLine("FAIL profile logStreamLines");return 3;}if(!SetterStreamSelfTest()){Console.Error.WriteLine("FAIL Unity setter caller join");return 3;}if(!SetterCallsSelfTest()){Console.Error.WriteLine("FAIL Unity setter calls split");return 3;}if(!GlyphPieceSelfTest()){Console.Error.WriteLine("FAIL profile embedGlyphPieces");return 3;}if(!GlyphUseSelfTest()){Console.Error.WriteLine("FAIL glyph use");return 2;}if(!GdiWatchSelfTest()){Console.Error.WriteLine("FAIL gdi watch");return 2;}if(!StripCodesSelfTest()){Console.Error.WriteLine("FAIL profile stripCodes");return 3;}if(!MovieCueSelfTest()){Console.Error.WriteLine("FAIL profile movieCues");return 3;}if(!HistoryCurrentSelfTest()){Console.Error.WriteLine("FAIL stream history after a live line");return 3;}if(!InterleaveSelfTest()){Console.Error.WriteLine("FAIL interleaved twin of a short clean line");return 3;}if(!TwinSelfTest()){Console.Error.WriteLine("FAIL japanese twins: the line or a typewriter buffer of it, a Unity text setter, at most two twins");return 3;}if(!TwinAnswerSelfTest()){Console.Error.WriteLine("FAIL japanese twin answers: left alone when not let through or the text window is hidden, three twins are cover mode for this run and four are remembered, twins off in cover mode and when another stream is selected");return 3;}if(!ChineseHideSelfTest()){Console.Error.WriteLine("FAIL Chinese hide paths");return 3;}if(!SkipSelfTest()){Console.Error.WriteLine("FAIL skip key: hide layers must stand down on every press");return 3;}if(!GlyphLeakSelfTest()){Console.Error.WriteLine("FAIL glyph pass-through leak: a cache report or a line with unblanked glyphs takes the proof back for good");return 3;}if(!GiveWaySelfTest()){Console.Error.WriteLine("FAIL hide layers give way: write-back, engine, font and GPU layer off together, proof kept, nothing counted while away");return 3;}if(!EngineAllSelfTest()){Console.Error.WriteLine("FAIL engine pass-through: one trial line while the engine hide is on, ended by an unconfirmed next line, proven by a hidden=1 confirmation");return 3;}if(!ProfileSelfTest()){Console.Error.WriteLine("FAIL profile engineTrial: a game diff turns the engine pass-through off, changes the unconfirmed count and the click window; no diff = kernel rule");return 3;}if(!GlyphAllSelfTest()){Console.Error.WriteLine("FAIL glyph pass-through: a writable stream is written back hidden until a layer is proven to hide it");return 3;}if(!Sact2SpeechSelfTest()){Console.Error.WriteLine("FAIL SACT2 dialogue context");return 3;}if(!SameHookSelfTest()){Console.Error.WriteLine("FAIL same-hook follow: a burst of old lines (LOG page) is never followed, lines paced like reading are");return 3;}if(!GlyphFontBlankSelfTest()){Console.Error.WriteLine("FAIL hide.glyphFontBlank: only a whole pixel size turns the font blank, and only while replacement is on");return 3;}if(!RawBlankSelfTest()){Console.Error.WriteLine("FAIL hide.rawBlank: only a hidden answer of a plain write-back stream carries the merge marker, and only with the key on");return 3;}if(!LearnedSelfTest()){Console.Error.WriteLine("FAIL learned verdict: a learned cannot-hide record from another bridge build is tried again");return 3;}if(!EmbedTextPolicy.GuardSelfTest()){Console.Error.WriteLine("FAIL write guard");return 3;}{string mk=EmbedTextPolicy.Mark("今日はいい天気だね。\n明日もABC？");if(mk!="・・・・・・・・・・\n・・・･･･・"){Console.Error.WriteLine("FAIL text marks: "+mk);return 3;}}if(!EmbedTextPolicy.Label("選択ライン")||!EmbedTextPolicy.Label("女中のテーマピアノソロ")||EmbedTextPolicy.Label("「はい」")||EmbedTextPolicy.Label("薄暗さは女中だけにあるのではない。"))throw new Exception("Label lines");if(!Interleaves("どうかどわうたかどくしどわうかのうわた手かくしをわたの離た手くしをさくのなし手を離いのさで手な離いをいさでて離ないくさい","どうかわたくしの手を離さないでいてくださいまし。".Replace("。",""))||Interleaves("どうかわたくしの手を離さないでいてくださいまし。","どうかわたくしの手を離さないでいてくださいまし。")||Interleaves("そうすれば、歴史の波に攫われてしまうこともありませんわ。そうすれば","そうすれば、"))throw new Exception("Interleave detection");if(!IsSharedResourceStream("EmbedLeaf")||!IsSharedResourceStream("leaf")||IsSharedResourceStream("EmbedBGI"))throw new Exception("Shared hook safety policy mismatch");foreach(var bad in new[]{"grp.pak","grp,bg001","data\\grp\\a.tga","ToneCurve","BG01"})if(IsDialogueText(bad))throw new Exception("Leaf resource string treated as dialogue: "+bad);foreach(var good in new[]{"「やっと来たね」","そうですね……","冬弥は小さく頷いた。"})if(!IsDialogueText(good))throw new Exception("Leaf dialogue rejected: "+good);if(!EmbedSourceBatch.SelfTest()||!EmbedSourceBatch.ArtemisQuoteSelfTest()||!ArtemisIetPages.SelfTest()||!EmbedTextPolicy.SelfTest()||IsErrorDialog("CLANNAD HD ゲームを終了しますか？ はい いいえ")||!IsErrorDialog("CLANNAD HD 名前フラグ名が短すぎます")||!IsErrorDialog("コマンドが不正です。(global)")||!IsErrorDialog("string too long"))throw new Exception("Default embed text policy mismatch");if(!EngineInfoSelfTest()||!NaninovelUiSelfTest())throw new Exception("Engine telemetry protocol mismatch");if(!PageSelfTest())throw new Exception("Page position protocol mismatch");if(Marshal.SizeOf(typeof(ThreadParam))!=32||Marshal.OffsetOf(typeof(ThreadParam),"addr").ToInt32()!=8)throw new Exception("LunaHook ABI mismatch");if(!KrkrNoKagSelfTest())throw new Exception("KiriKiri no-KAG DrawText gate mismatch");if(!KrkrPackageSelfTest())throw new Exception("KiriKiri package detection mismatch");if(!DrawSkipSelfTest())throw new Exception("KiriKiri source no-draw mismatch");if(!SourceHideSelfTest())throw new Exception("engine source hide hit mismatch");if(!YurisFoldSelfTest())throw new Exception("YU-RIS glyph repeat fold mismatch");if(!LittlecheeseStartupSelfTest())return 3;if(!FirstGlyphSelfTest()){Console.Error.WriteLine("FAIL first-glyph context and short quoted first line");return 3;}if(!CmvsFirstGlyphFlowSelfTest())return 3;if(!StoryAnnounceSelfTest())return 3;Console.WriteLine("PASS LunaHook C ABI: ThreadParam 32 bytes, uint64 aligned at 8, cdecl callbacks; engine position/page/visibility protocol; no game attached");return 0;}
  if(args.Length==1&&args[0]=="--overlay-gate-self-test"){string failure=OverlayGate.SelfTest();if(failure!=""){Console.Error.WriteLine("FAIL overlay gate: "+failure);return 3;}Console.WriteLine("PASS overlay gate: a menu or focus hand-over never gives the text back to the game; a game window that was replaced is followed");return 0;}
  if(args.Length==1&&args[0]=="--history-lock-self-test"){string f=HistoryLockSelfTest();if(f!=""){Console.Error.WriteLine("FAIL history lock: "+f);return 3;}Console.WriteLine("PASS history lock: a stream selected inside an output callback does not stop the pipe reader");return 0;}
  if(args.Length==1&&args[0]=="--output-nonblock-self-test"){string f=OutputNonblockSelfTest();if(f!=""){Console.Error.WriteLine("FAIL output nonblock: "+f);return 3;}Console.WriteLine("PASS output nonblock: Emit returns at once while MeguLit's stdout is stuck; lines arrive in order once it reads again");return 0;}
  if(args.Length==1&&args[0]=="--runtime-choice-self-test")return RuntimeChoiceSelfTest();if(args.Length==1&&args[0]=="--adapt-hook-self-test")return AdaptHookSelfTest();if(args.Length==1&&args[0]=="--source-frame-self-test"){if(!HookSourceFrames.SelfTest()||!EmbedSourceBatch.SelfTest()||!EmbedSourceBatch.ArtemisQuoteSelfTest())return 3;Console.WriteLine("PASS complete source frames, fragmented frames, repeated callbacks and intentional repetition");return 0;}
  if(args.Length==1&&args[0]=="--island-policy-self-test"){
   ThreadParam t;string code="EXHSXF@3AF0:ISLAND.exe";
   if(!TryIslandThread(true,123,0x503af0,code,out t)||t.processId!=123||t.addr!=0x503af0||t.ctx!=0||t.ctx2!=1)throw new Exception("ISLAND scenario role pre-arm mismatch");
   if(TryIslandThread(false,123,0x503af0,code,out t)||TryIslandThread(true,123,0x503af1,code,out t)||TryIslandThread(true,123,0x503af0,"HS@other",out t))throw new Exception("Unverified ISLAND stream was pre-armed");
   if(!InitialReplacement(new[]{"1","2","ISLAND","3"})||InitialReplacement(new[]{"1","2","ISLAND","3","--read-only"})||!InitialReplacement(new[]{"1","2","ISLAND","3","--official-embed"}))throw new Exception("Initial replacement mode mismatch");
   Console.WriteLine("PASS ISLAND pre-arm policy: exact adapter, scenario role, fresh process, read-only and initial replacement before injection; no game attached");return 0;
  }
  ProfileFromEnv();IntPtr module=IntPtr.Zero;
  try{
   string folder=AppDomain.CurrentDomain.BaseDirectory;/* the ISLAND runtime and its hook hide the text inside the engine for the reading overlay; with the capture compositor (dot mode from spawn) ISLAND is treated as any CatSystem2 game, so the glyph dots hide the text and MeguLit can find and redraw the lines */KnownIsland=IsSupportedIsland(args)&&GlyphMode!="dot";string root=ChooseRuntime(Path.GetFullPath(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"..","runtime")),args.Length==4&&String.Equals(args[2],"euphoriaHD",StringComparison.OrdinalIgnoreCase),KnownIsland,IsSupportedSteinsGate(args),IsSiglusProcess(args));if(File.Exists(Path.Combine(root,"MeguLitHost64.dll")))Host="MeguLitHost64.dll";OfficialRuntime=String.Equals(Path.GetFileName(root),"hook-readonly",StringComparison.OrdinalIgnoreCase);module=Probe(root);
   if(args.Length==1&&args[0]=="--probe"){Emit(new{type="probe",available=true,exports=Exports.Length});return 0;}
   if(args.Length!=4&&!(args.Length==5&&(args[4]=="--read-only"||args[4]=="--official-embed")))throw new Exception("Expected explicitly bound game PID, window, process name and start time");ReplacementEnabled=InitialReplacement(args);Pid=UInt32.Parse(args[0]);SyncNameSpan();SyncGdiWatch();HookTarget.Validate(Pid,args[1],args[2],args[3]);GameWindow=new IntPtr(Int64.Parse(args[1]));ProcessStarted=args[3];BoundProcess=args[2];if(KnownIsland)Emit(new{type="hookEngineFeature",framework="cs2"});if(GpuDrawProbe)WaitHook=new WaitRenderHook(Pid,args[1],BoundProcess,ProcessStarted,Emit);
   try{var saved=Json.Deserialize<Dictionary<string,object>>(File.ReadAllText(Under("cache","hook-session.json")));if(Convert.ToUInt32(saved["pid"])==Pid&&Convert.ToString(saved["started"])==ProcessStarted)Resume=saved;}catch{}
    /* E520 (user: a game that embedded before must replace its very first line after a restart): the memory is loaded in read-only starts too (the reader starts read-only while it decides whether to pre-check the screen) and announced, so the reader skips its warm-up and switches replacement on before the first line */if(Resume==null)try{string mf=MemoryFile();if(mf!=""&&File.Exists(mf)){Resume=Json.Deserialize<Dictionary<string,object>>(File.ReadAllText(mf));FromMemory=true;RememberedCode=Convert.ToString(Resume["code"])??"";Diagnostic("stream memory loaded "+Convert.ToString(Resume["name"])+" "+Convert.ToString(Resume["code"]));Emit(new{type="hookMemory",name=Convert.ToString(Resume["name"]),code=Convert.ToString(Resume["code"])});}}catch{Resume=null;FromMemory=false;}if(Resume==null&&!FromMemory)CrossMemory=OtherBuildMemory();LoadReadMemory();
   if(KnownIsland&&Resume!=null&&(Convert.ToString(Resume["name"])!="EmbedToMeCS2_DrawPreserve"||Convert.ToString(Resume["addr"])!="503af0"||Convert.ToString(Resume["ctx"])!="0"||Convert.ToString(Resume["ctx2"])!="1"))Resume=null;
   if(MagesAddress!=0&&Resume!=null&&Convert.ToString(Resume["name"] )!="EmbedMAGES_SteinsGate")Resume=null;
   IntPtr process=OpenProcess(0x1000,false,Pid);if(process==IntPtr.Zero)throw new Win32Exception(Marshal.GetLastWin32Error(),"无法读取绑定游戏的位数");bool wow;try{if(!IsWow64Process(process,out wow))throw new Win32Exception(Marshal.GetLastWin32Error(),"无法识别游戏位数");}finally{CloseHandle(process);}string bit=Environment.Is64BitOperatingSystem&&!wow?"64":"32";
   string adaptHook=AdaptHook(root,bit),hook=adaptHook??(File.Exists(Path.Combine(root,"MeguLitHook"+bit+".dll"))?Path.Combine(root,"MeguLitHook"+bit+".dll"):Path.Combine(root,"LunaHook"+bit+".dll")),loader=Path.Combine(folder,"HookInjector"+bit+".exe");if(!File.Exists(hook)||!File.Exists(loader))throw new Exception("缺少当前游戏所需的 LunaHook"+bit+".dll 或注入组件");
   FlushDiagnostics();try{string diagnostic=Under("logs","hook-diagnostics.log");if(File.Exists(diagnostic)){string archived=Under("logs","hook-diagnostics-"+DateTime.UtcNow.ToString("yyyyMMdd-HHmmss-fff")+".log");File.Move(diagnostic,archived);}}catch{}Diagnostic("runtime "+root);StartHoldFind();
   ProcessEvent connected=OnConnect,disconnected=OnDisconnect;CreateEvent create=OnCreate;DestroyEvent destroy=OnDestroy;OutputEvent output=OnOutput;InfoEvent info=(t,s)=>{StartHoldTouch();if(InsertInfo(s))LiveSave();UnityLinesInfo(s);if(GuestInfo(s)||UtageReadInfo(s)||HigurashiSceneInfo(s)||NaninovelDrops.AcceptNative(s))return;Diagnostic("info "+t+" "+s);var match=System.Text.RegularExpressions.Regex.Match(s??"",@"(?:Euphoria474_DRAW skip|ToMeSG_EMBED cleared) #(\d+)");if(match.Success)Emit(new{type="hookRender",count=Int64.Parse(match.Groups[1].Value),at=DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()});
    // Where the game draws the current line, in the engine's own units (ToMeTextPos.h); MeguLit maps it to the screen.
    var engineInfo=EngineInfo(s);if(engineInfo!=null)Emit(engineInfo);if((s??"").StartsWith("ToMe_DRAWRUN engine=",StringComparison.Ordinal)&&(s.EndsWith(" ready",StringComparison.Ordinal)||s.EndsWith(" ready stream=own",StringComparison.Ordinal))&&!EngineLayoutReady){EngineLayoutReady=true;lock(Gate)FlushFit();}if((s??"").StartsWith("MeguLit_GDIHIDE hit",StringComparison.Ordinal))GdiHideHit(s.Substring(20));if((s??"").StartsWith("MeguLit_SRCHIDE hit",StringComparison.Ordinal))SourceHideHit(s);if((s??"").StartsWith("MeguLit_MARKS hit",StringComparison.Ordinal))MarksHit(s.Substring(18));if((s??"").StartsWith("MeguLit_DRAWSKIP ready",StringComparison.Ordinal))DrawSkipReady(s);if((s??"").StartsWith("MeguLit_DRAWSKIP drawn",StringComparison.Ordinal))DrawSkipDrawn(s);else if((s??"").StartsWith("MeguLit_DRAWSKIP hit",StringComparison.Ordinal))DrawSkipHit(s);};InsertEvent insert=OnInsert;EmbedEvent embed=OnEmbed;QueryEvent query=s=>IntPtr.Zero;GameEvent game=GuestGame;Keep.AddRange(new Delegate[]{connected,disconnected,create,destroy,output,info,insert,embed,query,game});
   if(GenericHookStart())WaitStartupSettled(Pid);
   Luna_Settings(180,Codepage,4000,4000,false);Luna_Start(connected,disconnected,create,destroy,output,info,insert,embed,query,game);QuickVanishCheck();Started=true;SessionStart=DateTime.UtcNow;Luna_ConnectProcess(Pid);Emit(new{type="hookProcess",path=HookTarget.ExePath});
   GameStart=args.Length>3?args[3]:"";Reattach=!Luna_CheckIfNeedInject(Pid);if(Reattach){Diagnostic("reattach: LunaHook already in this process");/* the DLL can connect before this line (OnConnect then saw Reattach unset): run it here too, ReattachDone keeps it once */if(Connected)ReattachHooks();}if(!Reattach){var start=new ProcessStartInfo(loader,Pid+" "+args[1]+" \""+args[2]+"\" "+args[3]+" \""+hook+"\""){UseShellExecute=false,CreateNoWindow=true,RedirectStandardError=true};using(var child=Process.Start(start)){/* #468 (寒蝉 rig: injection into a Unity game still starting took over 12 s; the bridge was silent, MeguLit ended it mid-handshake and the DLL never connected again): a heartbeat every second while the loader works (alive, not attached), 45 s before giving up, and the time it took in the log */var injectAt=DateTime.UtcNow;while(!child.WaitForExit(1000)){Emit(new{type="hookHeartbeat",phase="injecting"});if((DateTime.UtcNow-injectAt).TotalSeconds>45)throw new Exception("LunaHook 加载超时");}Diagnostic("inject took "+(int)(DateTime.UtcNow-injectAt).TotalMilliseconds+" ms");/* MeguLit counts hook failures against the adapt component only after this (adapt-components.cjs hookLoaded) */if(child.ExitCode==0&&adaptHook!=null)Emit(new{type="hookAdaptComponent",file=Path.GetFileName(adaptHook)});if(child.ExitCode!=0){
    var failure=InjectorFailure(child.StandardError.ReadToEnd().Trim());
    if(failure!=null)throw failure;
    Diagnostic("loader failed after game connected; retaining live connection");
   }}}
   try{if(GameProcess==null)GameProcess=Process.GetProcessById((int)Pid);}catch{}try{string mp=MemoryPath();if(mp!="")LoadReaderTypewriters(mp);if(mp!="")TextPathCanary.Init(Path.Combine(Path.GetDirectoryName(Path.GetDirectoryName(mp)),"text-paths",Path.GetFileName(mp)));}catch(Exception e){Diagnostic("text path canary "+e.Message);}
   PreArmSignature();
   KrkrText(bit,loader,args);
   RenpyText(bit,loader,args);
   RgssReady=true;RgssText();
   FontProbe(bit,loader,args);
   if(GpuDrawProbe)GpuHide(bit,loader,args);
   ScnCapture(bit,loader,args);
   RuntimeDump(bit,loader,args);
   new Thread(Input){IsBackground=true}.Start();DateTime until=DateTime.UtcNow.AddSeconds(15);while(!Quit){if(!Connected&&DateTime.UtcNow>until)throw new Exception("LunaHook 未连接当前游戏");if(WaitHook!=null)WaitHook.Tick();GpuHold(DateTime.UtcNow);StartHoldTick();Heartbeat();SyncEmbedGeneration();Thread.Sleep(40);}return 0;
  }catch(Win32Exception e){if(e.NativeErrorCode==5)Emit(new{type="hookError",hookActive=false,hookMessage=e.Message,code=e.NativeErrorCode,gameElevated=ProcessElevated(Pid),bridgeElevated=BridgeElevated()});else Emit(new{type="hookError",hookActive=false,hookMessage=e.Message,code=e.NativeErrorCode});return 1;
  }catch(Exception e){Emit(new{type="hookError",hookActive=false,hookMessage=e.Message});return 1;}
  finally{StartHoldEnd("the bridge stops");lock(Gate)EndGdiPages();if(WaitHook!=null)WaitHook.Dispose();if(Started){try{QuickVanishNote();}catch{}try{Deactivate("bridge-shutdown");Luna_DetachProcess(Pid);}catch{}}GC.KeepAlive(Keep);/* Keep loaded native code alive until process exit: native worker callbacks may still be returning. */}
 }
}

// A HookBridge process attaches to one game and exits on disconnect.
sealed class NaninovelDropLog {
 const int SessionLimit = 300, MinuteLimit = 5;
 const string NativePrefix = "MeguLit_NANINOVEL_DROP ";
 const string UnitySuffix = ":JIT:UNITY";
 static readonly Regex Rvas = new Regex(@"\A[0-9a-f]{1,16}(?:,[0-9a-f]{1,16}){0,3}\z");
 readonly object gate = new object();
 readonly Dictionary<string, Queue<long>> recent = new Dictionary<string, Queue<long>>(StringComparer.Ordinal);
 readonly Dictionary<string, List<SetterSample>> samples = new Dictionary<string, List<SetterSample>>(StringComparer.Ordinal);
 readonly Func<long> clock;
 int count, sampleCount;

 sealed class SetterSample {
  public long at;
  public int length, component;
  public ulong signature;
  public string gameAssemblyRvas;
 }

 public NaninovelDropLog(Func<long> clock = null) {
  this.clock = clock ?? Stopwatch.GetTimestamp;
 }

 public bool AcceptNative(string line) {
  if (line == null || !line.StartsWith(NativePrefix, StringComparison.Ordinal)) return false;
  if (Volatile.Read(ref count) >= SessionLimit || line.Length > 256) return true;
  string[] parts = line.Substring(NativePrefix.Length).Split(' ');
  int length, component;
  ulong signature;
  if (parts.Length != 5 || !Int32.TryParse(parts[1], out length) || length <= 0 ||
      !UInt64.TryParse(parts[2], System.Globalization.NumberStyles.HexNumber, null, out signature) ||
      !Int32.TryParse(parts[3], out component) || component < 0 || component > SessionLimit ||
      (parts[4] != "-" && !Rvas.IsMatch(parts[4]))) return true;
  lock (gate) {
   if (sampleCount >= SessionLimit) return true;
   List<SetterSample> entries;
   if (!samples.TryGetValue(parts[0], out entries)) samples.Add(parts[0], entries = new List<SetterSample>());
   entries.Add(new SetterSample {
    at = clock(), length = length, signature = signature, component = component,
    gameAssemblyRvas = parts[4] == "-" ? null : parts[4]
   });
   sampleCount++;
  }
  return true;
 }

 public void Record(string code, string stream, HookBridge.ThreadParam tp, string text, Action<string> write) {
  if (Volatile.Read(ref count) >= SessionLimit) return;
  string setter = Setter(code, stream);
  SetterSample sample;
  text = text ?? "";
  lock (gate) {
   if (count >= SessionLimit) return;
   long now = clock();
   Queue<long> times;
   if (!recent.TryGetValue(setter, out times)) recent.Add(setter, times = new Queue<long>(MinuteLimit));
   while (times.Count > 0 && now - times.Peek() >= 60 * Stopwatch.Frequency) times.Dequeue();
   if (times.Count >= MinuteLimit) return;
   times.Enqueue(now);
   count++;
   sample = TakeSample(tp.Key(), text, now);
  }
  var json = new JavaScriptSerializer();
  write("naninovel-drop " + json.Serialize(new {
   setter, stream, reason = "not-naninovel-printer",
   component = sample != null && sample.component > 0 ? (int?)sample.component : null,
   gameAssemblyRvas = sample == null ? null : sample.gameAssemblyRvas,
   length = text.Length, lines = Lines(text)
  }) + "\tpreview=" + json.Serialize(Preview(text)));
 }

 static string Setter(string code, string stream) {
  if (code != null && code.EndsWith(UnitySuffix, StringComparison.Ordinal)) {
   int start = code.IndexOf('@') + 1;
   if (start > 0) return code.Substring(start, code.Length - start - UnitySuffix.Length);
  }
  return stream ?? "";
 }

 SetterSample TakeSample(string key, string text, long now) {
  List<SetterSample> entries;
  if (!samples.TryGetValue(key, out entries)) return null;
  // Any other hints may belong to later strings in this same output. Don't reuse them for the next output.
  samples.Remove(key);
  return entries.Find(entry => now - entry.at < 10 * Stopwatch.Frequency && Matches(entry, text));
 }

 static bool Matches(SetterSample entry, string text) {
  // LunaHost adds a newline after full strings before joining them.
  if (text.Length < entry.length || (text.Length > entry.length && text[entry.length] != '\n')) return false;
  ulong hash = 14695981039346656037UL;
  for (int i = 0; i < entry.length; i++) hash = unchecked((hash ^ text[i]) * 1099511628211UL);
  return hash == entry.signature;
 }

 static int Lines(string text) {
  int lines = 0;
  for (int i = 0; i < text.Length; i++) {
   if (text[i] == '\r' || (text[i] == '\n' && (i == 0 || text[i - 1] != '\r'))) lines++;
  }
  if (text.Length > 0 && text[text.Length - 1] != '\r' && text[text.Length - 1] != '\n') lines++;
  return lines;
 }

 static string Preview(string text) {
  int end = 0;
  for (int chars = 0; chars < 12 && end < text.Length; chars++) {
   end += Char.IsSurrogatePair(text, end) ? 2 : 1;
  }
  return text.Substring(0, end);
 }
}

/* E472: is MeguLit's reading layer actually on screen above the game? 1 yes, 0 no, -1 unknown (game minimised or gone: keep
   the current state). A visible, uncloaked MeguLit top-level window that covers at least a quarter of the game and sits
   above the game's top-level window in z-order. Windows reports any monitor-covering Direct3D window as "D3D fullscreen"
   (ファタモルガーナの館 borderless, MeguLit shown over it), so that only names the reason; the z-order decides. */
static class OverlayGate {
 [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h,uint flags);
 [DllImport("user32.dll")] static extern IntPtr GetTopWindow(IntPtr h);
 [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h,uint cmd);
 [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
 [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
 [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
 [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h,out Box r);
 [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h,out uint pid);
 [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h,int attribute,out int value,int size);
 [DllImport("shell32.dll")] static extern int SHQueryUserNotificationState(out int state);
 [StructLayout(LayoutKind.Sequential)] struct Box {public int l,t,r,b;}
 static readonly Dictionary<uint,bool> Ours=new Dictionary<uint,bool>();
 static bool IsOurs(uint pid){bool v;if(Ours.TryGetValue(pid,out v))return v;try{using(var p=Process.GetProcessById((int)pid))v=p.ProcessName.StartsWith("MeguLit",StringComparison.OrdinalIgnoreCase);}catch{v=false;}if(Ours.Count>512)Ours.Clear();Ours[pid]=v;return v;}
 /* 2026-12-22 (Fate/stay night, KiriKiri 2.19.15): the bridge is bound to the first window the game shows, and this engine replaces
    that window with its real one a second later. The handle was dead from then on, Check answered "unknown" for the whole run and the
    engine was never asked to hide: the game's text stayed on screen under MeguLit's. A bound window that no longer exists gives way to
    the largest visible window of the bound process; a window that exists is never exchanged. */
 delegate bool Visit(IntPtr h,IntPtr l);
 [DllImport("user32.dll")] static extern bool EnumWindows(Visit visit,IntPtr l);
 public static IntPtr Live(IntPtr bound,uint pid){
  if(bound!=IntPtr.Zero&&IsWindow(bound))return bound;
  IntPtr best=IntPtr.Zero;long most=0;
  try{EnumWindows((h,l)=>{uint owner;GetWindowThreadProcessId(h,out owner);Box w;if(owner==pid&&IsWindowVisible(h)&&GetWindowRect(h,out w)){long area=(long)(w.r-w.l)*(w.b-w.t);if(area>most){most=area;best=h;}}return true;},IntPtr.Zero);}catch{}
  return best!=IntPtr.Zero?best:bound;}
 /* samples every 200 ms. Shown: 3 in a row (0.6 s). Lost: LostSamples in a row (1.6 s); unknown (-1) keeps everything. */
 public const int ShownSamples=3,LostSamples=8;
 /* 2026-11-19 (user, 千恋＊万花: "有时候原文还是会出来一下"): the reading layer left because the game's text window was gone (a staged pause,
    a scene change; the front end says so with dialogAway). After 1.6 s the text went back to the game, the next line was drawn by the
    game and stayed visible until the layer had been back for 0.6 s. A layer that is away with the text window has nothing to give
    back: those samples are unknown, the hide stays as it is. Every other absence (another program in front, a fullscreen game above
    the layer, a skip) is counted as before. */
 public static volatile bool DialogAway;
 public static int Seen(int seen){return seen==0&&DialogAway?-1:seen;}
 public static bool Track(bool over,ref int ok,ref int bad,int seen){
  if(seen==1){bad=0;if(++ok>=ShownSamples)over=true;}
  else if(seen==0){ok=0;if(++bad>=LostSamples)over=false;}
  return over;}
 public static string SelfTest(){
  /* a window that exists stays; a dead handle gives way to the largest visible window of that process (any process that shows one) */
  {IntPtr any=IntPtr.Zero,dead=new IntPtr(0x7ffffff0);uint owner=0;long most=0;
   EnumWindows((h,l)=>{Box w;uint p;if(IsWindowVisible(h)&&GetWindowRect(h,out w)&&(long)(w.r-w.l)*(w.b-w.t)>0){GetWindowThreadProcessId(h,out p);if(any==IntPtr.Zero){any=h;owner=p;}}return true;},IntPtr.Zero);
   if(any!=IntPtr.Zero&&!IsWindow(dead)){
    if(Live(any,0)!=any)return "a bound window that exists was exchanged";
    EnumWindows((h,l)=>{Box w;uint p;GetWindowThreadProcessId(h,out p);if(p==owner&&IsWindowVisible(h)&&GetWindowRect(h,out w))most=Math.Max(most,(long)(w.r-w.l)*(w.b-w.t));return true;},IntPtr.Zero);
    IntPtr now=Live(dead,owner);Box n;uint np;if(now==dead||!IsWindow(now)||!GetWindowRect(now,out n)||GetWindowThreadProcessId(now,out np)==0||np!=owner||(long)(n.r-n.l)*(n.b-n.t)!=most)return "a dead bound window was not replaced by the game's largest visible window";
    if(Live(dead,0xfffffff0)!=dead)return "a process without windows gave a window";}}
  int ok=0,bad=0;bool over=false;
  for(int i=0;i<2;i++)over=Track(over,ref ok,ref bad,1);if(over)return "hidden before the layer was seen for 0.6 s";
  over=Track(over,ref ok,ref bad,1);if(!over)return "not hidden after 0.6 s";
  /* recorded 2026-11-19 15:00: the layer under the game for up to 1.4 s around a menu close, in every position of the 200 ms samples */
  for(int gap=1;gap<LostSamples;gap++){for(int i=0;i<gap;i++){over=Track(over,ref ok,ref bad,0);if(!over)return "text given back after "+((i+1)*200)+" ms";}over=Track(over,ref ok,ref bad,1);if(!over)return "lost on return";}
  /* unknown samples (game minimised) neither count nor reset */
  for(int i=0;i<40;i++)over=Track(over,ref ok,ref bad,-1);if(!over)return "unknown samples gave the text back";
  var random=new Random(1119);for(int run=0;run<2000;run++){ok=0;bad=0;over=true;int zeros=0;for(int step=0;step<60;step++){int seen=random.Next(3)-1;zeros=seen==0?zeros+1:seen==1?0:zeros;over=Track(over,ref ok,ref bad,seen);if(!over&&zeros<LostSamples&&zeros>0)return "random: given back after "+zeros+" lost samples";if(!over){over=true;ok=0;bad=0;zeros=0;}}}
  /* recorded 2026-11-19 11:20:44-47Z: the layer away for 3.1 s with the game's text window; the hide holds, and it holds for a minute too */
  {bool keep=DialogAway;try{DialogAway=true;ok=0;bad=0;over=true;for(int i=0;i<300;i++){over=Track(over,ref ok,ref bad,Seen(0));if(!over)return "text given back while the text window was away ("+((i+1)*200)+" ms)";}
    if(Seen(1)!=1||Seen(-1)!=-1)return "a seen layer must stay seen";
    DialogAway=false;if(Seen(0)!=0)return "an absence for another reason must count";}finally{DialogAway=keep;}}
  /* really gone (fullscreen game above the layer, E472): the game draws again after 1.6 s */
  ok=0;bad=0;over=true;for(int i=0;i<LostSamples;i++)over=Track(over,ref ok,ref bad,0);if(over)return "never given back";
  return "";}
 public static int Check(IntPtr game,out string why){
  why="";try{
   IntPtr root=GetAncestor(game,2);if(root==IntPtr.Zero||!IsWindow(root)||IsIconic(root))return -1;
   Box g;if(!GetWindowRect(root,out g)||g.r<=g.l||g.b<=g.t)return -1;long area=(long)(g.r-g.l)*(g.b-g.t);
   int steps=0;for(IntPtr h=GetTopWindow(IntPtr.Zero);h!=IntPtr.Zero&&h!=root&&steps<4000;h=GetWindow(h,2),steps++){
    if(!IsWindowVisible(h)||IsIconic(h))continue;uint pid;GetWindowThreadProcessId(h,out pid);if(pid==0||!IsOurs(pid))continue;
    int cloaked;if(DwmGetWindowAttribute(h,14,out cloaked,4)==0&&cloaked!=0)continue;
    Box w;if(!GetWindowRect(h,out w))continue;long x=Math.Max(0,(long)Math.Min(w.r,g.r)-Math.Max(w.l,g.l)),y=Math.Max(0,(long)Math.Min(w.b,g.b)-Math.Max(w.t,g.t));
    if(x*y*4>=area)return 1;}
   int q;why=SHQueryUserNotificationState(out q)==0&&q==3?"fullscreen game above MeguLit's reading layer":"MeguLit's reading layer is not shown above the game";return 0;
  }catch(Exception e){why=e.Message;return -1;}
 }
}
