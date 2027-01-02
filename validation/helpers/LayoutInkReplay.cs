// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.Runtime.InteropServices;

// native/LayoutInk.cs on pictures of a line drawn at known cells (no game, no model): each character is drawn at its own cell, in
// ＭＳ ゴシック, the way games draw their text (white fill, a dark outline, a drop shadow), over a dialogue box. The rows handed to
// LayoutInk are those cells' rows moved and grown by a few pixels, as a text detector's boxes are. One line per case:
// "<case> {json}" with what the bridge sends for the line (rows, ink, column profile) and the cells the characters were drawn at;
// validation/layout-ink.test.cjs fits them with core/layout-calibrate.cjs. With a directory as argument the pictures are written there.
static class LayoutInkReplay {
 const int W=1280,H=720;
 static byte[] Bytes(Bitmap image){var bits=image.LockBits(new Rectangle(0,0,W,H),ImageLockMode.ReadOnly,PixelFormat.Format32bppArgb);
  try{var all=new byte[W*H*4];for(int y=0;y<H;y++)Marshal.Copy(bits.Scan0+y*bits.Stride,all,y*W*4,W*4);return all;}finally{image.UnlockBits(bits);}}
 static void Glyph(Graphics g,Font font,string ch,float x,float y,int outline,Point shadow,Color fill){
  using(var format=(StringFormat)StringFormat.GenericTypographic.Clone())using(var dark=new SolidBrush(fill.GetBrightness()<.5f?Color.FromArgb(0,0,0,0):Color.FromArgb(16,12,20)))using(var light=new SolidBrush(fill)){
   if(!shadow.IsEmpty)g.DrawString(ch,font,dark,x+shadow.X,y+shadow.Y,format);
   for(int dy=-outline;dy<=outline;dy++)for(int dx=-outline;dx<=outline;dx++)if((dx!=0||dy!=0)&&dx*dx+dy*dy<=outline*outline+1)g.DrawString(ch,font,dark,x+dx,y+dy,format);
   g.DrawString(ch,font,light,x,y,format);}
 }
 static void Case(string name,string[] lines,int em,int spacing,int x0,int y0,int pitch,int outline,Point shadow,bool vertical,Color box,Color ink,string outDir,int found=0,Color beside=default(Color)){
  using(var picture=new Bitmap(W,H,PixelFormat.Format32bppArgb)){
   var pens=new List<double>();var cross=new List<double>();var advances=new List<double>();var boxes=new List<Rectangle>();var text="";var breaks=new List<int>();
   using(var g=Graphics.FromImage(picture))using(var font=new Font("MS Gothic",em,FontStyle.Regular,GraphicsUnit.Pixel)){
    g.TextRenderingHint=TextRenderingHint.AntiAlias;
    using(var scene=new LinearGradientBrush(new Rectangle(0,0,W,H),Color.FromArgb(70,110,160),Color.FromArgb(150,120,140),60f))g.FillRectangle(scene,0,0,W,H);
    using(var b=new SolidBrush(box))g.FillRectangle(b,vertical?new Rectangle(820,30,360,660):new Rectangle(90,500,1100,200));
    /* pictures of the text's own colour in the box, left of the rows */
    if(!beside.IsEmpty)using(var b=new SolidBrush(beside))for(int y=y0-12;y<y0+lines.Length*pitch;y+=40)g.FillPolygon(b,new[]{new Point(x0-108,y),new Point(x0-65,y+10),new Point(x0-42,y-6),new Point(x0-45,y+22),new Point(x0-30,y+44),new Point(x0-75,y+30)});
    for(int k=0;k<lines.Length;k++){
     int n=new System.Globalization.StringInfo(lines[k]).LengthInTextElements,step=em+spacing;
     for(int i=0;i<n;i++){string ch=lines[k].Substring(i,1);
      int x=vertical?x0-k*pitch:x0+i*step,y=vertical?y0+i*step:y0+k*pitch;
      Glyph(g,font,ch,x,y,outline,shadow,ink);
      pens.Add(vertical?y:x);cross.Add(vertical?x+em/2.0:y+em/2.0);advances.Add(em);}
     text+=lines[k];breaks.Add(text.Length);
     /* the detector's box: the row's cells, a few pixels off and larger; found: it saw that many characters of the last row */
     if(found>0&&k==lines.Length-1)n=found;
     boxes.Add(vertical?Rectangle.FromLTRB(x0-k*pitch-3,y0-5,x0-k*pitch+em+4,y0+n*step+6):Rectangle.FromLTRB(x0-5,y0+k*pitch-3,x0+n*step+6,y0+k*pitch+em+4));}
   }
   var px=Bytes(picture);var rows=new List<LayoutInk.Row>();
   foreach(var b in boxes){var row=LayoutInk.Read(px,W,H,b,vertical);if(row!=null)rows.Add(row);}
   if(found>0)LayoutInk.Cores(px,W,H,rows,vertical);
   var json=new System.Web.Script.Serialization.JavaScriptSerializer().Serialize(new{client=new[]{W,H},vertical=vertical,text=text,advances=advances,rows=LayoutInk.Message(rows),
    truth=new{pens=pens,cross=cross,breaks=breaks,spacing=spacing}});
   Console.WriteLine(name+" "+json);
   if(outDir!=null)picture.Save(System.IO.Path.Combine(outDir,name+".png"),ImageFormat.Png);
  }
 }
 static int Main(string[] args){
  Console.OutputEncoding=System.Text.Encoding.UTF8;string outDir=args.Length>0?args[0]:null;
  string[] three={"「昨日の夜、駅前の本屋で偶然先生に会ったんだけ","ど、なんだか様子がおかしくて声をかけるべき","だったのかな、って今でも考えてしまうんだ」"};
  var dark=Color.FromArgb(22,24,40);var white=Color.FromArgb(250,250,246);var mid=Color.FromArgb(96,112,150);
  Case("plain",three,28,0,170,545,44,0,Point.Empty,false,dark,white,outDir);
  Case("outline-shadow",three,28,0,170,545,44,2,new Point(2,2),false,mid,white,outDir);
  Case("spacing",three,26,3,170,545,44,1,new Point(1,1),false,mid,white,outDir);
  Case("light-box",three,28,0,170,545,44,0,Point.Empty,false,Color.FromArgb(236,232,222),Color.FromArgb(40,36,48),outDir);
  Case("hollow",three,28,0,170,545,44,2,Point.Empty,false,Color.FromArgb(236,232,222),white,outDir);
  Case("beside",new[]{"秋がもうすぐ終わりを告げようとしている","そんなある日。――……"},26,0,170,545,40,0,Point.Empty,false,Color.FromArgb(224,219,205),Color.FromArgb(140,137,125),outDir,6,Color.FromArgb(157,153,140));
  Case("vertical",new[]{"吾輩は猫である名前はまだ無い","どこで生れたか頓と見当がつかぬ","何でも薄暗いじめじめした所で"},32,0,1080,70,64,1,new Point(1,1),true,dark,white,outDir);
  return 0;
 }
}
