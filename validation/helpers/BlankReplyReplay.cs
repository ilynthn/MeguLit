// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.IO;

static class BlankReplyReplay {
 public static void Main(string[] args) { HookBridge.ReplayBlankReply(args); }
}

public static partial class HookBridge {
 public static void ReplayBlankReply(string[] args) {
  Console.OutputEncoding = new System.Text.UTF8Encoding(false);
  OutTarget = TextWriter.Null;
  Pid = 42;
  Connected = Enabled = ReplacementEnabled = MemorySaved = true;
  HookTarget.SetSourceLanguage("ja");
  SessionFileFor = "session.json";
  UnsafeFileFor = "unsafe.json";
  _Luna_UseEmbed = (tp, on) => {};
  _Luna_QueryThreadHistory = (tp, latest, callback) => {};
  EmbedSyncDispatch = run => run();

  // Drive the old protocol through the normal input handler. EOF ends each batch.
  Action<string> input = batch => {
   Console.SetIn(new StringReader(batch));
   Input();
   Quit = false;
  };
  input(args[2] + "\n{\"type\":\"embedMode\",\"mode\":\"translate\"}");
  var stream = new ThreadParam { processId=Pid, addr=1 };
  if (args.Length == 4) {
   var native = new List<bool>();
   var allowed = new List<bool>();
   var repliesWhenRevoked = new List<string>();
   _Luna_UseEmbed = (t, enabled) => { if (t.Key() == stream.Key()) native.Add(enabled); };
   _Luna_EmbedCallback = (t, original, replacement) => { repliesWhenRevoked.Add(replacement); };
   if (args[3] == "layout" || args[3] == "window" || args[3] == "options" || args[3] == "choice-source") {
    const string title = "01005F700DC56000";
    var speaker = new ThreadParam { processId=Pid, addr=2 };
    const string nameCode = "EXBVXN2@8004CE20:JIT:YUZU";
    // Older bridges have no optional game/row notifications. They still
    // receive the same insert, create and profile messages in this replay.
    var flags = System.Reflection.BindingFlags.NonPublic|System.Reflection.BindingFlags.Static;
    var game = typeof(HookBridge).GetMethod("GuestGame",flags);
    var info = typeof(HookBridge).GetMethod("GuestInfo",flags);
    Action<string> boot = id => { if(game!=null)game.Invoke(null,new object[]{id,"ADV","1.0.0"}); };
    Action<string> row = s => { if(info!=null)info.Invoke(null,new object[]{"MeguLit_YUZU role "+title+" "+s}); };
    Action<string> grantRoles = roles => input("{\"type\":\"profile\",\"yuzuTitles\":{\""+title+"\":\""+roles+"\"}}");
    var result = new List<string>();
    Action step = () => {
     ThreadParam tp;
     result.Add((WantEmbed(stream.Key(),out tp)?"t":"-")+(WantEmbed(speaker.Key(),out tp)?"n":"-"));
    };
    boot(title);grantRoles("tn");
    row("1 800141D0 0 t");OnInsert(Pid,stream.addr,args[0]);
    row("2 8004CE20 2 n");OnInsert(Pid,speaker.addr,nameCode);
    if(args[3]=="choice-source"){
     row("3 8004A9DC 15 o");OnInsert(Pid,3,"EXBVXN15@8004A9DC:JIT:YUZU");
     const string source="EXBVXN0@80000001:JIT:YUZU";
     input("{\"type\":\"profile\",\"yuzuTitles\":{\""+title+"\":\"o\"},\"yuzuChoiceSources\":{\""+title+"\":\""+source+"\"}}");
     Func<ulong,string,bool> visible=(address,code)=>{
      var aux=new ThreadParam {processId=Pid,addr=address};
      OnCreate(code,title,aux,false);
      OnOutput(code,title,aux,args[1]);
      return Candidates[aux.Key()].sample==args[1];
     };
     bool suppressed=visible(4,source),other=visible(5,"EXBVXN0@8002BE90:JIT:YUZU");
     grantRoles("");
     Console.Write(Json.Serialize(new[]{suppressed,other,visible(6,source)}));
     return;
    }
    if(args[3]=="options"){
     var normal=new ThreadParam {processId=Pid,addr=3};
     var focus=new ThreadParam {processId=Pid,addr=4};
     var wrong=new ThreadParam {processId=Pid,addr=5};
     row("3 8004A9DC 15 o");OnInsert(Pid,normal.addr,"EXBVXN15@8004A9DC:JIT:YUZU");
     row("4 8004A70C 15 o");OnInsert(Pid,focus.addr,"EXBVXN15@8004A70C:JIT:YUZU");
     row("5 8004A70C 14 o");OnInsert(Pid,wrong.addr,"EXBVXN14@8004A70C:JIT:YUZU");
     foreach(string roles in new[]{"tn","o","tno","","o"}){
      grantRoles(roles);
      ThreadParam chosen;
      result.Add((WantEmbed(normal.Key(),out chosen)?"a":"-")+(WantEmbed(focus.Key(),out chosen)?"b":"-")+(WantEmbed(wrong.Key(),out chosen)?"?":"-"));
     }
     DrainOutput();
     var trace=new StringWriter();OutTarget=trace;
     foreach(string state in new[]{"option-start","option-hide","history-open","history-close","option-show","option-end"}){
      if(info!=null)info.Invoke(null,new object[]{"MeguLit_YUZU window "+title+" "+state});
     }
     DrainOutput();Console.Write(Json.Serialize(new{result,trace=trace.ToString()}));
     return;
    }
    if(args[3]=="window"){
     DrainOutput();
     var capture=new StringWriter();
     OutTarget=capture;
     Action<string> view=s=>{if(info!=null)info.Invoke(null,new object[]{"MeguLit_YUZU window "+s});};
     view("0100000000000000 history-open");
     view(title+" history-open");
     view(title+" history-close");
     view(title+" confirm-open");
     view("0100000000000000 confirm-close");
     view(title+" confirm-close");
     view(title+" no-name");
     view(title+" dialogue-end");
     DrainOutput();
     Console.Write(Json.Serialize(capture.ToString()));
     return;
    }
    step();
    OnCreate(args[0],title,stream,true);
    OnCreate(nameCode,title,speaker,true);
    foreach(string roles in new[]{"tn","n","t","","tn"}){grantRoles(roles);step();}
    boot("0100000000000000");step();
    row("1 800141D0 0 t");OnInsert(Pid,stream.addr,args[0]);step();
    DrainOutput();
    Console.Write(Json.Serialize(result));
    return;
   }
   if (args[3] == "resume") {
    Resume = new Dictionary<string, object> { {"addr", "1"}, {"name", "Game"}, {"code", args[0]}, {"ctx", "0"}, {"ctx2", "0"} };
    FromMemory = true;
    OnInsert(Pid, stream.addr, args[0]);
    ThreadParam restored;
    bool early = WantEmbed(stream.Key(), out restored);
    DrainOutput();
    Console.Write(Json.Serialize(new { early, armed = native.Contains(true) }));
    return;
   }
   OnCreate(args[0], "Game", stream, args[3] == "writer");
   Selected = stream.Key();
   ThreadParam target;
   foreach (bool grant in new [] { false, true, false, true, false }) {
    input("{\"type\":\"profile\",\"emulatorGuestWrite\":" + (grant ? "true" : "false") + "}");
    allowed.Add(WantEmbed(Selected, out target));
    // A request already in transit must also release the line when the permission goes away.
    if (!grant) OnEmbedAnswer(args[1], stream);
   }
   DrainOutput();
   Console.Write(Json.Serialize(new { allowed, native, repliesWhenRevoked }));
   return;
  }
  OnCreate(args[0], "Dialogue", stream, true);
  Selected = stream.Key();
  var replies = new List<string>();
  _Luna_EmbedCallback = (tp, original, replacement) => { replies.Add(replacement); };
  ThreadParam selected;
  if (WantEmbed(Selected, out selected)) OnEmbedAnswer(args[1], selected);
  int immediate = replies.Count;
  input("{\"type\":\"embedReply\",\"id\":1,\"trans\":\"翻译文本\"}");
  DrainOutput();
  Console.Write(Json.Serialize(new { immediate, replies }));
 }
}
