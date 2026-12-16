// SPDX-License-Identifier: GPL-3.0-or-later
// Stand-ins for the Unity scene only (UnityEngine, NGUI, FairyGUI, Utage, by the names the plugin looks for). The test compiles
// the plugin's actual native/unitytext/MeguLitUnityText.Families.cs with this file and the plugin's own Norm / Keep / Shown,
// runs it frame by frame the way MeguLitUnityText.cs does (Scan -> LateUpdate -> NGUI fill / OnGUI -> EndOfFrame) and prints
// what the player would see: each component's alpha or colours, each IMGUI call's content, and the published glyph boxes.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text;
using UnityEngine;

namespace UnityEngine {
 public class Object {
  internal bool destroyed;
  internal static readonly List<Object> All = new List<Object>();
  public Object() { All.Add(this); }
  // Unity's own null: a destroyed object compares equal to null
  public static bool operator ==(Object a, Object b) {
   bool an = (object)a == null || a.destroyed, bn = (object)b == null || b.destroyed;
   return an || bn ? an && bn : ReferenceEquals(a, b);
  }
  public static bool operator !=(Object a, Object b) { return !(a == b); }
  public override bool Equals(object o) { return ReferenceEquals(this, o); }
  public override int GetHashCode() { return 0; }
  public static Object[] FindObjectsOfType(Type t) { return All.Where(o => !o.destroyed && t.IsInstanceOfType(o)).ToArray(); }
  public static T[] FindObjectsOfType<T>() where T : Object { return All.Where(o => !o.destroyed).OfType<T>().ToArray(); }
 }
 public class Transform { public Vector3 TransformPoint(Vector3 p) { return p; } }
 public class GameObject : Object { public bool activeInHierarchy = true; public int layer; public Transform transform = new Transform(); }
 public class Component : Object { public GameObject gameObject; public Transform transform { get { return gameObject.transform; } } }
 public class Behaviour : Component { public bool enabled = true; }
 public struct Vector3 {
  public float x, y, z;
  public Vector3(float x, float y, float z) { this.x = x; this.y = y; this.z = z; }
  public static Vector3 Min(Vector3 a, Vector3 b) { return new Vector3(Math.Min(a.x, b.x), Math.Min(a.y, b.y), Math.Min(a.z, b.z)); }
  public static Vector3 Max(Vector3 a, Vector3 b) { return new Vector3(Math.Max(a.x, b.x), Math.Max(a.y, b.y), Math.Max(a.z, b.z)); }
 }
 public struct Vector2 { public float x, y; public Vector2(float x, float y) { this.x = x; this.y = y; } }
 public struct Rect { public float x, y, width, height; public Rect(float x, float y, float w, float h) { this.x = x; this.y = y; width = w; height = h; } }
 public struct Color { public float r, g, b, a; public Color(float r, float g, float b, float a) { this.r = r; this.g = g; this.b = b; this.a = a; } }
 public struct Color32 { public byte r, g, b, a; public Color32(byte r, byte g, byte b, byte a) { this.r = r; this.g = g; this.b = b; this.a = a; } }
 public struct UIVertex { public Vector3 position; }
 public class Mesh { public Vector3[] vertices; }
 public static class Screen { public static int width = 1280, height = 720; }
 public class Camera : Object {
  public bool enabled = true; public int cullingMask = -1; public float depth;
  public static Camera main; public static Camera[] allCameras = new Camera[0];
  public Vector3 WorldToScreenPoint(Vector3 p) { return new Vector3(p.x, Screen.height - p.y, 0); } // world y down = screen top
 }
 public class GUIContent { public string text; public GUIContent(string text) { this.text = text; } }
 public class GUIStyle {
  public float lineHeight = 20; public bool richText;
  public Vector2 GetCursorPixelPosition(Rect position, GUIContent content, int cursor) { return new Vector2(position.x + 10 * cursor, position.y); }
 }
 public static class GUI { public static void Label(Rect position, GUIContent content, GUIStyle style) { } }
 public static class GUIUtility { public static Vector2 GUIToScreenPoint(Vector2 p) { return p; } }
 public enum EventType { Layout, Repaint }
 public class Event { public EventType type; public static Event current; }
}

// NGUI: a label fills its quads (effect copies first, then one per drawn character); the plugin's Harmony postfix is called here
public class UILabel : Behaviour {
 public string text { get; set; } public float finalAlpha { get; set; } public int effectStyle { get; set; } public bool dirty = true;
 public UILabel() { finalAlpha = 1f; }
 public string processedText { get { return text; } }
 public void MarkAsChanged() { dirty = true; }
 public List<Color> colours = new List<Color>();
 public List<Vector3> Fill(int copies) {
  dirty = false;
  string drawn = System.Text.RegularExpressions.Regex.Replace(text, @"\[(?:[0-9A-Fa-f]{6}|-)\]", "");
  var verts = new List<Vector3>(); colours = new List<Color>();
  for (int c = 0; c < copies; c++) for (int i = 0; i < drawn.Length; i++) Quad(verts, 100 + 20 * i + c, 600, 20, 30);
  for (int i = 0; i < verts.Count; i++) colours.Add(new Color(1, 1, 1, finalAlpha));
  UnityTextCore.NguiPostfix(this, verts, colours);
  return verts;
 }
 internal static void Quad(List<Vector3> v, float x, float y, float w, float h) { v.Add(new Vector3(x, y, 0)); v.Add(new Vector3(x + w, y, 0)); v.Add(new Vector3(x + w, y + h, 0)); v.Add(new Vector3(x, y + h, 0)); }
}

namespace FairyGUI {
 public class NGraphics { public Mesh mesh { get; set; } }
 public class TextField {
  public string text { get; set; } public float alpha { get; set; } public bool visible { get; set; }
  public NGraphics graphics { get; set; } public GameObject gameObject { get; set; }
 }
 public class DisplayObjectInfo : Component { public TextField displayObject; }
 public class StageCamera { public static Camera main; }
}

namespace Utage {
 public class UguiNovelTextCharacter { public char Char { get; set; } public UIVertex[] Verts { get; set; } public bool IsVisible { get; set; } public bool IsBr { get; set; } }
 public class UguiNovelTextLine { public List<UguiNovelTextCharacter> Characters { get; set; } }
 public class UguiNovelTextGenerator { public List<UguiNovelTextLine> LineDataList { get; set; } }
 public class UguiNovelText : Component { public UguiNovelTextGenerator TextGenerator { get; set; } }
}

// What MeguLitUnityText.cs gives the family code; Norm, Keep and Shown are the plugin's own (the test copies them in)
internal sealed partial class UnityTextCore {
 Component current;
 volatile string wanted = "";
 volatile bool hideAsked, connected = true;
 readonly Action<string> logInfo = s => { }, logWarning = s => { };
 internal List<KeyValuePair<char, float[]>> published; internal bool publishedHidden; internal readonly List<string> sent = new List<string>();
 void Send(string line) { sent.Add(line); }
 void ClearPublished() { published = null; publishedHidden = false; }
 void Publish(List<KeyValuePair<char, float[]>> all, float tmpEm, Component boxOwner, bool familyHidden) {
  if (all.Count == 0) { ClearPublished(); return; }
  published = all; publishedHidden = familyHidden;
 }
 //KEEP_NORM_SHOWN//
 internal static void NguiPostfix(object label, object verts, object cols) { NguiFilled(label, verts, cols); }
 internal void Command(string line) { FamiliesCommand(line); self = this; }
 internal void Want(string line, bool hide) { wanted = line; hideAsked = hide; }
 // MeguLitUnityText.cs: Scan (no TextMeshPro / uGUI dialogue here) -> LateUpdate; NGUI fills and OnGUI run after it; EndOfFrame
 internal void BeforeRender() { FamilyScan(Norm(wanted)); FamilyFrame(hideAsked && connected); }
 internal void EndOfFrame() { if (connected) FamilyReport(); }
 internal static void Label(Rect at, ref GUIContent content, GUIStyle style) { ImguiLabel(at, ref content, style); }
 internal bool Glyphs(Component c, List<string> into) {
  return NovelGlyphs(c, (ch, lo, hi) => into.Add(ch + "@" + lo.x + "," + lo.y + "-" + hi.x + "," + hi.y));
 }
}

static class Replay {
 static readonly StringBuilder Out = new StringBuilder();
 static void Say(string key, object value) { Out.Append(key).Append('=').Append(Convert.ToString(value, CultureInfo.InvariantCulture)).Append('\n'); }
 static string Boxes(UnityTextCore core) {
  if (core.published == null) return "none";
  return string.Join(" ", core.published.Select(g => g.Key + ":" + string.Join(",", g.Value.Select(v => Math.Round(v).ToString(CultureInfo.InvariantCulture)))).ToArray())
   + (core.publishedHidden ? " hidden" : " shown");
 }
 const string Line = "これは赤い文字です";

 static void Main(string[] args) {
  var cam = new Camera(); Camera.main = cam; Camera.allCameras = new[] { cam };
  string which = args.Length > 0 ? args[0] : "";

  if (which == "default") {
   // no components= on the DRAW line: an NGUI label and a FairyGUI field that show the line stay untouched
   var core = new UnityTextCore(); core.Command("DRAW roles=0 embed=0 zh=1");
   var go = new GameObject(); var label = new UILabel { gameObject = go, text = Line };
   var fgo = new GameObject(); var field = new FairyGUI.TextField { text = Line, alpha = 0.8f, visible = true, gameObject = fgo, graphics = new FairyGUI.NGraphics() };
   new FairyGUI.DisplayObjectInfo { gameObject = fgo, displayObject = field };
   core.Want(Line, true);
   for (int f = 0; f < 3; f++) { core.BeforeRender(); if (label.dirty) label.Fill(1); core.EndOfFrame(); }
   Say("default.fairyAlpha", field.alpha); Say("default.nguiAlpha", label.colours.Min(c => c.a)); Say("default.glyphs", Boxes(core)); Say("default.sent", core.sent.Count);
  }

  if (which == "fairygui") {
   var core = new UnityTextCore(); core.Command("DRAW roles=0 embed=0 zh=1 components=fairygui");
   FairyGUI.StageCamera.main = cam;
   var fgo = new GameObject();
   var verts = new List<Vector3>(); for (int i = 0; i < Line.Length; i++) UILabel.Quad(verts, 100 + 24 * i, 500, 24, 32);
   var field = new FairyGUI.TextField { text = Line, alpha = 0.8f, visible = true, gameObject = fgo, graphics = new FairyGUI.NGraphics { mesh = new Mesh { vertices = verts.ToArray() } } };
   var info = new FairyGUI.DisplayObjectInfo { gameObject = fgo, displayObject = field };
   // a log page that also holds the line is longer: not the one taken
   var lgo = new GameObject();
   var log = new FairyGUI.TextField { text = "前の行。" + Line, alpha = 1f, visible = true, gameObject = lgo, graphics = new FairyGUI.NGraphics() };
   new FairyGUI.DisplayObjectInfo { gameObject = lgo, displayObject = log };
   core.Want(Line, true);
   core.BeforeRender(); core.EndOfFrame();
   Say("fairy.hidden", field.alpha < 1f / 255); Say("fairy.logAlpha", log.alpha); Say("fairy.glyphs", Boxes(core));
   field.alpha = 0.5f; // the game fades it while held
   core.BeforeRender(); core.EndOfFrame();
   Say("fairy.rehidden", field.alpha < 1f / 255);
   core.Want(Line, false); core.BeforeRender(); core.EndOfFrame();
   Say("fairy.released", field.alpha); Say("fairy.releasedGlyphs", Boxes(core));
   core.Want(Line, true); core.BeforeRender(); core.EndOfFrame();
   field.alpha = 0f; // the game fades it out to 0 while held
   core.BeforeRender(); core.EndOfFrame();
   core.Want(Line, false); core.BeforeRender(); core.EndOfFrame();
   Say("fairy.fadedOut", field.alpha);
   field.alpha = 0.9f; core.Want(Line, true); core.BeforeRender(); core.EndOfFrame();
   fgo.destroyed = info.destroyed = true; // Unity destroys it while held
   core.Want(Line, false); core.BeforeRender(); core.EndOfFrame();
   Say("fairy.destroyedAlpha", field.alpha < 1f / 255); Say("fairy.destroyedGlyphs", Boxes(core));
  }

  if (which == "ngui") {
   var core = new UnityTextCore(); core.Command("DRAW roles=0 embed=0 zh=1 components=ngui");
   var go = new GameObject();
   var label = new UILabel { gameObject = go, text = "これは[FF0000]赤い[-]文字です" }; // BBCode in the label, not in the hook's line
   label.Fill(2); // shown before MeguLit asks
   core.Want(Line, true);
   core.BeforeRender(); if (label.dirty) label.Fill(2); core.EndOfFrame();
   Say("ngui.alpha", label.colours.Max(c => c.a)); Say("ngui.glyphs", Boxes(core));
   core.Want(Line, false); core.BeforeRender(); if (label.dirty) label.Fill(2); core.EndOfFrame();
   Say("ngui.released", label.colours.Min(c => c.a)); Say("ngui.sent", string.Join("|", core.sent.ToArray()));
  }

  if (which == "imgui") {
   var core = new UnityTextCore(); core.Command("DRAW roles=0 embed=0 zh=1 components=imgui");
   var style = new GUIStyle();
   string logText = "前の行。\n" + Line;
   core.Want(Line, true);
   for (int frame = 0; frame < 3; frame++) {
    core.BeforeRender();
    var layout = new GUIContent(Line); Event.current = new Event { type = EventType.Layout };
    UnityTextCore.Label(new Rect(100, 600, 400, 40), ref layout, style);
    Event.current = new Event { type = EventType.Repaint };
    var log = new GUIContent(logText); UnityTextCore.Label(new Rect(50, 50, 600, 300), ref log, style); // the log draws first
    var line = new GUIContent(Line); UnityTextCore.Label(new Rect(100, 600, 400, 40), ref line, style);
    core.EndOfFrame();
    Say("imgui." + frame + ".layout", layout.text); Say("imgui." + frame + ".log", log.text.Length); Say("imgui." + frame + ".line", line.text); Say("imgui." + frame + ".glyphs", Boxes(core));
   }
  }

  if (which == "utage") {
   var core = new UnityTextCore(); core.Command("DRAW roles=0 embed=0 zh=1 components=utage");
   Func<char, float, bool, bool, Utage.UguiNovelTextCharacter> ch = (c, x, shown, br) => new Utage.UguiNovelTextCharacter { Char = c, IsVisible = shown, IsBr = br,
    Verts = new[] { new UIVertex { position = new Vector3(x, 0, 0) }, new UIVertex { position = new Vector3(x + 20, 0, 0) }, new UIVertex { position = new Vector3(x + 20, 30, 0) }, new UIVertex { position = new Vector3(x, 30, 0) } } };
   var text = new Utage.UguiNovelText { gameObject = new GameObject(), TextGenerator = new Utage.UguiNovelTextGenerator { LineDataList = new List<Utage.UguiNovelTextLine> {
    new Utage.UguiNovelTextLine { Characters = new List<Utage.UguiNovelTextCharacter> { ch('こ', 0, true, false), ch('れ', 20, true, false), ch('\n', 40, true, true) } },
    new Utage.UguiNovelTextLine { Characters = new List<Utage.UguiNovelTextCharacter> { ch('は', 0, true, false), ch('赤', 20, false, false) } } } } };
   var seen = new List<string>();
   Say("utage.handled", core.Glyphs(text, seen)); Say("utage.glyphs", string.Join(" ", seen.ToArray()));
   var off = new UnityTextCore(); off.Command("DRAW roles=0 embed=0 zh=1"); var none = new List<string>();
   Say("utage.default", off.Glyphs(text, none));
  }
  var bytes = new UTF8Encoding(false).GetBytes(Out.ToString()); using (var o = Console.OpenStandardOutput()) o.Write(bytes, 0, bytes.Length);
 }
}
