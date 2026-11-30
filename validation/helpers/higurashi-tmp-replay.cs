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
  Func<string,string> draw = text => {
   string rendered = text;
   _Luna_EmbedCallback = (thread, raw, answer) => { if (!String.IsNullOrEmpty(answer)) rendered=answer; };
   ThreadParam target;
   if (WantEmbed(box.Key(),out target)) OnEmbedAnswer(text,box);
   OnOutput(code,name,box,text);
   return Regex.Replace(rendered,@"<color=#01010100>[\s\S]*?</color>|\\n|\s",""); // TMP transparent span, line break and spacing
  };
  var visible = new[]{draw(line), draw(String.Concat("\\n　",line,"\\n　",line,"\\n　",line))};
  Emit(new {type="gameText",visible=visible,menu=draw("設定")});
  DrainOutput();
  Console.Write(messages.ToString());
 }
}
