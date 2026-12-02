// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections;
using System.Drawing;
using System.IO;
using System.Web.Script.Serialization;

class PageArtSamples {
 static int Main(string[] args) {
  var list = (IList)new JavaScriptSerializer().DeserializeObject(File.ReadAllText(args[0]));
  var templates = PageArtTemplate.FromMessage(list);
  var page = templates[0];
  using (var picture = new Bitmap(1280, 800)) {
   if (Array.Exists(templates, p => p.Matches(picture))) return 1;
   // 16:9 artwork letterboxed in a 16:10 window, half-way into a fade.
   foreach (var sample in page.Samples) {
    int x=(int)((sample[0]+.5)*1280/page.Width);
    int y=40+(int)((sample[1]+.5)*720/page.Height);
    picture.SetPixel(x,y,Color.Gray);
   }
   var matches = Array.FindAll(templates, p => p.Matches(picture));
   if (matches.Length != 1) return 2;
   Console.Write(matches[0].Name);
   return 0;
  }
 }
}
