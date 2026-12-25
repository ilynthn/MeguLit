// SPDX-License-Identifier: GPL-3.0-or-later
// Which MeguLitDump<bit>.dll may go into a game (native/runtimedump, docs/runtime-dump-pack.md).
using System;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;

internal static class RuntimeDumpPack {
 /* The oldest build that may be loaded. MeguLitDumpVersion, pack.ps1 and pack-manifest.cjs carry the same number.
    3 (2026-11-21): contract 2 recursed into RtlAllocateHeap until the game's stack ran out.
    4 (2026-11-28): contract 3 could freeze a game while it started (the heap hook waited for Gate inside the heap's own locks).
    5 (2026-12-26): contract 4 had the game paint itself about once a second for as long as a picture waited to be recognised, and a
      Direct3D 9 game flashed black each time. The source had stopped that on 2026-11-30, but the pack was never built again. */
 internal const int Min=5;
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
