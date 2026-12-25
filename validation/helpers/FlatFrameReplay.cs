// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Windows.Forms;

/* 2026-12-25 S51: the opening of the game is one dark blue with nothing on it but the text. With the text left out (native/GameTextMask.cs Look) the
   picture has one colour and was thrown away as that of a window nobody can read. BitBlt gives the pictures here. */
partial class FlatFrameReplay {
 static readonly System.Collections.Generic.List<Rectangle> cells=new System.Collections.Generic.List<Rectangle>{new Rectangle(40,33,20,20),new Rectangle(60,33,20,20),new Rectangle(80,33,20,20)};
 static Color ground=Color.FromArgb(28,39,56);static bool text;
 public static bool BitBlt(IntPtr dc,int x,int y,int w,int h,IntPtr src,int sx,int sy,int rop){
  using(var g=Graphics.FromHdc(dc)){g.Clear(ground);if(text)g.FillRectangle(Brushes.White,40,40,60,6);}return true;
 }
 public static bool PrintWindow(IntPtr window,IntPtr dc,uint flags){return false;}
 static byte[] Bytes(Bitmap b){var d=b.LockBits(new Rectangle(0,0,b.Width,b.Height),ImageLockMode.ReadOnly,PixelFormat.Format32bppArgb);try{var px=new byte[b.Width*b.Height*4];Marshal.Copy(d.Scan0,px,0,px.Length);return px;}finally{b.UnlockBits(d);}}
 static bool Say(string name,bool ok){Console.WriteLine((ok?"ok   ":"FAIL ")+name);return ok;}
 static bool Whole(IntPtr window,Bitmap image,bool flat){try{return Frame(window,image,flat);}catch(OperationCanceledException){return false;}}
 [STAThread] static int Main(){
  using(var form=new Form())using(var image=new Bitmap(160,120,PixelFormat.Format32bppArgb)){
   form.ClientSize=new Size(160,120);form.Show();form.Update();bool passed=true;
   passed&=Say("one colour is no picture for who did not ask for it",!Whole(form.Handle,image,false));
   passed&=Say("the look at the letters gets it",Whole(form.Handle,image,true));var without=Bytes(image);
   text=true;passed&=Say("the game's text on the same ground",Whole(form.Handle,image,false));var with=Bytes(image);
   passed&=Say("and the two belong together",GlyphLook.Same(without,with,160,120,cells));
   ground=Color.DarkRed;Whole(form.Handle,image,false);passed&=Say("another ground: the first was no picture of the game",!GlyphLook.Same(without,Bytes(image),160,120,cells));
   return passed?0:1;
  }
 }
}
