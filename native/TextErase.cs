// SPDX-License-Identifier: GPL-3.0-or-later
using System;using System.Collections.Generic;using System.Diagnostics;using System.Drawing;using System.Drawing.Drawing2D;using System.Drawing.Imaging;
using System.IO;using System.Runtime.InteropServices;
using Windows.AI.MachineLearning;
// 2026-12-18 cover mode, 像游戏原框 in place (owner approved: only the rows the game drew this line's text on are touched; the AOT
// model on Windows ML). The game's own glyphs on those rows are taken off the picture of this moment and the rows filled in where
// they were; the reader draws its own line there, in the game's size, pitch and colour.
//  - Erase: the glyph pixels of each row (the strokes, their outline and drop shadow, the readings over them, a 、。 the detector
//    left past the row's end; a click-wait mark there, standing the row's full height, stays), the band each row's patch covers
//    (to where the line will end when the game is still typing it out), filled by Telea's fast marching method (Telea 2004, as
//    OpenCV's INPAINT_TELEA weighs its neighbours) in a few ms. The band is textured (a see-through box over a scene, a patterned
//    box) when what lies round the glyphs is not the box's colour from its top to its bottom edge: that fill smears, and the
//    patch is refined by the model when there is a GPU, else the fast fill stays.
//  - Refine: AOT-GAN inpainting (manga-image-translator's AOT model, MIT; the ONNX export ogkalu/aot-inpainting, pinned by
//    sha256 in tools/package-text-erase.ps1) on Windows ML, only on a hardware GPU (DirectML). The crop is fitted into one of a
//    few fixed sizes, so DirectML compiles the model for each size once (when in-place cover is turned on: Warm), not per line.
// Every run is timed into logs/text-detect.log beside the detector's.
public static class TextErase{
    public const string ModelName="aot.onnx";
    public static string ModelPath=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"text-erase",ModelName);
    // The fixed sizes the model runs at: the crop shrunk to fit the smallest that takes it (at most 1024 x 384).
    public static readonly Size[] Sizes={new Size(512,128),new Size(1024,128),new Size(1024,256),new Size(1024,384)};

    public sealed class Patch{
        // Area: the patch on the picture; Pixels: its BGRA (premultiplied off: straight alpha), Area.Width x Area.Height; Alpha 0
        // outside the rows' bands. Mask: the erased pixels over Area. Rows: each row's band (picture px). Ink: the game's glyph
        // rows (picture px, the strokes only).
        public Rectangle Area;public byte[] Pixels;public bool[] Mask;public List<Rectangle> Rows=new List<Rectangle>(),Ink=new List<Rectangle>();
        // the game's text: the em size its glyphs are drawn at (picture px), the advance from glyph to glyph, its colour (r,g,b)
        public double Size,Pitch;public int[] Color;
        // the share (%) of what lies round the glyphs that a fill between the band's top and bottom edges misses (TextureLimit)
        public double Texture;public bool Textured{get{return Texture>TextureLimit;}}
        public double MaskMs,FillMs;
    }
    // the share (%) of the band's pixels round the glyphs more than 12 levels off a fill between their column's top and bottom: over
    // this the box is textured and Telea's fill smears it (2026-12-18: solid and gradient boxes 0, 薄桜鬼's dark box 0.2, a
    // line still typing out with its wait mark in the band 2.7, a see-through box over a busy scene 17, WHITE ALBUM2's 31)
    public const double TextureLimit=8;

    // The rows of `rows` (picture px) the game drew this line on; chars: the line's characters (spaces left out), so a line the
    // game is still typing out is covered to where it will end. within: what the patch may cover (the box; the picture without one).
    public static Patch Erase(byte[] px,int W,int H,List<Rectangle> rows,int chars,Rectangle within){
        if(rows==null||rows.Count==0)return null;
        var all=new Rectangle(0,0,W,H);within=Rectangle.Intersect(all,within.IsEmpty?all:within);
        /* worked on the box and what its rows reach past it only, not the whole picture */
        var region=Rectangle.Inflate(within,4,4);foreach(var r in rows)region=Rectangle.Union(region,Rectangle.Inflate(r,r.Height,r.Height));region.Intersect(all);
        var part=region==all?px:Crop(px,W,region);var moved=rows.ConvertAll(r=>{r.Offset(-region.X,-region.Y);return r;});var inside=within;inside.Offset(-region.X,-region.Y);
        var patch=Core(part,region.Width,region.Height,moved,chars,inside);if(patch==null)return null;
        patch.Area.Offset(region.Location);for(int i=0;i<patch.Rows.Count;i++){var r=patch.Rows[i];r.Offset(region.Location);patch.Rows[i]=r;}
        for(int i=0;i<patch.Ink.Count;i++){var r=patch.Ink[i];r.Offset(region.Location);patch.Ink[i]=r;}
        return patch;
    }
    // The part of the picture to read the line's rows on: the box asked for (the reader's text box, or the box found from the text)
    // with a margin round it, so a row the box cuts into (its first character, the last row's lower half) is found whole, not cut or
    // lost (2026-12-19 live test, WHITE ALBUM2).
    public static Rectangle Around(Rectangle box,int W,int H){int m=Math.Max(8,Math.Min(32,box.Height/8));return Rectangle.Intersect(new Rectangle(0,0,W,H),Rectangle.Inflate(box,m,m));}
    static Patch Core(byte[] px,int W,int H,List<Rectangle> rows,int chars,Rectangle within){
        var clock=Stopwatch.StartNew();
        rows.Sort((a,b)=>a.Top.CompareTo(b.Top));
        var hs=new List<int>();foreach(var r in rows)hs.Add(r.Height);hs.Sort();int h=hs[hs.Count/2];
        var mask=new bool[W*H];var ink=new List<Rectangle>();var colours=new List<int[]>();
        var patch=new Patch();
        foreach(var row in rows){
            var g=RowGlyphs(px,W,H,row,mask,colours);if(g.IsEmpty)continue;ink.Add(g);
        }
        if(ink.Count==0)return null;
        int[] colour=Median(colours);
        // readings above each row: only pixels of the text's own colour, small, between the row and the one above it
        for(int i=0;i<rows.Count;i++){
            var row=rows[i];int top=Math.Max(Math.Max(within.Top,i>0?rows[i-1].Bottom+1:0),(int)(row.Top-1.05*h));
            Readings(px,W,H,Rectangle.FromLTRB(row.Left,top,row.Right,row.Top+1),colour,(int)(.55*h),mask);
        }
        // the em the game draws at: its glyphs stand about .88 em tall (the median ink height of a row's glyphs)
        // (the glyphs' fill only, in the text's colour: not an outline round it, not a reading over it)
        var heights=new List<int>();foreach(var r in ink)heights.Add(FillHeight(px,W,r,colour));heights.Sort();double inkH=heights[heights.Count/2];
        double em=Math.Max(8,inkH/.88);
        double drawn=0;foreach(var r in ink)drawn+=r.Width;
        // the advance: the ink of a whole line over its characters; a line still typing out (less ink than its characters take at
        // one em each) is measured at one em
        double pitch=chars>0&&drawn/chars>=em*.8?Math.Min(em*1.6,drawn/chars):em;
        patch.Size=Math.Round(em,1);patch.Pitch=Math.Round(pitch,1);patch.Color=colour;
        // grown past the outline, one pixel more down and right where a drop shadow falls
        int dil=Math.Max(2,(int)Math.Round(h/10.0));
        var grown=Dilate(mask,W,H,dil);
        for(int y=H-1;y>0;y--)for(int x=W-1;x>0;x--)if(grown[(y-1)*W+x-1])grown[y*W+x]=true;
        // each row's band: its glyphs (and readings) from the row's start; the last row on to where the line will end
        int left=int.MaxValue,right=0;foreach(var r in ink){left=Math.Min(left,r.Left);right=Math.Max(right,r.Right);}
        int remaining=chars>0?Math.Max(0,chars-(int)Math.Round(drawn/pitch)):0;
        int limit=Math.Max(right,within.Right-(int)Math.Round(em*.5));
        /* 2026-12-19 live test (WHITE ALBUM2): a row's band goes as far as its glyphs do, their outline and drop shadow included, past
           the box asked for too (the reader's text box or the box found from the text cut into the first character and ended at the
           last row's glyphs, and the game's text showed beside and under the reader's line); the box only bounds where a line still
           typing out will end */
        var picture=new Rectangle(0,0,W,H);
        var bands=new List<Rectangle>();
        for(int i=0;i<ink.Count;i++){
            var r=ink[i];int top=r.Top,bottom=r.Bottom;
            /* the band takes in what was grown round the row and its readings: the rows of the grown mask over this row's run */
            /* up to the row above's drop shadow; down to its own (the readings over the row below are that row's) */
            int rt=i>0?ink[i-1].Bottom+dil+2:Math.Max(0,Math.Min(within.Top,r.Top-dil-2)),rb=Math.Min(H,Math.Min(i+1<ink.Count?ink[i+1].Top:H,r.Bottom+dil+3));
            for(int y=rt;y<rb;y++){bool any=false;for(int x=r.Left;x<r.Right&&!any;x++)any=grown[y*W+x];if(any){top=Math.Min(top,y);bottom=Math.Max(bottom,y+1);}}
            int end=r.Right+dil+1;
            if(i==ink.Count-1&&remaining>0){int more=(int)Math.Ceiling(remaining*pitch);int room=Math.Max(0,limit-end);end+=Math.Min(more,room);remaining-=Math.Min(remaining,(int)Math.Floor(room/pitch));}
            bands.Add(Rectangle.Intersect(picture,Rectangle.FromLTRB(Math.Min(r.Left,left)-dil-1,top-1,end,bottom+1)));
        }
        // characters past the box's width: on the rows below, a line apart
        if(remaining>0){
            double step=ink.Count>1?(ink[ink.Count-1].Top-ink[0].Top)/(double)(ink.Count-1):em*1.6;var last=bands[bands.Count-1];
            for(int k=1;remaining>0&&k<8;k++){int top=(int)Math.Round(last.Top+step*k);if(top+last.Height>within.Bottom)break;
                bands.Add(Rectangle.Intersect(within,new Rectangle(left-dil-1,top,limit-left+dil+1,last.Height)));remaining-=(int)Math.Max(1,Math.Floor((limit-left)/pitch));}
        }
        var area=bands[0];foreach(var b in bands)area=Rectangle.Union(area,b);
        int margin=6;var work=Rectangle.Intersect(new Rectangle(0,0,W,H),Rectangle.Inflate(area,margin,margin));
        patch.MaskMs=Math.Round(clock.Elapsed.TotalMilliseconds,1);clock.Restart();
        // the fill, on the work area only
        var sub=Crop(px,W,work);var subMask=new bool[work.Width*work.Height];
        for(int y=0;y<work.Height;y++)for(int x=0;x<work.Width;x++){int X=work.Left+x,Y=work.Top+y;bool inBand=false;foreach(var b in bands)if(b.Contains(X,Y)){inBand=true;break;}subMask[y*work.Width+x]=inBand&&grown[Y*W+X];}
        Telea(sub,work.Width,work.Height,subMask,Math.Max(3,dil+1));
        patch.Texture=Math.Round(Texture(px,W,bands,grown),2);
        patch.FillMs=Math.Round(clock.Elapsed.TotalMilliseconds,1);
        // the patch: the filled pixels inside the bands, their edges fading over two pixels into the game's own
        patch.Area=area;patch.Rows=bands;patch.Ink=ink;
        patch.Pixels=new byte[area.Width*area.Height*4];patch.Mask=new bool[area.Width*area.Height];
        for(int y=0;y<area.Height;y++)for(int x=0;x<area.Width;x++){
            int X=area.Left+x,Y=area.Top+y,s=((Y-work.Top)*work.Width+(X-work.Left))*4,o=(y*area.Width+x)*4;
            int edge=-1;foreach(var b in bands)if(b.Contains(X,Y))edge=Math.Max(edge,Math.Min(Math.Min(X-b.Left,b.Right-1-X),Math.Min(Y-b.Top,b.Bottom-1-Y)));
            if(edge<0)continue;bool m=grown[Y*W+X];patch.Mask[y*area.Width+x]=m;
            patch.Pixels[o]=sub[s];patch.Pixels[o+1]=sub[s+1];patch.Pixels[o+2]=sub[s+2];patch.Pixels[o+3]=(byte)(m||edge>=2?255:edge==1?170:85);
        }
        return patch;
    }
    // How tall the run of rows is where most of a row's pixels in the text's colour lie (its readings and stray dots left out).
    static int FillHeight(byte[] px,int W,Rectangle r,int[] colour){
        var count=new int[r.Height];int most=0,at=0;
        for(int y=0;y<r.Height;y++){int n=0;for(int x=r.Left;x<r.Right;x++){int i=((r.Top+y)*W+x)*4;if(Math.Abs(px[i+2]-colour[0])<48&&Math.Abs(px[i+1]-colour[1])<48&&Math.Abs(px[i]-colour[2])<48)n++;}count[y]=n;if(n>most){most=n;at=y;}}
        if(most==0)return r.Height;int lo=at,hi=at,floor=Math.Max(1,most*12/100);
        /* across gaps of a few rows (a glyph's open middle) */
        for(int y=at,gap=0;y>=0&&gap<=2;y--){if(count[y]>=floor){lo=y;gap=0;}else gap++;}
        for(int y=at,gap=0;y<r.Height&&gap<=2;y++){if(count[y]>=floor){hi=y;gap=0;}else gap++;}
        return hi-lo+1;
    }
    // A row's glyph pixels into mask (picture px), their colour into colours; the rectangle of the strokes (empty without any).
    static Rectangle RowGlyphs(byte[] px,int W,int H,Rectangle row,bool[] mask,List<int[]> colours){
        int lh=row.Height,pad=Math.Max(2,(int)(lh*.22));
        int y0=Math.Max(1,row.Top-pad),y1=Math.Min(H-1,row.Bottom+pad),x0=Math.Max(0,row.Left-2),end=Math.Min(W,row.Right+4),x1=Math.Min(W,row.Right+(int)(lh*.9));
        int bw=x1-x0,bh=y1-y0;if(bw<3||bh<3)return Rectangle.Empty;
        // the background each column would have without the text: between the pixels just above and just below the band
        var d=new byte[bw*bh];var bg=new float[bw*bh*3];
        for(int x=0;x<bw;x++){int X=x0+x;
            for(int c=0;c<3;c++){double a=(px[((y0-1)*W+X)*4+c]+px[((y0-2<0?0:y0-2)*W+X)*4+c])/2.0,b=(px[(Math.Min(H-1,y1)*W+X)*4+c]+px[(Math.Min(H-1,y1+1)*W+X)*4+c])/2.0;
                for(int y=0;y<bh;y++)bg[(y*bw+x)*3+c]=(float)(a+(b-a)*y/Math.Max(1,bh-1));}
            for(int y=0;y<bh;y++){int i=((y0+y)*W+X)*4,j=(y*bw+x)*3;int m=0;for(int c=0;c<3;c++)m=Math.Max(m,(int)Math.Abs(px[i+c]-bg[j+c]));d[y*bw+x]=(byte)Math.Min(255,m);}}
        int thr=Math.Max(28,(int)(Otsu(d)*.6));
        var g=new bool[d.Length];for(int i=0;i<d.Length;i++)g[i]=d[i]>thr;
        // the outline and shadow: darker than the background by less, only right beside the strokes
        int near=Math.Max(2,lh/8);var by=Dilate(g,bw,bh,near);
        for(int y=0;y<bh;y++)for(int x=0;x<bw;x++){int k=y*bw+x;if(g[k]||!by[k])continue;int i=((y0+y)*W+x0+x)*4,j=k*3;double dark=0;for(int c=0;c<3;c++)dark=Math.Max(dark,bg[j+c]-px[i+c]);if(dark>14)g[k]=true;}
        // A piece with no stroke standing out from the box is the box's own picture (WHITE ALBUM2: the faint 「WHITE ALBUM 2」 behind
        // its lines), left as it is: the game's text stands far from what is behind it, at least in its strokes (its outline joins
        // them). Past the row's end only something small in its lower part (a 、。 the detector left out); a mark the row's height stays.
        int strong=Math.Max(72,(int)(thr*1.6));
        var label=new int[g.Length];int id=0;var stack=new int[g.Length];
        for(int s=0;s<g.Length;s++){if(!g[s]||label[s]!=0)continue;id++;int top=0,l=bw,r=-1,t=bh,b=-1,most=0;stack[top++]=s;label[s]=id;var members=new List<int>();
            while(top>0){int p=stack[--top],x=p%bw,y=p/bw;members.Add(p);if(x<l)l=x;if(x>r)r=x;if(y<t)t=y;if(y>b)b=y;if(d[p]>most)most=d[p];
                for(int dy=-1;dy<=1;dy++)for(int dx=-1;dx<=1;dx++){int nx=x+dx,ny=y+dy;if(nx<0||ny<0||nx>=bw||ny>=bh)continue;int q=ny*bw+nx;if(g[q]&&label[q]==0){label[q]=id;stack[top++]=q;}}}
            if(most<strong){foreach(int p in members)g[p]=false;continue;}
            if(x0+r+1>end&&(t-pad<.4*lh||b-t+1>.6*lh))foreach(int p in members)if(x0+p%bw>=end)g[p]=false;
        }
        int L=int.MaxValue,T=int.MaxValue,R=-1,B=-1;var hot=new List<int>();
        for(int y=0;y<bh;y++)for(int x=0;x<bw;x++){int k=y*bw+x;if(!g[k])continue;mask[(y0+y)*W+x0+x]=true;
            if(d[k]>thr){if(x<L)L=x;if(x>R)R=x;if(y<T)T=y;if(y>B)B=y;hot.Add(k);}}
        if(R<0)return Rectangle.Empty;
        // the text's colour: the fifth of its strokes that stands furthest from the background
        hot.Sort((a,b)=>d[b].CompareTo(d[a]));var col=new List<int[]>();
        for(int n=0;n<Math.Max(1,hot.Count/5);n++){int k=hot[n],i=((y0+k/bw)*W+x0+k%bw)*4;col.Add(new int[]{px[i+2],px[i+1],px[i]});}
        colours.Add(Median(col));
        return Rectangle.FromLTRB(x0+L,y0+T,x0+R+1,y0+B+1);
    }
    static void Readings(byte[] px,int W,int H,Rectangle band,int[] colour,int tall,bool[] mask){
        band=Rectangle.Intersect(new Rectangle(0,0,W,H),band);if(band.Width<2||band.Height<2)return;
        int bw=band.Width,bh=band.Height;var near=new bool[bw*bh];
        for(int y=0;y<bh;y++)for(int x=0;x<bw;x++){int i=((band.Top+y)*W+band.Left+x)*4;
            near[y*bw+x]=Math.Abs(px[i+2]-colour[0])<56&&Math.Abs(px[i+1]-colour[1])<56&&Math.Abs(px[i]-colour[2])<56;}
        var seen=new bool[near.Length];var stack=new int[near.Length];
        for(int s=0;s<near.Length;s++){if(!near[s]||seen[s])continue;int top=0,t=bh,b=-1;var members=new List<int>();stack[top++]=s;seen[s]=true;
            while(top>0){int p=stack[--top],x=p%bw,y=p/bw;members.Add(p);if(y<t)t=y;if(y>b)b=y;
                for(int dy=-1;dy<=1;dy++)for(int dx=-1;dx<=1;dx++){int nx=x+dx,ny=y+dy;if(nx<0||ny<0||nx>=bw||ny>=bh)continue;int q=ny*bw+nx;if(near[q]&&!seen[q]){seen[q]=true;stack[top++]=q;}}}
            if(members.Count>=2&&b-t+1<=tall)foreach(int p in members)mask[(band.Top+p/bw)*W+band.Left+p%bw]=true;}
    }
    // The share (%) of the band's pixels away from the glyphs more than 12 levels off a fill between their column's top and bottom.
    static double Texture(byte[] px,int W,List<Rectangle> bands,bool[] grown){
        long sum=0,n=0;
        foreach(var b in bands){if(b.Height<3)continue;
            for(int x=b.Left;x<b.Right;x++){int y0=b.Top,y1=b.Bottom-1;while(y0<y1&&grown[y0*W+x])y0++;while(y1>y0&&grown[y1*W+x])y1--;if(y1-y0<2)continue;
                int a=(y0*W+x)*4,z=(y1*W+x)*4;
                for(int y=y0+1;y<y1;y++){if(grown[y*W+x])continue;int i=(y*W+x)*4;double t=(y-y0)/(double)(y1-y0),far=0;
                    for(int c=0;c<3;c++)far=Math.Max(far,Math.Abs(px[i+c]-(px[a+c]+(px[z+c]-px[a+c])*t)));if(far>12)sum++;n++;}}}
        return n>0?100.0*sum/n:0;
    }
    static int Otsu(byte[] v){var hist=new int[256];foreach(var b in v)hist[b]++;double total=v.Length,sum=0;for(int i=0;i<256;i++)sum+=i*hist[i];
        double sumB=0,wB=0,best=0;int level=0;for(int t=0;t<256;t++){wB+=hist[t];if(wB==0)continue;double wF=total-wB;if(wF==0)break;sumB+=t*hist[t];
            double mB=sumB/wB,mF=(sum-sumB)/wF,between=wB*wF*(mB-mF)*(mB-mF);if(between>best){best=between;level=t;}}
        return level;}
    static int[] Median(List<int[]> list){if(list.Count==0)return new[]{255,255,255};var r=new int[3];for(int c=0;c<3;c++){var v=new List<int>();foreach(var e in list)v.Add(e[c]);v.Sort();r[c]=v[v.Count/2];}return r;}
    // grown by r pixels, a disc
    public static bool[] Dilate(bool[] m,int W,int H,int r){
        var tmp=new int[W*H];/* distance along rows to the nearest set pixel, then the disc test per column */
        for(int y=0;y<H;y++){int last=-100000;for(int x=0;x<W;x++){if(m[y*W+x])last=x;tmp[y*W+x]=x-last;}last=100000;for(int x=W-1;x>=0;x--){if(m[y*W+x])last=x;tmp[y*W+x]=Math.Min(tmp[y*W+x],last-x);}}
        var o=new bool[W*H];
        for(int y=0;y<H;y++)for(int x=0;x<W;x++){for(int dy=-r;dy<=r&&!o[y*W+x];dy++){int yy=y+dy;if(yy<0||yy>=H)continue;int reach=(int)Math.Floor(Math.Sqrt(r*r-dy*dy));if(tmp[yy*W+x]<=reach)o[y*W+x]=true;}}
        return o;
    }
    static byte[] Crop(byte[] px,int W,Rectangle a){var o=new byte[a.Width*a.Height*4];for(int y=0;y<a.Height;y++)Buffer.BlockCopy(px,((a.Top+y)*W+a.Left)*4,o,y*a.Width*4,a.Width*4);return o;}

    // Telea's fast marching inpainting (A. Telea, "An Image Inpainting Technique Based on the Fast Marching Method", 2004): the
    // masked pixels filled from the boundary inward, each from its known neighbours within `radius`, weighed by direction (along
    // the normal to the boundary), distance and level-set closeness, as OpenCV's icvTeleaInpaintFMM does (its first-order term
    // left out). px: BGRA, filled in place.
    public static void Telea(byte[] px,int W,int H,bool[] mask,int radius){
        const byte Known=0,Band=1,Inside=2;const float Far=1e6f;
        var flag=new byte[W*H];var T=new float[W*H];var heap=new Heap(W*H);
        for(int i=0;i<W*H;i++){if(mask[i]){flag[i]=Inside;T[i]=Far;}}
        for(int y=0;y<H;y++)for(int x=0;x<W;x++){int i=y*W+x;if(flag[i]!=Known)continue;
            bool edge=(x>0&&flag[i-1]==Inside)||(x<W-1&&flag[i+1]==Inside)||(y>0&&flag[i-W]==Inside)||(y<H-1&&flag[i+W]==Inside);
            if(edge){flag[i]=Band;T[i]=0;heap.Push(i,0);}}
        int[] dx={-1,1,0,0},dy={0,0,-1,1};
        while(heap.Count>0){int i=heap.Pop();if(flag[i]==Known)continue;flag[i]=Known;int x=i%W,y=i/W;
            for(int k=0;k<4;k++){int nx=x+dx[k],ny=y+dy[k];if(nx<0||ny<0||nx>=W||ny>=H)continue;int j=ny*W+nx;if(flag[j]==Known)continue;
                float t=Math.Min(Math.Min(Solve(nx-1,ny,nx,ny-1,W,H,flag,T),Solve(nx+1,ny,nx,ny+1,W,H,flag,T)),Math.Min(Solve(nx-1,ny,nx,ny+1,W,H,flag,T),Solve(nx+1,ny,nx,ny-1,W,H,flag,T)));
                if(flag[j]==Inside){Fill(px,W,H,flag,T,nx,ny,t,radius);flag[j]=Band;T[j]=t;heap.Push(j,t);}
                else if(t<T[j]){T[j]=t;heap.Push(j,t);}}}
    }
    static float Solve(int x1,int y1,int x2,int y2,int W,int H,byte[] flag,float[] T){
        float a=x1>=0&&y1>=0&&x1<W&&y1<H&&flag[y1*W+x1]!=2?T[y1*W+x1]:1e6f,b=x2>=0&&y2>=0&&x2<W&&y2<H&&flag[y2*W+x2]!=2?T[y2*W+x2]:1e6f;
        if(a>=1e6f&&b>=1e6f)return 1e6f;if(a>=1e6f)return 1+b;if(b>=1e6f)return 1+a;
        if(Math.Abs(a-b)>=1)return 1+Math.Min(a,b);float r=(float)Math.Sqrt(2-(a-b)*(a-b));
        return (a+b+r)/2;
    }
    static void Fill(byte[] px,int W,int H,byte[] flag,float[] T,int x,int y,float t,int radius){
        /* the gradient of the distance at the pixel: its normal to the boundary */
        float gx=Grad(T,flag,W,H,x,y,true),gy=Grad(T,flag,W,H,x,y,false);
        double s0=0,s1=0,s2=0,ws=0;
        for(int ky=Math.Max(0,y-radius);ky<=Math.Min(H-1,y+radius);ky++)for(int kx=Math.Max(0,x-radius);kx<=Math.Min(W-1,x+radius);kx++){
            int k=ky*W+kx;if(flag[k]==2)continue;int rx=x-kx,ry=y-ky;int d2=rx*rx+ry*ry;if(d2>radius*radius||d2==0)continue;
            double dir=Math.Abs((rx*gx+ry*gy)/Math.Sqrt(d2));if(dir<1e-6)dir=1e-6;
            double dst=1.0/d2,lev=1.0/(1+Math.Abs(T[k]-t)),w=dir*dst*lev;
            s0+=w*px[k*4];s1+=w*px[k*4+1];s2+=w*px[k*4+2];ws+=w;}
        if(ws<=0)return;int o=(y*W+x)*4;px[o]=(byte)Math.Round(s0/ws);px[o+1]=(byte)Math.Round(s1/ws);px[o+2]=(byte)Math.Round(s2/ws);
    }
    static float Grad(float[] T,byte[] flag,int W,int H,int x,int y,bool alongX){
        int ax=alongX?x-1:x,ay=alongX?y:y-1,bx=alongX?x+1:x,by=alongX?y:y+1;
        bool a=ax>=0&&ay>=0&&flag[ay*W+ax]!=2,b=bx<W&&by<H&&flag[by*W+bx]!=2;
        if(a&&b)return (T[by*W+bx]-T[ay*W+ax])/2;if(b)return T[by*W+bx]-T[y*W+x];if(a)return T[y*W+x]-T[ay*W+ax];return 0;
    }
    sealed class Heap{
        int[] item;float[] key;int n;public int Count{get{return n;}}
        public Heap(int capacity){item=new int[Math.Max(16,capacity)];key=new float[item.Length];}
        public void Push(int i,float k){if(n==item.Length){Array.Resize(ref item,n*2);Array.Resize(ref key,n*2);}int c=n++;while(c>0){int p=(c-1)/2;if(key[p]<=k)break;item[c]=item[p];key[c]=key[p];c=p;}item[c]=i;key[c]=k;}
        public int Pop(){int top=item[0];n--;if(n>0){int last=item[n];float lk=key[n];int c=0;while(true){int l=c*2+1;if(l>=n)break;int r=l+1,m=r<n&&key[r]<key[l]?r:l;if(key[m]>=lk)break;item[c]=item[m];key[c]=key[m];c=m;}item[c]=last;key[c]=lk;}return top;}
    }

    // ---------------- the model (AOT), on a hardware GPU only ----------------
    static readonly object Gate=new object();
    static LearningModel Model;static LearningModelSession Session;static bool Tried;
    // gpu, or why there is no refinement (missing / no gpu / failed: ...)
    public static string Device="";public static double LastMs;
    public static void Open(string path){lock(Gate){if(WindowsMl.Here)Close();ModelPath=path;}}
    static void Close(){if(Session!=null)Session.Dispose();if(Model!=null)Model.Dispose();Session=null;Model=null;Tried=false;Device="";}
    // off the caller's thread, as TextDetect.Release
    public static void Release(Func<bool> wanted){if(WindowsMl.Here)new System.Threading.Thread(delegate(){lock(Gate)if(!wanted())Close();}){IsBackground=true}.Start();}
    // Whether a line's textured patch can be refined here: the model and a hardware GPU (DirectML) to run it on.
    public static bool Available{get{if(!WindowsMl.Here){Device="missing";return false;}lock(Gate)return Load();}}
    static bool Load(){
        if(Tried)return Session!=null;Tried=true;
        if(!File.Exists(ModelPath)){Device="missing";return false;}
        if(!HardwareGpu()){Device="no gpu";return false;}
        try{Model=LearningModel.LoadFromFilePath(ModelPath);
            var device=new LearningModelDevice(LearningModelDeviceKind.DirectXHighPerformance);
            if(!HardwareAdapter(device.AdapterId.LowPart,device.AdapterId.HighPart)){Device="no gpu";Model.Dispose();Model=null;return false;}
            var session=new LearningModelSession(Model,device);Run(session,new float[3*64*64],new float[64*64],64,64);Session=session;Device="gpu";Log("erase ready gpu");return true;}
        catch(Exception error){if(Model!=null)Model.Dispose();Model=null;Device="failed: "+error.Message;Log("erase "+Device);return false;}
    }
    // Every fixed size run once, so a line's refinement does not wait for DirectML to compile it (300-900 ms a size on an RTX 4060).
    public static void Warm(Func<bool> wanted){if(WindowsMl.Here)WarmUp(wanted);else Device="missing";}
    [System.Runtime.CompilerServices.MethodImpl(System.Runtime.CompilerServices.MethodImplOptions.NoInlining)]
    static void WarmUp(Func<bool> wanted){
        foreach(var size in Sizes)lock(Gate){
            if(!wanted()||!Load())return;var clock=Stopwatch.StartNew();
            try{Run(Session,new float[3*size.Width*size.Height],new float[size.Width*size.Height],size.Width,size.Height);Log("erase warm "+size.Width+"x"+size.Height+" ms="+clock.Elapsed.TotalMilliseconds.ToString("0.0"));}
            catch(Exception error){Log("erase warm failed: "+error.Message);return;}
        }
    }
    [ComImport,Guid("5b0d3235-4dba-4d44-865e-8f1d0e4fd04d"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMemoryBufferByteAccess{void GetBuffer(out IntPtr buffer,out uint capacity);}
    static float[] Run(LearningModelSession session,float[] image,float[] mask,int w,int h){
        var binding=new LearningModelBinding(session);
        binding.Bind("image",TensorFloat.CreateFromArray(new long[]{1,3,h,w},image));binding.Bind("mask",TensorFloat.CreateFromArray(new long[]{1,1,h,w},mask));
        var result=session.Evaluate(binding,"");var output=(TensorFloat)result.Outputs["inpainted"];var o=new float[3*w*h];
        using(var reference=output.CreateReference()){IntPtr data;uint capacity;((IMemoryBufferByteAccess)reference).GetBuffer(out data,out capacity);
            if(capacity<o.Length*4)throw new InvalidOperationException("text erase: output "+capacity+" bytes for "+w+"x"+h);Marshal.Copy(data,o,0,o.Length);}
        output.Dispose();binding.Clear();return o;
    }
    // The patch's masked pixels from the model, on the picture px (BGRA, W x H) the patch was made from. False: not refined.
    public static bool Refine(Patch patch,byte[] px,int W,int H){if(WindowsMl.Here)return Paint(patch,px,W,H);Device="missing";return false;}
    [System.Runtime.CompilerServices.MethodImpl(System.Runtime.CompilerServices.MethodImplOptions.NoInlining)]
    static bool Paint(Patch patch,byte[] px,int W,int H){
        lock(Gate){
            if(!Load())return false;var clock=Stopwatch.StartNew();
            var a=patch.Area;int margin=24;var crop=Rectangle.Intersect(new Rectangle(0,0,W,H),Rectangle.Inflate(a,margin,margin));
            double scale=Math.Min(1.0,Math.Min(1024.0/crop.Width,384.0/crop.Height));int sw=Math.Max(8,(int)Math.Round(crop.Width*scale)),sh=Math.Max(8,(int)Math.Round(crop.Height*scale));
            Size size=Sizes[Sizes.Length-1];foreach(var s in Sizes)if(s.Width>=sw&&s.Height>=sh){size=s;break;}
            sw=Math.Min(sw,size.Width);sh=Math.Min(sh,size.Height);int bw=size.Width,bh=size.Height,plane=bw*bh;
            // the crop and its mask shrunk to sw x sh, the rest of the fixed size its edge pixels repeated (and not masked)
            var small=Resample(Crop(px,W,crop),crop.Width,crop.Height,sw,sh);
            var full=new bool[crop.Width*crop.Height];
            for(int y=0;y<a.Height;y++)for(int x=0;x<a.Width;x++)if(patch.Mask[y*a.Width+x])full[(y+a.Top-crop.Top)*crop.Width+x+a.Left-crop.Left]=true;
            var m=new float[plane];var image=new float[3*plane];
            for(int y=0;y<bh;y++)for(int x=0;x<bw;x++){int sx=Math.Min(x,sw-1),sy=Math.Min(y,sh-1),i=(sy*sw+sx)*4,o=y*bw+x;
                bool masked=x<sw&&y<sh&&full[Math.Min(crop.Height-1,(int)(sy/scale))*crop.Width+Math.Min(crop.Width-1,(int)(sx/scale))];
                m[o]=masked?1:0;if(masked)continue;
                image[o]=small[i+2]/127.5f-1;image[plane+o]=small[i+1]/127.5f-1;image[plane*2+o]=small[i]/127.5f-1;}
            /* a masked pixel's whole neighbourhood in the shrunk crop: the mask grown one pixel, so no glyph edge is left to copy */
            var grown=Dilate(Array.ConvertAll(m,v=>v>0),bw,bh,1);for(int i=0;i<plane;i++)if(grown[i]&&m[i]==0){m[i]=1;image[i]=image[plane+i]=image[plane*2+i]=0;}
            float[] output;
            try{output=Run(Session,image,m,bw,bh);}catch(Exception error){Log("erase run failed: "+error.Message);return false;}
            // back to the crop's size, on the masked pixels only
            var back=new byte[sw*sh*4];for(int y=0;y<sh;y++)for(int x=0;x<sw;x++){int o=y*bw+x,i=(y*sw+x)*4;
                back[i+2]=Byte((output[o]+1)*127.5f);back[i+1]=Byte((output[plane+o]+1)*127.5f);back[i]=Byte((output[plane*2+o]+1)*127.5f);back[i+3]=255;}
            var large=Resample(back,sw,sh,crop.Width,crop.Height);
            for(int y=0;y<a.Height;y++)for(int x=0;x<a.Width;x++){int k=y*a.Width+x;if(!patch.Mask[k])continue;int s=((y+a.Top-crop.Top)*crop.Width+x+a.Left-crop.Left)*4,o=k*4;
                patch.Pixels[o]=large[s];patch.Pixels[o+1]=large[s+1];patch.Pixels[o+2]=large[s+2];}
            LastMs=clock.Elapsed.TotalMilliseconds;Log("erase gpu "+crop.Width+"x"+crop.Height+" in "+bw+"x"+bh+" ms="+LastMs.ToString("0.0"));
            return true;
        }
    }
    static byte Byte(float v){return (byte)Math.Max(0,Math.Min(255,Math.Round(v)));}
    static byte[] Resample(byte[] src,int w,int h,int tw,int th){
        if(w==tw&&h==th)return src;
        using(var from=Bitmap(src,w,h))using(var to=new Bitmap(tw,th,PixelFormat.Format32bppArgb)){
            using(var g=Graphics.FromImage(to)){g.InterpolationMode=InterpolationMode.HighQualityBilinear;g.PixelOffsetMode=PixelOffsetMode.HighQuality;
                using(var attr=new ImageAttributes()){attr.SetWrapMode(WrapMode.TileFlipXY);g.DrawImage(from,new Rectangle(0,0,tw,th),0,0,w,h,GraphicsUnit.Pixel,attr);}}
            return Bytes(to);}
    }
    public static Bitmap Bitmap(byte[] px,int w,int h){var b=new Bitmap(w,h,PixelFormat.Format32bppArgb);var d=b.LockBits(new Rectangle(0,0,w,h),ImageLockMode.WriteOnly,PixelFormat.Format32bppArgb);
        try{for(int y=0;y<h;y++)Marshal.Copy(px,y*w*4,d.Scan0+y*d.Stride,w*4);}finally{b.UnlockBits(d);}return b;}
    public static byte[] Bytes(Bitmap b){var d=b.LockBits(new Rectangle(0,0,b.Width,b.Height),ImageLockMode.ReadOnly,PixelFormat.Format32bppArgb);
        try{var o=new byte[b.Width*b.Height*4];for(int y=0;y<b.Height;y++)Marshal.Copy(d.Scan0+y*d.Stride,o,y*b.Width*4,b.Width*4);return o;}finally{b.UnlockBits(d);}}
    // 2026-12-18 live test (WHITE ALBUM2 「その騒がしさをかき消すように、／空から降りてくる粉雪は、／ますますその数を増やしていく。」): the
    // game types its line out, each character fading in, and the read 250 ms after the line caught it half drawn: the third row
    // and the last characters were too faint to be found, the patch left them, and they came up under MeguLit's line. A line is
    // erased once the box stands still: two reads StepMs apart (four frames at 60 fps) on which at most StillShare % of the box's
    // 4 x 4 cells changed by more than 12 grey levels. Measured on the recording: 0.24-3.6 % per 80 ms while the text types or
    // fades, at most 0.07 % once it stands (the box's own snowflakes and glow included). A line that never stands still (text that
    // keeps moving) is read on its MaxReads-th picture.
    public sealed class Settle{
        public const int StepMs=80,MaxReads=30;public const double StillShare=.15;
        byte[] last;string line;int reads;
        public int Reads{get{return reads;}}
        // true: erase on this picture (of a client W x H, 32bpp; box: the dialogue box on it) for this line
        public bool Still(byte[] px,int W,int H,Rectangle box,string source){
            var now=Signature(px,W,H,box);
            if(source!=line){line=source;reads=0;last=null;}
            bool still=last!=null&&last.Length==now.Length&&Changed(last,now)<=StillShare;
            last=now;reads++;
            return still||reads>=MaxReads;
        }
        public void Reset(){last=null;line=null;reads=0;}
    }
    // the box as 4 x 4 cells of grey
    public static byte[] Signature(byte[] px,int W,int H,Rectangle box){
        box=Rectangle.Intersect(box,new Rectangle(0,0,W,H));int cw=box.Width/4,ch=box.Height/4;var o=new byte[Math.Max(0,cw*ch)];
        for(int cy=0;cy<ch;cy++)for(int cx=0;cx<cw;cx++){int sum=0;
            for(int y=0;y<4;y++){int i=((box.Top+cy*4+y)*W+box.Left+cx*4)*4;for(int x=0;x<4;x++,i+=4)sum+=px[i]*29+px[i+1]*150+px[i+2]*77;}
            o[cy*cw+cx]=(byte)(sum/(16*256));}
        return o;
    }
    // the share (%) of cells that changed by more than 12 grey levels
    public static double Changed(byte[] a,byte[] b){if(a.Length!=b.Length||a.Length==0)return 100;int n=0;for(int i=0;i<a.Length;i++)if(Math.Abs(a[i]-b[i])>12)n++;return n*100.0/a.Length;}
    // What follows the fast fill: nothing on a box of one colour or a gradient; on a textured one the model where there is a GPU,
    // else the fast fill stays (none / aot / blur).
    public static string Plan(Patch patch,bool gpu){return !patch.Textured?"none":gpu?"aot":"blur";}
    // The patch as a PNG (straight alpha), base64.
    public static string Png(Patch patch){using(var b=Bitmap(patch.Pixels,patch.Area.Width,patch.Area.Height))using(var s=new MemoryStream()){b.Save(s,ImageFormat.Png);return Convert.ToBase64String(s.ToArray());}}

    // A hardware adapter (not WARP, not the basic render driver) by its LUID; any one when luid is 0.
    [ComImport,Guid("770aae78-f26f-4dba-a829-253c83d1b387"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IDXGIFactory1{void SetPrivateData();void SetPrivateDataInterface();void GetPrivateData();void GetParent();
        [PreserveSig]int EnumAdapters(uint index,out IntPtr adapter);void MakeWindowAssociation();void GetWindowAssociation();void CreateSwapChain();void CreateSoftwareAdapter();
        [PreserveSig]int EnumAdapters1(uint index,out IDXGIAdapter1 adapter);}
    [ComImport,Guid("29038f61-3839-4626-91fd-086879011a05"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IDXGIAdapter1{void SetPrivateData();void SetPrivateDataInterface();void GetPrivateData();void GetParent();
        void EnumOutputs();void GetDesc();void CheckInterfaceSupport();[PreserveSig]int GetDesc1(out AdapterDesc desc);}
    [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)]
    struct AdapterDesc{[MarshalAs(UnmanagedType.ByValTStr,SizeConst=128)]public string Description;public uint VendorId,DeviceId,SubSysId,Revision;
        public UIntPtr DedicatedVideoMemory,DedicatedSystemMemory,SharedSystemMemory;public uint LuidLow;public int LuidHigh;public uint Flags;}
    [DllImport("dxgi.dll")]static extern int CreateDXGIFactory1(ref Guid riid,[MarshalAs(UnmanagedType.IUnknown)]out object factory);
    static bool HardwareGpu(){return HardwareAdapter(0,0);}
    static bool HardwareAdapter(uint low,int high){
        try{var iid=typeof(IDXGIFactory1).GUID;object o;if(CreateDXGIFactory1(ref iid,out o)!=0)return false;var factory=(IDXGIFactory1)o;
            try{for(uint i=0;;i++){IDXGIAdapter1 a;if(factory.EnumAdapters1(i,out a)!=0)return false;
                try{AdapterDesc d;if(a.GetDesc1(out d)!=0)continue;bool software=(d.Flags&2)!=0||d.VendorId==0x1414&&d.DeviceId==0x8c;
                    if(software)continue;if(low==0&&high==0||d.LuidLow==low&&d.LuidHigh==high)return true;}
                finally{Marshal.ReleaseComObject(a);}}}
            finally{Marshal.ReleaseComObject(factory);}}
        catch{return false;}
    }
    static void Log(string line){
        string path=TextDetect.LogPath;if(path==null)return;
        try{File.AppendAllText(path,DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ss.fffZ")+" "+line+Environment.NewLine);}catch{}
    }
}
