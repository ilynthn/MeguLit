// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Threading;

// TextPresence: ported from GameSentenceMiner (https://github.com/bpwhelan/GameSentenceMiner, GPL-3.0),
// native/gsm-overlay/src/presence.rs (Signature, tolerant_f1, Presence::new / observe / invalidate). Its own words: visual checks are
// cheap and conservative; a visual miss asks for a local text detection to confirm, it never removes text on its own.
//  - each line of the game's text keeps a signature of its strokes: the line's box (1 px larger) in grey, at most 640 x 256, minus a
//    2 px Gaussian blur of itself; the brightest and darkest 12 % of that detail (at least 10 levels) are its bright and dark strokes;
//  - a picture is compared line by line with a 1 px tolerant F1 of those strokes (bright or dark, whichever matches better), and the
//    LOWEST line counts: moving scenery between the lines or a HUD that stays must not hide a dialogue that went away;
//  - 0.65 or more is the text still there; two misses in a row ask for a confirmation; once the text was taken for gone, the
//    same signature matching again brings it back.
// What GSM does with a confirmation (match the old lines in a fresh OCR, relocate or invalidate) is CoverTextWatch below, with
// MeguLit's own detectors in place of GSM's OCR.
public sealed class TextPresence {
 public enum Decision { Unchanged, Confirm, Restore }
 public const double Present=.65;
 sealed class Signature {
  public int W,H;public bool[] Bright,Dark;
  public static Signature Of(byte[] grey,int stride,Rectangle r){
   int w=r.Width,h=r.Height;double scale=Math.Min(1,Math.Min(640.0/w,256.0/h));
   int sw=scale<1?Math.Max(3,(int)Math.Round(w*scale)):w,sh=scale<1?Math.Max(3,(int)Math.Round(h*scale)):h;
   var g=new byte[sw*sh];
   if(sw==w&&sh==h){for(int y=0;y<h;y++)Buffer.BlockCopy(grey,(r.Top+y)*stride+r.Left,g,y*w,w);}
   else for(int y=0;y<sh;y++){int y0=r.Top+y*h/sh,y1=Math.Max(y0+1,r.Top+(y+1)*h/sh);
    for(int x=0;x<sw;x++){int x0=r.Left+x*w/sw,x1=Math.Max(x0+1,r.Left+(x+1)*w/sw);long s=0;
     for(int yy=y0;yy<y1;yy++)for(int xx=x0;xx<x1;xx++)s+=grey[yy*stride+xx];g[y*sw+x]=(byte)((s+(y1-y0)*(x1-x0)/2)/((y1-y0)*(x1-x0)));}}
   var smooth=Blur(g,sw,sh,2);var detail=new short[g.Length];var histogram=new int[256];
   for(int i=0;i<g.Length;i++){detail[i]=(short)(g[i]-smooth[i]);histogram[Math.Abs(detail[i])]++;}
   /* the contrast at 88 % of the sorted list (GSM: select_nth_unstable), counted in a histogram */
   int index=g.Length*88/100,level=0;for(int seen=histogram[0];seen<=index;seen+=histogram[++level]){}
   int threshold=Math.Max(10,level);
   var s0=new Signature{W=sw,H=sh,Bright=new bool[g.Length],Dark=new bool[g.Length]};
   for(int i=0;i<g.Length;i++){s0.Bright[i]=detail[i]>=threshold;s0.Dark[i]=detail[i]<=-threshold;}
   return s0;
  }
  public bool Useful(){int b=0,d=0;for(int i=0;i<Bright.Length;i++){if(Bright[i])b++;if(Dark[i])d++;}return Math.Max(b,d)>=4;}
  public double Similarity(Signature other){if(W!=other.W||H!=other.H)return 0;return Math.Max(TolerantF1(Bright,other.Bright,W,H),TolerantF1(Dark,other.Dark,W,H));}
 }
 // Gaussian blur, sigma pixels, edges clamped, rounded back to bytes (image::imageops::blur); integer weights summing to 1 << 12
 static byte[] Blur(byte[] src,int w,int h,double sigma){
  int radius=(int)Math.Ceiling(sigma*3);var real=new double[radius*2+1];double sum=0;
  for(int i=-radius;i<=radius;i++){real[i+radius]=Math.Exp(-i*i/(2*sigma*sigma));sum+=real[i+radius];}
  var k=new int[real.Length];int total=0;for(int i=0;i<k.Length;i++){k[i]=(int)Math.Round(real[i]/sum*4096);total+=k[i];}k[radius]+=4096-total;
  var tmp=new int[w*h];var dst=new byte[w*h];
  for(int y=0;y<h;y++){int row=y*w;for(int x=0;x<w;x++){int v=0;
   if(x>=radius&&x<w-radius){int at=row+x-radius;for(int i=0;i<k.Length;i++)v+=k[i]*src[at+i];}
   else for(int i=-radius;i<=radius;i++)v+=k[i+radius]*src[row+Math.Min(w-1,Math.Max(0,x+i))];
   tmp[row+x]=v;}}
  for(int y=0;y<h;y++)for(int x=0;x<w;x++){long v=0;for(int i=-radius;i<=radius;i++)v+=(long)k[i+radius]*tmp[Math.Min(h-1,Math.Max(0,y+i))*w+x];dst[y*w+x]=(byte)Math.Min(255,(v+(1<<23))>>24);}
  return dst;
 }
 static bool Near(bool[] mask,int index,int w,int h){
  int x=index%w,y=index/w;
  for(int row=Math.Max(0,y-1);row<=Math.Min(h-1,y+1);row++)for(int col=Math.Max(0,x-1);col<=Math.Min(w-1,x+1);col++)if(mask[row*w+col])return true;
  return false;
 }
 static double TolerantF1(bool[] reference,bool[] current,int w,int h){
  int a=0,b=0;for(int i=0;i<reference.Length;i++){if(reference[i])a++;if(current[i])b++;}
  if(a==0||b==0)return 0;
  int hitA=0,hitB=0;for(int i=0;i<reference.Length;i++){if(reference[i]&&Near(current,i,w,h))hitA++;if(current[i]&&Near(reference,i,w,h))hitB++;}
  double recall=hitA/(double)a,precision=hitB/(double)b;
  return recall+precision==0?0:2*recall*precision/(recall+precision);
 }
 // grey levels of a picture (77 R + 150 G + 29 B, as GSM); of area only (inside the picture), area.Width x area.Height
 public static byte[] Grey(Bitmap image){return Grey(image,new Rectangle(0,0,image.Width,image.Height));}
 public static byte[] Grey(Bitmap image,Rectangle area){
  var grey=new byte[area.Width*area.Height];
  var data=image.LockBits(area,ImageLockMode.ReadOnly,PixelFormat.Format32bppArgb);
  try{var row=new byte[area.Width*4];for(int y=0;y<area.Height;y++){Marshal.Copy(IntPtr.Add(data.Scan0,y*data.Stride),row,0,row.Length);
    int at=y*area.Width;for(int x=0;x<area.Width;x++){int i=x*4;grey[at+x]=(byte)((77*row[i+2]+150*row[i+1]+29*row[i]+128)>>8);}}}
  finally{image.UnlockBits(data);}
  return grey;
 }

 public readonly List<Rectangle> Lines;
 readonly Size size;
 readonly List<KeyValuePair<Rectangle,Signature>> signatures;
 int misses;
 bool invalidated;
 public bool Invalidated { get { return invalidated; } }
 // the lowest line's similarity at the last observation (the reader log)
 public double Score { get; private set; }
 TextPresence(List<Rectangle> lines,Size size,List<KeyValuePair<Rectangle,Signature>> signatures){Lines=lines;this.size=size;this.signatures=signatures;Score=1;}
 // Null when no line has strokes enough to follow.
 public static TextPresence Create(Bitmap image,List<Rectangle> lines){return Create(Grey(image),image.Size,lines);}
 public static TextPresence Create(byte[] grey,Size size,List<Rectangle> lines){
  var bounds=new Rectangle(0,0,size.Width,size.Height);var signatures=new List<KeyValuePair<Rectangle,Signature>>();
  foreach(var l in lines){var r=Rectangle.Intersect(bounds,Rectangle.Inflate(l,1,1));if(r.Width<3||r.Height<3)continue;
   var s=Signature.Of(grey,size.Width,r);if(s.Useful())signatures.Add(new KeyValuePair<Rectangle,Signature>(r,s));}
  return signatures.Count==0?null:new TextPresence(new List<Rectangle>(lines),size,signatures);
 }
 public Decision Observe(Bitmap image){return Observe(Grey(image),image.Size);}
 public Decision Observe(byte[] grey,Size size){return Observe(grey,size,2);}
 // misses: how many misses in a row ask for the confirmation (cover mode in place: one, see CoverTextWatch.Quick)
 public Decision Observe(byte[] grey,Size size,int misses){
  if(size!=this.size)return Decision.Confirm;
  double score=1;foreach(var s in signatures)score=Math.Min(score,s.Value.Similarity(Signature.Of(grey,size.Width,s.Key)));
  Score=score;
  if(score>=Present){misses=0;if(invalidated){invalidated=false;return Decision.Restore;}return Decision.Unchanged;}
  if(invalidated)return Decision.Unchanged;
  this.misses=Math.Min(255,this.misses+1);
  return this.misses>=misses?Decision.Confirm:Decision.Unchanged;
 }
 public void Invalidate(){invalidated=true;misses=0;}
}

// 2026-12-18 cover mode (owner: does the frame stay over a CG, or after the player hides the game's dialogue box? 像游戏原框 shows a
// picture of the empty box taken earlier, so it would draw a box the game no longer shows). The frame is there only while the
// game's own text under it is: the bridge follows the shown line's text on the game's picture (GameCapture: the game's window
// without MeguLit's layers) with TextPresence, as GSM's last-sent monitoring does:
//  - armed for each line once it has been up ArmMs (a typewriter has drawn some of it): the line's rows the bridge already read for
//    the frame (GameTextMask cover read), else one detection on the frame's area;
//  - checked every IntervalMs (GSM's PRESENCE_POLL_INTERVAL is 500 ms; 250 here since cover mode in place, 2026-12-18: its patch is
//    a picture of this moment's box, which must not outstay the game's text by a second), on the scene probe's frame when it takes one, else on a capture of
//    the frame's area only (GameCapture.Part). A check turns the frame's area grey and compares the rows' strokes: 2.5-7 ms on
//    Fate/stay night's 748 x 487 page, 3 ms on a 960 x 160 box with three rows; the capture of that box 1.8 ms (2026-12-18, one
//    desktop core), so about 2 % of a core while a line is up under the frame. It is not a scan for text: the detection (70-88
//    ms with the model on the GPU, about 80 ms with Windows OCR) runs only after two misses in a row, and once per line to arm
//    when the cover read gave no rows;
//  - the detection on the frame's area (Detect: the text detection model when the bridge finds the box, else Windows OCR) still
//    seeing the old rows (SameRow, half of them or more) is the text moved or grown (a typewriter, a shaking screen): the rows are
//    taken again, nothing hides. No text on them is the text gone: false (the frame and line go). The detection failing decides nothing;
//  - gone, the same rows matching again is the text back: true. A new line starts over, and the reader shows it anyway.
// Nothing is read while cover mode is off (no area) or before a line is up; a line without text to follow is given up after
// three tries, so a line costs at most a few detections.
// The player's commands (a line, cover off) come on the bridge's thread and only mark the change; the observation thread that
// reads the pictures takes it in at its next check, and a decision made on a line that has since changed is dropped.
public sealed class CoverTextWatch {
 public const int IntervalMs=250, QuickMs=120, ArmMs=600, ArmTries=3;
 // 2026-12-18 live test (euphoria, right click hide): in place, the frame is a picture of this line's box with our text on it; two
 // misses 250 ms apart plus the detection left that picture on the empty scene for about 0.4 s, a black bar. In place the check
 // runs every QuickMs and one miss asks for the detection (still the detection, never the miss alone, that hides). A white flash
 // over the whole picture then takes the frame for one check, as it takes the game's box. Set by the bridge's thread (coverPlate).
 public volatile bool Quick;
 // the lines of the game's text on a picture of the frame's area (its pixels); null or a throw: it cannot be read now
 public Func<Bitmap,List<Rectangle>> Detect;
 // set by the bridge's thread
 int generation;long lineTicks,nextTicks;volatile bool hidden;
 // the observation thread's own
 int applied=-1,quiet=-1,tries;TextPresence presence;Rectangle area;Size client;
 public string Reason="";
 // milliseconds of the last check and of the last detection (the reader log)
 public double CheckMs, DetectMs;
 public bool Hidden { get { return hidden; } }
 public void Reset(){Interlocked.Exchange(ref lineTicks,0);hidden=false;Interlocked.Increment(ref generation);}
 // a new line: followed from ArmMs on
 public void Line(DateTime now){Interlocked.Exchange(ref lineTicks,now.Ticks);hidden=false;Interlocked.Increment(ref generation);}
 // cover mode on with a line already up (turned on mid-line): followed from now on
 public void Wake(DateTime now){if(Interlocked.Read(ref lineTicks)==0)Line(now);}
 // cover mode off: true when the frame was away because of this watch (the reader shows the line again)
 public bool Off(){bool was=hidden;Reset();return was;}
 public bool Due(DateTime now,Rectangle frame){
  long line=Interlocked.Read(ref lineTicks);
  return !frame.IsEmpty&&line!=0&&quiet!=Volatile.Read(ref generation)&&now.Ticks>=Math.Max(line+ArmMs*TimeSpan.TicksPerMillisecond,Interlocked.Read(ref nextTicks));
 }
 // One check on a picture of the game (client px from origin: the whole client area, or only the frame's area) of a client area
 // client, with the frame's area and the rows the bridge read for this line (client px, or null). The rows are kept in the frame's
 // own pixels, so a check on a whole picture and one on the frame's part compare alike. Returns false to hide, true to show
 // again, null for no change. The observation thread only.
 public bool? Step(Bitmap picture,Rectangle frame,DateTime now,List<Rectangle> seen){return Step(picture,Point.Empty,picture.Size,frame,now,seen);}
 public bool? Step(Bitmap picture,Point origin,Size client,Rectangle frame,DateTime now,List<Rectangle> seen){
  int gen=Volatile.Read(ref generation);
  if(gen!=applied){applied=gen;presence=null;tries=0;area=Rectangle.Empty;this.client=Size.Empty;}
  if(Interlocked.Read(ref lineTicks)==0)return null;
  Interlocked.Exchange(ref nextTicks,now.AddMilliseconds(Quick?QuickMs:IntervalMs).Ticks);var clock=System.Diagnostics.Stopwatch.StartNew();
  try{
   bool? answer=Decide(picture,origin,client,frame,seen);
   if(answer.HasValue&&gen!=Volatile.Read(ref generation))return null;
   if(answer.HasValue)hidden=!answer.Value;
   return answer;
  }finally{CheckMs=Math.Round(clock.Elapsed.TotalMilliseconds,1);}
 }
 bool? Decide(Bitmap picture,Point origin,Size size,Rectangle frame,List<Rectangle> seen){
  frame=Rectangle.Intersect(new Rectangle(Point.Empty,size),frame);
  if(frame.Width<8||frame.Height<8){quiet=applied;if(hidden){Reason="cover off";return true;}return null;}
  if(frame!=area||size!=client){
   /* the frame moved or the game was resized: GSM confirms again; the rows are read anew, a frame that was away comes back */
   bool was=hidden&&presence!=null;area=frame;client=size;presence=null;tries=0;
   if(was){Reason="cover box moved";return true;}
  }
  /* the frame's part of the picture: only its pixels are turned grey, and the rows are in its own pixels */
  var part=new Rectangle(frame.X-origin.X,frame.Y-origin.Y,frame.Width,frame.Height);
  if(!new Rectangle(Point.Empty,picture.Size).Contains(part))return null;
  var grey=TextPresence.Grey(picture,part);
  if(presence==null){
   if(hidden)return null;
   var rows=Within(seen,frame);if(rows.Count==0)rows=Read(picture,part);
   if(rows!=null&&rows.Count>0)presence=TextPresence.Create(grey,frame.Size,rows);
   if(presence==null&&++tries>=ArmTries)quiet=applied;
   return null;
  }
  var decision=presence.Observe(grey,frame.Size,Quick?1:2);
  if(decision==TextPresence.Decision.Restore){Reason="dialogue text back: "+Math.Round(presence.Score*100)+"%";return true;}
  if(decision!=TextPresence.Decision.Confirm)return null;
  var found=Read(picture,part);
  /* no answer from the detector: nothing is decided on a guess, the next misses ask again */
  if(found==null)return null;
  var kept=new List<Rectangle>();foreach(var r in found)foreach(var old in presence.Lines)if(SameRow(r,old)){kept.Add(r);break;}
  int still=0;foreach(var old in presence.Lines)foreach(var r in kept)if(SameRow(r,old)){still++;break;}
  if(kept.Count>0&&still*2>=presence.Lines.Count){var moved=TextPresence.Create(grey,frame.Size,kept);if(moved!=null){presence=moved;Reason="dialogue text moved";return null;}}
  double score=presence.Score;presence.Invalidate();
  Reason="dialogue text gone: "+Math.Round(score*100)+"%, "+found.Count+" other rows";return false;
 }
 // the lines the detector finds on the frame's part of the picture, in the frame's own pixels
 List<Rectangle> Read(Bitmap picture,Rectangle part){
  if(Detect==null)return null;var clock=System.Diagnostics.Stopwatch.StartNew();
  try{using(var crop=picture.Clone(part,PixelFormat.Format32bppArgb)){var lines=Detect(crop);if(lines==null)return null;
    var rows=new List<Rectangle>();foreach(var r in lines)if(r.Width>0&&r.Height>0)rows.Add(r);return rows;}}
  catch{return null;}
  finally{DetectMs=Math.Round(clock.Elapsed.TotalMilliseconds,1);}
 }
 // the bridge's rows (client px) on the frame, in the frame's own pixels
 static List<Rectangle> Within(List<Rectangle> rows,Rectangle frame){var list=new List<Rectangle>();if(rows!=null)foreach(var r in rows)if(r.IntersectsWith(frame)){var i=Rectangle.Intersect(r,frame);i.Offset(-frame.X,-frame.Y);list.Add(i);}return list;}
 // A detected row that is an old one: a third of the smaller of the two in common, and beginning or ending where it did (a typewriter
 // adds to one end, a shaking screen moves both a little). Of about its height too, once it is longer than a character or two: the
 // first of a line may be a dash or a dot. Columns of vertical text alike, turned; a column's first character is not a column yet.
 // 2026-12-23: the part in common alone was enough before, and with a line in a box across the screen any page of text the game
 // opens has a row there: its save, load or backlog page was "the text moved", and the frame stayed on it.
 internal static bool SameRow(Rectangle a,Rectangle b){
  var i=Rectangle.Intersect(a,b);if(i.IsEmpty)return false;
  if((long)i.Width*i.Height*3<Math.Min((long)a.Width*a.Height,(long)b.Width*b.Height))return false;
  if(a.Height>a.Width*3/2||b.Height>b.Width*3/2){a=new Rectangle(a.Y,a.X,a.Height,a.Width);b=new Rectangle(b.Y,b.X,b.Height,b.Width);}
  int small=Math.Min(a.Height,b.Height),large=Math.Max(a.Height,b.Height);
  if(large*3>small*5&&Math.Min(a.Width,b.Width)>large*2)return false;
  return Math.Min(Math.Abs(a.Left-b.Left),Math.Abs(a.Right-b.Right))*2<=large*3;
 }
}
