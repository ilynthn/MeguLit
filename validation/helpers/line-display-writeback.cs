// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.IO;
using System.Text;

static class LineDisplayReplay {
 public static void Main() { HookBridge.ReplayLineDisplayWriteback(); }
}

public static partial class HookBridge {
 public static void ReplayLineDisplayWriteback() {
  OutTarget = new StringWriter();
  Connected = Enabled = true;
  var tp = new ThreadParam {addr=1};
  Selected = tp.Key();
  var stream = new Candidate {tp=tp,name="Bruns",code="HQ",gdiProbe=true};
  Candidates.Add(Selected,stream);
  DialogueHideReady.Add(Selected);
  const string line = "これはテストの台詞です。";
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
  }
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
}
