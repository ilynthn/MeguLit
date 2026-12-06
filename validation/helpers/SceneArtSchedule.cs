// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Reflection;

/* The capture gate under a visualActivity message of the host (core/gal-native.cjs), applied the way native/GalWindowBridge.cs does:
   each flag of the message goes to the CaptureSchedule.Activity parameter of the same name (a flag the gate has no parameter for is
   not read). Then one page of captures is asked for: which purposes run, whether the art scan runs a second time on the same page,
   and whether it runs again on the next page. Arguments: the message's true flags (paused skip hiddenBox pictureScene readScene). */
class SceneArtSchedule {
 static int Main(string[] args) {
  var on = new HashSet<string>(args);
  using (var gate = new CaptureSchedule((uint)Process.GetCurrentProcess().Id, null)) {
   gate.Bind();
   MethodInfo activity = typeof(CaptureSchedule).GetMethod("Activity");
   ParameterInfo[] ps = activity.GetParameters();
   var values = new object[ps.Length];
   for (int i = 0; i < ps.Length; i++) values[i] = on.Contains(ps[i].Name);
   activity.Invoke(gate, values);
   Func<CaptureSchedule.Use, bool> take = use => { bool ran = false; gate.Run(use, () => { ran = true; return true; }); return ran; };
   var row = new List<string>();
   foreach (var use in new[] { CaptureSchedule.Use.Art, CaptureSchedule.Use.NamedArt, CaptureSchedule.Use.Scene, CaptureSchedule.Use.Dialog,
     CaptureSchedule.Use.Verify, CaptureSchedule.Use.Marker, CaptureSchedule.Use.Card })
    row.Add("\"" + use + "\":" + (take(use) ? "true" : "false"));
   row.Add("\"ArtAgain\":" + (take(CaptureSchedule.Use.Art) ? "true" : "false"));
   gate.Next();
   row.Add("\"ArtNextPage\":" + (take(CaptureSchedule.Use.Art) ? "true" : "false"));
   Console.WriteLine("{" + String.Join(",", row) + "}");
  }
  return 0;
 }
}
