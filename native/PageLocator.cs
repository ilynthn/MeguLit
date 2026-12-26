// SPDX-License-Identifier: GPL-3.0-or-later
// E306 (user 2026-11-10: "make it the best hook": every engine should place each sentence of a full-screen page where
// the game drew it, not only ISLAND, KiriKiri and Ren'Py). Engines without their own position source (BGI, Siglus,
// Artemis, CatSystem2, anything LunaHook reads) are located on the picture instead: when a new hook line arrives,
// MeguLit sends it here (pageLocate); the bound game's client area is read (GameCapture, never MeguLit's own windows)
// and passed through the system's Japanese OCR, and the hook line is aligned to the OCR rows. The rows it covers give
// the sentence's box and the game's own line breaks (the hook text, split where the game wrapped it: OCR only finds
// where, the characters always come from the hook). The result goes out as the same hookEngineLine as the native
// page engines (engine "ocr"): nvl=1 when the sentence sits in the upper half (a full-screen page), same=1 while the
// sentence before it is still on screen. ADV games report nvl=0 and keep the usual single-line reader; after a run of
// ADV lines only every fourth line is read, so an ADV game pays almost nothing. C# 5 (the .NET Framework csc).
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.Globalization;
using System.IO;
using System.Text;
using System.Threading;
using Windows.Globalization;
using Windows.Graphics.Imaging;
using Windows.Media.Ocr;
using Windows.Storage.Streams;

public sealed class PageLocator : IDisposable {
 [System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool GetClientRect(IntPtr hwnd, out RECT rect);
 [System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)] struct RECT { public int Left, Top, Right, Bottom; }

 public sealed class Row { public string Text; public int SourceIndex; public Rectangle Box; public string Color, Glow, Alt; public double Sure = 1; public Row(string text, Rectangle box) { Text = text; Box = box; } }
 public sealed class Found { public int First, Last; public List<string> Parts = new List<string>(); public double Coverage; }

 readonly Action<object> Emit;
 readonly object Gate = new object();
 readonly AutoResetEvent Wake = new AutoResetEvent(false);
 Thread Worker;
 volatile bool Disposed;
 IntPtr Target; string Text; DateTime At; int Serial; bool Art;
 string PreviousText; bool PreviousNvl; long Line; int AdvRun, Skipped;
 OcrEngine Engine; bool EngineTried;

 readonly string MenuSlot;
 int MenuEpoch;
 string MenuColumn;
 string[] MenuParagraphs;
 // The scroll view and the controls of the page a native menu field was reported on, in the picture's pixels.
 int[] MenuView;List<int[]> MenuControls;
 PageLocator MenuOwner;
 readonly Dictionary<string,List<Row>> MenuRows = new Dictionary<string,List<Row>>();
 readonly Dictionary<string,PageLocator> MenuFields = new Dictionary<string,PageLocator>();
 public PageLocator(Action<object> emit, string menuSlot = null) { Emit = emit; MenuSlot = menuSlot; }

 // Each visible field follows its own rows, independent of dialogue and the other fields.
 bool NativeMenu;
 PageLocator Field(string slot){
  if (slot != "title" && slot != "description" && slot != "detail" && slot != "paragraphs") return null;
  PageLocator field;
  if (!MenuFields.TryGetValue(slot, out field)) MenuFields[slot] = field = new PageLocator(Emit, slot) { MenuOwner = this };
  return field;
 }
 public void PlaceMenu(IntPtr target,string slot,string text,List<Row> rows,int sw,int sh,string[] paragraphs=null,int[] view=null,List<int[]> controls=null){
  var field=Field(slot);if(field==null)return;
  lock(field.Gate){
   field.Serial++;field.NativeMenu=true;field.Target=target;field.Text=text;field.MenuParagraphs=paragraphs;
   field.MenuView=view;field.MenuControls=controls;
   if(slot=="paragraphs")field.ShowParagraphs(text,rows,sw,sh,true);
   else if(rows.Count==0)field.ClearArt();
   else{
    if(field.ArtActive==null)field.artId=field.Serial;
    field.ArtActive=text;
    var found=new Found{First=0,Last=rows.Count-1,Parts=rows.ConvertAll(r=>r.Text)};
    field.ArtEmit(field.artId,text,found,rows,sw,sh,true);
   }
  }
 }
 public void RequestMenu(IntPtr target,string slot,string text,string column=null,string[] paragraphs=null){
  var field=Field(slot);if(field==null)return;
  lock(field.Gate){
   if(field.NativeMenu){field.Serial++;field.Text=null;field.NativeMenu=false;}
   if(field.MenuColumn!=column){field.Text=null;field.MenuColumn=column;}
   field.MenuParagraphs=paragraphs;
   field.Request(target,text,true);
  }
 }

 /* 2026-11-12 (user: art text, opening titles and credits, must be readable too, with MeguLit drawing over it): art=true
    locates a line that is not in the text window. The game keeps drawing it; MeguLit lays an invisible, selectable copy
    and the translation over it (artText), and hides them when the picture no longer shows the line. */
 public void Request(IntPtr target, string text) { Request(target, text, false); }
 public void RelocateMenu(IntPtr target) {
  // Inertia and repeated wheel notches settle before the worker takes one frame.
  foreach(var field in MenuFields.Values)lock(field.Gate){
   if(field.NativeMenu||field.Target!=target||field.Text==null)continue;
   field.MenuEpoch=CaptureSchedule.For(target).Epoch;
   field.At=DateTime.UtcNow;field.Serial++;field.Wake.Set();
  }
 }
 public void Request(IntPtr target, string text, bool art) {
  if (target == IntPtr.Zero || String.IsNullOrWhiteSpace(text) || text.Length > (MenuSlot=="paragraphs"?4000:600)) return;
  lock (Gate) {
   if (MenuSlot != null) {
    int epoch = CaptureSchedule.For(target).Epoch;
    if (MenuEpoch == epoch && Target == target && Text == text) return;
    MenuEpoch = epoch;
   }
   ClearArt();
   if (art) { Target = target; Text = text; At = DateTime.UtcNow; Serial++; Art = true; if (Worker == null) Worker = LoopWorker.Start(Run, "MeguLit page locator"); Wake.Set(); return; }
   Art = false;
   // After 12 ADV lines in a row only every fourth line is read; a page found again restores every line.
   if (AdvRun >= 12 && ++Skipped % 4 != 0) return;
   Target = target; Text = text; At = DateTime.UtcNow; Serial++;
   if (Worker == null) Worker = LoopWorker.Start(Run, "MeguLit page locator");
  }
  Wake.Set();
 }

 void Run() {
  int done = 0;
  while (!Disposed) {
   Wake.WaitOne(1000);
   IntPtr target; string text; DateTime at; int serial; bool art;
   lock (Gate) { if(NativeMenu)continue;target = Target; text = Text; at = At; serial = Serial; art = Art; }
   if (serial == done || text == null) continue;
   done = serial;
   try { if (art) LocateArt(target, text, at, serial); else Locate(target, text, at, serial); } catch (Exception e) { Emit(new { type = "pageLocateStatus", status = "error " + e.Message }); }
  }
 }

 bool Stale(int serial) { lock (Gate) return serial != Serial || Disposed; }

 // Measure the settled line once, using the hook text to recover its OCR rows.
 void Locate(IntPtr target,string text,DateTime at,int serial){LocateLine(target,text,at,serial,false);}
 void LocateArt(IntPtr target,string text,DateTime at,int serial){LocateLine(target,text,at,serial,true);}
 int artId;
 void LocateLine(IntPtr target,string text,DateTime at,int serial,bool art){
  int delay=(int)(at.AddMilliseconds(550)-DateTime.UtcNow).TotalMilliseconds;
  if(delay>0)Thread.Sleep(delay);
  if(Stale(serial))return;
  var schedule=CaptureSchedule.For(target);
  var purpose=MenuSlot=="title"?CaptureSchedule.Use.MenuTitle:MenuSlot=="description"?CaptureSchedule.Use.MenuDescription:MenuSlot=="paragraphs"?CaptureSchedule.Use.MenuParagraphs:MenuSlot=="detail"?CaptureSchedule.Use.MenuDetail:CaptureSchedule.Use.Page;
  schedule.Run(purpose,delegate{
   if(Stale(serial))return true;
   if(!EngineTried){EngineTried=true;Engine=OcrEngine.TryCreateFromLanguage(new Language("ja"));}
   if(Engine==null)return false;
   RECT r;if(!GetClientRect(target,out r)||r.Right<64||r.Bottom<64)return false;
   using(var image=new Bitmap(r.Right,r.Bottom,PixelFormat.Format24bppRgb)){
    if(!EvidenceCapture.Read(target,image))return false;
    List<Row> rows;
    if(MenuColumn=="left"||MenuColumn=="right"){
     int x=MenuColumn=="left"?0:r.Right/2;
     var bounds=new Rectangle(x,0,x==0?r.Right/2:r.Right-x,r.Bottom);
     using(var column=image.Clone(bounds,image.PixelFormat))
      lock(OcrLock)rows=Read(column,column.Width,column.Height);
     foreach(var row in rows)row.Box.Offset(x,0);
    }else lock(OcrLock)rows=Read(image,r.Right,r.Bottom);
    if(Stale(serial))return true;
    if(MenuSlot=="paragraphs"){
     lock(Gate){if(!Stale(serial))ShowParagraphs(text,rows,r.Right,r.Bottom);}
     return true;
    }
    var found=Find(rows,text);
    if(found==null){if(MenuSlot!=null)lock(Gate){if(!Stale(serial))ClearArt();}Emit(new{type="pageLocateStatus",status="miss chars="+text.Length});lock(Gate){if(AdvRun<12)AdvRun++;}return true;}
    if(art){lock(Gate){
     if(Stale(serial))return true;
     if(MenuSlot==null||ArtActive==null)artId=serial;ArtActive=text;ArtEmit(artId,text,found,rows,r.Right,r.Bottom,true);
    }}
    else Report(found,rows,text,r.Right,r.Bottom);
    return true;
   }
  },current:()=>!Stale(serial),group:MenuSlot==null?null:new CaptureSchedule.FrameGroup(MenuEpoch,1),retryCurrent:true);
 }
 readonly HashSet<int> ParagraphIds = new HashSet<int>();
 void HideParagraph(int index) {
  Emit(new {type="artText",source="engine",role="menu",id="menu:paragraph:"+index,visible=false});
 }
 void ShowParagraphs(string text,List<Row> rows,int w,int h,bool nativeRows=false) {
  var visible=new HashSet<int>();
  var owned=new List<Row>();
  int index=0;
  int previousEnd=0;
  // Older clients send only the field text.
  var blocks=MenuParagraphs;
  if(blocks==null){
   string separator=System.Text.RegularExpressions.Regex.IsMatch(text,@"【[^】\r\n]+】")?@"(?=【[^】\r\n]+】)":@"\r?\n[ \t　]*\r?\n";
   blocks=Array.FindAll(System.Text.RegularExpressions.Regex.Split(text,separator),p=>p.Trim().Length>0);
  }
  foreach(string block in blocks){
   string source=block.Trim();
   if(source.Length==0)continue;
   // Only rows from this column belong to this paragraph. Preserve the hook's
   // characters even when the first or last line is outside the scroll viewport.
   string plain;
   List<Row> matches;
   if(!nativeRows)matches=MatchOcrParagraph(source,rows,out plain);
   else{
    int start=text.IndexOf(block,previousEnd,StringComparison.Ordinal);
    if(start<0){index++;continue;}
    previousEnd=start+block.Length;
    matches=rows.FindAll(row=>row.SourceIndex>=start&&row.SourceIndex<previousEnd);
    plain=Plain(source,null);
   }
   var parts=new List<object>();
   if(matches.Count>0){
    foreach(var row in matches){
     var b=row.Box;parts.Add(new{text=row.Text,x=b.Left,y=b.Top,w=b.Width,h=b.Height});
    }
    bool ends=plain.EndsWith(Plain(matches[matches.Count-1].Text,null),StringComparison.Ordinal);
    Emit(new {type="artText",source="engine",role="menu",paragraph=true,paragraphEnd=ends,entryText=text,paragraphIndex=index,paragraphCount=blocks.Length,
     id="menu:paragraph:"+index,visible=true,text=source,rows=parts,sw=w,sh=h,
     view=nativeRows?MenuView:null,controls=nativeRows?MenuControls:null});
    owned.AddRange(matches);visible.Add(index);
   }
   index++;
  }
  foreach(int previous in ParagraphIds)if(!visible.Contains(previous))HideParagraph(previous);
  ParagraphIds.Clear();ParagraphIds.UnionWith(visible);
  MenuOwner.SetMenuRows(MenuSlot,owned,w,h);
 }
 static List<Row> MatchOcrParagraph(string source,List<Row> rows,out string plain){
   var map=new List<int>();
   plain=Plain(source,map);
   var matches=new List<Row>();
   var candidates=new List<Row>();
   int cursor=0;
   foreach(var row in rows){
    string line=Plain(row.Text,null);
    if(line.Length<2)continue;
    if(Lcs(line,plain)>=line.Length*.7)candidates.Add(row);
    int start=plain.IndexOf(line,cursor,StringComparison.Ordinal);
    if(start<0)continue;
    int from=map[start],to=map[start+line.Length-1]+1;
    while(from>0&&Opening.IndexOf(source[from-1])>=0)from--;
    while(to<source.Length&&Closing.IndexOf(source[to])>=0)to++;
    matches.Add(new Row(source.Substring(from,to-from),row.Box));
    cursor=start+line.Length;
   }
   var found=Find(candidates,source);
   if(found!=null&&found.Coverage>=.90&&found.Parts.Count==found.Last-found.First+1){
    matches.Clear();
    for(int i=found.First;i<=found.Last;i++)matches.Add(new Row(found.Parts[i-found.First],candidates[i].Box));
   }
   return matches;
 }
 void ClearArt(){
  if(ParagraphIds.Count>0){
   foreach(int index in ParagraphIds)HideParagraph(index);
   ParagraphIds.Clear();MenuOwner.SetMenuRows(MenuSlot,null,0,0);
  }
  if(ArtActive!=null){ArtEmit(artId,ArtActive,null,null,0,0,false);ArtActive=null;}}
 void ArtEmit(int id, string text, Found f, List<Row> rows, int w, int h, bool visible) {
  var parts = new List<object>();
  if (f != null) for (int i = f.First; i <= f.Last; i++) { var b = rows[i].Box; string t = i - f.First < f.Parts.Count ? f.Parts[i - f.First] : rows[i].Text; parts.Add(new { text = t, x = b.Left, y = b.Top, w = b.Width, h = b.Height }); }
  if (MenuOwner != null) MenuOwner.SetMenuRows(MenuSlot, visible ? rows.GetRange(f.First, f.Last - f.First + 1) : null, w, h);
  if (MenuSlot != null) Emit(new { type = "artText", id = "menu:" + MenuSlot + ":" + id, source = "engine", role = "menu", text, visible, rows = parts, sw = w, sh = h });
  else Emit(new { type = "artText", id = id, text = text, visible = visible, rows = parts, sw = w, sh = h, at = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() });
 }

 // A row can be recognized by both OCR engines. Its screen position identifies the
 // field even when the two readings differ. Keep neighboring catalog entries eligible.
 bool IsMenuRow(Row row) {
  foreach (var field in MenuRows.Values) foreach (var part in field) {
   var overlap = Rectangle.Intersect(row.Box, part.Box);
   if (overlap.Width > 0 && overlap.Height > 0 && overlap.Width * overlap.Height * 2 >=
       Math.Min(row.Box.Width * row.Box.Height, part.Box.Width * part.Box.Height)) return true;
  }
  return false;
 }
 void SetMenuRows(string slot, List<Row> rows, int w, int h) {
  lock (Gate) {
   if (rows == null) MenuRows.Remove(slot); else MenuRows[slot] = rows;
   if (rows == null) return;
   for (int i = ScanItems.Count - 1; i >= 0; i--) {
    var item = ScanItems[i];
    if (!item.Rows.Exists(IsMenuRow)) continue;
    ScanEmit(item, w, h, false);
    ScanItems.RemoveAt(i);
   }
  }
 }
 List<Row> UnownedRows(List<Row> rows) {
  lock (Gate) return MenuRows.Count == 0 ? rows : rows.FindAll(r => !IsMenuRow(r));
 }

 // ---- art scan: the OCR read path (2026-11-12) ----------------------------------------------------------------------
 // The host requests one snapshot on a settled page or scene boundary. An
 // unchanged page never wakes another capture. OCR overlays expire on the next boundary.
 public sealed class ScanItem { public int Id; public string Text; public List<Row> Rows; public bool Foreign; }
 public uint[] OwnPids;
 volatile bool ScanDialogSeen;
 volatile int ScanOthers;
 int ScanSerial;
 string ArtActive;
 OcrEngine ForeignEngine; bool ForeignTried;
 volatile string VisiblePicture;
 public bool PictureVisible { get { return VisiblePicture!=null; } }
 void ShowPicture(string name) {
  if (VisiblePicture == name) return;
  VisiblePicture = name;
  Emit(new { type="artText", source="image", id="seed-picture", image=name, visible=name!=null });
 }
 readonly List<ScanItem> ScanItems = new List<ScanItem>(); int ScanId = 1000000;
 public void ClearScannedText(){
  Interlocked.Increment(ref ScanSerial);
  lock(Gate)ScanClear();
  ClearMenu();
 }
 public void ClearMenu(){
  foreach(var field in MenuFields.Values)lock(field.Gate){
   field.Serial++;
   field.Text=null;field.NativeMenu=false;
   field.ClearArt();
  }
 }
 public void Scan(IntPtr target, bool on, string dialog, string speaker, bool band) { Scan(target, on, dialog, speaker, band, false); }
 /* foreign (2026-11-13): MeguLit knows the game's script in other languages (a localized build drawing its opening as pictures
    of the translated text, Summer Pockets Steam Chinese); rows in Chinese are then read again with the Chinese OCR and sent as
    foreign groups, which MeguLit maps back to the Japanese line or drops. */
 public void Scan(IntPtr target, bool on, string dialog, string speaker, bool band, bool foreign) { Scan(target, on, dialog, speaker, band, foreign, false); }
 public void Scan(IntPtr target, bool on, string dialog, string speaker, bool band, bool foreign, bool slow) { Scan(target,on,dialog,speaker,band,foreign,slow,null); }
 public void Scan(IntPtr target, bool on, string dialog, string speaker, bool band, bool foreign, bool slow, System.Collections.IList pictures, bool namedOnly=false) {
  int serial=Interlocked.Increment(ref ScanSerial);
  lock(Gate){ClearArt();ScanClear(!on);}
  if(!on||Disposed||target==IntPtr.Zero)return;
  LoopWorker.Start(delegate(){
   /* The captures share one lock: held for the picture only, not for the seconds it takes to read it. Options that came up after a click
      waited for that (素晴らしき日々, 2026-12-25: 3 to 4 s before their first picture, and more on a busy computer) */
   Bitmap page=null;int w=0,h=0;
   try {CaptureSchedule.For(target).Run(namedOnly?CaptureSchedule.Use.NamedArt:CaptureSchedule.Use.Art,delegate{
    if(Disposed||serial!=ScanSerial)return true;
    RECT rect;
    if(!GetClientRect(target,out rect)||rect.Right<64||rect.Bottom<64||rect.Right>7680||rect.Bottom>4320)
     throw new InvalidOperationException("window unavailable");
    w=rect.Right;h=rect.Bottom;var shot=new Bitmap(w,h,PixelFormat.Format24bppRgb);
    try{if(!EvidenceCapture.Read(target,shot))return false;page=shot;return true;}finally{if(page==null)shot.Dispose();}
   },current:()=>!Disposed&&serial==ScanSerial,retryCurrent:true,brief:true);
    if(page==null)return;
    List<List<Row>> groups,foreignGroups=new List<List<Row>>();
    int dates,others;bool dialogSeen;string active;lock(Gate)active=ArtActive;
    using(var image=page){
     if(Disposed||serial!=ScanSerial)return;
     OwnCover.Paint(image, OwnCover.Parts(target, w, h, OwnPids));
     var picture = Array.Find(PageArtTemplate.FromMessage(pictures), p => p.Matches(image));
     if(picture!=null){
      lock(Gate){
       if(Disposed||serial!=ScanSerial)return;
       ScanClear();
       ShowPicture(picture.Name);
      }
      return;
     }
     if(namedOnly){Emit(new{type="pageLocateStatus",status="named art miss "+w+"x"+h});return;}
     if(!EngineTried){EngineTried=true;Engine=OcrEngine.TryCreateFromLanguage(new Language("ja"));}
     if(Engine==null)throw new InvalidOperationException("no Japanese OCR");
     List<Row> rows; lock (OcrLock) rows = Read(image, w, h);
     /* 2026-11-26 save / load screens: two or more rows that carry a date (the slots' save times) */
     dates=DateRows(rows);
     /* 2026-11-19 OCR read lines: MeguLit shows a read group as a line only while the dialogue line is not on the picture */
     dialogSeen = dialog != null && Find(rows, dialog) != null;
     groups = ScanGroups(UnownedRows(rows), w, h, dialog, speaker, band, active);
     /* rows that are no Japanese group: a title or menu screen has many (START, LOAD, CONFIG, a copyright line) */
     { int used = 0; foreach (var g in groups) used += g.Count; others = Math.Max(0, rows.Count - used); }
     if (foreign) {
      if (!ForeignTried) { ForeignTried = true; try { ForeignEngine = OcrEngine.TryCreateFromLanguage(new Language("zh-Hans-CN")); } catch { ForeignEngine = null; } }
      if (ForeignEngine != null) lock (OcrLock) foreignGroups = SplitForeign(this, image, w, h, rows, groups, dialog, speaker, band, active, ForeignEngine);
     }
     foreach (var g in groups) foreach (var r in g) Paint(image, r);
     foreach (var g in foreignGroups) foreach (var r in g) Paint(image, r);
    }
    lock(Gate){
     if(Disposed||serial!=ScanSerial)return;
     ScanDialogSeen=dialogSeen;ScanOthers=others;
     if (dates != ScanDates) {
      ScanDates = dates;
      Emit(new { type = "artScreen", dates = dates });
     }
     string seen=groups.Count+"/"+foreignGroups.Count+(groups.Count>0?" "+GroupText(groups[0]):foreignGroups.Count>0?" "+GroupText(foreignGroups[0]):"");
     Emit(new{type="pageLocateStatus",status="art scan "+(seen.Length>60?seen.Substring(0,60):seen)});
     ScanReconcile(groups,foreignGroups,w,h);
    }
   }catch(Exception e){Emit(new{type="pageLocateStatus",status="art scan error "+e.Message});}
  },"MeguLit page art");
 }
 /* Groups the Japanese OCR read with almost no kana (Chinese drawn by a localized build, read by the Japanese OCR as kanji
    soup or a short "kanji card") are read again with the Chinese OCR; the Chinese groups over them leave the Japanese list
    and go out as foreign groups, each row keeping the Japanese reading (Alt) so a real kanji card can still be shown. */
 static List<List<Row>> SplitForeign(PageLocator self, Bitmap image, int w, int h, List<Row> rows, List<List<Row>> groups, string dialog, string speaker, bool band, string active, OcrEngine zhEngine) {
  var outList = new List<List<Row>>();
  bool any = groups.Exists(g => KanaShare(GroupText(g)) < 0.4) || (groups.Count == 0 && rows.Exists(r => ForeignLike(r.Text)));
  if (!any) return outList;
  var zh = ScanGroups(self.UnownedRows(self.Read(image, w, h, zhEngine)), w, h, dialog, speaker, band, active, ForeignLike);
  foreach (var z in zh) {
   Rectangle u = z[0].Box; foreach (var r in z) u = Rectangle.Union(u, r.Box);
   string alt = null; bool real = false;
   for (int i = groups.Count - 1; i >= 0; i--) { var g = groups[i]; Rectangle v = g[0].Box; foreach (var r in g) v = Rectangle.Union(v, r.Box); if (!u.IntersectsWith(v)) continue; if (KanaShare(GroupText(g)) >= 0.25 && !Simplified(GroupText(z))) { real = true; break; } alt = GroupText(g); groups.RemoveAt(i); }
   if (real) continue; foreach (var r in z) r.Alt = alt; outList.Add(z);
  }
  return outList;
 }
 /* Simplified-only characters (common ones): two of them in the Chinese read and the Japanese read's kana are OCR noise */
 const string SimplifiedOnly = "们这说过时为对会来个还么样让从见现发经开关头问话车长门马鸟东气书学习认识题实与专亲几岁总选择应该刚爷阳广边飞脑间记忆种续钟钱给将无论没虽觉帘许达这里";
 public static bool Simplified(string s) { int n = 0; foreach (char c in s ?? "") if (SimplifiedOnly.IndexOf(c) >= 0 && ++n >= 2) return true; return false; }
 static double KanaShare(string s) { int k = 0, n = 0; foreach (char c in Tidy(s)) { if (Kana(c)) k++; if (Char.IsLetterOrDigit(c)) n++; } return n == 0 ? 0 : (double)k / n; }
 /* Chinese a localized build draws (no kana, four or more Han characters, mostly CJK) */
 public static bool ForeignLike(string text) {
  string t = Tidy(text); int kana = 0, kanji = 0, letters = 0;
  foreach (char c in t) { if (Kana(c)) kana++; else if (Kanji(c)) kanji++; if (Char.IsLetterOrDigit(c)) letters++; }
  return kana == 0 && kanji >= 4 && kanji >= letters * 0.7;
 }
 /* 2026-11-13 (user: the translation looks like the original): the row's ink and glow colours, read from the picture. The
    background is the box edge; the ink is the tenth of pixels farthest from it; the glow is the band between them when it
    differs from both (a soft blue halo, a dark outline). */
 static void Paint(Bitmap image, Row r) {
  try {
   var b = Rectangle.Intersect(new Rectangle(r.Box.Left - 4, r.Box.Top - 4, r.Box.Width + 8, r.Box.Height + 8), new Rectangle(0, 0, image.Width, image.Height));
   if (b.Width < 6 || b.Height < 6) return;
   int step = Math.Max(1, Math.Min(b.Width, b.Height) / 40);
   long er = 0, eg = 0, eb = 0, en = 0;
   for (int x = b.Left; x < b.Right; x += step) foreach (int y in new[] { b.Top, b.Bottom - 1 }) { var c = image.GetPixel(x, y); er += c.R; eg += c.G; eb += c.B; en++; }
   for (int y = b.Top; y < b.Bottom; y += step) foreach (int x in new[] { b.Left, b.Right - 1 }) { var c = image.GetPixel(x, y); er += c.R; eg += c.G; eb += c.B; en++; }
   if (en == 0) return; double br = er / (double)en, bg = eg / (double)en, bb = eb / (double)en;
   var px = new List<KeyValuePair<double, Color>>();
   for (int y = r.Box.Top; y < r.Box.Bottom && y < image.Height; y += step) for (int x = r.Box.Left; x < r.Box.Right && x < image.Width; x += step) { if (x < 0 || y < 0) continue; var c = image.GetPixel(x, y); double d = Math.Abs(c.R - br) + Math.Abs(c.G - bg) + Math.Abs(c.B - bb); px.Add(new KeyValuePair<double, Color>(d, c)); }
   if (px.Count < 20) return; px.Sort((p, q) => q.Key.CompareTo(p.Key));
   if (px[0].Key < 40) return;
   Func<int, int, string> mean = (from, to) => { long R = 0, G = 0, B = 0; int n = 0; for (int i = from; i < to && i < px.Count; i++) { R += px[i].Value.R; G += px[i].Value.G; B += px[i].Value.B; n++; } return n == 0 ? null : String.Format("#{0:x2}{1:x2}{2:x2}", R / n, G / n, B / n); };
   int ink = Math.Max(3, px.Count / 10); r.Color = mean(0, ink);
   if (px[Math.Min(px.Count - 1, px.Count / 4)].Key > 30) r.Glow = mean(px.Count / 6, px.Count / 3);
  } catch { }
 }
 /* a picture that is mostly black (the thumbnail's mean grey under 40) */
 public static bool Dark(byte[] thumb) { if (thumb == null || thumb.Length == 0) return false; long s = 0; foreach (byte b in thumb) s += b; return s / thumb.Length < 40; }
 static byte[] Thumb(Bitmap image) {
  using (var small = new Bitmap(64, 36, PixelFormat.Format24bppRgb)) {
   using (var g = Graphics.FromImage(small)) { g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.Bilinear; g.DrawImage(image, 0, 0, 64, 36); }
   var o = new byte[64 * 36];
   for (int y = 0; y < 36; y++) for (int x = 0; x < 64; x++) { var c = small.GetPixel(x, y); o[y * 64 + x] = (byte)((c.R * 3 + c.G * 6 + c.B) / 10); }
   return o;
  }
 }
 /* E540 (WHITE ALBUM2 opening, live 2026-11-13): one thin white line on a dark screen replacing another moves the 64x36
    thumbnail by only 0.6-0.8 on average, under the 1.2 the scan used, so no card after the first was read. A change is also
    eight cells moving by 16 or more (a new line: 14-68 cells; drifting snow and sparkles: 0-4). */
 public static bool Changed(byte[] a, byte[] b) {
  if (Differ(a, b) >= 1.2) return true;
  int cells = 0; for (int i = 0; i < a.Length; i++) if (Math.Abs(a[i] - b[i]) >= 16 && ++cells >= 8) return true;
  return false;
 }
 public static double Differ(byte[] a, byte[] b) { if (a == null || b == null || a.Length != b.Length) return 255; long s = 0; for (int i = 0; i < a.Length; i++) s += Math.Abs(a[i] - b[i]); return (double)s / a.Length; }

 // OCR puts spaces between Japanese characters; they are dropped next to CJK characters.
 public static string Tidy(string s) {
  var o = new StringBuilder(); s = (s ?? "").Trim();
  for (int i = 0; i < s.Length; i++) {
   if (Char.IsWhiteSpace(s[i])) { int j = i; while (j < s.Length && Char.IsWhiteSpace(s[j])) j++; bool cjk = o.Length > 0 && j < s.Length && (Cjk(o[o.Length - 1]) || Cjk(s[j])); if (!cjk) o.Append(' '); i = j - 1; continue; }
   o.Append(s[i]);
  }
  return o.ToString();
 }
 static bool Cjk(char c) { return (c >= '　' && c <= 'ヿ') || (c >= '㐀' && c <= '鿿') || (c >= '＀' && c <= '￯'); }
 static bool Kana(char c) { return (c >= 'ぁ' && c <= 'ゟ') || (c >= 'ァ' && c <= 'ヺ'); }
 static bool Kanji(char c) { return (c >= '㐀' && c <= '鿿'); }
 // Japanese a reader would want: kana in it (Chinese text, a translation the game draws, has none), or a short kanji card
 // (第一章, 序幕); mostly Japanese characters; at least two of them.
 public static bool Japanese(string text) {
  string t = Tidy(text); int kana = 0, kanji = 0, letters = 0;
  foreach (char c in t) { if (Kana(c)) kana++; else if (Kanji(c)) kanji++; if (Char.IsLetterOrDigit(c)) letters++; }
  int jp = kana + kanji;
  if (jp < 2 || jp < letters * 0.6) return false;
  return kana >= 1 || (kanji >= 2 && kanji <= 8);
 }
 // Rows to groups: Japanese rows outside the dialogue, then neighbours (gap under 1.3 rows, similar height, overlapping
 // or sharing a centre line) joined into one item, a poem's lines read as one.
 public static List<List<Row>> ScanGroups(List<Row> rows, int w, int h, string dialog, string speaker, bool band, string active) { return ScanGroups(rows, w, h, dialog, speaker, band, active, Japanese); }
 public static List<List<Row>> ScanGroups(List<Row> rows, int w, int h, string dialog, string speaker, bool band, string active, Func<string, bool> accept) {
  var skip = new bool[rows.Count];
  foreach (string known in new[] { dialog, active }) {
   if (known == null) continue; var f = Find(rows, known); if (f == null) continue;
   int top = rows[f.First].Box.Top, bottom = rows[f.Last].Box.Bottom, size = Math.Max(8, rows[f.First].Box.Height);
   for (int i = 0; i < rows.Count; i++) { var b = rows[i].Box; if (i >= f.First && i <= f.Last) skip[i] = true; else if (known == dialog && b.Bottom > top - size * 3 && b.Top < bottom + size) skip[i] = true; }
  }
  if (speaker != null) { string sp = Plain(speaker, null); for (int i = 0; i < rows.Count; i++) { string p = Plain(rows[i].Text, null); if (p.Length > 0 && p.Length <= sp.Length + 2 && Lcs(p, sp) >= Math.Max(1, p.Length - 1)) skip[i] = true; } }
  var keep = new List<Row>();
  for (int i = 0; i < rows.Count; i++) {
   if (skip[i]) continue; var b = rows[i].Box;
   if (band && b.Top + b.Height / 2 > h * 0.6) continue;
   if (b.Height < Math.Max(6, h / 90) || !accept(rows[i].Text)) continue;
   keep.Add(new Row(Tidy(rows[i].Text), b));
  }
  keep.Sort((a, c) => a.Box.Top.CompareTo(c.Box.Top));
  /* one line the OCR split at a wide gap (a comma, a centred phrase): same baseline, similar height, gap under two characters */
  keep.Sort((a, c) => Math.Abs(a.Box.Top - c.Box.Top) > Math.Min(a.Box.Height, c.Box.Height) / 2 ? a.Box.Top.CompareTo(c.Box.Top) : a.Box.Left.CompareTo(c.Box.Left));
  for (int i = keep.Count - 1; i > 0; i--) { var p = keep[i - 1].Box; var q = keep[i].Box; int hh = Math.Max(p.Height, q.Height);
   if (Math.Abs(p.Top - q.Top) <= hh / 3 && Math.Min(p.Height, q.Height) >= hh * 0.7 && q.Left >= p.Left && q.Left - p.Right < hh * 2) { keep[i - 1] = new Row(keep[i - 1].Text + keep[i].Text, Rectangle.Union(p, q)); keep.RemoveAt(i); } }
  var groups = new List<List<Row>>();
  foreach (var r in keep) {
   List<Row> into = null;
   foreach (var g in groups) {
    var p = g[g.Count - 1].Box; var q = r.Box;
    double hh = Math.Max(p.Height, q.Height), gap = q.Top - p.Bottom;
    bool near = gap < hh * 1.3 && gap > -hh * 0.5 && Math.Min(p.Height, q.Height) >= hh * 0.6;
    bool aligned = Math.Min(p.Right, q.Right) > Math.Max(p.Left, q.Left) || Math.Abs((p.Left + p.Right) - (q.Left + q.Right)) / 2 < hh * 2;
    if (near && aligned) { into = g; break; }
   }
   if (into == null) { into = new List<Row>(); groups.Add(into); }
   into.Add(r);
  }
  return groups;
 }
 public static string GroupText(List<Row> g) { var s = new StringBuilder(); foreach (var r in g) s.Append(r.Text); return s.ToString(); }
 static bool Same(string a, string b) { string p = Plain(a, null), q = Plain(b, null); if (p.Length == 0 || q.Length == 0) return false; return Lcs(p, q) >= Math.Max(p.Length, q.Length) * 0.6; }
 static bool Overlap(List<Row> a, List<Row> b) {
  Rectangle u = a[0].Box, v = b[0].Box; foreach (var r in a) u = Rectangle.Union(u, r.Box); foreach (var r in b) v = Rectangle.Union(v, r.Box);
  return u.IntersectsWith(v);
 }
 void ScanReconcile(List<List<Row>> groups, int w, int h) { ScanReconcile(groups, new List<List<Row>>(), w, h); }
 void ScanReconcile(List<List<Row>> groups, List<List<Row>> foreignGroups, int w, int h) {
  foreach(var group in groups) ShowGroup(group,false,w,h);
  foreach(var group in foreignGroups) ShowGroup(group,true,w,h);
 }
 void ShowGroup(List<Row> rows,bool foreign,int w,int h) {
  if(MenuRows.Count!=0 && rows.Exists(IsMenuRow))return;
  var item=new ScanItem{Id=++ScanId,Text=GroupText(rows),Rows=rows,Foreign=foreign};
  ScanItems.Add(item);
  ScanEmit(item,w,h,true);
 }
 void ScanEmit(ScanItem it,int w,int h,bool visible) {
  var parts = new List<object>();
  if (visible) foreach (var r in it.Rows) parts.Add(new { text = r.Text, x = r.Box.Left, y = r.Box.Top, w = r.Box.Width, h = r.Box.Height, color = r.Color, glow = r.Glow });
  string alt = null; if (it.Foreign) foreach (var r in it.Rows) if (r.Alt != null) { alt = r.Alt; break; }
  Emit(new { type = "artText", id = it.Id, text = it.Text, visible = visible, source = "ocr", foreign = it.Foreign, alt = alt, rows = parts, sw = w, sh = h, dialogSeen = ScanDialogSeen, others = ScanOthers, once = false, at = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() });
 }
 /* 2026-11-26 (死に逝く君、館に芽吹く憎悪, integration run 12:50:55: the game's LOAD screen read as 「NO. 03」「NO. 04」…「2026 / 11 / 16 …」 while
    MeguLit's line stayed over it). A save or load screen shows each slot's save time; the dialogue screen does not show two of
    them. Rows with a date (y/m/d, m/d with a time, 年月日) are counted and the count goes out when it changes (artScreen);
    MeguLit hides its line while there are two or more (core hook-native artScreen). */
 static readonly System.Text.RegularExpressions.Regex DateRow = new System.Text.RegularExpressions.Regex(@"(\d{2,4}\s*[/／.\-]\s*\d{1,2}\s*[/／.\-]\s*\d{1,2})|(\d{1,2}\s*[/／]\s*\d{1,2}.{0,6}\d{1,2}\s*[:：]\s*\d{2})|(\d{1,4}\s*年\s*\d{1,2}\s*月\s*\d{1,2}\s*日)");
 volatile int ScanDates;
 public static int DateRows(List<Row> rows) { int n = 0; if (rows != null) foreach (var r in rows) if (r != null && r.Text != null && DateRow.IsMatch(r.Text)) n++; return n; }
 void ScanClear(bool resetDates=true) { ShowPicture(null); foreach (var x in ScanItems) ScanEmit(x, 0, 0, false); ScanItems.Clear(); if (resetDates && ScanDates != 0) { ScanDates = 0; Emit(new { type = "artScreen", dates = 0 }); } }

 /* diagnostics: the art scan on a saved picture (--art-scan-file <png>): groups, foreign groups and their sampled colours */
 public static string ScanFile(string file) {
  var o = new StringBuilder(); var locator = new PageLocator(m => { });
  try { locator.Engine = OcrEngine.TryCreateFromLanguage(new Language("ja")); } catch { } if (locator.Engine == null) return "no Japanese OCR";
  OcrEngine zhEngine = null; try { zhEngine = OcrEngine.TryCreateFromLanguage(new Language("zh-Hans-CN")); } catch { }
  using (var src = new Bitmap(file)) using (var image = new Bitmap(src.Width, src.Height, PixelFormat.Format24bppRgb)) {
   using (var g = Graphics.FromImage(image)) g.DrawImage(src, 0, 0, src.Width, src.Height);
   var rows = locator.Read(image, image.Width, image.Height); var groups = ScanGroups(rows, image.Width, image.Height, null, null, false, null);
   var fgs = zhEngine != null ? SplitForeign(locator, image, image.Width, image.Height, rows, groups, null, null, false, null, zhEngine) : new List<List<Row>>();
   foreach (var gr in groups) foreach (var r in gr) { Paint(image, r); o.AppendLine("ja " + r.Text + " " + r.Box + " " + r.Color + " " + r.Glow); }
   foreach (var gr in fgs) foreach (var r in gr) { Paint(image, r); o.AppendLine("foreign " + r.Text + " alt=" + r.Alt + " " + r.Box + " " + r.Color + " " + r.Glow); }
   if (o.Length == 0) foreach (var r in rows) o.AppendLine("raw " + r.Text + " " + r.Box);
  }
  return o.ToString();
 }
 public static string ScanSelfTest() {
  Func<string, int, int, int, Row> row = (t, x, y, hh) => new Row(t, new Rectangle(x, y, 40 * t.Length, hh));
  { var dark = new byte[64 * 36]; var line = (byte[])dark.Clone(); for (int x = 14; x < 46; x++) line[18 * 64 + x] = 60; var snow = (byte[])dark.Clone(); for (int i = 0; i < 4; i++) snow[i * 300] = 90;
    if (Differ(dark, line) >= 1.2 || !Changed(dark, line) || Changed(dark, snow)) return "changed"; }
  if (Tidy("館 が あ る") != "館がある" || Tidy("Save  Load") != "Save Load") return "tidy";
  if (!Japanese("館がある") || !Japanese("第一章") || Japanese("这是中文翻译文本内容") || Japanese("SAVE") || Japanese("あ")) return "japanese";
  // A centred two-line card, the dialogue line with its name above it in the box, and a menu row: only the card is art.
  var rows = new List<Row> { row("館がある", 560, 300, 40), row("寝起きざまのように", 460, 352, 40), row("メル", 120, 560, 28), row("「おはようございます」と彼女は言った。", 120, 600, 32), row("セーブ ロード", 900, 690, 20) };
  var g = ScanGroups(rows, 1280, 720, "「おはようございます」と彼女は言った。", "メル", true, null);
  if (g.Count != 1 || GroupText(g[0]) != "館がある寝起きざまのように" || g[0].Count != 2) return "groups " + g.Count;
  // No dialogue (an opening): rows far apart are separate items.
  var o = ScanGroups(new List<Row> { row("館がある", 560, 120, 40), row("寝起きざまのように", 460, 500, 40) }, 1280, 720, null, null, false, null);
  if (o.Count != 2) return "separate " + o.Count;
  // A line the hook already placed (art mode) is not read twice.
  var a = ScanGroups(new List<Row> { row("館がある", 560, 300, 40) }, 1280, 720, null, null, false, "館がある");
  if (a.Count != 0) return "active";
  // One settled page produces an immediately readable group; leaving it clears that group.
  var sent = new List<string>(); var loc = new PageLocator(m => { var t = m.GetType(); sent.Add(t.GetProperty("visible").GetValue(m, null) + ":" + t.GetProperty("text").GetValue(m, null)); });
  var card = new List<List<Row>> { new List<Row> { row("館がある", 560, 300, 40) } };
  loc.ScanReconcile(card, 1280, 720);loc.ScanClear();
  if(sent.Count!=2||sent[0]!="True:館がある"||sent[1]!="False:館がある")return "page lifetime";
  sent.Clear();
  // An already visible OCR copy is withdrawn when the catalog field appears.
  loc.ScanReconcile(card, 1280, 720);
  string caption = card[0][0].Text;
  loc.RequestMenu(IntPtr.Zero, "title", caption);
  var field = loc.MenuFields["title"];
  var found = new Found { First = 0, Last = 0 };
  sent.Clear();
  field.ArtEmit(1, caption, found, card[0], 1280, 720, true);
  loc.ScanReconcile(card, 1280, 720);
  if (String.Join(",", sent.ToArray()) != "False:" + caption + ",True:" + caption) return "duplicate catalog OCR: " + String.Join(",", sent.ToArray());
  field.ArtEmit(1, caption, null, null, 1280, 720, false);
  sent.Clear();
  loc.ScanReconcile(card, 1280, 720);
  if (String.Join(",", sent.ToArray()) != "True:" + caption) return "OCR did not resume after catalog closed";
  if (Differ(new byte[] { 1, 2 }, new byte[] { 1, 2 }) != 0) return "differ";
  return "0";
 }

 void Report(Found f, List<Row> rows, string text, int w, int h) {
  int x0 = int.MaxValue, x1 = 0, size = 0;
  for (int i = f.First; i <= f.Last; i++) { var b = rows[i].Box; x0 = Math.Min(x0, b.Left); size += b.Height; }
  size = Math.Max(6, size / (f.Last - f.First + 1));
  for (int i = f.First; i <= f.Last; i++) x1 = Math.Max(x1, rows[i].Box.Right - size);
  if (x1 < x0) x1 = x0;
  int y0 = rows[f.First].Box.Top, y1 = rows[f.Last].Box.Top;
  bool nvl = y0 < h * 0.5;
  bool same = nvl && PreviousNvl && PreviousText != null && Find(rows, PreviousText) != null;
  lock (Gate) { AdvRun = nvl ? 0 : Math.Min(12, AdvRun + 1); if (nvl) Skipped = 0; }
  PreviousText = text; PreviousNvl = nvl;
  long line = ++Line;
  string drawn = String.Join("\n", f.Parts.ToArray());
  int count = 0; foreach (char c in drawn) if (c != '\n') count++;
  long now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
  Emit(new { type = "hookEngineLine", engine = "ocr", phase = "begin", line = line, same = same, nvl = nvl, x0 = x0, y0 = y0, x1 = x1, y1 = y1, size = size, sw = w, sh = h, count = 0, text = "", at = now });
  Emit(new { type = "hookEngineLine", engine = "ocr", phase = "end", line = line, same = same, nvl = nvl, x0 = x0, y0 = y0, x1 = x1, y1 = y1, size = size, sw = w, sh = h, count = count, text = drawn, at = now });
 }


 // ---- choices (E407) -----------------------------------------------------------------------------------------------
 // Choice texts come from the hook's other streams (read-only). Each is looked up on its own in the OCR rows; only the
 // ones drawn as a row of their own come back, with their pixel boxes, so the reader can draw over the buttons.
 readonly object OcrLock = new object();
 int ChoiceSerial;
 // quick: a game nobody calibrated (core/gal-native.cjs): the options are looked for as soon as the picture stands still, and again when
 // it changes, instead of once after a fixed wait
 public void RequestChoices(IntPtr target, List<string> options, bool loose = false, bool quick = false) {
  if (target == IntPtr.Zero || options == null || options.Count == 0 || options.Count > 12) return;
  int serial = Interlocked.Increment(ref ChoiceSerial);
  /* 2026-12-25 (Light.vn: a game's first lines had an empty text box for half a minute) called on the bridge's loop: Reads loads the detector, or
     waits for the look that is reading a picture with it (8 s each on a slow computer), and until then nothing hidden came back on the screen */
  Watch(serial, target, () => {
   if (quick && Reads) { LocateWatch(target, options, serial, loose); return; }
   Thread.Sleep(350); if (!Current(serial)) return;
   CaptureSchedule.For(target).Run(CaptureSchedule.Use.Choices, () => LocateChoices(target, options, serial, loose), current: () => Current(serial), retryCurrent: true);
  });
 }
 /* an option made only of punctuation (「…………」) has nothing OCR could match */
 static bool Missing(List<Row> rows, List<string> options) { foreach (var o in options) { if (Plain(o, null).Length < 2) continue; if (Find(rows, o) == null) return true; } return false; }
 /* bands 30% high every 15%; on a wide picture each band is also read in three overlapping half-width tiles, which OCR
    reads at twice the size (a full-width band of a 1920 picture misread 「おはよう」 as 「おばよ?」) */
 List<Row> ReadBands(Bitmap image, int w, int h, int serial = -1) {
  var all = new List<Row>(); int band = Math.Max(48, h * 30 / 100), step = Math.Max(24, h * 15 / 100);
  var cols = new List<int[]>(); if (w >= 1400) { int tw = w / 2; cols.Add(new[] { 0, tw }); cols.Add(new[] { w / 4, tw }); cols.Add(new[] { w - tw, tw }); } else cols.Add(new[] { 0, w });
  for (int top = 0; top < h; top += step) {
   int bh = Math.Min(band, h - top); if (bh < 24) break; if (serial >= 0 && (serial != ChoiceSerial || Disposed)) break; /* a newer request took over */
   foreach (var c in cols)
    using (var part = image.Clone(new Rectangle(c[0], top, c[1], bh), image.PixelFormat)) {
     List<Row> got; lock (OcrLock) got = Read(part, c[1], bh);
     foreach (var r in got) all.Add(new Row(r.Text, new Rectangle(r.Box.Left + c[0], r.Box.Top + top, r.Box.Width, r.Box.Height)));
    }
   if (top + bh >= h) break;
  }
  return all;
 }
 static List<Row> Merge(List<Row> rows, List<Row> extra) {
  var list = new List<Row>(rows);
  foreach (var r in extra) {
   bool dup = false;
   foreach (var q in list) { var i = Rectangle.Intersect(q.Box, r.Box); if (i.Width * i.Height > 0.5 * Math.Min(q.Box.Width * q.Box.Height, r.Box.Width * r.Box.Height)) { dup = true; break; } }
   if (!dup) list.Add(r);
  }
  list.Sort((a, c) => Math.Abs(a.Box.Top - c.Box.Top) > Math.Min(a.Box.Height, c.Box.Height) / 2 ? a.Box.Top.CompareTo(c.Box.Top) : a.Box.Left.CompareTo(c.Box.Left));
  return list;
 }
 /* 2026-12-26 (WHITE ALBUM2 「１．電話をかける」, the option handed over is 「電話をかける」): the game numbers its rows and the
    option has no number, so the option starts after it; the row's box began at the number and the readings sat two
    characters too far left. A row whose option carries the number itself keeps its box. */
 static readonly System.Text.RegularExpressions.Regex RowNumber = new System.Text.RegularExpressions.Regex("^\\s*[0-9０-９]{1,2}\\s*[．.：:・、。]\\s*");
 static Rectangle AfterNumber(Row row, string option) {
  if (row.Text == null || RowNumber.IsMatch(option)) return row.Box;
  var m = RowNumber.Match(row.Text); if (!m.Success) return row.Box;
  int all = Glyphs(row.Text), number = Glyphs(m.Value); if (all <= number) return row.Box;
  int cut = row.Box.Width * number / all; return new Rectangle(row.Box.Left + cut, row.Box.Top, row.Box.Width - cut, row.Box.Height);
 }
 static int Glyphs(string s) { int n = 0; foreach (char c in s) if (!char.IsWhiteSpace(c)) n++; return n; }
 /* the boxes of the options on the OCR rows (shared by the live locator and --choice-file) */
 static void ChoiceItems(List<Row> rows, List<string> options, List<object> items, List<string> missed, bool loose = false, List<Rectangle> lines = null) {
  var rowOf = new int[options.Count]; var used = new HashSet<int>(); var finds = new Found[options.Count]; for (int k = 0; k < options.Count; k++) finds[k] = Find(rows, options[k]);
  /* one row is one option: 「高島の教室へ」 also reaches 60 % of the row of 「自分の教室へ」 when its own row was not read */
  for (int k = 0; k < options.Count; k++) for (int o = 0; o < options.Count && finds[k] != null; o++) {
   if (o == k || finds[o] == null || finds[k].First != finds[k].Last || finds[o].First != finds[k].First || finds[o].Last != finds[k].First) continue;
   string row = Plain(rows[finds[k].First].Text, null); int mine = Lcs(row, Plain(options[k], null)), its = Lcs(row, Plain(options[o], null));
   if (mine < its || mine == its && o < k) finds[k] = null;
  }
  for (int k = 0; k < options.Count; k++) {
   string option = options[k]; rowOf[k] = -1;
   var f = finds[k];
   /* 2026-11-13 (ATRI 「アトリを行かせるアトリは俺が預かる」, CLANNAD, Summer Pockets: the engine hands every option over as one
      glued string): a match over rows standing apart (a gap of at least 0.8 row height, so not one line wrapped) is one
      option per row, cut where each row ends (Find's Parts). */
   if (f != null && f.Last > f.First && f.Parts.Count == f.Last - f.First + 1) {
    bool apart = true;
    for (int i = f.First; i < f.Last && apart; i++) { var a = rows[i].Box; var b = rows[i + 1].Box; apart = b.Top - a.Bottom >= 0.8 * Math.Min(a.Height, b.Height); }
    if (apart) { for (int i = f.First; i <= f.Last; i++) { string part = f.Parts[i - f.First]; var q = rows[i].Box; used.Add(i); if (part.Length > 0) items.Add(new { text = part, x0 = q.Left, y0 = q.Top, x1 = q.Right, y1 = q.Bottom }); } continue; }
   }
   if (f == null || f.Last - f.First > 1) { missed.Add(option); continue; }
   int x0 = int.MaxValue, y0 = int.MaxValue, x1 = 0, y1 = 0;
   for (int i = f.First; i <= f.Last; i++) { used.Add(i); var q = f.First == f.Last ? AfterNumber(rows[i], option) : rows[i].Box; x0 = Math.Min(x0, q.Left); y0 = Math.Min(y0, q.Top); x1 = Math.Max(x1, q.Right); y1 = Math.Max(y1, q.Bottom); }
   if (f.First == f.Last) rowOf[k] = f.First;
   items.Add(new { text = option, x0 = x0, y0 = y0, x1 = x1, y1 = y1 });
  }
  /* 2026-11-13 (CLANNAD: OCR read 「やめておく」 as 「ゃあそく彡~」 on the row right under 「上書きで何か吹き込む」): the options come in
     their on-screen order, so a missed option takes the unused row next to its found neighbour when that row lines up with
     it (same left edge or same centre within a row height), sits within two row heights and has about as many characters */
  for (int k = 0; k < options.Count; k++) {
   if (rowOf[k] >= 0 || !missed.Contains(options[k])) continue; int n = Plain(options[k], null).Length; if (n < 2) continue;
   foreach (int dir in new[] { -1, 1 }) {
    int nb = k + dir; if (nb < 0 || nb >= options.Count || rowOf[nb] < 0) continue;
    int r = rowOf[nb] - dir; if (r < 0 || r >= rows.Count || used.Contains(r)) continue;
    Rectangle a = rows[rowOf[nb]].Box, q = rows[r].Box; int h = Math.Max(a.Height, q.Height), m = Plain(rows[r].Text, null).Length;
    bool lined = Math.Abs(a.Left - q.Left) <= h || Math.Abs((a.Left + a.Right) / 2 - (q.Left + q.Right) / 2) <= h;
    bool near = Math.Abs((q.Top + q.Bottom) / 2 - (a.Top + a.Bottom) / 2) <= 2.5 * h;
    if (!lined || !near || m < n * 0.5 || m > n * 1.6) continue;
    used.Add(r); rowOf[k] = r; missed.Remove(options[k]); items.Add(new { text = options[k], x0 = q.Left, y0 = q.Top, x1 = q.Right, y1 = q.Bottom }); break;
   }
  }
  if (loose) LooseChoices(rows, options, items, missed, rowOf, used);
  if (lines == null || missed.Count == 0 || missed.Count == options.Count) return;
  var boxes = new Rectangle[options.Count]; for (int k = 0; k < options.Count; k++) if (rowOf[k] >= 0) boxes[k] = rows[rowOf[k]].Box; else if (!missed.Contains(options[k])) return;
  if (!MenuBoxes(lines, boxes)) return;
  for (int k = 0; k < options.Count; k++) if (rowOf[k] < 0 && missed.Remove(options[k])) items.Add(new { text = options[k], x0 = boxes[k].Left, y0 = boxes[k].Top, x1 = boxes[k].Right, y1 = boxes[k].Bottom });
 }
 /* 2026-12-25 (options in a wide-set serif on see-through plates: 「体育館へ」 read as 「休市館へ」, 「屋上へ」 as nothing) the options stand in their
    order, one under another on one edge or one middle, or side by side: when the picture has as many such lines as there are options, and
    every option that was read is on its own one, the lines left are the options that were not. With more lines than options (a tool bar
    on the same edge) the options are the ones in even steps. boxes: empty where not read. */
 public static bool MenuBoxes(List<Rectangle> lines, Rectangle[] boxes) {
  int n = boxes.Length, first = Array.FindIndex(boxes, b => !b.IsEmpty); if (first < 0) return false; var seed = boxes[first];
  for (int way = 0; way < 3; way++) {
   var menu = lines.FindAll(l => Math.Max(l.Height, seed.Height) <= Math.Min(l.Height, seed.Height) * 1.4 && Aligned(l, seed, way));
   if (way == 2) menu.Sort((a, b) => a.Left.CompareTo(b.Left)); else menu.Sort((a, b) => a.Top.CompareTo(b.Top));
   int from = menu.FindIndex(l => On(l, seed)) - first; if (from < 0 || from + n > menu.Count) continue; bool even = true;
   if (menu.Count > n) { var steps = new List<int>(); for (int k = 1; k < n; k++) steps.Add(way == 2 ? menu[from + k].Left - menu[from + k - 1].Left : menu[from + k].Top - menu[from + k - 1].Top); steps.Sort(); even = n > 2 && steps[n - 2] <= steps[0] * 1.2; }
   menu = menu.GetRange(from, n); for (int k = 0; k < n && even; k++) even = boxes[k].IsEmpty || On(menu[k], boxes[k]);
   if (!even) continue;
   for (int k = 0; k < n; k++) if (boxes[k].IsEmpty) boxes[k] = menu[k];
   return true;
  }
  return false;
 }
 static bool On(Rectangle line, Rectangle box) { return line.Contains(box.Left + box.Width / 2, box.Top + box.Height / 2); }
 // way 0: on one middle, 1: on one left edge, 2: on one row
 static bool Aligned(Rectangle l, Rectangle seed, int way) {
  int off = way == 0 ? (l.Left + l.Right - seed.Left - seed.Right) / 2 : way == 1 ? l.Left - seed.Left : (l.Top + l.Bottom - seed.Top - seed.Bottom) / 2;
  return Math.Abs(off) <= Math.Min(l.Height, seed.Height) / 2;
 }
 /* 2026-11-27 (アイキス3 sexy, NeXAS: yellow options with a dark outline on a white box; Windows OCR read 「１・ちょっと教えて欲しい」 as
    「1。ちょっとい」 and 「２・当然みんなの事はちゃんと知ってる」 as 「2・当んな鵺ゃんと加てる」, half the characters and few wrong ones, so
    no option reached Find's 60 %) profile choice.ocrLoose: a still missed option takes the unused row that is plainly its own:
    at least 45 % of the option, at least 70 % of the row, and over twice what that row shares with any other option. */
 static void LooseChoices(List<Row> rows, List<string> options, List<object> items, List<string> missed, int[] rowOf, HashSet<int> used) {
  var plainOpt = new string[options.Count]; for (int k = 0; k < options.Count; k++) plainOpt[k] = Plain(options[k], null);
  for (int k = 0; k < options.Count; k++) {
   if (rowOf[k] >= 0 || !missed.Contains(options[k]) || plainOpt[k].Length < 4) continue;
   int best = -1, bestL = 0;
   for (int r = 0; r < rows.Count; r++) {
    if (used.Contains(r)) continue; string row = Plain(rows[r].Text, null); if (row.Length < 3) continue;
    int l = Lcs(row, plainOpt[k]); if (l < plainOpt[k].Length * 0.45 || l < row.Length * 0.7 || l <= bestL) continue;
    bool own = true; for (int o = 0; o < options.Count && own; o++) if (o != k && Lcs(row, plainOpt[o]) * 2 >= l) own = false;
    if (own) { best = r; bestL = l; }
   }
   if (best < 0) continue;
   var q = rows[best].Box; used.Add(best); rowOf[k] = best; missed.Remove(options[k]); items.Add(new { text = options[k], x0 = q.Left, y0 = q.Top, x1 = q.Right, y1 = q.Bottom });
  }
 }
 /* LooseChoices on the OCR rows of the アイキス3 sexy choice screen (GalWindowBridge --self-test) */
 public static bool LooseSelfTest() {
  var opts = new List<string> { "１・ちょっと教えて欲しい", "２・当然みんなの事はちゃんと知ってる" };
  Func<string, int, Row> row = (t, y) => new Row(t, new Rectangle(410, y, 440, 32));
  var rows = new List<Row> { row("1 。 ち ょ っ と い", 210), row("2 ・ 当 ん な 鵺 ゃ ん と 加 て る", 260), row("Save", 690) };
  var items = new List<object>(); var missed = new List<string>(); ChoiceItems(rows, opts, items, missed);
  if (items.Count != 0 || missed.Count != 2) return false; /* the strict match finds neither */
  items.Clear(); missed.Clear(); ChoiceItems(rows, opts, items, missed, true);
  if (items.Count != 2 || missed.Count != 0) return false;
  /* a row that is not plainly one option (shares as much with the other) stays unplaced */
  var opts2 = new List<string> { "ちょっと待って", "ちょっと考える" };
  items.Clear(); missed.Clear(); ChoiceItems(new List<Row> { row("ちょっと", 210) }, opts2, items, missed, true);
  if (items.Count != 0 || missed.Count != 2) return false;
  /* the game's own number in front of an option is not part of it (WHITE ALBUM2): the box starts at the option */
  items.Clear(); missed.Clear(); ChoiceItems(new List<Row> { row("１ ． 電 話 を か け る", 210), row("２ ・ メ ー ル を 送 る", 260) }, new List<string> { "電話をかける", "メールを送る" }, items, missed);
  string numbered = new System.Web.Script.Serialization.JavaScriptSerializer().Serialize(items);
  return items.Count == 2 && missed.Count == 0 && numbered.Split(new[] { "\"x0\":520" }, StringSplitOptions.None).Length == 3 && numbered.Split(new[] { "\"x1\":850" }, StringSplitOptions.None).Length == 3;
 } public static string ChoiceFile(string file, string optionList, bool loose = false) {
  var locator = new PageLocator(m => { }); try { locator.Engine = OcrEngine.TryCreateFromLanguage(new Language("ja")); } catch { } if (locator.Engine == null && !Reads) return "no Japanese OCR";
  var options = new List<string>(optionList.Split('|'));
  using (var src = new Bitmap(file)) using (var image = new Bitmap(src.Width, src.Height, PixelFormat.Format24bppRgb)) {
   using (var g = Graphics.FromImage(image)) g.DrawImage(src, 0, 0, src.Width, src.Height);
   List<Rectangle> lines; var rows = locator.OptionRows(image, options, out lines); if (locator.Engine != null && Missing(rows, options)) rows = Merge(rows, locator.ReadBands(image, image.Width, image.Height));
   var items = new List<object>(); var missed = new List<string>(); ChoiceItems(rows, options, items, missed, loose, lines);
   return new System.Web.Script.Serialization.JavaScriptSerializer().Serialize(new { items = items, missed = missed });
  }
 }

 /* 2026-12-25 (S39, LiveMaker: both options had no reading and no translation) options that are pictures: the engine says where each one
    stands on its canvas (ToMe_ENGINE_TEXT ev=picture), the words are read off that part of the game's picture. boxes: x,y,w,h each. */
 public void RequestPictures(IntPtr target, List<Rectangle> boxes, int cw, int ch) {
  if (target == IntPtr.Zero || boxes == null || boxes.Count == 0 || boxes.Count > 12 || cw < 64 || ch < 64) return;
  int serial = Interlocked.Increment(ref ChoiceSerial);
  LoopWorker.Start(delegate(){
   Thread.Sleep(350);if(serial!=ChoiceSerial||Disposed)return;
   try{CaptureSchedule.For(target).Run(CaptureSchedule.Use.Choices,delegate{
    if (!EngineTried) { EngineTried = true; try { Engine = OcrEngine.TryCreateFromLanguage(new Language("ja")); } catch { Engine = null; } }
    if (Engine == null && !Reads) { Emit(new { type = "hookChoiceBoxes", pictures = true, items = new object[0], status = "no Japanese OCR" }); return false; }
    RECT rect; if (!GetClientRect(target, out rect) || rect.Right < 64 || rect.Bottom < 64 || rect.Right > 7680 || rect.Bottom > 4320) return false;
    using (var image = new Bitmap(rect.Right, rect.Bottom, PixelFormat.Format24bppRgb)) {
     if (!GameCapture.ScheduledBlt(target, image)) return false;
     var items = ReadPictures(image, boxes, cw, ch); if (serial != ChoiceSerial || Disposed) throw new OperationCanceledException();
     Emit(new { type = "hookChoiceBoxes", pictures = true, sw = image.Width, sh = image.Height, items = items.ToArray(), status = items.Count == boxes.Count ? "found" : "miss" });
     return true;
    }
   },current:()=>!Disposed&&serial==ChoiceSerial,retryCurrent:true);}
   catch(Exception e){Emit(new{type="pageLocateStatus",status="choice error "+e.Message});}
  },"MeguLit choices");
 }
 /* the canvas keeps its shape inside the window. The words are read as black on white: a see-through plate shows the scene behind it, which
    Windows OCR takes for letters */
 List<object> ReadPictures(Bitmap image, List<Rectangle> boxes, int cw, int ch) {
  var items = new List<object>(); var lines = Reads ? TextDetect.Lines(image) : null; double k = Math.Min(image.Width / (double)cw, image.Height / (double)ch), ox = (image.Width - cw * k) / 2, oy = (image.Height - ch * k) / 2;
  for (int i = 0; i < boxes.Count; i++) {
   var b = Rectangle.Intersect(new Rectangle((int)Math.Round(ox + boxes[i].X * k), (int)Math.Round(oy + boxes[i].Y * k), (int)Math.Round(boxes[i].Width * k), (int)Math.Round(boxes[i].Height * k)), new Rectangle(0, 0, image.Width, image.Height));
   if (b.Width < 16 || b.Height < 8) continue;
   if (lines != null) {
    var said = new StringBuilder(); Rectangle letters = Rectangle.Empty;
    foreach (var l in lines) if (b.Contains(l.Left + l.Width / 2, l.Top + l.Height / 2)) { var r = Printed(image, l); if (r == null) continue; said.Append(r.Text); letters = letters.IsEmpty ? l : Rectangle.Union(letters, l); }
    if (!letters.IsEmpty) items.Add(new { index = i, text = said.ToString(), x0 = letters.Left, y0 = letters.Top, x1 = letters.Right, y1 = letters.Bottom });
    continue;
   }
   using (var ink = Ink(image, b)) {
    List<Row> rows; lock (OcrLock) rows = Read(ink, ink.Width, ink.Height);
    var text = new StringBuilder(); Rectangle all = Rectangle.Empty; foreach (var r in rows) { text.Append(r.Text); all = all.IsEmpty ? r.Box : Rectangle.Union(all, r.Box); }
    string t = Tidy(text.ToString()); if (all.IsEmpty || !Japanese(t)) continue;
    int x = b.Left + all.Left - InkEdge, y = b.Top + all.Top - InkEdge;
    items.Add(new { index = i, text = t, x0 = Math.Max(b.Left, x), y0 = Math.Max(b.Top, y), x1 = Math.Min(b.Right, x + all.Width), y1 = Math.Min(b.Bottom, y + all.Height) });
   }
  }
  return items;
 }
 const int InkEdge = 8;

 // ---- the reader that ships with MeguLit (TextDetect.cs, TextRead.cs) ------------------------------------------------
 // 2026-12-25: Windows without its Japanese OCR component (most installations outside Japan) placed no option and read no picture.
 static bool Reads { get { return TextDetect.Available && TextRead.Available; } }
 // One line the detector found, as black on white; null when it is not Japanese the reader is sure of.
 // Letters on a picture as bright as they are (the option under the pointer on its lit plate) do not come apart in two shades: then the picture itself is read.
 static Row Printed(Bitmap image, Rectangle line) {
  if (line.Width < line.Height || line.Height < 8) return null; int air = Math.Max(1, line.Height / 10); Row was; long key = Key(image, line);
  lock (ReadBefore) if (ReadBefore.TryGetValue(key, out was)) return was == null ? null : new Row(was.Text, line) { Sure = was.Sure };
  was = PrintedNow(image, line, air); lock (ReadBefore) { if (ReadBefore.Count >= 64) ReadBefore.Clear(); ReadBefore[key] = was; } return was;
 }
 // What was read off the same pixels before: a look after the next click reads only the lines that are new.
 static readonly Dictionary<long, Row> ReadBefore = new Dictionary<long, Row>();
 static long Key(Bitmap image, Rectangle line) {
  var b = Rectangle.Intersect(line, new Rectangle(0, 0, image.Width, image.Height)); long key = 1469598103934665603L ^ ((long)b.Width << 20) ^ b.Height; var data = image.LockBits(b, ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb);
  try { var row = new byte[b.Width * 3]; for (int y = 0; y < b.Height; y++) { System.Runtime.InteropServices.Marshal.Copy(new IntPtr(data.Scan0.ToInt64() + (long)y * data.Stride), row, 0, row.Length); foreach (byte v in row) key = unchecked((key ^ v) * 1099511628211L); } } finally { image.UnlockBits(data); }
  return key;
 }
 // Two pictures of the line: its ink alone and the line as it is. Letters with a white rim over a drawing lose strokes in the first (素晴らしき
 // 日々（素晴日）: 考えてた read 考しえてた, 自分 read 白分), others drown in the drawing in the second. The one without a doubtful letter is taken;
 // Row.Sure is how sure the reader is of the letter it is least sure of.
 static Row PrintedNow(Bitmap image, Rectangle line, int air) {
  var cut = Rectangle.Intersect(Rectangle.Inflate(line, air, air), new Rectangle(0, 0, image.Width, image.Height)); double sure, weakest; string text;
  using (var ink = Ink(image, cut)) using (var plain = ink.Clone(new Rectangle(InkEdge, InkEdge, cut.Width, cut.Height), ink.PixelFormat)) text = TextRead.Line(plain, out sure, out weakest);
  if (text == null || sure < 0.8 || weakest < 0.97) using (var own = image.Clone(cut, PixelFormat.Format24bppRgb)) { double sure2, weakest2; string text2 = TextRead.Line(own, out sure2, out weakest2); if (text2 != null && (text == null || sure2 >= 0.8 && (sure < 0.8 || weakest2 > weakest))) { text = text2; sure = sure2; weakest = weakest2; } }
  if (text == null || sure < 0.8) return null; text = Kin(Tidy(text)); return Japanese(text) ? new Row(text, line) { Sure = weakest } : null;
 }
 // A letter alone between others that is katakana as well as kanji to the eye goes by the katakana next to it (徒花異譚（徒花异谭）: シロ was read
 // with the kanji for mouth). Longer words keep it (ドア口 is a word), so does one with a kanji after it.
 const string LikeKanji = "口力夕二工卜八", LikeKana = "ロカタニエトハ";
 static bool Katakana(char c) { return c >= 'ァ' && c <= 'ヺ' || c == 'ー'; }
 public static string Kin(string s) {
  var o = new StringBuilder(s);
  for (int i = 1; i < o.Length; i++) {
   int k = LikeKanji.IndexOf(o[i]); if (k < 0 || !Katakana(o[i - 1])) continue; char next = i + 1 < o.Length ? o[i + 1] : ' ';
   if (Katakana(next) || !Kanji(next) && (i < 2 || !Katakana(o[i - 2]))) o[i] = LikeKana[k];
  }
  return o.ToString();
 }
 static List<Row> PrintedRows(Bitmap image, List<Rectangle> lines) { var rows = new List<Row>(); foreach (var l in lines) { var r = Printed(image, l); if (r != null) rows.Add(r); } return rows; }
 // two options alike (「自分の教室へ」, 「高島の教室へ」) both reach the row of the one that was read
 static int Unplaced(List<Row> rows, List<string> options, List<Rectangle> lines) { var missed = new List<string>(); ChoiceItems(rows, options, new List<object>(), missed, false, lines); return missed.FindAll(o => Plain(o, null).Length >= 2).Count; }
 // Options are looked for at one size: a small game picture is read enlarged (800x600: a three-letter option was not seen at its own size).
 const int LookSide = 960;
 // The rows known options are looked for on: Windows OCR where it is, the shipped reader where it is not or missed one.
 List<Row> OptionRows(Bitmap image, List<string> options, out List<Rectangle> lines, bool shipped = false) {
  lines = null;
  var rows = new List<Row>(); if (Engine != null && !shipped) lock (OcrLock) rows = Read(image, image.Width, image.Height);
  if (!Reads || rows.Count > 0 && !Missing(rows, options) && Unplaced(rows, options, null) == 0) return rows;
  lines = TextDetect.Lines(image, LookSide); if (lines == null) return rows;
  // The lines as long as an option come first: with all options placed, the tool bar and the dialogue need not be read.
  var own = new List<Row>(); var later = new List<Rectangle>(); var likely = new List<Rectangle>();
  foreach (var l in lines) (options.Exists(o => { double n = Math.Max(1, Plain(o, null).Length), long_ = (double)l.Width / l.Height; return long_ >= n * 0.5 && long_ <= n * 1.8 + 1; }) ? likely : later).Add(l);
  own.AddRange(PrintedRows(image, likely));
  if (Unplaced(own, options, lines) == 0) return own;
  own.AddRange(PrintedRows(image, later)); own.Sort((a, c) => a.Box.Top != c.Box.Top ? a.Box.Top.CompareTo(c.Box.Top) : a.Box.Left.CompareTo(c.Box.Left)); return Missing(own, options) ? Merge(own, rows) : own;
 }
 // 2026-12-25 options nobody named: the game paints them and no stream, script or engine hook has them (core/choice-look.cjs asks). They
 // stand apart from each other, above the dialogue (bottom: the height it begins at, 0..1), one under another on one middle or one left
 // edge, or side by side on one row, in letters of one size. A paragraph's rows are closer, a tool bar is smaller or below the dialogue.
 public static List<Rectangle> OptionGroup(List<Rectangle> lines, int w, int h, double bottom) {
  var able = new List<Rectangle>(); foreach (var l in lines) if (l.Width >= l.Height * 1.7 && l.Height >= h * 0.024 && l.Height <= h * 0.1 && l.Bottom <= h * bottom) able.Add(l);
  var best = new List<Rectangle>();
  foreach (var seed in able) for (int way = 0; way < 3; way++) {
   var group = new List<Rectangle>();
   foreach (var l in able) {
    int size = Math.Min(l.Height, seed.Height); if (Math.Max(l.Height, seed.Height) > size * 1.4) continue;
    if (Aligned(l, seed, way)) group.Add(l);
   }
   if (way == 2) group.Sort((a, b) => a.Left.CompareTo(b.Left)); else group.Sort((a, b) => a.Top.CompareTo(b.Top));
   bool apart = group.Count >= 2 && group.Count <= 8;
   for (int i = 1; i < group.Count && apart; i++) { var a = group[i - 1]; var b = group[i]; apart = way == 2 ? b.Left - a.Right >= seed.Height * 1.5 : b.Top - a.Bottom >= Math.Min(a.Height, b.Height) * 0.7 && !able.Exists(l => l != a && l != b && l.Top >= a.Top && l.Bottom <= b.Bottom && l.Left < Math.Max(a.Right, b.Right) && l.Right > Math.Min(a.Left, b.Left)); }
   if (apart && (group.Count > best.Count || group.Count == best.Count && group[0].Height > best[0].Height)) best = group;
  }
  // a settings, save or backlog page has more on it than its aligned rows; a tool bar in smaller letters is none of it
  if (best.Count == 0) return best; var tall = best.ConvertAll(l => l.Height); tall.Sort();
  return able.FindAll(l => l.Height >= tall[0] * 0.8).Count - best.Count > 2 ? new List<Rectangle>() : best;
 }
 // What stood on the picture of an earlier line (a tool bar, a sign) is part of the screen, not a choice; so is a group shown as a choice
 // that the next line still has.
 List<Rectangle> StoodLines, ShownGroup;
 static bool SameBox(Rectangle a, Rectangle b) { var o = Rectangle.Intersect(a, b); return o.Width * (long)o.Height * 2 >= Math.Max(a.Width * (long)a.Height, b.Width * (long)b.Height); }
 static bool SameGroup(List<Rectangle> a, List<Rectangle> b) {
  if (a == null || b == null || a.Count != b.Count) return false;
  for (int i = 0; i < a.Count; i++) if (!SameBox(a[i], b[i])) return false;
  return true;
 }
 // The plates the options stand on, one to each box; null when they have none that is plain to see (letters on the bare picture, plates
 // that are no rectangles). Over and under the letters the colour steps the same way along the whole option; the sides stand at one place
 // for all of them. The translation then stays inside its option's plate instead of lying across the edge (the reader, item.row).
 public static List<Rectangle> Plates(Bitmap image, List<Rectangle> boxes) {
  int w = image.Width, h = image.Height; if (boxes.Count < 2) return null; byte[] px; int stride;
  var data = image.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb);
  try { stride = data.Stride; px = new byte[stride * h]; System.Runtime.InteropServices.Marshal.Copy(data.Scan0, px, 0, px.Length); } finally { image.UnlockBits(data); }
  Func<int, int, List<int>, bool> steps = (step, from, at) => { // from + each of at: the pixels compared with the ones two rows or columns on
   var up = new int[3]; var down = new int[3];
   foreach (int a in at) for (int c = 0; c < 3; c++) { int d = px[from + a + step + c] - px[from + a + c]; if (d >= 10) up[c]++; else if (d <= -10) down[c]++; }
   for (int c = 0; c < 3; c++) if (Math.Max(up[c], down[c]) * 5 >= at.Count * 4) return true; return false;
  };
  var tops = new List<int>(); var ends = new List<int>(); bool beside = boxes.TrueForAll(b => Aligned(b, boxes[0], 2)); int left = w, right = 0, low = int.MaxValue, high = 0;
  foreach (var b in boxes) {
   if (b.Left < 0 || b.Right > w || b.Height < 6 || b.Width < 1) return null;
   var across = new List<int>(); for (int x = b.Left; x < b.Right; x++) across.Add(x * 3);
   Func<int, bool> edge = y => y >= 0 && y + 2 < h && steps(stride * 2, y * stride, across);
   Func<int, int, int> find = (start, way) => {
    for (int k = 0; k < b.Height * 8 / 5; k++) { int y = start + way * k; if (!edge(y)) continue; int last = y; for (int j = 1; j < Math.Max(4, b.Height / 3); j++) if (edge(y + way * j)) last = y + way * j; return last + 1; }
    return -1;
   };
   int top = find(b.Top + b.Height / 6, -1), end = find(b.Bottom - b.Height / 6, 1); if (top < 0 || end < 0 || end - top < b.Height) { if (b != boxes[0] || beside) return null; continue; } // the question over the options may have no plate
   tops.Add(top); ends.Add(end); left = Math.Min(left, b.Left); right = Math.Max(right, b.Right); low = Math.Min(low, end - top); high = Math.Max(high, end - top);
  }
  if (tops.Count == 0) return null;
  // one plate, nothing to measure it by: the option stands in the middle of it, so there is as much room under the letters as over them
  if (tops.Count == 1) { var b = boxes[boxes.Count - 1]; int air = Math.Min(b.Top - tops[0], ends[0] - b.Bottom); if (air < 0) return null; tops[0] = b.Top - air; ends[0] = b.Bottom + air; }
  // a lit plate whose own lower edge is lost on the picture reached the next one: it is as high as the others
  if (!beside) { high = 0; for (int i = 0; i < tops.Count; i++) { if (i + 1 < tops.Count && ends[i] > tops[i + 1]) ends[i] = tops[i] + low; high = Math.Max(high, ends[i] - tops[i]); } }
  if (high * 2 > low * 3) return null; var down1 = new List<int>();
  if (beside) { // one after another on a row: every plate has its own sides
   var own = new List<Rectangle>();
   for (int i = 0; i < boxes.Count; i++) {
    var rows = new List<int>(); for (int y = tops[i] + 4; y < ends[i] - 3; y++) rows.Add(y * stride); int a = boxes[i].Left - 2, z = boxes[i].Right;
    while (a >= 0 && !steps(6, a * 3, rows)) a--; while (z + 2 < w && !steps(6, z * 3, rows)) z++; if (a < 0 || z + 2 >= w) return null; own.Add(Rectangle.FromLTRB(a + 1, tops[i], z + 1, ends[i]));
   }
   for (int i = 0; i < own.Count; i++) for (int o = 0; o < i; o++) if (own[i].IntersectsWith(own[o])) return null; return own;
  }
  for (int i = 0; i < tops.Count; i++) { if (i > 0 && tops[i] < ends[i - 1]) return null; int cut = Math.Max(4, (ends[i] - tops[i]) / 4); for (int y = tops[i] + cut; y < ends[i] - cut; y++) down1.Add(y * stride); } // the corners may be cut off
  int l = left - 2, r = right; while (l >= 0 && !steps(6, l * 3, down1)) l--; while (r + 2 < w && !steps(6, r * 3, down1)) r++;
  if (l < 0 || r + 2 >= w) return null; var plates = new List<Rectangle>(); for (int i = 0; i < tops.Count; i++) plates.Add(Rectangle.FromLTRB(l + 1, tops[i], r + 1, ends[i])); return plates;
 }
 // items: the options just placed ({ x0, y0, x1, y1 }) -> [x0, y0, x1, y1] of each one's plate, from the top down; none: empty
 static Rectangle BoxOf(object item) { var t = item.GetType(); Func<string, int> v = n => (int)t.GetProperty(n).GetValue(item, null); return Rectangle.FromLTRB(v("x0"), v("y0"), v("x1"), v("y1")); }
 static int[][] PlatesOf(Bitmap image, List<object> items) {
  var boxes = items.ConvertAll(BoxOf);
  boxes.Sort((a, b) => a.Top.CompareTo(b.Top)); var plates = Plates(image, boxes); return plates == null ? new int[0][] : plates.ConvertAll(p => new[] { p.Left, p.Top, p.Right, p.Bottom }).ToArray();
 }
 // first: the first look since the line came or the player clicked. line: a line is up (what stands on its first picture is what the later
 // ones are compared with); else the player waits on a page without one
 List<object> Look(Bitmap image, List<Rectangle> lines, double bottom, bool line, bool first) {
  var items = new List<object>(); if (lines == null) return items;
  if (line && first && ShownGroup != null) { if (StoodLines == null) StoodLines = new List<Rectangle>(); StoodLines.AddRange(ShownGroup); ShownGroup = null; }
  var able = StoodLines == null ? lines : lines.FindAll(l => !StoodLines.Exists(s => SameBox(s, l)));
  var group = line && first && StoodLines == null ? new List<Rectangle>() : OptionGroup(able, image.Width, image.Height, bottom);
  if (group.Count == 0) { if (line && first) StoodLines = lines; ShownGroup = null; return items; }
  foreach (var r in PrintedRows(image, group)) if (Plain(r.Text, null).Length >= 2) items.Add(new { text = r.Text, x0 = r.Box.Left, y0 = r.Box.Top, x1 = r.Box.Right, y1 = r.Box.Bottom, sure = Math.Round(r.Sure, 2) });
  if (items.Count < 2) items.Clear(); else ShownGroup = group; return items;
 }
 // The part of the picture options can stand on, read at LookSide whatever the size of the part
 static List<Rectangle> LinesAbove(Bitmap image, double bottom) {
  int h = Math.Min(image.Height, (int)Math.Ceiling(image.Height * bottom)); if (h >= image.Height) return TextDetect.Lines(image, LookSide);
  using (var part = image.Clone(new Rectangle(0, 0, image.Width, h), image.PixelFormat)) return TextDetect.Lines(part, (int)Math.Round((double)LookSide * Math.Max(image.Width, h) / Math.Max(image.Width, image.Height)));
 }
 // The same when most of the picture is the one read before: only the part that is new is searched, the lines outside it are known.
 static List<Rectangle> LinesNew(Bitmap image, double bottom, List<Rectangle> known, byte[] was, byte[] now) {
  int h = Math.Min(image.Height, (int)Math.Ceiling(image.Height * bottom)); if (known == null || was == null) return LinesAbove(image, bottom);
  int x0 = 80, y0 = 45, x1 = -1, y1 = -1; for (int c = 0; c < now.Length; c++) if (Math.Abs(now[c] - was[c]) > 5) { int x = c % 80, y = c / 80; x0 = Math.Min(x0, x); x1 = Math.Max(x1, x); y0 = Math.Min(y0, y); y1 = Math.Max(y1, y); }
  if (x1 < 0) return known; double cw = image.Width / 80.0, ch = h / 45.0; int air = (int)(cw * 3);
  var part = Rectangle.FromLTRB((int)(x0 * cw) - air, (int)(y0 * ch) - air, (int)((x1 + 1) * cw) + air, (int)((y1 + 1) * ch) + air); foreach (var l in known) if (l.IntersectsWith(part)) part = Rectangle.Union(part, l);
  part.Intersect(new Rectangle(0, 0, image.Width, h)); if (part.Width * (long)part.Height * 10 > image.Width * (long)h * 6) return LinesAbove(image, bottom);
  using (var cut = image.Clone(part, image.PixelFormat)) {
   var lines = TextDetect.Lines(cut, Math.Max(64, (int)Math.Round((double)LookSide * Math.Max(part.Width, part.Height) / Math.Max(image.Width, image.Height)))); if (lines == null) return null;
   lines = lines.ConvertAll(l => { l.Offset(part.Location); return l; }); lines.AddRange(known.FindAll(l => !l.IntersectsWith(part))); return lines;
  }
 }
 // How bright the picture is in 80 x 45 places: cheap enough to compare several times a second, without reading anything.
 public static byte[] Shades(Bitmap image, double bottom) {
  const int cols = 80, rows = 45; int w = image.Width, h = Math.Max(rows, Math.Min(image.Height, (int)(image.Height * bottom))), step = Math.Max(1, w / 640); var sum = new int[cols * rows]; var n = new int[cols * rows];
  var data = image.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb);
  try { var row = new byte[w * 3]; for (int y = 0; y < h; y += step) { System.Runtime.InteropServices.Marshal.Copy(new IntPtr(data.Scan0.ToInt64() + (long)y * data.Stride), row, 0, row.Length); int at = y * rows / h * cols; for (int x = 0; x < w; x += step) { int c = at + x * cols / w; sum[c] += row[x * 3] + row[x * 3 + 1] * 2 + row[x * 3 + 2]; n[c]++; } } } finally { image.UnlockBits(data); }
  var o = new byte[sum.Length]; for (int c = 0; c < o.Length; c++) if (n[c] > 0) o[c] = (byte)(sum[c] / n[c] / 4); return o;
 }
 public static int Differing(byte[] a, byte[] b) { if (a == null || b == null) return int.MaxValue; int n = 0; for (int c = 0; c < a.Length; c++) if (Math.Abs(a[c] - b[c]) > 5) n++; return n; }
 // When the picture is worth reading: it is another one than the last one read and it stands (what still moves is a small part of what is
 // new: petals over a menu). A picture that never stands is read now and then, less and less often.
 public sealed class Moment {
  byte[] Read, Last; int Wait = 500, Gap = 250; long Due, Next, Taken = -100000; bool Moving;
  // something large has just come up (a menu): worth looking at more often until it stands, for a few pictures and not for as long as petals fall
  public bool Coming { get { return Close > 0; } } int Close, Before;
  public bool Ripe(byte[] now, long ms) {
   int isNew = Differing(now, Read), moves = Differing(now, Last); Last = now; if (isNew != int.MaxValue) { Close = isNew >= Before + 30 ? 8 : isNew < 6 ? 0 : Math.Max(0, Close - 1); Before = isNew; } if (isNew < 6) { Moving = false; return false; }
   if (moves < 6 || isNew != int.MaxValue && moves != int.MaxValue && moves * 4 <= isNew) {
    if (ms < Next) return false; /* a picture that goes back and forth is not read each time */
    Gap = ms - Taken > 5000 ? 250 : Math.Min(4000, Gap * 2); Taken = ms; Next = ms + Gap; Wait = 500; return true;
   }
   if (!Moving) { Moving = true; if (Due < ms + Wait) Due = ms + Wait; }
   if (ms < Due) return false; Wait = Math.Min(8000, Wait * 2); Due = ms + Wait; return true;
  }
  public void Done(byte[] picture) { Read = picture; }
  public void Settled() { Close = Before = 0; }
 }
 // No picture just now (a fade, a busy window) is no failure that keeps the options from being looked for half a minute long: the watch only waits longer.
 public static Func<IntPtr, Bitmap, bool> Shot = GameCapture.ScheduledBlt; int Blind;
 // One picture of the game's client area; the lock the captures share is held for the capture only, not while the picture is read.
 Bitmap Picture(IntPtr target, int serial, ref CaptureSchedule.FrameGroup frames) {
  RECT rect; if (!GetClientRect(target, out rect)) throw new OperationCanceledException(); if (rect.Right < 64 || rect.Bottom < 64 || rect.Right > 7680 || rect.Bottom > 4320) return null;
  var schedule = CaptureSchedule.For(target); if (frames == null || frames.Epoch != schedule.Epoch || frames.Remaining == 0) frames = new CaptureSchedule.FrameGroup(schedule.Epoch, 1000);
  var image = new Bitmap(rect.Right, rect.Bottom, PixelFormat.Format24bppRgb); bool ok = false;
  try { ok = schedule.Run(CaptureSchedule.Use.Choices, () => { var clock = System.Diagnostics.Stopwatch.StartNew(); bool got = Shot(target, image); Copy = clock.ElapsedMilliseconds; if (!got) throw new OperationCanceledException(); return true; }, current: () => !Disposed && serial == ChoiceSerial, group: frames, brief: true); Blind = ok ? 0 : Math.Min(Blind + 1, 20); return ok ? image : null; } finally { if (!ok) image.Dispose(); }
 }
 void Watch(int serial, IntPtr target, Action watch) {
  LoopWorker.Start(delegate(){
   try { watch(); } catch (OperationCanceledException) { } catch (Exception e) { Emit(new { type = "pageLocateStatus", status = "choice error " + e.Message }); }
  },"MeguLit choices");
 }
 bool Current(int serial) { return !Disposed && serial == ChoiceSerial; }
 // After a click, or with options known to come, often at first; then four times a second for as long as the player stays. With a line up
 // four times a second from the start (a line is read far more often than options come), more often only once something large comes up.
 // However it is, taking pictures is a twelfth of the time at most: a game whose picture takes long to copy is asked less often.
 public static int Pause(long ms, bool line, bool coming, long copy) { return (int)Math.Max(line ? coming ? 80 : 250 : ms < 1500 ? 50 : ms < 4000 ? 80 : 250, Math.Min(2000, copy * 12)); }
 int Pause(long ms, bool line = false, bool coming = false) { return Math.Max(Pause(ms, line, coming, Copy), Blind * 100); } long Copy;
 static bool Warm; int LookId; bool LookAgain; int LookSerial; bool LookLine; double LookBottom;
 // id comes back with the answer: the host drops one that is about an earlier page. bottom 0: stop looking.
 public void RequestLook(IntPtr target, double bottom, bool line, int id = 0) {
  if (target == IntPtr.Zero) return;
  lock (Gate) {
   LookId = id;
   /* the player clicked again on the same page: the look under way goes on */
   if (!line && !LookLine && bottom > 0 && bottom == LookBottom && LookSerial != 0 && LookSerial == ChoiceSerial) { LookAgain = true; return; }
   LookSerial = Interlocked.Increment(ref ChoiceSerial); LookLine = line; LookBottom = bottom; LookAgain = false; if (bottom <= 0) return;
   int serial = LookSerial; Watch(serial, target, () => { try { LookWatch(target, bottom, line, serial); } finally { lock (Gate) if (LookSerial == serial) LookSerial = 0; } });
  }
 }
 void LookWatch(IntPtr target, double bottom, bool line, int serial) {
  if (!Reads) return; if (!Warm) { Warm = true; using (var blank = new Bitmap(240, 40, PixelFormat.Format24bppRgb)) Printed(blank, new Rectangle(4, 4, 220, 30)); } /* the first words of a session would take twice as long */
  var clock = System.Diagnostics.Stopwatch.StartNew(); var moment = new Moment(); CaptureSchedule.FrameGroup frames = null; bool first = true; string said = null; int most = 0; long asked = 0;
  while (Current(serial)) {
   long began = clock.ElapsedMilliseconds;
   using (var image = Picture(target, serial, ref frames)) if (image != null) {
    long shot = clock.ElapsedMilliseconds - began; var now = Shades(image, bottom); lock (Gate) if (LookAgain) { LookAgain = false; said = null; most = 0; asked = began; first = true; }
    if (SeenSize != image.Size || SeenBottom != bottom) { SeenShades = null; SeenLines = null; SeenSize = image.Size; SeenBottom = bottom; } moment.Done(SeenShades);
    /* the picture that was read already: its lines are known. After a click the game gets a moment to take its options away first */
    bool same = Differing(now, SeenShades) < 6, ripe = moment.Ripe(now, clock.ElapsedMilliseconds) || first && same && (line || began - asked >= 600);
    if (ripe) {
     long t = clock.ElapsedMilliseconds; var lines = same ? SeenLines : LinesNew(image, bottom, SeenLines, SeenShades, now); long found = clock.ElapsedMilliseconds; if (!Current(serial)) return;
     var before = ShownGroup; var items = Look(image, lines, bottom, line, first); first = false; SeenShades = now; SeenLines = lines; moment.Settled();
     var spots = PlatesOf(image, items); if (!Current(serial)) return; int id; lock (Gate) id = LookId;
     string text = new System.Web.Script.Serialization.JavaScriptSerializer().Serialize(items);
     /* the pointer went over an option and it reads worse now: the options are still the ones shown */
     bool worse = items.Count < most && SameGroup(before, ShownGroup);
     if (!worse && text != said) { said = text; most = items.Count; Emit(new { type = "hookChoiceBoxes", look = true, id = id, sw = image.Width, sh = image.Height, items = items.ToArray(), plates = spots, texts = Around(lines, items), shades = items.Count > 0 ? Convert.ToBase64String(Shades(image, 1)) : null, status = items.Count > 0 ? "found" : "miss", ms = new[] { t, shot, found - t, clock.ElapsedMilliseconds - found } }); }
    }
   }
   Thread.Sleep(Pause(clock.ElapsedMilliseconds - asked, line, moment.Coming));
  }
 }
 // the picture read last, also by the look before this one
 byte[] SeenShades; List<Rectangle> SeenLines; Size SeenSize; double SeenBottom;
 void LocateWatch(IntPtr target, List<string> options, int serial, bool loose) {
  var clock = System.Diagnostics.Stopwatch.StartNew(); var moment = new Moment(); CaptureSchedule.FrameGroup frames = null; int best = -1;
  while (Current(serial)) {
   bool last = clock.ElapsedMilliseconds > 6000; long began = clock.ElapsedMilliseconds;
   using (var image = Picture(target, serial, ref frames)) if (image != null) {
    long shot = clock.ElapsedMilliseconds - began; var now = Shades(image, 1);
    if (moment.Ripe(now, clock.ElapsedMilliseconds)) {
     long t = clock.ElapsedMilliseconds; List<Rectangle> lines; var rows = OptionRows(image, options, out lines, true); var items = new List<object>(); var missed = new List<string>(); ChoiceItems(rows, options, items, missed, loose, lines); moment.Done(now);
     var spots = PlatesOf(image, items); if (!Current(serial)) return;
     /* a menu that is still coming up shows some of its options: the rest get a moment before the ones there are drawn alone */
     if (items.Count > best && (missed.Count == 0 || clock.ElapsedMilliseconds > 1000)) { best = items.Count; SayChoices(serial, image.Size, Convert.ToBase64String(now), items, spots, missed, rows, lines, new[] { t, shot, clock.ElapsedMilliseconds - t }); }
     if (missed.Count == 0) return;
    }
   }
   if (last) { if (best < 0) Emit(new { type = "hookChoiceBoxes", serial = serial, items = new object[0], missed = options.ToArray(), rows = new string[0], status = "miss" }); return; }
   Thread.Sleep(Pause(clock.ElapsedMilliseconds));
  }
 }
 void SayChoices(int serial, Size image, string shades, List<object> items, int[][] spots, List<string> missed, List<Row> rows, List<Rectangle> lines, long[] ms) {
  var seen = new List<string>(); foreach (var r in rows) { if (seen.Count >= 24) break; seen.Add(r.Text.Length > 40 ? r.Text.Substring(0, 40) : r.Text); }
  Emit(new { type = "hookChoiceBoxes", serial = serial, sw = image.Width, sh = image.Height, items = items.ToArray(), plates = spots, texts = Around(lines, items), shades = shades, missed = missed.ToArray(), rows = seen.ToArray(), status = items.Count >= 2 ? "found" : "miss", ms = ms });
 }
 // the other lines on the picture: the options' translations keep off them
 static int[][] Around(List<Rectangle> lines, List<object> items) {
  if (lines == null) return new int[0][]; var boxes = items.ConvertAll(BoxOf); return lines.FindAll(l => !boxes.Exists(b => b.IntersectsWith(l))).ConvertAll(l => new[] { l.Left, l.Top, l.Right, l.Bottom }).ToArray();
 }
 /* GalWindowBridge --look-choices <bottom> <picture> [picture ...]: each picture as the next line's, the last one as a page without a line */
 public static string LookFiles(string[] files, double bottom) {
  if (!Reads) return "no reader"; var locator = new PageLocator(m => { }); object last = null;
  for (int i = 0; i < files.Length; i++) using (var src = new Bitmap(files[i])) using (var image = new Bitmap(src.Width, src.Height, PixelFormat.Format24bppRgb)) {
   using (var g = Graphics.FromImage(image)) g.DrawImage(src, 0, 0, src.Width, src.Height); last = locator.Look(image, LinesAbove(image, bottom), bottom, i < files.Length - 1, true);
  }
  return new System.Web.Script.Serialization.JavaScriptSerializer().Serialize(last);
 }
 /* the letters are the smaller part of the picture, on one side of the grey that divides it best (Otsu) */
 static Bitmap Ink(Bitmap image, Rectangle b) {
  var grey = new byte[b.Width * b.Height]; var count = new int[256];
  var data = image.LockBits(b, ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb);
  try {
   var line = new byte[b.Width * 3];
   for (int y = 0; y < b.Height; y++) {
    System.Runtime.InteropServices.Marshal.Copy(new IntPtr(data.Scan0.ToInt64() + (long)y * data.Stride), line, 0, line.Length);
    for (int x = 0; x < b.Width; x++) { int g = (line[x * 3] * 29 + line[x * 3 + 1] * 150 + line[x * 3 + 2] * 77) >> 8; grey[y * b.Width + x] = (byte)g; count[g]++; }
   }
  } finally { image.UnlockBits(data); }
  double sum = 0, low = 0, best = -1; int n = 0, cut = 127, dark = 0; for (int g = 0; g < 256; g++) sum += (double)g * count[g];
  for (int g = 0; g < 255; g++) {
   n += count[g]; low += (double)g * count[g]; if (n == 0 || n == grey.Length) continue;
   double d = low / n - (sum - low) / (grey.Length - n), v = (double)n * (grey.Length - n) * d * d; if (v > best) { best = v; cut = g; dark = n; }
  }
  bool light = dark * 2 > grey.Length; var o = new Bitmap(b.Width + InkEdge * 2, b.Height + InkEdge * 2, PixelFormat.Format24bppRgb);
  using (var g = Graphics.FromImage(o)) g.Clear(Color.White);
  for (int y = 0; y < b.Height; y++) for (int x = 0; x < b.Width; x++) if ((grey[y * b.Width + x] > cut) == light) o.SetPixel(x + InkEdge, y + InkEdge, Color.Black);
  return o;
 }
 /* GalWindowBridge --picture-choices <picture> x,y,w,h;... <canvas w>x<h> */
 public static string PictureFile(string file, string boxList, string canvas) {
  var locator = new PageLocator(m => { }); try { locator.Engine = OcrEngine.TryCreateFromLanguage(new Language("ja")); } catch { } if (locator.Engine == null && !Reads) return "no Japanese OCR";
  var boxes = new List<Rectangle>(); foreach (var one in boxList.Split(';')) { var v = Array.ConvertAll(one.Split(','), Int32.Parse); boxes.Add(new Rectangle(v[0], v[1], v[2], v[3])); }
  var size = Array.ConvertAll(canvas.Split('x'), Int32.Parse);
  using (var src = new Bitmap(file)) using (var image = new Bitmap(src.Width, src.Height, PixelFormat.Format24bppRgb)) {
   using (var g = Graphics.FromImage(image)) g.DrawImage(src, 0, 0, src.Width, src.Height);
   return new System.Web.Script.Serialization.JavaScriptSerializer().Serialize(locator.ReadPictures(image, boxes, size[0], size[1]));
  }
 }

 bool LocateChoices(IntPtr target, List<string> options, int serial, bool loose = false) {
  if (!EngineTried) { EngineTried = true; try { Engine = OcrEngine.TryCreateFromLanguage(new Language("ja")); } catch { Engine = null; } }
  if (Engine == null && !Reads) { Emit(new { type = "hookChoiceBoxes", serial = serial, items = new object[0], missed = options.ToArray(), rows = new string[0], status = "no Japanese OCR" }); return false; }
  {
   if (serial != ChoiceSerial || Disposed) return false;
   RECT rect; if (!GetClientRect(target, out rect) || rect.Right < 64 || rect.Bottom < 64 || rect.Right > 7680 || rect.Bottom > 4320) return false;
   int w = rect.Right, h = rect.Bottom;
   List<Row> rows; List<Rectangle> lines; var items = new List<object>(); var missed = new List<string>(); int[][] plates;
   using (var image = new Bitmap(w, h, PixelFormat.Format24bppRgb)) {
    if (!GameCapture.ScheduledBlt(target, image)) return false;
    rows = OptionRows(image, options, out lines);
    /* 2026-11-13 (ファタモルガーナの館: the whole picture read as no text at all, its ornate frame and portrait spoil the page
       layout; a band across the options reads them): when an option is not on the rows, the picture is read again in
       overlapping horizontal bands and the rows found there are added */
    if (Engine != null && serial == ChoiceSerial && Missing(rows, options)) rows = Merge(rows, ReadBands(image, w, h, serial));
    ChoiceItems(rows, options, items, missed, loose, lines); plates = PlatesOf(image, items);
   }
   {
    SayChoices(serial, new Size(w, h), null, items, plates, missed, rows, lines, null);
    return true;
   }
  }
 }

 // ---- OCR ----------------------------------------------------------------------------------------------------------
 // Small text reads badly: pictures under 1400 px wide are read at twice their size (boxes are scaled back).
 List<Row> Read(Bitmap image, int w, int h) { return Read(image, w, h, Engine); }
 List<Row> Read(Bitmap image, int w, int h, OcrEngine engine) {
  double scale = w < 1400 ? 2 : 1;
  Bitmap input = image;
  if (scale != 1) { input = new Bitmap((int)(w * scale), (int)(h * scale), PixelFormat.Format24bppRgb); using (var g = Graphics.FromImage(input)) { g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic; g.DrawImage(image, 0, 0, input.Width, input.Height); } }
  try {
   using (var memory = new MemoryStream()) {
    input.Save(memory, ImageFormat.Png);
    using (var random = new InMemoryRandomAccessStream()) {
     using (var writer = new DataWriter(random.GetOutputStreamAt(0))) { writer.WriteBytes(memory.ToArray()); Await(writer.StoreAsync()); Await(writer.FlushAsync()); writer.DetachStream(); }
     random.Seek(0);
     var decoder = Await(BitmapDecoder.CreateAsync(random));
     using (var software = Await(decoder.GetSoftwareBitmapAsync(BitmapPixelFormat.Bgra8, BitmapAlphaMode.Premultiplied))) {
      var result = Await(engine.RecognizeAsync(software));
      var rows = new List<Row>();
      if (result.TextAngle.HasValue && Math.Abs(result.TextAngle.Value) > 10) return rows; // vertical / rotated text: not handled
      foreach (var line in result.Lines) {
       var words = new List<double[]>();
       foreach (var word in line.Words) { var q = word.BoundingRect; words.Add(new[] { q.X, q.Y, q.Width, q.Height }); }
       Rectangle box = RowBox(words, result.TextAngle.HasValue ? result.TextAngle.Value : 0, input.Width, input.Height, scale);
       if (box.IsEmpty) continue;
       rows.Add(new Row(line.Text, box));
      }
      rows.Sort((a, c) => Math.Abs(a.Box.Top - c.Box.Top) > Math.Min(a.Box.Height, c.Box.Height) / 2 ? a.Box.Top.CompareTo(c.Box.Top) : a.Box.Left.CompareTo(c.Box.Left));
      return rows;
     }
    }
   }
  } finally { if (!ReferenceEquals(input, image)) input.Dispose(); }
 }
 static T Await<T>(Windows.Foundation.IAsyncOperation<T> operation) {
  var until = DateTime.UtcNow.AddSeconds(8);
  try { while (operation.Status == Windows.Foundation.AsyncStatus.Started) { if (DateTime.UtcNow > until) { operation.Cancel(); throw new InvalidOperationException("OCR timed out"); } Thread.Sleep(10); } return operation.GetResults(); } finally { operation.Close(); }
 }

 // A row's box on the game picture from its OCR word boxes (of the picture read at `scale`). OCR boxes of a picture it found slanted
 // are not picture coordinates: OcrGeometry.cs turns each back before the row is measured. Empty when the words give no area.
 static Rectangle RowBox(IEnumerable<double[]> words, double angle, int imageWidth, int imageHeight, double scale) {
  double l = double.MaxValue, t = double.MaxValue, r = 0, b = 0;
  foreach (var w in words) { RectangleF q = OcrGeometry.Upright(w[0], w[1], w[2], w[3], angle, imageWidth, imageHeight); l = Math.Min(l, q.X); t = Math.Min(t, q.Y); r = Math.Max(r, q.Right); b = Math.Max(b, q.Bottom); }
  if (r <= l || b <= t) return Rectangle.Empty;
  return Rectangle.FromLTRB((int)(l / scale), (int)(t / scale), (int)Math.Ceiling(r / scale), (int)Math.Ceiling(b / scale));
 }

 // ---- alignment (pure; see SelfTest) -------------------------------------------------------------------------------
 // Letters and digits only (NFKC), each remembering the source index it came from.
 static string Plain(string s, List<int> map) {
  var o = new StringBuilder();
  for (int i = 0; i < s.Length; i++) {
   string n = s[i].ToString().Normalize(NormalizationForm.FormKC);
   foreach (char c in n) if (Char.IsLetterOrDigit(c)) { o.Append(Large(c)); if (map != null) map.Add(i); }
  }
  return o.ToString();
 }
 /* 2026-11-13 (CLANNAD: OCR read 「やめておく」 as 「ゃあて第く」): small and large kana compare equal, OCR mixes them up */
 static char Large(char c) { int i = "ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ".IndexOf(c); return i < 0 ? c : "あいうえおつやゆよわアイウエオツヤユヨワカケ"[i]; }
 static int Lcs(string a, string b) {
  if (a.Length == 0 || b.Length == 0) return 0;
  int[] p = new int[b.Length + 1], c = new int[b.Length + 1];
  for (int i = 0; i < a.Length; i++) { for (int j = 0; j < b.Length; j++) c[j + 1] = a[i] == b[j] ? p[j] + 1 : Math.Max(p[j + 1], c[j]); var t = p; p = c; c = t; Array.Clear(c, 0, c.Length); }
  return p[b.Length];
 }
 const string Closing = "、。，．,.!！?？」』）)】〉》…‥ー～〜♪";
 const string Opening = "「『（(【〈《“‘";

 // The run of consecutive OCR rows that holds the sentence: every row mostly made of the sentence's characters (in
 // order), together covering at least 60 % of it. The hook text is then split at the rows' ends.
 public static Found Find(List<Row> rows, string source) {
  var map = new List<int>();
  string s = Plain(source, map);
  if (s.Length < 2 || rows.Count == 0) return null;
  if (s.Length > 600) return null;
  var plain = new string[rows.Count]; var fits = new bool[rows.Count];
  for (int i = 0; i < rows.Count; i++) { plain[i] = Plain(rows[i].Text, null); int n = plain[i].Length; fits[i] = n >= 1 && Lcs(plain[i], s) >= Math.Max(1, Math.Ceiling(n * 0.6)); }
  Found best = null;
  for (int i = 0; i < rows.Count; i++) {
   if (!fits[i]) continue;
   var joined = new StringBuilder();
   for (int j = i; j < rows.Count && j < i + 40 && fits[j]; j++) {
    joined.Append(plain[j]);
    string c = joined.ToString();
    int l = Lcs(c, s);
    double coverage = (double)l / s.Length, precision = (double)l / Math.Max(1, c.Length);
    if (coverage >= 0.6 && precision >= 0.6 && (best == null || coverage > best.Coverage + 1e-9)) best = new Found { First = i, Last = j, Coverage = coverage };
   }
  }
  if (best == null) return null;
  // Align the run to the sentence and cut the sentence where each row ends.
  var lens = new List<int>(); var run = new StringBuilder();
  for (int i = best.First; i <= best.Last; i++) { run.Append(plain[i]); lens.Add(run.Length); }
  string a = run.ToString();
  int[,] d = new int[a.Length + 1, s.Length + 1];
  for (int i = a.Length - 1; i >= 0; i--) for (int j = s.Length - 1; j >= 0; j--) d[i, j] = a[i] == s[j] ? d[i + 1, j + 1] + 1 : Math.Max(d[i + 1, j], d[i, j + 1]);
  var matchedAt = new int[a.Length]; for (int k = 0; k < a.Length; k++) matchedAt[k] = -1;
  { int i = 0, j = 0; while (i < a.Length && j < s.Length) { if (a[i] == s[j] && d[i, j] == d[i + 1, j + 1] + 1) { matchedAt[i] = j; i++; j++; } else if (d[i + 1, j] >= d[i, j + 1]) i++; else j++; } }
  // A row ends after its last matched character and the next starts at its first one. Closing punctuation after the
  // end stays on the row, opening punctuation before the next start moves down; characters OCR missed in between go
  // to the row with more misread characters (its unmatched OCR characters stand for them), the upper one on a tie.
  var firstOf = new int[lens.Count]; var lastOf = new int[lens.Count]; var misses = new int[lens.Count];
  for (int r = 0; r < lens.Count; r++) {
   int from0 = r == 0 ? 0 : lens[r - 1]; firstOf[r] = -1; lastOf[r] = -1;
   for (int k = from0; k < lens[r]; k++) { if (matchedAt[k] < 0) { misses[r]++; continue; } if (firstOf[r] < 0) firstOf[r] = matchedAt[k]; lastOf[r] = matchedAt[k]; }
  }
  var cuts = new List<int>(); int last = 0, prev = -1;
  for (int r = 0; r < lens.Count; r++) {
   if (firstOf[r] < 0) continue;
   if (prev >= 0) {
    int p = map[lastOf[prev]] + 1, q = map[firstOf[r]];
    while (p < q && (Char.IsWhiteSpace(source[p]) || Closing.IndexOf(source[p]) >= 0)) p++;
    int k = q; while (k > p && Opening.IndexOf(source[k - 1]) >= 0) k--;
    int cut = misses[prev] >= misses[r] ? k : p;
    if (cut > last && cut < source.Length) { cuts.Add(cut); last = cut; }
   }
   prev = r;
  }
  int from = 0;
  foreach (int cut in cuts) { best.Parts.Add(source.Substring(from, cut - from).Trim()); from = cut; }
  best.Parts.Add(source.Substring(from).Trim());
  best.Parts.RemoveAll(p => p.Length == 0);
  return best;
 }

 public static bool SelfTest() {
  Func<string, int, Row> row = (t, y) => new Row(t, new Rectangle(120, y, 900, 30));
  var rows = new List<Row> { row("第一章", 20), row("春の風が吹いていた。窓の外では", 96), row("桜が散り始めている。", 136), row("「おはよう」と彼女は言った。", 176), row("セーブ ロード オート", 680) };
  var a = Find(rows, "春の風が吹いていた。窓の外では桜が散り始めている。");
  if (a == null || a.First != 1 || a.Last != 2 || a.Parts.Count != 2 || a.Parts[0] != "春の風が吹いていた。窓の外では" || a.Parts[1] != "桜が散り始めている。") return false;
  // OCR mistakes (ぃ for い, a dropped character) still align; the text kept is the hook's.
  var noisy = new List<Row> { row("春の風が吹いてぃた。窓の外で", 96), row("桜が散り始めている", 136) };
  var b = Find(noisy, "春の風が吹いていた。窓の外では桜が散り始めている。");
  if (b == null || b.Parts.Count != 2 || b.Parts[0] != "春の風が吹いていた。窓の外では" || b.Parts[1] != "桜が散り始めている。") return false;
  var c = Find(rows, "「おはよう」と彼女は言った。");
  if (c == null || c.First != 3 || c.Last != 3 || c.Parts.Count != 1) return false;
  if (Find(rows, "どこにも描かれていない台詞です") != null) return false;
  // Opening quote moves to the next row, closing punctuation stays on the row it ends.
  var q = Find(new List<Row> { row("彼は言った。", 96), row("「待って」", 136) }, "彼は言った。「待って」");
  if (q == null || q.Parts.Count != 2 || q.Parts[0] != "彼は言った。" || q.Parts[1] != "「待って」") return false;
  // 2026-12-03 the recorded boxes of OcrGeometry.cs (TextAngle -5): the rows are located where the game drew them, 48 px apart.
  Rectangle ink = OcrGeometry.SampleFirstInk, first = RowBox(OcrGeometry.SampleFirstRow, OcrGeometry.SampleAngle, OcrGeometry.SampleWidth, OcrGeometry.SampleHeight, 1);
  Rectangle second = RowBox(OcrGeometry.SampleSecondRow, OcrGeometry.SampleAngle, OcrGeometry.SampleWidth, OcrGeometry.SampleHeight, 1);
  if (Math.Abs(first.Left - ink.Left) > 6 || Math.Abs(first.Top - ink.Top) > 6 || Math.Abs(first.Right - ink.Right) > 6 || first.Height > 36 || Math.Abs(second.Top - OcrGeometry.SampleSecondTop) > 6) return false;
  // A picture read at twice its size gives the same row; an upright picture's boxes stay as they are.
  var doubled = new List<double[]>(); foreach (var w in OcrGeometry.SampleFirstRow) doubled.Add(new[] { w[0] * 2, w[1] * 2, w[2] * 2, w[3] * 2 });
  Rectangle twice = RowBox(doubled, OcrGeometry.SampleAngle, OcrGeometry.SampleWidth * 2, OcrGeometry.SampleHeight * 2, 2);
  if (Math.Abs(twice.Left - first.Left) > 1 || Math.Abs(twice.Top - first.Top) > 1) return false;
  Rectangle level = RowBox(OcrGeometry.SampleFirstRow, 0, OcrGeometry.SampleWidth, OcrGeometry.SampleHeight, 1);
  if (level.Left != 335 || level.Top != 689) return false;
  return true;
 }

 // Real OCR on a drawn page (no game): three paragraphs wrapped at their own widths over a striped background, read by
 // the system's Japanese OCR and aligned. Returns 0, or the step that failed; "skip" when no Japanese OCR is installed.
 public static string OcrSelfTest(string save) {
  var locator = new PageLocator(o => { });
  try { locator.Engine = OcrEngine.TryCreateFromLanguage(new Language("ja")); } catch { }
  if (locator.Engine == null) return "skip no Japanese OCR";
  string[] paragraphs = { "春の風が吹いていた。窓の外では桜が散り始めている。", "「おはよう」と彼女は言った。少し眠そうな声だった。", "僕は返事をしないまま、ぼんやりと空を見上げていた。" };
  int[][] breaks = { new[] { 15 }, new[] { 14 }, new[] { 13 } };
  using (var image = new Bitmap(1280, 720, PixelFormat.Format24bppRgb)) {
   using (var g = Graphics.FromImage(image))
   using (var font = new Font("MS Gothic", 30, FontStyle.Regular, GraphicsUnit.Pixel)) {
    g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;
    for (int y = 0; y < 720; y += 8) g.FillRectangle(new SolidBrush(Color.FromArgb(30 + y / 12, 40, 70 + (y / 8 % 2) * 12)), 0, y, 1280, 8);
    int top = 90;
    for (int p = 0; p < paragraphs.Length; p++) {
     int at = 0; var cuts = new List<int>(breaks[p]); cuts.Add(paragraphs[p].Length);
     foreach (int cut in cuts) { g.DrawString(paragraphs[p].Substring(at, cut - at), font, Brushes.White, 120, top); top += 44; at = cut; }
     top += 20;
    }
   }
   if (!String.IsNullOrEmpty(save)) image.Save(save, ImageFormat.Png);
   var rows = locator.Read(image, 1280, 720);
   for (int p = 0; p < paragraphs.Length; p++) {
    var f = Find(rows, paragraphs[p]);
    if (f == null) return "miss paragraph " + p + " rows=" + rows.Count + " [" + String.Join(" | ", rows.ConvertAll(r => r.Text).ToArray()) + "]";
    string want = paragraphs[p].Substring(0, breaks[p][0]) + "\n" + paragraphs[p].Substring(breaks[p][0]);
    string got = String.Join("\n", f.Parts.ToArray());
    if (got != want) return "breaks paragraph " + p + ": " + got.Replace("\n", "/");
    if (rows[f.First].Box.Left < 100 || rows[f.First].Box.Left > 160) return "box paragraph " + p + " left=" + rows[f.First].Box.Left;
   }
  }
  return "0";
 }

 // Real OCR on a drawn opening (no game): two centred mincho lines on a dark gradient (fata's 館がある / 寝起きざまのように)
 // and a text box with a name and the current dialogue line at the bottom. The scan must give the two art lines and
 // nothing from the box. Returns "0", the failing step, or "skip" without Japanese OCR.
 public static string ScanOcrSelfTest(string save) {
  var locator = new PageLocator(o => { });
  try { locator.Engine = OcrEngine.TryCreateFromLanguage(new Language("ja")); } catch { }
  if (locator.Engine == null) return "skip no Japanese OCR";
  string dialog = "「おはようございます」と彼女は静かに言った。";
  using (var image = new Bitmap(1280, 720, PixelFormat.Format24bppRgb)) {
   using (var g = Graphics.FromImage(image))
   using (var big = new Font("MS Mincho", 40, FontStyle.Regular, GraphicsUnit.Pixel))
   using (var small = new Font("MS Gothic", 28, FontStyle.Regular, GraphicsUnit.Pixel)) {
    g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;
    for (int y = 0; y < 720; y += 4) g.FillRectangle(new SolidBrush(Color.FromArgb(10 + y / 30, 12 + y / 40, 25 + y / 20)), 0, y, 1280, 4);
    var centre = new StringFormat { Alignment = StringAlignment.Center };
    g.DrawString("館がある", big, new SolidBrush(Color.FromArgb(225, 220, 205)), new RectangleF(0, 150, 1280, 60), centre);
    g.DrawString("寝起きざまのように", big, new SolidBrush(Color.FromArgb(225, 220, 205)), new RectangleF(0, 330, 1280, 60), centre);
    g.FillRectangle(new SolidBrush(Color.FromArgb(20, 20, 30)), 40, 520, 1200, 180);
    g.DrawString("メル", small, Brushes.White, 80, 535);
    g.DrawString(dialog, small, Brushes.White, 80, 590);
   }
   if (!String.IsNullOrEmpty(save)) image.Save(save, ImageFormat.Png);
   var rows = locator.Read(image, 1280, 720);
   string seen = String.Join(" | ", rows.ConvertAll(r => r.Text).ToArray());
   var open = ScanGroups(rows, 1280, 720, null, null, false, null);
   bool a = false, b = false; foreach (var gr in open) { string t = GroupText(gr); if (Same(t, "館がある")) a = true; if (Same(t, "寝起きざまのように")) b = true; }
   if (!a || !b) return "opening lines not found [" + seen + "]";
   var play = ScanGroups(rows, 1280, 720, dialog, "メル", true, null);
   if (play.Count != 2) return "with dialogue: " + play.Count + " groups [" + String.Join(" | ", play.ConvertAll(GroupText).ToArray()) + "]";
   foreach (var gr in play) { var box = gr[0].Box; if (Math.Abs(box.Left + box.Width / 2 - 640) > 40) return "not centred " + GroupText(gr) + " x=" + box.Left; }
  }
  return "0";
 }

 /* 2026-11-19 OCR read lines: the art scan's reading of one saved picture (a screenshot of a game), as the groups the scan
    would send (text, rows in picture px) and whether the dialogue line is on it. validation/ocr-read-lines.test.cjs replays
    such readings; the pictures themselves stay outside the repository. */
 public static string ScanImage(string file, string dialog) {
  var locator = new PageLocator(o => { });
  try { locator.Engine = OcrEngine.TryCreateFromLanguage(new Language("ja")); } catch { }
  if (locator.Engine == null) return "{\"skip\":\"no Japanese OCR\"}";
  using (var loaded = new Bitmap(file))
  using (var image = new Bitmap(loaded.Width, loaded.Height, PixelFormat.Format24bppRgb)) {
   using (var g = Graphics.FromImage(image)) g.DrawImage(loaded, 0, 0, loaded.Width, loaded.Height);
   int w = image.Width, h = image.Height;
   var rows = locator.Read(image, w, h);
   if (String.IsNullOrWhiteSpace(dialog)) dialog = null;
   bool seen = dialog != null && Find(rows, dialog) != null;
   var groups = ScanGroups(rows, w, h, dialog, null, dialog != null, null);
   var list = new List<object>();
   foreach (var gr in groups) { var parts = new List<object>(); foreach (var r in gr) parts.Add(new { text = r.Text, x = r.Box.Left, y = r.Box.Top, w = r.Box.Width, h = r.Box.Height }); list.Add(new { text = GroupText(gr), rows = parts }); }
   int used = 0; foreach (var g in groups) used += g.Count;
   return new System.Web.Script.Serialization.JavaScriptSerializer().Serialize(new { sw = w, sh = h, dialogSeen = seen, others = Math.Max(0, rows.Count - used), raw = rows.ConvertAll(r => r.Text), groups = list });
  }
 }

 // 2026-11-19 own windows painted out (OwnCover): a dark quote in the middle (素晴らしき日々 opening) and MeguLit's menu over
 // one corner showing two lines. Unpainted, the scan reads the menu too; painted, only the quote. "0", the failing step, or
 // "skip" without Japanese OCR.
 public static string ScanMaskSelfTest(string save) {
  var locator = new PageLocator(o => { });
  try { locator.Engine = OcrEngine.TryCreateFromLanguage(new Language("ja")); } catch { }
  if (locator.Engine == null) return "skip no Japanese OCR";
  const string quote = "世界の中には価値が存在しない。";
  var menu = new Rectangle(900, 40, 340, 140);
  Func<bool, List<List<Row>>> read = paint => {
   using (var image = new Bitmap(1280, 720, PixelFormat.Format24bppRgb)) {
    using (var g = Graphics.FromImage(image))
    using (var big = new Font("MS Mincho", 30, FontStyle.Regular, GraphicsUnit.Pixel))
    using (var ui = new Font("MS Gothic", 26, FontStyle.Regular, GraphicsUnit.Pixel)) {
     g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAliasGridFit; g.Clear(Color.Black);
     g.DrawString(quote, big, new SolidBrush(Color.FromArgb(200, 200, 200)), new RectangleF(0, 340, 1280, 50), new StringFormat { Alignment = StringAlignment.Center });
     g.FillRectangle(new SolidBrush(Color.FromArgb(40, 44, 60)), menu);
     g.DrawString("ゲームを表示中です", ui, Brushes.White, 920, 60); g.DrawString("翻訳の設定を開く", ui, Brushes.White, 920, 110);
    }
    if (paint) OwnCover.Paint(image, new List<Rectangle> { menu });
    if (!String.IsNullOrEmpty(save)) image.Save(save + (paint ? ".painted.png" : ".png"), ImageFormat.Png);
    return ScanGroups(locator.Read(image, 1280, 720), 1280, 720, null, null, false, null);
   }
  };
  var open = read(false); bool menuSeen = false, quoteSeen = false; foreach (var gr in open) { var t = GroupText(gr); if (t.Contains("表示") || t.Contains("設定")) menuSeen = true; if (Same(t, quote)) quoteSeen = true; }
  if (!menuSeen) return "the menu was not read without painting [" + String.Join(" | ", open.ConvertAll(GroupText).ToArray()) + "]";
  if (!quoteSeen) return "the quote was not read [" + String.Join(" | ", open.ConvertAll(GroupText).ToArray()) + "]";
  var painted = read(true);
  if (painted.Count != 1 || !Same(GroupText(painted[0]), quote)) return "painted: " + String.Join(" | ", painted.ConvertAll(GroupText).ToArray());
  return "0";
 }

 public void Dispose() { Disposed = true; Interlocked.Increment(ref ScanSerial); Wake.Set(); foreach (var field in MenuFields.Values) field.Dispose(); }
}
