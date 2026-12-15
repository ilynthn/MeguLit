// SPDX-License-Identifier: GPL-3.0-or-later
// Text component families (draw.unityComponents, DRAW components=…; docs/engine-unity-embed.md「组件族」), after the way
// XUnity.AutoTranslator (MIT) lives with Unity text: a component is known by its type name only (UGUI and TextMeshPro are
// MeguLitUnityText.cs; here NGUI UILabel, FairyGUI TextField, IMGUI GUI.Label and Utage UguiNovelText; UnityEngine.TextMesh is
// not one of them: it keeps its mesh inside the engine, with no MeshFilter to read glyph boxes from, so it could be hidden but
// never drawn in place);
// what is held is kept for that one object and dropped with it when Unity destroys it; a value the game sets again while it is
// held is the game's newest value; and that value is what the game gets back when MeguLit lets go. Unlike XUnity nothing is
// translated and no text is written into a component: the dialogue line is drawn transparent (an IMGUI label is drawn with
// empty content for that one call) and its glyph boxes go to MeguLit's reader, which draws the line in place. No XUnity code
// is copied. Without the switch nothing here runs and the plugin is what it was.
using System;
using System.Collections;
using System.Collections.Generic;
using System.Reflection;
using System.Text.RegularExpressions;
using UnityEngine;

internal sealed partial class UnityTextCore {
 static readonly string[] FamilyNames = { "ngui", "fairygui", "imgui", "utage" };
 static UnityTextCore self; // the Harmony patches are static methods
 volatile string[] families = new string[0];
 bool Family(string name) { return Array.IndexOf(families, name) >= 0; }

 void FamiliesCommand(string line) {
  var list = new List<string>();
  foreach (string token in line.Split(' '))
   if (token.StartsWith("components=", StringComparison.Ordinal))
    foreach (string name in token.Substring(11).Split(','))
     if (Array.IndexOf(FamilyNames, name) >= 0 && !list.Contains(name)) list.Add(name);
  families = list.ToArray();
 }

 // ---- types, by name ----------------------------------------------------------------------------------------------
 const BindingFlags Any = BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic;
 Type nguiLabel, fairyInfo, fairyText, fairyCamera, novelType;
 PropertyInfo nguiText, nguiFinalAlpha, nguiEffect, nguiProcessed, fairyValue, fairyAlpha, fairyVisible, fairyGraphics, fairyMesh, fairyObject;
 PropertyInfo novelGenerator, novelLines, novelChars, charValue, charVerts, charVisible, charBreak;
 FieldInfo fairyDisplay, fairyMain;
 MethodInfo nguiChanged;
 bool familyTypesRead;

 static Type Element(Type list) {
  if (list == null) return null;
  if (list.IsArray) return list.GetElementType();
  var args = list.IsGenericType ? list.GetGenericArguments() : Type.EmptyTypes;
  return args.Length == 1 ? args[0] : null;
 }
 void FamilyTypes() {
  if (familyTypesRead) return; familyTypesRead = true;
  foreach (var a in AppDomain.CurrentDomain.GetAssemblies()) {
   if (nguiLabel == null) nguiLabel = a.GetType("UILabel", false);
   if (fairyInfo == null) fairyInfo = a.GetType("FairyGUI.DisplayObjectInfo", false);
   if (fairyText == null) fairyText = a.GetType("FairyGUI.TextField", false);
   if (fairyCamera == null) fairyCamera = a.GetType("FairyGUI.StageCamera", false);
   if (novelType == null) novelType = a.GetType("Utage.UguiNovelText", false);
  }
  if (nguiLabel != null) {
   nguiText = nguiLabel.GetProperty("text"); nguiFinalAlpha = nguiLabel.GetProperty("finalAlpha");
   nguiEffect = nguiLabel.GetProperty("effectStyle"); nguiProcessed = nguiLabel.GetProperty("processedText");
   nguiChanged = nguiLabel.GetMethod("MarkAsChanged", Type.EmptyTypes);
  }
  if (fairyInfo != null) fairyDisplay = fairyInfo.GetField("displayObject", Any);
  if (fairyText != null) {
   fairyValue = fairyText.GetProperty("text"); fairyAlpha = fairyText.GetProperty("alpha"); fairyVisible = fairyText.GetProperty("visible");
   fairyGraphics = fairyText.GetProperty("graphics"); fairyObject = fairyText.GetProperty("gameObject");
   fairyMesh = fairyGraphics == null ? null : fairyGraphics.PropertyType.GetProperty("mesh");
  }
  if (fairyCamera != null) fairyMain = fairyCamera.GetField("main", BindingFlags.Static | BindingFlags.Public);
  if (novelType != null) {
   novelGenerator = novelType.GetProperty("TextGenerator");
   novelLines = novelGenerator == null ? null : novelGenerator.PropertyType.GetProperty("LineDataList");
   var lineType = Element(novelLines == null ? null : novelLines.PropertyType);
   novelChars = lineType == null ? null : lineType.GetProperty("Characters");
   var charType = Element(novelChars == null ? null : novelChars.PropertyType);
   if (charType != null) { charValue = charType.GetProperty("Char"); charVerts = charType.GetProperty("Verts"); charVisible = charType.GetProperty("IsVisible"); charBreak = charType.GetProperty("IsBr"); }
  }
  logInfo("component families: ngui=" + (nguiChanged != null) + " fairygui=" + (fairyMesh != null && fairyDisplay != null) + " utage=" + (charVerts != null));
 }

 // ---- Harmony (BepInEx's HarmonyX), reached by name: the bootstrap build for Unity 5.2 carries no Harmony ----------------
 Type harmonyType, harmonyMethod; object harmony; bool nguiPatched, imguiPatched;
 bool Patch(MethodBase original, string prefix, string postfix) {
  if (harmonyType == null) foreach (var a in AppDomain.CurrentDomain.GetAssemblies()) {
   if (harmonyType == null) harmonyType = a.GetType("HarmonyLib.Harmony", false);
   if (harmonyMethod == null) harmonyMethod = a.GetType("HarmonyLib.HarmonyMethod", false);
  }
  if (harmonyType == null || harmonyMethod == null || original == null) return false;
  if (harmony == null) harmony = Activator.CreateInstance(harmonyType, new object[] { "com.megulit.unitytext.families" });
  MethodInfo patch = null;
  foreach (var m in harmonyType.GetMethods()) {
   var p = m.GetParameters();
   if (m.Name == "Patch" && p.Length >= 3 && p[0].ParameterType == typeof(MethodBase) && p[1].ParameterType == harmonyMethod) { patch = m; break; }
  }
  var args = new object[patch.GetParameters().Length];
  args[0] = original;
  if (prefix != null) args[1] = Activator.CreateInstance(harmonyMethod, new object[] { typeof(UnityTextCore).GetMethod(prefix, BindingFlags.Static | BindingFlags.NonPublic) });
  if (postfix != null) args[2] = Activator.CreateInstance(harmonyMethod, new object[] { typeof(UnityTextCore).GetMethod(postfix, BindingFlags.Static | BindingFlags.NonPublic) });
  patch.Invoke(harmony, args);
  return true;
 }
 void FamilyPatches() {
  if (Family("ngui") && !nguiPatched && nguiLabel != null) {
   nguiPatched = true;
   bool ok = Patch(nguiLabel.GetMethod("OnFill", BindingFlags.Instance | BindingFlags.Public), null, "NguiFilled");
   Send("ToMe_UNITY status ngui " + (ok ? "on" : "unavailable"));
  }
  if (Family("imgui") && !imguiPatched) {
   imguiPatched = true;
   bool ok = Patch(typeof(GUI).GetMethod("Label", BindingFlags.Public | BindingFlags.Static, null, new[] { typeof(Rect), typeof(GUIContent), typeof(GUIStyle) }, null), "ImguiLabel", null);
   Send("ToMe_UNITY status imgui " + (ok ? "on" : "unavailable"));
  }
 }
 void Unpatch() {
  if (harmony != null) harmonyType.GetMethod("UnpatchSelf", Type.EmptyTypes).Invoke(harmony, null);
  harmony = null; nguiPatched = imguiPatched = false;
 }

 // ---- the dialogue among NGUI / FairyGUI (only while no TextMeshPro or uGUI component holds it) ----------------
 sealed class Candidate { internal string family, text; internal object target; internal GameObject owner; }
 object extra; string extraFamily = ""; GameObject extraOwner;
 float extraGame = 1f; bool extraHeld;
 // The plugin's own "hidden": an alpha no game sets and no screen shows (8-bit 0). Any other value read while held, 0 included
 // (the game faded the line out), is the game's newest value, and that is what it gets back.
 internal const float Veil = 1f / 65536f;

 // what the player sees of it when MeguLit lets go: the held object answers with the game's own value
 float FamilyValue(string family, object target) {
  if (target == extra && extraHeld && family != "ngui") return extraGame;
  return RawValue(family, target);
 }
 float RawValue(string family, object target) {
  switch (family) {
   case "ngui": return (float)nguiFinalAlpha.GetValue(target, null);
   default: return (float)fairyAlpha.GetValue(target, null);
  }
 }
 void SetValue(string family, object target, float value) {
  fairyAlpha.SetValue(target, value, null);
 }

 List<Candidate> FamilyCandidates() {
  var list = new List<Candidate>();
  if (Family("ngui") && nguiChanged != null)
   foreach (var o in UnityEngine.Object.FindObjectsOfType(nguiLabel)) {
    var c = o as Component;
    if (Shown(c) && (ReferenceEquals(c, extra) || FamilyValue("ngui", c) > 0.02f)) list.Add(new Candidate { family = "ngui", target = c, owner = c.gameObject, text = (string)nguiText.GetValue(c, null) });
   }
  if (Family("fairygui") && fairyDisplay != null && fairyMesh != null)
   foreach (var o in UnityEngine.Object.FindObjectsOfType(fairyInfo)) {
    var info = o as Component;
    if (!info.gameObject.activeInHierarchy) continue;
    var shown = fairyDisplay.GetValue(info);
    if (shown == null || !fairyText.IsInstanceOfType(shown) || !(bool)fairyVisible.GetValue(shown, null) || FamilyValue("fairygui", shown) <= 0.02f) continue;
    list.Add(new Candidate { family = "fairygui", target = shown, owner = fairyObject.GetValue(shown, null) as GameObject, text = (string)fairyValue.GetValue(shown, null) });
   }
  return list;
 }

 // Scan: the hook's line, when no TextMeshPro / uGUI component shows it, in the family component that shows it (the shortest
 // such text: the line itself rather than a page or a log that also holds it). Without the hook's line nothing is taken.
 void FamilyScan(string want) {
  if (families.Length == 0) { FamilyDrop(); return; }
  FamilyTypes(); FamilyPatches();
  Candidate pick = null; int length = 0;
  if (current == null && want.Length >= 2)
   foreach (var c in FamilyCandidates()) {
    string t = Norm(c.family == "ngui" ? NguiCodes.Replace(c.text ?? "", "") : c.text);
    if (t.Length == 0 || !(want.StartsWith(t) && t.Length >= Math.Min(4, want.Length) || t.Contains(want))) continue;
    if (pick == null || t.Length < length) { pick = c; length = t.Length; }
   }
  object target = pick == null ? null : pick.target;
  if (target == extra) return;
  FamilyDrop();
  if (pick == null) return;
  extra = target; extraFamily = pick.family; extraOwner = pick.owner;
  if (extraFamily == "ngui") NguiRefill();
 }
 void FamilyDrop() {
  if (extra == null) return;
  FamilyRelease();
  extra = null; extraFamily = ""; extraOwner = null; nguiQuads = null;
  ClearPublished();
 }
 void FamilyHold() {
  if (extraFamily == "ngui") { if (!extraHeld) { extraHeld = true; NguiRefill(); } return; }
  float now = RawValue(extraFamily, extra);
  // the first hold, or the game set its value again while held (a fade, a colour per line, a fade-out to 0): its newest value
  if (!extraHeld || now != Veil) extraGame = now;
  extraHeld = true;
  if (now != Veil) SetValue(extraFamily, extra, Veil);
 }
 void FamilyRelease() {
  if (!extraHeld) return;
  extraHeld = false;
  if (extraOwner == null) return; // destroyed with its object: nothing to give back
  if (extraFamily == "ngui") NguiRefill();
  else if (RawValue(extraFamily, extra) == Veil) SetValue(extraFamily, extra, extraGame);
 }
 bool FamilyHidden() {
  if (!extraHeld) return false;
  return extraFamily == "ngui" ? nguiFillHidden : RawValue(extraFamily, extra) == Veil;
 }

 // LateUpdate: true while a family owns the dialogue (the TextMeshPro / uGUI path then leaves the published line alone)
 bool FamilyFrame(bool want) {
  if (current != null) return false;
  if (extra != null) {
   if (extraOwner == null || !extraOwner.activeInHierarchy) { FamilyDrop(); return false; }
   if (want) FamilyHold(); else FamilyRelease();
   return true;
  }
  return imguiOwns;
 }

 // EndOfFrame, while no TextMeshPro / uGUI component is the dialogue
 void FamilyReport() {
  if (extra != null) { Publish(FamilyGlyphs(), 0f, null, FamilyHidden()); return; }
  if (imguiSeen != null) { Publish(imguiSeen, 0f, null, imguiBlanked); imguiOwns = true; }
  else if (imguiOwns) { imguiOwns = false; ClearPublished(); }
  imguiSeen = null; imguiBlanked = false;
  // the next frame hides only this frame's pick among the calls that showed the line
  imguiChosen = imguiBest; imguiChosenText = imguiBestText; imguiBest = -1; imguiBestText = null; imguiCalls = 0;
 }

 static Camera LayerCamera(int layer) {
  Camera best = null;
  foreach (var cam in Camera.allCameras)
   if (cam.enabled && (cam.cullingMask & (1 << layer)) != 0 && (best == null || cam.depth > best.depth)) best = cam;
  return best ?? Camera.main;
 }
 // one quad (four local vertices) to a screen box: x, top, width, height
 static float[] QuadBox(Camera cam, Transform tr, IList<Vector3> v, int at) {
  float x0 = float.PositiveInfinity, y0 = x0, x1 = float.NegativeInfinity, y1 = x1;
  for (int i = at; i < at + 4; i++) {
   Vector3 p = cam.WorldToScreenPoint(tr.TransformPoint(v[i]));
   x0 = Math.Min(x0, p.x); x1 = Math.Max(x1, p.x); y0 = Math.Min(y0, Screen.height - p.y); y1 = Math.Max(y1, Screen.height - p.y);
  }
  return new[] { x0, y0, x1 - x0, y1 - y0 };
 }
 static readonly Regex NguiCodes = new Regex(@"\[(?:[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8}|-|/?[bisuBISU]|/?sub|/?sup|/?url(?:=[^\]]*)?|/?c)\]");
 // The characters behind the last n quads: a mesh holds a quad per drawn character, effect copies (shadow, outline) before the
 // characters themselves; which characters got a quad (blanks, line breaks) is the sequence whose length divides the count
 static List<KeyValuePair<char, float[]>> Glyphs(string plain, IList<Vector3> verts, Camera cam, Transform tr) {
  var all = new List<KeyValuePair<char, float[]>>();
  int quads = verts == null ? 0 : verts.Count / 4;
  if (quads == 0 || cam == null) return all;
  string s = null;
  foreach (var cand in new[] { Keep(plain, false), Keep(plain, true), plain })
   if (cand.Length > 0 && quads % cand.Length == 0 && quads / cand.Length <= 9) { s = cand; break; }
  if (s == null) return all;
  for (int i = 0, at = (quads - s.Length) * 4; i < s.Length; i++, at += 4) {
   if (char.IsWhiteSpace(s[i]) || s[i] == '　') continue;
   var box = QuadBox(cam, tr, verts, at);
   if (box[2] > 0 && box[3] > 0) all.Add(new KeyValuePair<char, float[]>(s[i], box));
  }
  return all;
 }
 List<KeyValuePair<char, float[]>> FamilyGlyphs() {
  switch (extraFamily) {
   case "ngui": {
    var label = (Component)extra;
    string text = NguiCodes.Replace((string)nguiProcessed.GetValue(label, null) ?? "", "");
    return Glyphs(text, nguiQuads, LayerCamera(label.gameObject.layer), label.transform);
   }
   default: {
    var graphics = fairyGraphics.GetValue(extra, null);
    var mesh = graphics == null ? null : fairyMesh.GetValue(graphics, null) as Mesh;
    var cam = fairyMain == null ? null : fairyMain.GetValue(null) as Camera;
    return Glyphs((string)fairyValue.GetValue(extra, null) ?? "", mesh == null ? null : mesh.vertices, cam ?? LayerCamera(extraOwner.layer), extraOwner.transform);
   }
  }
 }

 // ---- NGUI: a widget at alpha 0 drops its geometry, so the label is hidden in its own fill instead. UILabel.OnFill's
 // postfix keeps the quads' places and, while held, makes the colours it just filled transparent; MarkAsChanged makes NGUI
 // fill it again, which is also how the game's own colours come back ---------------------------------------------------
 List<Vector3> nguiQuads; bool nguiFillHidden;
 void NguiRefill() { nguiChanged.Invoke(extra, null); }
 static void NguiFilled(object __instance, object verts, object cols) {
  var core = self;
  if (core != null && ReferenceEquals(__instance, core.extra)) core.NguiFill(verts, cols);
 }
 void NguiFill(object verts, object cols) {
  var places = new List<Vector3>();
  foreach (var v in Items(verts)) places.Add((Vector3)v);
  nguiQuads = places;
  nguiFillHidden = extraHeld;
  if (!extraHeld) return;
  // List<Color> (NGUI 3.11 and later) or BetterList<Color32> (earlier)
  var list = cols as IList;
  if (list != null) { for (int i = 0; i < list.Count; i++) list[i] = Clear(list[i]); return; }
  var buffer = cols.GetType().GetField("buffer").GetValue(cols) as Array;
  int size = (int)cols.GetType().GetField("size").GetValue(cols);
  for (int i = 0; i < size; i++) buffer.SetValue(Clear(buffer.GetValue(i)), i);
 }
 static object Clear(object colour) {
  if (colour is Color32) { var c = (Color32)colour; c.a = 0; return c; }
  var d = (Color)colour; d.a = 0; return d;
 }
 static IEnumerable Items(object list) {
  var plain = list as IList;
  if (plain != null) { foreach (var v in plain) yield return v; yield break; }
  var buffer = list.GetType().GetField("buffer").GetValue(list) as Array;
  int size = (int)list.GetType().GetField("size").GetValue(list);
  for (int i = 0; i < size; i++) yield return buffer.GetValue(i);
 }

 // ---- IMGUI: GUI.Label(Rect, GUIContent, GUIStyle), which GUI.Label(Rect, string) and GUILayout.Label end in. Of a frame's
 // repaint calls that show the hook's line (no other dialogue component showing it), the shortest is the line itself (a log
 // that also holds it is longer); the next frame draws that one call, and only it, with empty content while MeguLit hides
 // and reports its glyph boxes from the style's own cursor positions. Layout and input events keep the content (a layout
 // stays as the game made it); the game's GUIContent is never touched, the next call draws it again ---------------------
 static readonly GUIContent Empty = new GUIContent("");
 List<KeyValuePair<char, float[]>> imguiSeen; bool imguiBlanked, imguiOwns;
 int imguiCalls, imguiBest = -1, imguiChosen = -1; string imguiBestText, imguiChosenText;
 static void ImguiLabel(Rect position, ref GUIContent content, GUIStyle style) {
  var core = self;
  if (core != null && content != null && style != null) core.ImguiCall(position, ref content, style);
 }
 void ImguiCall(Rect position, ref GUIContent content, GUIStyle style) {
  if (current != null || extra != null || !connected || !Family("imgui")) return;
  string want = Norm(wanted), t = Norm(content.text);
  if (want.Length < 2 || t.Length == 0 || !(want.StartsWith(t) && t.Length >= Math.Min(4, want.Length) || t.Contains(want))) return;
  if (Event.current == null || Event.current.type != EventType.Repaint) return;
  int at = imguiCalls++;
  if (imguiBest < 0 || t.Length < imguiBestText.Length) { imguiBest = at; imguiBestText = t; }
  if (at != imguiChosen || t != imguiChosenText) return;
  imguiSeen = ImguiGlyphs(position, content, style);
  if (!hideAsked) return;
  content = Empty;
  imguiBlanked = true;
 }
 static List<KeyValuePair<char, float[]>> ImguiGlyphs(Rect position, GUIContent content, GUIStyle style) {
  var all = new List<KeyValuePair<char, float[]>>();
  string text = content.text; float line = style.lineHeight; bool tag = false;
  for (int i = 0; i < text.Length; i++) {
   char c = text[i];
   if (style.richText && (tag || c == '<')) { tag = c != '>'; continue; }
   if (char.IsWhiteSpace(c) || c == '　') continue;
   Vector2 a = style.GetCursorPixelPosition(position, content, i), b = style.GetCursorPixelPosition(position, content, i + 1);
   float width = Math.Abs(b.y - a.y) < 0.5f && b.x > a.x ? b.x - a.x : line; // the last character of a wrapped row: one em
   Vector2 p = GUIUtility.GUIToScreenPoint(a), q = GUIUtility.GUIToScreenPoint(new Vector2(a.x + width, a.y + line));
   all.Add(new KeyValuePair<char, float[]>(c, new[] { Math.Min(p.x, q.x), Math.Min(p.y, q.y), Math.Abs(q.x - p.x), Math.Abs(q.y - p.y) }));
  }
  return all;
 }

 // ---- Utage: UguiNovelText lays its glyphs out itself (UguiNovelTextGenerator), so the uGUI TextGenerator's layout is not what
 // is drawn. Each shown character's four vertices, local to the component, come from the generator's lines; ruby stays out (each
 // line keeps it in RubyCharacters) and a character the typewriter has not reached is not visible yet --------------------------
 bool NovelGlyphs(Component c, Action<char, Vector3, Vector3> add) {
  if (!Family("utage")) return false;
  FamilyTypes();
  if (charVerts == null || charValue == null || charVisible == null || charBreak == null || !novelType.IsInstanceOfType(c)) return false;
  var generator = novelGenerator.GetValue(c, null);
  var lines = generator == null ? null : novelLines.GetValue(generator, null) as IList;
  if (lines == null) return false;
  foreach (var row in lines) {
   var chars = novelChars.GetValue(row, null) as IList;
   if (chars == null) continue;
   foreach (var ch in chars) {
    if (!(bool)charVisible.GetValue(ch, null) || (bool)charBreak.GetValue(ch, null)) continue;
    var verts = charVerts.GetValue(ch, null) as UIVertex[];
    if (verts == null || verts.Length < 4) continue;
    Vector3 lo = verts[0].position, hi = verts[0].position;
    for (int i = 1; i < 4; i++) { lo = Vector3.Min(lo, verts[i].position); hi = Vector3.Max(hi, verts[i].position); }
    add((char)charValue.GetValue(ch, null), lo, hi);
   }
  }
  return true;
 }
}
