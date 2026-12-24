// SPDX-License-Identifier: GPL-3.0-or-later
// One bounded request per new dialogue, never a render-loop OCR task. C# 5.
using System;using System.Collections.Generic;using System.Drawing;using System.Drawing.Imaging;using System.IO;using System.Linq;using System.Runtime.InteropServices;using System.Text;using System.Web.Script.Serialization;using Windows.Globalization;using Windows.Graphics.Imaging;using Windows.Media.Ocr;using Windows.Storage.Streams;
using System.Diagnostics;
using System.Threading;
public static class GameStyleProbe{
 [StructLayout(LayoutKind.Sequential)]struct Rect{public int L,T,R,B;}
 [DllImport("user32.dll")]static extern bool GetClientRect(IntPtr h,out Rect r);
 [DllImport("user32.dll")]static extern bool IsWindow(IntPtr h);
 [DllImport("user32.dll")]static extern bool IsIconic(IntPtr h);
 [DllImport("user32.dll")]static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")]static extern IntPtr GetAncestor(IntPtr h,uint flags);
 [DllImport("user32.dll")]static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);
 static readonly JavaScriptSerializer Json=new JavaScriptSerializer();static OcrEngine Engine;
 static double N(Dictionary<string,object>d,string k,double fallback){object v;double n;return d.TryGetValue(k,out v)&&Double.TryParse(Convert.ToString(v),out n)?n:fallback;}
 static T Await<T>(Windows.Foundation.IAsyncOperation<T> op){var end=DateTime.UtcNow.AddSeconds(5);try{while(op.Status==Windows.Foundation.AsyncStatus.Started){if(DateTime.UtcNow>end){op.Cancel();throw new Exception("timeout");}System.Threading.Thread.Sleep(10);}return op.GetResults();}finally{op.Close();}}
 static string Normalize(string s){return new string((s??"").Normalize(NormalizationForm.FormKC).Where(Char.IsLetterOrDigit).ToArray());}
 static double Match(string text,string source){string a=Normalize(text),b=Normalize(source);if(a.Length<4||b.Length<4)return 0;a=a.Substring(0,Math.Min(a.Length,400));b=b.Substring(0,Math.Min(b.Length,2000));int[] p=new int[b.Length+1],c=new int[b.Length+1];foreach(char x in a){for(int j=0;j<b.Length;j++)c[j+1]=x==b[j]?p[j]+1:Math.Max(p[j+1],c[j]);var swap=p;p=c;c=swap;Array.Clear(c,0,c.Length);}return p[b.Length]/(double)Math.Min(a.Length,b.Length);}
 sealed class Word{public string Text;public Rectangle Box;}
 static List<Word> SourcePixels(List<Word> words,Rectangle region,double scale){
  return words.Select(w=>new Word{Text=w.Text,Box=Rectangle.FromLTRB(
   region.Left+(int)Math.Floor(w.Box.Left/scale),region.Top+(int)Math.Floor(w.Box.Top/scale),
   region.Left+(int)Math.Ceiling(w.Box.Right/scale),region.Top+(int)Math.Ceiling(w.Box.Bottom/scale))}).ToList();
 }
 static double Median(IEnumerable<double> values){var a=values.OrderBy(x=>x).ToArray();return a.Length==0?0:a[a.Length/2];}
 // Flood the pixels connected to the outer word-box background first. A white glyph fill on a white
 // background is still separate when enclosed by its dark outline; rejecting by RGB contrast loses that fill.
 // A flood keeps its seed colour, so anti-alias gradients cannot drift into the outline. Candidate area is
 // penalized by background contact; using only contact ratio mistakes enclosed background holes for a thin fill.
 sealed class Band{public Dictionary<int,int> Counts=new Dictionary<int,int>();public Dictionary<int,long[]> Sums=new Dictionary<int,long[]>();public Dictionary<int,int> Touches=new Dictionary<int,int>();}
 // The outline the same glyphs were drawn with (the ring between the fill and the background), from the last Ink call; null when none.
 [ThreadStatic]static string LastEdge;
 // What the same glyphs stand on: the mean of the pixels around the words (the dialogue box, or the picture behind the text); null when unknown.
 // The caller decides with it whether the measured fill can be the text at all (a fill that does not stand out from its background is not).
 [ThreadStatic]static string LastBack;
 // A broad outline can win the pixel count around a thin stroke. Count cross-sections
 // through the same OCR words: edge-fill-edge encloses the fill regardless of luminance.
 static bool SecondColorIsInside(byte[] px,int width,int height,List<Word> words,Color fill,Color edge){
  const int fillRun=1,edgeRun=2;
  int insideFill=0,insideEdge=0;
  Action<int,int,int> scan=(start,step,length)=>{
   int first=0,current=0,runs=0,gap=0;
   for(int i=0,o=start;i<=length;i++,o+=step){
    int next=0;
    if(i<length){
     int r=px[o+2],g=px[o+1],b=px[o];
     int f=Math.Abs(r-fill.R)+Math.Abs(g-fill.G)+Math.Abs(b-fill.B);
     int e=Math.Abs(r-edge.R)+Math.Abs(g-edge.G)+Math.Abs(b-edge.B);
     if(Math.Min(f,e)<=60)next=f<e?fillRun:edgeRun;
    }
    if(next==0){
     if(++gap<2 && i<length)continue; // allow one antialias pixel between colours
     if(runs>=3 && first==current){
      if(first==fillRun)insideEdge++;else insideFill++;
     }
     first=current=runs=0;
     continue;
    }
    gap=0;if(next==current)continue;
    if(first==0)first=next;
    current=next;runs++;
   }
  };
  foreach(var word in words){
   var box=Rectangle.Intersect(new Rectangle(0,0,width,height),Rectangle.Inflate(word.Box,2,2));
   for(int y=box.Top;y<box.Bottom;y++)scan((y*width+box.Left)*4,4,box.Width);
   for(int x=box.Left;x<box.Right;x++)scan((box.Top*width+x)*4,width*4,box.Height);
  }
  return insideEdge>=12 && insideEdge>2*insideFill;
 }
 static string Ink(Bitmap image,List<Word> words){string top,bottom;return Ink(image,words,out top,out bottom);}
 static string Ink(Bitmap image,List<Word> words,out string gradientTop,out string gradientBottom){
  gradientTop=gradientBottom=null;LastEdge=null;LastBack=null;var bands=Enumerable.Range(0,8).Select(i=>new Band()).ToArray();
  int w=image.Width,h=image.Height;var px=new byte[w*h*4];var data=image.LockBits(new Rectangle(0,0,w,h),ImageLockMode.ReadOnly,PixelFormat.Format32bppArgb);
  try{for(int y=0;y<h;y++)Marshal.Copy(IntPtr.Add(data.Scan0,y*data.Stride),px,y*w*4,w*4);}finally{image.UnlockBits(data);}
  var bins=new Dictionary<int,int>();var sums=new Dictionary<int,long[]>();var touches=new Dictionary<int,int>();long[] back=new long[4];
  foreach(var word in words){var b=Rectangle.Intersect(new Rectangle(0,0,w,h),Rectangle.Inflate(word.Box,3,3));if(b.Width<5||b.Height<5)continue;
   int bw=b.Width,bh=b.Height;var bg=new bool[bw*bh];var seeds=new int[bw*bh];var q=new Queue<int>();
   Action<int> seed=i=>{if(!bg[i]){bg[i]=true;seeds[i]=((b.Top+i/bw)*w+b.Left+i%bw)*4;q.Enqueue(i);back[0]+=px[seeds[i]+2];back[1]+=px[seeds[i]+1];back[2]+=px[seeds[i]];back[3]++;}};
   for(int x=0;x<bw;x++){seed(x);seed((bh-1)*bw+x);}for(int y=0;y<bh;y++){seed(y*bw);seed(y*bw+bw-1);}
   while(q.Count>0){int i=q.Dequeue(),x=i%bw,y=i/bw,o=seeds[i];foreach(int j in new[]{x>0?i-1:-1,x+1<bw?i+1:-1,y>0?i-bw:-1,y+1<bh?i+bw:-1}){if(j<0||bg[j])continue;int p=((b.Top+j/bw)*w+b.Left+j%bw)*4;if(Math.Abs(px[o]-px[p])+Math.Abs(px[o+1]-px[p+1])+Math.Abs(px[o+2]-px[p+2])<=42){bg[j]=true;seeds[j]=o;q.Enqueue(j);}}}
   for(int y=1;y<bh-1;y++)for(int x=1;x<bw-1;x++){int i=y*bw+x;if(bg[i])continue;int o=((b.Top+y)*w+b.Left+x)*4,R=px[o+2],G=px[o+1],B=px[o];
    int flat=0;foreach(int j in new[]{i-1,i+1,i-bw,i+bw}){int p=((b.Top+j/bw)*w+b.Left+j%bw)*4;if(Math.Abs(R-px[p+2])+Math.Abs(G-px[p+1])+Math.Abs(B-px[p])<36)flat++;}if(flat<2)continue;
    bool near=false;for(int dy=-1;dy<=1&&!near;dy++)for(int dx=-1;dx<=1;dx++){int nx=x+dx,ny=y+dy;if(nx>=0&&nx<bw&&ny>=0&&ny<bh&&bg[ny*bw+nx]){near=true;break;}}
    int key=(R/16<<8)|(G/16<<4)|(B/16);if(!bins.ContainsKey(key)){bins[key]=0;sums[key]=new long[3];touches[key]=0;}bins[key]++;sums[key][0]+=R;sums[key][1]+=G;sums[key][2]+=B;if(near)touches[key]++;
    double t=((b.Top+y)-word.Box.Top)/(double)Math.Max(1,word.Box.Height-1);if(t>=0&&t<=1){var band=bands[Math.Min(7,(int)(t*8))];if(!band.Counts.ContainsKey(key)){band.Counts[key]=0;band.Sums[key]=new long[3];band.Touches[key]=0;}band.Counts[key]++;band.Sums[key][0]+=R;band.Sums[key][1]+=G;band.Sums[key][2]+=B;if(near)band.Touches[key]++;}
   }
  }
  if(back[3]>0)LastBack=String.Format("#{0:x2}{1:x2}{2:x2}",back[0]/back[3],back[1]/back[3],back[2]/back[3]);
  if(bins.Count==0)return null;
  // Background seen through closed strokes (the counters of 口, 目) is not ink: on a black box with a black outline it outnumbered
  // the thin grey fill and came out as the text colour (live ファタモルガーナの館 2026-11-19). Hollow text, a fill in the background
  // colour inside an outline, keeps it: there the enclosed area is at least as large as the strokes around it.
  if(back[3]>0){Func<int,bool> like=k=>{var e=sums[k];int c=bins[k];return Math.Abs(e[0]/c-back[0]/back[3])+Math.Abs(e[1]/c-back[1]/back[3])+Math.Abs(e[2]/c-back[2]/back[3])<60;};int other=bins.Where(p=>!like(p.Key)).Select(p=>p.Value).DefaultIfEmpty(0).Max();if(other>=12)foreach(int k in bins.Keys.Where(k=>like(k)&&bins[k]*10<other*6).ToList()){bins.Remove(k);}}
  if(bins.Count==0)return null;int top=bins.Values.Max();if(top<12)return null;
  int best=bins.Where(p=>p.Value>=Math.Max(12,top/5)).OrderByDescending(p=>p.Value-2*touches[p.Key]).ThenByDescending(p=>p.Value).First().Key,count=bins[best];var s=sums[best];Gradient(bands,out gradientTop,out gradientBottom);
  {int edgeKey=-1,edgeCount=0;foreach(var p in bins){if(p.Key==best||p.Value<Math.Max(12,count/6))continue;var e=sums[p.Key];if(back[3]>0&&Math.Abs(e[0]/p.Value-back[0]/back[3])+Math.Abs(e[1]/p.Value-back[1]/back[3])+Math.Abs(e[2]/p.Value-back[2]/back[3])<90)continue; /* the background seen inside closed strokes */if(Math.Abs(e[0]/p.Value-s[0]/count)+Math.Abs(e[1]/p.Value-s[1]/count)+Math.Abs(e[2]/p.Value-s[2]/count)<120)continue;if(p.Value>edgeCount){edgeCount=p.Value;edgeKey=p.Key;}}
   if(edgeKey>=0){var e=sums[edgeKey];
    var fill=Color.FromArgb((int)(s[0]/count),(int)(s[1]/count),(int)(s[2]/count));
    var edge=Color.FromArgb((int)(e[0]/edgeCount),(int)(e[1]/edgeCount),(int)(e[2]/edgeCount));
    // When the backdrop itself resembles a candidate it can close a false ring.
    if(gradientTop==null && back[3]>0 && Math.Abs(fill.R-back[0]/back[3])+Math.Abs(fill.G-back[1]/back[3])+Math.Abs(fill.B-back[2]/back[3])>=90 &&
       SecondColorIsInside(px,w,h,words,fill,edge)){
     LastEdge=String.Format("#{0:x2}{1:x2}{2:x2}",fill.R,fill.G,fill.B);s=e;count=edgeCount;
    }else LastEdge=String.Format("#{0:x2}{1:x2}{2:x2}",edge.R,edge.G,edge.B);}}
  return String.Format("#{0:x2}{1:x2}{2:x2}",s[0]/count,s[1]/count,s[2]/count);
 }
 // Fit a vertical two-stop gradient to per-height fill candidates, after the same background flood as solid ink.
 // Reject uneven/unsupported band coverage and nonlinear fits rather than invent a gradient from a background.
 static void Gradient(Band[] bands,out string top,out string bottom){
  top=bottom=null;var points=new List<double[]>();double[] previous=null;
  for(int i=0;i<bands.Length;i++){var band=bands[i];if(band.Counts.Count==0)continue;int max=band.Counts.Values.Max();if(max<8)continue;
   var choices=band.Counts.Where(p=>p.Value>=Math.Max(8,max/8)&&(previous==null||Enumerable.Range(0,3).Sum(c=>Math.Abs(band.Sums[p.Key][c]/(double)p.Value-previous[c]))<144)).OrderByDescending(p=>p.Value-2*band.Touches[p.Key]).ThenByDescending(p=>p.Value).ToArray();if(choices.Length==0)continue;int key=choices[0].Key;
   int n=band.Counts[key];if(n-2*band.Touches[key]<4)continue;var sum=band.Sums[key];previous=new[]{sum[0]/(double)n,sum[1]/(double)n,sum[2]/(double)n};points.Add(new[]{(i+.5)/8,previous[0],previous[1],previous[2]});}
  if(points.Count<6||points[0][0]>.2||points[points.Count-1][0]<.8)return;
  // Sparse horizontal strokes can let the outline win one height band. Require a six-band consensus,
  // then fit only those bands; do not relax the residual until an outline looks like a gradient.
  List<double[]> consensus=null;
  for(int i=0;i<points.Count;i++)for(int j=i+1;j<points.Count;j++){var a0=points[i];var b0=points[j];if(b0[0]-a0[0]<.4)continue;
   var inliers=points.Where(p=>Enumerable.Range(1,3).Sum(c=>Math.Abs(p[c]-a0[c]-(b0[c]-a0[c])*(p[0]-a0[0])/(b0[0]-a0[0])))<36).ToList();
   if(consensus==null||inliers.Count>consensus.Count)consensus=inliers;}
  if(consensus==null||consensus.Count<6||consensus[0][0]>.2||consensus[consensus.Count-1][0]<.8)return;points=consensus;
  double mt=points.Average(p=>p[0]),den=points.Sum(p=>(p[0]-mt)*(p[0]-mt));var a=new double[3];var b=new double[3];double residual=0,contrast=0;
  for(int c=0;c<3;c++){int ch=c+1;double mean=points.Average(p=>p[ch]);b[c]=points.Sum(p=>(p[0]-mt)*(p[ch]-mean))/den;a[c]=mean-b[c]*mt;contrast+=Math.Abs(b[c]);residual+=points.Sum(p=>Math.Pow(p[ch]-a[c]-b[c]*p[0],2));}
  if(contrast<32||Math.Sqrt(residual/(points.Count*3))>10)return;
  Func<double[],string> hex=v=>"#"+String.Concat(v.Select(x=>((int)Math.Round(Math.Max(0,Math.Min(255,x)))).ToString("x2")));
  top=hex(a);bottom=hex(a.Select((v,i)=>v+b[i]).ToArray());
 }
 static void GradientSelfTest(){
  foreach(var colors in new[]{new[]{Color.White,Color.FromArgb(120,160,220)},new[]{Color.FromArgb(170,225,255),Color.FromArgb(80,120,180)}})
  using(var image=OpaqueBitmap(600,120))using(var g=Graphics.FromImage(image))using(var path=new System.Drawing.Drawing2D.GraphicsPath())using(var font=new FontFamily("Meiryo")){
   g.Clear(Color.FromArgb(30,35,40));g.SmoothingMode=System.Drawing.Drawing2D.SmoothingMode.AntiAlias;path.AddString("原文色の検査です",font,0,46,new PointF(20,20),StringFormat.GenericDefault);var bounds=path.GetBounds();
   using(var pen=new Pen(Color.Black,4)){pen.LineJoin=System.Drawing.Drawing2D.LineJoin.Round;g.DrawPath(pen,path);}using(var brush=new System.Drawing.Drawing2D.LinearGradientBrush(bounds,colors[0],colors[1],90f))g.FillPath(brush,path);
   string top,bottom;Ink(image,new List<Word>{new Word{Text="原文色の検査です",Box=Rectangle.Ceiling(bounds)}},out top,out bottom);
   if(top==null||bottom==null)throw new Exception("Gradient was not detected: "+colors[0]+" -> "+colors[1]);Color t=ColorTranslator.FromHtml(top),b=ColorTranslator.FromHtml(bottom);
   if(Math.Abs(t.R-colors[0].R)+Math.Abs(t.G-colors[0].G)+Math.Abs(t.B-colors[0].B)>65||Math.Abs(b.R-colors[1].R)+Math.Abs(b.G-colors[1].G)+Math.Abs(b.B-colors[1].B)>65)throw new Exception("Gradient endpoints mismatch: "+top+" "+bottom);
  }
  using(var image=OpaqueBitmap(300,100))using(var g=Graphics.FromImage(image))using(var font=new Font("Meiryo",30)){g.Clear(Color.Black);g.DrawString("原文の検査",font,Brushes.White,10,10);string top,bottom;Ink(image,new List<Word>{new Word{Text="原文の検査",Box=new Rectangle(10,20,240,45)}},out top,out bottom);if(top!=null)throw new Exception("Solid text falsely identified as a gradient");}
 }
 // The recorded boxes of OcrGeometry.cs: the rows have to come out where the game drew them.
 static void OcrAngleSelfTest(){
  double[][] first=OcrGeometry.SampleFirstRow,second=OcrGeometry.SampleSecondRow;
  Func<double[][],List<Word>> line=boxes=>boxes.Select(b=>new Word{Text="字",Box=new Rectangle((int)b[0],(int)b[1],(int)b[2],(int)b[3])}).ToList();
  var rows=Rows(new List<List<Word>>{line(first),line(second)},-5,1600,900,false).Select(r=>r.Select(w=>w.Box).Aggregate(Rectangle.Union)).ToArray();
  if(rows.Length!=2)throw new Exception("FAIL OCR angle: rows="+rows.Length);
  if(Math.Abs(rows[0].Left-363)>6||Math.Abs(rows[0].Top-729)>6||Math.Abs(rows[0].Right-677)>6||Math.Abs(rows[1].Top-777)>6||Math.Abs(rows[1].Left-363)>6)
   throw new Exception("FAIL OCR angle -5: the dialogue rows are not where the game drew them: "+rows[0]+" "+rows[1]);
  if(rows[0].Height>36)throw new Exception("FAIL OCR angle -5: a horizontal row came out "+rows[0].Height+" px high");
  var level=Rows(new List<List<Word>>{line(first)},0,1600,900,false)[0].Select(w=>w.Box).Aggregate(Rectangle.Union);
  if(level.Left!=335||level.Top!=689)throw new Exception("FAIL OCR angle 0: boxes of an upright picture must stay as they are: "+level);
 }
 static void InkSelfTest(){
  // Thin stems with more outline than fill, in both polarities.
  foreach(var fill in new[]{Color.White,Color.Black})using(var image=OpaqueBitmap(160,48))using(var g=Graphics.FromImage(image)){
   Color edge=fill==Color.White?Color.Black:Color.White;
   g.Clear(Color.SteelBlue);
   using(var border=new SolidBrush(edge))using(var stem=new SolidBrush(fill)){
    for(int x=10;x<144;x+=16){g.FillRectangle(border,x,6,10,34);g.FillRectangle(stem,x+4,10,2,26);}
   }
   string actual=Ink(image,new List<Word>{new Word{Text="川",Box=new Rectangle(10,6,138,34)}});
   if(actual==null||LastEdge==null||ColorTranslator.FromHtml(actual).ToArgb()!=fill.ToArgb()||ColorTranslator.FromHtml(LastEdge).ToArgb()!=edge.ToArgb())
    throw new Exception("Thin stem fill/edge mismatch: "+actual+"/"+LastEdge);
  }
  var cases=new[]{new[]{Color.White,Color.White,Color.Black},new[]{Color.FromArgb(22,30,45),Color.White,Color.Black},new[]{Color.White,Color.Black,Color.White},new[]{Color.FromArgb(22,30,45),Color.FromArgb(187,238,255),Color.Black},new[]{Color.White,Color.FromArgb(200,20,30),Color.Transparent},/* 2026-11-19 素晴らしき日々: white text with a dark outline over a light blue sky */new[]{Color.FromArgb(120,170,230),Color.White,Color.FromArgb(16,16,24)},new[]{Color.FromArgb(190,215,240),Color.FromArgb(250,250,250),Color.Black},/* the same game's real text (frame of the user's recording): black with a white edge on #799ebe */new[]{Color.FromArgb(121,158,190),Color.Black,Color.White},/* dark text on a light text box, no outline */new[]{Color.FromArgb(240,236,225),Color.FromArgb(40,36,48),Color.Transparent}};
  foreach(var weight in new[]{FontStyle.Regular,FontStyle.Bold})foreach(var colors in cases)using(var image=OpaqueBitmap(420,100))using(var g=Graphics.FromImage(image))using(var path=new System.Drawing.Drawing2D.GraphicsPath())using(var font=new FontFamily("Meiryo")){
   g.Clear(colors[0]);g.SmoothingMode=System.Drawing.Drawing2D.SmoothingMode.AntiAlias;path.AddString("原文色の検査",font,(int)weight,38,new PointF(20,20),StringFormat.GenericDefault);if(colors[2].A>0)using(var pen=new Pen(colors[2],4)){pen.LineJoin=System.Drawing.Drawing2D.LineJoin.Round;g.DrawPath(pen,path);}using(var brush=new SolidBrush(colors[1]))g.FillPath(brush,path);
   string result=Ink(image,new List<Word>{new Word{Text="原文色の検査",Box=Rectangle.Ceiling(path.GetBounds())}});Color actual=result==null?Color.Transparent:ColorTranslator.FromHtml(result);if(result==null||Math.Abs(actual.R-colors[1].R)+Math.Abs(actual.G-colors[1].G)+Math.Abs(actual.B-colors[1].B)>60)throw new Exception("Text fill colour mismatch: expected "+ColorTranslator.ToHtml(colors[1])+", got "+result);
   bool outlined=colors[2].A>0&&Math.Abs(colors[2].R-colors[0].R)+Math.Abs(colors[2].G-colors[0].G)+Math.Abs(colors[2].B-colors[0].B)>120&&Math.Abs(colors[2].R-colors[1].R)+Math.Abs(colors[2].G-colors[1].G)+Math.Abs(colors[2].B-colors[1].B)>120;
   if(outlined){Color edge=LastEdge==null?Color.Transparent:ColorTranslator.FromHtml(LastEdge);if(LastEdge==null||Math.Abs(edge.R-colors[2].R)+Math.Abs(edge.G-colors[2].G)+Math.Abs(edge.B-colors[2].B)>110)throw new Exception("Text outline colour mismatch: expected "+ColorTranslator.ToHtml(colors[2])+", got "+LastEdge);}
   else if(colors[2].A==0&&LastEdge!=null)throw new Exception("An outline was reported for plain text: "+LastEdge);
   {Color bk=LastBack==null?Color.Transparent:ColorTranslator.FromHtml(LastBack);if(LastBack==null||Math.Abs(bk.R-colors[0].R)+Math.Abs(bk.G-colors[0].G)+Math.Abs(bk.B-colors[0].B)>60)throw new Exception("Text background colour mismatch: expected "+ColorTranslator.ToHtml(colors[0])+", got "+LastBack);}
  }
 }
 // GDI capture writes BGR pixels but may leave the reserved alpha byte at zero. Treat the
 // capture as opaque before DrawImage/PNG encoding, or a visible game becomes an empty OCR image.
 static Bitmap OpaqueBitmap(int width,int height){return new Bitmap(width,height,PixelFormat.Format32bppRgb);}
 static Bitmap RegionImage(Bitmap full,Rectangle region,double scale){
  var image=OpaqueBitmap(Math.Max(1,(int)(region.Width*scale)),Math.Max(1,(int)(region.Height*scale)));
  try{using(var g=Graphics.FromImage(image))g.DrawImage(full,new Rectangle(0,0,image.Width,image.Height),region,GraphicsUnit.Pixel);return image;}catch{image.Dispose();throw;}
 }
 static void CaptureImageSelfTest(){
  using(var full=OpaqueBitmap(100,60)){
   var bits=full.LockBits(new Rectangle(0,0,100,60),ImageLockMode.WriteOnly,full.PixelFormat);
   try{var row=new byte[400];for(int x=0;x<100;x++){row[x*4]=180;row[x*4+1]=230;row[x*4+2]=250;row[x*4+3]=0;}for(int y=0;y<60;y++)Marshal.Copy(row,0,IntPtr.Add(bits.Scan0,y*bits.Stride),row.Length);}finally{full.UnlockBits(bits);}
   foreach(double scale in new[]{1.0,.5})using(var image=RegionImage(full,new Rectangle(10,10,80,40),scale))using(var memory=new MemoryStream()){
    image.Save(memory,ImageFormat.Png);memory.Position=0;using(var decoded=new Bitmap(memory)){var p=decoded.GetPixel(decoded.Width/2,decoded.Height/2);if(p.A!=255||Math.Abs(p.R-250)>1||Math.Abs(p.G-230)>1||Math.Abs(p.B-180)>1)throw new Exception("GDI pixels lost during OCR image preparation");}
   }
  }
 }
 static string CaptureReport;
 /* which read gave the picture of the last window-mode request (the manual calibration trace prints it) */
 static string CaptureUsed;
 static readonly WgcStyleFrames WindowFrames=new WgcStyleFrames(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"MeguLitWgcShot.exe"));
 static CaptureSchedule.FrameGroup windowBudget;
 static long budgetLine;
 public static object Probe(Dictionary<string,object>d){
  CaptureReport=null;CaptureUsed=null;CaptureSchedule.Diagnostic=message=>CaptureReport=message;
  long hwnd=(long)N(d,"hwnd",0),pid=(long)N(d,"pid",0);IntPtr target=new IntPtr(hwnd);uint actual;Rect client;
  if(!IsWindow(target)||GetWindowThreadProcessId(target,out actual)==0||actual!=pid||!GetClientRect(target,out client))throw new Exception("target changed");
  uint foregroundPid;GetWindowThreadProcessId(GetForegroundWindow(),out foregroundPid);uint overlayPid=(uint)N(d,"overlayPid",0);
  // Background test rigs (MEGULIT_NO_HOTKEYS=1: a second copy that never owns the foreground) measure a game kept behind other windows; the capture is the game window's own surface either way.
  bool rig=Environment.GetEnvironmentVariable("MEGULIT_NO_HOTKEYS")=="1";
  if(IsIconic(target)||(!rig&&GetAncestor(GetForegroundWindow(),2)!=GetAncestor(target,2)&&(overlayPid==0||foregroundPid!=overlayPid)))throw new Exception("game not foreground; measurement deferred");
  int width=client.R,height=client.B;if(width<100||height<100||width>16384||height>16384)throw new Exception("invalid client size");
  bool scanUi=d.ContainsKey("mode")&&Convert.ToString(d["mode"])=="screen-text";
  string source=scanUi?"":Convert.ToString(d["source"]);if(source.Length>4000)throw new Exception("source too long");
  var region=Rectangle.Intersect(new Rectangle(0,0,width,height),new Rectangle((int)(width*N(d,"scanX",0)/100),(int)(height*N(d,"scanY",40)/100),(int)(width*N(d,"scanWidth",100)/100),(int)(height*N(d,"scanHeight",60)/100)));
  if(region.Width<20||region.Height<20)throw new Exception("empty region");
  // Automatic reads use only the game window. Limit raster memory before allocating the OCR bitmap.
  if((long)width*height>36000000)throw new Exception("capture budget exceeded");
  using(var full=OpaqueBitmap(width,height)){
   if(d.ContainsKey("automatic")&&true.Equals(d["automatic"])){
    bool wgc=d.ContainsKey("windowPicture")&&Equals(d["windowPicture"],"wgc");
    var schedule=CaptureSchedule.For(target);
    long generation=(long)N(d,"lineGeneration",0),cutoff=WgcStyleFrames.ObservedAt(N(d,"lineAgeMs",0));
    if(wgc&&(windowBudget==null||budgetLine!=generation||windowBudget.Epoch!=schedule.Epoch)){
     windowBudget=new CaptureSchedule.FrameGroup(schedule.Epoch,2);budgetLine=generation; // text may still be typing on the first read
    }
    object result=null;
    bool ok=schedule.Run(CaptureSchedule.Use.Style,delegate{
     if(wgc){
      object started;d.TryGetValue("gameStarted",out started);
      if(!WindowFrames.Read(target,(int)pid,Convert.ToString(started),generation,cutoff,full))throw new OperationCanceledException("no current WGC frame");
      CaptureUsed="wgc";
     }else{
      if(!GameCapture.ScheduledBlt(target,full))return false;
      result=Measure(full,region,source,width,height,!scanUi,scanUi);
     }
     return true;
    },group:wgc?windowBudget:null);
    if(!ok)throw new OperationCanceledException(CaptureReport??"automatic style capture deferred");
    // The WGC bitmap is already owned by this probe; running OCR does not need the shared capture mutex.
    return wgc?Measure(full,region,source,width,height,!scanUi,scanUi):result;
   }
   if(scanUi){if(!GameCapture.Into(target,full,3,false))throw new Exception("capture deferred");return Measure(full,region,"",width,height,false,true);}
   /* 2026-11-19 captureMode "window": the game window alone, no screen fallback, so MeguLit hides nothing for it (calibration: the Alt+T menu and the subtitle blinked on every sample) */string captureMode=Convert.ToString(d.ContainsKey("captureMode")?d["captureMode"]:null);if(captureMode=="window"){
    /* 2026-12-03: a calibration the user starts reads the window's own surface through Windows.Graphics.Capture first when the game's profile says so (capture.manualWindowPicture 'wgc', sent as windowPicture; GameCapture.WgcInto says why): 魔法少女ノ魔女裁判 gave the window-DC read the picture of its first read for the whole session, so 校准当前句 looked for the line in an old frame every time. Without the helper, or when it gives no picture (no WGC on this Windows, the window minimised or on a hidden desktop), the read is the window DC as before. */
    GameCapture.WgcStagesFile=d.ContainsKey("captureStages")?Convert.ToString(d["captureStages"]):null;
    CaptureUsed=GameCapture.WindowPicture(target,full,d.ContainsKey("manual")&&true.Equals(d["manual"])&&d.ContainsKey("windowPicture")&&Convert.ToString(d["windowPicture"])=="wgc",d.ContainsKey("manual")&&true.Equals(d["manual"]));if(CaptureUsed==null)throw new Exception("capture deferred");}else if(!(captureMode=="visible-client"&&GameCapture.ScreenInto(target,full))&&!GameCapture.Into(target,full,3,true))throw new Exception("capture deferred");
   return Measure(full,region,source,width,height,true,false,d.ContainsKey("manual")&&true.Equals(d["manual"]),Convert.ToString(d.ContainsKey("inkColor")?d["inkColor"]:null));
  }
 }
 static OcrResult Recognize(Bitmap image){
    using(var memory=new MemoryStream())using(var random=new InMemoryRandomAccessStream()){
     image.Save(memory,ImageFormat.Png);using(var writer=new DataWriter(random.GetOutputStreamAt(0))){writer.WriteBytes(memory.ToArray());Await<uint>(writer.StoreAsync());Await<bool>(writer.FlushAsync());writer.DetachStream();}random.Seek(0);
     var decoder=Await<BitmapDecoder>(BitmapDecoder.CreateAsync(random));using(var bitmap=Await<SoftwareBitmap>(decoder.GetSoftwareBitmapAsync(BitmapPixelFormat.Bgra8,BitmapAlphaMode.Premultiplied))){
      if(Engine==null)Engine=OcrEngine.TryCreateFromLanguage(new Language("ja"));if(Engine==null)throw new Exception("Japanese OCR unavailable");return Await<OcrResult>(Engine.RecognizeAsync(bitmap));
     }
    }
 }
 // Extract the drawn colour on the original pixels, before OCR downscaling mixes the outline into the fill.
 static Bitmap ColorMask(Bitmap input,Rectangle region,string hint){
  using(var crop=input.Clone(region,PixelFormat.Format32bppRgb)){
   int w=crop.Width,h=crop.Height;
   var bounds=new Rectangle(0,0,w,h);
   var data=crop.LockBits(bounds,ImageLockMode.ReadOnly,PixelFormat.Format32bppRgb);
   var pixels=new byte[w*h*4];
   try{Marshal.Copy(data.Scan0,pixels,0,pixels.Length);}finally{crop.UnlockBits(data);}
   int rgb;
   if(hint==null||hint.Length!=7||hint[0]!='#'||!Int32.TryParse(hint.Substring(1),System.Globalization.NumberStyles.HexNumber,null,out rgb)){
    // A crisp, coloured fill repeatedly touches a pale outline. Select the most frequent solid fill along those edges.
    var counts=new Dictionary<int,int>();int bestCount=0;rgb=0;
    for(int y=2;y<h-2;y++)for(int x=2;x<w-2;x++){
     int i=(y*w+x)*4,blue=pixels[i],green=pixels[i+1],red=pixels[i+2];
     if(Math.Max(red,Math.Max(green,blue))-Math.Min(red,Math.Min(green,blue))<70)continue;
     if(!White(pixels,i-8)&&!White(pixels,i+8)&&!White(pixels,i-8*w)&&!White(pixels,i+8*w))continue;
     int key=(red<<16)|(green<<8)|blue,count;counts.TryGetValue(key,out count);counts[key]=++count;
     if(count>bestCount){bestCount=count;rgb=key;}
    }
    if(bestCount<32)return null;
   }
   int R=(rgb>>16)&255,G=(rgb>>8)&255,B=rgb&255;
   for(int i=0;i<pixels.Length;i+=4){
    byte level=(byte)(Math.Max(Math.Abs(R-pixels[i+2]),Math.Max(Math.Abs(G-pixels[i+1]),Math.Abs(B-pixels[i])))<=55?0:255);
    pixels[i]=pixels[i+1]=pixels[i+2]=level;
   }
   var mask=OpaqueBitmap(w,h);var bits=mask.LockBits(bounds,ImageLockMode.WriteOnly,PixelFormat.Format32bppRgb);
   try{Marshal.Copy(pixels,0,bits.Scan0,pixels.Length);}finally{mask.UnlockBits(bits);}
   return mask;
  }
 }
 static bool White(byte[] px,int i){return px[i]>233&&px[i+1]>233&&px[i+2]>233;}
 /* 2026-12-03 (owner, test pack combined-1203a, 魔法少女ノ魔女裁判: after 校准当前句 the reader's line stood 26 px left of and 38 px above
    the game's): OCR boxes of a picture it found slanted are not picture coordinates; OcrGeometry.cs turns them back. */
 static List<List<Word>> OcrRows(OcrResult result,bool join,int imageWidth,int imageHeight){
  var lines=new List<List<Word>>();
  foreach(var line in result.Lines){
   var words=new List<Word>();
   foreach(var w in line.Words){var r=w.BoundingRect;words.Add(new Word{Text=w.Text,Box=Rectangle.FromLTRB((int)Math.Floor(r.X),(int)Math.Floor(r.Y),(int)Math.Ceiling(r.X+r.Width),(int)Math.Ceiling(r.Y+r.Height))});}
   lines.Add(words);
  }
  return Rows(lines,result.TextAngle.HasValue?result.TextAngle.Value:0,imageWidth,imageHeight,join);
 }
 // The rows of one recognition: every word box in picture coordinates, furigana-sized words dropped.
 static List<List<Word>> Rows(List<List<Word>> lines,double angle,int imageWidth,int imageHeight,bool join){
  var rows=new List<List<Word>>();
  foreach(var line in lines){
   var words=line.Select(w=>new Word{Text=w.Text,Box=OcrGeometry.Upright(w.Box,angle,imageWidth,imageHeight)}).ToList();
   if(words.Count==0)continue;
   double tall=Median(words.Select(w=>(double)w.Box.Height));
   words=words.Where(w=>w.Box.Height>=tall*.6).ToList();
   // Windows OCR splits a single coloured sentence at wide spaces and ellipses.
   // Join neighbours on the same baseline before matching the complete hook text.
   if(join&&rows.Count>0){
    var previous=rows[rows.Count-1];var left=previous[previous.Count-1].Box;var right=words[0].Box;
    int gap=right.Left-left.Right;
    if(gap>=0&&gap<=3*tall&&Math.Abs(left.Bottom-right.Bottom)<=tall*.5){previous.AddRange(words);continue;}
   }
   rows.Add(words);
  }
  return rows;
 }
 // Windows OCR often reports one word per Japanese glyph. The box covers ink, not the full cell:
 // take centre-to-centre differences within one matched row. Dropped punctuation can leave a two-cell gap.
 static bool SingleJapanese(Word w){
  if(w.Text.Length!=1)return false;
  char c=w.Text[0];return (c>=0x3041&&c<=0x30ff||c>=0x3400&&c<=0x9fff)&&Char.IsLetter(c);
 }
 static double SingleAdvance(List<List<Word>> matched,double scale){
  var steps=new List<double>();
  foreach(var row in matched)for(int i=1;i<row.Count;i++){
   Word a=row[i-1],b=row[i];if(!SingleJapanese(a)||!SingleJapanese(b))continue;
   double step=b.Box.Left-a.Box.Left+(b.Box.Width-a.Box.Width)*.5;
   int height=Math.Max(a.Box.Height,b.Box.Height);
   if(step>=height*.7&&step<=height*1.6)steps.Add(step);
  }
  if(steps.Count<4)return 0;
  double pitch=Median(steps);
  // No single pitch for a proportional run or several unrelated fragments.
  return steps.Count(d=>Math.Abs(d-pitch)<=pitch*.12)*4>=steps.Count*3?pitch/scale:0;
 }
 static object Measure(Bitmap full,Rectangle region,string source,int width,int height,bool diagnostics,bool scanUi=false,bool manual=false,string hint=null){
   double scale=Math.Min(1,1600.0/region.Width);
   using(var image=RegionImage(full,region,scale)){
    OcrResult result=null;
    if(manual)using(var mask=ColorMask(full,region,hint)){
     if(mask!=null)using(var scaled=RegionImage(mask,new Rectangle(0,0,mask.Width,mask.Height),scale)){result=Recognize(scaled);}
    }
    bool segmented=result!=null;
    if(result==null)result=Recognize(image);
      if(scanUi){
       var items=new List<object>();
       foreach(var line in result.Lines.Take(50)){
        if(line.Words.Count==0||String.IsNullOrWhiteSpace(line.Text))continue;
        var a=line.Words.Min(w=>w.BoundingRect.X);var b=line.Words.Min(w=>w.BoundingRect.Y);
        var right=line.Words.Max(w=>w.BoundingRect.X+w.BoundingRect.Width);var bottom=line.Words.Max(w=>w.BoundingRect.Y+w.BoundingRect.Height);
        items.Add(new{text=line.Text,x=(region.Left+a/scale)/width,y=(region.Top+b/scale)/height,width=(right-a)/scale/width,height=(bottom-b)/scale/height});
       }
       return new{valid=items.Count>0,items=items,width=width,height=height};
      }
      var words=new List<Word>();var rows=new List<Rectangle>();var matched=new List<List<Word>>();double confidence=0,bestMatch=0;
      // Furigana that OCR folds into a line (half-height words) is dropped before matching: the extra kana pushed
      // lines of games with ruby (manosaba) below the threshold although the text was plainly visible, and the row box
      // now starts at the glyphs instead of the ruby. Long lines get a slightly lower bar for stylised fonts.
      var ocrRows=new List<string>();
      for(;;){
       if(manual)ocrRows.AddRange(result.Lines.Take(32).Select(l=>(segmented?"color ":"raw ")+String.Concat(l.Text.Take(140))));
       foreach(var main in OcrRows(result,segmented,image.Width,image.Height)){
        string text=String.Concat(main.Select(w=>w.Text));
        double score=Match(text,source);bestMatch=Math.Max(bestMatch,score);if(score<.78&&!(score>=.62&&Normalize(text).Length>=8))continue;
        matched.Add(main);Rectangle row=Rectangle.Empty;foreach(var w in main){words.Add(w);row=row.IsEmpty?w.Box:Rectangle.Union(row,w.Box);}rows.Add(row);confidence=Math.Max(confidence,score);
       }
       if(words.Count>0||!segmented)break;
       segmented=false;result=Recognize(image);
      }
      // Diagnostics, off by default: with logs\style-probe.on a failed match keeps the picture OCR saw (no text is logged).
      if(words.Count==0&&diagnostics){try{string logs=Path.GetFullPath(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"..","logs"));if(File.Exists(Path.Combine(logs,"style-probe.on")))image.Save(Path.Combine(logs,"style-probe.png"),ImageFormat.Png);}catch{}}
      if(words.Count==0)return new{valid=false,ocrRows=ocrRows,reason="original-not-visible-or-unmatched; ocrLines="+result.Lines.Count+" chars="+result.Lines.Sum(l=>Normalize(l.Text).Length)+" bestMatch="+bestMatch.ToString("F3",System.Globalization.CultureInfo.InvariantCulture),width=width,height=height};
      double inkHeight=Median(words.Where(w=>Normalize(w.Text).Length>0).Select(w=>(double)w.Box.Height))/scale;
      // Ink bounds are measured, not a claimed font-family or em-size identification.
      var advances=words.Where(w=>w.Text.Count(ch=>ch>=0x3040&&ch<=0x9fff)>=2).Select(w=>w.Box.Width/(double)w.Text.Length/scale).ToArray();
      double advance=advances.Length>0?Median(advances):SingleAdvance(matched,scale);
      if(advances.Length==0&&advance>0){
       // The reader compares this height to the ink of 漢字あ国語の. An OCR sentence made up of single
       // kana and kanji boxes biases the median towards the shorter kana. Compare like-sized ideographs.
       var kanji=words.Where(w=>SingleJapanese(w)&&w.Text[0]>=0x3400).Select(w=>w.Box.Height/scale).ToArray();
       if(kanji.Length>=3)inkHeight=Median(kanji);
      }
      var bounds=rows.Aggregate(Rectangle.Union);var ordered=rows.OrderBy(r=>r.Top).ToArray();var steps=new List<double>();for(int i=1;i<ordered.Length;i++){double step=(ordered[i].Top-ordered[i-1].Top)/scale;if(step>inkHeight*.7)steps.Add(step);}
      // OCR may use a downscaled image. Measure colour from the original pixels so
      // resampling cannot blend the fill with a dark outline or the dialogue box.
      string gradientTop,gradientBottom;string color=Ink(full,SourcePixels(words,region,scale),out gradientTop,out gradientBottom);string edgeColor=LastEdge,backColor=LastBack;if(gradientTop!=null)color=gradientTop;double em=Math.Max(inkHeight,advance);var style=new Dictionary<string,object>();
      style["x"]=(region.Left+bounds.Left/scale)*100/width;style["y"]=(region.Top+bounds.Top/scale)*100/height;// Width of the measured text itself (it used to run to the window edge, so MeguLit's box always reached the screen edge).
      style["width"]=Math.Min(100-styleNumber(style,"x"),bounds.Width/scale*100/width);
      // Rows before an explicit script break give no evidence of the game's automatic wrap width.
      double wrap=0;for(int i=0;i<ordered.Length-1;i++)wrap=Math.Max(wrap,(ordered[i].Right-bounds.Left)/scale*100/width);
      if(source.IndexOf('\n')>=0)wrap=0;
      // Height of the measured lines only; MeguLit derives its display area from several lines (game-style-sync.cjs).
      style["height"]=bounds.Height/scale*100/height;
      style["japaneseSize"]=em*1280/width;style["paddingX"]=0;style["paddingY"]=0;style["autoScale"]=true;
      if(color!=null){style["textColor"]=color;if(edgeColor!=null)style["textEdgeColor"]=edgeColor;if(backColor!=null)style["textBackColor"]=backColor;style["textGradient"]=gradientTop!=null;if(gradientTop!=null){style["textGradientTop"]=gradientTop;style["textGradientBottom"]=gradientBottom;}}if(advance>0)style["japaneseSpacingPx"]=(advance-em)*1280/width;if(steps.Count>0)style["lineHeight"]=Median(steps)/em;
      return new{valid=true,ocrRows=ocrRows,method="visual-measurement",estimated=true,confidence=confidence,width=width,height=height,rows=rows.Count,inkHeight=inkHeight,advance=advance,lineStep=steps.Count>0?Median(steps):0,wrapWidth=wrap,inkLeft=region.Left+bounds.Left/scale,inkTop=region.Top+bounds.Top/scale,inkBottom=region.Top+bounds.Bottom/scale,style=style,unsupported=new[]{"fontFamily","exactEmSize","nonVerticalOrMultiStopGradient","perCharacterColor","outline","weight"}};
   }
 }
 static object MeasureFile(string file,string source,bool scanUi=false){using(var loaded=new Bitmap(file))using(var image=OpaqueBitmap(loaded.Width,loaded.Height)){
  using(var g=Graphics.FromImage(image))g.DrawImageUnscaled(loaded,0,0);
  return Measure(image,new Rectangle(0,0,image.Width,image.Height),source,image.Width,image.Height,false,scanUi,!scanUi);
 }}

 static double styleNumber(Dictionary<string,object>d,string key){return Convert.ToDouble(d[key]);}
 public static int Main(string[] args){System.Threading.Thread.CurrentThread.Priority=System.Threading.ThreadPriority.BelowNormal;if(args.Length==2&&args[0]=="--ui-image"){Console.OutputEncoding=new UTF8Encoding(false);try{Console.WriteLine(Json.Serialize(MeasureFile(args[1],"",true)));return 0;}catch(Exception e){Console.WriteLine(Json.Serialize(new{valid=false,error=e.Message}));return 3;}}if(args.Length==3&&args[0]=="--image"){Console.OutputEncoding=new UTF8Encoding(false);try{Console.WriteLine(Json.Serialize(MeasureFile(args[1],args[2])));return 0;}catch(Exception e){Console.WriteLine(Json.Serialize(new{valid=false,error=e.Message}));return 3;}}if(args.Length==1&&args[0]=="--self-test"){try{if(Match("街の喧噪の中に立っている時とは打って変わって、ここはとても静かだ","ここはとても静かだ")<.78||Match("全く違う内容の文章です","魔女の裁判が始まる")>=.78)return 3;CaptureImageSelfTest();OcrAngleSelfTest();InkSelfTest();GradientSelfTest();Console.WriteLine("PASS style matching, OCR boxes of a slanted picture turned back to picture coordinates, opaque capture preparation and eighteen regular/bold fill/outline/background colour cases (light text with a dark outline and dark text with a white one on a sky, dark text on a light box), two vertical gradients and solid rejection");return 0;}catch(Exception e){Console.Error.WriteLine(e.Message);return 3;}}return Serve();
 }
 static int Serve(){
  Console.InputEncoding=new UTF8Encoding(false);Console.OutputEncoding=new UTF8Encoding(false);
  try{
   string line;
   while((line=Console.ReadLine())!=null){
    Dictionary<string,object> d=null;
    try{
     if(line.Length>20000)throw new Exception("request too large");
     d=Json.Deserialize<Dictionary<string,object>>(line);
     object type;
     if(d.TryGetValue("type",out type)&&Equals(type,"endWindowCapture")){WindowFrames.Dispose();windowBudget=null;continue;}
     var start=DateTime.UtcNow;
     var result=Probe(d);
     Console.WriteLine(Json.Serialize(new{id=d["id"],result=result,capture=CaptureUsed,elapsedMs=(DateTime.UtcNow-start).TotalMilliseconds}));
    }catch(Exception e){
     if(d!=null&&d.ContainsKey("id"))Console.WriteLine(Json.Serialize(new{id=d["id"],error=e.Message}));
     else Console.WriteLine(Json.Serialize(new{error=e.Message}));
    }
   }
  }finally{WindowFrames.Dispose();}
  return 0;
 }
}

// The probe already owns the lifetime of a game's measurement. Its WGC child shares a single capture
// session across dialogue requests and reads only the currently bound window.
internal sealed class WgcStyleFrames : IDisposable {
 readonly string helper;
 Process process;
 BinaryReader input;
 BinaryWriter output;
 IntPtr window;
 int pid;
 string started;
 long line=-1,cutoff;
 byte[] pixels;
 public WgcStyleFrames(string helper){this.helper=helper;}
 public static long ObservedAt(double ageMs){
  long now=(long)((decimal)Stopwatch.GetTimestamp()*TimeSpan.TicksPerSecond/Stopwatch.Frequency);
  return (long)Math.Max(1,now-ageMs*TimeSpan.TicksPerMillisecond);
 }
 public bool Read(IntPtr target,int targetPid,string targetStarted,long generation,long observedAt,Bitmap frame){
  if(process!=null&&(process.HasExited||window!=target||pid!=targetPid||started!=targetStarted))Dispose();
  if(process==null){
   if(!File.Exists(helper))return false;
   var start=new ProcessStartInfo(helper,"--session --hwnd "+target.ToInt64()+" --pid "+targetPid+" --timeout-ms 1800"){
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
