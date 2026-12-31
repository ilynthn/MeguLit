using System;
using System.Collections.Generic;
using System.Collections.Concurrent;
using System.Drawing;
using System.Drawing.Imaging;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading.Tasks;
using Windows.Globalization;
using Windows.Graphics.Imaging;
using Windows.Media.Ocr;
using Windows.Storage.Streams;

// Only reads the explicitly bound game's client image. Images stay in memory.
// This is a local image cover, not engine-level text suppression.
public sealed class GameTextMask : IDisposable {
    [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr hwnd,IntPtr dc,uint flags);
    sealed class Frame : IDisposable {
        public int Generation,Width,Height,Count; public Rectangle Region; public Bitmap Pixels; public string Message; public bool Skipped;
        public byte[] Background; public List<Rectangle> Boxes,Indicators; public double Advance;
        public void Dispose(){if(Pixels!=null){Pixels.Dispose();Pixels=null;}}
    }
    sealed class FastTemplate { public int Width,Height; public Rectangle Region; public byte[] Background; public List<Rectangle> Boxes; public double Advance; }
    FastTemplate Cached;
    readonly ConcurrentQueue<Frame> Frames=new ConcurrentQueue<Frame>();
    readonly Action<object> Emit;
    string Mode="local",Source="",LastMessage="";
    double X=2,Y=60,W=96,H=38,Radius=13,Padding=2;
    int Generation,LastWidth,LastHeight,FrameSerial,SurfaceX,SurfaceY; IntPtr LastTarget;
    bool Busy,Disposed,HasFrame,Fast=true,Blend=true; DateTime Next=DateTime.MinValue,Started,SourceChanged;
    public GameTextMask(Action<object> emit){Emit=emit;}
    static double Number(Dictionary<string,object> d,string k,double fallback,double min,double max){object v;double n;if(!d.TryGetValue(k,out v)||!Double.TryParse(Convert.ToString(v,CultureInfo.InvariantCulture),NumberStyles.Float,CultureInfo.InvariantCulture,out n)||Double.IsNaN(n)||Double.IsInfinity(n))return fallback;return Math.Max(min,Math.Min(max,n));}
    public void Configure(Dictionary<string,object> d){
        object v; string mode=d.TryGetValue("maskMode",out v)?Convert.ToString(v):"local";
        if(mode!="local"&&mode!="none"&&mode!="full")mode="none";
        bool fast=!d.TryGetValue("fastMask",out v)||!(v is bool)||((bool)v);
        bool blend=!d.TryGetValue("maskStyle",out v)||Convert.ToString(v)!="blur";
        double x=Number(d,"scanX",2,0,95),y=Number(d,"scanY",60,0,95),w=Number(d,"scanWidth",96,5,100),h=Number(d,"scanHeight",38,5,100),r=Number(d,"blurRadius",13,5,30),p=Number(d,"maskPadding",2,0,10);
        if(mode==Mode&&x==X&&y==Y&&w==W&&h==H&&r==Radius&&p==Padding&&fast==Fast&&blend==Blend)return;
        Mode=mode;X=x;Y=y;W=w;H=h;Radius=r;Padding=p;Fast=fast;Blend=blend;Invalidate();
        if(Mode!="local")Status("局部遮字已关闭");
    }
    public void SetSource(string source){
        source=source??"";if(source==Source)return;Source=source.Length>4000?source.Substring(0,4000):source;Generation++;SourceChanged=DateTime.UtcNow;Next=DateTime.UtcNow;
        coverSeen=null;if(CoverOn){CoverPending=true;CoverTries=0;CoverDue=DateTime.UtcNow.AddMilliseconds(250);}
        if(String.IsNullOrWhiteSpace(Source)){Hide();return;}
        if(Fast&&Active&&Cached!=null){
            try{var boxes=PredictBoxes(Source,Cached.Boxes,Cached.Advance,Cached.Region.Width,Cached.Region.Height);using(var pixels=RenderBackground(Cached.Background,Cached.Region.Width,Cached.Region.Height,boxes,Math.Max(3,(int)Math.Round(Padding*Cached.Width/1280))))SendPixels(pixels,Cached.Region,boxes.Count,true);}
            catch{ /* Retain the last valid cover until OCR catches up. */ }
        }else Hide();
    }
    void Invalidate(){Generation++;Cached=null;Hide();Next=DateTime.UtcNow;}
    void Status(string message){if(message==LastMessage)return;LastMessage=message;Emit(new{type="mask",maskMessage=message});}
    public Rectangle SurfaceRegion(int width,int height){return Active?ScanRegion(width,height,X,Y,W,H):Rectangle.Empty;}
    // Per-line backstop (user, 2026-11-09, WHITE ALBUM2): when the hook answered a replacement but the screen check still
    // sees the game's original line, this line alone is covered the OCR way; the next line goes back to the hook.
    string AssistSource;
    bool Active{get{return Mode=="local"||(AssistSource!=null&&AssistSource==Source&&Source.Length>0);}}
    public void Assist(string source){if(Mode=="local"||String.IsNullOrWhiteSpace(Source))return;AssistSource=Source;Next=DateTime.UtcNow;Status("本句原文未被隐藏，已临时用遮罩盖住");}
    public void Hide(){if(HasFrame){HasFrame=false;Emit(new{type="maskFrame",clear=true,id=++FrameSerial});}}
    void SendPixels(Bitmap pixels,Rectangle region,int count,bool provisional){
        using(var stream=new MemoryStream()){
            pixels.Save(stream,ImageFormat.Png);string png=Convert.ToBase64String(stream.ToArray());
            if(png.Length>2500000)throw new InvalidOperationException("局部遮罩图像过大，请缩小扫描范围");
            Emit(new{type="maskFrame",clear=false,id=++FrameSerial,png=png,x=region.X-SurfaceX,y=region.Y-SurfaceY,width=region.Width,height=region.Height,count=count,provisional=provisional});HasFrame=true;
        }
    }
    int scheduledEpoch;
    public bool Tick(IntPtr target,int left,int top,int width,int height,bool visible,int surfaceX,int surfaceY){
        if(Disposed)return false;
        SurfaceX=surfaceX;SurfaceY=surfaceY;
        object coverOut;while(CoverOut.TryDequeue(out coverOut))Emit(coverOut);
        /* 2026-12-23: full screen, another resolution, another screen's scale: what was read lies on the old size (the box, its picture, the
           erased rows), so the same line is read again on the new one, once the size has stood still and the reader has sent the
           box for it (CoverOf): before, the box here is still a place on the old size. It waited for the next line */
        if(CoverOn&&LastWidth>0&&target==LastTarget&&(width!=LastWidth||height!=LastHeight)){CoverStale=true;CoverResized=new CaptureSchedule.FrameGroup(CaptureSchedule.For(target).Epoch,4);settleFrames=null;coverSeen=null;CoverPending=true;CoverTries=0;CoverDue=CoverSettled=DateTime.UtcNow.AddMilliseconds(250);}
        if(CoverOn&&CoverPending&&CoverFor(width,height)&&!CoverBusy&&visible&&target!=IntPtr.Zero&&DateTime.UtcNow>=CoverDue)CoverRead(target,width,height);
        if(LayoutOn&&LayoutPending&&!LayoutBusy&&target!=IntPtr.Zero&&DateTime.UtcNow>=LayoutDue)LayoutRead(target,width,height);
        bool changed=false;
        if(target!=LastTarget||width!=LastWidth||height!=LastHeight){LastTarget=target;LastWidth=width;LastHeight=height;Invalidate();}
        Frame frame;
        while(Frames.TryDequeue(out frame)){
            Busy=false;
            using(frame){
                if(frame.Skipped)continue; // window dragged / minimised: keep the current cover, read again next time
                if(frame.Generation!=Generation||frame.Width!=width||frame.Height!=height)continue;
                if(!visible||!Active){Hide();continue;}
                if(frame.Pixels==null){if(!Fast||(DateTime.UtcNow-SourceChanged).TotalSeconds>1.5)Hide();if(!String.IsNullOrEmpty(frame.Message))Status(frame.Message);continue;}
                try{
                    Cached=new FastTemplate{Width=width,Height=height,Region=frame.Region,Background=frame.Background,Boxes=frame.Boxes,Advance=frame.Advance};
                    SendPixels(frame.Pixels,frame.Region,frame.Count,false);Status("已识别 "+frame.Count+" 个原文区域，遮罩已交给阅读层");
                }catch{Hide();Status("局部遮罩传递失败；请缩小扫描范围后重试");}
            }
        }
        if(!visible||target==IntPtr.Zero||!Active||String.IsNullOrWhiteSpace(Source)){Hide();return changed;}
        if(Busy){if((DateTime.UtcNow-Started).TotalSeconds>6){Hide();Status("游戏画面读取较慢；可在 Alt+T 关闭局部遮字，不会改动游戏");}return changed;}
        if(DateTime.UtcNow<Next)return changed;
        var schedule=CaptureSchedule.For(target);
        if(schedule.Paused||schedule.Epoch<=0||scheduledEpoch==schedule.Epoch)return changed;
        scheduledEpoch=schedule.Epoch;
        int generation=Generation;string source=Source;
        Rectangle region=ScanRegion(width,height,X,Y,W,H);
        int radius=Math.Max(5,(int)Math.Round(Radius*width/1280)),padding=Math.Max(1,(int)Math.Round(Padding*width/1280));
        bool blendBackground=Blend;var template=Cached;bool fastMask=Fast;
        Busy=true;Started=DateTime.UtcNow;Next=DateTime.UtcNow.AddMilliseconds((DateTime.UtcNow-SourceChanged).TotalSeconds<2?160:900);
        LoopWorker.Start(delegate(){
            Frame result=new Frame{Generation=generation,Width=width,Height=height,Region=region};
            try{
                using(Bitmap capture=Capture(target,width,height,region)){
                    var engine=OcrEngine.TryCreateFromLanguage(new Language("ja"));
                    if(engine==null)throw new InvalidOperationException("Windows 缺少日语 OCR；局部遮字不可用，不会铺整块底板");
                    var advances=new List<double>();var recognized=new List<string>();List<Rectangle> boxes=FindWords(capture,engine,source,advances,recognized);
                    // Do not shrink the immediate precover to a partially typed
                    // OCR result while the game is still revealing this line.
                    if(fastMask&&boxes.Count>0&&Normalize(String.Join("",recognized)).Length<Normalize(source).Length*.92){
                        if(template!=null&&template.Region.Width==capture.Width&&template.Region.Height==capture.Height)boxes.AddRange(PredictBoxes(source,template.Boxes,template.Advance,capture.Width,capture.Height));
                        else{advances.Sort();boxes.AddRange(PredictBoxes(source,boxes,advances.Count>0?advances[advances.Count/2]*1.1:24,capture.Width,capture.Height));}
                    }
                    result.Count=boxes.Count;
                    if(boxes.Count>0){advances.Sort();result.Advance=advances.Count>0?advances[advances.Count/2]*1.1:24;result.Boxes=boxes;var coverage=RefineCoverage(capture,MergeCoverage(boxes));result.Indicators=FindIndicators(capture,coverage);result.Background=blendBackground?Reconstruct(Bytes(capture),capture.Width,capture.Height,coverage,padding):Blur(Bytes(capture),capture.Width,capture.Height,radius);result.Pixels=RenderBackground(result.Background,capture.Width,capture.Height,coverage,padding,result.Indicators);}
                    else result.Message="尚未匹配到原文；请在 Alt+T 调整「原文字扫描范围」（"+LastOcr+"）";
                }
            }catch(OperationCanceledException){result.Skipped=true;}catch(Exception error){result.Message=error is InvalidOperationException?error.Message:"局部遮字无法读取此游戏画面；原文未被隐藏，可关闭或调整扫描范围";}
            lock(Frames){if(Disposed)result.Dispose();else Frames.Enqueue(result);}
        });
        return changed;
    }
    public static Rectangle ScanRegion(int width,int height,double x,double y,double w,double h){
        width=Math.Max(1,width);height=Math.Max(1,height);
        int l=Math.Min(width-1,Math.Max(0,(int)Math.Round(width*x/100))),t=Math.Min(height-1,Math.Max(0,(int)Math.Round(height*y/100)));
        return new Rectangle(l,t,Math.Max(1,Math.Min(width-l,(int)Math.Round(width*w/100))),Math.Max(1,Math.Min(height-t,(int)Math.Round(height*h/100))));
    }
    public static List<Rectangle> PredictBoxes(string text,List<Rectangle> previous,double advance,int width,int height){
        var result=new List<Rectangle>();if(previous==null||previous.Count==0)return result;
        int startX=width,startY=height;var heights=new List<int>();
        foreach(var box in previous){startX=Math.Min(startX,box.Left);startY=Math.Min(startY,box.Top);if(box.Height>5)heights.Add(box.Height);}
        heights.Sort();int glyphHeight=heights.Count>0?heights[heights.Count/2]:24;
        advance=Math.Max(8,Math.Min(glyphHeight*2,advance));double lineStep=glyphHeight*1.4;
        var tops=new List<int>();foreach(var box in previous){if(box.Height<glyphHeight*.6)continue;bool found=false;foreach(int top in tops)if(Math.Abs(top-box.Top)<glyphHeight*.6){found=true;break;}if(!found)tops.Add(box.Top);}tops.Sort();
        if(tops.Count>1){var gaps=new List<int>();for(int i=1;i<tops.Count;i++)gaps.Add(tops[i]-tops[i-1]);gaps.Sort();lineStep=Math.Max(glyphHeight+2,gaps[gaps.Count/2]);}
        int columns=Math.Max(1,(int)Math.Floor((width-startX-3)/advance)),row=0,column=0;
        if(tops.Count>1){int edge=startX;foreach(var box in previous)if(box.Top<startY+glyphHeight&&box.Bottom>startY)edge=Math.Max(edge,box.Right);columns=Math.Max(1,Math.Min(columns,(int)Math.Round((edge-startX)/advance)));}
        var chars=StringInfo.GetTextElementEnumerator((text??"").Replace("\r",""));
        while(chars.MoveNext()&&result.Count<1024){string c=chars.GetTextElement();if(c=="\n"){row++;column=0;continue;}if(column>=columns){row++;column=0;}int y=startY+(int)Math.Round(row*lineStep);if(y+glyphHeight>height)break;
            if(!String.IsNullOrWhiteSpace(c)){int x=startX+(int)Math.Floor(column*advance);var box=Rectangle.Intersect(new Rectangle(0,0,width,height),new Rectangle(x,y,(int)Math.Ceiling(advance),glyphHeight));if(box.Width>0&&box.Height>0)result.Add(box);}column++;
        }
        return result;
    }
    public sealed class ProbeResult {public bool Matched;public int JapaneseCharacters,Characters;}
    internal static ProbeResult ProbeOriginal(Bitmap image,string source){
      var engine=OcrEngine.TryCreateFromLanguage(new Language("ja"));if(engine==null)throw new Exception("系统日语 OCR 不可用，无法自动确认画面");
      using(var memory=new MemoryStream()){
       image.Save(memory,ImageFormat.Png);using(var random=new InMemoryRandomAccessStream()){
        using(var writer=new DataWriter(random.GetOutputStreamAt(0))){writer.WriteBytes(memory.ToArray());Await<uint>(writer.StoreAsync());Await<bool>(writer.FlushAsync());writer.DetachStream();}
        random.Seek(0);var decoder=Await<BitmapDecoder>(BitmapDecoder.CreateAsync(random));
        using(var software=Await<SoftwareBitmap>(decoder.GetSoftwareBitmapAsync(BitmapPixelFormat.Bgra8,BitmapAlphaMode.Premultiplied))){
         var ocr=Await<OcrResult>(engine.RecognizeAsync(software));var result=new ProbeResult();
         foreach(var line in ocr.Lines){if(Matches(line.Text,source))result.Matched=true;foreach(char c in line.Text){if(!Char.IsWhiteSpace(c))result.Characters++;if((c>=0x3040&&c<=0x30ff)||(c>=0x3400&&c<=0x9fff))result.JapaneseCharacters++;}}
         return result;
        }
       }
      }
    }
    internal static Bitmap Capture(IntPtr hwnd,int width,int height,Rectangle region,bool verify=false,CaptureSchedule.Use use=CaptureSchedule.Use.Mask,CaptureSchedule.FrameGroup group=null){
        if(width<1||height<1||width>7680||height>4320)throw new InvalidOperationException("游戏画面尺寸暂不支持局部遮字");
        using(var client=new Bitmap(width,height,PixelFormat.Format24bppRgb)){
            {
                bool ok=verify?EvidenceCapture.Read(hwnd,client):CaptureSchedule.For(hwnd).Run(use,()=>use==CaptureSchedule.Use.Layout?GameCapture.LayoutFrame(hwnd,client):GameCapture.ScheduledBlt(hwnd,client),group:group);
                if(!ok&&verify)return null;
                if(!ok)throw new OperationCanceledException();
            }
            return client.Clone(region,PixelFormat.Format32bppArgb);
        }
    }
    public static string Normalize(string text){var output=new StringBuilder();foreach(char c in (text??"").Normalize(NormalizationForm.FormKC)){if(Char.IsLetterOrDigit(c))output.Append(c);}return output.ToString();}
    public static bool Matches(string line,string source){
        string a=Normalize(line),b=Normalize(source);
        if(a.Length<2||b.Length<2)return false;
        if(a.Contains(b)||b.Contains(a))return true;
        // LCS tolerates a few OCR errors while requiring most of the visible line.
        if(a.Length>500)a=a.Substring(0,500);if(b.Length>2000)b=b.Substring(0,2000);
        int[] previous=new int[b.Length+1],current=new int[b.Length+1];
        for(int i=0;i<a.Length;i++){for(int j=0;j<b.Length;j++)current[j+1]=a[i]==b[j]?previous[j]+1:Math.Max(previous[j+1],current[j]);var swap=previous;previous=current;current=swap;Array.Clear(current,0,current.Length);}
        int count=previous[b.Length];return count>=4&&count>=Math.Min(a.Length,b.Length)*.74;
    }
    static T Await<T>(Windows.Foundation.IAsyncOperation<T> operation){
        var until=DateTime.UtcNow.AddSeconds(8);
        try{while(operation.Status==Windows.Foundation.AsyncStatus.Started){if(DateTime.UtcNow>until){operation.Cancel();throw new InvalidOperationException("本地 OCR 超时；请减小原文扫描范围");}System.Threading.Thread.Sleep(10);}return operation.GetResults();}finally{operation.Close();}
    }
    [ThreadStatic] static string LastOcr;
    static List<Rectangle> FindWords(Bitmap input,OcrEngine engine,string source,List<double> advances=null,List<string> recognized=null){
        using(var memory=new MemoryStream()){
            input.Save(memory,ImageFormat.Png);
            using(var random=new InMemoryRandomAccessStream()){
                using(var writer=new DataWriter(random.GetOutputStreamAt(0))){writer.WriteBytes(memory.ToArray());Await<uint>(writer.StoreAsync());Await<bool>(writer.FlushAsync());writer.DetachStream();}
                random.Seek(0);var decoder=Await<BitmapDecoder>(BitmapDecoder.CreateAsync(random));
                using(var software=Await<SoftwareBitmap>(decoder.GetSoftwareBitmapAsync(BitmapPixelFormat.Bgra8,BitmapAlphaMode.Premultiplied))){
                    var result=Await<OcrResult>(engine.RecognizeAsync(software));var boxes=new List<Rectangle>();
                    double angle=result.TextAngle.HasValue?result.TextAngle.Value:0;
                    if(Math.Abs(angle)>10)return boxes;
                    var lines=new List<OcrLine>(result.Lines);var chosen=new HashSet<int>();
                    for(int i=0;i<lines.Count;i++)if(Matches(lines[i].Text,source)||(Normalize(source).Length==0&&PunctuationOnly(lines[i].Text,source)&&lines[i].Text.Trim()==source.Trim()))chosen.Add(i);
                    {var counts=new List<string>();foreach(var l in lines)counts.Add(Normalize(l.Text).Length.ToString());LastOcr="OCR 读到 "+lines.Count+" 行（字数 "+String.Join("/",counts.ToArray())+"），台词 "+Normalize(source).Length+" 字";}
                    // A one-character final line or a punctuation-only line has
                    // no independent OCR anchor. Admit it only beside a matched
                    // dialogue row, with matching source content and geometry.
                    for(int pass=0;pass<2;pass++)for(int i=0;i<lines.Count;i++){
                        if(chosen.Contains(i)||lines[i].Words.Count==0)continue;
                        string plain=Normalize(lines[i].Text);bool inSource=plain.Length>0&&Normalize(source).Contains(plain);
                        if(!inSource&&!PunctuationOnly(lines[i].Text,source))continue;
                        var current=LineBounds(lines[i],angle,input.Width,input.Height);
                        foreach(int j in new List<int>(chosen)){var anchor=LineBounds(lines[j],angle,input.Width,input.Height);double size=Math.Max(anchor.Height,current.Height);
                            if(Math.Abs(current.Top-anchor.Top)<size*2.8&&Math.Abs(current.Left-anchor.Left)<size*2.5){chosen.Add(i);break;}
                        }
                    }
                    var selected=new List<OcrLine>();
                    for(int i=0;i<lines.Count;i++)if(chosen.Contains(i))selected.Add(lines[i]);
                    selected.Sort((a,b)=>LineBounds(a,angle,input.Width,input.Height).Top.CompareTo(LineBounds(b,angle,input.Width,input.Height).Top));
                    foreach(var line in selected){
                        if(recognized!=null)recognized.Add(line.Text);
                        foreach(var word in line.Words){if(IndicatorOnly(word.Text))continue;var r=word.BoundingRect;Rectangle box=OcrGeometry.Bounds(r.X,r.Y,r.Width,r.Height,angle,input.Width,input.Height);
                            if(box.Width>0&&box.Height>0){boxes.Add(box);if(advances!=null&&Normalize(word.Text).Length>0)advances.Add(box.Width/(double)Math.Max(1,StringInfo.ParseCombiningCharacters(word.Text).Length));}}
                    }
                    CompletePunctuation(boxes,selected,source,input.Width,input.Height);
                    return boxes;
                }
            }
        }
    }
    static bool IndicatorOnly(string text){return !String.IsNullOrWhiteSpace(text)&&String.IsNullOrWhiteSpace((text??"").Trim().Trim('▼','▽','▾','▿','﹀','⏷'));}
    static bool DialoguePunctuation(char c){return Char.IsPunctuation(c)||"…‥〜～ー".IndexOf(c)>=0;}
    static bool PunctuationOnly(string text,string source){bool any=false;foreach(char c in text){if(Char.IsWhiteSpace(c))continue;if(!DialoguePunctuation(c)||source.IndexOf(c)<0)return false;any=true;}return any;}
    static Rectangle LineBounds(OcrLine line,double angle,int width,int height){var words=new List<double[]>();foreach(var word in line.Words){if(IndicatorOnly(word.Text))continue;var r=word.BoundingRect;words.Add(new[]{r.X,r.Y,r.Width,r.Height});}return LineBounds(words,angle,width,height);}
    // What a line's words cover on the picture that was read (OcrGeometry.cs: OCR boxes of a slanted picture are turned back).
    static Rectangle LineBounds(IEnumerable<double[]> words,double angle,int width,int height){Rectangle result=Rectangle.Empty;foreach(var w in words){var box=OcrGeometry.Bounds(w[0],w[1],w[2],w[3],angle,width,height);result=result.IsEmpty?box:Rectangle.Union(result,box);}return result;}
    static int EdgePunctuation(string text,bool leading){text=(text??"").Trim().Trim('▼','▽','▾','▿');int count=0;for(int n=0;n<text.Length;n++){char c=text[leading?n:text.Length-1-n];if(!DialoguePunctuation(c))break;count++;}return count;}
    static void CompletePunctuation(List<Rectangle> boxes,List<OcrLine> lines,string source,int width,int height){
        if(boxes.Count==0||lines.Count==0)return;
        var rows=MergeCoverage(boxes);rows.Sort((a,b)=>a.Top.CompareTo(b.Top));var first=rows[0];var last=rows[rows.Count-1];
        int leading=Math.Min(6,Math.Max(0,EdgePunctuation(source,true)-EdgePunctuation(lines[0].Text,true))),trailing=Math.Min(8,Math.Max(0,EdgePunctuation(source,false)-EdgePunctuation(lines[lines.Count-1].Text,false)));
        // Japanese full-width punctuation occupies a character cell even when
        // OCR sees only a tiny dot. Fill only those expected cells at the ends.
        if(leading>0)boxes.Add(Rectangle.Intersect(new Rectangle(0,0,width,height),new Rectangle(Math.Max(0,first.Left-leading*first.Height),first.Top,leading*first.Height,first.Height)));
        if(trailing>0)boxes.Add(Rectangle.Intersect(new Rectangle(0,0,width,height),new Rectangle(last.Right,last.Top,trailing*last.Height,last.Height)));
        // Lines of one dialogue block start at the same left edge. A wrapped line that OCR starts later (dashes such
        // as "――" at its start are not recognised) gets its start covered back to that edge.
        int edge=int.MaxValue;foreach(var r in rows)edge=Math.Min(edge,r.Left);
        foreach(var r in rows){int gap=r.Left-edge;if(gap>r.Height/2&&gap<=r.Height*4)boxes.Add(new Rectangle(edge,r.Top,gap,r.Height));}
    }
    static List<Rectangle> FindIndicators(Bitmap image,List<Rectangle> rows){
        var output=new List<Rectangle>();if(rows.Count==0)return output;
        var ordered=new List<Rectangle>(rows);ordered.Sort((a,b)=>a.Top.CompareTo(b.Top));Rectangle last=ordered[ordered.Count-1];int size=Math.Max(12,last.Height);
        Rectangle area=Rectangle.Intersect(new Rectangle(0,0,image.Width,image.Height),Rectangle.FromLTRB(Math.Max(0,last.Right-size*3),Math.Max(0,last.Top-size/2),Math.Min(image.Width,last.Right+size*3),Math.Min(image.Height,last.Bottom+size/2)));
        if(area.IsEmpty)return output;byte[] pixels=Bytes(image);bool[] ink=new bool[area.Width*area.Height],seen=new bool[ink.Length];
        for(int x=area.Left;x<area.Right;x++){
            int top=Math.Max(0,area.Top-2),bottom=Math.Min(image.Height-1,area.Bottom+1),a=(top*image.Width+x)*4,b=(bottom*image.Width+x)*4;
            double bg=(pixels[a]+pixels[a+1]+pixels[a+2]+pixels[b]+pixels[b+1]+pixels[b+2])/6.0;
            for(int y=area.Top;y<area.Bottom;y++){int p=(y*image.Width+x)*4;double value=(pixels[p]+pixels[p+1]+pixels[p+2])/3.0;ink[(y-area.Top)*area.Width+x-area.Left]=Math.Abs(value-bg)>55;}
        }
        for(int start=0;start<ink.Length;start++){
            if(seen[start]||!ink[start])continue;var queue=new Queue<int>();var points=new List<Point>();queue.Enqueue(start);seen[start]=true;int l=area.Width,t=area.Height,r=0,b=0;
            while(queue.Count>0){int p=queue.Dequeue(),x=p%area.Width,y=p/area.Width;points.Add(new Point(x,y));l=Math.Min(l,x);r=Math.Max(r,x);t=Math.Min(t,y);b=Math.Max(b,y);
                for(int dy=-1;dy<=1;dy++)for(int dx=-1;dx<=1;dx++){int nx=x+dx,ny=y+dy;if(nx<0||ny<0||nx>=area.Width||ny>=area.Height)continue;int q=ny*area.Width+nx;if(!seen[q]&&ink[q]){seen[q]=true;queue.Enqueue(q);}}
            }
            int w=r-l+1,h=b-t+1;if(w<6||h<5||w<h*.8||w>h*2.5||h>size*1.2||points.Count<w*h*.18)continue;
            int[] left=new int[h],right=new int[h];for(int i=0;i<h;i++){left[i]=area.Width;right[i]=-1;}foreach(var p in points){left[p.Y-t]=Math.Min(left[p.Y-t],p.X);right[p.Y-t]=Math.Max(right[p.Y-t],p.X);}
            double topWidth=0,bottomWidth=0,center=(l+r)/2.0,drift=0;int segment=Math.Max(1,h/3);bool valid=true;
            for(int i=0;i<h;i++){if(right[i]<0){valid=false;break;}double span=right[i]-left[i]+1;if(i<segment)topWidth+=span;if(i>=h-segment)bottomWidth+=span;drift=Math.Max(drift,Math.Abs((left[i]+right[i])/2.0-center));}
            if(valid&&topWidth>bottomWidth*1.7&&drift<Math.Max(1.5,w*.12)){var marker=new Rectangle(area.Left+l,area.Top+t,w,h);marker.Inflate(2,2);output.Add(marker);}
        }
        return output;
    }
    static byte[] Bytes(Bitmap image){Rectangle area=new Rectangle(0,0,image.Width,image.Height);var data=image.LockBits(area,ImageLockMode.ReadOnly,PixelFormat.Format32bppArgb);try{byte[] result=new byte[image.Width*image.Height*4];for(int y=0;y<image.Height;y++)Marshal.Copy(IntPtr.Add(data.Scan0,y*data.Stride),result,y*image.Width*4,image.Width*4);return result;}finally{image.UnlockBits(data);}}
    static byte[] Blur(byte[] input,int width,int height,int radius){
        byte[] a=(byte[])input.Clone(),b=new byte[a.Length];
        for(int pass=0;pass<3;pass++){
            for(int y=0;y<height;y++)for(int c=0;c<3;c++){
                int sum=0;for(int dx=-radius;dx<=radius;dx++)sum+=a[(y*width+Math.Max(0,Math.Min(width-1,dx)))*4+c];
                for(int x=0;x<width;x++){b[(y*width+x)*4+c]=(byte)(sum/(2*radius+1));sum-=a[(y*width+Math.Max(0,x-radius))*4+c];sum+=a[(y*width+Math.Min(width-1,x+radius+1))*4+c];}
            }
            for(int x=0;x<width;x++)for(int c=0;c<3;c++){
                int sum=0;for(int dy=-radius;dy<=radius;dy++)sum+=b[(Math.Max(0,Math.Min(height-1,dy))*width+x)*4+c];
                for(int y=0;y<height;y++){a[(y*width+x)*4+c]=(byte)(sum/(2*radius+1));sum-=b[(Math.Max(0,y-radius)*width+x)*4+c];sum+=b[(Math.Min(height-1,y+radius+1)*width+x)*4+c];}
            }
        }
        return a;
    }
    public static Bitmap Render(Bitmap input,List<Rectangle> boxes,int radius,int padding){
        var coverage=MergeCoverage(boxes);
        return RenderBackground(Reconstruct(Bytes(input),input.Width,input.Height,coverage,padding),input.Width,input.Height,coverage,padding);
    }
    public static List<Rectangle> MergeCoverage(List<Rectangle> boxes){
        var rows=new List<List<Rectangle>>();
        foreach(var box in boxes){List<Rectangle> found=null;foreach(var row in rows){var first=row[0];if(Math.Abs((first.Top+first.Height/2.0)-(box.Top+box.Height/2.0))<Math.Max(first.Height,box.Height)*.6){found=row;break;}}if(found==null){found=new List<Rectangle>();rows.Add(found);}found.Add(box);}
        var result=new List<Rectangle>();
        foreach(var row in rows){row.Sort((a,b)=>a.Left.CompareTo(b.Left));Rectangle current=row[0];for(int i=1;i<row.Count;i++){var next=row[i];if(next.Left-current.Right<Math.Max(current.Height,next.Height)*1.5)current=Rectangle.Union(current,next);else{result.Add(current);current=next;}}result.Add(current);}
        return result;
    }
    static byte[] Reconstruct(byte[] source,int width,int height,List<Rectangle> boxes,int padding){
        var output=(byte[])source.Clone();
        foreach(var word in boxes){Rectangle expanded=word;expanded.Inflate(padding+2,padding+2);var region=Rectangle.Intersect(new Rectangle(0,0,width,height),expanded);int top=Math.Max(0,region.Top-2),bottom=Math.Min(height-1,region.Bottom+1);
            for(int x=region.Left;x<region.Right;x++)for(int channel=0;channel<3;channel++){
                int a=0,b=0,n=0;for(int dx=-2;dx<=2;dx++){int sx=Math.Max(0,Math.Min(width-1,x+dx));a+=source[(top*width+sx)*4+channel];b+=source[(bottom*width+sx)*4+channel];n++;}
                double above=a/(double)n,below=b/(double)n;
                for(int y=region.Top;y<region.Bottom;y++){double amount=(y-top)/(double)Math.Max(1,bottom-top);output[(y*width+x)*4+channel]=(byte)Math.Max(0,Math.Min(255,above+(below-above)*amount));}
            }
        }
        return output;
    }
    static List<Rectangle> RefineCoverage(Bitmap image,List<Rectangle> boxes){
        var output=new List<Rectangle>();byte[] pixels=Bytes(image);
        foreach(var box in boxes){
            int reach=Math.Max(3,Math.Min(10,box.Height/3));Rectangle search=box;search.Inflate(reach,reach);search=Rectangle.Intersect(new Rectangle(0,0,image.Width,image.Height),search);
            int l=box.Left,t=box.Top,r=box.Right,b=box.Bottom,above=Math.Max(0,search.Top-3),below=Math.Min(image.Height-1,search.Bottom+2);
            for(int x=search.Left;x<search.Right;x++){
                int a=(above*image.Width+x)*4,z=(below*image.Width+x)*4;
                double top=(pixels[a]+pixels[a+1]+pixels[a+2])/3.0,bottom=(pixels[z]+pixels[z+1]+pixels[z+2])/3.0;
                for(int y=search.Top;y<search.Bottom;y++){
                    int p=(y*image.Width+x)*4;double value=(pixels[p]+pixels[p+1]+pixels[p+2])/3.0,expected=top+(bottom-top)*(y-above)/Math.Max(1,below-above);
                    if(Math.Abs(value-expected)>55){l=Math.Min(l,x);r=Math.Max(r,x+1);t=Math.Min(t,y);b=Math.Max(b,y+1);}
                }
            }
            output.Add(Rectangle.Intersect(new Rectangle(0,0,image.Width,image.Height),Rectangle.FromLTRB(l,t,r,b)));
        }
        return output;
    }
    static Bitmap RenderBackground(byte[] blur,int width,int height,List<Rectangle> boxes,int padding,List<Rectangle> exclusions=null){
        byte[] output=new byte[width*height*4];
        foreach(Rectangle word in boxes){
            Rectangle expanded=word;expanded.Inflate(padding,padding);Rectangle region=Rectangle.Intersect(new Rectangle(0,0,width,height),expanded);
            for(int y=region.Top;y<region.Bottom;y++)for(int x=region.Left;x<region.Right;x++){
                bool excluded=false;if(exclusions!=null)foreach(var marker in exclusions)if(marker.Contains(x,y)){excluded=true;break;}if(excluded)continue;
                int edge=Math.Min(Math.Min(x-expanded.Left,expanded.Right-1-x),Math.Min(y-expanded.Top,expanded.Bottom-1-y));
                int alpha=Math.Min(255,(edge+1)*85),index=(y*width+x)*4;if(output[index+3]>=alpha)continue;
                output[index]=(byte)(blur[index]*alpha/255);output[index+1]=(byte)(blur[index+1]*alpha/255);output[index+2]=(byte)(blur[index+2]*alpha/255);output[index+3]=(byte)alpha;
            }
        }
        var bitmap=new Bitmap(width,height,PixelFormat.Format32bppPArgb);var data=bitmap.LockBits(new Rectangle(0,0,width,height),ImageLockMode.WriteOnly,PixelFormat.Format32bppPArgb);
        try{for(int y=0;y<height;y++)Marshal.Copy(output,y*width*4,IntPtr.Add(data.Scan0,y*data.Stride),width*4);}finally{bitmap.UnlockBits(data);}return bitmap;
    }
    public static int SelfTest(string destination){
        Rectangle clipped=ScanRegion(1280,720,95,95,100,100);
        if(clipped.Right!=1280||clipped.Bottom!=720||clipped.Width<1||clipped.Height<1)throw new Exception("Scan region must stay inside game client");
        if(!Matches("今日もいい天気ですね","「今日もいい天気ですね。」")||Matches("無関係なボタン","今日は晴れています"))throw new Exception("OCR matching failed");
        {/* 2026-12-03 the recorded boxes of OcrGeometry.cs (TextAngle -5): the cover of a row has to be on the row the game drew */
            Rectangle cover=LineBounds(OcrGeometry.SampleFirstRow,OcrGeometry.SampleAngle,OcrGeometry.SampleWidth,OcrGeometry.SampleHeight),ink=OcrGeometry.SampleFirstInk;
            if(!cover.Contains(ink)||cover.Left<ink.Left-12||cover.Top<ink.Top-12||cover.Right>ink.Right+12||cover.Bottom>ink.Bottom+12)throw new Exception("OCR angle -5: the cover "+cover+" is not on the row the game drew "+ink);
            Rectangle level=LineBounds(OcrGeometry.SampleFirstRow,0,OcrGeometry.SampleWidth,OcrGeometry.SampleHeight);
            if(level.Left!=335||level.Top!=689)throw new Exception("OCR angle 0: boxes of an upright picture must stay as they are: "+level);
        }
        using(var edgeSample=new Bitmap(260,100,PixelFormat.Format32bppArgb)){
            using(var g=Graphics.FromImage(edgeSample)){g.Clear(Color.FromArgb(216,214,205));g.FillRectangle(Brushes.Black,35,43,112,4);}
            var refined=RefineCoverage(edgeSample,new List<Rectangle>{new Rectangle(40,35,100,30)});
            if(!refined[0].Contains(35,44)||!refined[0].Contains(146,44))throw new Exception("Ink beyond both OCR edges must be included");
        }
        // A filled/outlined page indicator must remain visible even where a
        // text mask overlaps it; ordinary sentence punctuation stays covered.
        using(var sample=new Bitmap(400,100,PixelFormat.Format32bppArgb)){
            using(var g=Graphics.FromImage(sample)){g.Clear(Color.FromArgb(216,214,205));g.FillPolygon(Brushes.Black,new[]{new Point(270,40),new Point(290,40),new Point(280,53)});g.FillEllipse(Brushes.Black,250,51,5,5);}
            var areas=new List<Rectangle>{new Rectangle(40,35,250,28)};
            var markers=FindIndicators(sample,areas);if(markers.Count!=1||!markers[0].Contains(280,45))throw new Exception("Page indicator detection failed");
            using(var cover=RenderBackground(Reconstruct(Bytes(sample),400,100,areas,4),400,100,areas,4,markers)){
                if(cover.GetPixel(280,45).A!=0||cover.GetPixel(252,53).A<250)throw new Exception("Indicator must stay visible while punctuation is covered");
            }
        }
        using(var source=new Bitmap(1050,180,PixelFormat.Format32bppArgb)){
            using(var graphics=Graphics.FromImage(source)){graphics.Clear(Color.FromArgb(216,214,205));using(var font=new Font("Yu Mincho",32))graphics.DrawString("今日はいい天気ですね。",font,Brushes.Black,30,55);}
            var engine=OcrEngine.TryCreateFromLanguage(new Language("ja"));if(engine==null)throw new Exception("Japanese OCR missing");
            var boxes=FindWords(source,engine,"今日はいい天気ですね。");if(boxes.Count<1)throw new Exception("OCR found no matching words");
            var predicted=PredictBoxes("次の台詞を先に覆います。",boxes,44,source.Width,source.Height);
            if(predicted.Count!=12)throw new Exception("Predictive mask character layout failed");
            var emitted=new List<object>();using(var fast=new GameTextMask(emitted.Add)){
                fast.Source="前の台詞";fast.HasFrame=true;fast.Cached=new FastTemplate{Width=1050,Height=180,Region=new Rectangle(0,0,1050,180),Boxes=boxes,Advance=44,Background=Blur(Bytes(source),1050,180,13)};
                var watch=System.Diagnostics.Stopwatch.StartNew();fast.SetSource("次の台詞を先に覆います。");watch.Stop();LastFastTestMilliseconds=watch.ElapsedMilliseconds;
                if(emitted.Count!=1||new System.Web.Script.Serialization.JavaScriptSerializer().Serialize(emitted[0]).IndexOf("\"provisional\":true",StringComparison.Ordinal)<0)throw new Exception("New sentence must publish a provisional image immediately, without a clear gap");
            }
            using(var mask=Render(source,boxes,13,2)){
                if(mask.GetPixel(0,0).A!=0||mask.GetPixel(source.Width-1,source.Height-1).A!=0)throw new Exception("Mask escapes word areas");
                int ink=0,coveredInk=0,opaque=0;
                for(int y=0;y<source.Height;y++)for(int x=0;x<source.Width;x++){
                    Color original=source.GetPixel(x,y),cover=mask.GetPixel(x,y);
                    if(cover.A>0)opaque++;
                    if(original.R<100&&original.G<100&&original.B<100){ink++;if(cover.A>220)coveredInk++;}
                }
                if(ink<100||coveredInk<ink*.985)throw new Exception("OCR word masks leave visible source strokes");
                if(opaque>source.Width*source.Height*.25)throw new Exception("Mask is too large for the source text");
                if(destination!=null){Directory.CreateDirectory(destination);File.WriteAllText(Path.Combine(destination,"boxes.txt"),String.Join("\n",boxes));source.Save(Path.Combine(destination,"source.png"),ImageFormat.Png);mask.Save(Path.Combine(destination,"mask.png"),ImageFormat.Png);using(var combined=(Bitmap)source.Clone()){using(var graphics=Graphics.FromImage(combined))graphics.DrawImageUnscaled(mask,0,0);combined.Save(Path.Combine(destination,"covered.png"),ImageFormat.Png);}}
            }
            if(FindWords(source,engine,"これは全く関係のない別の文章です").Count!=0)throw new Exception("Unrelated text must not be masked");
            return boxes.Count;
        }
    }
    public static long LastFastTestMilliseconds;
    // 2026-12-18 cover mode (web/reader/modules/cover-frame.js; only the user turns it on, in Alt+T). Its 「像游戏原框」 look shows
    // the game's dialogue box with nothing on it under the reader's line; that picture is read here, with the local mask's capture
    // and OCR, and only when a line arrives (SetSource; a page turn is one too), never on a timer. Each read (BelowNormal, one at
    // a time) takes the box and a strip above it:
    //  - scene: the strip shrunk to 64x32, mean difference to the last read: over 15 another scene, 7..15 a choice or a menu over
    //    the same scene (the plate is left alone);
    //  - a box with no line on it (TextLines: Windows OCR) is the plate, one per scene for a box the scene shows through, one for
    //    an opaque box;
    //  - a box with lines: the ring just outside them against the plate, mean difference over 8 = the plate no longer matches
    //    (another picture behind a translucent box, a page that changes under its text): the reader frosts the live picture;
    //  - once per session, over the first three scenes read empty: how much the box changes when the scene does = opaque or not.
    // The reader gets {type:"coverPlate"} with the box (client px), the plate (JPEG, only when another is shown) and stale.
    // TextDetector: the lines on the picture of the box, in place of Windows OCR (tests). The text detection model is not used here:
    // it takes a game's logo for a line (WHITE ALBUM2: "WHITE ALBUM 2" in its empty box), and the plate needs a box with no game text.
    // Locate (cover mode on a game with neither coverFrameArea nor dialogueArea, 2026-12-18): the whole game picture is read and
    // TextDetect.Locate finds the box and its lines: a box once per scene, a page line by line (CoverFind). The reader gets {type:"coverPlate",located:{...}} and
    // puts its frame there; the plate is read for that box.
    public static Func<Bitmap,List<Rectangle>> TextDetector;
    // Locator: the lines on the whole game picture, for Locate (TextDetect.Lines: PP-OCRv4 det on Windows ML; null without a model,
    // and then Windows OCR reads them).
    public static Func<Bitmap,List<Rectangle>> Locator=TextDetect.Lines;
    sealed class CoverPlate{public byte[] Key,Pixels;public int Width,Height;}
    readonly List<CoverPlate> CoverPlates=new List<CoverPlate>();readonly List<byte[]> CoverSamples=new List<byte[]>();
    readonly ConcurrentQueue<object> CoverOut=new ConcurrentQueue<object>();
    volatile bool CoverBusy;bool CoverOn,CoverPending,CoverOpaqueKnown,CoverOpaque,CoverWantPlate,CoverLocate,CoverInPlace;volatile bool CoverStale;CaptureSchedule.FrameGroup CoverResized;Size CoverClient;int CoverTries;Rectangle CoverBox,CoverAsked,CoverFound;
    volatile int CoverEpoch;byte[] CoverKey;Size CoverFoundSize;CoverPlate CoverShown;DateTime CoverDue;
    // the box the frame lies over (client px; empty while cover mode is off): GalWindowBridge's CoverTextWatch follows the game's
    // text in it, so the frame goes when the text does (a CG, the box hidden by the player) and comes back with it
    public Rectangle CoverArea{get{return CoverOn?CoverBox:Rectangle.Empty;}}
    // the rows of the shown line's text the last cover read found (client px; null before the line's read): what CoverTextWatch follows
    volatile List<Rectangle> coverSeen;
    public List<Rectangle> CoverSeen{get{return coverSeen;}}
    // CoverTextWatch's confirmation: the lines of text on a picture of the frame's area, read as the cover read reads them (the model
    // while the box is found, warmed then; else Windows OCR, so a game with its box still loads no model). Throws when nothing reads.
    public List<Rectangle> CoverDetect(Bitmap picture){
        List<Rectangle> lines=(CoverLocate||CoverInPlace)&&Locator!=null?Locator(picture):null;
        return lines??(TextDetector!=null?TextDetector(picture):TextLines(picture));
    }
    public void Cover(bool on,int x,int y,int width,int height,bool plate,bool locate){Cover(on,x,y,width,height,plate,locate,false);}
    // inplace: 像游戏原框 off a page (cover-frame.js), the game's own rows of each line erased and sent (InPlace) instead of the plate
    public void Cover(bool on,int x,int y,int width,int height,bool plate,bool locate,bool inplace){Cover(on,x,y,width,height,plate,locate,inplace,Size.Empty);}
    // of: the size of the game's client the box is a place on (empty: not told, taken for the size the game has)
    Size CoverOf;DateTime CoverSettled;
    bool CoverFor(int width,int height){return CoverOf.IsEmpty||Math.Abs(CoverOf.Width-width)<=2&&Math.Abs(CoverOf.Height-height)<=2;}
    public void Cover(bool on,int x,int y,int width,int height,bool plate,bool locate,bool inplace,Size of){
        CoverOf=of;
        var box=new Rectangle(x,y,Math.Max(0,width),Math.Max(0,height));
        /* while the box is found here, the reader's box is the one it was told: it does not start the reads over */
        if(on==CoverOn&&plate==CoverWantPlate&&locate==CoverLocate&&inplace==CoverInPlace&&(locate&&!CoverFound.IsEmpty||box==CoverAsked))return;
        if(locate!=CoverLocate)CoverForget();
        bool finding=CoverOn&&(CoverLocate||CoverInPlace),find=on&&(locate||inplace),erasing=CoverOn&&CoverInPlace,erase=on&&inplace;CoverInPlace=inplace;
        CoverAsked=box;var next=locate&&!CoverFound.IsEmpty?CoverFound:box;
        if(next!=CoverBox)CoverReset();
        CoverOn=on;CoverWantPlate=plate;CoverLocate=locate;CoverBox=next;CoverEpoch++;CoverPending=on;CoverTries=0;CoverDue=CoverSettled>DateTime.UtcNow?CoverSettled:DateTime.UtcNow;
        /* the reader drops its picture whenever it asks anew (another look, another box): the plate it matches next is sent again,
           also on a box that stays found here (#2573 review: 像游戏原框 left and taken again stayed frosted) */
        lock(CoverPlates)CoverShown=null;
        if(!on)Emit(new{type="coverPlate",clear=true});
        if(find&&!finding)CoverWarm(locate?LastWidth:box.Width,locate?LastHeight:box.Height);
        else if(finding&&!find&&!LayoutOn)TextDetect.Release(DetectWanted);
        if(erase&&!erasing)EraseWarm();
        else if(erasing&&!erase)TextErase.Release(EraseWanted);
    }
    // The text detection model warmed when cover mode starts finding its box, off the bridge's thread, so the first line is read at
    // the speed of the lines after it. Only then: cover off, or a game with its box, loads nothing. Released when that stops
    // (cover off, the game's box given): see TextDetect.Release.
    System.Threading.Thread CoverWarming;
    bool DetectWanted(){return LayoutOn||CoverOn&&(CoverLocate||CoverInPlace);}
    bool EraseWanted(){return CoverOn&&CoverInPlace;}
    void CoverWarm(int width,int height){
        CoverWarming=LoopWorker.Start(delegate(){TextDetect.Warm(width,height,DetectWanted);},priority:System.Threading.ThreadPriority.Lowest);
    }
    // The text erase model (AOT) loaded and run once at each of its fixed sizes when 像游戏原框 in place is turned on, off the bridge's
    // thread, on a hardware GPU only (TextErase.Available); released when it is turned off.
    void EraseWarm(){LoopWorker.Start(delegate(){TextErase.Warm(EraseWanted);},priority:System.Threading.ThreadPriority.Lowest);}
    void CoverReset(){lock(CoverPlates){CoverPlates.Clear();CoverSamples.Clear();CoverKey=null;CoverShown=null;CoverOpaqueKnown=false;}}
    // A stillness check compares consecutive captures of the same line.
    // Ordinary plates keep their one frame per page.
    CaptureSchedule.FrameGroup settleFrames;
    int settleEpoch;
    string settleSource;
    void CoverRead(IntPtr target,int width,int height){
        var box=Rectangle.Intersect(new Rectangle(0,0,width,height),CoverBox);CoverPending=false;bool locate=CoverLocate;
        if(!locate&&(box.Width<16||box.Height<8))return;
        int strip=Math.Min(box.Top,Math.Max(16,box.Height/2));var region=locate?new Rectangle(0,0,width,height):new Rectangle(box.Left,box.Top-strip,box.Width,box.Height+strip);
        /* the page's one frame was read at the old size */
        CaptureSchedule.FrameGroup frames=CoverResized!=null&&CoverResized.Epoch==CaptureSchedule.For(target).Epoch&&CoverResized.Remaining>0?CoverResized:null;
        string source=Source;int epoch=CoverEpoch,chars=0;foreach(char c in source)if(!Char.IsWhiteSpace(c))chars++;CoverBusy=true;bool inplace=CoverInPlace;CoverClient=new Size(width,height);
        if(inplace){
            int page=CaptureSchedule.For(target).Epoch;
            if(settleFrames==null||settleFrames.Epoch!=page||settleEpoch!=epoch||settleSource!=source){
                settleFrames=new CaptureSchedule.FrameGroup(page,TextErase.Settle.MaxReads);
                settleEpoch=epoch;settleSource=source;
                CoverStill.Reset();
            }
            frames=settleFrames;
        }
        /* locating, the reader waits on a page for the answer to its line (source): every read answers, found or not */
        object answer=new{type="coverPlate",source=source};
        LoopWorker.Start(delegate(){
            try{object output=null;using(Bitmap capture=Capture(target,width,height,region,false,CaptureSchedule.Use.Cover,frames))lock(CoverPlates){
                    if(CoverStale){CoverStale=false;CoverShown=null;}
                    if(locate){var found=CoverFind(capture,chars,source);if(epoch==CoverEpoch)CoverOut.Enqueue(found??answer);
                        box=Rectangle.Intersect(new Rectangle(0,0,width,height),CoverBox);strip=Math.Min(box.Top,Math.Max(16,box.Height/2));
                        if(inplace&&box.Width>=16&&box.Height>=8)output=InPlaceWhenStill(capture,box,Point.Empty,source,chars,epoch);
                        else if(CoverWantPlate&&box.Width>=16&&box.Height>=8)using(var part=capture.Clone(new Rectangle(box.Left,box.Top-strip,box.Width,box.Height+strip),PixelFormat.Format32bppArgb))output=CoverCheck(part,box,strip);}
                    else if(inplace)output=InPlaceWhenStill(capture,new Rectangle(0,strip,box.Width,box.Height),new Point(box.Left,box.Top-strip),source,chars,epoch);
                    else output=CoverCheck(capture,box,strip);}
                if(output!=null&&epoch==CoverEpoch)CoverOut.Enqueue(output);}
            /* no frame now (another capture holds the turn, the game is skipping): two more tries for this line, then the next line reads */
            /* 原位换字 keeps reading until it has the picture (2026-12-19, owner, WHITE ALBUM2: with Alt+T open its glass reads held the turn and the
               line was given up as "no picture"): the line waits for its patch, it is never shown without one */
            catch(OperationCanceledException){bool again=++CoverTries<3;if(!again&&CoverTries==3&&epoch==CoverEpoch&&locate)CoverOut.Enqueue(answer);
                if(again||inplace&&epoch==CoverEpoch&&source==Source){CoverPending=true;CoverDue=DateTime.UtcNow.AddMilliseconds(160);}}
            catch(Exception error){if(epoch==CoverEpoch){CoverOut.Enqueue(new{type="coverPlate",x=box.X,y=box.Y,width=box.Width,height=box.Height,plate=false,stale=false,message=error is InvalidOperationException?error.Message:"游戏画面读取失败",source=source});
                if(inplace)CoverOut.Enqueue(new{type="coverPlate",source=source,inplace=(object)null,reason="read failed"});}}
            finally{CoverBusy=false;}
        });
    }
    // 像游戏原框 in place (2026-12-18, owner: only the rows the game drew this line on, erased and filled from the picture of this
    // moment, MeguLit's line drawn on them; TextErase). On each line's read: the lines on the box (the text detection model, else
    // Windows OCR), the dialogue's rows among them (TextDetect.Dialogue: Backlog, Menu and the like are other rows), erased; the reader
    // gets {type:"coverPlate",source,inplace:{x,y,width,height (client px),png (straight alpha),rows,size,pitch,color,refine}} and puts
    // the patch under its line, there. refine: none (a box of one colour or a gradient), aot (textured, a GPU: the refined patch
    // follows as stage 2), blur (textured, no GPU: the fast fill stays, nothing refines it). The rows are what CoverTextWatch
    // follows. A read that finds no rows answers inplace:null.
    // box: the box on the capture; origin: the capture's place on the client.
    // The line is erased once the box stands still (TextErase.Settle: a line typed out or faded in by the game was read half drawn);
    // until then the read comes again TextErase.Settle.StepMs later, on the bridge's own tick like every cover read.
    readonly TextErase.Settle CoverStill=new TextErase.Settle();
    object InPlaceWhenStill(Bitmap capture,Rectangle box,Point origin,string source,int chars,int epoch){
        byte[] px=Bytes(capture);
        if(!CoverStill.Still(px,capture.Width,capture.Height,box,epoch+"\n"+source)){
            if(epoch==CoverEpoch&&source==Source){CoverTries=0;CoverDue=DateTime.UtcNow.AddMilliseconds(TextErase.Settle.StepMs);CoverPending=true;}
            return null;
        }
        return InPlace(capture,px,box,origin,source,chars,epoch);
    }
    object InPlace(Bitmap capture,byte[] px,Rectangle box,Point origin,string source,int chars,int epoch){
        var clock=System.Diagnostics.Stopwatch.StartNew();List<Rectangle> lines;
        /* the rows read with a margin round the box: a row it cuts into is found whole (TextErase.Around) */
        List<Rectangle> rows=CoverLocate&&origin.IsEmpty&&CoverScanSource==source&&CoverCurrentRows!=null?
            new List<Rectangle>(CoverCurrentRows):null;
        if(rows==null){
        var read=TextErase.Around(box,capture.Width,capture.Height);
        using(var only=capture.Clone(read,PixelFormat.Format32bppArgb))lines=TextDetector!=null?TextDetector(only):(Locator!=null?Locator(only):null)??TextLines(only);
        rows=TextDetect.Dialogue(lines,read.Width,read.Height,chars);
        if(rows==null||rows.Count==0)return new{type="coverPlate",source=source,inplace=(object)null,reason="no rows",lines=lines.Count,detectMs=Math.Round(clock.Elapsed.TotalMilliseconds,1)};
        for(int i=0;i<rows.Count;i++){var r=rows[i];r.Offset(read.Location);rows[i]=r;}
        }else lines=rows;
        double detectMs=Math.Round(clock.Elapsed.TotalMilliseconds,1);
        int w=capture.Width,h=capture.Height;
        var patch=TextErase.Erase(px,w,h,rows,chars,box);
        if(patch==null)return new{type="coverPlate",source=source,inplace=(object)null,reason="no glyphs",lines=lines.Count,detectMs=detectMs};
        var seen=new List<Rectangle>();foreach(var r in patch.Ink)seen.Add(new Rectangle(r.X+origin.X,r.Y+origin.Y,r.Width,r.Height));coverSeen=seen;
        string plan=TextErase.Plan(patch,patch.Textured&&TextErase.Available);
        var client=CoverClient;var answer=InPlaceAnswer(patch,origin,client,source,plan,1,detectMs);
        if(plan=="aot")LoopWorker.Start(delegate(){
            if(epoch!=CoverEpoch||source!=Source)return;
            if(TextErase.Refine(patch,px,w,h)&&epoch==CoverEpoch&&source==Source)CoverOut.Enqueue(InPlaceAnswer(patch,origin,client,source,plan,2,detectMs));
        });
        return answer;
    }
    static object InPlaceAnswer(TextErase.Patch patch,Point origin,Size client,string source,string plan,int stage,double detectMs){
        var rows=new List<object>();foreach(var r in patch.Ink)rows.Add(new{x=r.X+origin.X,y=r.Y+origin.Y,width=r.Width,height=r.Height});
        return new{type="coverPlate",cw=client.Width,ch=client.Height,source=source,inplace=new{x=patch.Area.X+origin.X,y=patch.Area.Y+origin.Y,width=patch.Area.Width,height=patch.Area.Height,png=TextErase.Png(patch),
            rows=rows,size=patch.Size,pitch=patch.Pitch,color=patch.Color,refine=plan,stage=stage,texture=patch.Texture,
            ms=new{detect=detectMs,mask=patch.MaskMs,fill=patch.FillMs,refine=stage==2?Math.Round(TextErase.LastMs,1):0}}};
    }
    object CoverCheck(Bitmap capture,Rectangle box,int strip){
        int w=capture.Width,h=box.Height;byte[] all=Bytes(capture);
        byte[] key=strip>=8?CoverThumb(all,w,new Rectangle(0,0,w,strip),64,32):null;
        double scene=key!=null&&CoverKey!=null?CoverDiff(key,CoverKey):0;bool overlay=scene>7&&scene<=15;
        if(key!=null&&(CoverKey==null||scene>15))CoverKey=key;
        var area=new Rectangle(0,strip,w,h);byte[] pixels=CoverCrop(all,w,area);List<Rectangle> lines;
        using(var only=capture.Clone(area,PixelFormat.Format32bppArgb))lines=TextDetector!=null?TextDetector(only):TextLines(only);
        if(!CoverLocate){var seen=new List<Rectangle>();foreach(var r in lines)seen.Add(new Rectangle(r.X+box.X,r.Y+box.Y,r.Width,r.Height));coverSeen=seen;}
        if(lines.Count==0&&key!=null&&!CoverOpaqueKnown&&(CoverSamples.Count==0||scene>15)){
            var sample=new byte[key.Length*2];System.Buffer.BlockCopy(key,0,sample,0,key.Length);System.Buffer.BlockCopy(CoverThumb(pixels,w,new Rectangle(0,0,w,h),64,32),0,sample,key.Length,key.Length);CoverSamples.Add(sample);
            if(CoverSamples.Count>=3){CoverOpaque=CoverSpread(CoverSamples,key.Length,true)<CoverSpread(CoverSamples,0,false)*.25;CoverOpaqueKnown=true;}
        }
        CoverPlate plate=null;foreach(var p in CoverPlates)if(p.Width==w&&p.Height==h&&(CoverOpaqueKnown&&CoverOpaque||key==null||p.Key==null||CoverDiff(key,p.Key)<=15)){plate=p;break;}
        if(lines.Count==0&&!overlay){
            if(plate==null){plate=new CoverPlate{Width=w,Height=h};CoverPlates.Insert(0,plate);if(CoverPlates.Count>8)CoverPlates.RemoveAt(8);}
            plate.Key=key;plate.Pixels=pixels;CoverShown=null;
        }
        double ring=plate!=null&&lines.Count>0?CoverRing(pixels,plate.Pixels,w,h,lines):0;
        /* the reader drops its picture on plate:false, so a plate matched again later is sent again */
        if(plate==null)CoverShown=null;
        string jpeg=null;if(plate!=null&&plate!=CoverShown){CoverShown=plate;jpeg=CoverJpeg(plate.Pixels,w,h);}
        return new{type="coverPlate",cw=CoverClient.Width,ch=CoverClient.Height,x=box.X,y=box.Y,width=w,height=h,plate=plate!=null,jpeg=jpeg,stale=ring>8,ring=Math.Round(ring,1),scene=Math.Round(scene,1),lines=lines.Count,opaque=CoverOpaqueKnown?(object)CoverOpaque:null};
    }
    // Locate (2026-12-18, NVL: a page's second line lay on its first, and the next page was not seen): the lines on the picture against
    // those on the picture of the line before (TextDetect.Kept), so the new line is where the game drew something new.
    //  - a box (ADV): read again only on another scene (the picture above the box, as for the plate) or another window size, so a
    //    game in a dialogue box pays for one read per scene, not per line; on a read it stays while the line's text lies in it;
    //  - a page (NVL: the line before still shown before the new one, or text over 40% of the picture; from then on for this game):
    //    read on every line; the reader's line goes on the new rows only, the next page's first line back at its top; the box takes
    //    in the page's text on this scene (another scene, by the whole picture, or another window size starts it over);
    //  - maybe a page (a page's first line is a box's first line until the next one comes): text in the upper half of the picture,
    //    a box over 40% of its height, or columns. Read on every line too, until the next line shows a page, or two lines in a row
    //    show none (a box after all).
    // perLine in the answer: the bridge reads every line, so the reader holds a new line until its answer. Null when nothing changes;
    // the reader then keeps what it has (CoverRead still answers for the line).
    byte[] CoverPrev,CoverScene,CoverFoundKey;Size CoverPrevSize;List<Rectangle> CoverPrevLines,CoverShownLines;bool CoverPage,CoverMaybe;int CoverPlain;
    // the number of reads of the whole picture for the box (tests)
    public int CoverReads;
    string CoverScanSource;
    List<Rectangle> CoverCurrentRows;
    void CoverForget(){CoverScanSource=null;CoverFound=Rectangle.Empty;CoverPrev=null;CoverScene=null;CoverPrevLines=null;CoverShownLines=null;CoverPage=CoverMaybe=false;CoverPlain=0;CoverFoundKey=null;}
    static Rectangle Above(Rectangle box,int w,int h){return box.Top<16?new Rectangle(0,0,w,h):new Rectangle(0,0,w,box.Top);}
    object CoverFind(Bitmap capture,int chars,string source){
        int w=capture.Width,h=capture.Height;byte[] all=Bytes(capture);var size=capture.Size;
        bool kept=!CoverFound.IsEmpty&&CoverFoundSize==size;
        // The scene may be unchanged while the dialogue grows from one row
        // to three. A cached one-row crop would leave the lower glyphs intact.
        CoverCurrentRows=null;
        int expected=CoverInPlace?source.Split(new[]{'\r','\n'},StringSplitOptions.RemoveEmptyEntries).Length:0;
        bool taller=CoverShownLines!=null&&expected>CoverShownLines.Count;
        if(kept&&expected<=1&&!taller&&!CoverPage&&!CoverMaybe&&CoverFoundKey!=null&&CoverDiff(CoverThumb(all,w,Above(CoverFound,w,h),64,32),CoverFoundKey)<=15){CoverPrev=null;return null;}
        // Successive captures while the game types the same line are not
        // separate pages. Otherwise the second row switches off in-place mode.
        bool repeat=CoverInPlace&&source==CoverScanSource;
        CoverScanSource=source;
        bool same=!repeat&&CoverPrev!=null&&CoverPrevSize==size;
        byte[] scene=CoverThumb(all,w,new Rectangle(0,0,w,h),64,32);bool another=!same||CoverScene==null||CoverDiff(scene,CoverScene)>15;
        /* no model, or one Windows ML cannot run: the lines from Windows OCR, slower but the same box */
        string reader="model";var clock=System.Diagnostics.Stopwatch.StartNew();var lines=Locator!=null?Locator(capture):null;
        if(lines==null){reader="ocr";lines=TextLines(capture);}
        double ms=Math.Round(clock.Elapsed.TotalMilliseconds);CoverReads++;
        var found=TextDetect.Locate(capture,lines,chars,same?TextDetect.Kept(all,CoverPrev,w,h,lines,CoverPrevLines):null,same?CoverShownLines:null);
        CoverPrev=all;CoverPrevSize=size;CoverPrevLines=lines;CoverScene=scene;
        if(found==null)return kept?null:new{type="coverPlate",located=(object)null,cw=w,ch=h,bars=CoverBars(all,w,h),reader=reader,device=TextDetect.Device,ms=ms,source=source};
        bool wasPerLine=CoverPage||CoverMaybe;
        if(found.Page||found.Continues)CoverPage=true;
        if(CoverPage)CoverMaybe=false;
        else{var text=TextUnion(found.Lines);
            bool upper=found.Vertical||text.Top+text.Bottom<h||found.Box.Height>h*.4;
            if(!upper)CoverMaybe=false;
            else if(!CoverMaybe||!same){CoverMaybe=true;CoverPlain=0;}
            else if(++CoverPlain>=2)CoverMaybe=false;}
        bool perLine=CoverPage||CoverMaybe;
        Rectangle box;List<Rectangle> rows;
        if(CoverPage){
            if(kept&&found.Fresh.Count==0&&wasPerLine)return null;
            rows=found.Fresh.Count>0?found.Fresh:found.Lines;int room=found.Size;
            var text=Rectangle.Intersect(new Rectangle(0,0,w,h),Rectangle.Inflate(TextUnion(found.Lines),room,room));
            box=kept&&!another?Rectangle.Union(CoverFound,text):text;
        }else{
            rows=found.Lines;
            // Cropping before detection can merge neighbouring rows. Reuse
            // the complete horizontal block measured on this exact frame.
            if(expected>1&&!found.Vertical&&rows.Count==expected)CoverCurrentRows=rows;
            bool stays=kept&&!taller&&Rectangle.Inflate(CoverFound,found.Size,found.Size).Contains(TextUnion(found.Lines));
            box=stays?CoverFound:found.Box;CoverFoundKey=CoverThumb(all,w,Above(box,w,h),64,32);
            /* the reader is told when the bridge stops (or starts) reading every line, so it no longer holds a line for it */
            if(stays&&perLine==wasPerLine){CoverShownLines=rows;coverSeen=rows;return null;}
        }
        CoverFoundSize=size;CoverShownLines=rows;coverSeen=rows;
        if(box!=CoverFound){CoverFound=box;if(CoverLocate&&CoverBox!=box){CoverBox=box;CoverPlates.Clear();CoverSamples.Clear();CoverKey=null;CoverShown=null;CoverOpaqueKnown=false;}}
        var sent=new List<object>();foreach(var r in rows)sent.Add(new{x=r.X,y=r.Y,width=r.Width,height=r.Height});
        return new{type="coverPlate",located=new{x=box.X,y=box.Y,width=box.Width,height=box.Height,page=CoverPage,perLine=perLine,vertical=found.Vertical,lines=sent},cw=w,ch=h,bars=CoverBars(all,w,h),reader=reader,device=TextDetect.Device,ms=ms,source=source};
    }
    // How far the client's sides are black (px from the left and right, from the top and bottom, the lesser of the two): a game that
    // keeps its picture's shape in a window of another shape leaves bars there, one that fills the window does not (cover-frame.js
    // puts a place kept from another shape by it). Null on a picture black all over, which tells neither.
    static object CoverBars(byte[] p,int w,int h){
        Func<int,int,bool> dark=(x,y)=>{int i=(y*w+x)*4;return p[i]<=12&&p[i+1]<=12&&p[i+2]<=12;};
        int sy=Math.Max(1,h/90),sx=Math.Max(1,w/160);
        Func<int,bool> column=x=>{for(int y=0;y<h;y+=sy)if(!dark(x,y))return false;return true;};
        Func<int,bool> row=y=>{for(int x=0;x<w;x+=sx)if(!dark(x,y))return false;return true;};
        int l=0,r=0,t=0,b=0;while(l<w/2&&column(l))l++;if(l>=w/2)return null;
        while(r<w/2&&column(w-1-r))r++;while(t<h/2&&row(t))t++;while(b<h/2&&row(h-1-b))b++;
        return new{x=Math.Min(l,r),y=Math.Min(t,b)};
    }
    // 2026-12-23 calibrate, then hide (placement.calibrateThenHide, core/layout-calibrate.cjs; on only for a game without a profile of
    // its own whose text has no screen position): a line the reader's host asks for (CalibrateLine) is read once on the
    // settled picture of the whole game: the lines on it (the text detection model, else Windows OCR), the block that is the game's
    // text for a line of that many characters (TextDetect.Locate: the rows that are new against the picture of the line before,
    // so a page's earlier lines are not taken for this one), and for each of its rows the ink and the fill-colour profile along
    // it (LayoutInk). The host gets {type:"layoutRows",source,cw,ch,vertical,page,rows:[{box,ink,from,cols}],reader,ms}; rows is
    // null with a reason when there is nothing to read ("no text", "moving": the picture did not stand still, "no picture": the window gave no frame, "read failed" with the message).
    // Read only when the host asks, never on a timer; the game's own text is on screen then (the hide has given way), and
    // MeguLit draws nothing over it. No pixels leave the bridge.
    volatile bool LayoutBusy,LayoutOn;bool LayoutPending;string LayoutSource="";int LayoutTries,LayoutEpoch;DateTime LayoutDue;
    byte[] LayoutPrev;Size LayoutPrevSize;List<Rectangle> LayoutPrevLines,LayoutShown;
    readonly TextErase.Settle LayoutStill=new TextErase.Settle();
    /* what was found on this line's last picture and how it looked there: a next picture that is the same is not searched again
       (without a graphics card one search takes seconds, longer than the line may stay) */
    class LayoutLook{public int Epoch;public Size Size;public TextDetect.Found Found;public List<Rectangle> Lines;public string Reader;public Rectangle Area;public byte[] Signature;public double[] Colour;public LayoutInk.Tone Tone;}
    LayoutLook LayoutLast;
    /* Before the first search of a line: the pictures are only compared, on the area the line before was found in (the whole picture
       until one was), till the new text is there and stands. A search on a processor alone takes one to three seconds (a cloud run,
       2026-12-24: 40 lines, one reading), so one search has to do for a line. Beginning: the area still shows the line before. */
    const int LayoutWaits=15,LayoutBlindWaits=15;const double LayoutBlindShare=.03;
    /* the text that stands is much shorter than the line: the game pauses while it types (after a 。), the rest is waited for this long */
    const int LayoutRestWaits=12;const double LayoutWhole=.7;
    /* a line the hide took away: that nothing new appears is the answer looked for, not a line still to come */
    const int LayoutHiddenWaits=3;volatile bool LayoutHidden;
    byte[] LayoutWaitLast;LayoutInk.Tone LayoutWaitTone;int LayoutWaitFor=-1,LayoutWaitReads,LayoutRest,LayoutSame;bool LayoutStood;
    bool LayoutWaiting(byte[] px,int w,int h,int epoch){
        if(LayoutWaitFor!=epoch){LayoutWaitFor=epoch;LayoutWaitReads=LayoutRest=LayoutSame=0;LayoutWaitLast=null;LayoutWaitTone=null;LayoutStood=false;}
        else if(LayoutStood){LayoutStood=false;LayoutWaitReads=LayoutSame=0;LayoutWaitLast=null;}
        var size=new Size(w,h);var look=LayoutLast;bool known=look!=null&&look.Size==size;var area=known?look.Area:new Rectangle(0,0,w,h);
        var now=TextErase.Signature(px,w,h,area);var last=LayoutWaitLast;LayoutWaitLast=now;double share=known?TextErase.Settle.StillShare:LayoutBlindShare;
        bool still=last!=null&&last.Length==now.Length&&TextErase.Changed(last,now)<=share;
        if(still&&known&&LayoutPrev!=null&&LayoutPrevSize==size&&TextErase.Changed(TextErase.Signature(LayoutPrev,w,h,area),now)<=share)still=false;
        /* the picture behind the text moves (a box one can see through): the text itself, in the colour of the line before, stands */
        if(known&&look.Colour!=null){var tone=LayoutInk.Of(px,w,h,area,look.Colour);var before=LayoutWaitTone;LayoutWaitTone=tone;
            if(!still&&before!=null&&LayoutInk.Stands(before,tone,look.Found.Size)&&(look.Epoch==epoch||!LayoutInk.Stands(look.Tone,tone,look.Found.Size)))still=true;}
        /* on the whole picture a 、 is too small a change to see: one more picture has to agree */
        LayoutSame=still?LayoutSame+1:0;
        if(LayoutSame>=(known?1:2)){LayoutStood=true;return false;}
        return ++LayoutWaitReads<(LayoutHidden?LayoutHiddenWaits:known?LayoutWaits:LayoutBlindWaits);
    }
    public void Calibrate(bool on){
        if(on==LayoutOn)return;LayoutOn=on;LayoutEpoch++;LayoutPrev=null;LayoutPrevLines=null;LayoutShown=null;LayoutStill.Reset();
        LayoutPending=false;LayoutSource="";
        if(!on&&!LayoutBusy)LayoutEnd();
        if(on)CoverWarm(LastWidth,LastHeight);else if(!(CoverOn&&(CoverLocate||CoverInPlace)))TextDetect.Release(DetectWanted);
    }
    /* the capture session of the calibration goes with it; not on the bridge's loop: the helper may take a moment to end */
    static void LayoutEnd(){System.Threading.ThreadPool.QueueUserWorkItem(delegate{GameCapture.EndLayout();});}
    public void CalibrateLine(string text,bool hidden=false){if(!LayoutOn||String.IsNullOrWhiteSpace(text))return;LayoutHidden=hidden;LayoutSource=text;LayoutEpoch++;LayoutStill.Reset();LayoutPending=true;LayoutTries=0;LayoutDue=DateTime.UtcNow.AddMilliseconds(250);}
    /* the frames of one line's reading: Settle compares pictures of the same page, which gives every other reader one frame */
    CaptureSchedule.FrameGroup LayoutFrames;int LayoutFramesFor;
    CaptureSchedule.FrameGroup LayoutGroup(IntPtr target,int epoch){
        int page=CaptureSchedule.For(target).Epoch;
        if(LayoutFrames==null||LayoutFrames.Epoch!=page||LayoutFramesFor!=epoch){LayoutFrames=new CaptureSchedule.FrameGroup(page,TextErase.Settle.MaxReads+2+LayoutWaits+LayoutRestWaits);LayoutFramesFor=epoch;}
        return LayoutFrames;
    }
    void LayoutRead(IntPtr target,int width,int height){
        LayoutPending=false;if(width<64||height<64)return;
        string source=LayoutSource;int epoch=LayoutEpoch,chars=0;var frames=LayoutGroup(target,epoch);foreach(char c in source)if(!Char.IsWhiteSpace(c))chars++;LayoutBusy=true;
        LoopWorker.Start(delegate(){
            try{object answer=null;bool taken=false;
                using(Bitmap capture=Capture(target,width,height,new Rectangle(0,0,width,height),false,CaptureSchedule.Use.Layout,frames)){LayoutTries=0;taken=epoch==LayoutEpoch;answer=LayoutRows(capture,source,chars,epoch);}
                /* the next line may have come while this picture was searched: what it says about its own line holds */
                if(answer!=null&&LayoutOn&&taken)CoverOut.Enqueue(answer);}
            /* no frame now (another capture holds the turn): a few more tries for this line, then it is given up as unread */
            catch(OperationCanceledException){if(epoch==LayoutEpoch&&source==LayoutSource){if(++LayoutTries<6){LayoutPending=true;LayoutDue=DateTime.UtcNow.AddMilliseconds(160);}else CoverOut.Enqueue(new{type="layoutRows",source=source,rows=(object)null,reason="no picture"});}}
            catch(Exception error){if(epoch==LayoutEpoch)CoverOut.Enqueue(new{type="layoutRows",source=source,rows=(object)null,reason="read failed",message=error is InvalidOperationException?error.Message:error.GetType().Name});}
            finally{LayoutBusy=false;if(!LayoutOn)LayoutEnd();}
        });
    }
    // a window BitBlt gives no picture of (a flip-model D3D game): GameCapture.LayoutFrame; a few pictures per line, only while calibrating
    object LayoutRows(Bitmap capture,string source,int chars,int epoch){
        int w=capture.Width,h=capture.Height;byte[] px=Bytes(capture);var size=capture.Size;
        string reader="model";var clock=System.Diagnostics.Stopwatch.StartNew();
        var look=LayoutLast;bool again=look!=null&&look.Epoch==epoch&&look.Size==size&&(TextErase.Changed(look.Signature,TextErase.Signature(px,w,h,look.Area))<=TextErase.Settle.StillShare||
            /* the picture behind the text moves (a box one can see through): the text itself stands */look.Colour!=null&&LayoutInk.Stands(look.Tone,LayoutInk.Of(px,w,h,look.Area,look.Colour),look.Found.Size));
        if(!again&&LayoutWaiting(px,w,h,epoch)){
            if(epoch==LayoutEpoch&&source==LayoutSource){LayoutDue=DateTime.UtcNow.AddMilliseconds(TextErase.Settle.StepMs);LayoutPending=true;}
            return null;
        }
        bool stood=LayoutStood&&LayoutWaitFor==epoch;
        List<Rectangle> lines;if(again){lines=look.Lines;reader=look.Reader;}else{lines=Locator!=null?Locator(capture):null;if(lines==null){reader="ocr";lines=TextLines(capture);}}
        bool same=LayoutPrev!=null&&LayoutPrevSize==size;
        var found=again?look.Found:TextDetect.Locate(capture,lines,chars,same?TextDetect.Kept(px,LayoutPrev,w,h,lines,LayoutPrevLines):null,same?LayoutShown:null);
        if(found==null){LayoutPrev=px;LayoutPrevSize=size;LayoutPrevLines=lines;LayoutShown=null;return new{type="layoutRows",source=source,cw=w,ch=h,rows=(object)null,reason="no text",reader=reader};}
        var rows=found.Fresh.Count>0?found.Fresh:found.Lines;
        /* the line is read once it stands still (typed out or faded in by the game: TextErase.Settle, on the rows' own area) */
        var area=Rectangle.Intersect(new Rectangle(0,0,w,h),Rectangle.Inflate(TextUnion(rows),found.Size,found.Size));
        if(!again){
            /* wide enough for the next characters of a line still being typed: to the right, or the start of the row below */
            var wide=Rectangle.Intersect(new Rectangle(0,0,w,h),Rectangle.Inflate(area,found.Size,found.Size));
            LayoutLast=new LayoutLook{Epoch=epoch,Size=size,Found=found,Lines=lines,Reader=reader,Area=wide,Signature=TextErase.Signature(px,w,h,wide)};
            var longest=rows[0];foreach(var r in rows)if((long)r.Width*r.Height>(long)longest.Width*longest.Height)longest=r;
            var tone=LayoutInk.Read(px,w,h,longest,found.Vertical);if(tone!=null){LayoutLast.Colour=tone.Colour;LayoutLast.Tone=LayoutInk.Of(px,w,h,wide,tone.Colour);}
        }
        if(!again&&!stood&&!LayoutStill.Still(px,w,h,area,epoch+"\n"+source)){
            if(epoch==LayoutEpoch&&source==LayoutSource){LayoutDue=DateTime.UtcNow.AddMilliseconds(TextErase.Settle.StepMs);LayoutPending=true;}
            return null;
        }
        double room=0;foreach(var r in rows)room+=(double)(found.Vertical?r.Height:r.Width)/Math.Max(1,found.Size);
        if(room<chars*LayoutWhole&&LayoutRest<LayoutRestWaits){LayoutRest++;
            if(epoch==LayoutEpoch&&source==LayoutSource){LayoutDue=DateTime.UtcNow.AddMilliseconds(TextErase.Settle.StepMs);LayoutPending=true;}
            return null;}
        bool moving=!again&&!stood&&LayoutStill.Reads>=TextErase.Settle.MaxReads;
        LayoutPrev=px;LayoutPrevSize=size;LayoutPrevLines=lines;LayoutShown=rows;
        if(moving)return new{type="layoutRows",source=source,cw=w,ch=h,rows=(object)null,reason="moving",reader=reader};
        /* and the rows right above and below them that look like more of the line: the detector may cut the start off a row, and the block
           is the rows that start together. The host leaves out what the text does not need */
        var near=new List<Rectangle>(rows);if(!found.Vertical){var u=TextUnion(rows);foreach(var r in lines){if(near.Contains(r)||found.Lines.Contains(r)||r.Height<found.Size*.6||r.Height>found.Size*1.6||r.Width<r.Height*1.5)continue;
            if(r.Top-u.Bottom>found.Size*1.6||u.Top-r.Bottom>found.Size*1.6||Math.Min(r.Right,u.Right)-Math.Max(r.Left,u.Left)<-found.Size)continue;
            if(near.Exists(o=>Math.Min(o.Bottom,r.Bottom)-Math.Max(o.Top,r.Top)>Math.Min(o.Height,r.Height)/2))continue;near.Add(r);}}
        var read=new List<LayoutInk.Row>();foreach(var r in near){var row=LayoutInk.Read(px,w,h,r,found.Vertical);if(row!=null)read.Add(row);}LayoutInk.Cores(px,w,h,read,found.Vertical);
        /* rows of the block that stood on the last picture already (the same speaker's name over the next line, an earlier line of a page): not of
           the rows, but where the draw calls name them too the host can tell (core/layout-learn.cjs) */
        var stand=new List<LayoutInk.Row>();if(!found.Vertical)foreach(var r in found.Lines)if(!near.Contains(r)){var row=LayoutInk.Read(px,w,h,r,false);if(row!=null)stand.Add(row);}LayoutInk.Cores(px,w,h,stand,false);
        if(read.Count==0)return new{type="layoutRows",source=source,cw=w,ch=h,rows=(object)null,reason="no text",reader=reader};
        return new{type="layoutRows",source=source,cw=w,ch=h,vertical=found.Vertical,page=found.Page||found.Continues,rows=LayoutInk.Message(read),stood=stand.Count>0?LayoutInk.Message(stand):null,reader=reader,device=TextDetect.Device,ms=Math.Round(clock.Elapsed.TotalMilliseconds)};
    }
    // draw.lookFromPicture (core/glyph-look.cjs): a picture of the window with a line of the game on it, and one without. No pixels leave the bridge.
    //   keep    whatever stands on the window now is kept: a line the game drew itself, before anything of it was hidden;
    //   with    the game's text was let through just now: answered once it is there and has stood still, its picture kept, and the line then
    //           watched: "left" is said when it goes off the picture (the player went on, a menu) - the next line has to be hidden from its beginning;
    //   hold    the line has gone, its picture stays;
    //   start   the next line, still hidden: the picture without text beside the kept one, inside the kept line's cells;
    //   ground  how bright it is under a line that stands there hidden.
    byte[] LookLine;Size LookSize;bool LookFound,LookScreen;volatile int LookEpoch;
    // Every turn of the page has its own frames (CaptureSchedule), and this goes on over it: the line is watched until it leaves. Never a print of the
    // window: a DirectX game shows an extra black frame for each (2026-12-25, S60: one before and one after its first line).
    byte[] LookPicture(IntPtr target,int width,int height,Rectangle region,bool flat){
        bool screen=false;var turns=CaptureSchedule.For(target);using(var client=new Bitmap(width,height,PixelFormat.Format24bppRgb)){
            if(!turns.Run(CaptureSchedule.Use.Layout,()=>GameCapture.LookFrame(target,client,flat,out screen),group:new CaptureSchedule.FrameGroup(turns.Epoch,1)))return null;
            if(screen)LookScreen=true;
            using(var part=client.Clone(region,PixelFormat.Format32bppArgb))return Bytes(part);
        }
    }
    public void Look(string id,string phase,List<Rectangle> cells,List<Rectangle> earlier,int told,IntPtr target){
        int epoch=++LookEpoch,width=LastWidth,height=LastHeight;
        if(phase=="end"){LookLine=null;if(!LayoutOn&&!LayoutBusy)LayoutEnd();return;}
        if(phase=="hold")return;if(phase=="keep"||phase=="with")LookScreen=false;
        if(target==IntPtr.Zero||width<64||height<64||LayoutOn){Emit(new{type="glyphLook",id=id,phase=phase,ok=false,reason=LayoutOn?"calibrating":"no window"});return;}
        new System.Threading.Thread(delegate(){
            string reason="no picture";object found=null;int[] read=null;bool ok=false;var size=new Size(width,height);var clock=System.Diagnostics.Stopwatch.StartNew();
            // flat: one colour from side to side can be all there is without the text (2026-12-25, S51: an opening on black)
            var whole=new Rectangle(0,0,width,height);Func<bool,byte[]> take=flat=>LookPicture(target,width,height,whole,flat);
            try{
                if(phase=="keep"){var px=take(false);if(px!=null&&epoch==LookEpoch){LookLine=px;LookSize=size;LookFound=true;ok=true;}}
                else if(phase=="ground"){var px=take(true);if(px!=null){found=new{ground=GlyphLook.Ground(px,width,height,cells)};ok=true;}}
                else if(phase=="start"){
                    // off the screen: the reader's readings stand round the rows and its translation can lie on the second one
                    int all=cells.Count;if(LookScreen)cells=GlyphLook.FirstRow(cells);
                    var line=LookLine;if(line==null||LookSize!=size)reason="no line kept";
                    else while(!ok&&epoch==LookEpoch&&clock.ElapsedMilliseconds<(reason=="no picture"?500:300)){ // the first picture of a window can take its time
                        var px=take(true);if(px==null){System.Threading.Thread.Sleep(20);continue;}
                        if(read==null&&earlier.Count>0&&GlyphLook.Same(px,line,width,height,earlier,LookScreen)){var old=GlyphLook.Read(px,line,width,height,earlier,-1,LookScreen);if(old!=null)read=old.Fill;}
                        if(!GlyphLook.Same(px,line,width,height,cells,LookScreen)){reason="another scene";if(LookFound)break;System.Threading.Thread.Sleep(30);continue;} // a picture from before the first line: nobody said a line was on it
                        var look=GlyphLook.Read(px,line,width,height,cells,told,LookScreen);if(look==null){reason="no text";System.Threading.Thread.Sleep(30);continue;}
                        ok=true;found=new{fill=look.Fill,top=look.Top,bottom=look.Bottom,edge=look.Edge,around=look.Around,below=look.Below,stemX=look.StemX,stemY=look.StemY,em=look.Em,ground=look.Ground,inks=GlyphLook.Fill(look.Inks,all),changed=look.Changed,filled=look.Filled};
                    }
                }
                else if(phase=="with"&&cells.Count>0){
                    var part=cells[0];foreach(var c in cells)part=Rectangle.Union(part,c);part=Rectangle.Intersect(part,whole);if(part.Width<1||part.Height<1)part=whole;
                    var at=cells.ConvertAll(c=>new Rectangle(c.X-part.X,c.Y-part.Y,c.Width,c.Height));int pw=part.Width,ph=part.Height;
                    byte[] first=null,was=null,all=null;long there=-1,still=0;List<int> letters=null;
                    while(epoch==LookEpoch&&clock.ElapsedMilliseconds<4500){
                        var px=take(there<0);if(px==null){if(first==null&&clock.ElapsedMilliseconds>1500)break;System.Threading.Thread.Sleep(20);continue;}
                        var now=CoverCrop(px,width,part);if(first==null){first=now;reason="no text";}long t=clock.ElapsedMilliseconds;
                        // the first picture can be from before the text came back or have it already
                        if(there<0){if(GlyphLook.Drawn(first,now,pw,ph,at)||t>700&&GlyphLook.Letters(now,null,pw,ph,at)!=null)there=t;else if(t>900)break;}
                        else{
                            if(was==null||!GlyphLook.Still(was,now,pw,ph,at))still=t;
                            if(t-there>=400&&t-still>=200||t>4000){all=px;letters=GlyphLook.Letters(now,first,pw,ph,at);was=now;break;}
                        }
                        was=now;System.Threading.Thread.Sleep(50);
                    }
                    if(all!=null&&epoch==LookEpoch){
                        LookLine=all;LookSize=size;LookFound=false;Emit(new{type="glyphLook",id=id,phase=phase,ok=true});
                        int dark=0;for(int turn=1;epoch==LookEpoch&&letters!=null;turn++){
                            // a long line goes on being typed after its first row: twice a second the kept picture is the newest one with that row unchanged
                            System.Threading.Thread.Sleep(50);bool renew=turn%10==0;var now=LookPicture(target,width,height,renew?whole:part,true);if(now==null)continue;
                            if(renew){var px=now;now=CoverCrop(px,width,part);if(epoch==LookEpoch&&GlyphLook.Still(was,now,pw,ph,at))LookLine=px;}
                            if(dark<4&&GlyphLook.Blackout(was,now,letters)){dark++;continue;}dark=0;
                            if(epoch==LookEpoch&&GlyphLook.Left(was,now,letters)){Emit(new{type="glyphLook",id=id,phase="left",ok=true});break;}
                        }
                        return;
                    }
                }
            }catch(Exception error){reason=error.GetType().Name;}
            if(epoch==LookEpoch)Emit(new{type="glyphLook",id=id,phase=phase,ok=ok,look=found,earlier=read,reason=ok?"":reason});
        }){IsBackground=true}.Start();
    }
    static Rectangle TextUnion(List<Rectangle> rows){var u=rows[0];foreach(var r in rows)u=Rectangle.Union(u,r);return u;
    }
    // The lines on a picture of the box: Windows OCR, rows with Japanese or two letters or more.
    static List<Rectangle> TextLines(Bitmap image){
        var engine=OcrEngine.TryCreateFromLanguage(new Language("ja"));if(engine==null)throw new InvalidOperationException("Windows 缺少日语 OCR，取不到空框画面");
        var result=new List<Rectangle>();
        using(var memory=new MemoryStream()){image.Save(memory,ImageFormat.Png);using(var random=new InMemoryRandomAccessStream()){
            using(var writer=new DataWriter(random.GetOutputStreamAt(0))){writer.WriteBytes(memory.ToArray());Await<uint>(writer.StoreAsync());Await<bool>(writer.FlushAsync());writer.DetachStream();}
            random.Seek(0);var decoder=Await<BitmapDecoder>(BitmapDecoder.CreateAsync(random));
            using(var software=Await<SoftwareBitmap>(decoder.GetSoftwareBitmapAsync(BitmapPixelFormat.Bgra8,BitmapAlphaMode.Premultiplied))){
                foreach(var line in Await<OcrResult>(engine.RecognizeAsync(software)).Lines){int japanese=0,letters=0;foreach(char c in line.Text){if((c>=0x3040&&c<=0x30ff)||(c>=0x3400&&c<=0x9fff))japanese++;else if(Char.IsLetterOrDigit(c))letters++;}
                    if(japanese==0&&letters<2)continue;Rectangle bounds=Rectangle.Empty;
                    foreach(var word in line.Words){var r=Rectangle.FromLTRB((int)Math.Floor(word.BoundingRect.X),(int)Math.Floor(word.BoundingRect.Y),(int)Math.Ceiling(word.BoundingRect.X+word.BoundingRect.Width),(int)Math.Ceiling(word.BoundingRect.Y+word.BoundingRect.Height));bounds=bounds.IsEmpty?r:Rectangle.Union(bounds,r);}
                    if(!bounds.IsEmpty)result.Add(bounds);}
            }}}
        return result;
    }
    static byte[] CoverCrop(byte[] all,int width,Rectangle area){var result=new byte[area.Width*area.Height*4];for(int y=0;y<area.Height;y++)System.Buffer.BlockCopy(all,((area.Top+y)*width+area.Left)*4,result,y*area.Width*4,area.Width*4);return result;}
    static byte[] CoverThumb(byte[] all,int width,Rectangle area,int tw,int th){var result=new byte[tw*th*3];
        for(int ty=0;ty<th;ty++)for(int tx=0;tx<tw;tx++){int x0=area.Left+tx*area.Width/tw,x1=Math.Max(x0+1,area.Left+(tx+1)*area.Width/tw),y0=area.Top+ty*area.Height/th,y1=Math.Max(y0+1,area.Top+(ty+1)*area.Height/th);
            long b=0,g=0,r=0,n=0;for(int y=y0;y<y1;y+=2)for(int x=x0;x<x1;x+=2){int i=(y*width+x)*4;b+=all[i];g+=all[i+1];r+=all[i+2];n++;}
            int o=(ty*tw+tx)*3;result[o]=(byte)(b/n);result[o+1]=(byte)(g/n);result[o+2]=(byte)(r/n);}
        return result;}
    static double CoverDiff(byte[] a,byte[] b){if(a.Length!=b.Length)return 255;long sum=0;for(int i=0;i<a.Length;i++)sum+=Math.Abs(a[i]-b[i]);return (double)sum/a.Length;}
    // How far the samples' thumbnails (the strip at offset 0, the box after it) spread from their mean.
    static double CoverSpread(List<byte[]> samples,int offset,bool box){int n=samples[0].Length/2;double sum=0;
        for(int i=0;i<n;i++){double mean=0;foreach(var s in samples)mean+=s[offset+i];mean/=samples.Count;foreach(var s in samples)sum+=Math.Abs(s[offset+i]-mean);}
        return sum/(n*samples.Count);}
    static double CoverRing(byte[] now,byte[] plate,int width,int height,List<Rectangle> lines){long sum=0,n=0;var bounds=new Rectangle(0,0,width,height);
        foreach(var line in lines){var inner=Rectangle.Inflate(line,4,4);var outer=Rectangle.Intersect(bounds,Rectangle.Inflate(line,10,10));
            for(int y=outer.Top;y<outer.Bottom;y++)for(int x=outer.Left;x<outer.Right;x++){if(inner.Contains(x,y))continue;int i=(y*width+x)*4;sum+=Math.Abs(now[i]-plate[i])+Math.Abs(now[i+1]-plate[i+1])+Math.Abs(now[i+2]-plate[i+2]);n+=3;}}
        return n>0?(double)sum/n:0;}
    static readonly ImageCodecInfo CoverCodec=Array.Find(ImageCodecInfo.GetImageEncoders(),c=>c.FormatID==ImageFormat.Jpeg.Guid);
    static string CoverJpeg(byte[] pixels,int width,int height){
        using(var image=new Bitmap(width,height,PixelFormat.Format32bppArgb)){var data=image.LockBits(new Rectangle(0,0,width,height),ImageLockMode.WriteOnly,PixelFormat.Format32bppArgb);
            try{for(int y=0;y<height;y++)Marshal.Copy(pixels,y*width*4,data.Scan0+y*data.Stride,width*4);}finally{image.UnlockBits(data);}
            using(var stream=new MemoryStream()){var options=new EncoderParameters(1);options.Param[0]=new EncoderParameter(System.Drawing.Imaging.Encoder.Quality,92L);image.Save(stream,CoverCodec,options);return Convert.ToBase64String(stream.ToArray());}}
    }
    public void Dispose(){Hide();lock(Frames){Disposed=true;Frame f;while(Frames.TryDequeue(out f))f.Dispose();}}

}
