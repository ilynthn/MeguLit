// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text;

// KEMCO message pages as ToMe_CHARS records (core/text-paths.cjs): the body one line per page, the name plate and the offered
// choices one snapshot each (every item a record with the snapshot's line and an id <role>:<index>, core/web-ui-text.cjs)
internal sealed class KemcoSpriteSnapshot {
 internal sealed class Glyph {
  internal int id; internal string text; internal bool shown; internal float[] box;
 }
 // text: the shown prefix (rows joined by \n) and its boxes; whole: every glyph of the page, shown yet or not
 internal sealed class Page {
  internal string text, whole; internal bool complete; internal readonly List<float[]> rects = new List<float[]>();
 }
 // one name plate or choice: its text, one box per character (null: none known) and the box of the whole text
 internal sealed class Item {
  internal string text; internal List<float[]> rects; internal float[] box;
 }
 sealed class Published { internal int generation, line; internal bool hidden; internal string wire; }
 readonly Dictionary<string, Published> pages = new Dictionary<string, Published>();
 int serial = 1000000;
 internal static bool Box(float[] b, int width, int height) {
  if (b == null || b.Length != 4 || width <= 0 || height <= 0) return false;
  foreach (float n in b) if (float.IsNaN(n) || float.IsInfinity(n)) return false;
  return b[0] >= 0 && b[1] >= 0 && Math.Round(b[2],1) > 0 && Math.Round(b[3],1) > 0 && b[0]+b[2] <= width && b[1]+b[3] <= height;
 }
 internal static bool Text(string s, int max) {
  if (string.IsNullOrEmpty(s) || s.Length > max) return false;
  for (int i=0;i<s.Length;i++) {
   char c=s[i]; if (char.IsControl(c)) return false;
   if (char.IsHighSurrogate(c)) { if (++i >= s.Length || !char.IsLowSurrogate(s[i])) return false; }
   else if (char.IsLowSurrogate(c)) return false;
  }
  return true;
 }
 internal static Page Read(IList<IList<Glyph>> rows, int width, int height) {
  if (rows == null || rows.Count == 0 || rows.Count > 32) return null;
  var p=new Page(); var text=new StringBuilder(); var whole=new StringBuilder(); var ids=new HashSet<int>(); bool gap=false; int total=0;
  foreach (var row in rows) {
   if (row == null || row.Count > 256) return null;
   bool first=true, firstWhole=true; int start=p.rects.Count; var blanks=new List<int>();
   foreach (var g in row) {
    if (++total > 2048 || g == null || g.id == 0 || !ids.Add(g.id) || !Text(g.text,2) || (g.text.Length != 1 && !char.IsSurrogatePair(g.text,0))) return null;
    if (firstWhole && whole.Length > 0) whole.Append('\n'); firstWhole=false; whole.Append(g.text);
    if (!g.shown) { gap=true; continue; }
    if (gap || g.box==null) return null;
    if (!Box(g.box,width,height)) { if (g.text.Length!=1 || !char.IsWhiteSpace(g.text[0])) return null; blanks.Add(p.rects.Count); }
    if (first && text.Length > 0) text.Append('\n'); first=false;
    text.Append(g.text); p.rects.Add(g.box);
   }
   foreach (int i in blanks) { p.rects[i]=Blank(p.rects,i,start,blanks,width); if (!Box(p.rects[i],width,height)) return null; }
  }
  if (p.rects.Count == 0) return null;
  p.text=text.ToString(); p.whole=whole.ToString(); p.complete=!gap; return p;
 }
 // A space draws nothing, so its renderer has no size: it takes the room between its neighbours in the row, at their height
 static float[] Blank(List<float[]> rects,int i,int start,List<int> blanks,int width) {
  int next=i+1; while (next<rects.Count && blanks.Contains(next)) next++;
  float[] before=i>start?rects[i-1]:null, after=next<rects.Count?rects[next]:null, beside=before??after, own=rects[i];
  float x=before!=null?before[0]+before[2]:own[0]; if (x>width-0.1f) x=width-0.1f;
  float w=after!=null && next==i+1?Math.Max(0.1f,after[0]-x):0.1f;
  return new[]{x,beside!=null?beside[1]:own[1],w,Math.Max(0.1f,beside!=null?beside[3]:own[3])};
 }
 internal static int Scalars(string s) { int n=0; for (int i=0;i<s.Length;i++) { if (char.IsHighSurrogate(s[i]) && i+1<s.Length && char.IsLowSurrogate(s[i+1])) i++; n++; } return n; }
 static string N(float n) { return Math.Round(n,1).ToString(CultureInfo.InvariantCulture); }
 static string B(float[] b) { return N(b[0])+","+N(b[1])+","+N(b[2])+","+N(b[3]); }
 static string Head(int line,bool hidden,int w,int h) { return "ToMe_CHARS engine=unity line="+line+" hidden="+(hidden?1:0)+" sw="+w+" sh="+h+" vx=0 vy=0 vw="+w+" vh="+h; }
 static string Rects(List<float[]> rects) { var s=new StringBuilder(); if (rects!=null) foreach (var b in rects) { if (s.Length>0) s.Append(';'); s.Append(B(b)); } return s.ToString(); }
 internal void Drop(string channel,int w,int h,Action<string> send) {
  Published old; if (!pages.TryGetValue(channel,out old)) return;
  pages.Remove(channel); send(Head(old.line,false,w,h)+" n=0 rects="+(channel=="body"?"":" role="+channel+" id=K"+channel+": box=0,0,0,0")+" text=");
 }
 // whether this very page (0: none) is what the reader was last told, hidden or not
 internal bool Told(string channel,int generation,bool hidden) {
  Published old; return pages.TryGetValue(channel,out old) ? old.generation==generation && old.hidden==hidden : generation==0;
 }
 internal void Reset(int w,int h,Action<string> send) { foreach (var key in new List<string>(pages.Keys)) Drop(key,w,h,send); }
 Published Slot(string channel,int generation,int w,int h,Action<string> send) {
  Published old; pages.TryGetValue(channel,out old);
  if (old != null && old.generation != generation) { Drop(channel,w,h,send); old=null; }
  if (old==null) { old=new Published { generation=generation,line=++serial }; pages.Add(channel,old); }
  return old;
 }
 internal void Body(int generation,Page p,bool hidden,int w,int h,Action<string> send) {
  if (generation == 0 || p == null) { Drop("body",w,h,send); return; }
  var old=Slot("body",generation,w,h,send);
  string now=Head(old.line,hidden,w,h)+" n="+p.rects.Count+" rects="+Rects(p.rects)+" text="+p.text.Replace('\n','\u001f');
  old.hidden=hidden; if (old.wire==now) return; old.wire=now; send(now);
 }
 internal static bool Sendable(IList<Item> items,int w,int h) {
  if (items == null || items.Count == 0 || items.Count > 16) return false;
  foreach (var it in items) {
   if (it == null || !Text(it.text,512) || !Box(it.box,w,h)) return false;
   if (it.rects != null) { if (it.rects.Count != Scalars(it.text)) return false; foreach (var r in it.rects) if (!Box(r,w,h)) return false; }
  }
  return true;
 }
 // the reader draws the set in place only when every item has its characters' boxes (at most 200, core/web-ui-text.cjs entry); one
 // record left to the game takes the whole set back there, so a set is the reader's or the game's as a whole
 internal static bool Drawable(IList<Item> items,int w,int h) {
  if (!Sendable(items,w,h)) return false;
  foreach (var it in items) if (it.rects == null || it.rects.Count > 200) return false;
  return true;
 }
 // role: "name" or "choice"; hidden: the game's own text of the whole set is hidden (Drawable); generation names the set (a new one is a new line, which replaces the reader's items of this role)
 internal void Role(string role,int generation,IList<Item> items,bool hidden,int w,int h,Action<string> send) {
  if (role != "name" && role != "choice") throw new ArgumentException("KEMCO_ROLE");
  if (generation == 0 || !Sendable(items,w,h)) { Drop(role,w,h,send); return; }
  var old=Slot(role,generation,w,h,send); var wire=new StringBuilder();
  for (int i=0;i<items.Count;i++) {
   var it=items[i]; if (wire.Length>0) wire.Append('\n');
   wire.Append(Head(old.line,hidden,w,h)).Append(" n=").Append(it.rects==null?0:it.rects.Count).Append(" rects=").Append(Rects(it.rects))
       .Append(" role=").Append(role).Append(" id=K").Append(role).Append(':').Append(i).Append(" box=").Append(B(it.box)).Append(" text=").Append(it.text);
  }
  old.hidden=hidden; string now=wire.ToString(); if (old.wire==now) return; old.wire=now;
  foreach (string record in now.Split('\n')) send(record);
 }
}
