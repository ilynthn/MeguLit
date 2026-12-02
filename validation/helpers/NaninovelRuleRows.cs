// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Reflection;
using System.Text;
using System.Web.Script.Serialization;

// Replays the rows recognized in a frame without opening a window or a game.
class NaninovelRuleRows {
 public class InputRow { public string text; public int x,y,w,h; }
 public class Input { public string text; public List<InputRow> rows; }
 static void Main(string[] args) {
  Console.InputEncoding=Encoding.UTF8;Console.OutputEncoding=new UTF8Encoding(false);
  var json=new JavaScriptSerializer();
  if(args.Length==1&&args[0]=="--native-menu"){
   var placed=new List<object>();var bridge=typeof(GalWindowBridge);
   const BindingFlags flags=BindingFlags.Static|BindingFlags.NonPublic;
   using(var owner=new PageLocator(placed.Add)){
    bridge.GetField("PageLocate",flags).SetValue(null,owner);
    var commands=json.Deserialize<List<Dictionary<string,object>>>(Console.In.ReadToEnd());
    foreach(var command in commands)bridge.GetMethod("Command",flags).Invoke(null,new object[]{command});
    var fields=(Dictionary<string,PageLocator>)typeof(PageLocator).GetField("MenuFields",BindingFlags.NonPublic|BindingFlags.Instance).GetValue(owner);
    foreach(var field in fields.Values)
     if(typeof(PageLocator).GetField("Worker",BindingFlags.NonPublic|BindingFlags.Instance).GetValue(field)!=null)throw new Exception("geometry started OCR worker");
    Console.Write(json.Serialize(placed));
   }
   return;
  }
  var input=json.Deserialize<Input>(Console.In.ReadToEnd());
  var messages=new List<object>();
  using(var owner=new PageLocator(messages.Add)){
   owner.RequestMenu(IntPtr.Zero,"paragraphs",input.text);
   const BindingFlags fields=BindingFlags.Instance|BindingFlags.NonPublic;
   var children=(Dictionary<string,PageLocator>)typeof(PageLocator).GetField("MenuFields",fields).GetValue(owner);
   if(children.ContainsKey("paragraphs")){
    var rows=input.rows.ConvertAll(r=>new PageLocator.Row(r.text,new Rectangle(r.x,r.y,r.w,r.h)));
    typeof(PageLocator).GetMethod("ShowParagraphs",fields).Invoke(children["paragraphs"],new object[]{input.text,rows,1000,700,false});
   }
   Console.Write(json.Serialize(messages));
  }
 }
}
