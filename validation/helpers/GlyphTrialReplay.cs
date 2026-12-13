// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.IO;
using System.Collections.Generic;

public static partial class HookBridge {
 public static void ReplayTrial(string name,string profile,string stream) {
  OutTarget=new StringWriter();
  ApplyProfile(Json.Deserialize<Dictionary<string,object>>(profile));
  HookTarget.SetSourceLanguage("ja");
  Enabled=ReplacementEnabled=GlyphAll=true;
  GlyphProven=stream=="proven";
  Selected="selected";
  DialogueHideReady.Add(Selected);
  Candidates[Selected]=new Candidate{name=name,embed=stream!="readonly",hideOnly=stream=="hideOnly"};
  using(var pipe=new MemoryStream()){
   GlyphSent=false;
   GlyphCtl=new StreamWriter(pipe){AutoFlush=true};
   GlyphLine("駅の前には誰もいなかった。");
   Console.WriteLine(System.Text.Encoding.UTF8.GetString(pipe.ToArray()).Contains("LINE ")?"armed":"off");
  }
 }
}

static class GlyphTrialReplay {
 public static int Main(string[] args){
  try{
   for(int i=0;i<args.Length;i+=3)HookBridge.ReplayTrial(args[i],args[i+1],args[i+2]);
   return 0;
  }
  catch(Exception e){Console.Error.WriteLine(e);return 1;}
 }
}
