// SPDX-License-Identifier: GPL-3.0-or-later
using System;using System.Collections.Generic;using System.Drawing;using System.Drawing.Drawing2D;using System.Drawing.Text;using System.IO;
// Compiled with the reader bridge (validation/choice-look.test.cjs).
//  --groups          one JSON line per screen: which of its text lines are the options (PageLocator.OptionGroup)
//  --draw <folder>   game pictures: line.png (a line with a tool bar), menu.png (the same with two painted options), hit.png (one button)
static class ChoiceLookReplay{
    static void Say(string name,int w,int h,double bottom,params int[] v){
        var lines=new List<Rectangle>();for(int i=0;i<v.Length;i+=4)lines.Add(new Rectangle(v[i],v[i+1],v[i+2],v[i+3]));
        var picked=PageLocator.OptionGroup(lines,w,h,bottom).ConvertAll(r=>lines.IndexOf(r).ToString());Console.WriteLine(name+" "+String.Join(",",picked.ToArray()));
    }
    static void Text(Graphics g,string s,float size,float x,float y){using(var p=new GraphicsPath())using(var f=new FontFamily("Yu Gothic UI"))using(var edge=new Pen(Color.Black,4)){p.AddString(s,f,1,size,new PointF(x,y),StringFormat.GenericTypographic);g.DrawPath(edge,p);g.FillPath(Brushes.White,p);}}
    static void Screen(string file,params string[] options){
        using(var image=new Bitmap(1280,720))using(var g=Graphics.FromImage(image)){
            g.SmoothingMode=SmoothingMode.AntiAlias;using(var sky=new LinearGradientBrush(new Rectangle(0,0,1280,720),Color.SteelBlue,Color.DarkOliveGreen,60f))g.FillRectangle(sky,0,0,1280,720);
            using(var box=new SolidBrush(Color.FromArgb(28,30,48)))g.FillRectangle(box,240,540,800,130);
            for(int i=0;i<options.Length;i++){g.FillRectangle(Brushes.Indigo,370,190+i*80,540,56);Text(g,options[i],28,480,200+i*80);}
            string[] bar={"自動再生","音声再生","環境設定"};for(int i=0;i<3;i++)Text(g,bar[i],15,560+i*110,692);
            image.Save(file);
        }
    }
    static int Main(string[] a){
        if(a[0]=="--draw"){Screen(Path.Combine(a[1],"line.png"));Screen(Path.Combine(a[1],"menu.png"),"このまま話を続ける","いいから話を飛ばす");Screen(Path.Combine(a[1],"hit.png"),"屋上へ");return 0;}
        // S59: two plates one under another, the engine's tool bar below its empty text window
        Say("column",1280,720,.74,480,204,313,30,478,286,313,27,716,693,68,17,794,693,60,17,868,693,58,17);
        // S64: two plates side by side, the name plate and the line below them, small buttons at the right
        Say("row",1280,720,.72,331,248,250,57,699,252,238,54,1208,340,58,13,124,514,204,24,142,603,395,25);
        // a paragraph of a full screen text page, a settings page, a title card
        Say("paragraph",1280,720,.9,100,80,600,30,100,122,640,30,100,164,580,30);
        Say("settings",1280,720,1,100,100,200,30,100,200,220,30,100,300,210,30,700,100,120,30,700,200,130,30,900,300,125,30);
        Say("card",1280,720,1,500,330,280,40);
        return 0;
    }
}
