// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Diagnostics;
using System.IO;
using System.IO.Pipes;
using System.Text;
using System.Threading.Tasks;

public static partial class HookBridge {
 public static int GlyphDotsReplayMain(){
  Console.OutputEncoding=new UTF8Encoding(false);
  Pid=(uint)Process.GetCurrentProcess().Id;
  Enabled=false;
  GlyphBlind=GlyphMarks=false;
  GlyphMode="blank";
  GlyphControl();
  using(var pipe=new NamedPipeClientStream(".","MeguLitFontCtl-"+Pid,PipeDirection.In)){
   Console.Error.WriteLine("Connecting to glyph control");
   pipe.Connect(3000);
   ExpectMode(pipe,"blank");
   // The font reads independently while the bridge flushes its synchronous pipe.
   var change=Task.Run(()=>GlyphModeSet("dot"));
   ExpectMode(pipe,"dot");
   change.GetAwaiter().GetResult();
  }
  var tp=new ThreadParam {addr=1};
  Selected=tp.Key();
  Candidates.Add(Selected,new Candidate {tp=tp,name="Bruns",code="HQ",gdiProbe=true});
  DialogueHideReady.Add(Selected);
  Connected=Enabled=ReplacementEnabled=true;
  ThreadParam target;
  if(WantEmbed(Selected,out target))throw new Exception("GDI hide active while dots own the stream");
  GlyphCached=true;
  if(!WantEmbed(Selected,out target))throw new Exception("GDI hide did not resume after the glyph cache was detected");
  GlyphDots("dots seq=4 path=gdi list=0:99c5:16:0:12:4:5:2:g:26:34:c");
  DrainOutput();
  return 0;
 }

 static void ExpectMode(Stream pipe,string mode){
  Console.Error.WriteLine("Waiting for MODE "+mode);
  using(var frame=new MemoryStream()){
   int value;
   while((value=pipe.ReadByte())>=0){
    frame.WriteByte((byte)value);
    if(value=='\n')break;
   }
   byte[] bytes=frame.ToArray();
   Console.Error.WriteLine("RX "+BitConverter.ToString(bytes));
   if(Encoding.UTF8.GetString(bytes)!="MODE "+mode+"\n")
    throw new InvalidDataException("Expected MODE "+mode+" followed by LF");
  }
 }
}

static class GlyphDotsReplay {
 public static int Main(){
  try{return HookBridge.GlyphDotsReplayMain();}
  catch(Exception error){Console.Error.WriteLine(error);return 1;}
 }
}
