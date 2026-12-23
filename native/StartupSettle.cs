// SPDX-License-Identifier: GPL-3.0-or-later
// When a starting game may be injected. LunaHook's generic hooks (kernel32/user32/gdi32) on a game that is still loading its
// modules leave the loader lock taken: every later LoadLibrary hangs and the game vanishes (#483, Fate/stay night REMASTERED).
// The graphics module is the last one such a game loads, so its arrival, with a window that answers, ends the wait. A game that
// draws with GDI never loads one (2026-12-24, NScripter): it sat out the whole limit and its first sentences went by unread.
// What the program and the DLLs beside it name decides which of the two it is.
using System;using System.Collections.Generic;using System.IO;using System.Linq;using System.Text;using System.Text.RegularExpressions;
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
