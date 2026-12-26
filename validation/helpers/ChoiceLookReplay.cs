// SPDX-License-Identifier: GPL-3.0-or-later
using System;using System.Collections.Generic;using System.Drawing;using System.Drawing.Drawing2D;using System.Drawing.Text;using System.IO;using System.Reflection;
// Compiled with the reader bridge (validation/choice-look.test.cjs).
//  --groups          one JSON line per screen: which of its text lines are the options (PageLocator.OptionGroup)
//  --known           where the options of a script are put: the lines on the picture and what was read off some of them
//  --busy            how long asking for the options keeps the bridge's loop while the detector is reading another picture
//  --idle <models> <menu.png>   the models are let go when nothing was looked at for a while
//  --plates <picture> x,y,w,h;...   the plates the options stand on (PageLocator.Plates)
//  --draw <folder>   game pictures: line.png (a line with a tool bar), menu.png (the same with two painted options), hit.png (one button)
static class ChoiceLookReplay{
    static void Say(string name,int w,int h,double bottom,params int[] v){
        var lines=new List<Rectangle>();for(int i=0;i<v.Length;i+=4)lines.Add(new Rectangle(v[i],v[i+1],v[i+2],v[i+3]));
        var picked=PageLocator.OptionGroup(lines,w,h,bottom).ConvertAll(r=>lines.IndexOf(r).ToString());Console.WriteLine(name+" "+String.Join(",",picked.ToArray()));
    }
    static void Text(Graphics g,string s,float size,float x,float y){using(var p=new GraphicsPath())using(var f=new FontFamily("Yu Gothic UI"))using(var edge=new Pen(Color.Black,4)){p.AddString(s,f,1,size,new PointF(x,y),StringFormat.GenericTypographic);g.DrawPath(edge,p);g.FillPath(Brushes.White,p);}}
    // an 800x600 game: four short options in thin wide-set letters
    // two options in thin black letters with a white rim, over a drawing: what the 素晴らしき日々（素晴日） options look like
    static void Rimmed(string file){
        using(var im=new Bitmap(900,480,System.Drawing.Imaging.PixelFormat.Format24bppRgb))using(var g=Graphics.FromImage(im)){
            g.SmoothingMode=System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
            using(var sky=new System.Drawing.Drawing2D.LinearGradientBrush(new Rectangle(0,0,900,120),Color.FromArgb(90,140,220),Color.FromArgb(235,240,250),20f))g.FillRectangle(sky,0,0,900,480);
            for(int row=0;row<4;row++)for(int i=0;i<30;i++)using(var p=new Pen(i%2==0?Color.White:Color.FromArgb(70,60,90),i%5+2))g.DrawLine(p,i*37,row*120,i*37-90,row*120+120);
            int y=150;foreach(var text in new[]{"鏡の事を考えてた","体育館に行こう"}){using(var path=new System.Drawing.Drawing2D.GraphicsPath()){
                path.AddString(text,new FontFamily("MS Mincho"),1,18,new Point(60,y),StringFormat.GenericTypographic);
                using(var p=new Pen(Color.White,2)){p.LineJoin=System.Drawing.Drawing2D.LineJoin.Round;g.DrawPath(p,path);}g.FillPath(Brushes.Black,path);}y+=90;}
            im.Save(file);}
    }
    static void Small(string file){
        using(var image=new Bitmap(800,600))using(var g=Graphics.FromImage(image)){
            g.SmoothingMode=SmoothingMode.AntiAlias;using(var sky=new LinearGradientBrush(new Rectangle(0,0,800,600),Color.SteelBlue,Color.DarkOliveGreen,60f))g.FillRectangle(sky,0,0,800,600);
            string[] rooms={"自分の教室へ","体育館へ","高島の教室へ","屋上へ"};
            using(var f=new FontFamily("MS Mincho"))for(int i=0;i<4;i++){using(var pale=new SolidBrush(Color.FromArgb(120,255,255,255)))g.FillRectangle(pale,100,146+i*75,560,40);
                for(int k=0;k<rooms[i].Length;k++)using(var p=new GraphicsPath()){p.AddString(rooms[i].Substring(k,1),f,0,16,new PointF(180+k*27,157+i*75),StringFormat.GenericTypographic);g.FillPath(Brushes.Black,p);}}
            image.Save(file);
        }
    }
    static void Screen(string file,params string[] options){
        using(var image=new Bitmap(1280,720))using(var g=Graphics.FromImage(image)){
            g.SmoothingMode=SmoothingMode.AntiAlias;using(var sky=new LinearGradientBrush(new Rectangle(0,0,1280,720),Color.SteelBlue,Color.DarkOliveGreen,60f))g.FillRectangle(sky,0,0,1280,720);
            using(var box=new SolidBrush(Color.FromArgb(28,30,48)))g.FillRectangle(box,240,540,800,130);
            for(int i=0;i<options.Length;i++){g.FillRectangle(Brushes.Indigo,370,190+i*80,540,56);Text(g,options[i],28,480,200+i*80);}
            string[] bar={"自動再生","音声再生","環境設定"};for(int i=0;i<3;i++)Text(g,bar[i],15,560+i*110,692);
            image.Save(file);
        }
    }
    // a question without a plate over two dark plates with cut corners and a light rim; the first is lit: white, on a picture white below it
    static void Asked(string file){
        using(var image=new Bitmap(1280,720))using(var g=Graphics.FromImage(image)){
            g.Clear(Color.SlateGray);for(int x=0;x<1280;x+=24)g.FillRectangle(x/24%5<3?Brushes.White:Brushes.SaddleBrown,x,200,24,37);
            Text(g,"どうして戻ってきたのか",28,480,132);
            for(int i=0;i<2;i++){int y=173+i*66;var rim=new[]{new Point(230,y),new Point(1050,y),new Point(1070,y+16),new Point(1070,y+40),new Point(1050,y+56),new Point(230,y+56),new Point(210,y+40),new Point(210,y+16)};
                using(var fill=new SolidBrush(i==0?Color.White:Color.FromArgb(70,70,78)))g.FillPolygon(fill,rim);using(var pen=new Pen(Color.White,3))g.DrawPolygon(pen,rim);Text(g,i==0?"このまま話を続ける":"いいから話を飛ばす",28,480,y+12);}
            image.Save(file);
        }
    }
    // read: what the reader made of the line ("" when nothing); v: the line's box
    static void Known(string name,string options,string[] read,params int[] v){
        var rows=new List<PageLocator.Row>();var lines=new List<Rectangle>();var items=new List<object>();
        for(int i=0;i<read.Length;i++){var box=new Rectangle(v[i*4],v[i*4+1],v[i*4+2],v[i*4+3]);lines.Add(box);if(read[i]!="")rows.Add(new PageLocator.Row(read[i],box));}
        var place=typeof(PageLocator).GetMethod("ChoiceItems",BindingFlags.NonPublic|BindingFlags.Static);var given=new object[]{rows,new List<string>(options.Split('|')),items,new List<string>(),false,lines};
        Array.Resize(ref given,place.GetParameters().Length);place.Invoke(null,given);
        var put=items.ConvertAll(o=>o.GetType().GetProperty("text").GetValue(o,null)+"@"+o.GetType().GetProperty("y0").GetValue(o,null));put.Sort(StringComparer.Ordinal);Console.WriteLine(name+" "+String.Join(",",put.ToArray()));
    }
    // what the process holds after a look, after a while without one, and whether the next look still reads; then the same with cover mode on
    static long Held(){var p=System.Diagnostics.Process.GetCurrentProcess();return p.PrivateMemorySize64>>20;}
    static string Read(Bitmap image){double sure;using(var line=image.Clone(new Rectangle(476,196,322,46),image.PixelFormat)){var text=TextRead.Line(line,out sure);return TextDetect.Lines(image).Count>0?text:"";}}
    static int Idle(string models,string picture){
        TextDetect.ModelPath=Path.Combine(models,TextDetect.ModelName);TextRead.Open(Path.Combine(models,TextRead.ModelName));TextDetect.IdleMs=1000;
        using(var image=new Bitmap(picture)){
            Read(image);long used=Held();string device=TextDetect.Device;System.Threading.Thread.Sleep(2500);long idle=Held();string gone=TextDetect.Device;string again=Read(image);
            TextDetect.Warm(1280,720,delegate{return true;});System.Threading.Thread.Sleep(2500);string cover=TextDetect.Device;
            Console.WriteLine("IDLE "+used+" "+idle+" "+device+" "+(gone==""?"released":gone)+" "+(cover==""?"released":"kept")+" "+again);
        }
        return 0;
    }
    static int Main(string[] a){
        if(a[0]=="--draw"){Asked(Path.Combine(a[1],"asked.png"));Screen(Path.Combine(a[1],"line.png"));Screen(Path.Combine(a[1],"menu.png"),"このまま話を続ける","いいから話を飛ばす");Screen(Path.Combine(a[1],"hit.png"),"屋上へ");Screen(Path.Combine(a[1],"quiet.png"),"シロが戻ってきてよかった","クロが戻ってきてよかった");Small(Path.Combine(a[1],"small.png"));Rimmed(Path.Combine(a[1],"rimmed.png"));return 0;}
        if(a[0]=="--plates"){using(var image=new Bitmap(a[1])){
            var boxes=new List<Rectangle>();foreach(var one in a[2].Split(';')){var v=Array.ConvertAll(one.Split(','),Int32.Parse);boxes.Add(new Rectangle(v[0],v[1],v[2],v[3]));}
            var plates=PageLocator.Plates(image,boxes);Console.WriteLine("PLATES "+(plates==null?"none":String.Join(";",plates.ConvertAll(p=>p.Left+","+p.Top+","+p.Right+","+p.Bottom).ToArray())));return 0;}}
        if(a[0]=="--idle"){Console.OutputEncoding=System.Text.Encoding.UTF8;return Idle(a[1],a[2]);}
        if(a[0]=="--moment"){
            // one sample every 80 ms: shade of the background, shade of the menu's place, how many places a petal covers
            Func<string,Func<int,int[]>,int,string> play=(name,at,n)=>{var m=new PageLocator.Moment();var o=name;for(int i=0;i<n;i++){var v=at(i);var p=new byte[3600];for(int c=0;c<3600;c++)p[c]=(byte)(c%80>20&&c%80<60&&c/80>10&&c/80<20?v[1]:v[0]);
                for(int k=0;k<v[2];k++)p[(k*37+i*91)%3600]=250;if(m.Ripe(p,i*80)){m.Done(p);o+=" "+i;}}return o;};
            Console.WriteLine(play("still",i=>new[]{50,50,0},40));Console.WriteLine(play("menu",i=>new[]{50,i<20?50:120,0},40));Console.WriteLine(play("fade",i=>new[]{50,i<20?50:Math.Min(120,50+(i-20)*10),0},40));
            Console.WriteLine(play("petals",i=>new[]{50,i<23?50:120,40},40));Console.WriteLine(play("blink",i=>new[]{50,i/2%2==0?50:120,0},120).Split(' ').Length<=8?"blink few":"blink often");return 0;}
        if(a[0]=="--pace"){
            // pictures taken in ten seconds: (how long one takes, a line is up, a menu comes up after five seconds)
            Func<long,bool,bool,int> count=(copy,line,menu)=>{var m=new PageLocator.Moment();m.Done(new byte[3600]);int n=0;for(long ms=0;ms<10000;n++){var p=new byte[3600];if(menu&&ms>=5000)for(int c=1000;c<1400;c++)p[c]=(byte)Math.Min(200,(ms-5000)/3+20);
                if(m.Ripe(p,ms)){m.Done(p);m.Settled();}ms+=copy+PageLocator.Pause(ms,line,m.Coming,copy);}return n;};
            Console.WriteLine(count(4,true,false)+" "+count(4,true,true)+" "+count(4,false,false)+" "+count(20,true,false)+" "+count(20,false,false));return 0;}
        if(a[0]=="--busy"){
            var gate=typeof(TextDetect).GetField("Gate",BindingFlags.Static|BindingFlags.NonPublic).GetValue(null);
            var held=new System.Threading.ManualResetEvent(false);var done=new System.Threading.ManualResetEvent(false);
            new System.Threading.Thread(()=>{lock(gate){held.Set();done.WaitOne(3000);}}){IsBackground=true}.Start();held.WaitOne();
            var locator=new PageLocator(m=>{});var clock=System.Diagnostics.Stopwatch.StartNew();
            locator.RequestChoices(new IntPtr(1),new List<string>{"はい","いいえ"},false,true);
            Console.WriteLine(clock.ElapsedMilliseconds);locator.Dispose();done.Set();return 0;}
        if(a[0]=="--known"){Console.OutputEncoding=System.Text.Encoding.UTF8;
            // four options in a wide-set serif, the tool bar's label under them; then a picture on which only three lines were found
            string rooms="自分の教室へ|体育館へ|高島の教室へ|屋上へ";
            Known("four",rooms,new[]{"白分の教室へ","休市館へ","高島の教室へ","","SAVE"},229,201,264,32,228,295,171,35,228,393,263,31,228,490,81,29,240,735,69,25);
            Known("three",rooms,new[]{"白分の教室へ","",""},179,157,207,25,177,231,137,27,178,315,205,24);
            return 0;
        }
        // S59: two plates one under another, the engine's tool bar below its empty text window
        Say("column",1280,720,.74,480,204,313,30,478,286,313,27,716,693,68,17,794,693,60,17,868,693,58,17);
        // S64: two plates side by side, the name plate and the line below them, small buttons at the right
        Say("row",1280,720,.72,331,248,250,57,699,252,238,54,1208,340,58,13,124,514,204,24,142,603,395,25);
        // a paragraph of a full screen text page, a settings page, a title card
        Say("paragraph",1280,720,.9,100,80,600,30,100,122,640,30,100,164,580,30);
        Say("settings",1280,720,1,100,100,200,30,100,200,220,30,100,300,210,30,700,100,120,30,700,200,130,30,900,300,125,30);
        // a confirmation: two buttons, its question and a box to tick around them in other sizes, a tool bar in small letters above
        Say("confirm",1280,720,.78,508,352,66,31,680,352,109,32,479,299,313,30,436,400,178,20,9,22,86,20,541,20,22,9,787,23,166,16,1099,16,165,26);
        Say("card",1280,720,1,500,330,280,40);
        return 0;
    }
}
