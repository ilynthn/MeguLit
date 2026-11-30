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
 static void Main() {
  Console.InputEncoding=Encoding.UTF8;Console.OutputEncoding=new UTF8Encoding(false);
  var json=new JavaScriptSerializer();
  var input=json.Deserialize<Input>(Console.In.ReadToEnd());
  var messages=new List<object>();
  using(var owner=new PageLocator(messages.Add)){
   owner.RequestMenu(IntPtr.Zero,"paragraphs",input.text);
   const BindingFlags fields=BindingFlags.Instance|BindingFlags.NonPublic;
   var children=(Dictionary<string,PageLocator>)typeof(PageLocator).GetField("MenuFields",fields).GetValue(owner);
   if(children.ContainsKey("paragraphs")){
    var rows=input.rows.ConvertAll(r=>new PageLocator.Row(r.text,new Rectangle(r.x,r.y,r.w,r.h)));
    typeof(PageLocator).GetMethod("ShowParagraphs",fields).Invoke(children["paragraphs"],new object[]{input.text,rows,1000,700});
   }
   Console.Write(json.Serialize(messages));
  }
 }
}
