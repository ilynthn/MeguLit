// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using System.Runtime.InteropServices;
// A PID by itself can be reused. Bind the process name and creation timestamp
// captured by our window selector as well as the window ID. Some desktops do
// not expose HWND lookups to a helper; that does not invalidate process identity.
public static class HookTarget {
 [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd,out uint pid);
 [DllImport("kernel32.dll",SetLastError=true)] static extern IntPtr OpenProcess(uint access,bool inherit,uint pid);
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern bool QueryFullProcessImageName(IntPtr process,uint flags,StringBuilder path,ref int size);
 [DllImport("kernel32.dll",SetLastError=true)] static extern bool GetProcessTimes(IntPtr process,out System.Runtime.InteropServices.ComTypes.FILETIME created,out System.Runtime.InteropServices.ComTypes.FILETIME exited,out System.Runtime.InteropServices.ComTypes.FILETIME kernel,out System.Runtime.InteropServices.ComTypes.FILETIME user);
 [DllImport("kernel32.dll",SetLastError=true)] static extern bool GetExitCodeProcess(IntPtr process,out uint code);
 [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr process);
 /* the bound game's program file, reported so the service can choose the hook text code page (Chinese builds draw GBK) */
 public static string ExePath="";
 /* The language of the game text decides whether any hide path is armed (a Chinese build shows its own text).
    2026-11-19 (audit of 416b2c63, user's 千恋＊万花: ds.ini of a Steam emulator next to the exe said Language=schinese while the
    text was Japanese, and every hiding path was off from the first line): an ini is never evidence. A Steam emulator's Language
    is the store language, and a multilingual build (千恋＊万花 Steam) has a Chinese interface over Japanese text. What counts is
    the library ("zh!" known Chinese build, "zh" inferred, "ja") and the lines the dialogue stream actually gives. */
 public static bool ChineseText=false;
 /* "zh!" is a build the library knows to be Chinese (contentLanguage zh): one Japanese line there is an untranslated line of a
    partial patch, not proof of a Japanese build, and never turns hiding on over the Chinese text the user chose. */
 public static bool ChineseKnown=false;static int ChineseRun=0;
 public static void SetSourceLanguage(string language){ChineseRun=0;if(language=="zh!"){ChineseText=true;ChineseKnown=true;}else if(language=="zh"){ChineseText=true;ChineseKnown=false;}else if(language=="ja"){ChineseText=false;ChineseKnown=false;}}
 public static bool JapaneseLine(string text){return (text??"").Length>=8&&System.Text.RegularExpressions.Regex.Matches(text??"","[ぁ-ゖァ-ヺ]").Count>=2&&System.Text.RegularExpressions.Regex.IsMatch(text??"","[。！？!?「」]");}
 /* no kana at all, six Han characters or more, and a word Japanese does not write (们 这 么 吗 呢 说 没 吧 啊, simplified or traditional) */
 public static bool ChineseLine(string text){string t=text??"";return !System.Text.RegularExpressions.Regex.IsMatch(t,"[ぁ-ゖァ-ヺ]")&&System.Text.RegularExpressions.Regex.Matches(t,"[一-鿿]").Count>=6&&System.Text.RegularExpressions.Regex.IsMatch(t,"[们們这這么麼吗嗎呢说說没沒吧啊]");}
 public static void ConfirmJapanese(string text){if(ChineseText&&!ChineseKnown&&JapaneseLine(text))ChineseText=false;}
 /* each line of the selected dialogue stream: a Japanese line makes the text Japanese at once (unless the library knows the build is
    Chinese); two Chinese lines in a row make it Chinese (one kana-less Japanese line never flips it) */
 public static void ObserveLanguage(string text){if(ChineseKnown)return;if(JapaneseLine(text)){ChineseRun=0;ChineseText=false;return;}if(ChineseLine(text)){if(++ChineseRun>=2)ChineseText=true;}else ChineseRun=0;}
 public static bool LanguageSelfTest(){bool c=ChineseText,k=ChineseKnown;int r=ChineseRun;try{SetSourceLanguage("");ChineseText=false;ChineseKnown=false;
  ObserveLanguage("这就是一个纯中文句子，你说呢。");if(ChineseText)return false;ObserveLanguage("我们今天去哪里吃饭吧。");if(!ChineseText)return false;
  ObserveLanguage("これは日本語の台詞です。");if(ChineseText)return false;
  ObserveLanguage("三日後、東京駅前広場。");ObserveLanguage("我们走吧，别说了。");if(ChineseText)return false;
  SetSourceLanguage("zh!");ObserveLanguage("これは日本語の台詞です。");ConfirmJapanese("これは日本語の台詞です。");if(!ChineseText)return false;
  SetSourceLanguage("zh");ConfirmJapanese("これは日本語の台詞です。");return !ChineseText;}finally{ChineseText=c;ChineseKnown=k;ChineseRun=r;}}
 public static void Validate(uint pid,string window,string name,string started){
  long hwnd;if(pid==0||pid==Process.GetCurrentProcess().Id||!Int64.TryParse(window,out hwnd)||hwnd==0||String.IsNullOrEmpty(name)||String.IsNullOrEmpty(started))throw new Exception("Missing explicitly bound game identity");
  IntPtr process=OpenProcess(0x1000,false,pid);if(process==IntPtr.Zero)throw new Win32Exception(Marshal.GetLastWin32Error(),"Unable to query the explicitly bound game");
  try{var path=new StringBuilder(32768);int size=path.Capacity;uint exit;System.Runtime.InteropServices.ComTypes.FILETIME created,exited,kernel,user;
   if(!QueryFullProcessImageName(process,0,path,ref size)||!GetProcessTimes(process,out created,out exited,out kernel,out user)||!GetExitCodeProcess(process,out exit))throw new Win32Exception(Marshal.GetLastWin32Error(),"Unable to verify bound game identity");
   ExePath=path.ToString();
   ChineseText=false;SetSourceLanguage(Environment.GetEnvironmentVariable("MEGULIT_SOURCE_LANGUAGE"));
   long filetime=((long)created.dwHighDateTime<<32)|(uint)created.dwLowDateTime;
   if(exit!=259||!String.Equals(Path.GetFileNameWithoutExtension(path.ToString()),name,StringComparison.OrdinalIgnoreCase)||DateTime.FromFileTimeUtc(filetime).Ticks.ToString(CultureInfo.InvariantCulture)!=started)throw new Exception("Bound game process changed; bind the game again");
  }finally{CloseHandle(process);}
  uint owner;GetWindowThreadProcessId(new IntPtr(hwnd),out owner);if(owner!=0&&owner!=pid)throw new Exception("Bound game window belongs to another process");
 }
}
// When a starting game may be injected. LunaHook's generic hooks (kernel32/user32/gdi32) on a game that is still loading its
// modules leave the loader lock taken: every later LoadLibrary hangs and the game vanishes (#483, Fate/stay night REMASTERED).
// The graphics module is the last one such a game loads, so its arrival, with a window that answers, ends the wait. A game that
// draws with GDI never loads one (2026-12-24, NScripter): it sat out the whole limit and its first sentences went by unread.
// What the program and the DLLs beside it name decides which of the two it is.
static class StartupSettle{
 internal enum Draws{Unknown,Graphics,Legacy,Gdi}
 const RegexOptions Any=RegexOptions.IgnoreCase|RegexOptions.CultureInvariant;
 internal static bool GraphicsModule(string name){return Regex.IsMatch(name??"",@"^(d3d9|d3d11|d3d12|dxgi|opengl32|vulkan-1)\.dll$",Any);}
 static bool LegacyModule(string name){return Regex.IsMatch(name??"",@"^(d3d8|ddraw)\.dll$",Any);}
 static readonly string[] Graphics={"d3d9","d3d10","d3d11","d3d12","dxgi","opengl32","vulkan-1"},LegacyNames={"d3d8","ddraw"};
 /* one of these alone proves nothing: a packed program keeps a single import of each DLL */
 static readonly string[] GdiDrawing={"textouta","textoutw","bitblt","stretchblt","stretchdibits","setdibitstodevice","getglyphoutlinea","getglyphoutlinew","drawtexta","drawtextw"};
 const long ReadLimit=64L<<20;
 static string Wide(string s){return String.Join("\0",s.Select(c=>c.ToString()).ToArray());}
 static bool Names(string text,string[] names){return names.Any(n=>text.IndexOf(n,StringComparison.Ordinal)>=0||text.IndexOf(Wide(n),StringComparison.Ordinal)>=0);}
 static string Content(string file){return Encoding.GetEncoding(28591).GetString(File.ReadAllBytes(file)).ToLowerInvariant();}
 /* Unknown (packed, unreadable, too large to read at a start) keeps the full wait */
 internal static Draws DrawsWith(string exe){try{
  long read=new FileInfo(exe).Length;if(read>ReadLimit)return Draws.Unknown;
  string program=Content(exe);if(Names(program,Graphics))return Draws.Graphics;
  string dir=Path.GetDirectoryName(exe);
  foreach(string file in new[]{dir}.Concat(Directory.GetDirectories(dir)).SelectMany(d=>Directory.GetFiles(d,"*.dll"))){
   read+=new FileInfo(file).Length;if(read>ReadLimit)return Draws.Unknown;
   if(Names(Content(file),Graphics))return Draws.Graphics;}
  /* only the program's own word counts here: an effect plugin of a GDI game may be linked with DirectDraw (umineko's breakup.dll) */
  if(Names(program,LegacyNames))return Draws.Legacy;
  return program.IndexOf("gdi32.dll",StringComparison.Ordinal)>=0&&GdiDrawing.Count(n=>program.IndexOf(n,StringComparison.Ordinal)>=0)>1?Draws.Gdi:Draws.Unknown;
 }catch(Exception){return Draws.Unknown;}}
 internal static bool ModulesReady(Draws draws,IEnumerable<string> modules){return draws==Draws.Gdi||modules.Any(m=>GraphicsModule(m)||draws==Draws.Legacy&&LegacyModule(m));}
 /* "" once the start is over (or the game ended), else what was still missing at the limit. window(): "" when the main window answers */
 internal static string Wait(Draws draws,double age,int limit,Func<double> elapsed,Func<bool> exited,Func<string> window,Func<IEnumerable<string>> modules,Action<int> sleep){
  string missing="";
  while(elapsed()+age<limit){if(exited())return "";missing=window();if(missing==""&&!ModulesReady(draws,modules()))missing="no graphics module";if(missing=="")return "";sleep(150);}
  return missing;}
}

// Which MeguLitDump<bit>.dll may go into a game (native/runtimedump, docs/runtime-dump-pack.md).
internal static class RuntimeDumpPack {
 /* The oldest build that may be loaded. MeguLitDumpVersion, pack.ps1 and pack-manifest.cjs carry the same number.
    3 (2026-11-21): contract 2 recursed into RtlAllocateHeap until the game's stack ran out.
    4 (2026-11-28): contract 3 could freeze a game while it started (the heap hook waited for Gate inside the heap's own locks).
    5 (2026-12-26): contract 4 had the game paint itself about once a second for as long as a picture waited to be recognised, and a
      Direct3D 9 game flashed black each time. The source had stopped that on 2026-11-30, but the pack was never built again.
    6 (2026-12-31): contract 5 searched every read for text inside the game's own ReadFile, about 20 ms a megabyte: a game that streams its
      pictures fell to 5-7 frames a second. */
 internal const int Min=6;
 internal static int Contract(string dir){
  try{var m=Regex.Match(File.ReadAllText(Path.Combine(dir,"pack.json")),"\"contract\"\\s*:\\s*(\\d+)");return m.Success?Int32.Parse(m.Groups[1].Value):0;}catch{return 0;}
 }
 // The DLL's own word (MeguLitDumpContract in RuntimeDump.cpp), read from the file without loading it: a folder's pack.json can be newer
 // than the DLL beside it, and a DLL next to HookBridge has no pack.json.
 internal static int Built(string dll){
  try{var m=Regex.Match(Encoding.GetEncoding(28591).GetString(File.ReadAllBytes(dll)),"MeguLitDump contract=(\\d+)");return m.Success?Int32.Parse(m.Groups[1].Value):0;}catch{return 0;}
 }
 // install: MeguLit's folder; beside: HookBridge's own folder. null = nothing that may be loaded (yet); why: an old one is there.
 internal static string Dll(string install,string beside,string bit,out string why){
  why=null;string name="MeguLitDump"+bit+".dll",pack=Path.Combine(install,"runtime","runtime-dump"),f=Path.Combine(pack,name);
  if(File.Exists(f)){int c=Contract(pack);if(c>=Min)c=Built(f);if(c>=Min)return f;why="runtime dump pack contract "+c;}
  f=Path.Combine(beside,name);
  if(File.Exists(f)&&!File.Exists(Path.Combine(beside,"pack.json"))){int c=Built(f);if(c>=Min)return f;if(why==null)why="runtime dump beside HookBridge contract "+c;}
  if(why!=null)why+=" is below "+Min+": not loaded until the pack is updated";
  return null;
 }
}
