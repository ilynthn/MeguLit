// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.IO;
using System.Collections.Generic;

static class UtageTmpBridgeReplay {
 public static void Main(string[] args) { HookBridge.ReplayUtageTmp(args); }
}

public static partial class HookBridge {
 public static void ReplayUtageTmp(string[] args) {
  Console.OutputEncoding = new System.Text.UTF8Encoding(false);
  var output = new StringWriter();
  OutTarget = output;
  Pid = 42;
  Enabled = Connected = ReplacementEnabled = true;
  SessionFileFor = Path.Combine(Directory.GetCurrentDirectory(), "session.json");
  _Luna_UseEmbed = (thread, on) => {};
  _Luna_QueryThreadHistory = (thread, latest, callback) => {};
  ApplyProfile(Json.Deserialize<Dictionary<string,object>>(args[0]));
  const string code = "EXHMXF2@Unity.TextMeshPro:TMPro:TMP_Text:set_text:1:JIT:UNITY";
  const string name = "TMP_Text:TMP_Text:ring:String:String:String:String:String:";
  var body = new ThreadParam {processId=Pid, addr=1, ctx=0x2c9b};
  var ruby = new ThreadParam {processId=Pid, addr=1, ctx=0x8432};
  foreach (var tp in new[]{body, ruby})
   Candidates[tp.Key()] = new Candidate {tp=tp, name=name, code=code, created=true, embed=true};
  Selected = body.Key();
  HookTarget.SetSourceLanguage("ja");

  // The six ruby setters flush before the already blanked name-list setter. The next
  // narration asks for its write-back before its own flushed text can reclaim the stream.
  const string names = "<nobr>許斐</nobr>ゆい、<nobr>八尋</nobr><nobr>実桜</nobr>、<nobr>玉依</nobr>ひまり、<nobr>桃尻</nobr><nobr>芹香</nobr>。";
  const string next = "彼女たちは制服の魅力を世界に発信する、\n『制服カノジョプロジェクト』のメンバーだ。";
  Action quiet = () => LastSourceAt = LastSelectedLineAt = DateTime.UtcNow.AddSeconds(-5);
  Action<string> draw = raw => {
   string visible = raw;
   _Luna_EmbedCallback = (thread, original, answer) => { if (answer != null) visible = answer; };
   ThreadParam target;
   if (WantEmbed(body.Key(), out target)) OnEmbedAnswer(raw, body);
   Emit(new {type="draw", raw, visible});
  };
  draw(names);
  quiet();
  if (args[1].Length != 0) OnOutput(code, name, ruby, args[1]);
  OnOutput(code, name, body, names + "\n");
  quiet();
  draw(next);
  OnOutput(code, name, body, next + "\n");
  DrainOutput();
  Console.Write(output.ToString());
 }
}
