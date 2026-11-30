// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.IO;
using System.Collections.Generic;
using System.Text.RegularExpressions;

static class DialogueReplay {
 public static void Main(string[] args) { HookBridge.ReplayDialogue(args[0]); }
}

public static partial class HookBridge {
 public static void ReplayDialogue(string profile) {
  Console.OutputEncoding = new System.Text.UTF8Encoding(false);
  var messages = new StringWriter();
  OutTarget = messages;
  Pid = 42;
  Connected = Enabled = ReplacementEnabled = true;
  _Luna_UseEmbed = (thread, on) => {};
  ApplyProfile(Json.Deserialize<Dictionary<string,object>>(profile));
  const string code = "EXHMXF2@Unity.TextMeshPro:TMPro:TextMeshPro:set_text:1:JIT:UNITY";
  const string name = "TextMeshPro:TextMeshPro:g:String:String:String:String:";
  const string line = "……あれ。";
  var script = new ThreadParam {processId=Pid, addr=1};
  var box = new ThreadParam {processId=Pid, addr=2};
  Candidates[script.Key()] = new Candidate {tp=script,name="MeguLitHigurashi",code="HQXFN0",created=true};
  Candidates[box.Key()] = new Candidate {tp=box,name=name,code=code,created=true,embed=true};
  Selected = box.Key(); // First TMP setter is discovered before the script frame in the live trace.
  HigurashiOutput(script, "\u001e1\t0\t1\t\t"+line+"\u001f", 0);
  string written=null;
  Func<string,string> draw = text => {
   string rendered = text;
   _Luna_EmbedCallback = (thread, raw, answer) => { if (!String.IsNullOrEmpty(answer)) rendered=answer; };
   ThreadParam target;
   if (WantEmbed(box.Key(),out target)) OnEmbedAnswer(text,box);
   written=rendered;
   OnOutput(code,name,box,text);
   return Regex.Replace(rendered,@"<color=#01010100>[\s\S]*?</color>|\\n|\s",""); // TMP transparent span, line break and spacing
  };
  var visible = new[]{draw(line), draw(String.Concat("\\n　",line,"\\n　",line,"\\n　",line))};
  const string morning="　目覚まし代りは小鳥のさえずりだった。";
  HigurashiOutput(script,"\u001ebox 232 39 1048 520 26 1280 720\u001f",0);
  HigurashiOutput(script,"\u001ebox 110 494 1170 648 26 1280 720\u001f\u001e2\t0\t1\t\t"+morning+"\u001f",0);
  HigurashiOutput(script,"\u001e2\t2\t0\t\t\n\u001f",0);
  string adv=draw("<alpha=#AA>"+morning+"▼"),advMarkup=written;
  Emit(new {type="gameText",visible=visible,adv=adv,advMarkup=advMarkup,menu=draw("設定")});
  box.ctx2=0x748;
  Candidates[box.Key()]=new Candidate {tp=box,name=name,code=code,created=true,embed=true};
  string[] redraws={"…","…何だって","<alpha=#80>…何だってこんな健全な時間に起きちゃったんだ。▼"};
  foreach(string text in redraws){
   draw(text);
   Emit(new {type="tmpReply",raw=text,reply=written});
  }
  ReplacementEnabled=false;
  draw(redraws[2]);Emit(new {type="readMode",text=written});
  foreach(string scene in new[]{"text/si_watanagasi","text/tyuui","text/tyuui2","scenario_c","black","text/si_watanagasi","","scenario_c",""})
   HigurashiSceneInfo("MeguLit07th scene ["+scene+"]");
  DrainOutput();
  Console.Write(messages.ToString());
 }
}
