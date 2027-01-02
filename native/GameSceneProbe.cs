// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;

// Sample the upper part of the bound game client only after game input. A pause
// or a single moving sprite cannot, by itself, make the dialogue disappear.
// E322 (user, 2026-11-10: "the whole layer suddenly fades out", in several games). The probe read the SCREEN, which
// includes MeguLit's own reading layer: after a click MeguLit's own Japanese and translation changing, typing or fading
// counted as the game's picture changing, so the layer hid itself; and because the "picture is back" baseline held
// MeguLit's own text too, it stayed hidden until the next line. It now reads the game window through GameCapture (the
// DWM picture without MeguLit's overlay windows), like every other detector. A change also has to last 1.2 s with no
// new line, and the dialogue-box band at the bottom has to change with it (the box itself went away): a background,
// CG or sprite change behind a box that stays, and flashes or shakes that settle back, no longer hide the layer.
public sealed class GameSceneProbe : IDisposable {
 const int Columns=24, Rows=12, BoxRows=4;
 const double Changed=.62, BoxGone=.35, Returned=.13;
 const int SettleMs=1200;
 // E578 (live beta38, ダストマニア: the player hid the game's text window, MeguLit's line stayed on the bare picture): the box band alone
 // going away while the rest of the picture stays is the text window being hidden; it must hold this long with no new line.
 // E578 live beta39: a dark translucent text window over a dark scene changes each band cell by less than the scene
 // threshold (48% of cells at 108), so the band test counts smaller per-cell changes.
 const double BoxOnly=.4, StillPicture=.13;
 const int BandCell=48;
 const int BoxSettleMs=650;
 Bitmap frame;
 DateTime pictureAt;
 // the oldest print of another reader the probe takes as its picture now (it reads every 170 ms; Tick)
 const int RecentMs=1000;
 DateTime tickedAt;
 int[] last, baseline, lastBox, baseBox;
 int[] lastView,baseView;
 // 2026-12-24 (素晴らしき日々 live: right click, LOG, back; the line never came back): the picture before the input that led to the hide
 // can be a menu that was open already. The one before the FIRST input of a line had the line's text window on it, so the picture
 // matching that one, text window included, is the return as well.
 int[] linePicture,lineBox;
 bool lineOwn;
 Size lastClient,baseClient;
 double referenceAspect;
 public double ReferenceAspect {
  set{if(value!=referenceAspect){referenceAspect=value;lastView=baseView=null;}}
 }
 // page.coveredByPage: the input was one a player opens the game's own pages with (wheel up, Page Up, right click, Escape), never one that
 // completes a line. Such a page is often see-through (the backlog over the darkened scene), so each cell changes less than for a new scene;
 // it hides the line like the text window going away, and the band under the line looking as it did is the return.
 // A dark page over an already dark text window changes few of the band's cells (25% in one backlog); a window that stays changes none.
 const double PageBox=.2;
 // Such a page covers the whole picture, so the part above the text window looking as it did says it is gone as well.
 const double PageGone=.25;
 const int PageMs=300;
 bool look,asked;
 // A click can open such a page too (a button on the text window: the game's menu, save and load), or be the next line. The picture alone
 // does not tell; whether the engine still has the line on its page does (core/gal-native.cjs), so once the change has held this long the
 // probe asks, and OverLine is the answer. ClickPages is page.coveredByPage.
 const int ClickMs=600;
 public bool ClickPages;
 // A dark page over a line written on the dark foot of the scene changes nearly every cell of the band, and none of them much: the menu over
 // a night sky moved 21% of the cells by BandCell and 86% by SlightCell (2026-12-25). That says no text window stayed there, though not what
 // came, so it is only ever asked about. Hidden by it, the line is not back before the band looks as it did this closely.
 const int SlightCell=24;
 // The game's own question (「タイトルに戻りますか？」 with YES and NO, 2026-12-25) is a small box put into a picture that stays as it is. On a page
 // of text that fills the window it lies on the text and nowhere near the band. Over is where, in parts of the window: whether the line is there
 // is the kernel's to say. Gone is when those cells look as they did.
 public double[] Over { get { return stir?stirOver:put?new[]{.1+.8*putBox.X/Columns,1/9.0+5/9.0*putBox.Y/Rows,.8*putBox.Width/Columns,5/9.0*putBox.Height/Rows}:null; } }
 bool put,putHidden;
 Rectangle putBox;
 static bool PutIn(int[] a,int[] b,out Rectangle box){
  box=Rectangle.Empty;if(a==null||b==null||a.Length!=b.Length)return false;
  int left=Columns,right=-1,top=Rows,bottom=-1,n=0;
  for(int i=0;i<a.Length;i++)if(Far(a[i],b[i])>=SlightCell){int x=i%Columns,y=i/Columns;left=Math.Min(left,x);right=Math.Max(right,x);top=Math.Min(top,y);bottom=Math.Max(bottom,y);n++;}
  if(n==0)return false;
  int w=right-left+1,h=bottom-top+1;box=new Rectangle(left,top,w,h);
  return left>0&&right<Columns-1&&top>0&&w>=6&&h>=3&&w>h&&Math.Abs(left+right-(Columns-1))<=3&&n>=.6*w*h;
 }
 double PutLeft(int[] now){
  int far=0;for(int y=putBox.Top;y<putBox.Bottom;y++)for(int x=putBox.Left;x<putBox.Right;x++)if(Far(baseline[y*Columns+x],now[y*Columns+x])>=BandCell)far++;
  return far/(double)(putBox.Width*putBox.Height);
 }
 // A page input (a right click, Escape, the wheel up) can also open something the tests above never see: a few words on the black screen the
 // line stands on, or only the text window leaving a scene as light as itself (2026-12-25, NScripter and YU-RIS). Such an input never
 // completes a line, so where the scene stood still before it, whatever changed right after it and stays is what it opened. Over is where
 // it is; whether that is over the line is the kernel's to say. Gone is when those cells look as they did.
 const int StirCells=8, StillCells=4;
 int[] prior,priorBox,stirPicture,stirBox;
 bool still,stir;
 bool[] stirMask;
 double[] stirOver;
 static int Apart(int[] a,int[] b,int[] c,int[] d){
  if(a==null||b==null||c==null||d==null||a.Length!=b.Length||c.Length!=d.Length)return int.MaxValue;
  int n=0;for(int i=0;i<a.Length;i++)if(Far(a[i],b[i])>=SlightCell)n++;for(int i=0;i<c.Length;i++)if(Far(c[i],d[i])>=SlightCell)n++;return n;
 }
 bool Stir(int[] pixels,int[] box){
  if(Apart(baseline,pixels,baseBox,box)<StirCells){stirPicture=null;return false;}
  if(stirPicture==null||Apart(stirPicture,pixels,stirBox,box)>StillCells){stirPicture=pixels;stirBox=box;askAt=DateTime.MinValue;return false;}
  int left=Columns,right=0;double top=1,bottom=0;
  for(int i=0;i<pixels.Length+box.Length;i++){
   bool low=i>=pixels.Length;int k=low?i-pixels.Length:i,y=k/Columns;
   if(!(low?Far(baseBox[k],box[k])>=SlightCell:Far(baseline[k],pixels[k])>=SlightCell))continue;
   left=Math.Min(left,k%Columns);right=Math.Max(right,k%Columns+1);
   top=Math.Min(top,low?.7+.25*y/BoxRows:1/9.0+5/9.0*y/Rows);bottom=Math.Max(bottom,low?.7+.25*(y+1)/BoxRows:1/9.0+5/9.0*(y+1)/Rows);
  }
  stirOver=new[]{.1+.8*left/Columns,top,.8*(right-left)/Columns,bottom-top};return true;
 }
 // A click opens such a page too: red words strewn over the black screen the line stood on (2027-01-01, a settings page in LiveMaker; the old line
 // lay across its buttons). A person, a face or a highlight is in one place. What is strewn reaches from the upper third into the band under the
 // line and over most of the width, in a scene that stood still before the click and does again.
 bool Strewn(int[] pixels,int[] box){
  int n=0,left=Columns,right=0;bool upper=false,low=false;
  for(int i=0;i<pixels.Length+box.Length;i++){
   int k=i-pixels.Length;if((k<0?Far(baseline[i],pixels[i]):Far(baseBox[k],box[k]))<SlightCell)continue;
   n++;int x=i%Columns;left=Math.Min(left,x);right=Math.Max(right,x);if(i<4*Columns)upper=true;if(k>=0)low=true;
  }
  return upper&&low&&right-left+1>=Columns*3/4&&n>=.3*(pixels.Length+box.Length)&&
   !(Difference(linePicture,pixels,SlightCell)<=Returned&&Difference(lineBox,box,SlightCell)<=Returned);/* back at the line's own picture */
 }
 double StirLeft(int[] pixels,int[] box){
  int n=0,far=0;for(int i=0;i<stirMask.Length;i++)if(stirMask[i]){n++;int k=i-pixels.Length;if((k<0?Far(baseline[i],pixels[i]):Far(baseBox[k],box[k]))>=SlightCell)far++;}
  return far/(double)Math.Max(1,n);
 }
 // Such a page can take a second to fade in. In a scene that stood still it is one as soon as it lies over the whole picture, however
 // faintly yet; the line is back once the picture looks as it did this closely (2026-12-25, a backlog that whitens the scene).
 bool fadeHidden;
 static int Far(int a,int b){return Math.Abs((a&255)-(b&255))+Math.Abs((a>>8&255)-(b>>8&255))+Math.Abs((a>>16&255)-(b>>16&255));}
 const double SlightBox=.6;
 bool wondering,slight,slightHidden,askedBox;
 DateTime askAt,askedAt;
 int bandPercent;
 public bool Ask;
 public bool OverLine(long input){
  if(!wondering||hidden||baseline==null||InputMillis!=input)return false;
  hidden=boxHidden=Box=Page=true;wondering=false;slightHidden=slight;putHidden=put;returned=0;
  stirMask=null;
  if(stir){stirMask=new bool[baseline.Length+baseBox.Length];for(int i=0;i<stirMask.Length;i++){int k=i-baseline.Length;stirMask[i]=(k<0?Far(baseline[i],stirPicture[i]):Far(baseBox[k],stirBox[k]))>=SlightCell;}}
  Reason=stir?"something the player opened over the line":put?"a box of the game over the line":"a page of the game over the line: box "+bandPercent+"%";return true;
 }
 DateTime pageAt;
 public bool Page;
 public bool Looking { get { return look&&!hidden&&baseline!=null; } }
 DateTime inputAt, next, candidateAt;
 bool hidden,boxHidden;
 DateTime boxAt;
 int changed, returned, seen;
 DateTime changedAt;
 int width, height;
 // Why the last hide / show / keep decision was taken; GalWindowBridge sends it with dialogScene for the reader log.
 public string Reason="";
 // E578 live beta39 (user setting immersion off): the text window going away is followed always; the whole-picture scene
 // path only with immersion (Full). Box is true when the last hide/show decision came from the box band alone.
 public bool Full=true, Box;
 // Identify the input that froze the comparison, not the later frame
 // that won the vote. A new engine line can arrive between the two.
 public long InputMillis { get { var at=opener!=DateTime.MinValue?opener:inputAt;return at==DateTime.MinValue?0:new DateTimeOffset(at).ToUnixTimeMilliseconds(); } }
 public bool AwaitingChange { get { return baseline!=null; } }
 // The host has read a text that is no line of the game's script and that the engine did not put in its text window (core/gal-native.cjs
 // sceneLineRead). The look at the player's click may be long over: the game's settings page took that long to load (2026-12-26,
 // 千恋＊万花（千恋万花）, the first time in every session). The page was then taken for the picture of the line, and the way back for the change
 // that takes the line away. So the picture is held against the line's own once more. What it finds was opened by that click (opener).
 DateTime clickAt,opener;
 public bool Look(DateTime at){
  if(hidden||covered||!touched||linePicture==null)return false;
  Settle();baseline=linePicture;baseBox=lineBox;baseView=null;inputAt=at;asked=false;opener=clickAt;return true;
 }
 // The probe itself hid the text window (E578, box band only) and waits to see it back.
 // The line still stands on the engine's page (CaptureSchedule.LineStands): what hid it lies over it, and one such screen can open out
 // of another (the menu closes, the dialogue shows for a moment, the backlog comes up). The picture has to hold this long to count as
 // back, and is watched on as if the player had just done something.
 const int HoldMs=500;
 DateTime returnedAt;
 public bool LineStands;
 public bool Hidden { get { return hidden; } }
 public bool BoxHidden { get { return hidden&&boxHidden; } }

 // The window was read as one old picture up to now, and is read from its surface from here on (GameCapture.Freezes): the two are no before and after of
 // the player's input. (2026-12-25, a Direct3D game's first lines: the click that completed a line was compared with the opening's white, the engine had
 // the line on its page, and it was taken away under an open text window.)
 int freezes;
 public void Seen(int count){if(count==freezes)return;freezes=count;stood=stoodBox=windowBox=null;if(hidden)return;Settle();last=lastBox=lastView=prior=priorBox=linePicture=lineBox=null;}
 public void Reset(){optioned=false;opener=DateTime.MinValue;stood=stoodBox=windowBox=null;touched=own=true;ReferenceAspect=0;Ask=wondering=slight=slightHidden=put=putHidden=still=stir=fadeHidden=false;prior=priorBox=stirPicture=null;stirMask=null;askAt=DateTime.MinValue;last=null;baseline=null;lastBox=null;baseBox=null;linePicture=lineBox=null;changed=returned=0;hidden=boxHidden=look=Page=covered=false;pageAt=DateTime.MinValue;inputAt=DateTime.MinValue;candidateAt=DateTime.MinValue;boxAt=DateTime.MinValue;}
 // the game's next line, or nothing
 // The input that opens a page never brings the next line, so text the hook reads before the player's next click is the page drawing lines
 // again (a backlog's newest entry is the line itself): the comparison goes on.
 // The host tells of a line (dialogSceneLine) with the last page it had heard of (told: that page's inputAt). A line it told of before it heard of
 // the page that is up crossed with it: that text is the page's own or the line's under it, and says nothing of the page being gone. Taken for a
 // new line it ended the wait for the text window to come back (2026-12-25, one cloud run in three: back from the settings the box stood empty).
 public bool Crossed(long told){return hidden&&Page&&InputMillis!=told;}
 // The host shows the line again on the engine's own word (the page was put back), which this probe did not see: the hide it told of (told: that hide's
 // inputAt) is over here too. Left at hidden, it dropped the next input: a right click put the text window away beside the options and back, and the
 // backlog opened after that had the line, the options and their translations over it (2026-12-25, Light.vn). The line is held against its own picture
 // until there is a new one. A hide the host had not heard of yet stays.
 public void Back(long told,DateTime at){
  if(!hidden||InputMillis!=told)return;
  last=linePicture??baseline;lastBox=linePicture!=null?lineBox:baseBox;lastView=prior=priorBox=null;own=true;Settle();lineAt=at;fresh=0;
 }
 public void Line(){Line(DateTime.UtcNow);}
 public void Line(DateTime at){if(asked&&look&&!hidden)return;linePicture=lineBox=stood=stoodBox=beside=besideBox=null;alone=!touched&&(alone||(at-lineAt).TotalMilliseconds>=FreshMs[0]);own=touched=false;Settle();lineAt=at;fresh=0;}
 // The picture a page is compared with has to be this line's own: the last one read can be the line before it, on another scene, with
 // another face or name on the text window. Two pictures a line, once it stands and once a slow change of scene is over.
 static readonly int[] FreshMs={700,2000};
 DateTime lineAt;
 int fresh=2;
 // A line came and the player had done nothing since the one before it: the game goes on by itself (its auto mode), or by something the bridge does
 // not see (a pad). Its text window can then go away with no input to look after, and the translation stood on the bare picture until the next line
 // (2026-12-31, a game's auto mode: over a CG). So the probe holds such a line's own picture against the game's by itself, as after a click, one
 // picture every AloneMs while nothing changes. A line that waits for the player costs none (#1562).
 const int AloneMs=400;
 bool alone;
 bool Alone{get{return alone&&!touched;}}
 DateTime aloneAt;
 bool AloneDue(DateTime now){return Alone&&!hidden&&!covered&&(changed>0||candidateAt!=DateTime.MinValue||boxAt!=DateTime.MinValue||now>=aloneAt);}
 // At once with the end of the last comparison: a change in between would be taken for the line's own picture.
 void Hold(DateTime now){if(!Alone||covered||hidden||fresh==0)return;baseline=last;baseBox=lastBox;baseView=lastView;baseClient=lastClient;inputAt=now;}
 // Whether the next picture is looked at whatever else is going on. Options on the screen stop the regular pictures: a page that hid the line and them is
 // watched on until it is gone, or the probe stays at hidden and sees no page after it (2026-12-25, S64: the backlog opened under the options' translations).
 // An input has four pictures 0.8 s apart: a change seen in the last of them was never asked about (S22: the question's box went, was asked about, and the
 // title came with the fourth). What is to be asked about is watched until it is, and for a while after the game's own question went.
 // So is a click still being looked at when the options it answered are read once more as they fade (S22: the title came up in that time, and nobody looked).
 public bool Watches(DateTime now,bool options){return Looking||!options&&AloneDue(now)||ClickPages&&(WantsPicture(now)||options&&(hidden||baseline!=null)||baseline!=null&&!hidden&&askAt!=DateTime.MinValue);}
 // The kernel had its time to answer, and what was asked about is not over the line.
 bool Answered(DateTime now){return (now-askedAt).TotalMilliseconds>=500;}
 // A picture of that look was not taken (options stood in its way for a moment): another one is due, or the look stands still until the next input.
 public bool Due(DateTime now){return baseline!=null&&!hidden&&(now-inputAt).TotalMilliseconds<4000;}
 // A picture was read since this line came. Before that, nothing is compared with: the text window may not have been up yet in the last one,
 // and its own coming then looked like a page over the line (2026-12-25, a Unity game's first line, clicked 0.44 s after it came: the box
 // stood there empty until the next one).
 bool own=true;
 // The band under a line that stood, no input since it came: the text window is up in it. A click before this line's first picture is
 // looked at when the last picture has that window: it was there already, and going away now is the player putting it away
 // (2026-12-25: a right click right after a line came was dropped for good, and the line stayed on the bare picture). Without
 // page.coveredByPage every click is compared, as before.
 int[] windowBox;
 bool touched=true;
 bool WindowUp(){return own||!ClickPages||windowBox!=null&&Difference(windowBox,lastBox,BandCell)<BoxOnly;}
 public bool WantsPicture(DateTime now){return !hidden&&baseline==null&&fresh<FreshMs.Length&&(now-lineAt).TotalMilliseconds>=FreshMs[fresh];}
 // Options came up beside the line: the picture a page over them is compared with has them on it.
 // They are the outcome of whatever was looked at till then: the scene that went (a save loaded right at its options), or the click that
 // brought them, whose picture has none. Only a page the player opened, or may just be opening, is not over with them.
 // The same options once more (again) are no outcome of the click: the game's own question was fading out on the way to the title when it was read again,
 // the look at that click ended there, and the last line stood on the title screen (2026-12-25, S22).
 public void Options(DateTime at){Options(at,false);}
 // 2027-01-01 (CMVS, cloud run): a row of menu buttons that comes up under the pointer was read as options just after the click on one of them, the look at
 // that click ended there, and the old line lay across the game's question. So a small box put into the picture is still looked for; whether it holds
 // the options themselves is the kernel's to say (core/gal-native.cjs). Everything else is the outcome they end, as before.
 bool optioned;
 public void Options(DateTime at,bool again){
  alone=false;if(hidden&&Page||look||again&&baseline!=null)return;
  if(ClickPages&&!hidden&&baseline!=null&&inputAt!=DateTime.MinValue&&(at-inputAt).TotalMilliseconds<1900){optioned=true;candidateAt=boxAt=pageAt=DateTime.MinValue;changed=0;return;}
  Gave("options came",at);Beside(at);
 }
 // 2027-01-02 (S22, two of twelve cloud runs): the game's question was read as options before it was asked about, and once more as it faded after the
 // answer. They were gone 0.3 s later, but the look at that click had ended with them, and the last line stood on the title screen for 50 s. What the click
 // brought is not what is gone again: the look goes on.
 public void OptionsGone(){optioned=false;}
 // The line's own picture from before options came up beside it. With them gone (the question answered with no) it is back, and no page.
 int[] beside,besideBox;
 bool Home(int[] pixels,int[] box){return beside!=null&&Difference(beside,pixels)<=Returned&&Difference(besideBox,box,BandCell)<=Returned;}
 void Beside(DateTime at){if(beside==null&&linePicture!=null){beside=linePicture;besideBox=lineBox;}Settle();linePicture=lineBox=null;lineAt=at;fresh=0;}
 // Whatever else hid the line (the engine names its backlog itself) shows it again: the page looked for has been and gone.
 public void Uncovered(){if(look&&!hidden)Settle();}
 // What the reader says of its own state. The captures start again as the engine's window comes back: the look Cover just began is not the old one that
 // Uncovered ends (2026-12-25, S28: the old line stood over the new game's caption, nobody had looked).
 public void Activity(bool over,bool resumed,DateTime at){bool back=covered&&!over;Cover(over,at);if(resumed&&!back)Uncovered();}
 // The engine says that its text window is away: every picture until it is back is of what lies over the line, and nothing to compare the
 // line's return with. (3days（三天）: the click that closed the backlog was compared with the backlog, and hid the line that came back.)
 // Then the line gets pictures of its own again.
 bool covered;
 public void Cover(bool on){Cover(on,DateTime.UtcNow);}
 // An engine may say that its window is back when no line is: back at the title and into a new game, the old line stood over the prologue's caption
 // until the first one came (2026-12-25, AdvHD). What stood there as the window went is kept, of a scene that stood still, and the picture after the
 // return is held against it like one after the player's input.
 int[] stood,stoodBox;
 public void Cover(bool on,DateTime at){
  if(covered==on)return;covered=on;
  if(on){if(stood==null&&!hidden&&ClickPages&&fresh>=2&&Difference(prior,last,BandCell)<=Returned){stood=baseline??last;stoodBox=baseline!=null?baseBox:lastBox;}
   else if(stood==null&&hidden&&ClickPages&&baseline!=null&&Difference(linePicture,baseline,BandCell)<=Returned){stood=linePicture;stoodBox=lineBox;}return;}
  // Hidden meanwhile: the reader shows the line again at the engine's word, so it is held against that picture every time the engine says so
  // (it said it three times on the way into the new game, and the third time the old line stayed).
  if(hidden&&stood==null)return;
  Settle();last=lastBox=lastView=null;own=true;lineAt=at;fresh=0;
  if(stood!=null){baseline=linePicture=stood;baseBox=lineBox=stoodBox;baseView=null;inputAt=at;look=true;asked=false;}
 }
 // the comparison is over, the line is still the same
 // A look at the player's input that ended and hid nothing leaves what it saw in the reader log, like the rest of the decisions: without it a line
 // left on a title screen (S22) gave no sign of whether the probe had looked at all.
 // A picture that stayed as it was is an ordinary click and says nothing.
 string seenLast="";double seenMost;
 void Gave(string why,DateTime now){
  if(baseline==null||hidden||inputAt==DateTime.MinValue||seen>0&&seenMost<=Returned)return;
  Reason="kept: "+why+" "+(long)(now-inputAt).TotalMilliseconds+" ms after the input, "+seen+" pictures"+(seen>0?", "+seenLast:"");
 }
 void Settle(){optioned=false;opener=DateTime.MinValue;Ask=wondering=slight=slightHidden=put=putHidden=still=stir=fadeHidden=false;stirPicture=null;stirMask=null;askAt=DateTime.MinValue;baseline=null;baseBox=null;changed=returned=seen=0;hidden=boxHidden=look=false;pageAt=DateTime.MinValue;inputAt=DateTime.MinValue;candidateAt=DateTime.MinValue;boxAt=DateTime.MinValue;}
 public void Input(){Input(DateTime.UtcNow);}
 // Games open their pages with keys of their own too (F keys, letters, Home and End): the save and load page and the title came up that way and the
 // line stayed on them (2026-12-25, 3days（三天）). Which key does what nobody knows, so one is looked at like a click: it may be the next line.
 // Keys held with Alt are MeguLit's or the window's, Ctrl alone skips, the arrows move a cursor. 0 = none is down.
 public static int Shortcut(Func<int,bool> down){
  if(down(0x12))return 0;
  foreach(int key in new[]{0x08,0x09,0x22,0x23,0x24,0x2D,0x2E})if(down(key))return key;
  for(int key=0x30;key<=0x5A;key++)if((key<=0x39||key>=0x41)&&down(key))return key;
  for(int key=0x60;key<=0x87;key++)if(down(key))return key;
  return 0;
 }
 // The first observation of a line can still show the previous animation.
 // Reuse a settled probe only until the next input freezes the comparison.
 public void SettledFrame(Bitmap image){
  if(!hidden&&baseline==null)Step(image,DateTime.UtcNow);
 }
 public void Input(DateTime at){Input(at,false);}
 public void Input(DateTime at,bool page){
  touched=true;clickAt=at;
  if(covered&&!hidden)return;
  // the player is back: this input is looked at on its own, unless something is changing already
  if(alone){alone=false;if(!hidden&&changed==0&&candidateAt==DateTime.MinValue&&boxAt==DateTime.MinValue)Settle();}
  asked=page;
  if(page&&!hidden&&baseline!=null){if(!look)still=false;look=true;Ask=wondering=false;askAt=opener=DateTime.MinValue;inputAt=at;seen=0;return;}
  /* An input while the one before is still watched, and nothing has come of that: the watch starts over with this one. The backlog closed, the
     picture was watched on for 1.9 s, and a click on the menu in the last of it was never looked at: the line stood over menu and save page
     (2026-12-25). */
  if(!hidden&&baseline!=null&&changed==0&&candidateAt==DateTime.MinValue&&askAt==DateTime.MinValue&&boxAt==DateTime.MinValue&&pageAt==DateTime.MinValue){inputAt=at;opener=DateTime.MinValue;seen=0;return;}
  if(!hidden&&baseline!=null&&wondering&&askedBox&&Answered(at))Settle();
  if(hidden||baseline!=null||last==null||!WindowUp())return;
  look=page;pageAt=askAt=DateTime.MinValue;still=(page||ClickPages)&&Apart(prior,last,priorBox,lastBox)<=StillCells;
  baseView=lastView;baseClient=lastClient;
  if(linePicture==null){linePicture=last;lineBox=lastBox;}
  lineOwn=false;
  baseline=last;baseBox=lastBox;inputAt=at;changed=seen=0;candidateAt=DateTime.MinValue;boxAt=DateTime.MinValue;
 }
 public static double Difference(int[] a,int[] b){return Difference(a,b,108);}
 public static double Difference(int[] a,int[] b,int limit){
  if(a==null||b==null||a.Length==0||a.Length!=b.Length)return 0;
  int different=0;
  for(int i=0;i<a.Length;i++){
   if(Far(a[i],b[i])>=limit)different++;
  }
  return different/(double)a.Length;
 }
 // Average colour of each cell of a Columns x rows grid laid over the region (every 4th pixel is enough).
 public static int[] Cells(Bitmap image,Rectangle region,int rows){
  region.Intersect(new Rectangle(0,0,image.Width,image.Height));
  if(region.Width<Columns||region.Height<rows)return null;
  var cells=new int[Columns*rows];
  var data=image.LockBits(region,ImageLockMode.ReadOnly,PixelFormat.Format32bppArgb);
  try{
   var line=new byte[region.Width*4];
   long[] r=new long[cells.Length],g=new long[cells.Length],b=new long[cells.Length];int[] n=new int[cells.Length];
   for(int y=0;y<region.Height;y+=4){
    Marshal.Copy(IntPtr.Add(data.Scan0,y*data.Stride),line,0,line.Length);
    int row=Math.Min(rows-1,y*rows/region.Height);
    for(int x=0;x<region.Width;x+=4){
     int cell=row*Columns+Math.Min(Columns-1,x*Columns/region.Width),i=x*4;
     b[cell]+=line[i];g[cell]+=line[i+1];r[cell]+=line[i+2];n[cell]++;
    }
   }
   for(int i=0;i<cells.Length;i++){int k=Math.Max(1,n[i]);cells[i]=(int)(r[i]/k)<<16|(int)(g[i]/k)<<8|(int)(b[i]/k);}
  }finally{image.UnlockBits(data);}
  return cells;
 }
 // Keep the same grid in reference-canvas coordinates on the existing frame.
 // A wider or taller client alone is not evidence of black bars.
 int[] ViewCells(Bitmap image,int[] full){
  if(!(referenceAspect>0))return null;
  int w=image.Width,h=image.Height;
  int cw=(int)Math.Round(Math.Min(w,h*referenceAspect)),ch=(int)Math.Round(Math.Min(h,w/referenceAspect));
  int x=(w-cw)/2,y=(h-ch)/2;
  if(x==0&&y==0)return full;
  for(int i=1;i<8;i++){
   int px=x>0?x/2:w*i/8,py=y>0?y/2:h*i/8;
   if(((image.GetPixel(px,py).ToArgb()|image.GetPixel(w-1-px,h-1-py).ToArgb())&0xffffff)!=0)return null;
  }
  return Cells(image,new Rectangle(x+cw/10,y+ch/9,cw*8/10,ch*5/9),Rows);
 }
 // One decision step on a game picture (client size). Returns false to hide, true to show again, null for no change.
 public bool? Step(Bitmap image,DateTime now){
  int w=image.Width,h=image.Height;
  var pixels=Cells(image,new Rectangle(w/10,h/9,w*8/10,h*5/9),Rows);
  var box=Cells(image,new Rectangle(w/10,h*7/10,w*8/10,h/4),BoxRows);
  if(pixels==null||box==null)return null;
  if(baseline==null){prior=last;priorBox=lastBox;}
  int[] before=last,beforeBox=lastBox;
  last=pixels;lastBox=box;own=true;aloneAt=now.AddMilliseconds(AloneMs);
  if(!touched&&!covered&&!hidden&&(now-lineAt).TotalMilliseconds>=FreshMs[0])windowBox=box;
  int had=fresh;while(fresh<FreshMs.Length&&(now-lineAt).TotalMilliseconds>=FreshMs[fresh])fresh++;
  // The line's own picture is taken as it stands, not at the first input: a page can have been opened by something nobody saw (a pad), and the first
  // input is then a click on that page. Back from the save page the line was hidden as one more page over itself (2026-12-25, 3days（三天）).
  if(fresh>had&&baseline==null&&!hidden&&(linePicture==null||had>0&&lineOwn)){linePicture=pixels;lineBox=box;lineOwn=true;}
  lastClient=image.Size;lastView=ViewCells(image,pixels);
  if(baseline==null){Hold(now);return null;}
  seen++;
  double delta=Difference(baseline,pixels);
  if(hidden){
   // Only a full-scene return across aspect ratios needs the aligned view.
   // Keep the original hide tests and the separate text-window test unchanged.
   if(!boxHidden&&baseView!=null&&lastView!=null&&(long)baseClient.Width*h!=(long)baseClient.Height*w)
    delta=Difference(baseView,lastView);
   /* a hidden text window comes back: the box band looks as it did before the input again */
   bool back=(boxHidden?Difference(baseBox,box,slightHidden||fadeHidden?SlightCell:BandCell):delta)<=Returned||Page&&Difference(baseline,pixels,fadeHidden?SlightCell:BandCell)<=PageGone||
    linePicture!=null&&Difference(linePicture,pixels,fadeHidden?SlightCell:108)<=Returned&&Difference(lineBox,box,fadeHidden?SlightCell:BandCell)<=Returned;
   if(putHidden)back=PutLeft(pixels)<=Returned;
   if(stirMask!=null)back=StirLeft(pixels,box)<=Returned;
   returned=back?returned+1:0;if(returned==1)returnedAt=now;
   if(LineStands&&returned>=2&&(now-returnedAt).TotalMilliseconds<HoldMs)return null;
   if(returned>=2){Box=boxHidden;Reason=boxHidden?"text window back":"scene back";windowBox=box;Settle();if(LineStands){baseline=pixels;baseBox=box;inputAt=now;}else Hold(now);return true;}
   return null;
  }
  double bandDelta=Difference(baseBox,box,BandCell);
  // the page that was up before this input is closed: the line's own picture is no page
  bool home=Home(pixels,box),over=(look||ClickPages)&&!home&&Difference(baseline,pixels,BandCell)>=Changed&&
   !(Difference(linePicture,pixels)<=Returned&&Difference(lineBox,box,BandCell)<=Returned);
  bool page=over&&bandDelta>=PageBox;
  seenMost=Math.Max(delta,Math.Max(Difference(baseline,pixels,SlightCell),Difference(baseBox,box,SlightCell)));
  seenLast="picture "+Math.Round(delta*100)+"/"+Math.Round(Difference(baseline,pixels,BandCell)*100)+"/"+Math.Round(Difference(baseline,pixels,SlightCell)*100)+"% box "+Math.Round(bandDelta*100)+"/"+Math.Round(Difference(baseBox,box,SlightCell)*100)+"%";
  if(home)bandDelta=0;
  double slightDelta=Difference(baseBox,box,SlightCell);
  slight=over&&bandDelta<BoxOnly&&slightDelta>=SlightBox;
  put=ClickPages&&!home&&!page&&!slight&&PutIn(baseline,pixels,out putBox);
  bool fading=look&&still&&!home&&!page&&Difference(baseline,pixels,SlightCell)>=Changed&&slightDelta>=PageBox&&
   !(Difference(linePicture,pixels,SlightCell)<=Returned&&Difference(lineBox,box,SlightCell)<=Returned);
  stir=(look||ClickPages&&Strewn(pixels,box))&&still&&!home&&!page&&!fading&&!slight&&!put&&Stir(pixels,box);
  if(optioned)page=slight=stir=false;
  // nobody opened a page over a line the game leaves by itself
  if(Alone||!(slight||put||stir||page&&!look)){askAt=DateTime.MinValue;Ask=wondering=false;}
  // the small box asked about was only the game's own question going away; what comes up after it is another matter
  else if(askAt==DateTime.MinValue||wondering&&askedBox&&page){askAt=now;Ask=wondering=false;}
  else if(!wondering&&(now-askAt).TotalMilliseconds>=ClickMs){Ask=wondering=true;askedAt=now;askedBox=put||stir;bandPercent=(int)Math.Round((slight?slightDelta:bandDelta)*100);}
  if(optioned){
   if((now-inputAt).TotalMilliseconds>1900&&seen>=3&&(askAt==DateTime.MinValue||wondering&&Answered(now))){Gave("options came",now);Beside(now);}
   return null;
  }
  if(candidateAt==DateTime.MinValue){
   if(look){
    if(page||fading){
     if(pageAt==DateTime.MinValue)pageAt=now;
     else if((now-pageAt).TotalMilliseconds>=PageMs){fadeHidden=!page;hidden=boxHidden=Box=Page=true;returned=0;Reason="a page of the game over the line: box "+Math.Round((page?bandDelta:slightDelta)*100)+"%";return false;}
     return null;
    }
    pageAt=DateTime.MinValue;
   }
   if(delta<=StillPicture&&bandDelta>=BoxOnly){if(boxAt==DateTime.MinValue)boxAt=now;else if((now-boxAt).TotalMilliseconds>=BoxSettleMs){hidden=boxHidden=true;Box=true;Page=false;returned=0;Reason="text window hidden: box "+Math.Round(bandDelta*100)+"%, picture "+Math.Round(delta*100)+"%";return false;}return null;}
   boxAt=DateTime.MinValue;
   if(Full){
    if(delta>=Changed&&!home){if(changed==0)changedAt=now;changed++;}else changed=0;
    /* held over three pictures (340 ms at the usual pace), or over two pictures that far apart; the settle time then counts
       from where the third picture would have been */
    if(changed>=2&&(now-changedAt).TotalMilliseconds>=340)candidateAt=changedAt.AddMilliseconds(340);
   }
   if(candidateAt==DateTime.MinValue){
    /* 2026-11-21 (user, Aokana): a window read by PrintWindow gives a picture every 2 s (GameCapture, frozen BitBlt); the change
       after an input is looked for over at least three pictures, not only 1.9 s */
    // what came late in that time still gets the ClickMs it is held for, and the kernel its time to answer: a title that faded in 1.4 s after the click was let go 0.1 s too early
    // with no input the line's picture is held on to until the game's stands still again, never taken anew halfway through a change
    if((!Alone||bandDelta<BoxOnly&&Apart(before,pixels,beforeBox,box)<=StillCells)&&(now-inputAt).TotalMilliseconds>1900&&seen>=3&&(askAt==DateTime.MinValue||wondering&&Answered(now)&&(!askedBox||!Due(now)))){if(!Alone)Gave(wondering?"asked, not over the line":"no page seen",now);Settle();Hold(now);return null;}
    return null;
   }
  }
  // A flash, shake or quick fade that settles back is not a scene change.
  if(delta<Changed||home){candidateAt=DateTime.MinValue;changed=0;return null;}
  if((now-candidateAt).TotalMilliseconds<SettleMs)return null;
  double boxDelta=Difference(baseBox,box);
  if(boxDelta>=BoxGone){hidden=true;Box=Page=false;Reason="scene changed "+Math.Round(delta*100)+"%, box "+Math.Round(boxDelta*100)+"%";return false;}
  // The picture changed but the dialogue-box band did not: a background or CG behind a box that is still there.
  Reason="kept: picture changed "+Math.Round(delta*100)+"% but box only "+Math.Round(boxDelta*100)+"%";Settle();Hold(now);return null;
 }
 // #714 review: the probe was not called for longer than RecentMs (paused: not settled, busy). Pictures counted toward a
 // decision before the pause say nothing about the picture now, so the counting starts again with the first one after it,
 // the pictures seen since the input too (giving up needs three, Step). The baseline and a line already hidden stay.
 internal void Resumed(DateTime now){
  if(tickedAt!=DateTime.MinValue&&(now-tickedAt).TotalMilliseconds>RecentMs){changed=returned=seen=0;candidateAt=DateTime.MinValue;boxAt=pageAt=askAt=DateTime.MinValue;}
  tickedAt=now;
 }
 public bool? Tick(IntPtr target,int w,int h){
  if(w<160||h<120||target==IntPtr.Zero)return null;
  var now=DateTime.UtcNow;Resumed(now);
  if(w!=width||h!=height){
   // A resize invalidates the old pixels, but must not re-show a hidden line.
   last=null;baseline=null;lastBox=null;baseBox=null;linePicture=lineBox=null;changed=returned=0;candidateAt=DateTime.MinValue;width=w;height=h;
   if(frame!=null){frame.Dispose();frame=null;}
  }
  if(now<next)return null;
  next=now.AddMilliseconds(170);
  if(frame==null)frame=new Bitmap(w,h,PixelFormat.Format32bppArgb);
  // The game window's own picture, without MeguLit's overlay; a window that cannot be read now is skipped.
  /* 2026-11-21 Aokana: a frozen window is printed for every reader together once every 2 s; its last print is used here
     when another reader had the turn. #714 review: only while it is at most RecentMs old. The probe reads every 170 ms, so an
     older print came while it was paused; taken as a picture of now it could be a second changed picture of a text window
     that has come back since. */
  if(GameCapture.Into(target,frame,2))pictureAt=DateTime.UtcNow;else if(!GameCapture.Recent(target,frame,ref pictureAt,now,RecentMs))return null;
  return Step(frame,now);
 }
 // Synthetic pictures, no window: MeguLit's text is never in the picture now, a background change behind a box that
 // stays keeps the layer, the box going away hides it after 1.2 s, and the picture coming back shows it again.
 public static bool SelfTest(){
  var p=new GameSceneProbe();var t=new DateTime(2026,1,1);
  Func<Color,Color,Bitmap> pic=(scene,box)=>{var b=new Bitmap(640,360,PixelFormat.Format32bppArgb);using(var g=Graphics.FromImage(b)){g.Clear(scene);using(var br=new SolidBrush(box))g.FillRectangle(br,0,252,640,108);}return b;};
  using(var day=pic(Color.SkyBlue,Color.FromArgb(30,30,60)))using(var night=pic(Color.Black,Color.FromArgb(30,30,60)))using(var cg=pic(Color.Orange,Color.Orange)){
   Func<Bitmap,int,bool?> run=(img,ms)=>{bool? r=null;for(int i=0;i<ms/170+1;i++){t=t.AddMilliseconds(170);var v=p.Step(img,t);if(v.HasValue)r=v;}return r;};
   run(day,170);p.Input();
   // Background change, box stays: never hidden.
   if(run(night,2600)==false)return false;
   p.Line();run(day,170);p.Input();
   // Box goes away with the picture (CG): hidden after it settles, shown again when the picture comes back.
   long input=p.InputMillis;
   if(input<=0||run(cg,2000)!=false||p.InputMillis!=input)return false;
   if(run(day,600)!=true||p.InputMillis!=0)return false;
   // A flash that settles back within the window: not hidden.
   p.Line();run(day,170);p.Input();run(cg,600);if(run(day,1500)==false)return false;
   // E578: the text window alone is hidden (picture unchanged): hidden after it holds, shown again when the window is back.
   using(var bare=pic(Color.SkyBlue,Color.SkyBlue)){p.Line();run(day,170);p.Input();if(run(bare,1000)!=false)return false;if(run(day,600)!=true)return false;
    // a box that only blinks (a new line redrawing it) is not a hidden window
    p.Line();run(day,170);p.Input();run(bare,340);if(run(day,1200)==false)return false;}
   /* 2026-11-21 Aokana: one picture every 2 s (PrintWindow): a CG that takes the box away hides by the second picture after it */
   Func<Bitmap,int,bool?> slow=(img,n)=>{bool? r=null;for(int i=0;i<n;i++){t=t.AddMilliseconds(2000);var v=p.Step(img,t);if(v.HasValue)r=v;}return r;};
   p.Line();slow(day,1);p.Input(t);if(slow(cg,2)!=false)return false;if(slow(day,2)!=true)return false;
   // the save page came up by something nobody saw, a click saved, and the line is back: it is no page over itself
   using(var save=pic(Color.Gray,Color.White)){p.ClickPages=true;p.Full=false;p.Line(t);run(day,2400);run(save,1000);p.Input(t);run(save,1000);bool ask=false;
    for(int i=0;i<8;i++){t=t.AddMilliseconds(170);if(p.Step(day,t)==false)return false;ask|=p.Ask;p.Ask=false;}
    if(ask)return false;p.ClickPages=false;p.Full=true;}
   Func<int[],int> keys=held=>Shortcut(k=>Array.IndexOf(held,k)>=0);
   if(keys(new[]{0x74})!=0x74||keys(new[]{0x11,0x53})!=0x53||keys(new[]{0x12,0x54})!=0||keys(new[]{0x11})!=0||keys(new[]{0x20})!=0||keys(new[]{0x5B})!=0)return false;
   // slow frames: old, new, new (first frame after input still old, then two changed frames) must still hide
   p.Line();slow(day,1);p.Input(t);if(slow(day,1)!=null||slow(cg,2)!=false)return false;if(slow(day,2)!=true)return false;
   // slow frames: old, old, old gives up on time (baseline cleared; later change without input does not hide)
   p.Line();slow(day,1);p.Input(t);if(slow(day,3)!=null||p.baseline!=null||slow(cg,2)==false)return false;
   // slow frames: old, new, old (a one-frame flash) does not hide and gives up on time
   p.Line();slow(day,1);p.Input(t);if(slow(day,1)!=null||slow(cg,1)!=null||slow(day,1)!=null||p.baseline!=null||slow(cg,2)==false)return false;
   // slow frames: old, old, new (first change only on frame 3) gives up on time rather than waiting for a fourth frame
   p.Line();slow(day,1);p.Input(t);if(slow(day,2)!=null||slow(cg,1)!=null||p.baseline!=null||slow(cg,2)==false)return false;
   using(var bare3=pic(Color.SkyBlue,Color.SkyBlue)){p.Line();slow(day,1);p.Input(t);if(slow(bare3,2)!=false)return false;if(slow(day,2)!=true)return false;}
   /* #714 review: a pause between ticks. A changed picture before it and one after it (another reader's print, the probe's own
      print failed) are not two in a row: the counting starts again after the pause. A change that holds after it still hides.
      The same for the text window alone. */
   p.Line();run(day,170);p.Input();t=t.AddMilliseconds(170);p.Resumed(t);if(p.Step(cg,t)!=null)return false;
   t=t.AddMilliseconds(3000);p.Resumed(t);if(p.Step(cg,t)==false||run(day,600)==false)return false;
   p.Line();run(day,170);p.Input();t=t.AddMilliseconds(3000);p.Resumed(t);if(run(cg,2000)!=false||run(day,600)!=true)return false;
   using(var bare4=pic(Color.SkyBlue,Color.SkyBlue)){p.Line();run(day,170);p.Input();t=t.AddMilliseconds(170);p.Resumed(t);p.Step(bare4,t);
    t=t.AddMilliseconds(3000);p.Resumed(t);if(p.Step(bare4,t)==false||run(day,600)==false)return false;}
   // the page over the line, then the engine's word that the line is back before any picture says so: the next page is seen, the very next moment and
   // later on; a word about an earlier hide leaves this one alone
   using(var log2=pic(Color.FromArgb(95,155,185),Color.FromArgb(55,70,85)))using(var bare6=pic(Color.SkyBlue,Color.SkyBlue))foreach(int wait in new[]{0,2600}){
    p.Line(t);run(day,2400);p.Input(t,true);if(run(bare6,1000)!=false)return false;long hid=p.InputMillis;
    p.Back(hid-1,t);if(!p.Hidden)return false;
    p.Back(hid,t);if(p.Hidden||run(day,wait)==false)return false;
    p.Input(t,true);if(run(log2,1000)!=false||!p.Page||run(day,900)!=true)return false;}
   // slow frames: old, new, a pause, new, new hides: giving up counts the pictures after the pause only (#714 review)
   p.Line();slow(day,1);p.Input(t);if(slow(day,1)!=null||slow(cg,1)!=null)return false;p.Resumed(t);t=t.AddMilliseconds(3000);p.Resumed(t);
   if(slow(cg,2)!=false||slow(day,2)!=true)return false;
   // a menu over part of the line's picture, the backlog out of that menu, then the line again: back, though the picture before the
   // backlog was the menu. The scene without its text window is not the line, and the last line's picture is no return for the next.
   using(var menu=pic(Color.SkyBlue,Color.FromArgb(30,30,60)))using(var bare5=pic(Color.SkyBlue,Color.SkyBlue)){
    using(var g=Graphics.FromImage(menu))g.FillRectangle(Brushes.Black,0,0,280,360);
    p.Line();run(day,170);p.Input(t);if(run(menu,2600)==false)return false;p.Input(t);
    if(run(cg,2000)!=false||run(bare5,600)==true||run(day,600)!=true)return false;
    // the menu closes, the dialogue shows for a moment, the backlog comes up: not back; and what comes up right after it was back hides it
    p.LineStands=true;p.Line();run(day,170);p.Input(t);if(run(cg,2000)!=false||run(day,170)==true||run(cg,600)==true||run(day,900)!=true||run(cg,2000)!=false||run(day,900)!=true)return false;p.LineStands=false;
    p.Line();run(night,170);p.Input(t);run(night,2600);p.Input(t);if(run(cg,2000)!=false||run(day,600)==true||run(night,600)!=true)return false;}
   // a page the player opened over the line (the backlog on a wheel up), see-through: gone at once with or without immersion, back when
   // the band is, though a sprite moved meanwhile. The same change after a click is no page, nor is a background change behind the box,
   // nor the line's own picture when that input closes a page.
   using(var log=pic(Color.FromArgb(95,155,185),Color.FromArgb(55,70,85)))using(var moved=pic(Color.SkyBlue,Color.FromArgb(30,30,60)))using(var menu2=pic(Color.Black,Color.Black)){
    using(var g=Graphics.FromImage(moved))g.FillRectangle(Brushes.Black,240,0,160,250);
    foreach(bool full in new[]{true,false}){p.Full=full;
     p.Line();run(day,170);p.Input(t,true);if(!p.Looking||run(log,700)!=false||!p.Box||!p.Page||p.Looking)return false;
     if(run(log,3000)==true||run(moved,600)!=true||!p.Page)return false;
     p.Line();run(day,170);p.Input(t);if(p.Looking||run(log,2600)==false)return false;
     p.Line();run(day,170);p.Input(t,true);if(run(night,2600)==false)return false;}
    p.Line();run(day,170);p.Input(t);run(menu2,170);p.Settle();run(menu2,170);p.Input(t,true);if(run(day,2600)==false)return false;}
   // a click on a button of the text window opens the menu: the probe asks once, the engine's word that the line stands hides it, and the
   // band as it was brings it back. A new scene behind the box asks nothing, and a line that came meanwhile makes the answer too late.
   using(var menu3=pic(Color.FromArgb(95,155,185),Color.FromArgb(55,70,85))){p.ClickPages=true;
    foreach(bool full in new[]{true,false}){p.Full=full;
     p.Line();run(day,170);p.Input(t);long click=p.InputMillis;if(run(menu3,1000)==false||!p.Ask||p.OverLine(click+1)||p.Crossed(0)||!p.OverLine(click)||!p.Page||!p.Hidden||!p.Crossed(0)||p.Crossed(click))return false;
     if(run(menu3,3000)==true||run(day,600)!=true||p.Ask)return false;
     p.Line();run(day,170);p.Input(t);run(night,1000);if(p.Ask)return false;
     // the picture from before the line was an old one (GameCapture.Freezes): nothing opened, and a menu over the true picture is still seen
     p.Line();run(menu3,170);p.Input(t);p.Seen(p.freezes+1);click=p.InputMillis;if(run(day,1000)==false||p.Ask||p.OverLine(click))return false;
     p.Input(t);click=p.InputMillis;run(menu3,1000);if(!p.Ask||!p.OverLine(click)||run(day,600)!=true)return false;
     p.Line();run(day,170);p.Input(t);click=p.InputMillis;run(menu3,1000);p.Line();if(p.OverLine(click)||p.Hidden)return false;
     p.Line();run(day,170);p.Input(t);click=p.InputMillis;run(menu3,1000);run(day,340);if(p.OverLine(click))return false;}
    p.ClickPages=false;}
   // a line without a text window on the dark foot of a night scene, and a menu nearly as dark there: asked about too, after a click or a
   // right click (which a scene that stood still needs no asking for), not back while the menu is up, back when the scene is. Without page.coveredByPage nothing is asked.
   using(var sky=pic(Color.FromArgb(170,60,90),Color.FromArgb(24,18,28)))using(var menu4=pic(Color.FromArgb(58,24,14),Color.FromArgb(48,20,12))){
    foreach(bool full in new[]{true,false})foreach(bool right in new[]{false,true}){p.Full=full;p.ClickPages=true;
     p.Line();run(sky,170);p.Input(t,right);long click=p.InputMillis;bool? went=run(menu4,1000);if(right?went!=false||!p.Page:went==false||!p.Ask||!p.OverLine(click)||!p.Hidden)return false;
     if(run(menu4,3000)==true||run(sky,600)!=true||p.Ask||p.Hidden)return false;}
    p.ClickPages=false;p.Line();run(sky,170);p.Input(t);run(menu4,1000);if(p.Ask)return false;}
   // the backlog closes, and shortly before the watch after it ends the menu is clicked open: looked at from that click on
   using(var menu5=pic(Color.FromArgb(95,155,185),Color.FromArgb(55,70,85))){p.ClickPages=true;p.LineStands=true;p.Line();run(day,170);p.Input(t,true);
    if(run(menu5,2000)!=false||run(day,2100)!=true)return false;
    p.Input(t);long click=p.InputMillis;if(run(menu5,1100)==false||!p.Ask||!p.OverLine(click)||!p.Hidden)return false;
    p.LineStands=false;if(run(day,600)!=true)return false;p.Settle();p.ClickPages=false;}
   // the game's question in a small box over a page of text: asked about with its place, hidden on the engine's word, back when the box is
   // gone; the band and the rest of the picture never changed. A person who comes, a face, a box at the side ask nothing.
   {Func<int,int,int,int,Bitmap> put=(x,y,w,h)=>{var b=pic(Color.SkyBlue,Color.FromArgb(30,30,60));using(var g=Graphics.FromImage(b))g.FillRectangle(Brushes.White,x,y,w,h);return b;};
    using(var menu5b=pic(Color.FromArgb(95,155,185),Color.FromArgb(155,170,185)))using(var question=put(180,130,280,92))using(var person=put(260,60,120,200))using(var face=put(290,80,60,50))using(var side=put(70,130,280,92)){p.ClickPages=true;
     foreach(bool full in new[]{true,false}){p.Full=full;
      p.Line();run(day,170);p.Input(t);long click=p.InputMillis;if(run(question,1000)==false||!p.Ask||p.Over==null)return false;
      var at=p.Over;if(at[0]>.3||at[0]+at[2]<.7||at[1]>.38||at[1]+at[3]<.58||at[1]<.3)return false;
      if(!p.OverLine(click)||!p.Hidden||run(question,3000)==true||run(day,600)!=true||p.Hidden)return false;
      foreach(var other in new[]{person,face,side}){p.Line();run(day,170);p.Input(t);p.Ask=false;run(other,1500);if(p.Ask)return false;}
      p.Line();run(day,170);p.Input(t);click=p.InputMillis;run(question,1000);run(day,340);if(p.OverLine(click))return false;p.Ask=false;}
     // buttons of the game are taken for options just after the click on one: its question is asked about all the same, and what options came with is not
     foreach(bool full in new[]{true,false}){p.Full=full;
      p.Line(t);run(day,2400);p.Input(t);run(day,170);p.Options(t);run(question,1000);if(!p.Ask||p.Over==null||!p.OverLine(p.InputMillis)||run(day,600)!=true||p.Hidden)return false;p.Ask=false;
      p.Line(t);run(day,2400);p.Input(t);run(day,170);p.Options(t);if(run(menu5b,2600)==false||p.Ask||p.AwaitingChange)return false;
      p.Line(t);run(day,2400);p.Input(t);run(day,170);p.Options(t);run(question,3000);p.Ask=false;if(p.Hidden||p.AwaitingChange)return false;p.Settle();}
     // the question is answered: it goes, which is asked about like any box, and then the title comes up, which is asked about anew
     p.Full=false;p.Line();run(question,2400);p.Input(t);run(day,850);if(!p.Ask||p.Over==null)return false;p.Ask=false;run(menu5b,850);if(!p.Ask||p.Over!=null||!p.OverLine(p.InputMillis))return false;p.Settle();
     // the same at the pace the bridge takes its pictures: four after an input, 825 ms apart, and more only while the probe watches
     foreach(bool full in new[]{true,false})foreach(int late in new[]{1800,3000}){p.Full=full;p.Line(t);run(question,2400);p.Input(t);
      DateTime began=t,due=t,watch=t;int left=4;bool asked=false;
      for(;(t-began).TotalMilliseconds<late+900;t=t.AddMilliseconds(17)){
       bool scene=left>0&&t>=due;if(!scene&&!(t>=watch&&p.Watches(t,false)))continue;
       double at=(t-began).TotalMilliseconds;if(scene){left--;due=DateTime.MaxValue;}watch=t.AddMilliseconds(100);
       p.Step(at<700?question:at<late?day:menu5b,t);if(p.Ask&&p.Over==null)asked=true;p.Ask=false;
       if(scene&&p.AwaitingChange)due=t.AddMilliseconds(825);}
      if(!asked)return false;p.Settle();}
     // that box is gone and nothing followed: the next click is looked at on its own
     p.Line(t);run(question,2400);p.Input(t);run(day,1400);long before=p.InputMillis;p.Input(t);if(p.InputMillis==before)return false;p.Ask=false;run(menu5b,850);if(!p.Ask||p.Over!=null)return false;p.Settle();
     p.ClickPages=false;}}
   // a settings page of a few words on the black screen the line stood on, opened by a click: asked about, hidden on the kernel's word and back with the
   // line's picture. Not where the scene was moving, and not for words in one place.
   using(var black=pic(Color.Black,Color.FromArgb(8,8,20)))using(var words=pic(Color.Black,Color.Black))using(var some=pic(Color.Black,Color.FromArgb(8,8,20))){
    using(var g=Graphics.FromImage(words))for(int i=0;i<7;i++){g.FillRectangle(Brushes.Red,90,46+i*40,230,13);g.FillRectangle(Brushes.Red,400,46+i*40,120,13);}
    using(var g=Graphics.FromImage(some))for(int i=0;i<3;i++)g.FillRectangle(Brushes.Red,90,46+i*40,230,13);
    p.ClickPages=true;foreach(bool full in new[]{true,false}){p.Full=full;
     p.Line(t);run(black,2400);p.Ask=false;p.Input(t);if(run(words,1300)!=null||!p.Ask||p.Over==null||!p.OverLine(p.InputMillis)||run(words,2000)==true||run(black,600)!=true)return false;
     p.Line(t);run(black,2400);p.Ask=false;p.Input(t);run(some,1500);if(p.Ask)return false;p.Settle();
     p.Line(t);run(black,1000);run(words,1);p.Ask=false;p.Input(t);run(black,1500);if(p.Ask&&p.Over!=null&&p.stir)return false;p.Settle();}
    p.Ask=false;p.ClickPages=false;}
   // the page draws the line again while it opens and the hook reads that as a line: still found. After a click it is the next line.
   // A line the engine hid under its own backlog and showed again is not hidden by the page left behind. A page nearly as dark as the
   // text window (a quarter of the band changes) is one too.
   using(var log2=pic(Color.FromArgb(95,155,185),Color.FromArgb(55,70,85)))using(var dark=pic(Color.FromArgb(40,60,70),Color.FromArgb(30,30,60))){
    using(var g=Graphics.FromImage(dark))g.FillRectangle(Brushes.Gray,64,252,140,108);
    p.Line();run(day,170);p.Input(t,true);run(log2,170);p.Line();if(run(log2,500)!=false||!p.Page||run(day,600)!=true)return false;
    p.Line();run(day,170);p.Input(t,true);p.Input(t);p.Line();if(p.Looking)return false;
    p.Line();run(day,170);p.Input(t,true);run(log2,170);p.Input(t,true);p.Uncovered();if(run(log2,700)==false||run(day,700)==false)return false;
    // that page went away by a click: before the line was shown again, or just after
    p.Full=true;p.Line();run(day,170);p.Input(t);p.Cover(true,t);run(cg,170);p.Cover(false,t);if(run(day,2600)==false)return false;
    p.Line();run(day,170);p.Cover(true,t);run(cg,170);p.Input(t,true);if(run(day,700)==false)return false;p.Cover(false,t);
    p.Line();p.Cover(true,t);run(cg,170);p.Cover(false,t);p.Input(t);if(run(day,2600)==false||p.last==null)return false;
    // the engine's window is said to be back over another picture: the old line goes, and is there again when its own picture is; not when that is what came back
    p.ClickPages=true;p.Line(t);run(day,2400);p.Cover(true,t);run(night,170);p.Cover(false,t);if(run(day,2600)==false||p.Hidden)return false;
    p.Cover(true,t);run(night,170);p.Cover(false,t);if(run(cg,700)!=false||!p.Page||run(cg,2000)==true||run(day,600)!=true)return false;
    p.Cover(true,t);run(night,170);p.Cover(false,t);if(run(cg,700)!=false)return false;p.Cover(true,t);run(cg,170);p.Cover(false,t);if(p.Hidden||run(cg,700)!=false||run(day,600)!=true)return false;
    // a page of the game hid it before the engine's window went
    p.Line(t);run(day,2400);p.Input(t,true);if(run(cg,700)!=false)return false;p.Cover(true,t);run(cg,170);p.Cover(false,t);if(run(cg,700)!=false||run(day,600)!=true)return false;
    p.Line(t);run(day,2400);p.Activity(true,false,t);run(night,170);p.Activity(false,true,t);if(run(cg,700)!=false||run(day,600)!=true)return false;
    p.Cover(true,t);p.Cover(false,t);p.Line(t);if(run(cg,1000)==false)return false;p.ClickPages=false;p.Full=false;
    p.Line();run(day,170);p.Input(t,true);if(run(dark,700)!=false||run(dark,2000)==true||run(day,600)!=true)return false;}
   // the picture before the page was the line before this one: another speaker's face and name on the text window. The page gone, the
   // line is back. And each line gets pictures of its own, so that this is rare.
   using(var log3=pic(Color.FromArgb(95,155,185),Color.FromArgb(55,70,85)))using(var other=pic(Color.SkyBlue,Color.FromArgb(30,30,60))){
    using(var g=Graphics.FromImage(other))g.FillRectangle(Brushes.Orange,64,252,200,108);
    p.Line();run(day,170);p.Input(t,true);if(run(log3,700)!=false||run(log3,2000)==true||run(other,600)!=true)return false;}
   // the first line of a scene: its text window comes up just after the click, and is no page over it
   using(var none=pic(Color.SkyBlue,Color.SkyBlue)){p.ClickPages=true;foreach(bool right in new[]{false,true}){p.Line();run(none,170);p.Line();p.Input(t,right);if(run(day,2600)==false||p.Ask)return false;}
    // the same after another scene's lines, whose text window is known; and that window, up before the line's first picture, put away by
    // a click that early: gone with it and back with it, once for every line
    foreach(bool full in new[]{true,false})foreach(bool right in new[]{false,true}){p.Full=full;
     p.windowBox=null;p.Line(t);run(day,1000);p.Input(t);run(none,170);p.Line(t);p.Input(t,right);if(run(day,2600)==false||p.Ask)return false;
     p.windowBox=null;p.Line(t);run(day,1000);
     for(int i=0;i<2;i++){p.Line(t);p.Input(t,right);if(run(none,1000)!=false||!p.BoxHidden||run(day,600)!=true)return false;}}
    p.Full=false;p.ClickPages=false;}
   // A right click over a scene that stands still: a few words of a menu on the black screen the line is written on, and a text window as light
   // as the scene leaving it. Both are asked about, with their place, and the line is back when they are gone, not while another page follows.
   // The same picture after a click, or in a scene that moves, asks nothing.
   {Color rose=Color.FromArgb(250,225,238);
    using(var black=pic(Color.Black,Color.Black))using(var words=pic(Color.Black,Color.Black))using(var window=pic(rose,Color.FromArgb(240,214,228)))using(var bare=pic(rose,rose))using(var moved=pic(rose,Color.FromArgb(240,214,228))){
     using(var g=Graphics.FromImage(words))using(var ink=new SolidBrush(Color.FromArgb(110,120,130)))for(int i=0;i<5;i++)g.FillRectangle(ink,220,100+i*20,120,12);
     using(var g=Graphics.FromImage(moved))g.FillRectangle(Brushes.Orange,200,60,120,100);
     p.ClickPages=true;
     foreach(bool full in new[]{true,false})foreach(var pair in new[]{new[]{black,words},new[]{window,bare}}){p.Full=full;
      p.Settle();p.Line();run(pair[0],700);p.Ask=false;p.Input(t,true);long click=p.InputMillis;if(run(pair[1],1300)!=null||!p.Ask||p.Over==null)return false;
      var at=p.Over;if(pair[1]==words?at[0]>.36||at[0]+at[2]<.5||at[1]>.3||at[1]+at[3]<.5||at[1]+at[3]>.7:at[0]>.11||at[2]<.79||at[1]<.69||at[1]+at[3]<.94)return false;
      if(!p.OverLine(click)||!p.Page||run(pair[1],3000)==true||run(cg,900)==true||run(pair[0],600)!=true||p.Hidden)return false;
      p.Line();run(pair[0],700);p.Ask=false;p.Input(t);run(pair[1],1500);if(p.Ask)return false;
      p.Line();run(pair[0],700);p.Input(t,true);p.Ask=false;for(int i=0;i<9;i++)run(i%2==0?moved:pair[1],1);if(p.Ask)return false;
      p.Settle();p.Line();run(moved,170);run(pair[0],1);p.Input(t,true);p.Ask=false;run(pair[1],1500);if(p.Ask)return false;}
     // a page that fades in slowly over a still scene: the line leaves at the first of it, and is back with the scene
     p.Settle();
     using(var faint=pic(Color.FromArgb(150,215,240),Color.FromArgb(42,42,70)))using(var page=pic(Color.FromArgb(235,235,240),Color.FromArgb(200,200,210))){
      p.Line();run(day,700);p.Input(t,true);if(run(faint,700)!=false||!p.Page||run(faint,600)==true||run(page,2000)==true||run(faint,340)==true||run(day,600)!=true)return false;
      p.Line();run(day,700);p.Input(t);if(run(faint,1700)==false)return false;}
     p.Settle();p.ClickPages=false;p.Full=true;}}
   p.Line(t);if(p.WantsPicture(t.AddMilliseconds(600))||!p.WantsPicture(t.AddMilliseconds(700)))return false;
   t=t.AddMilliseconds(700);p.Step(night,t);if(p.WantsPicture(t.AddMilliseconds(500))||!p.WantsPicture(t.AddMilliseconds(1300)))return false;
   t=t.AddMilliseconds(1300);p.Step(day,t);if(p.WantsPicture(t.AddMilliseconds(9000)))return false;
   // options come up over a darkened scene: the line's picture is taken again with them on it, and the wheel that opens nothing hides nothing
   using(var options=pic(Color.FromArgb(60,85,100),Color.FromArgb(10,10,20)))using(var log4=pic(Color.Black,Color.FromArgb(70,70,70))){
    p.Line(t);t=t.AddMilliseconds(2000);p.Step(day,t);p.Options(t);if(!p.WantsPicture(t.AddMilliseconds(700)))return false;
    t=t.AddMilliseconds(2000);p.Step(options,t);p.Input(t,true);if(run(options,2600)==false)return false;
    p.Input(t,true);if(run(log4,700)!=false||!p.Page||run(options,600)!=true)return false;
    // the scene of the line went, and options stand in the new one: the backlog over them is found and its end too
    p.Full=true;p.Line();run(day,170);p.Input(t);if(run(cg,2000)!=false)return false;p.Full=false;p.Options(t);t=t.AddMilliseconds(2000);p.Step(options,t);
    p.Input(t,true);if(run(log4,700)!=false||!p.Page||run(options,600)!=true)return false;
    // the click that brought them is still watched
    p.Line();run(day,170);p.Input(t);p.Options(t);t=t.AddMilliseconds(2000);p.Step(options,t);
    p.Input(t,true);if(run(log4,700)!=false||run(options,600)!=true)return false;
    // options read while the page is up do not end it
    p.Input(t,true);if(run(log4,700)!=false)return false;p.Options(t);if(!p.Hidden||run(options,600)!=true)return false;
    // the player answers the game's question, it is read once more as it fades, and the title comes late: asked about; watched on until it is gone, options or not
    foreach(int late in new[]{400,1500}){bool ask=false;p.ClickPages=true;p.Line(t);run(options,2400);p.Input(t);run(options,400);p.Options(t,true);run(options,late-400);
     for(int i=0;i<5;i++){t=t.AddMilliseconds(170);if(p.Step(cg,t)==false)return false;ask|=p.Ask;p.Ask=false;}
     if(!ask||!p.Watches(t,true)||!p.Due(t)||!p.OverLine(p.InputMillis)||!p.Watches(t,true)||p.Watches(t,false)||run(options,600)!=true||p.Watches(t,true))return false;p.ClickPages=false;}
    // the game's question was read as options before it was asked about, and is read once more as it fades after the answer: with the options gone the title is
    // asked about all the same. Answered with no, the line's own picture is back, and the line stays
    foreach(bool full in new[]{false,true})foreach(bool title in new[]{true,false}){bool ask=false,hid=false;p.ClickPages=true;p.Full=full;
     p.Line(t);run(day,2400);p.Input(t);run(options,170);p.Options(t);run(options,2600);if(p.Hidden||p.AwaitingChange)return false;p.Ask=false;
     p.Input(t);run(options,340);p.Options(t);run(options,170);p.OptionsGone();
     for(int i=0;i<14&&!hid;i++){t=t.AddMilliseconds(170);hid=p.Step(title?cg:day,t)==false;ask|=p.Ask;if(title&&p.Ask)hid=p.OverLine(p.InputMillis);p.Ask=false;}
     if(hid!=title||p.Hidden!=title||!title&&ask)return false;p.Line(t);p.ClickPages=p.Full=false;}}
   // E578: with immersion off (Full=false) a scene change is left alone, the text window is still followed.
   using(var bare2=pic(Color.SkyBlue,Color.SkyBlue)){p.Full=false;p.Line();run(day,170);p.Input();if(run(cg,2000)==false)return false;p.Line();run(day,170);p.Input();if(run(bare2,1000)!=false||!p.Box)return false;if(run(day,600)!=true)return false;p.Full=true;}
  }
  return true;
 }
 public void Dispose(){if(frame!=null)frame.Dispose();}
}
