// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections;
using System.Collections.Generic;
using System.Drawing;

// Each pair is a point inside a printed stroke and a nearby point outside it,
// measured on the named artwork. Using their contrast also recognizes faded pages.
public sealed class PageArtTemplate {
 public string Name;
 public int Width, Height;
 public int[][] Samples;

 public static PageArtTemplate[] FromMessage(IList pages) {
  if (pages == null) return new PageArtTemplate[0];
  var result = new List<PageArtTemplate>();
  foreach (Dictionary<string,object> page in pages) {
   var size = (IList)page["size"];
   var samples = new List<int[]>();
   foreach (IList pair in (IList)page["samples"])
    samples.Add(new int[] {(int)pair[0], (int)pair[1], (int)pair[2], (int)pair[3]});
   result.Add(new PageArtTemplate {Name=(string)page["name"], Width=(int)size[0], Height=(int)size[1], Samples=samples.ToArray()});
  }
  return result.ToArray();
 }

 static int Luma(Color c) { return (3*c.R + 6*c.G + c.B)/10; }
 public bool Matches(Bitmap frame) {
  double scale = Math.Min((double)frame.Width/Width, (double)frame.Height/Height);
  double x = (frame.Width-Width*scale)/2, y = (frame.Height-Height*scale)/2;
  int misses = 0;
  foreach (int[] p in Samples) {
   var ink = frame.GetPixel((int)(x+(p[0]+.5)*scale), (int)(y+(p[1]+.5)*scale));
   var background = frame.GetPixel((int)(x+(p[2]+.5)*scale), (int)(y+(p[3]+.5)*scale));
   if (Luma(ink)-Luma(background)<32 && ++misses*5>Samples.Length) return false;
  }
  return true;
 }
}
