// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.Runtime.InteropServices;

// native/GlyphLook.cs on two pictures, one without a line of text and one with it (no game): the text as games paint it,
// filled with one colour or with a run from one to another, with an outline round it, a shadow to the right and below, in a thin or a
// thick face. One line per case, "<case> {json}": what was measured. validation/glyph-look.test.cjs says what it has to be.
static class GlyphLookReplay {
 const int W=1280,H=720;const string Text="今日は雨の音で目が覚めた東の国";
 static byte[] Bytes(Bitmap image){var bits=image.LockBits(new Rectangle(0,0,W,H),ImageLockMode.ReadOnly,PixelFormat.Format32bppArgb);
  try{var all=new byte[W*H*4];for(int y=0;y<H;y++)Marshal.Copy(bits.Scan0+y*bits.Stride,all,y*W*4,W*4);return all;}finally{image.UnlockBits(bits);}}
 static byte[] Cut(byte[] all,Rectangle r){var some=new byte[r.Width*r.Height*4];for(int y=0;y<r.Height;y++)System.Buffer.BlockCopy(all,((r.Y+y)*W+r.X)*4,some,y*r.Width*4,r.Width*4);return some;}
 static void Case(string name,int em,int bold,Color top,Color low,Color edge,int outline,int shadow,Color box,int told,bool shown,int large=0){
  var cells=new List<Rectangle>();byte[] without,with;
  using(var picture=new Bitmap(W,H,PixelFormat.Format32bppArgb))using(var g=Graphics.FromImage(picture)){
   g.SmoothingMode=SmoothingMode.AntiAlias;
   using(var scene=new LinearGradientBrush(new Rectangle(0,0,W,H),Color.FromArgb(70,110,160),Color.FromArgb(150,120,140),60f))g.FillRectangle(scene,0,0,W,H);
   using(var b=new SolidBrush(box))g.FillRectangle(b,90,500,1100,200);
   without=Bytes(picture);
   using(var family=new FontFamily("MS Gothic")){for(int i=0;i<Text.Length;i++){
    // the first `large` letters a quarter larger, on the same foot
    int set=i<large?em*5/4:em,x=140+i*em+Math.Min(i,large)*(em/4+1),y=540+em-set;cells.Add(new Rectangle(x,y,set,set));if(!shown)continue;
    using(var letter=new GraphicsPath()){letter.AddString(Text.Substring(i,1),family,0,set,new Point(x,y),StringFormat.GenericTypographic);
     using(var ink=new Pen(edge,outline*2+bold){LineJoin=LineJoin.Round})using(var under=new SolidBrush(edge)){
      if(shadow>0){g.TranslateTransform(shadow,shadow);g.FillPath(under,letter);if(outline*2+bold>0)g.DrawPath(ink,letter);g.ResetTransform();}
      if(outline>0)g.DrawPath(ink,letter);}
     using(var fill=new LinearGradientBrush(new Rectangle(x,y-1,em,em+2),top,low,90f))using(var thick=new Pen(fill,bold){LineJoin=LineJoin.Round}){if(bold>0)g.DrawPath(thick,letter);g.FillPath(fill,letter);}}}}
   with=Bytes(picture);}
  // the line's own part of the picture is all the bridge copies: it says the same
  var json=new System.Web.Script.Serialization.JavaScriptSerializer();var part=Rectangle.Inflate(new Rectangle(140,540,em*Text.Length+large*(em/4+1),em),em,em);var at=cells.ConvertAll(c=>new Rectangle(c.X-part.X,c.Y-part.Y,c.Width,c.Height));
  string whole=json.Serialize(GlyphLook.Read(without,with,W,H,cells,told)),cut=json.Serialize(GlyphLook.Read(Cut(without,part),Cut(with,part),part.Width,part.Height,at,told));
  Console.WriteLine(name+" "+json.Serialize(new{look=GlyphLook.Read(without,with,W,H,cells,told),same=whole==cut,drawn=GlyphLook.Drawn(Cut(without,part),Cut(with,part),part.Width,part.Height,at)}));
 }
 // a line on a box, its next moments: more of it typed, the empty box, another line, the whole scene another one
 static byte[] Moment(string text,Color box,Color scene){using(var picture=new Bitmap(W,H,PixelFormat.Format32bppArgb))using(var g=Graphics.FromImage(picture))using(var font=new Font("MS Gothic",30,GraphicsUnit.Pixel)){
  g.Clear(scene);using(var b=new SolidBrush(box))g.FillRectangle(b,90,500,1100,200);for(int i=0;i<text.Length;i++)g.DrawString(text.Substring(i,1),font,Brushes.White,140+i*30,540,StringFormat.GenericTypographic);return Bytes(picture);}}
 // the reader's own reading over the row: what is outside the cells is not the game's letters
 static byte[] Reading(byte[] px){var to=(byte[])px.Clone();for(int y=533;y<539;y++)for(int x=140;x<400;x++)for(int k=0;k<3;k++)to[(y*W+x)*4+k]=(byte)(x%3==0?0:255);return to;}
 static bool Alike(GlyphLook.Look a,GlyphLook.Look b){return a!=null&&b!=null&&b.Edge==null&&Math.Abs(a.StemX-b.StemX)<.1&&a.Fill[0]==b.Fill[0]&&GlyphLook.Fill(b.Inks,20).Length==20;}
 /* the same picture with rows and columns changed over: a line that runs down */
 static byte[] Turned(byte[] px){var to=new byte[px.Length];for(int y=0;y<H;y++)for(int x=0;x<W;x++)for(int k=0;k<4;k++)to[(x*H+y)*4+k]=px[(y*W+x)*4+k];return to;}
 static void Pair(){
  Color box=Color.FromArgb(20,28,60),scene=Color.FromArgb(70,110,160);var cells=new List<Rectangle>();for(int i=0;i<Text.Length;i++)cells.Add(new Rectangle(140+i*30,540,30,30));
  byte[] none=Moment("",box,scene),half=Moment(Text.Substring(0,6),box,scene),line=Moment(Text,box,scene),next=Moment("\u7A93\u306E\u5916\u306F\u307E\u3060\u6697\u304B\u3063\u305F",box,scene),white=Moment("",Color.White,scene),bare=Moment("",scene,scene);
  var letters=GlyphLook.Letters(line,none,W,H,cells);var fine=GlyphLook.Letters(line,bare,W,H,cells);
  Console.WriteLine("pair "+new System.Web.Script.Serialization.JavaScriptSerializer().Serialize(new{pair=new{down=GlyphLook.Same(Turned(none),Turned(line),H,W,cells.ConvertAll(c=>new Rectangle(c.Y,c.X,c.Height,c.Width)))&&!GlyphLook.Same(Turned(white),Turned(line),H,W,cells.ConvertAll(c=>new Rectangle(c.Y,c.X,c.Height,c.Width))),same=GlyphLook.Same(none,line,W,H,cells),tight=GlyphLook.Same(none,line,W,H,cells,true)&&Alike(GlyphLook.Read(none,line,W,H,cells,0xffffff),GlyphLook.Read(none,Reading(line),W,H,cells,0xffffff,true)),otherScene=GlyphLook.Same(white,line,W,H,cells),otherBox=GlyphLook.Same(bare,line,W,H,cells),
   still=GlyphLook.Still(line,line,W,H,cells),typing=GlyphLook.Still(half,line,W,H,cells),stays=GlyphLook.Left(line,line,letters),left=GlyphLook.Left(line,none,letters),blackout=GlyphLook.Blackout(line,new byte[line.Length],letters)&&!GlyphLook.Blackout(line,none,letters)&&!GlyphLook.Blackout(Moment(Text,Color.Black,Color.Black),new byte[line.Length],letters),typedOver=GlyphLook.Left(line,next,letters),boxToo=fine!=null&&GlyphLook.Left(line,none,fine),empty=GlyphLook.Letters(none,null,W,H,cells)==null}}));
 }
 static int Main(){
  Pair();
  Color white=Color.White,black=Color.FromArgb(6,6,14),dark=Color.FromArgb(20,28,60),light=Color.FromArgb(200,214,226),none=Color.Empty;
  Case("bold-outline",30,2,white,white,black,2,1,dark,0xffffff,true);
  Case("thin",30,0,white,white,black,0,0,dark,0xffffff,true);
  Case("bold",30,2,white,white,black,0,0,dark,0xffffff,true);
  Case("larger-word",30,0,white,white,black,0,0,dark,0xffffff,true,7);
  Case("shadow",30,0,white,white,black,0,2,light,0xffffff,true);
  Case("dark-in-white",30,0,Color.FromArgb(41,63,84),Color.FromArgb(41,63,84),Color.FromArgb(239,253,255),2,0,light,0x14426c,true);
  Case("run-of-colours",40,2,Color.FromArgb(240,234,240),Color.FromArgb(176,140,140),black,2,1,Color.FromArgb(96,180,226),0xf0b0b0,true);
  Case("untold",30,2,Color.FromArgb(244,248,251),Color.FromArgb(244,248,251),Color.FromArgb(13,23,47),1,1,light,-1,true);
  Case("named-top-colour",32,1,Color.FromArgb(0,223,223),white,black,2,0,Color.FromArgb(180,160,110),0x00dfdf,true);
  Case("not-drawn",30,2,white,white,black,2,1,dark,0xffffff,false);
  foreach(string face in new[]{"MS Gothic","\uFF2D\uFF33 \u30B4\u30B7\u30C3\u30AF","Some Face Nobody Has"})Console.WriteLine("given:"+face.Length+" "+new System.Web.Script.Serialization.JavaScriptSerializer().Serialize(new{given=FontGiven.For(face)}));
  return 0;
 }
}
