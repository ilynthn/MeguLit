// SPDX-License-Identifier: GPL-3.0-or-later
// Reads a game window's client area for text, marker and dialogue detection.
// PrintWindow with PW_RENDERFULLCONTENT makes some DirectX games (Steins;Gate) render an extra frame, which shows as
// white flashes while it runs several times a second. BitBlt from the window's DC only reads what DWM already
// composed (without MeguLit's own overlay windows), so it is used; PrintWindow is only for a window BitBlt is proven
// blind to, and rate limited (see Choice). Nothing is read while the window is dragged or minimised (see Into).
// C# 5 only (the .NET Framework csc that ships with Windows).
using System;using System.Collections.Generic;using System.Diagnostics;using System.IO;using System.Threading;using System.Drawing;using System.Drawing.Imaging;using System.Runtime.InteropServices;
public static class GameCapture{
 [DllImport("user32.dll",SetLastError=true)]static extern bool PrintWindow(IntPtr hwnd,IntPtr dc,uint flags);
 [DllImport("user32.dll",SetLastError=true)]static extern IntPtr GetDC(IntPtr hwnd);
 [DllImport("user32.dll")]static extern int ReleaseDC(IntPtr hwnd,IntPtr dc);
 [DllImport("gdi32.dll",SetLastError=true)]static extern bool BitBlt(IntPtr dest,int x,int y,int w,int h,IntPtr src,int sx,int sy,int rop);
 [DllImport("user32.dll")]static extern uint GetWindowThreadProcessId(IntPtr hwnd,out uint pid);
 [DllImport("user32.dll")]static extern bool GetGUIThreadInfo(uint thread,ref GuiInfo info);
 [DllImport("user32.dll")]static extern bool IsIconic(IntPtr hwnd);
 [DllImport("user32.dll")]static extern bool ClientToScreen(IntPtr hwnd,ref Pt p);
 [StructLayout(LayoutKind.Sequential)]struct Pt{public int X,Y;}
 [StructLayout(LayoutKind.Sequential)]struct GuiInfo{public int Size,Flags;public IntPtr Active,Focus,Capture,MenuOwner,MoveSize,Caret;public int L,T,R,B;}
 [DllImport("user32.dll")]static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")]static extern IntPtr GetDesktopWindow();
 [DllImport("user32.dll")]static extern IntPtr GetAncestor(IntPtr hwnd,uint flags);
 [DllImport("user32.dll")]static extern uint GetDpiForWindow(IntPtr hwnd);
 [DllImport("user32.dll")]static extern IntPtr MonitorFromWindow(IntPtr hwnd,uint flags);
 [DllImport("shcore.dll")]static extern int GetDpiForMonitor(IntPtr monitor,int kind,out uint x,out uint y);
 // Proven: BitBlt has shown this window's picture. Blind: BitBlt keeps giving a blank picture while the screen shows
 // the game, so only PrintWindow can read it. Votes: screen checks in a row that said "blind".
 // #714 review (pictures delivered out of order): readers run in parallel and read outside Gate, so a reader can come back
 // with an older picture after another reader changed what the window is known to show. Every read takes a ticket
 // (NextTicket) under Gate before it reads. Accepted is the ticket of the last read that changed it: a new round (another
 // signature), a freeze, a kept print. A read whose ticket is not newer than that was overtaken: it is Skipped and changes
 // nothing, so an old picture never starts a round, clears a newer baseline or is delivered after it. Reads that only
 // confirm the current picture (the same signature, a part, a blank picture, the screen, a blind print) are checked the same
 // way but do not move Accepted: readers in parallel (the wait marker's part every frame, a slower whole read for a saved
 // picture) do not void each other, and ProvenAt never moves back. Round and VoteId only say which freeze vote is current: a
 // vote counts for its round when no newer vote started. Dropped: Drop() removed this window; reads under way change nothing.
 internal enum EvidenceBackend { BitBlt, PrintWindow, WGC }
 sealed class Choice{public EvidenceBackend Evidence;public bool Proven,Blind,Dropped;public int Votes;public DateTime Printed,ProvenAt,Wanted;public bool HasSig,Frozen;public int Freezes,Sig,Round,VoteId,FrozenVotes;public long NextTicket,Accepted;public DateTime SigAt,VoteAfter;public int[] Screen;public Bitmap Last;public DateTime LastAt;}
 // 2026-11-21 (user, Aokana: 「画面都切换了译文还存在上一句」): a Unity window gave BitBlt one old picture for the whole session
 // (not blank, so it counted as proven) while the screen showed the game moving on; every scene and box check compared that
 // picture with itself. A BitBlt picture that has not changed for FreezeMs is checked against the screen while the game is in
 // front (FreezeVote): three checks where the screen moved meanwhile or shows another picture mark it Frozen, and it is then
 // read like a blind window (PrintWindow, PrintGapMs). The first BitBlt picture that changes again clears it. A still scene
 // that the screen shows exactly as BitBlt does starts the count again and is not checked for FreezeIdleMs; a check that
 // cannot tell waits FreezeUnsureMs.
 const int FreezeMs=3000,FreezeVoteGapMs=500,FreezeIdleMs=5000,FreezeUnsureMs=2000;
 static readonly Dictionary<IntPtr,Choice> Choices=new Dictionary<IntPtr,Choice>();static readonly object Gate=new object();
 // The parts of the game's client area (w x h) that MeguLit's own windows cover: left out of the freeze check. GalWindowBridge
 // sets it (OwnCover.cs); GameStyleProbe and the test harnesses build this file alone and leave it unset.
 public static Func<IntPtr,int,int,List<Rectangle>> OwnParts;
 static void Drop(){foreach(var o in Choices.Values){o.Dropped=true;Release(o);}Choices.Clear();}
 internal static EvidenceBackend PreferredEvidence(IntPtr window){
  lock(Gate){Choice c;return Choices.TryGetValue(window,out c)?c.Evidence:EvidenceBackend.BitBlt;}
 }
 internal static void RememberEvidence(IntPtr window,EvidenceBackend backend){
  lock(Gate){Choice c;if(Choices.TryGetValue(window,out c))c.Evidence=backend;}
 }
 // How often BitBlt was found to give an old picture of this window: whatever was read before the last time may never have been on the screen.
 public static int Freezes(IntPtr hwnd){lock(Gate){Choice c;return Choices.TryGetValue(hwnd,out c)?c.Freezes:0;}}
 static long TakeTicket(IntPtr hwnd,out Choice c){
  lock(Gate){if(!Choices.TryGetValue(hwnd,out c)){if(Choices.Count>16)Drop();c=new Choice();Choices[hwnd]=c;}return ++c.NextTicket;}
 }
 // A read that changes nothing may be delivered: the window is still this one and nothing changed it since the ticket.
 static bool Current(IntPtr hwnd,Choice c,long ticket){
  lock(Gate){Choice cur;return !c.Dropped&&Choices.TryGetValue(hwnd,out cur)&&cur==c&&ticket>c.Accepted;}
 }
 static void Release(Choice c){if(c.Last!=null){c.Last.Dispose();c.Last=null;}}
 // PrintWindow with PW_RENDERFULLCONTENT makes a DirectX game present an extra frame, seen as a whole black or white
 // flash. Games open on plain black/white screens (warnings, logos, fades), which BitBlt reads as "blank", and that used
 // to switch the window to PrintWindow for 30 seconds: every probe then flashed the screen several times a second for
 // the first 15-30 s (Steins;Gate and others; a photosensitive-seizure risk). Now a blank frame is only skipped; a
 // window counts as blind only when the screen itself shows a different, non-blank picture three times in a row while
 // it is in front, and even then it is printed at most once every PrintGapMs (far under 3 flashes a second).
 const int PrintGapMs=2000;
 internal static Action<string> Told;
 // True when the last Into() on this thread did not read the window only for the moment (dragged, minimised, one
 // blank frame): callers keep what they have and try again, without reporting an error.
 [ThreadStatic]public static bool Skipped;
 // True when the last Into() on this thread filled the picture from the screen (style measurement only): such a picture
 // holds whatever lies over the game, MeguLit's own reader, lookup card and furigana included.
 [ThreadStatic]public static bool FromScreen;
 // Saved pictures (Anki card, collected sentence, scene shots, card wall). 2026-11-14 (user: an Anki picture held MeguLit's
 // lookup card and furigana): only the game window's own surface is used, read through its window DC or PrintWindow, which
 // DWM keeps apart from every other window, so MeguLit's overlays never reach it whatever the engine draws with. The
 // screen is never read here, and a picture that came from it anyway is dropped rather than saved.
 // A frozen window is printed for every reader together once every PrintGapMs and the scene probe takes most turns, so a
 // saved picture falls back to the last print when it is at most KeptMs old (the game showed it moments ago).
 const int KeptMs=PrintGapMs+1000;
 public static bool Picture(IntPtr hwnd,Bitmap image){
  if(Into(hwnd,image,2,false)){if(FromScreen){FromScreen=false;return false;}return true;}
  Choice c;lock(Gate)if(!Choices.TryGetValue(hwnd,out c))return false;if(Busy(hwnd)||!Kept(c,image,DateTime.UtcNow))return false;Skipped=false;return true;
 }
 // The window is being moved or resized (its thread runs the system move/size loop) or is minimised.
 public static bool Busy(IntPtr hwnd){
  if(hwnd==IntPtr.Zero||IsIconic(hwnd))return true;uint pid,thread=GetWindowThreadProcessId(hwnd,out pid);if(thread==0)return false;
  var info=new GuiInfo();info.Size=Marshal.SizeOf(typeof(GuiInfo));return GetGUIThreadInfo(thread,ref info)&&(info.Flags&0x2)!=0;
 }
 // Fills image (client size) with the window's picture; false when it could not be read this time.
 // Nothing is read during a move (a DirectX game stops presenting then).
 public static bool Into(IntPtr hwnd,Bitmap image,uint printFlags){return Into(hwnd,image,printFlags,false);}
 // 2026-11-19 (live: the art scan's PrintWindow made the game thread redraw a frame, 66-94 ms stalls): periodic readers
 // use BitBlt only, never PrintWindow. A blank read is kept only for a window BitBlt has already shown (a dark scene is
 // dark); otherwise the round is skipped (Skipped). PrintWindow stays for one-off reads the user asks for.
 public static bool BltOnly(IntPtr hwnd,Bitmap image){
  PlainBlt=false;Skipped=false;FromScreen=false;if(Busy(hwnd)){Skipped=true;return false;}
  Choice c;long ticket=TakeTicket(hwnd,out c);
  if(!Blt(hwnd,image))return false;
  if(!Blank(image)){bool f;if(AcceptBlt(c,ticket,Signature(image),DateTime.UtcNow,(r,v)=>FreezeVote(hwnd,image,c,r,v),out f))return true;return false;}
  if(KeepBlank(hwnd,c,ticket))return true;Skipped=!Current(hwnd,c,ticket);PlainBlt=!Skipped&&!c.Frozen;return false;
 }
 // Only a busy window or an overtaken read is a cancellation. A failed BitBlt,
 // blank unproven surface, or confirmed frozen frame counts toward the cooldown.
 public static bool ScheduledBlt(IntPtr hwnd,Bitmap image){
  if(BltOnly(hwnd,image))return true;
  if(Skipped)throw new OperationCanceledException();
  return false;
 }
 // A blank BitBlt picture is delivered only for a window BitBlt has shown and that is not frozen, with a ticket not overtaken.
 static bool KeepBlank(IntPtr hwnd,Choice c,long ticket){
  lock(Gate){Choice cur;return !c.Dropped&&Choices.TryGetValue(hwnd,out cur)&&cur==c&&c.Proven&&!c.Frozen&&ticket>c.Accepted;}
 }
 // One picture that is needed (what the game wrote round its line): a window BitBlt reads nothing from is printed, never read off the screen.
 [ThreadStatic] static bool Asking;const int WantedMs=700;
 public static bool ScheduledPicture(IntPtr hwnd,Bitmap image){
  /* 3: the client area alone. With 2 the window's caption came in too, and all that was read stood its height too low (2026-12-25, a Unity game: the
     translation's second row lay under the note its line is written on) */
  /* one that is refused has the next print: the readers that ask all the time took every turn, and a line waited 3.5 s for it (the same game) */
  Asking=true;try{if(Into(hwnd,image,3,false)&&!FromScreen)return true;}finally{Asking=false;}
  if(Skipped)throw new OperationCanceledException();
  return false;
 }
 // screenFallback: some DirectX/Unity windows give a blank picture to both BitBlt and PrintWindow (style sync then saw
 // "ocrLines=0"). Only callers that hide MeguLit's own text first (style measurement) may read the screen instead: it
 // includes overlays, so marker and mask detection never use it.
 public static bool Into(IntPtr hwnd,Bitmap image,uint printFlags,bool screenFallback){
  Skipped=false;FromScreen=false;if(Busy(hwnd)){Skipped=true;return false;}
  Choice c;long ticket=TakeTicket(hwnd,out c);
  bool frozen=false;
  if(Blt(hwnd,image)&&!Blank(image)){if(AcceptBlt(c,ticket,Signature(image),DateTime.UtcNow,(r,v)=>FreezeVote(hwnd,image,c,r,v),out frozen))return true;if(!frozen)return false;}
  if(!frozen&&!c.Proven&&!c.Blind&&!c.Frozen&&!c.HasSig){int vote=BlindVote(hwnd,image);lock(Gate){if(!c.Dropped&&!c.Proven&&!c.Blind&&!c.Frozen&&!c.HasSig&&ticket>c.Accepted){if(vote>0){if(++c.Votes>=3)c.Blind=true;}else if(vote<0)c.Votes=0;}}}
  long printTicket;bool print=PrintTurn(hwnd,c,ticket,DateTime.UtcNow,out frozen,out printTicket);
  if(!print){if(screenFallback&&!c.Proven&&ScreenInto(hwnd,image)){FromScreen=true;return true;}Skipped=true;return false;}
  // The player can see one: a DirectX game may show an empty frame for it. The log says when the game was made to paint and why.
  var told=Told;if(told!=null)told("capture printed hwnd="+hwnd.ToInt64()+(frozen?" frozen":" blind")+(Asking?" around":""));
  /* a frozen window is printed client area only (PW_CLIENTONLY), as BitBlt read it: every reader gets the same framing and
     can share the kept print. Blind windows keep the caller's flags. */
  bool printed;using(var g=Graphics.FromImage(image)){IntPtr dc=g.GetHdc();try{printed=PrintWindow(hwnd,dc,frozen?printFlags|1:printFlags);}finally{g.ReleaseHdc(dc);}}
  return DeliverPrint(hwnd,c,printTicket,image,printed,printed&&!Blank(image),frozen,screenFallback);
 }
 // Whether this read prints now, decided in the lock from the window's own state, not from what this read's BitBlt saw: a
 // frozen window whose BitBlt now fails or comes back blank is still printed when its turn is due (#714 review: it never
 // printed again, and the scene probe ran out of pictures). The read must not be overtaken (its own freeze moved Accepted
 // to its ticket). frozen: printed as a frozen window (client area, kept for Recent); else as a blind one.
 static bool PrintTurn(IntPtr hwnd,Choice c,long ticket,DateTime now,out bool frozen,out long printTicket){
  frozen=false;printTicket=0;
  lock(Gate){if(Asking)c.Wanted=now;else if(now>=c.Wanted&&(now-c.Wanted).TotalMilliseconds<WantedMs)return false;}
  lock(Gate){Choice cur;if(c.Dropped||!Choices.TryGetValue(hwnd,out cur)||cur!=c||!(c.Frozen||c.Blind)||ticket<c.Accepted||(now-c.Printed).TotalMilliseconds<PrintGapMs)return false;
   frozen=c.Frozen;c.Printed=now;printTicket=++c.NextTicket;return true;}
 }
 static bool DeliverPrint(IntPtr hwnd,Choice c,long ticket,Bitmap image,bool printed,bool good,bool frozen,bool screenFallback){
  switch(AfterPrint(printed,good,frozen,screenFallback)){
   case 1:if(frozen?Keep(hwnd,c,ticket,image):Current(hwnd,c,ticket))return true;Skipped=true;return false;
   case 0:Skipped=true;return false;
   case 2:if(printed&&!Current(hwnd,c,ticket)){Skipped=true;return false;}return printed;
  }
  FromScreen=true;return ScreenInto(hwnd,image);
 }
 // After PrintWindow: 1 the picture is good, 0 skipped (a frozen window printed blank: never a black picture for it and,
 // after a print, never the screen), 2 the print result as it is (no screen fallback), 3 read the screen instead.
 static int AfterPrint(bool printed,bool good,bool frozen,bool screenFallback){if(good)return 1;if(frozen)return 0;return screenFallback?3:2;}
 // 2026-11-19 (perf: the wait marker read the whole client area 16-33 times a second only to cut a corner out of it):
 // reads only part (client coordinates). image is either client-sized (part lands at its own place, the rest is left as
 // it was) or part-sized (part lands at 0,0). Only for a window whose whole picture BitBlt has already shown (Proven):
 // then BitBlt of the part is the same pixels a full read would give there. A blank part is trusted only while the whole
 // picture was seen non-blank within PartProofMs (a plain spot of the text box); otherwise the whole client area is read
 // as before, so a black fade or a window BitBlt cannot see behaves exactly like Into (skipped, PrintWindow rules).
 const int PartProofMs=400;
 // When the bridge publishes a scheduled observation, all partial detectors
 // inspect that same frame. User-initiated calibration calls Part directly.
 [ThreadStatic] public static Bitmap Observation;
 public static bool Part(IntPtr hwnd,Bitmap image,Rectangle part,int clientW,int clientH,uint printFlags){
  if(Observation!=null){
   bool full=image.Width==clientW&&image.Height==clientH;
   using(var g=Graphics.FromImage(image))g.DrawImage(Observation,new Rectangle(full?part.X:0,full?part.Y:0,part.Width,part.Height),part,GraphicsUnit.Pixel);
   return true;
  }
  bool whole=image.Width==clientW&&image.Height==clientH;int dx=whole?part.X:0,dy=whole?part.Y:0;
  Skipped=false;FromScreen=false;if(Busy(hwnd)){Skipped=true;return false;}
  if(part.Width<1||part.Height<1||part.X<0||part.Y<0||part.Right>clientW||part.Bottom>clientH||(!whole&&(image.Width<part.Width||image.Height<part.Height)))return false;
  Choice c=null;int route=2;long ticket=0;DateTime at=DateTime.MinValue;lock(Gate){if(Choices.TryGetValue(hwnd,out c)){route=PartRoute(c,DateTime.UtcNow);if(route==0){ticket=++c.NextTicket;at=c.ProvenAt;}}}
  if(route==1){Skipped=true;return false;}
  if(route==0){
   // Read into a part-sized picture: a device context over a client-sized bitmap copies the whole bitmap in and out
   // (measured 1920x1080: 5-20 ms against 0.5 ms), then copy its rows into place.
   Bitmap small=whole?Scratch(part.Width,part.Height):image;
   if(BltPart(hwnd,small,0,0,part)){bool blank=BlankPart(small,new Rectangle(0,0,part.Width,part.Height));
    if(!blank||(DateTime.UtcNow-at).TotalMilliseconds<PartProofMs){if(!KeepPart(hwnd,c,ticket,blank,DateTime.UtcNow)){Skipped=true;return false;}if(whole)CopyRows(small,image,part.X,part.Y);return true;}}}
  if(whole)return Into(hwnd,image,printFlags);
  using(var full=new Bitmap(clientW,clientH,PixelFormat.Format32bppArgb)){if(!Into(hwnd,full,printFlags))return false;
   using(var g=Graphics.FromImage(image)){g.CompositingMode=System.Drawing.Drawing2D.CompositingMode.SourceCopy;g.DrawImage(full,new Rectangle(0,0,part.Width,part.Height),part,GraphicsUnit.Pixel);}}
  return true;
 }
 // 0: BitBlt the part (the whole picture is proven and not frozen). 1: skip this round (frozen and its print is not due:
 // a whole-window read would only BitBlt the frozen picture again, 16-33 times a second). 2: read the whole window (Into).
 static int PartRoute(Choice c,DateTime now){if(c.Frozen)return (now-c.Printed).TotalMilliseconds<PrintGapMs?1:2;return c.Proven&&!c.Blind?0:2;}
 // Checks in the lock that the window was not dropped, replaced, frozen, marked blind, or overtaken (a new round) during BltPart.
 static bool KeepPart(IntPtr hwnd,Choice c,long ticket,bool blank,DateTime now){
  lock(Gate){Choice cur;if(c.Dropped||!Choices.TryGetValue(hwnd,out cur)||cur!=c||c.Frozen||c.Blind||!c.Proven||ticket<=c.Accepted)return false;if(!blank&&now>c.ProvenAt)c.ProvenAt=now;return true;}
 }
 [ThreadStatic]static Bitmap ScratchBitmap;
 static Bitmap Scratch(int w,int h){var b=ScratchBitmap;if(b==null||b.Width!=w||b.Height!=h){if(b!=null)b.Dispose();b=ScratchBitmap=new Bitmap(w,h,PixelFormat.Format32bppArgb);}return b;}
 static void CopyRows(Bitmap from,Bitmap to,int x,int y){int w=from.Width,h=from.Height;
  var a=from.LockBits(new Rectangle(0,0,w,h),ImageLockMode.ReadOnly,PixelFormat.Format32bppArgb);
  try{var b=to.LockBits(new Rectangle(x,y,w,h),ImageLockMode.WriteOnly,PixelFormat.Format32bppArgb);
   try{var row=new byte[w*4];for(int j=0;j<h;j++){Marshal.Copy(IntPtr.Add(a.Scan0,j*a.Stride),row,0,row.Length);Marshal.Copy(row,0,IntPtr.Add(b.Scan0,j*b.Stride),row.Length);}}
   finally{to.UnlockBits(b);}}finally{from.UnlockBits(a);}
 }
 static bool BltPart(IntPtr hwnd,Bitmap image,int dx,int dy,Rectangle part){
  using(var g=Graphics.FromImage(image)){IntPtr dest=g.GetHdc(),src=GetDC(hwnd);if(src==IntPtr.Zero){g.ReleaseHdc(dest);return false;}
   try{return BitBlt(dest,dx,dy,part.Width,part.Height,src,part.X,part.Y,0x00CC0020);}finally{ReleaseDC(hwnd,src);g.ReleaseHdc(dest);}}
 }
 static bool BlankPart(Bitmap image,Rectangle r){
  if(r.Width<4||r.Height<4)return true;int lo=255,hi=0;
  var d=image.LockBits(r,ImageLockMode.ReadOnly,PixelFormat.Format32bppArgb);
  try{var row=new byte[r.Width*4];for(int y=0;y<r.Height;y+=Math.Max(1,r.Height/12)){Marshal.Copy(IntPtr.Add(d.Scan0,y*d.Stride),row,0,r.Width*4);for(int x=0;x<r.Width;x+=Math.Max(1,r.Width/24)){int i=x*4,l=(row[i]+row[i+1]+row[i+2])/3;if(l<lo)lo=l;if(l>hi)hi=l;}}}
  finally{image.UnlockBits(d);}
  return hi-lo<6;
 }
 // +1: the window is in front and the screen over its client area shows a non-blank picture that differs from the
 // blank one BitBlt gave on most sampled points (BitBlt cannot see it). -1: the screen is blank or matches (the game
 // really shows a plain screen). 0: cannot tell (not in front, screen unreadable). Reading the screen never makes the
 // game repaint. MeguLit's own subtitles cover a small part only, so they do not reach "most points".
 static int BlindVote(IntPtr hwnd,Bitmap blank){
  IntPtr front=GetForegroundWindow();if(front==IntPtr.Zero||GetAncestor(front,2)!=GetAncestor(hwnd,2))return 0;
  try{using(var screen=new Bitmap(blank.Width,blank.Height,PixelFormat.Format32bppArgb)){
   if(!ScreenBlt(hwnd,screen))return -1;int w=blank.Width,h=blank.Height,n=0,diff=0;
   var a=blank.LockBits(new Rectangle(0,0,w,h),ImageLockMode.ReadOnly,PixelFormat.Format32bppArgb);
   try{var b=screen.LockBits(new Rectangle(0,0,w,h),ImageLockMode.ReadOnly,PixelFormat.Format32bppArgb);
    try{var ra=new byte[w*4];var rb=new byte[w*4];for(int y=h/16;y<h;y+=Math.Max(1,h/16)){Marshal.Copy(IntPtr.Add(a.Scan0,y*a.Stride),ra,0,w*4);Marshal.Copy(IntPtr.Add(b.Scan0,y*b.Stride),rb,0,w*4);
      for(int x=w/16;x<w;x+=Math.Max(1,w/16)){int i=x*4;n++;if(Math.Abs(ra[i]-rb[i])+Math.Abs(ra[i+1]-rb[i+1])+Math.Abs(ra[i+2]-rb[i+2])>72)diff++;}}}
    finally{screen.UnlockBits(b);}}finally{blank.UnlockBits(a);}
   return n>0&&diff*10>=n*6?1:-1;}}catch{return 0;}
 }
 // +1: the game is in front and, while BitBlt kept the same picture, the screen over its client area moved on a quarter of the
 // sampled points since the last check, or differs from that picture on most of them. -1: the screen shows the picture
 // BitBlt gives (a still scene). 0: cannot tell. Points under MeguLit's own windows (OwnParts: the reader's text, a word
 // card) are left out; with most of them covered there is no vote. A window not drawn at its monitor's DPI (a DPI-unaware
 // game under display scaling) is stretched on screen while BitBlt gives its unscaled picture, so it gets no vote either.
 static int FreezeVote(IntPtr hwnd,Bitmap picture,Choice c,int round,int voteId){
  IntPtr front=GetForegroundWindow();if(front==IntPtr.Zero||GetAncestor(front,2)!=GetAncestor(hwnd,2)||!SameScale(hwnd))return 0;
  try{using(var screen=new Bitmap(picture.Width,picture.Height,PixelFormat.Format32bppArgb)){
   if(!ScreenBlt(hwnd,screen))return 0;int[] now=Samples(screen);var own=OwnParts;Cover(now,own==null?null:own(hwnd,picture.Width,picture.Height),picture.Width,picture.Height);
   return VoteScreen(c,round,voteId,now,Samples(picture));}}catch{return 0;}
 }
 // Reads and updates c.Screen under the same lock as the round and voteId check so a late FreezeVote never reads or overwrites a newer baseline.
 static int VoteScreen(Choice c,int round,int voteId,int[] now,int[] pic){
  int[] before;lock(Gate){if(c.Dropped||c.Round!=round||c.VoteId!=voteId||c.Frozen)return 0;before=c.Screen;c.Screen=now;}
  return Judge(now,pic,before);
 }
 static bool SameScale(IntPtr hwnd){try{uint x,y,w=GetDpiForWindow(hwnd);return w!=0&&GetDpiForMonitor(MonitorFromWindow(hwnd,2),0,out x,out y)==0&&x==w;}catch{return false;}}
 static int Judge(int[] now,int[] pic,int[] before){
  double differs=Apart(now,pic),moved=before==null?0:Apart(now,before);if(differs<0)return 0;
  return differs<.05?-1:differs>=.6||moved>=.25?1:0;
 }
 // sampled points under MeguLit's own windows become -1 (left out by Apart)
 static void Cover(int[] samples,List<Rectangle> parts,int w,int h){if(parts==null||parts.Count==0)return;int k=0;
  for(int j=1;j<=15;j++)for(int i=1;i<=15;i++,k++){int x=i*w/16,y=j*h/16;foreach(var p in parts)if(p.Contains(x,y)){samples[k]=-1;break;}}}
 static int[] Samples(Bitmap image){int w=image.Width,h=image.Height,k=0;var r=new int[15*15];
  var d=image.LockBits(new Rectangle(0,0,w,h),ImageLockMode.ReadOnly,PixelFormat.Format32bppArgb);
  try{var row=new byte[w*4];for(int j=1;j<=15;j++){Marshal.Copy(IntPtr.Add(d.Scan0,(j*h/16)*d.Stride),row,0,w*4);for(int i=1;i<=15;i++){int x=(i*w/16)*4;r[k++]=row[x]|row[x+1]<<8|row[x+2]<<16;}}}
  finally{image.UnlockBits(d);}
  return r;
 }
 // Share of sampled points whose colour differs by more than 72 (sum over R, G, B), as BlindVote counts them; points left out
 // (-1) on either side are not counted, and with fewer than half of them left it is -1 (cannot tell).
 static double Apart(int[] a,int[] b){int n=0,open=0;for(int i=0;i<a.Length;i++){if(a[i]<0||b[i]<0)continue;open++;if(Math.Abs((a[i]&255)-(b[i]&255))+Math.Abs((a[i]>>8&255)-(b[i]>>8&255))+Math.Abs((a[i]>>16&255)-(b[i]>>16&255))>72)n++;}return open*2<a.Length?-1:n/(double)open;}
 /* 2026-12-03 魔法少女ノ魔女裁判 (Unity, measured live): BitBlt from this window's DC returns the picture of the first read and never
    another one: with the title screen read first, it was still the title screen two dialogue lines later, while Windows.Graphics.Capture
    and the screen showed the current line. A still scene whose text alone changes is under FreezeVote's thresholds, so a process that
    reads only now and then (GameStyleProbe: three reads per calibration) never finds it out. WGC reads the window's own surface from
    DWM: current, and without the windows that cover it. The helper sits beside the caller (native/wgcshot) and crops to the client
    area, the coordinate space of the GDI reads. null: frame holds the picture; else why not. */
 /* 2026-12-03: where the helper's time goes. When set, the helper appends every stage it reaches to this file at once (--stages) and
    the wait here adds its own line (`caller <ms>`, or `caller-gave-up <ms>` when the helper was stopped), so whoever waits for this
    read can say how far it got even when no answer comes. */
 public static string WgcStagesFile;
 static void WgcStage(string line){if(String.IsNullOrEmpty(WgcStagesFile))return;try{System.IO.File.AppendAllText(WgcStagesFile,line+"\n");}catch{}}
 // borderless: "wgc-border" and no capture where Windows would draw its yellow border round the game for it.
 public static string WgcInto(IntPtr window,Bitmap frame,bool borderless=false){
  string exe=System.IO.Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"MeguLitWgcShot.exe");
  if(!System.IO.File.Exists(exe))return "helper missing";
  string file=System.IO.Path.Combine(System.IO.Path.GetTempPath(),"megulit-wgc-"+Guid.NewGuid().ToString("N")+".png");
  try{
   var waited=System.Diagnostics.Stopwatch.StartNew();
   var start=new System.Diagnostics.ProcessStartInfo(exe,"--hwnd "+window.ToInt64()+" --method wgc --timeout-ms 2000 --out \""+file+"\""+(borderless?" --borderless":"")+(String.IsNullOrEmpty(WgcStagesFile)?"":" --stages \""+WgcStagesFile+"\"")){
    UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true};
   using(var process=System.Diagnostics.Process.Start(start)){
    if(!process.WaitForExit(6000)){process.Kill();process.WaitForExit();WgcStage("caller-gave-up "+waited.ElapsedMilliseconds);return "helper timeout";}
    WgcStage("caller "+waited.ElapsedMilliseconds);
    string report=process.StandardOutput.ReadToEnd().Trim();
    if(process.ExitCode!=0)return "exit="+process.ExitCode+" "+report;
   }
   using(var image=new Bitmap(file)){
    if(image.Size!=frame.Size)return "client changed "+image.Width+"x"+image.Height;
    using(var g=Graphics.FromImage(frame))g.DrawImageUnscaled(image,0,0);
   }
   return null;
  }catch(System.ComponentModel.Win32Exception e){return "win32="+e.NativeErrorCode;}
  finally{System.IO.File.Delete(file);}
 }
 /* The window's own picture for one read. userRead (a calibration the user starts, for a game whose profile sets capture.manualWindowPicture 'wgc'): Windows.Graphics.Capture first; without the
    helper, or when it gives no picture (no WGC on this Windows, the window minimised or on a hidden desktop, a blank frame), and for
    every other read, the window DC as before (Into, no screen fallback). Returns which read gave the picture, null when none did. */
 /* manual: any calibration the user starts; a window the DC read has no picture of (a flip-model game, 2026-12-24) is read with WGC then. */
 public static string WindowPicture(IntPtr hwnd,Bitmap image,bool userRead,bool manual=false){
  string wgc=userRead?WgcInto(hwnd,image):null;
  if(userRead&&wgc==null&&!Blank(image))return "wgc";
  if(!Into(hwnd,image,3,false))return manual&&!userRead&&WgcInto(hwnd,image)==null&&!Blank(image)?"wgc (window-dc: no picture)":null;
  return userRead?"window-dc (wgc: "+(wgc??"blank")+")":"window-dc";
 }
 /* 2026-12-24 (LOOPERS, D3D11 flip model: BitBlt gives black for the whole run, and PrintWindow is one picture every PrintGapMs for
    all readers together): not one of 21 lines was read, "no picture of a line", and three misses made the next wait 30 s. A calibration
    read needs several pictures of one line. Windows.Graphics.Capture gives them from the window's own surface, without a repaint of
    the game and without MeguLit's layer. No picture this moment is a cancelled turn, not a failure that starts a cooldown. */
 // flat (2026-12-25, S51: the first six sentences drawn too thin): a visual novel's opening may be one colour with nothing on it but the text, and with
 // the text left out nothing varies. That is the window's picture for who asks for it so, and checks it against the other one (GameTextMask.Look).
 static bool FlatFrame(IntPtr hwnd,Bitmap image){return !Busy(hwnd)&&Blt(hwnd,image)&&Blank(image);}
 // For GameTextMask.Look, which the player must not notice: the window is never printed (an extra black frame in a DirectX game) and no yellow border
 // comes round it. No picture this moment is a cancelled turn.
 // Windows 10 gives no other picture of a flip-model window than the screen (2026-12-25, S25: never measured): taken while the game is in front, with
 // the reader's own readings and translation on it, which screen says. A window BitBlt has read is dark when it reads nothing, not blind.
 public static bool LookFrame(IntPtr hwnd,Bitmap image,bool flat,out bool screen){
  screen=false;
  if(BltOnly(hwnd,image)||!Busy(hwnd)&&LayoutPicture(hwnd,image,true)&&(flat||!Blank(image)))return true;
  if(!Seen(hwnd)&&GetForegroundWindow()==hwnd&&ScreenInto(hwnd,image))return screen=true;
  if(flat&&FlatFrame(hwnd,image))return true;
  throw new OperationCanceledException();
 }
 static bool Seen(IntPtr hwnd){lock(Gate){Choice c;return Choices.TryGetValue(hwnd,out c)&&c.Proven&&!c.Frozen;}}
 public static bool LayoutFrame(IntPtr hwnd,Bitmap image){
  if(BltOnly(hwnd,image))return true;
  if(!Busy(hwnd)&&LayoutPicture(hwnd,image)&&!Blank(image)){Skipped=false;return true;}
  if(Into(hwnd,image,3,false)){Skipped=false;return true;}
  if(Skipped)throw new OperationCanceledException();
  return false;
 }
 /* 2026-12-25: one helper with one session from a calibration's first picture to its end. A helper started for every picture (up to 59 of one
    line, 80 ms apart) took 29 s of processor time and 683 ms a picture where the session takes 1.7 s and 20 ms (1920x1080, measured), and
    each new session may flash Windows 10's yellow border. */
 static readonly object LayoutGate=new object();static WgcFrames LayoutSession;
 static bool LayoutPicture(IntPtr hwnd,Bitmap image,bool borderless=false){
  uint pid;if(GetWindowThreadProcessId(hwnd,out pid)==0)return false;
  lock(LayoutGate){
   if(LayoutSession==null)LayoutSession=new WgcFrames(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"MeguLitWgcShot.exe"),borderless);
   /* any time will do: the session keeps the window's newest picture */
   try{return LayoutSession.Read(hwnd,(int)pid,"",0,1,image);}
   catch(System.ComponentModel.Win32Exception){return false;}
  }
 }
 public static void EndLayout(){lock(LayoutGate){if(LayoutSession!=null)LayoutSession.Dispose();LayoutSession=null;}}
 /* 2026-12-25 (a Unity game, cloud run: the question whether to end the game came up under MeguLit's line): the scene probe had not one
    picture of a flip-model window, each miss counted towards the cooldown, and the player's Escape fell into 30 s without a try. Such a window is
    read from its own surface, by one session from the first line to the game's end; the pictures come without a repaint and the wait is short, so
    a page is seen as soon as in a window BitBlt reads. Where Windows would draw its yellow border round the game for it (Windows 10) the helper takes
    none and says so: there the window is printed, once every PrintGapMs as ever. No picture this moment is a cancelled turn. */
 static readonly object PageGate=new object();static WgcFrames PageSession;
 public static bool PageFrame(IntPtr hwnd,Bitmap image){
  if(BltOnly(hwnd,image))return true;
  if(Skipped)throw new OperationCanceledException();
  bool unseen;lock(Gate){Choice c;unseen=Choices.TryGetValue(hwnd,out c)&&(c.Blind||c.Frozen);}
  if(unseen&&PagePicture(hwnd,image)&&!Blank(image))return true;
  if(Into(hwnd,image,3,false)&&!FromScreen)return true;
  if(Skipped)throw new OperationCanceledException();
  return false;
 }
 static bool PagePicture(IntPtr hwnd,Bitmap image){
  uint pid;if(GetWindowThreadProcessId(hwnd,out pid)==0)return false;
  lock(PageGate){
   if(PageSession==null)PageSession=new WgcFrames(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"MeguLitWgcShot.exe"),true);
   try{return PageSession.Read(hwnd,(int)pid,"",0,1,image);}
   catch(System.ComponentModel.Win32Exception){return false;}
  }
 }
 public static void EndPages(){lock(PageGate){if(PageSession!=null)PageSession.Dispose();PageSession=null;}}
 // Calibration only: after the renderer acknowledges its reader/menu are hidden, prefer what the user actually sees.
 public static bool ScreenInto(IntPtr hwnd,Bitmap image){
  Skipped=false;Choice c;long ticket=TakeTicket(hwnd,out c);
  if(!ScreenBlt(hwnd,image))return false;
  if(Current(hwnd,c,ticket))return true;Skipped=true;return false;
 }
 static bool ScreenBlt(IntPtr hwnd,Bitmap image){
  if(Busy(hwnd))return false;
  var origin=new Pt();if(!ClientToScreen(hwnd,ref origin))return false;IntPtr screen=GetDC(IntPtr.Zero);if(screen==IntPtr.Zero)return false;
  try{using(var g=Graphics.FromImage(image)){IntPtr dc=g.GetHdc();try{if(!BitBlt(dc,0,0,image.Width,image.Height,screen,origin.X,origin.Y,0x00CC0020))return false;}finally{g.ReleaseHdc(dc);}}}finally{ReleaseDC(IntPtr.Zero,screen);}
  return !Blank(image);
 }
 [ThreadStatic] internal static bool BltReturned,PlainBlt;
 [ThreadStatic] internal static int BltError;
 static bool Blt(IntPtr hwnd,Bitmap image){
  BltReturned=false;BltError=0;
  using(var g=Graphics.FromImage(image)){IntPtr dest=g.GetHdc(),src=GetDC(hwnd);
   if(src==IntPtr.Zero){BltError=Marshal.GetLastWin32Error();g.ReleaseHdc(dest);return false;}
   try{
    BltReturned=BitBlt(dest,0,0,image.Width,image.Height,src,0,0,0x00CC0020);
    if(!BltReturned)BltError=Marshal.GetLastWin32Error();
    return BltReturned;
   }finally{ReleaseDC(hwnd,src);g.ReleaseHdc(dest);}}
 }
 internal static bool? PrintEvidence(IntPtr window,Bitmap image,out int error){
  error=0;
  lock(Gate){
   Choice c;if(!Choices.TryGetValue(window,out c))throw new OperationCanceledException();
   var now=DateTime.UtcNow;
   if((now-c.Printed).TotalMilliseconds<PrintGapMs)return null;
   c.Printed=now;
  }
  using(var g=Graphics.FromImage(image)){
   var dc=g.GetHdc();
   try{bool printed=PrintWindow(window,dc,3);if(!printed)error=Marshal.GetLastWin32Error();return printed;}
   finally{g.ReleaseHdc(dc);}
  }
 }
 // A frozen window is printed once every PrintGapMs for all readers together, so most readers are skipped most of the time.
 // Its last printed picture is kept for Recent (the scene probe needs every one of them, not one in several).
 // Returns false (and keeps nothing) when the window was dropped, replaced, unfrozen or overtaken by a newer ticket meanwhile.
 static bool Keep(IntPtr hwnd,Choice c,long ticket,Bitmap image){lock(Gate){Choice cur;if(c.Dropped||!Choices.TryGetValue(hwnd,out cur)||cur!=c||!c.Frozen||ticket<=c.Accepted)return false;if(c.Last==null||c.Last.Width!=image.Width||c.Last.Height!=image.Height){if(c.Last!=null)c.Last.Dispose();c.Last=new Bitmap(image.Width,image.Height,PixelFormat.Format32bppArgb);}
  using(var g=Graphics.FromImage(c.Last)){g.CompositingMode=System.Drawing.Drawing2D.CompositingMode.SourceCopy;g.DrawImage(image,0,0,image.Width,image.Height);}c.LastAt=DateTime.UtcNow;c.Accepted=ticket;return true;}}
 // Copies a frozen window's last print into image when it is at most KeptMs old (Picture).
 static bool Kept(Choice c,Bitmap image,DateTime now){
  lock(Gate){if(!c.Frozen||c.Last==null||(now-c.LastAt).TotalMilliseconds>KeptMs||c.Last.Width!=image.Width||c.Last.Height!=image.Height)return false;
   using(var g=Graphics.FromImage(image)){g.CompositingMode=System.Drawing.Drawing2D.CompositingMode.SourceCopy;g.DrawImage(c.Last,0,0,image.Width,image.Height);}return true;}
 }
 // Copies a frozen window's last printed picture into image when it is newer than after (then moved to its time) and at most
 // maxAgeMs old at now. #714 review: a print the caller did not take while it was paused is not the game's picture now; the
 // caller reads it as a picture of now, so an old one (the text window gone seconds ago, back since) would count as a change.
 public static bool Recent(IntPtr hwnd,Bitmap image,ref DateTime after,DateTime now,int maxAgeMs){
  lock(Gate){Choice c;if(!Choices.TryGetValue(hwnd,out c)||!c.Frozen||c.Last==null||c.LastAt<=after||(now-c.LastAt).TotalMilliseconds>maxAgeMs||c.Last.Width!=image.Width||c.Last.Height!=image.Height)return false;
   using(var g=Graphics.FromImage(image)){g.CompositingMode=System.Drawing.Drawing2D.CompositingMode.SourceCopy;g.DrawImage(c.Last,0,0,image.Width,image.Height);}after=c.LastAt;return true;}
 }
 // Translates Stale for BitBlt callers: true to deliver the picture; false with frozen=true to print instead; false with
 // frozen=false and Skipped=true when a newer ticket was accepted or a newer vote started (stale picture: never deliver or print).
 static bool AcceptBlt(Choice c,long ticket,int sig,DateTime now,Func<int,int,int> vote,out bool frozen){
  int s=Stale(c,ticket,sig,now,vote);frozen=s==1;if(s==0)return true;if(s==2)Skipped=true;return false;
 }
 // 0: this BitBlt picture (signature sig) is good to use and proves the window in the same lock. 1: frozen, must not be used.
 // 2: stale capture (a newer ticket was accepted, window dropped, or a newer vote started), skip without delivering or printing.
 static int Stale(Choice c,long ticket,int sig,DateTime now,Func<int,int,int> vote){
  int round,voteId;
  lock(Gate){
   if(c.Dropped||ticket<=c.Accepted)return 2;
   if(!c.HasSig||sig!=c.Sig){c.HasSig=true;c.Sig=sig;c.Round++;c.SigAt=now;c.Frozen=false;c.FrozenVotes=0;c.VoteAfter=DateTime.MinValue;c.Screen=null;Release(c);Prove(c,now);c.Accepted=ticket;return 0;}
   if(c.Frozen)return 1;
   if((now-c.SigAt).TotalMilliseconds<FreezeMs||now<c.VoteAfter){Prove(c,now);return 0;}
   c.VoteAfter=now.AddMilliseconds(FreezeVoteGapMs);round=c.Round;voteId=++c.VoteId;
  }
  int v=vote(round,voteId);
  lock(Gate){
   /* the vote belongs to its round and is the newest one: another reader saw a new picture or started a newer vote meanwhile, so leave that state intact */
   if(c.Dropped||c.Round!=round||c.VoteId!=voteId)return 2;
   if(c.Frozen)return 1;
   /* nothing moved Accepted since this read's ticket: a new round or a freeze changes Round or VoteId, a kept print needs Frozen */
   if(v>0){if(++c.FrozenVotes>=3){c.Frozen=true;c.Freezes++;c.Proven=false;c.Accepted=ticket;return 1;}}else if(v<0){c.FrozenVotes=0;c.VoteAfter=now.AddMilliseconds(FreezeIdleMs);}
   else c.VoteAfter=now.AddMilliseconds(FreezeUnsureMs);
   Prove(c,now);
  }
  return 0;
 }
 static void Prove(Choice c,DateTime at){c.Proven=true;c.Blind=false;c.Votes=0;if(at>c.ProvenAt)c.ProvenAt=at;}
 // Any change of the picture changes this (about 6000 sampled pixels).
 static int Signature(Bitmap image){
  int w=image.Width,h=image.Height;unchecked{int s=(int)2166136261;
   var d=image.LockBits(new Rectangle(0,0,w,h),ImageLockMode.ReadOnly,PixelFormat.Format32bppArgb);
   try{var row=new byte[w*4];for(int y=0;y<h;y+=Math.Max(1,h/64)){Marshal.Copy(IntPtr.Add(d.Scan0,y*d.Stride),row,0,w*4);for(int x=0;x<w;x+=Math.Max(1,w/96)){int i=x*4;s=(s^(row[i]|row[i+1]<<8|row[i+2]<<16))*16777619;}}}
   finally{image.UnlockBits(d);}
   return s;}
 }
 // A picture that stays the same while the screen differs becomes Frozen after three checks; a change clears it; a still
 // scene the screen agrees with is not checked again for FreezeIdleMs.
 public static bool FreezeSelfTest(){
  var c=new Choice{Proven=true};var t=new DateTime(2026,1,1);int asked=0;Func<int,int,int> differs=(_,__)=>{asked++;return 1;},agrees=(_,__)=>{asked++;return -1;};Func<Choice,long> tick=x=>++x.NextTicket;
  if(Stale(c,tick(c),1,t,differs)!=0||Stale(c,tick(c),1,t.AddMilliseconds(1000),differs)!=0||asked!=0)return false;
  if(Stale(c,tick(c),1,t.AddMilliseconds(3100),differs)!=0||Stale(c,tick(c),1,t.AddMilliseconds(3300),differs)!=0||asked!=1)return false;
  if(Stale(c,tick(c),1,t.AddMilliseconds(3700),differs)!=0||Stale(c,tick(c),1,t.AddMilliseconds(4300),differs)!=1||asked!=3)return false;
  if(Stale(c,tick(c),1,t.AddMilliseconds(4400),differs)!=1||asked!=3||c.Proven)return false;
  if(Stale(c,tick(c),2,t.AddMilliseconds(4500),differs)!=0||c.Frozen)return false;
  asked=0;var still=new Choice();Stale(still,tick(still),7,t,agrees);
  if(Stale(still,tick(still),7,t.AddMilliseconds(3100),agrees)!=0||asked!=1||Stale(still,tick(still),7,t.AddMilliseconds(7000),agrees)!=0||asked!=1)return false;
  if(Stale(still,tick(still),7,t.AddMilliseconds(8200),agrees)!=0||asked!=2||still.Frozen)return false;
  // a check that cannot tell waits FreezeUnsureMs
  asked=0;var unsure=new Choice();Func<int,int,int> zero=(_,__)=>{asked++;return 0;};Stale(unsure,tick(unsure),5,t,zero);Stale(unsure,tick(unsure),5,t.AddMilliseconds(3100),zero);
  if(Stale(unsure,tick(unsure),5,t.AddMilliseconds(3700),zero)!=0||asked!=1||Stale(unsure,tick(unsure),5,t.AddMilliseconds(5200),zero)!=0||asked!=2)return false;
  // out-of-order BitBlt: A takes ticket -> B takes ticket and delivers (advances round) -> A arrives late: skipped, B's baseline & round intact
  var ord=new Choice();Stale(ord,tick(ord),1,t,differs);
  long tA=tick(ord),tB=tick(ord);bool fB,fA;
  Skipped=false;if(!AcceptBlt(ord,tB,2,t.AddMilliseconds(100),differs,out fB)||fB||Skipped||ord.Sig!=2||ord.Round!=2||ord.Accepted!=tB)return false;
  Skipped=false;if(AcceptBlt(ord,tA,1,t.AddMilliseconds(200),differs,out fA)||fA||!Skipped||ord.Sig!=2||ord.Round!=2||ord.Accepted!=tB)return false;
  // in-order BitBlt: A delivers then B delivers, both accepted
  long t1=tick(ord);Skipped=false;if(!AcceptBlt(ord,t1,3,t.AddMilliseconds(300),differs,out fA)||fA||Skipped||ord.Sig!=3||ord.Accepted!=t1)return false;
  long t2=tick(ord);Skipped=false;if(!AcceptBlt(ord,t2,4,t.AddMilliseconds(400),differs,out fB)||fB||Skipped||ord.Sig!=4||ord.Accepted!=t2)return false;
  // a newer read of the same picture is delivered while A's freeze vote runs: readers that only confirm the picture do not
  // void each other, so A's vote counts and A's picture (the same one) is delivered too; ProvenAt does not move back
  var during=new Choice();Stale(during,tick(during),1,t,differs);long dStart=during.Accepted,dA=tick(during);
  Func<int,int,int> overtaken=(_,__)=>{if(Stale(during,tick(during),1,t.AddMilliseconds(3150),differs)!=0)return 0;return 1;};
  if(Stale(during,dA,1,t.AddMilliseconds(3100),overtaken)!=0||during.FrozenVotes!=1||during.Accepted!=dStart||during.ProvenAt!=t.AddMilliseconds(3150))return false;
  // many slow whole reads and a part read every frame on another thread: none of them voids the others (#714 review: the wait
  // marker's part read must not leave a saved picture without its picture)
  {var par=new Choice();var pk2=new IntPtr(-81);lock(Gate)Choices[pk2]=par;
   try{Stale(par,tick(par),1,t,differs);long slowRead=tick(par);
    for(int i=0;i<5;i++)if(!KeepPart(pk2,par,tick(par),false,t.AddMilliseconds(100+i)))return false;
    if(Stale(par,tick(par),1,t.AddMilliseconds(200),differs)!=0||Stale(par,slowRead,1,t.AddMilliseconds(210),differs)!=0)return false;
    // ...but once a new picture started a round, a read with an older ticket is skipped, whatever it carries
    long old=tick(par);if(Stale(par,tick(par),2,t.AddMilliseconds(300),differs)!=0||Stale(par,old,2,t.AddMilliseconds(310),differs)!=2||KeepPart(pk2,par,old,false,t.AddMilliseconds(320)))return false;}
   finally{lock(Gate)Choices.Remove(pk2);}}
  // a freeze changes what the window is known to show too: a read taken before it that comes back with another picture is
  // skipped, it does not start a round and unfreeze the window
  {var fz=new Choice();Stale(fz,tick(fz),1,t,differs);long beforeFreeze=tick(fz);
   foreach(int ms in new[]{3100,3700,4300})Stale(fz,tick(fz),1,t.AddMilliseconds(ms),differs);
   if(!fz.Frozen||Stale(fz,beforeFreeze,2,t.AddMilliseconds(4400),differs)!=2||!fz.Frozen||fz.Sig!=1)return false;}
  // a vote that comes back after another reader saw a new picture is stale (2): skipped, never delivered or printed
  var raced=new Choice();Stale(raced,tick(raced),3,t,differs);Func<int,int,int> late=(_,__)=>{Stale(raced,tick(raced),4,t.AddMilliseconds(3150),differs);return 1;};
  if(Stale(raced,tick(raced),3,t.AddMilliseconds(3100),late)!=2||raced.FrozenVotes!=0||raced.Sig!=4)return false;
  // ...and AcceptBlt translates that stale round into false + !frozen + Skipped=true for BitBlt callers (Into / BltOnly)
  var raced2=new Choice();Stale(raced2,tick(raced2),3,t,differs);Func<int,int,int> late2=(_,__)=>{Stale(raced2,tick(raced2),4,t.AddMilliseconds(3150),differs);return 1;};
  bool f;Skipped=false;if(AcceptBlt(raced2,tick(raced2),3,t.AddMilliseconds(3100),late2,out f)||f||!Skipped||raced2.Frozen)return false;
  // ...also when the old picture is back by then (A, B, A): the vote was about the first A; VoteScreen does not write into the new round
  var back=new Choice();Stale(back,tick(back),3,t,differs);Func<int,int,int> abA=(rA,vA)=>{Stale(back,tick(back),4,t.AddMilliseconds(3150),differs);Stale(back,tick(back),3,t.AddMilliseconds(3160),differs);return VoteScreen(back,rA,vA,new int[225],new int[225]);};
  if(Stale(back,tick(back),3,t.AddMilliseconds(3100),abA)!=2||back.FrozenVotes!=0||back.Screen!=null)return false;
  if(Stale(back,tick(back),3,t.AddMilliseconds(6200),differs)!=0||Stale(back,tick(back),3,t.AddMilliseconds(6800),differs)!=0||Stale(back,tick(back),3,t.AddMilliseconds(7400),differs)!=1)return false;
  // a vote so slow that a new round started and froze meanwhile: the window stays frozen and unproven, and the old read is skipped (2)
  var slow=new Choice();Stale(slow,tick(slow),3,t,differs);Func<int,int,int> hang=(_,__)=>{Stale(slow,tick(slow),4,t.AddMilliseconds(3150),differs);foreach(int ms in new[]{6200,6800,7400})Stale(slow,tick(slow),4,t.AddMilliseconds(ms),differs);return 1;};
  if(Stale(slow,tick(slow),3,t.AddMilliseconds(3100),hang)!=2||!slow.Frozen||slow.Proven)return false;
  // two concurrent votes in the same round: once a newer vote runs (freezing or not), the slower vote is skipped and cannot overwrite state
  var same=new Choice();Stale(same,tick(same),3,t,differs);Stale(same,tick(same),3,t.AddMilliseconds(3100),differs);Stale(same,tick(same),3,t.AddMilliseconds(3700),differs);
  Func<int,int,int> concurrentFreeze=(_,__)=>{if(Stale(same,tick(same),3,t.AddMilliseconds(4900),differs)!=1)return 1;return -1;};
  if(Stale(same,tick(same),3,t.AddMilliseconds(4300),concurrentFreeze)!=2||!same.Frozen||same.Proven||same.FrozenVotes!=3)return false;
  // the same picture again before it is checked: proven at its own time
  var again=new Choice();Stale(again,tick(again),1,t,differs);Stale(again,tick(again),1,t.AddMilliseconds(1000),differs);if(again.ProvenAt!=t.AddMilliseconds(1000))return false;
  // +1, +1, -1, +1 is not frozen: a still check starts the count again
  var mixed=new Choice();Stale(mixed,tick(mixed),9,t,differs);int[] seq={1,1,-1,1};int at9=3100;bool any=false;
  foreach(var s in seq){int r=s;any|=Stale(mixed,tick(mixed),9,t.AddMilliseconds(at9),(_,__)=>r)!=0;at9+=s<0?5100:600;}
  if(any||mixed.Frozen||mixed.FrozenVotes!=1)return false;
  // a check that does not freeze the window proves the picture it was about
  mixed.Proven=false;if(Stale(mixed,tick(mixed),9,t.AddMilliseconds(at9),differs)!=0||!mixed.Proven)return false;
  // a new picture starts a new round: the screen of the last check, the kept print and the freeze are dropped, and it is proven
  var fresh=new Choice{Screen=new int[225],Frozen=true,Last=new Bitmap(4,4)};fresh.HasSig=true;fresh.Sig=1;
  if(Stale(fresh,tick(fresh),2,t,differs)!=0||fresh.Screen!=null||fresh.Last!=null||fresh.Frozen||!fresh.Proven)return false;
  // left-out points (MeguLit's windows) do not count; covering most of them gives no vote; a moved screen is +1, a same one -1
  int[] a=new int[225],b=new int[225];for(int i=0;i<225;i++){a[i]=0x101010;b[i]=0xF0F0F0;}
  if(Judge(a,(int[])a.Clone(),null)!=-1||Judge(a,b,null)!=1)return false;
  // A's FreezeVote in flight -> B advances round and stores valid screen samples -> A returns -> B's baseline stays intact and B's next sample votes +1 to freeze
  int[] s1=(int[])a.Clone(),s2=(int[])a.Clone(),s3=(int[])a.Clone(),s4=(int[])a.Clone();
  for(int i=0;i<90;i++){s1[i]=0xF0F0F0;s3[i]=0xF0F0F0;s2[90+i]=0xF0F0F0;s4[90+i]=0xF0F0F0;}
  var sc=new Choice();Stale(sc,tick(sc),1,t,differs);
  Func<int,int,int> lateScreen=(rA,vA)=>{
   Stale(sc,tick(sc),2,t.AddMilliseconds(3150),zero);
   Stale(sc,tick(sc),2,t.AddMilliseconds(6200),(rB,vB)=>VoteScreen(sc,rB,vB,s1,a));
   Stale(sc,tick(sc),2,t.AddMilliseconds(8300),(rB,vB)=>VoteScreen(sc,rB,vB,s2,a));
   Stale(sc,tick(sc),2,t.AddMilliseconds(8900),(rB,vB)=>VoteScreen(sc,rB,vB,s3,a));
   return VoteScreen(sc,rA,vA,b,a);
  };
  if(Stale(sc,tick(sc),1,t.AddMilliseconds(3100),lateScreen)!=2||sc.Screen!=s3||sc.FrozenVotes!=2)return false;
  if(Stale(sc,tick(sc),2,t.AddMilliseconds(9500),(rB,vB)=>VoteScreen(sc,rB,vB,s4,a))!=1||!sc.Frozen)return false;
  // VoteScreen refuses to overwrite c.Screen when the window is already frozen
  if(VoteScreen(sc,sc.Round,sc.VoteId,b,a)!=0||sc.Screen!=s4)return false;
  // two overlapping votes in the same unfrozen round: the older voteId cannot overwrite the newer vote's Screen, FrozenVotes or VoteAfter
  var ov=new Choice();Stale(ov,tick(ov),1,t,differs);Stale(ov,tick(ov),1,t.AddMilliseconds(3100),differs);
  Func<int,int,int> overlap=(rA,vA)=>{
   Stale(ov,tick(ov),1,t.AddMilliseconds(4300),(rB,vB)=>VoteScreen(ov,rB,vB,a,a));
   return VoteScreen(ov,rA,vA,b,a);
  };
  if(Stale(ov,tick(ov),1,t.AddMilliseconds(3700),overlap)!=2||ov.Screen!=a||ov.FrozenVotes!=0||ov.VoteAfter!=t.AddMilliseconds(4300+FreezeIdleMs))return false;
  var half=(int[])b.Clone();for(int i=0;i<120;i++)half[i]=-1;if(Judge(half,a,null)!=0)return false;
  // a word card closed since the last check: where it was is not counted as the screen moving
  var cardOver=(int[])a.Clone();for(int i=0;i<100;i++)cardOver[i]=-1;if(Judge((int[])a.Clone(),a,cardOver)!=-1)return false;
  // the screen shows exactly the picture BitBlt gives: a still scene, even if the screen moved since the last check
  if(Judge((int[])a.Clone(),a,b)!=-1)return false;
  // Part: frozen and its print not due is skipped, due is a whole read, proven and not frozen is the part only
  var now=new DateTime(2026,1,1,0,0,10);
  if(PartRoute(new Choice{Proven=true,Frozen=true,Printed=now.AddMilliseconds(-500)},now)!=1||PartRoute(new Choice{Frozen=true,Printed=now.AddMilliseconds(-2500)},now)!=2)return false;
  if(PartRoute(new Choice{Proven=true},now)!=0||PartRoute(new Choice{Proven=true,Blind=true},now)!=2||PartRoute(new Choice(),now)!=2)return false;
  // KeepPart rejects a partial BitBlt overtaken by a newer ticket, frozen, marked blind, or dropped/replaced before delivery
  var pk=new IntPtr(-79);var pc=new Choice();lock(Gate)Choices[pk]=pc;
  try{Stale(pc,tick(pc),1,t,differs);
   // in-order Part: A then B both accepted; blank does not update ProvenAt
   long p1=tick(pc);if(!KeepPart(pk,pc,p1,false,t.AddMilliseconds(200))||pc.ProvenAt!=t.AddMilliseconds(200))return false;
   long p2=tick(pc);if(!KeepPart(pk,pc,p2,true,t.AddMilliseconds(250))||pc.ProvenAt!=t.AddMilliseconds(200))return false;
   // two parts of the same picture out of order: both delivered, ProvenAt never moves back
   long pA=tick(pc),pB=tick(pc);
   if(!KeepPart(pk,pc,pB,false,t.AddMilliseconds(270))||pc.ProvenAt!=t.AddMilliseconds(270))return false;
   if(!KeepPart(pk,pc,pA,false,t.AddMilliseconds(260))||pc.ProvenAt!=t.AddMilliseconds(270))return false;
   pc.Blind=true;if(KeepPart(pk,pc,tick(pc),false,t.AddMilliseconds(290)))return false;pc.Blind=false;
   long pBeforeNew=tick(pc);Stale(pc,tick(pc),2,t.AddMilliseconds(300),differs);
   if(KeepPart(pk,pc,pBeforeNew,false,t.AddMilliseconds(400))||pc.ProvenAt!=t.AddMilliseconds(300))return false;
   long pBeforeFreeze=tick(pc);foreach(int ms in new[]{3400,4000,4600})Stale(pc,tick(pc),2,t.AddMilliseconds(ms),differs);
   if(!pc.Frozen||KeepPart(pk,pc,pBeforeFreeze,false,t.AddMilliseconds(4700)))return false;
   Stale(pc,tick(pc),3,t.AddMilliseconds(4800),differs);long p3=tick(pc);
   var pc2=new Choice{Proven=true};lock(Gate)Choices[pk]=pc2;
   if(KeepPart(pk,pc,p3,false,t.AddMilliseconds(4900)))return false;
   lock(Gate)Drop();if(KeepPart(pk,pc2,tick(pc2),false,t.AddMilliseconds(5000)))return false;}
  finally{lock(Gate){Choices.Remove(pk);Release(pc);}}
  // BltOnly's blank picture: a read taken before the round that proved the window is skipped, a later one delivered (and moves
  // nothing); a window BitBlt has not shown or a frozen one gets nothing
  var bk=new IntPtr(-80);var bc=new Choice();lock(Gate)Choices[bk]=bc;
  try{long bA=tick(bc);if(KeepBlank(bk,bc,tick(bc)))return false;Stale(bc,tick(bc),1,t,differs);long bRound=bc.Accepted;
   long bB=tick(bc);if(!KeepBlank(bk,bc,bB)||bc.Accepted!=bRound||KeepBlank(bk,bc,bA))return false;
   bc.Frozen=true;if(KeepBlank(bk,bc,tick(bc)))return false;}
  finally{lock(Gate)Choices.Remove(bk);}
  // ...and Part itself leaves such a window alone (a whole read would take a new picture of it: its signature and freeze change).
  // The desktop window stands in for the game: it can be read, and only its pixels are read.
  var desk=GetDesktopWindow();var held=new Choice{Frozen=true,Printed=DateTime.UtcNow};lock(Gate)Choices[desk]=held;
  try{using(var small=new Bitmap(16,16,PixelFormat.Format32bppArgb)){Skipped=false;
   if(Part(desk,small,new Rectangle(0,0,16,16),64,64,2)||!Skipped||!held.Frozen||held.HasSig)return false;}}
  finally{lock(Gate){Choices.Remove(desk);Release(held);}}
  // a frozen window that printed blank is skipped: never a black picture, and after a print never the screen; a blind one
  // keeps the old rules
  if(AfterPrint(true,false,true,false)!=0||AfterPrint(true,false,true,true)!=0||AfterPrint(true,true,true,false)!=1)return false;
  if(AfterPrint(true,false,false,false)!=2||AfterPrint(false,false,false,true)!=3)return false;
  // Recent gives each print once, and nothing for a window that is not frozen; Picture takes a print at most KeptMs old
  var key=new IntPtr(-77);var k=new Choice{Frozen=true};lock(Gate)Choices[key]=k;
  try{using(var p=new Bitmap(8,8,PixelFormat.Format32bppArgb))using(var q=new Bitmap(8,8,PixelFormat.Format32bppArgb)){Keep(key,k,tick(k),p);DateTime seen=DateTime.MinValue;
   // #714 review: a print not taken while the caller was paused is too old once it is back (and its own print failed): nothing,
   // and it stays unread; within the age it is given once
   if(Recent(key,q,ref seen,k.LastAt.AddMilliseconds(1001),1000)||seen!=DateTime.MinValue)return false;
   if(!Recent(key,q,ref seen,k.LastAt.AddMilliseconds(1000),1000)||seen!=k.LastAt||Recent(key,q,ref seen,k.LastAt,1000))return false;
   k.Frozen=false;seen=DateTime.MinValue;if(Recent(key,q,ref seen,k.LastAt,1000)||Kept(k,q,k.LastAt))return false;k.Frozen=true;
   if(!Kept(k,q,k.LastAt.AddMilliseconds(KeptMs))||Kept(k,q,k.LastAt.AddMilliseconds(KeptMs+1)))return false;
   // Drop leaves no disposed print behind, and a Keep still running for a dropped window keeps nothing
   lock(Gate)Drop();if(k.Last!=null)return false;Keep(key,k,tick(k),p);if(k.Last!=null)return false;}}
  finally{lock(Gate){Choices.Remove(key);Release(k);}}
  // a print started during frozen round A that finishes after Stale saw B (newer ticket accepted) is skipped and never enters B's cache
  var lateKey=new IntPtr(-78);var lk=new Choice();lock(Gate)Choices[lateKey]=lk;
  try{using(var p=new Bitmap(8,8,PixelFormat.Format32bppArgb))using(var q=new Bitmap(8,8,PixelFormat.Format32bppArgb)){
   Stale(lk,tick(lk),1,t,differs);foreach(int ms in new[]{3100,3700,4300})Stale(lk,tick(lk),1,t.AddMilliseconds(ms),differs);
   if(!lk.Frozen)return false;long ptA=tick(lk);
   if(Stale(lk,tick(lk),2,t.AddMilliseconds(4500),differs)!=0||lk.Frozen)return false;
   Skipped=false;if(DeliverPrint(lateKey,lk,ptA,p,true,true,true,false)||!Skipped||lk.Last!=null)return false;
   foreach(int ms in new[]{7600,8200,8800})Stale(lk,tick(lk),2,t.AddMilliseconds(ms),differs);
   if(!lk.Frozen)return false;
   DateTime seen=DateTime.MinValue;if(Recent(lateKey,q,ref seen,DateTime.UtcNow,int.MaxValue)||Kept(lk,q,DateTime.UtcNow))return false;
   // even if A's print arrives after B is already frozen again, ptA is overtaken by B's accepted tickets
   Skipped=false;if(DeliverPrint(lateKey,lk,ptA,p,true,true,true,false)||!Skipped)return false;
   seen=DateTime.MinValue;if(lk.Last!=null||Recent(lateKey,q,ref seen,DateTime.UtcNow,int.MaxValue)||Kept(lk,q,DateTime.UtcNow))return false;
   // out-of-order PrintWindow in the same frozen round: B delivers first, older A is skipped without overwriting Last
   long fptA=tick(lk),fptB=tick(lk);
   Skipped=false;if(!DeliverPrint(lateKey,lk,fptB,p,true,true,true,false)||Skipped||lk.Last==null||lk.Accepted!=fptB)return false;
   Skipped=false;if(DeliverPrint(lateKey,lk,fptA,p,true,true,true,false)||!Skipped||lk.Accepted!=fptB)return false;
   // in-order PrintWindow: newer ticket after fptB is delivered
   long fptC=tick(lk);Skipped=false;if(!DeliverPrint(lateKey,lk,fptC,p,true,true,true,false)||Skipped||lk.Accepted!=fptC)return false;
   // an unfrozen window skips delivery and keeps nothing even with a fresh ticket
   if(Stale(lk,tick(lk),3,t.AddMilliseconds(9000),differs)!=0||lk.Frozen)return false;
   Skipped=false;if(DeliverPrint(lateKey,lk,tick(lk),p,true,true,true,false)||!Skipped||lk.Last!=null)return false;
   // non-frozen (blind) PrintWindow: a print started before a new round is skipped, one started after it is delivered
   long bptA=tick(lk);if(Stale(lk,tick(lk),4,t.AddMilliseconds(9100),differs)!=0)return false;long bptB=tick(lk);
   Skipped=false;if(!DeliverPrint(lateKey,lk,bptB,p,true,true,false,false)||Skipped)return false;
   Skipped=false;if(DeliverPrint(lateKey,lk,bptA,p,true,true,false,false)||!Skipped)return false;
   // a dropped or replaced window skips delivery and keeps nothing
   foreach(int ms in new[]{12100,12700,13300})Stale(lk,tick(lk),4,t.AddMilliseconds(ms),differs);
   if(!lk.Frozen)return false;
   var newer=new Choice{Frozen=true};lock(Gate)Choices[lateKey]=newer;
   Skipped=false;if(DeliverPrint(lateKey,lk,tick(lk),p,true,true,true,false)||!Skipped||lk.Last!=null||newer.Last!=null)return false;
   lock(Gate)Drop();
   Skipped=false;if(DeliverPrint(lateKey,lk,tick(lk),p,true,true,true,false)||!Skipped||lk.Last!=null)return false;
   Skipped=false;if(DeliverPrint(lateKey,lk,tick(lk),p,true,true,false,false)||!Skipped)return false;}}
  finally{lock(Gate){Choices.Remove(lateKey);Release(lk);}}
  // frozen, then BitBlt keeps failing or comes back blank (Stale never runs): the print turn is still taken once it is due, the
  // print is kept and delivered; not before PrintGapMs, not for an overtaken read, and a blind window prints as blind
  var fk=new IntPtr(-82);var fc=new Choice();lock(Gate)Choices[fk]=fc;
  try{using(var p=new Bitmap(8,8,PixelFormat.Format32bppArgb)){
   Stale(fc,tick(fc),1,t,differs);long early=tick(fc);foreach(int ms in new[]{3100,3700,4300})Stale(fc,tick(fc),1,t.AddMilliseconds(ms),differs);
   if(!fc.Frozen)return false;bool pf;long pt;DateTime now0=DateTime.UtcNow;
   if(PrintTurn(fk,fc,early,now0,out pf,out pt))return false;
   if(!PrintTurn(fk,fc,tick(fc),now0,out pf,out pt)||!pf)return false;
   Skipped=false;if(!DeliverPrint(fk,fc,pt,p,true,true,pf,false)||Skipped||fc.Last==null)return false;
   if(PrintTurn(fk,fc,tick(fc),now0.AddMilliseconds(PrintGapMs-1),out pf,out pt))return false;
   if(!PrintTurn(fk,fc,tick(fc),now0.AddMilliseconds(PrintGapMs),out pf,out pt)||!pf)return false;
   var bl=new Choice{Blind=true};lock(Gate)Choices[fk]=bl;if(!PrintTurn(fk,bl,tick(bl),now0,out pf,out pt)||pf)return false;
   // a picture that is needed and was refused comes before the readers that ask all the time, for as long as it asks
   Asking=true;try{if(PrintTurn(fk,bl,tick(bl),now0.AddMilliseconds(PrintGapMs-100),out pf,out pt))return false;}finally{Asking=false;}
   if(PrintTurn(fk,bl,tick(bl),now0.AddMilliseconds(PrintGapMs+50),out pf,out pt))return false;
   Asking=true;try{if(!PrintTurn(fk,bl,tick(bl),now0.AddMilliseconds(PrintGapMs+200),out pf,out pt))return false;}finally{Asking=false;}
   if(!PrintTurn(fk,bl,tick(bl),now0.AddMilliseconds(2*PrintGapMs+1000),out pf,out pt))return false;}}
  finally{lock(Gate){Choices.Remove(fk);Release(fc);}}
  return true;
 }
 // A picture with almost no variation (all black or one colour) means BitBlt cannot see this window's content.
 static bool Blank(Bitmap image){
  int w=image.Width,h=image.Height;if(w<4||h<4)return true;int lo=255,hi=0;
  var d=image.LockBits(new Rectangle(0,0,w,h),ImageLockMode.ReadOnly,PixelFormat.Format32bppArgb);
  try{var row=new byte[w*4];for(int y=h/16;y<h;y+=Math.Max(1,h/16)){Marshal.Copy(IntPtr.Add(d.Scan0,y*d.Stride),row,0,w*4);for(int x=w/16;x<w;x+=Math.Max(1,w/16)){int i=x*4,l=(row[i]+row[i+1]+row[i+2])/3;if(l<lo)lo=l;if(l>hi)hi=l;}}}
  finally{image.UnlockBits(d);}
  return hi-lo<6;
 }
}
/* One Windows.Graphics.Capture session of the helper (--session, native/wgcshot) for many pictures of one window: the style probe's requests of
   one game, and a layout calibration. Dispose ends the helper; it also ends with this process (its input closes). */
internal sealed class WgcFrames : IDisposable {
 readonly string helper;
 Process process;
 BinaryReader input;
 BinaryWriter output;
 IntPtr window;
 int pid;
 string started;
 long line=-1,cutoff;
 byte[] pixels;
 /* borderless: no picture is taken where Windows would draw its yellow border for it. The helper says so once (bordered), and is not asked again */
 readonly bool borderless;bool bordered;
 public WgcFrames(string helper,bool borderless=false){this.helper=helper;this.borderless=borderless;}
 public static long ObservedAt(double ageMs){
  long now=(long)((decimal)Stopwatch.GetTimestamp()*TimeSpan.TicksPerSecond/Stopwatch.Frequency);
  return (long)Math.Max(1,now-ageMs*TimeSpan.TicksPerMillisecond);
 }
 public bool Read(IntPtr target,int targetPid,string targetStarted,long generation,long observedAt,Bitmap frame){
  if(bordered)return false;
  if(process!=null&&(process.HasExited||window!=target||pid!=targetPid||started!=targetStarted))Dispose();
  if(process==null){
   if(!File.Exists(helper))return false;
   var start=new ProcessStartInfo(helper,"--session --hwnd "+target.ToInt64()+" --pid "+targetPid+" --timeout-ms 1800"+(borderless?" --borderless":"")){
    UseShellExecute=false,CreateNoWindow=true,RedirectStandardInput=true,RedirectStandardOutput=true};
   process=Process.Start(start);
   input=new BinaryReader(process.StandardOutput.BaseStream);output=new BinaryWriter(process.StandardInput.BaseStream);
   window=target;pid=targetPid;started=targetStarted;
  }
  if(generation!=line){
   // Only an elapsed duration crosses the JS/native boundary. Both the cutoff and WGC frame stamps use system QPC.
   cutoff=observedAt;
   line=generation;
  }
  var child=process;int waiting=1;
  using(var watchdog=new Timer(delegate{
   if(Interlocked.Exchange(ref waiting,0)!=0)try{child.Kill();}catch(InvalidOperationException){}catch(System.ComponentModel.Win32Exception){}
  },null,4500,Timeout.Infinite)){
   try{
    output.Write(cutoff);output.Write(frame.Width);output.Write(frame.Height);output.Flush();
    long stamp=input.ReadInt64();int width=input.ReadInt32(),height=input.ReadInt32();
    if(stamp==0&&width==0&&height==0)return false;
    if(stamp==-1){bordered=true;Dispose();return false;}
    if(stamp<cutoff||width!=frame.Width||height!=frame.Height)throw new IOException("unexpected WGC frame");
    int length=checked(width*height*4);
    if(pixels==null||pixels.Length!=length)pixels=new byte[length];
    for(int offset=0;offset<length;){
     int count=input.Read(pixels,offset,length-offset);
     if(count==0)throw new EndOfStreamException();
     offset+=count;
    }
    var data=frame.LockBits(new Rectangle(0,0,width,height),ImageLockMode.WriteOnly,PixelFormat.Format32bppRgb);
    try{
     if(data.Stride==width*4)Marshal.Copy(pixels,0,data.Scan0,length);
     else for(int y=0;y<height;y++)Marshal.Copy(pixels,y*width*4,IntPtr.Add(data.Scan0,y*data.Stride),width*4);
    }finally{frame.UnlockBits(data);}
    return true;
   }catch(IOException){Dispose();return false;}
   finally{Interlocked.Exchange(ref waiting,0);}
  }
 }
 public void Dispose(){
  var child=process;process=null;line=-1;pixels=null;
  if(child==null)return;
  try{
   try{if(output!=null)output.Close();}catch(IOException){}
   if(!child.WaitForExit(500)){try{child.Kill();child.WaitForExit(500);}catch(InvalidOperationException){}}
  }finally{if(input!=null)input.Close();child.Dispose();input=null;output=null;}
 }
}
