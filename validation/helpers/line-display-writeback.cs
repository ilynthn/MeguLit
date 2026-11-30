// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.IO;
using System.Text;
using System.Diagnostics;
using System.IO.Pipes;
using System.Collections.Generic;

static class LineDisplayReplay {
 public static int Main(string[] args) {
  try {
   if(args[0]!="exit") HookBridge.ReplayLineDisplayWriteback(args[0]);
   return 0;
  } catch(Exception error) {
   Console.Error.WriteLine(error);
   return 1;
  }
 }
}

public static partial class HookBridge {
 public static void ReplayLineDisplayWriteback(string scenario) {
  OutTarget = new StringWriter();
  Connected = Enabled = true;
  var tp = new ThreadParam {addr=1};
  Selected = tp.Key();
  var stream = new Candidate {tp=tp,name="Bruns",code="HQ",gdiProbe=true};
  Candidates.Add(Selected,stream);
  DialogueHideReady.Add(Selected);
  Pid=(uint)Process.GetCurrentProcess().Id;
  if(scenario=="quick-vanish"){ReplayQuickVanish();return;}
  if(scenario=="glyph-dots"){ReplayGlyphDots(stream);return;}
  const string line = "これはテストの台詞です。";
  if(scenario=="glyph-hide"){
  using (var bytes = new MemoryStream())
  using (var writer = new StreamWriter(bytes,new UTF8Encoding(false)) {AutoFlush=true}) {
   GlyphCtl=writer;
   Action<bool,string> checkLine = (expected,reason) => {
    int start = (int)bytes.Length;
    GlyphLine(line);
    string commands = Encoding.UTF8.GetString(bytes.ToArray(),start,(int)bytes.Length-start);
    if (commands.Contains("LINE "+line+Environment.NewLine) != expected) throw new Exception(reason);
   };
   ReplacementEnabled=false; ProbeWanted=true; checkLine(true,"Bruns probe must send the dialogue");
   ProbeWanted=false; checkLine(false,"probe stopped");
   ReplacementEnabled=true; checkLine(true,"replacement enabled");
   LineDisplayOwns=true; checkLine(false,"renderer owns the current line");
   LineDisplayOwns=false; checkLine(true,"GDI resumes after renderer release");
   HookTarget.ChineseText=true; checkLine(false,"Chinese display keeps its glyphs");
   HookTarget.ChineseText=false; GpuSact2Ready=true; checkLine(false,"engine painter owns its glyphs");
   GpuSact2Ready=false;
   GlyphCached=true; checkLine(false,"cached glyphs"); GlyphCached=false;
   Enabled=false; checkLine(false,"reader disabled"); Enabled=true;
   Selected=""; checkLine(false,"no selected stream"); Selected=tp.Key();
   stream.embed=true;
   if(GdiProbeable(stream))throw new Exception("an embeddable stream must not be probed for GDI hiding");
   GlyphOff();
   if(!Encoding.UTF8.GetString(bytes.ToArray()).Contains("OFF"+Environment.NewLine))throw new Exception("missing OFF");
  }
  return;
  }
  if(scenario!="writeback")throw new ArgumentException(scenario);
  ReplacementEnabled=true;
  GlyphCtl=null;
  stream.name="typemoon"; stream.code="EHQ"; stream.embed=true; stream.gdiProbe=false;
  TranslateMode=MemorySaved=true;
  const string hiddenLine="　数分後。", translation="　数分経過。";
  string blank=EmbedTextPolicy.Hide(hiddenLine);
  if (String.IsNullOrEmpty(blank)||blank==hiddenLine) throw new Exception("expected a hideable line");
  string reply=null;
  _Luna_EmbedCallback=(target,source,value)=>{ if(target.Key()!=tp.Key()||source!=hiddenLine)throw new Exception("wrong line"); reply=value; };
  Action ask = () => {
   reply=null; MemoAnswers.Clear();
   OnEmbedAnswer(hiddenLine,tp);
   if (!PendingEmbeds.ContainsKey(EmbedSerial)||reply!=null) throw new Exception("expected a pending translation");
  };
  Action<bool,string> answer = (hide,expected) => {
   FinishEmbed(EmbedSerial,translation,hide);
   if (reply!=expected) throw new Exception("unexpected writeback, renderer="+LineDisplayOwns+", hide="+hide+", reply=["+reply+"]");
  };
  string translated=EmbedTextPolicy.Writeback(hiddenLine,translation);
  ask(); answer(true,blank);
  ask(); answer(false,translated);
  ask(); LineDisplayOwns=true; answer(true,"");
  ask(); answer(true,"");
  ask(); answer(false,translated);
  ask(); LineDisplayOwns=false; answer(true,blank);
  ask(); LeaveGen++; answer(true,null);
  const string chinese="这次暑假";
  Codepage=932;
  foreach (string hook in new[]{"HS-4@1:game.exe","EHS-4@1:game.exe","EXHSXF@1:game.exe","ENBSN932#0@1:game.exe"}) {
   stream.code=hook;
   foreach (bool owns in new[]{false,true}) {
    ask(); LineDisplayOwns=owns;
    FinishEmbed(EmbedSerial,chinese);
    if (reply!="") throw new Exception(hook+" wrote unrepresentable text ["+reply+"], owns="+owns);
   }
  }
  stream.code="EHS-4@1:game.exe"; Codepage=936;
  ask(); FinishEmbed(EmbedSerial,chinese);
  string encoded=EmbedTextPolicy.Writeback(hiddenLine,chinese);
  if (reply!=encoded) throw new Exception("CP936 must deliver the representable translation");
  reply=null;
  if (!AnswerFromMemo(tp,hiddenLine)||reply!=encoded) throw new Exception("expected the guarded CP936 memo reply");
  Codepage=932; reply=null;
  if (AnswerFromMemo(tp,hiddenLine)||reply!=null) throw new Exception("CP936 answer reused after switching to CP932");
  stream.code="EXHSX936#0@1:game.exe";
  ask(); FinishEmbed(EmbedSerial,chinese);
  if (reply!=encoded) throw new Exception("explicit CP936 takes precedence over the fallback code page");
  // The immediate hide also goes through the encoder: a full-width blank cannot be written in CP1252.
  LineDisplayOwns=TranslateMode=false;
  LastEmbedAt=LastDecidedAt=DateTime.MinValue;
  stream.code="EHS1252#0@1:game.exe";
  const string french="Le café est déjà fermé.";
  if (!EmbedTextPolicy.Hide(french).Contains("　")) throw new Exception("expected a full-width hide character");
  reply=null;
  _Luna_EmbedCallback=(target,source,value)=>{if(source!=french)throw new Exception("wrong line");reply=value;};
  OnEmbedAnswer(french,tp);
  if(reply!="")throw new Exception("immediate hide wrote an unencodable blank");
 }

 static Dictionary<string,object> ReplayEvent(string type){
  DrainOutput();
  foreach(string raw in OutTarget.ToString().Split('\n')){
   if(raw.Trim().Length==0)continue;
   var evt=Json.Deserialize<Dictionary<string,object>>(raw);
   if((string)evt["type"]==type)return evt;
  }
  throw new Exception("missing "+type+" event: "+OutTarget);
 }

 static void ExpectMode(StreamReader reader,string mode){
  var read=reader.ReadLineAsync();
  if(!read.Wait(3000))throw new Exception("timed out waiting for MODE "+mode);
  if(read.Result!="MODE "+mode)throw new Exception("expected MODE "+mode+"; received "+read.Result);
 }

 static void ReplayGlyphDots(Candidate stream){
  Enabled=false;
  GlyphMode="blank";
  GlyphControl();
  using(var pipe=new NamedPipeClientStream(".","MeguLitFontCtl-"+Pid,PipeDirection.In,PipeOptions.Asynchronous))
  {
   pipe.Connect(3000);
   using(var reader=new StreamReader(pipe)){
   ExpectMode(reader,"blank");
   GlyphModeSet("dot");
   ExpectMode(reader,"dot");
   ThreadParam unused;
   Enabled=ReplacementEnabled=true;
   if(WantEmbed(Selected,out unused))throw new Exception("GDI hide active while dots own the stream");
   GlyphCached=true;
   if(!WantEmbed(Selected,out unused))throw new Exception("GDI hide did not resume when dots lost the stream");
   GlyphDots("dots seq=4 path=gdi list=0:99c5:16:0:12:4:5:2:g:26:34:c");
   var evt=ReplayEvent("hookGlyphDots");
   var dots=(System.Collections.IList)evt["dots"];
   var dot=(Dictionary<string,object>)dots[0];
   var at=(Dictionary<string,object>)dot["at"];
   if((int)evt["seq"]!=4||(string)evt["path"]!="gdi"||(string)dot["ch"]!="駅"||
      (int)at["x"]!=26||(int)at["y"]!=34||(string)at["space"]!="c")
    throw new Exception("dot positions were not forwarded");
   }
  }
 }

 static void ReplayQuickVanish(){
  var start=new ProcessStartInfo(typeof(LineDisplayReplay).Assembly.Location,"exit"){UseShellExecute=false,CreateNoWindow=true};
  using(GameProcess=Process.Start(start)){
   GameProcess.WaitForExit();
   SessionStart=DateTime.UtcNow;
   QuickVanishNote(); QuickVanishCheck();
   if(SafeMode)throw new Exception("one short exit enabled safe mode");
   ReplacementEnabled=true;
   QuickVanishNote(); QuickVanishCheck();
   if(!SafeMode||ReplacementEnabled||GpuCanaryArmFile(GpuCanaryFile(),Pid))throw new Exception("second short exit did not disable writes and GPU hiding");
   if((string)ReplayEvent("hookStatus")["hookMessage"]!=SafeModeMessage)throw new Exception("missing safe-mode notice");
   if(QuickVanishNext(1,60000,true,false)!=0||QuickVanishNext(1,1000,false,false)!=1)
    throw new Exception("a long session must reset the count; a running session must preserve it");
   ReceivedText=true;
   QuickVanishNote();
   if(Convert.ToInt32(GpuCanaryRead(GpuCanaryFile())["vanish"])!=0)throw new Exception("reading a line did not clear the counter");
  }
 }
}
