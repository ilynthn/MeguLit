// SPDX-License-Identifier: GPL-3.0-or-later
using System;using System.Collections.Generic;using System.Diagnostics;using System.Drawing;using System.Drawing.Drawing2D;using System.Drawing.Imaging;
using System.IO;using System.Runtime.InteropServices;
using Windows.AI.MachineLearning;
// 2026-12-18 cover mode on a game without a profile (owner approved shipping the model): where the dialogue box and its lines are.
// PP-OCRv4 text detection (PaddleOCR, Apache-2.0; the ONNX export RapidOCR publishes, pinned by sha256 in tools/package-text-detect.ps1)
// runs on Windows ML: the GPU through DirectML when there is one, else the CPU. It runs when the box has to be found again (the
// first line, another scene, another window size) and for the empty-box check of 像游戏原框, never per frame. Every run is timed
// into logs/text-detect.log. No model, or a model Windows ML cannot run: Lines() is null and the caller keeps Windows OCR.
// Windows ML came with Windows 10 1809. On an older one its types do not exist, and a method that names them throws the moment it is
// called, before any try of its own: on a thread of its own that ended the whole bridge (2026-12-30, Windows 10 1607, #2901). So what
// other files call in TextDetect, TextRead and TextErase asks Here first and names none of those types itself: there is no model there.
public static class WindowsMl{
    static readonly bool here=Look();
    public static bool Here{get{return here;}}
    static bool Look(){try{Touch();return true;}catch(Exception){return false;}}
    [System.Runtime.CompilerServices.MethodImpl(System.Runtime.CompilerServices.MethodImplOptions.NoInlining)]
    static void Touch(){GC.KeepAlive(typeof(LearningModel));GC.KeepAlive(typeof(LearningModelSession));}
}
public static class TextDetect{
    public const string ModelName="ch_PP-OCRv4_det_infer.onnx";
    static readonly object Gate=new object();
    static LearningModel Model;static LearningModelSession Session;static string InputName,OutputName;static bool Tried;
    public static string ModelPath=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"text-detect",ModelName);
    public static string LogPath=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"..","logs","text-detect.log");
    // gpu (DirectML), cpu, or why there is no detector (missing / failed: ...)
    public static string Device="";public static double LastMs;
    // Tests and timing: open another model file, or the CPU only. Takes effect on the next run.
    public static void Open(string path,bool cpuOnly){lock(Gate){if(WindowsMl.Here)Close();ModelPath=path;Gpu=!cpuOnly;}}
    // The GPU is for cover mode, which has a line waiting. A look at the options (at most one a line, on a thread of its own) runs on the CPU:
    // it takes nothing from the game's GPU, loads in a third of the time and gives its memory back when let go (measured 2026-12-25: 180 to
    // 50 MB; DirectML kept 290 of 330).
    static bool Gpu;
    static void Close(){if(Session!=null)Session.Dispose();if(Model!=null)Model.Dispose();Session=null;Model=null;Tried=false;Device="";}
    public static bool Available{get{if(!WindowsMl.Here){Device="missing";return false;}lock(Gate){bool there=Load();Used();return there;}}}
    // Not used for a while (the options are looked for now and then, core/choice-look.cjs): the model is let go, the next use loads it again.
    // Cover mode keeps its own: its next line must not wait for the load. TextRead lets its own go the same way.
    public static int IdleMs=120000;
    static readonly System.Threading.Timer Idle=new System.Threading.Timer(delegate{lock(Gate)if(Session!=null&&Environment.TickCount-LastUse>=IdleMs-50&&!Gpu){Close();Log("released, not used");}});
    static int LastUse;
    static void Used(){if(Session==null)return;LastUse=Environment.TickCount;Idle.Change(IdleMs,System.Threading.Timeout.Infinite);}
    // Cover mode that has to find its box (2026-12-18): the model loaded, its session made and run once at the size a picture of
    // the game is read at, when the user turns it on, so the first line does not wait for it (RTX 4080: 2447 ms for the first line,
    // load and session included, about 90 ms each after). The run is what DirectML pays once per input size (993 ms there).
    // wanted is asked under the lock: cover turned off before this ran, nothing is loaded.
    public static void Warm(int width,int height,Func<bool> wanted){if(WindowsMl.Here)WarmUp(width,height,wanted);else Device="missing";}
    [System.Runtime.CompilerServices.MethodImpl(System.Runtime.CompilerServices.MethodImplOptions.NoInlining)]
    static void WarmUp(int width,int height,Func<bool> wanted){
        lock(Gate){
            if(!wanted())return;if(!Gpu)Close();Gpu=true;if(!Load()||width<32||height<32)return;
            var clock=Stopwatch.StartNew();int w,h;Shape(width,height,out w,out h);
            try{Run(Session,new float[3*w*h],w,h);Log(Device+" warm "+width+"x"+height+" in "+w+"x"+h+" ms="+clock.Elapsed.TotalMilliseconds.ToString("0.0"));}
            catch(Exception error){Log(Device+" warm failed: "+error.Message);}
        }
    }
    // Cover off (or a box given again): the session and the model let go, the GPU memory they hold with them.
    // Off the caller's thread, which is the bridge's own: a warm-up or a run holds Gate for as long as it takes (2026-12-23 live
    // test: 14 s on a busy PC), and the bridge waited there with its click regions, layout and layer not moving. wanted is asked
    // under the lock as for Warm: cover turned on again before this ran, the model stays.
    public static void Release(Func<bool> wanted){if(WindowsMl.Here)new System.Threading.Thread(delegate(){lock(Gate)if(!wanted()){Close();Gpu=false;}}){IsBackground=true}.Start();}
    static void Shape(int width,int height,out int w,out int h){Shape(width,height,0,out w,out h);}
    static void Shape(int width,int height,int side,out int w,out int h){
        double scale=side>0?(double)side/Math.Max(width,height):Math.Min(1.0,(double)Side/Math.Max(width,height));
        w=Math.Max(32,(int)Math.Round(width*scale/32)*32);h=Math.Max(32,(int)Math.Round(height*scale/32)*32);
    }
    static bool Load(){
        if(Tried)return Session!=null;Tried=true;
        if(!File.Exists(ModelPath)){Device="missing";return false;}
        try{Model=LearningModel.LoadFromFilePath(ModelPath);InputName=Model.InputFeatures[0].Name;OutputName=Model.OutputFeatures[0].Name;}
        catch(Exception error){Model=null;Device="failed: "+error.Message;Log(Device);return false;}
        var kinds=Gpu?new[]{LearningModelDeviceKind.DirectXHighPerformance,LearningModelDeviceKind.Cpu}:new[]{LearningModelDeviceKind.Cpu};
        foreach(var kind in kinds){
            try{var session=Start(Model,kind);
                /* a first run on a small picture: a device that loads the model but cannot run it fails here, not on a game's line */
                Run(session,new float[3*32*32],32,32);Session=session;Device=kind==LearningModelDeviceKind.Cpu?"cpu":"gpu";Log("ready "+Device);return true;}
            catch(Exception error){Log((kind==LearningModelDeviceKind.Cpu?"cpu":"gpu")+" failed: "+error.Message);}
        }
        Device="failed: no device";return false;
    }
    [ComImport,Guid("5b0d3235-4dba-4d44-865e-8f1d0e4fd04d"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMemoryBufferByteAccess{void GetBuffer(out IntPtr buffer,out uint capacity);}
    // On the CPU Windows ML takes every core and keeps them spinning between two steps: one look at the options cost 5 to 15 seconds of CPU
    // time in half a second, while the game draws. A few threads that sleep when they wait do the same work (ILearningModelSessionOptionsNative,
    // Windows 10 2004 and later; an older one runs as before).
    public static uint Threads=(uint)Math.Max(Math.Min(2,Environment.ProcessorCount),Math.Min(4,Environment.ProcessorCount/4));
    [ComImport,Guid("c71e953f-37b4-4564-8658-d8396866db0d"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface ISessionThreads{void SetIntraOpNumThreadsOverride(uint count);}
    [ComImport,Guid("5da37a26-0526-414b-91e4-2a0fa3ddba40"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface ISessionSpinning{void SetIntraOpThreadSpinning([MarshalAs(UnmanagedType.U1)]bool allow);}
    public static LearningModelSession Start(LearningModel model,LearningModelDeviceKind kind){
        if(kind==LearningModelDeviceKind.Cpu)try{return StartQuiet(model,kind);}catch(Exception error){Log("threads not limited: "+error.Message);}
        return new LearningModelSession(model,new LearningModelDevice(kind));
    }
    [System.Runtime.CompilerServices.MethodImpl(System.Runtime.CompilerServices.MethodImplOptions.NoInlining)]
    static LearningModelSession StartQuiet(LearningModel model,LearningModelDeviceKind kind){
        var options=new LearningModelSessionOptions();((ISessionThreads)(object)options).SetIntraOpNumThreadsOverride(Threads);
        var spinning=(object)options as ISessionSpinning;if(spinning!=null)spinning.SetIntraOpThreadSpinning(false);
        return new LearningModelSession(model,new LearningModelDevice(kind),options);
    }
    static float[] Run(LearningModelSession session,float[] input,int width,int height){
        var binding=new LearningModelBinding(session);
        binding.Bind(InputName,TensorFloat.CreateFromArray(new long[]{1,3,height,width},input));
        var result=session.Evaluate(binding,"");
        var output=(TensorFloat)result.Outputs[OutputName];
        var map=new float[width*height];
        using(var reference=output.CreateReference()){IntPtr data;uint capacity;((IMemoryBufferByteAccess)reference).GetBuffer(out data,out capacity);
            if(capacity<map.Length*4)throw new InvalidOperationException("text detector: output "+capacity+" bytes for "+width+"x"+height);Marshal.Copy(data,map,0,map.Length);}
        output.Dispose();binding.Clear();
        return map;
    }
    // The text on a picture: one rectangle per line (a column for vertical text), in the picture's pixels. Null when there is no detector.
    // side: how long the longer side is when it is read (0: at most 960, never enlarged)
    public static List<Rectangle> Lines(Bitmap image){return Lines(image,0);}
    public static List<Rectangle> Lines(Bitmap image,int side){if(WindowsMl.Here)return Look(image,side);Device="missing";return null;}
    [System.Runtime.CompilerServices.MethodImpl(System.Runtime.CompilerServices.MethodImplOptions.NoInlining)]
    static List<Rectangle> Look(Bitmap image,int side){
        lock(Gate){
            if(!Load())return null;
            var clock=Stopwatch.StartNew();
            int width,height;Shape(image.Width,image.Height,side,out width,out height);
            float[] map;
            try{map=Run(Session,Input(image,width,height),width,height);}
            catch(Exception error){Log(Device+" run failed: "+error.Message);return null;}
            var lines=Boxes(map,width,height,(double)image.Width/width,(double)image.Height/height,image.Width,image.Height);
            LastMs=clock.Elapsed.TotalMilliseconds;Used();
            Log(Device+" "+image.Width+"x"+image.Height+" in "+width+"x"+height+" lines="+lines.Count+" ms="+LastMs.ToString("0.0"));
            return lines;
        }
    }
    // BGR planes, PaddleOCR's det normalisation (mean .485 .456 .406, std .229 .224 .225 on BGR, as its det reads pictures)
    static float[] Input(Bitmap image,int width,int height){
        var data=new float[3*width*height];int plane=width*height;
        using(var resized=new Bitmap(width,height,PixelFormat.Format32bppArgb)){
            using(var g=Graphics.FromImage(resized)){g.InterpolationMode=InterpolationMode.HighQualityBilinear;g.PixelOffsetMode=PixelOffsetMode.HighQuality;g.DrawImage(image,0,0,width,height);}
            var bits=resized.LockBits(new Rectangle(0,0,width,height),ImageLockMode.ReadOnly,PixelFormat.Format32bppArgb);
            try{var row=new byte[bits.Stride];
                for(int y=0;y<height;y++){Marshal.Copy(bits.Scan0+y*bits.Stride,row,0,row.Length);
                    for(int x=0;x<width;x++){int o=x*4,i=y*width+x;
                        data[i]=(row[o]/255f-.485f)/.229f;data[plane+i]=(row[o+1]/255f-.456f)/.224f;data[plane*2+i]=(row[o+2]/255f-.406f)/.225f;}}}
            finally{resized.UnlockBits(bits);}
        }
        return data;
    }
    // DB post-processing as PaddleOCR does it, kept to upright rectangles: pixels over .3, one region per connected group, kept when its
    // mean is .6 or more, grown by area*1.5/perimeter (the shrink the model was trained with), then pieces of one line joined.
    static List<Rectangle> Boxes(float[] map,int width,int height,double sx,double sy,int limitW,int limitH){
        var seen=new int[map.Length];int id=0;var stack=new int[map.Length];var found=new List<Rectangle>();
        for(int start=0;start<map.Length;start++){
            if(seen[start]!=0||map[start]<=.3f)continue;id++;
            int top=0,left=start%width,right=left,up=start/width,down=up;double sum=0;int count=0;
            stack[top++]=start;seen[start]=id;
            while(top>0){int p=stack[--top],x=p%width,y=p/width;sum+=map[p];count++;
                if(x<left)left=x;if(x>right)right=x;if(y<up)up=y;if(y>down)down=y;
                if(x>0&&seen[p-1]==0&&map[p-1]>.3f){seen[p-1]=id;stack[top++]=p-1;}
                if(x<width-1&&seen[p+1]==0&&map[p+1]>.3f){seen[p+1]=id;stack[top++]=p+1;}
                if(y>0&&seen[p-width]==0&&map[p-width]>.3f){seen[p-width]=id;stack[top++]=p-width;}
                if(y<height-1&&seen[p+width]==0&&map[p+width]>.3f){seen[p+width]=id;stack[top++]=p+width;}}
            int w=right-left+1,h=down-up+1;if(Math.Min(w,h)<3||sum/count<.6)continue;
            Straight(seen,id,width,ref left,ref right,ref up,ref down);w=right-left+1;h=down-up+1;if(Math.Min(w,h)<3)continue;
            double grow=w*h*1.5/(2.0*(w+h));
            int l=Math.Max(0,(int)Math.Floor((left-grow)*sx)),t=Math.Max(0,(int)Math.Floor((up-grow)*sy));
            int r=Math.Min(limitW,(int)Math.Ceiling((right+1+grow)*sx)),b=Math.Min(limitH,(int)Math.Ceiling((down+1+grow)*sy));
            if(r>l&&b>t)found.Add(Rectangle.FromLTRB(l,t,r,b));
        }
        return Join(found);
    }
    // A region that also took in something beside the line (WHITE ALBUM2: the logo's arc behind the second line) is kept to its
    // line: across the region, the band most of it covers; the run of columns (rows, for vertical text) that lie on that band.
    static void Straight(int[] label,int id,int width,ref int left,ref int right,ref int up,ref int down){
        bool across=right-left>=down-up;int n=across?right-left+1:down-up+1;var lo=new int[n];var hi=new int[n];
        for(int k=0;k<n;k++){lo[k]=int.MaxValue;hi[k]=-1;}
        for(int y=up;y<=down;y++)for(int x=left;x<=right;x++){if(label[y*width+x]!=id)continue;int k=across?x-left:y-up,v=across?y:x;if(v<lo[k])lo[k]=v;if(v>hi[k])hi[k]=v;}
        var a=new List<int>();var b=new List<int>();for(int k=0;k<n;k++)if(hi[k]>=0){a.Add(lo[k]);b.Add(hi[k]);}
        if(a.Count==0)return;a.Sort();b.Sort();int m0=a[a.Count/2],m1=b[b.Count/2],size=m1-m0+1;
        int bestStart=0,bestLength=0,runStart=-1;
        for(int k=0;k<=n;k++){bool on=k<n&&hi[k]>=0&&Math.Min(hi[k],m1)-Math.Max(lo[k],m0)+1>=size*.5;
            if(on&&runStart<0)runStart=k;if(!on&&runStart>=0){if(k-runStart>bestLength){bestLength=k-runStart;bestStart=runStart;}runStart=-1;}}
        if(bestLength==0)return;
        if(across){right=left+bestStart+bestLength-1;left+=bestStart;up=m0;down=m1;}else{down=up+bestStart+bestLength-1;up+=bestStart;left=m0;right=m1;}
    }
    // Pieces on one row (a space, a wide punctuation mark split the line) are one line: they share most of their height and the gap
    // between them is under a glyph. Pieces of one column of vertical text the same way, turned.
    static List<Rectangle> Join(List<Rectangle> boxes){
        var across=new List<Rectangle>();var down=new List<Rectangle>();
        foreach(var r in boxes)if(r.Width>=r.Height)across.Add(r);else down.Add(Turn(r));
        var all=JoinRows(across);foreach(var r in JoinRows(down))all.Add(Turn(r));
        all.Sort(delegate(Rectangle a,Rectangle b){return a.Top!=b.Top?a.Top.CompareTo(b.Top):a.Left.CompareTo(b.Left);});
        return all;
    }
    static List<Rectangle> JoinRows(List<Rectangle> boxes){
        boxes.Sort(delegate(Rectangle a,Rectangle b){return a.Left.CompareTo(b.Left);});
        bool joined=true;
        while(joined){joined=false;
            for(int i=0;i<boxes.Count&&!joined;i++)for(int j=i+1;j<boxes.Count;j++){
                Rectangle a=boxes[i],b=boxes[j];int share=Math.Min(a.Bottom,b.Bottom)-Math.Max(a.Top,b.Top),small=Math.Min(a.Height,b.Height);
                if(share<small*.6||Math.Max(a.Height,b.Height)>small*1.6)continue;
                int gap=Math.Max(a.Left,b.Left)-Math.Min(a.Right,b.Right);if(gap>small)continue;
                boxes[i]=Rectangle.Union(a,b);boxes.RemoveAt(j);joined=true;break;}
        }
        return boxes;
    }
    // x and y swapped: a column of vertical text is a row of the turned picture
    static Rectangle Turn(Rectangle r){return new Rectangle(r.Y,r.X,r.Height,r.Width);}
    static byte[] Turn(byte[] px,int W,int H){var t=new byte[px.Length];
        for(int y=0;y<H;y++)for(int x=0;x<W;x++)System.Buffer.BlockCopy(px,(y*W+x)*4,t,(x*H+y)*4,4);return t;}

    // Fresh: the lines of the block that were not on the picture of the line before (all of them without one). Continues: the line
    // before is still shown, before the fresh lines (above them; to their right, vertical): the game adds its lines to a page (NVL).
    // Size: the height of its lines (the width of its columns).
    public sealed class Found{public Rectangle Box;public List<Rectangle> Lines,Fresh;public bool Page,Vertical,Continues;public int Size;}
    // The dialogue on a whole game picture: the lines that read as one block of the game's text (rows of one size aligned at their
    // start, the bottom of the picture first, a block that starts past the middle of the picture last; the length of the line on
    // screen, when known, picks between blocks; readings beside a line left out), and the box they sit in: from the text outward as
    // far as the box's own colour goes, or to the picture's edge. A block over 40% of the picture across its lines is a page of text
    // (NVL): the box is the block with a margin.
    // Vertical text (columns, read from the right) is found the same way on the picture turned (x and y swapped): its columns are
    // rows there, aligned at their top, and its readings lie to their right, below them there. The rows and the columns compete for
    // the dialogue by the same score.
    // kept (2026-12-18, NVL in cover mode): the lines that stand as they stood on the picture of the line before (Kept); null when
    // there is none. The new line is where the game drew something new: a block with a fresh line wins over one without (a scene's
    // own lettering, a page's earlier lines that wrap off on their own). before: where the line before was found; with it still
    // shown before the fresh lines, the game is adding to a page.
    public static Found Locate(Bitmap frame,List<Rectangle> all,int chars){return Locate(frame,all,chars,null,null);}
    public static Found Locate(Bitmap frame,List<Rectangle> all,int chars,List<Rectangle> kept,List<Rectangle> before){
        int W=frame.Width,H=frame.Height;double glyph=Math.Max(8,H*.014);var rows=new List<Rectangle>();var columns=new List<Rectangle>();
        var same=new HashSet<Rectangle>();bool fresh=false;
        foreach(var r in all){bool k=kept!=null&&kept.Contains(r);
            if(r.Height>=glyph&&r.Width>=r.Height*1.5){rows.Add(r);if(k)same.Add(r);else fresh=true;}
            else if(r.Width>=glyph&&r.Height>=r.Width*1.5){columns.Add(Turn(r));if(k)same.Add(Turn(r));else fresh=true;}}
        if(kept==null)fresh=false;
        double across,down;var row=Block(rows,W,H,chars,false,fresh?same:null,out across);var column=Block(columns,H,W,chars,true,fresh?same:null,out down);
        if(row==null&&column==null)return null;
        byte[] px=Bytes(frame);bool turned=!(column==null||row!=null&&across>=down);
        var found=turned?Frame(Turn(px,W,H),H,W,column):Frame(px,W,H,row);
        found.Size=Median(found.Lines);
        found.Fresh=kept==null?new List<Rectangle>(found.Lines):found.Lines.FindAll(r=>!same.Contains(r));
        if(before!=null&&found.Fresh.Count>0){
            var news=Union(found.Fresh);
            foreach(var b in before){var t=turned?Turn(b):b;
                /* the line before, as it stood (one of the kept lines in its place), wholly before the new lines and over the same
                   stretch of the page (not in line with them at the start: Fate/stay night draws 「―――― as rules the detector leaves out) */
                bool shown=false;foreach(var s in same)if(Math.Abs(s.Top-t.Top)<=Math.Max(2,found.Size/4)&&Math.Abs(s.Left-t.Left)<=Math.Max(2,found.Size/4)){shown=true;break;}
                /* turned, the columns read from the right lie from the bottom up */
                if(shown&&(turned?t.Top>=news.Bottom-2:t.Bottom<=news.Top+2)&&Math.Min(t.Right,news.Right)>Math.Max(t.Left,news.Left)){found.Continues=true;break;}}
        }
        if(!turned)return found;
        found.Box=Turn(found.Box);found.Lines=found.Lines.ConvertAll(Turn);found.Fresh=found.Fresh.ConvertAll(Turn);found.Vertical=true;
        Comparison<Rectangle> right=delegate(Rectangle a,Rectangle b){return b.Right.CompareTo(a.Right);};found.Lines.Sort(right);found.Fresh.Sort(right);
        return found;
    }
    // 2026-12-18 cover mode in place (TextErase): the rows of the game's line on a picture of its box, Locate's choice of block (rows
    // of one size aligned at their start, the length of the line picking between blocks) without the box around it; a row much
    // lower than the block's own (a button's label beside it) left out. A line starts in the left half of its box (left-aligned or
    // centred, also while it types out): rows only on the right are the box's own buttons and click-wait mark, as on a box drawn
    // before the line's first character, and are not the line. Null without such rows.
    public static List<Rectangle> Dialogue(List<Rectangle> all,int W,int H,int chars){
        /* a row is wider than tall; 2026-12-18 live test (euphoria, cover mode in place): a line of two or three characters (っ！, あ。)
           is about as wide as tall, and with the 1.5 the line had no row at all */
        double glyph=Math.Max(8,H*.014),wide=chars>0&&chars<=4?.8:1.5;var rows=all.FindAll(r=>r.Height>=glyph&&r.Width>=r.Height*wide);double score;
        var block=Block(rows,W,H,chars,false,null,out score);if(block==null)return null;
        int tall=0;foreach(var r in block)tall=Math.Max(tall,r.Height);block.RemoveAll(r=>r.Height<tall*.7);
        int left=W;foreach(var r in block)left=Math.Min(left,r.Left);if(left>W*.5)return null;
        block.Sort((a,b)=>a.Top.CompareTo(b.Top));return block;
    }
    // The lines of `now` that stand as they stood on `then` (both W x H, 32bpp): a line of `earlier` in the same place (top, bottom and
    // start within a fifth of a line) with the same pixels along what both show, the end of the line left out (the wait mark after
    // the last character goes when the next line comes; a line still typing out is shorter). Both turned for a column.
    public static List<Rectangle> Kept(byte[] now,byte[] then,int W,int H,List<Rectangle> lines,List<Rectangle> earlier){
        var kept=new List<Rectangle>();if(then==null||earlier==null||now.Length!=then.Length)return kept;
        foreach(var r in lines){bool across=r.Width>=r.Height;int size=across?r.Height:r.Width,tol=Math.Max(2,size/5);
            foreach(var p in earlier){
                if(across?Math.Abs(p.Top-r.Top)>tol||Math.Abs(p.Bottom-r.Bottom)>tol||Math.Abs(p.Left-r.Left)>tol:Math.Abs(p.Left-r.Left)>tol||Math.Abs(p.Right-r.Right)>tol||Math.Abs(p.Top-r.Top)>tol)continue;
                var both=Rectangle.Intersect(r,p);if(across)both.Width-=size;else both.Height-=size;
                if(both.Width<4||both.Height<4)continue;
                long diff=0,n=0;
                for(int y=both.Top;y<both.Bottom;y+=2)for(int x=both.Left;x<both.Right;x+=2){int i=(y*W+x)*4;
                    diff+=Math.Abs(now[i]-then[i])+Math.Abs(now[i+1]-then[i+1])+Math.Abs(now[i+2]-then[i+2]);n+=3;}
                if(n>0&&diff<n*12){kept.Add(r);break;}
            }
        }
        return kept;
    }
    // The block of rows that is the dialogue, and its score; null without rows. `after`: readings follow their line (vertical text
    // turned) instead of lying above it. `along`: the picture's size along the rows. `kept` (with a fresh row somewhere): only a block
    // with a row not in it can be the new line.
    static List<Rectangle> Block(List<Rectangle> rows,int along,int H,int chars,bool after,HashSet<Rectangle> kept,out double top){
        top=-1;if(rows.Count==0)return null;
        rows.Sort(delegate(Rectangle a,Rectangle b){return a.Top.CompareTo(b.Top);});
        var blocks=new List<List<Rectangle>>();
        foreach(var r in rows){List<Rectangle> best=null;int off=int.MaxValue;
            foreach(var block in blocks){var last=block[block.Count-1];int h=Median(block);
                if(r.Top-last.Bottom>h*1.6||r.Top<last.Top)continue;
                if(r.Height<h*.6||r.Height>h*1.6)continue;
                int shift=Math.Abs(r.Left-block[0].Left);
                if(shift>h*3&&(Math.Min(r.Right,last.Right)-Math.Max(r.Left,last.Left))<Math.Min(r.Width,last.Width)/2)continue;
                if(shift<off){off=shift;best=block;}}
            if(best!=null)best.Add(r);else blocks.Add(new List<Rectangle>{r});}
        List<Rectangle> chosen=null;
        foreach(var block in blocks){
            /* readings: a row much lower than the block's own lines right beside one of them (above it; below it, turned) */
            block.RemoveAll(delegate(Rectangle r){foreach(var s in block){if(r.Height>=s.Height*.8)continue;
                if(after?r.Top+2>=s.Bottom&&r.Top-s.Bottom<s.Height*.5:r.Bottom-2<=s.Top&&s.Top-r.Bottom<s.Height*.5)return true;}return false;});
            if(kept!=null&&block.TrueForAll(r=>kept.Contains(r)))continue;
            double area=0,capacity=0;foreach(var r in block){area+=(double)r.Width*r.Height;capacity+=(double)r.Width/r.Height;}
            /* a game's lines start at its margin: a block that starts past the middle (Fate/stay night: lace on a CG) comes last */
            var u=Union(block);double score=area*(1+(double)(u.Top+u.Bottom)/2/H)*(u.Left>along*.55?.3:1);
            if(chars>0){double fit=capacity/chars;score*=fit>=.55&&fit<=1.8?2:fit<.3||fit>3?.4:1;}
            if(score>top){top=score;chosen=block;}}
        return chosen;
    }
    static Found Frame(byte[] px,int W,int H,List<Rectangle> lines){
        var text=Union(lines);int lh=Median(lines);
        if(text.Height>H*.4){var page=Rectangle.Intersect(new Rectangle(0,0,W,H),Rectangle.Inflate(text,lh,lh));return new Found{Box=page,Lines=lines,Page=true};}
        int[] tone=Tone(px,W,H,Rectangle.Inflate(text,lh/2,lh/2),lines);
        int boxTop=Grow(px,W,H,tone,true,text.Left,text.Right,text.Top-1,Math.Max(0,text.Top-lh*4),-1,Math.Max(3,(int)(lh*RunV)));
        int boxBottom=Grow(px,W,H,tone,true,text.Left,text.Right,text.Bottom,Math.Min(H,text.Bottom+lh*5),1,Math.Max(3,(int)(lh*RunV)));
        int boxLeft=Grow(px,W,H,tone,false,text.Top,text.Bottom,text.Left-1,0,-1,Math.Max(3,(int)(lh*RunH)));
        int boxRight=Grow(px,W,H,tone,false,text.Top,text.Bottom,text.Right,W,1,Math.Max(3,(int)(lh*RunH)));
        return new Found{Box=Rectangle.FromLTRB(boxLeft,boxTop,boxRight,boxBottom),Lines=lines,Page=false};
    }
    // The box's own colour: the median of what lies round and between the lines, the lines themselves left out.
    static int[] Tone(byte[] px,int W,int H,Rectangle around,List<Rectangle> lines){
        var hist=new int[3,256];around.Intersect(new Rectangle(0,0,W,H));
        for(int y=around.Top;y<around.Bottom;y+=2)for(int x=around.Left;x<around.Right;x+=2){bool text=false;foreach(var r in lines)if(r.Contains(x,y)){text=true;break;}
            if(text)continue;int i=(y*W+x)*4;hist[0,px[i]]++;hist[1,px[i+1]]++;hist[2,px[i+2]]++;}
        return new[]{Mid(hist,0),Mid(hist,1),Mid(hist,2)};
    }
    static int Mid(int[,] hist,int c){int total=0;for(int v=0;v<256;v++)total+=hist[c,v];int half=total/2,seen=0;for(int v=0;v<256;v++){seen+=hist[c,v];if(seen>half)return v;}return 0;}
    // From the text outward, row by row (or column by column) across [a0,a1): the box goes on while the median colour of the row stays
    // near the box's own; it ends where `run` rows in a row are off it, or where the rows off it run to `to`. Reaching `to` with the
    // box's colour = the box runs that far (the picture's edge).
    static int Grow(byte[] px,int W,int H,int[] tone,bool rows,int a0,int a1,int from,int to,int step,int run){
        a0=Math.Max(0,a0);a1=Math.Min(rows?W:H,a1);int far=0,first=-1;
        for(int at=from;step<0?at>=to:at<to;at+=step){
            var hist=new int[3,256];for(int s=a0;s<a1;s+=2){int i=rows?(at*W+s)*4:(s*W+at)*4;hist[0,px[i]]++;hist[1,px[i+1]]++;hist[2,px[i+2]]++;}
            double d=0;for(int c=0;c<3;c++){double v=Mid(hist,c)-tone[c];d+=v*v;}
            if(Math.Sqrt(d)>Reach){if(far==0)first=at;if(++far>=run)return step<0?first+1:first;}else far=0;
        }
        /* the picture's edge comes before `run` rows off the box's colour: the box still ends where they began */
        if(far>0)return step<0?first+1:first;
        return step<0?Math.Max(0,to):to;
    }
    /* the picture is read at most 960 px on its long side (PaddleOCR's det limit); a row of the box is one whose median colour is
       within 40 of the box's; the box ends after 3 rows (a tenth of a line) off it above and below, after 2.5 lines off it to the
       sides, so a decoration on its side (WHITE ALBUM2's snowflakes) does not end it */
    const int Side=960;const double Reach=40,RunV=.1,RunH=2.5;
    static int Median(List<Rectangle> rows){var h=new List<int>();foreach(var r in rows)h.Add(r.Height);h.Sort();return h[h.Count/2];}
    static Rectangle Union(List<Rectangle> rows){var u=rows[0];foreach(var r in rows)u=Rectangle.Union(u,r);return u;}
    static byte[] Bytes(Bitmap image){
        var bits=image.LockBits(new Rectangle(0,0,image.Width,image.Height),ImageLockMode.ReadOnly,PixelFormat.Format32bppArgb);
        try{var all=new byte[image.Width*image.Height*4];for(int y=0;y<image.Height;y++)Marshal.Copy(bits.Scan0+y*bits.Stride,all,y*image.Width*4,image.Width*4);return all;}
        finally{image.UnlockBits(bits);}
    }
    static void Log(string line){
        string path=LogPath;if(path==null)return;
        try{var fi=new FileInfo(path);if(fi.Exists&&fi.Length>512*1024)File.Delete(path);File.AppendAllText(path,DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ss.fffZ")+" "+line+Environment.NewLine);}catch{}
    }
}
