// SPDX-License-Identifier: GPL-3.0-or-later
using System;using System.Collections.Generic;using System.Diagnostics;using System.Drawing;using System.Drawing.Drawing2D;using System.Drawing.Imaging;
using System.IO;using System.Runtime.InteropServices;using System.Text;
using Windows.AI.MachineLearning;
// 2026-12-25 options a game paints as pictures (LiveMaker, Light.vn, MED, BGI): most Windows installations have no Japanese OCR, so the
// options had no reading and no translation there. The words of one line are read with the PP-OCRv4 Japanese recognition model (PaddleOCR,
// Apache-2.0; the ONNX export RapidOCR publishes, pinned by sha256 in tools/package-text-detect.ps1) that ships beside the detector
// (TextDetect.cs). It runs on the CPU: a line is another width each time, and DirectML prepares every width anew.
public static class TextRead{
    public const string ModelName="japan_PP-OCRv4_rec_infer.onnx";
    static readonly object Gate=new object();
    static LearningModel Model;static LearningModelSession Session;static string InputName,OutputName;static string[] Letters;static bool Tried;
    public static string ModelPath=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"text-detect",ModelName);
    // Tests: open another model file. Takes effect on the next run.
    public static void Open(string path){lock(Gate){if(WindowsMl.Here)Close();ModelPath=path;}}
    static void Close(){if(Session!=null)Session.Dispose();if(Model!=null)Model.Dispose();Session=null;Model=null;Letters=null;Tried=false;}
    public static bool Available{get{if(!WindowsMl.Here)return false;lock(Gate){bool there=Load();Used();return there;}}}
    // as TextDetect: let go when no line was read for a while
    static readonly System.Threading.Timer Idle=new System.Threading.Timer(delegate{lock(Gate)if(Session!=null&&Environment.TickCount-LastUse>=TextDetect.IdleMs-50){Close();Note("reader released, not used");}});
    static int LastUse;static void Used(){if(Session==null)return;LastUse=Environment.TickCount;Idle.Change(TextDetect.IdleMs,System.Threading.Timeout.Infinite);}
    static bool Load(){
        if(Tried)return Session!=null;Tried=true;if(!File.Exists(ModelPath))return false;
        try{
            Model=LearningModel.LoadFromFilePath(ModelPath);var model=Model;string listed;
            if(!model.Metadata.TryGetValue("character",out listed))return false;
            Letters=listed.Replace("\r","").Split('\n');InputName=model.InputFeatures[0].Name;OutputName=model.OutputFeatures[0].Name;
            var session=TextDetect.Start(model,LearningModelDeviceKind.Cpu);
            int steps,classes;Run(session,new float[3*High*High],High,out steps,out classes);/* a model Windows ML loads but cannot run fails here */
            Session=session;return true;
        }catch(Exception error){Note("reader failed: "+error.Message);return false;}
    }
    static void Note(string line){try{File.AppendAllText(TextDetect.LogPath,DateTime.UtcNow.ToString("o")+" "+line+Environment.NewLine);}catch{}}
    const int High=48;
    [ComImport,Guid("5b0d3235-4dba-4d44-865e-8f1d0e4fd04d"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMemoryBufferByteAccess{void GetBuffer(out IntPtr buffer,out uint capacity);}
    static float[] Run(LearningModelSession session,float[] input,int width,out int steps,out int classes){
        var binding=new LearningModelBinding(session);
        binding.Bind(InputName,TensorFloat.CreateFromArray(new long[]{1,3,High,width},input));
        var output=(TensorFloat)session.Evaluate(binding,"").Outputs[OutputName];
        steps=(int)output.Shape[1];classes=(int)output.Shape[2];var all=new float[steps*classes];
        using(var reference=output.CreateReference()){IntPtr data;uint capacity;((IMemoryBufferByteAccess)reference).GetBuffer(out data,out capacity);
            if(capacity<all.Length*4)throw new InvalidOperationException("text reader: output "+capacity+" bytes");Marshal.Copy(data,all,0,all.Length);}
        output.Dispose();binding.Clear();return all;
    }
    // One line of horizontal text cut from a picture; score: how sure the model is of its letters (0..1). Null when there is no reader.
    public static string Line(Bitmap line,out double score){double weakest;return Line(line,out score,out weakest);}
    // weakest: the letter the model is least sure of. A wrong letter among ten right ones hardly shows in the score
    public static string Line(Bitmap line,out double score,out double weakest){score=0;weakest=0;return WindowsMl.Here?Read(line,out score,out weakest):null;}
    [System.Runtime.CompilerServices.MethodImpl(System.Runtime.CompilerServices.MethodImplOptions.NoInlining)]
    static string Read(Bitmap line,out double score,out double weakest){
        score=0;weakest=0;
        lock(Gate){
            if(!Load())return null;
            var clock=Stopwatch.StartNew();int width=Math.Max(High,Math.Min(High*60,(int)Math.Round((double)High*line.Width/line.Height)));
            var data=new float[3*High*width];int plane=High*width;
            using(var resized=new Bitmap(width,High,PixelFormat.Format32bppArgb)){
                using(var g=Graphics.FromImage(resized)){g.InterpolationMode=InterpolationMode.HighQualityBilinear;g.PixelOffsetMode=PixelOffsetMode.HighQuality;
                    using(var edge=new ImageAttributes()){edge.SetWrapMode(WrapMode.TileFlipXY);g.DrawImage(line,new Rectangle(0,0,width,High),0,0,line.Width,line.Height,GraphicsUnit.Pixel,edge);}}
                var bits=resized.LockBits(new Rectangle(0,0,width,High),ImageLockMode.ReadOnly,PixelFormat.Format32bppArgb);
                try{var row=new byte[bits.Stride];
                    for(int y=0;y<High;y++){Marshal.Copy(bits.Scan0+y*bits.Stride,row,0,row.Length);
                        for(int x=0;x<width;x++)for(int c=0;c<3;c++)data[plane*c+y*width+x]=row[x*4+c]/127.5f-1;}}
                finally{resized.UnlockBits(bits);}
            }
            int steps,classes;float[] all;
            try{all=Run(Session,data,width,out steps,out classes);}catch(Exception error){Note("reader run failed: "+error.Message);return null;}
            Used();
            // CTC: the likeliest class of each step, repeats once, class 0 is nothing; after the listed letters comes the space
            var text=new StringBuilder();double sum=0,low=1;int n=0,last=0;
            for(int s=0;s<steps;s++){
                int best=0;float top=float.MinValue;for(int c=0;c<classes;c++){float v=all[s*classes+c];if(v>top){top=v;best=c;}}
                if(best!=0&&best!=last){text.Append(best<=Letters.Length?Letters[best-1]:" ");sum+=top;n++;low=Math.Min(low,top);}
                last=best;
            }
            score=n==0?0:sum/n;weakest=n==0?0:low;Note("read "+line.Width+"x"+line.Height+" letters="+n+" score="+score.ToString("0.00")+" weakest="+weakest.ToString("0.00")+" ms="+clock.Elapsed.TotalMilliseconds.ToString("0.0"));
            return text.ToString();
        }
    }
}
