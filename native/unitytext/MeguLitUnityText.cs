// SPDX-License-Identifier: GPL-3.0-or-later
// Shared Unity Mono text logic. Its lifecycle adapter supplies logging and the control directory.
// It hooks nothing: twice a second it looks at the game's live text components (TextMeshPro TMP_Text and uGUI Text,
// found by type name, so no TextMeshPro version is compiled in) and picks the dialogue one, the visible component
// whose text is the line MeguLit's text hook read (sent over the control socket as WANT), or, without one, the visible
// component with the most kana/kanji that changed last. Then, every frame:
//   - while MeguLit asks for it (HIDE 1) that one component is drawn at alpha 0 (TMP_Text.alpha / Graphic.color.a);
//     its text, layout, wrapping, typewriter and click wait stay the game's own. Its own alpha is restored the moment
//     MeguLit stops asking, the socket drops, or the dialogue moves to another component;
//   - each character's box is read from the laid-out mesh (TMP textInfo.characterInfo / TextGenerator verts), mapped
//     to screen pixels through the component's canvas camera, and reported as one ToMe_CHARS record when it changes.
// hidden=1 only when the alpha is still 0 at the end of the frame (a game that animates the colour itself wins and the
// line stays the game's). Nothing in the game's saves, PlayerPrefs or files is written. Protocol: core/text-paths.cjs.
using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Net.Sockets;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using UnityEngine;

internal sealed partial class UnityTextCore {
 // ---- control socket (127.0.0.1, port from MeguLitUnityText.port next to this DLL) ----------------------------------
 readonly object gate = new object();
 readonly Queue<string> outbox = new Queue<string>();
 volatile string wanted = "";
 volatile bool hideAsked, connected;
 Thread net;

 readonly Action<string> logInfo, logWarning;
 volatile bool stopping;
 internal UnityTextCore(Action<string> info, Action<string> warning) { logInfo = info; logWarning = warning; }

 internal bool Start(string dir) {
  int port;
  string file = Path.Combine(dir, "MeguLitUnityText.port");
  if (!File.Exists(file) || !int.TryParse(File.ReadAllText(file).Trim(), out port)) { logInfo("no MeguLit control port: idle"); return false; }
  KemcoOwner();
  self = this;
  net = new Thread(() => Net(port)) { IsBackground = true, Name = "MeguLitUnityText" };
  net.Start();
  return true;
 }

 void Send(string line) { lock (gate) { if (outbox.Count > 256) outbox.Dequeue(); outbox.Enqueue(line.Replace("\r", " ").Replace("\n", "\u001f")); } }

 void Net(int port) {
  while (!stopping) {
   try {
    using (var client = new TcpClient()) {
     client.Connect("127.0.0.1", port);
     client.NoDelay = true;
     var stream = client.GetStream();
     connected = true;
     Send("ToMe_UNITY status ok unity=" + Application.unityVersion);
     var inbuf = new StringBuilder();
     var buf = new byte[8192];
     while (!stopping) {
      while (client.Available > 0) {
       int n = stream.Read(buf, 0, buf.Length);
       if (n <= 0) throw new IOException("closed");
       inbuf.Append(Encoding.UTF8.GetString(buf, 0, n));
       string all = inbuf.ToString();
       int at;
       while ((at = all.IndexOf('\n')) >= 0) { Command(all.Substring(0, at).TrimEnd('\r')); all = all.Substring(at + 1); }
       inbuf.Length = 0; inbuf.Append(all);
      }
      string[] items = null;
      lock (gate) { if (outbox.Count > 0) { items = outbox.ToArray(); outbox.Clear(); } }
      if (items != null) { var data = Encoding.UTF8.GetBytes(string.Join("\n", items) + "\n"); stream.Write(data, 0, data.Length); }
      if (client.Client.Poll(0, SelectMode.SelectRead) && client.Available == 0) throw new IOException("closed");
      Thread.Sleep(15);
     }
    }
   } catch (Exception) {
    connected = false; hideAsked = false; WheelHold.Mode = WheelHold.Off; KemcoControl(false);
    Thread.Sleep(1000);
   }
  }
 }

 void Command(string line) {
  if (line.StartsWith("HIDE ")) hideAsked = line.EndsWith("1");
  else if (line.StartsWith("WANT ")) wanted = line.Substring(5).Replace("\u001f", "\n");
  else if (line.StartsWith("FORM ")) formRequest = line.Substring(5).Split('\t');
  else if (line.StartsWith("KEMCO ")) KemcoScope(line.Substring(6));
  else if (line.StartsWith("DRAW ")) DrawCommand(line);
  else WheelHold.Command(line);
 }

 // ---- engine-draw (docs/engine-draw-protocol.md): roles and the in-game replacement ------------------------------------
 // roles: other visible texts are reported as UI items with their screen boxes: a name plate (Utage's message window
 // nameText field, Naninovel's author name, or an object named name / speaker / author), a choice (Utage AdvUguiSelection,
 // Naninovel ChoiceHandlerButton, any *Choice* / *Selection* component above it), a button (UnityEngine.UI.Button / Toggle
 // or any *Button component above it). Never changed, never hidden: the game keeps drawing them and taking their clicks.
 volatile bool drawRoles, drawBacklog;
 int ui;
 readonly Dictionary<string, string> roleSig = new Dictionary<string, string>();

 void DrawCommand(string line) {
  drawBacklog = line.Contains(" unityBacklog=1");
  drawRoles = line.Contains("roles=1"); KemcoControl(KemcoFlag(line),KemcoFlag(line,"roles"));
  FamiliesCommand(line);
 }

 static float[] ScreenBox(Component c) {
  var rt = c.transform as RectTransform; if (rt == null) return null;
  var corners = new Vector3[4]; rt.GetWorldCorners(corners); var cam = CameraOf(c);
  Vector2 a = Screen2(cam, corners[0]), b = Screen2(cam, corners[2]);
  float x = Math.Min(a.x, b.x), w = Math.Abs(b.x - a.x), h = Math.Abs(b.y - a.y), top = Screen.height - Math.Max(a.y, b.y);
  return w > 0 && h > 0 ? new[] { x, top, w, h } : null;
 }
 static string RoleOf(Component c, string t) {
  bool button = false, name = false; Transform tr = c.transform;
  for (int d = 0; tr != null && d < 6; d++, tr = tr.parent) {
   foreach (var comp in tr.GetComponents<Component>()) {
    if (comp == null) continue; string n = comp.GetType().Name;
    if (n == "AdvUguiSelection" || n == "ChoiceHandlerButton" || n.IndexOf("Choice", StringComparison.Ordinal) >= 0 || n.IndexOf("Selection", StringComparison.Ordinal) >= 0) return "choice";
    if (n == "AuthorNamePanel" || n == "AuthorNameText") return "name";
    if (n.IndexOf("MessageWindow", StringComparison.Ordinal) >= 0) {
     foreach (var f in comp.GetType().GetFields(BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic)) {
      if (f.Name.IndexOf("name", StringComparison.OrdinalIgnoreCase) < 0) continue;
      object v = null; try { v = f.GetValue(comp); } catch { }
      var vc = v as Component; if (vc != null && vc.gameObject == c.gameObject) return "name";
     }
    }
    if (n == "Button" || n == "Toggle" || n.EndsWith("Button", StringComparison.Ordinal)) button = true;
   }
   string go = tr.gameObject.name.ToLowerInvariant();
   if (d <= 2 && t.Length <= 16 && (go.Contains("name") || go.Contains("speaker") || go.Contains("author"))) name = true;
  }
  return name ? "name" : button ? "button" : null;
 }
 void RoleScan(List<Component> list) {
  var groups = new Dictionary<string, List<KeyValuePair<string, float[]>>> { { "name", new List<KeyValuePair<string, float[]>>() }, { "choice", new List<KeyValuePair<string, float[]>>() }, { "button", new List<KeyValuePair<string, float[]>>() } };
  foreach (var c in list) {
   if (c == current) continue; string t = Norm(TextOf(c)); if (t.Length == 0 || t.Length > 40) continue;
   string role = RoleOf(c, t); if (role == null) continue; var box = ScreenBox(c); if (box == null) continue;
   groups[role].Add(new KeyValuePair<string, float[]>(t, box));
  }
  foreach (var g in groups) {
   var sig = new StringBuilder(); foreach (var it in g.Value) sig.Append(it.Key).Append('|').Append(F(it.Value[0])).Append(',').Append(F(it.Value[1])).Append(';');
   string old; roleSig.TryGetValue(g.Key, out old); string now = sig.ToString();
   if (old == now || old == null && now.Length == 0) continue; roleSig[g.Key] = now; ui++;
   string head = "ToMe_CHARS engine=unity line=" + ui + " hidden=0 sw=" + Screen.width + " sh=" + Screen.height + " vx=0 vy=0 vw=" + Screen.width + " vh=" + Screen.height + " n=0 rects= role=" + g.Key;
   if (g.Value.Count == 0) { Send(head + " id=U" + g.Key + ": box=0,0,0,0 text="); continue; }
   for (int i = 0; i < g.Value.Count; i++) { var b = g.Value[i].Value; Send(head + " id=U" + g.Key + ":" + i + " box=" + F(b[0]) + "," + F(b[1]) + "," + F(b[2]) + "," + F(b[3]) + " text=" + g.Value[i].Key); }
  }
 }


 // ---- components by type name ----------------------------------------------------------------------------------
 Type tmpType, uguiText, graphic;
 PropertyInfo uRich, tmpText, tmpAlpha, tmpInfo, tmpMargin, uText, uColor, uGen, uPpu;
 Type legacyDialogueType;
 PropertyInfo legacyDialogueText;
 Component legacyDialogue;
 MeshRenderer legacyHiddenRenderer;
 bool legacyRendererWasEnabled;
 FieldInfo ciPoint, ciIndex, infoCount, infoChars, ciChar, ciVisible, ciBL, ciTR;
 bool typesTried;

 void FindTypes() {
  if (typesTried) return; typesTried = true;
  foreach (var a in AppDomain.CurrentDomain.GetAssemblies()) {
   if (tmpType == null) tmpType = a.GetType("TMPro.TMP_Text", false);
   if (uguiText == null) uguiText = a.GetType("UnityEngine.UI.Text", false);
   if (graphic == null) graphic = a.GetType("UnityEngine.UI.Graphic", false);
   if (a.GetName().Name == "Assembly-CSharp") {
    var controller = a.GetType("Assets.Scripts.Core.TextWindow.TextController", false);
    var textArea = controller == null ? null : controller.GetField("TextArea");
    var type = a.GetType("TMPro.TextMeshPro", false);
    if (type != null && textArea != null && textArea.FieldType == type) {
     legacyDialogueType = type;
     legacyDialogueText = type.GetProperty("text");
    }
   }
  }
  if (tmpType != null) {
   tmpText = tmpType.GetProperty("text"); tmpAlpha = tmpType.GetProperty("alpha"); tmpInfo = tmpType.GetProperty("textInfo"); tmpMargin = tmpType.GetProperty("margin");
   var ti = tmpInfo != null ? tmpInfo.PropertyType : null;
   if (ti != null) { infoCount = ti.GetField("characterCount"); infoChars = ti.GetField("characterInfo"); }
   var ci = infoChars != null ? infoChars.FieldType.GetElementType() : null;
   if (ci != null) { ciChar = ci.GetField("character"); ciIndex = ci.GetField("index"); ciPoint = ci.GetField("pointSize"); ciVisible = ci.GetField("isVisible"); ciBL = ci.GetField("bottomLeft"); ciTR = ci.GetField("topRight"); }
  }
  if (uguiText != null) { uText = uguiText.GetProperty("text"); uGen = uguiText.GetProperty("cachedTextGenerator"); uRich = uguiText.GetProperty("supportRichText"); uPpu = uguiText.GetProperty("pixelsPerUnit"); }
  if (graphic != null) uColor = graphic.GetProperty("color");
  logInfo("text types: tmp=" + (tmpType != null) + " ugui=" + (uguiText != null));
 }

 // ---- the dialogue component ------------------------------------------------------------------------------------
 Component current; bool hidingCurrent, published; float nextScan; string lastKey = ""; int line; string lastText = "";
 readonly Dictionary<int, string> seen = new Dictionary<int, string>();
 readonly Dictionary<int, float> changedAt = new Dictionary<int, float>();

 static string Norm(string s) { var b = new StringBuilder(); bool tag = false; foreach (char c in s ?? "") { if (c == '<') tag = true; else if (c == '>') tag = false; else if (!tag && !char.IsWhiteSpace(c) && c != '　') b.Append(c); } return b.ToString(); }
 static int Cjk(string s) { int n = 0; foreach (char c in s) if (c >= 0x3040 && c <= 0x30ff || c >= 0x4e00 && c <= 0x9fff) n++; return n; }
 string TextOf(Component c) { try { var p = tmpType != null && tmpType.IsInstanceOfType(c) ? tmpText : uText; return p != null ? (string)p.GetValue(c, null) : ""; } catch { return ""; } }
 static bool Shown(Component c) { var b = c as Behaviour; return c != null && c.gameObject.activeInHierarchy && (b == null || b.enabled); }
 // A candidate must really be seen: not faded out by its own colour or a CanvasGroup, and on screen (a backlog or a
 // template kept active but transparent or parked outside the view is not the dialogue).
 bool Seen(Component c) {
  if (!(c is Transform) && GetAlpha(c) < 0.02f) return false;
  foreach (var g in c.GetComponentsInParent<CanvasGroup>(true)) { if (g.alpha < 0.02f) return false; if (g.ignoreParentGroups) break; }
  var rt = c.transform as RectTransform; if (rt == null) return true;
  var corners = new Vector3[4]; rt.GetWorldCorners(corners); var cam = CameraOf(c);
  Vector2 a = Screen2(cam, corners[0]), b = Screen2(cam, corners[2]);
  return Math.Max(a.x, b.x) > 0 && Math.Min(a.x, b.x) < Screen.width && Math.Max(a.y, b.y) > 0 && Math.Min(a.y, b.y) < Screen.height;
 }

 void Scan() {
  FindTypes();
  if (ScanForm()) { ClearPublished(); Restore(); current = null; FamilyDrop(); return; }
  if (legacyDialogueType != null) {
   try {
    var area = GameObject.FindGameObjectWithTag("TextArea");
    legacyDialogue = area != null ? area.GetComponent(legacyDialogueType) : null;
   } catch (UnityException) { legacyDialogue = null; }
   // TextController owns the body and supplies the Japanese separately. Do
   // not select a menu or history label as a second dialogue renderer.
   if (current != null) { ClearPublished(); Restore(); current = null; }
   if (!drawRoles) return;
  }
  var list = new List<Component>();
  foreach (var t in new[] { tmpType, uguiText }) if (t != null) foreach (var o in UnityEngine.Object.FindObjectsOfType(t)) { var c = o as Component; if (Shown(c) && Seen(c)) list.Add(c); }
  if (drawBacklog) {
   FindBacklog();
   list.RemoveAll(c => backlogLabels.Contains(c));
  } else backlogLabels.Clear();
  if (legacyDialogueType != null) { RoleScan(list); return; }
  string want = Norm(wanted);
  Component best = null; float bestAt = -1; int bestLen = 0;
  foreach (var c in list) {
   string t = Norm(TextOf(c)); int id = c.GetInstanceID(); string old;
   if (!seen.TryGetValue(id, out old) || old != t) { seen[id] = t; changedAt[id] = Time.unscaledTime; }
   if (t.Length == 0) continue;
   if (want.Length >= 2) { if (want.StartsWith(t) && t.Length >= Math.Min(4, want.Length) || t.Contains(want)) { if (best == null || t.Length < bestLen || best != null && Norm(TextOf(best)).Length > t.Length) { best = c; bestLen = t.Length; } } continue; }
   int k = Cjk(t); float at; changedAt.TryGetValue(id, out at);
   if (k >= 2 && (at > bestAt || at == bestAt && k > bestLen)) { best = c; bestAt = at; bestLen = k; }
  }
  if (best != current) { ClearPublished(); Restore(); current = best; }
  FamilyScan(want);
  if (drawRoles) try { RoleScan(list); } catch (Exception e) { logWarning("roles " + e.Message); }
 }

 // Only replace labels explicitly owned by the backlog row or its persistent text bindings.
 readonly List<Component> backlogLabels = new List<Component>();
 readonly Dictionary<CanvasRenderer,float> backlogAlpha = new Dictionary<CanvasRenderer,float>();
 Type backlogType, backlogManagerType, naninovelBacklogType;
 bool backlogTypesRead;
 string backlogSnapshot = "";

 void FindBacklog() {
  backlogLabels.Clear();
  if (!backlogTypesRead) {
   backlogTypesRead = true;
   foreach (var a in AppDomain.CurrentDomain.GetAssemblies()) {
    backlogType = backlogType ?? a.GetType("Utage.AdvUguiBacklog",false);
    naninovelBacklogType = naninovelBacklogType ?? a.GetType("Naninovel.UI.BacklogMessageUI",false);
    backlogManagerType = backlogManagerType ?? a.GetType("Utage.AdvUguiBacklogManager",false);
   }
  }
  CollectLogLabels(backlogType,new[] {"text","textMeshProLogText","characterName","textMeshProCharacterName"});
  CollectLogLabels(backlogManagerType,new[] {"fullScreenLogText"});
  if (naninovelBacklogType == null) return;
  foreach (var obj in UnityEngine.Object.FindObjectsOfType(naninovelBacklogType)) {
   var row = obj as Behaviour;
   if (row == null || !row.isActiveAndEnabled) continue;
   const BindingFlags flags = BindingFlags.Instance | BindingFlags.NonPublic | BindingFlags.Public;
   foreach (var fieldName in new[] {"onMessageChanged","onAuthorChanged"}) {
    var field = naninovelBacklogType.GetField(fieldName,flags);
    var change = field == null ? null : field.GetValue(row) as UnityEngine.Events.UnityEventBase;
    if (change == null) continue;
    int count = change.GetPersistentEventCount();
    for (int i=0; i<count && i<16; i++)
     if (change.GetPersistentMethodName(i) == "set_text") AddHistoryTarget(row,change.GetPersistentTarget(i) as Component);
   }
   var author = naninovelBacklogType.GetField("_authorLabel",flags);
   if (author != null) AddHistoryTarget(row,author.GetValue(row) as Component);
  }
 }
 void AddHistoryTarget(Component row,Component label) {
  // A listener can point outside the log, including at the current dialogue.
  if (label == null || !label.transform.IsChildOf(row.transform)) return;
  if ((tmpType != null && tmpType.IsInstanceOfType(label) || uguiText != null && uguiText.IsInstanceOfType(label))
      && !backlogLabels.Contains(label)) backlogLabels.Add(label);
 }
 void CollectLogLabels(Type type,string[] fields) {
  if (type == null) return;
  const BindingFlags flags = BindingFlags.Instance | BindingFlags.NonPublic | BindingFlags.Public;
  foreach (var owner in UnityEngine.Object.FindObjectsOfType(type)) {
   foreach (string name in fields) {
    var field = type.GetField(name,flags);
    var label = field == null ? null : field.GetValue(owner) as Component;
    if (label != null && label.GetType().FullName == "Utage.TextMeshProNovelText") {
     var inner = label.GetType().GetField("textMeshPro",flags);
     label = inner == null ? null : inner.GetValue(label) as Component;
    }
    if (label != null && (tmpType != null && tmpType.IsInstanceOfType(label) || uguiText != null && uguiText.IsInstanceOfType(label))
        && !backlogLabels.Contains(label)) backlogLabels.Add(label);
   }
  }
 }
 string BacklogRow(Component label, HashSet<CanvasRenderer> keep) {
  if (!Shown(label) || !Seen(label)) return null;
  float left=0, top=0, right=Screen.width, bottom=Screen.height;
  for (Transform t=label.transform; t!=null; t=t.parent) {
   if (t.GetComponent("Mask") != null) return null; // a stencil need not be rectangular
   var mask=t.GetComponent("RectMask2D") as Behaviour;
   if (mask==null || !mask.enabled) continue;
   var clip=ScreenBox(mask); if (clip==null) return null;
   left=Math.Max(left,clip[0]); top=Math.Max(top,clip[1]);
   right=Math.Min(right,clip[0]+clip[2]); bottom=Math.Min(bottom,clip[1]+clip[3]);
  }
  var renderers=label.GetComponentsInChildren<CanvasRenderer>(true);
  if(renderers.Length!=1 || renderers[0].gameObject!=label.gameObject) return null;
  var renderer=renderers[0];
  if(renderer.GetAlpha()<=0 && !backlogAlpha.ContainsKey(renderer)) return null;
  float em;
  var glyphs=GlyphBoxes(label,out em);
  if(glyphs.Count==0 || glyphs.Count>200) return null;
  var rects=new StringBuilder(); var text=new StringBuilder();
  foreach(var glyph in glyphs) {
   var r=glyph.Value;
   if(char.IsControl(glyph.Key)||char.IsSurrogate(glyph.Key)||r[0]<left||r[1]<top||r[0]+r[2]>right||r[1]+r[3]>bottom) return null;
   if(rects.Length>0) rects.Append(';');
   rects.Append(F(r[0])).Append(',').Append(F(r[1])).Append(',').Append(F(r[2])).Append(',').Append(F(r[3]));
   text.Append(glyph.Key);
  }
  if(text.ToString()!=Norm(TextOf(label))) return null;
  float alpha=renderer.GetAlpha();
  if(alpha>0) { backlogAlpha[renderer]=alpha; renderer.SetAlpha(0); }
  if(renderer.GetAlpha()!=0) return null;
  keep.Add(renderer);
  return "n="+glyphs.Count+" rects="+rects+" role=log id=Ulog:"+label.GetInstanceID()+" text="+text;
 }
 void BacklogFrame(bool active) {
  if(!active && backlogAlpha.Count==0 && backlogSnapshot.Length==0) return;
  var keep=new HashSet<CanvasRenderer>(); var rows=new List<string>();
  if(active) foreach(var label in backlogLabels) {
   if(rows.Count>=40) break;
   try { string row=BacklogRow(label,keep); if(row!=null) rows.Add(row); }
   catch (Exception e) { logWarning("backlog row " + e.Message); }
  }
  foreach(var r in new List<CanvasRenderer>(backlogAlpha.Keys)) if(!keep.Contains(r)) {
   if(r!=null && r.GetAlpha()==0) r.SetAlpha(backlogAlpha[r]);
   backlogAlpha.Remove(r);
  }
  string viewport=" sw="+Screen.width+" sh="+Screen.height+" vx=0 vy=0 vw="+Screen.width+" vh="+Screen.height+" ";
  string snapshot=rows.Count==0?"":viewport+string.Join("\n",rows.ToArray());
  if(snapshot==backlogSnapshot) return;
  backlogSnapshot=snapshot;
  string head="ToMe_CHARS engine=unity line="+(++ui);
  if(rows.Count==0) Send(head+" hidden=0"+viewport+"n=0 rects= role=log id=Ulog: box=0,0,0,0 text=");
  else foreach(string row in rows) Send(head+" hidden=1"+viewport+row);
 }

 // ---- hide / restore --------------------------------------------------------------------------------------------
 float GetAlpha(Component c) { try { if (tmpType != null && tmpType.IsInstanceOfType(c)) return (float)tmpAlpha.GetValue(c, null); return ((Color)uColor.GetValue(c, null)).a; } catch { return 1f; } }
 void SetAlpha(Component c, float a) { try { if (tmpType != null && tmpType.IsInstanceOfType(c)) tmpAlpha.SetValue(c, a, null); else { var col = (Color)uColor.GetValue(c, null); col.a = a; uColor.SetValue(c, col, null); } } catch { } }
 // Hidden through the CanvasRenderers (the component's and its sub-meshes'): their alpha multiplies whatever colours the
 // game animates into the mesh (live 2026-11-14, IL2CPP 魔法少女ノ魔女裁判: a typewriter rewrote vertex colours, so the
 // component's own alpha was not enough). Text without a CanvasRenderer: its Renderers off, else the component alpha.
 readonly Dictionary<int, float> saved = new Dictionary<int, float>();
 void HideSet(Component c, bool on) {
  bool any = false;
  foreach (var cr in c.GetComponentsInChildren<CanvasRenderer>(true)) {
   any = true; int k = cr.GetInstanceID(); float a;
   if (on) { if (!saved.ContainsKey(k)) saved[k] = cr.GetAlpha(); if (cr.GetAlpha() != 0f) cr.SetAlpha(0f); }
   else if (saved.TryGetValue(k, out a)) { cr.SetAlpha(a <= 0f ? 1f : a); saved.Remove(k); }
  }
  if (!any) foreach (var r in c.GetComponentsInChildren<Renderer>(true)) {
   any = true; int k = r.GetInstanceID(); float a;
   if (on) { if (!saved.ContainsKey(k)) saved[k] = r.enabled ? 1f : 0f; if (r.enabled) r.enabled = false; }
   else if (saved.TryGetValue(k, out a)) { r.enabled = a > 0f; saved.Remove(k); }
  }
  if (!any) { int k = c.GetInstanceID(); float a; if (on) { if (!saved.ContainsKey(k)) saved[k] = GetAlpha(c); SetAlpha(c, 0f); } else if (saved.TryGetValue(k, out a)) { SetAlpha(c, a <= 0f ? 1f : a); saved.Remove(k); } }
 }
 bool AllHidden(Component c) {
  bool any = false;
  foreach (var cr in c.GetComponentsInChildren<CanvasRenderer>(true)) { any = true; if (cr.GetAlpha() > 0f) return false; }
  if (any) return true;
  foreach (var r in c.GetComponentsInChildren<Renderer>(true)) { any = true; if (r.enabled) return false; }
  return any || GetAlpha(c) <= 0f;
 }
 void Restore() { if (hidingCurrent && current != null) HideSet(current, false); hidingCurrent = false; saved.Clear(); }

 // Older Unity TextMeshPro is a standalone MeshRenderer. The framework's TextArea is the
 // body, while its rendered string can be from another language slot than the hook's WANT.
 // Keep this path hide-only so the rendered slot cannot replace the Japanese hook source.
 void HideLegacyDialogue(bool hide) {
  MeshRenderer renderer = null;
  if (hide && !string.IsNullOrEmpty(wanted) && Shown(legacyDialogue) && legacyDialogueText != null) {
   try {
    var text = legacyDialogueText.GetValue(legacyDialogue, null) as string;
    if (!string.IsNullOrEmpty(text)) renderer = legacyDialogue.GetComponent<MeshRenderer>();
   } catch (TargetInvocationException) { }
  }
  if (renderer != legacyHiddenRenderer) {
   if (legacyHiddenRenderer != null) legacyHiddenRenderer.enabled = legacyRendererWasEnabled;
   legacyHiddenRenderer = renderer;
   if (renderer != null) legacyRendererWasEnabled = renderer.enabled;
   if (connected) Send("ToMe_UNITY status legacy TextArea hide=" + (renderer != null ? "1" : "0"));
  }
  if (renderer != null) renderer.enabled = false;
 }

 // An empty record retires the exact published line; clearing local state alone leaves its reader overlay on screen
 void ClearPublished() {
  PublishBox("");
  if (!published) return;
  published = false; lastKey = ""; lastText = "";
  Send("ToMe_CHARS engine=unity line=" + line + " hidden=0 sw=" + Screen.width + " sh=" + Screen.height + " vx=0 vy=0 vw=" + Screen.width + " vh=" + Screen.height + " n=0 rects= text=");
 }

 internal void LateUpdate() {
  if (Time.unscaledTime >= nextScan) { nextScan = Time.unscaledTime + 0.5f; try { Scan(); } catch (Exception e) { logWarning("scan " + e.Message); } }
  bool want = hideAsked && connected;
  BacklogFrame(want && drawBacklog);
  HideLegacyDialogue(want);
  if (FamilyFrame(want)) return;
  if (current == null || !Shown(current)) { ClearPublished(); Restore(); current = null; return; }
  if (want && !hidingCurrent) hidingCurrent = true;
  if (!want) Restore();
  if (hidingCurrent) HideSet(current, true);
 }

 internal IEnumerator EndOfFrame() {
  var wait = new WaitForEndOfFrame();
  while (true) {
   yield return wait;
   try { KemcoTick(); } catch (Exception) { kemcoPages.Reset(Screen.width,Screen.height,Send); KemcoSendSource("gone",0,""); }
   try { if (current != null && connected) Report(); else if (connected) FamilyReport(); } catch (Exception e) { logWarning("report " + e.Message); }
  }
 }

 // ---- character boxes -----------------------------------------------------------------------------------------------
 static Camera CameraOf(Component c) {
  var all = c.GetComponentsInParent<Canvas>(true);
  if (all == null || all.Length == 0) return Camera.main; // world-space TextMeshPro
  var canvas = all[all.Length - 1]; // the root canvas decides the render mode
  return canvas.renderMode == RenderMode.ScreenSpaceOverlay ? null : (canvas.worldCamera ?? Camera.main);
 }
 static Vector2 Screen2(Camera cam, Vector3 world) { return cam == null ? new Vector2(world.x, world.y) : (Vector2)cam.WorldToScreenPoint(world); }

 string lastBox = "";
 void PublishBox(string box) {
  if (box == lastBox) return;
  lastBox = box;
  Send("ToMe_UNITY tmpBox " + (box.Length == 0 ? "clear" : box));
 }

 string DialogueBox(Component c, Camera camera, float em) {
  var rt = c.transform as RectTransform;
  if (rt == null || em <= 0) return "";
  var rect = rt.rect;
  var margin = tmpMargin == null ? Vector4.zero : (Vector4)tmpMargin.GetValue(c, null);
  float l = rect.xMin + margin.x, r = rect.xMax - margin.z;
  float t = rect.yMax - margin.y, b = rect.yMin + margin.w;
  if (l >= r || b >= t) return "";
  float left = float.PositiveInfinity, top = float.PositiveInfinity, right = float.NegativeInfinity, bottom = float.NegativeInfinity;
  foreach (var point in new[] { new Vector2(l,t), new Vector2(r,t), new Vector2(l,b), new Vector2(r,b) }) {
   Vector2 p = Screen2(camera, rt.TransformPoint(point));
   left = Math.Min(left,p.x); right = Math.Max(right,p.x);
   top = Math.Min(top,Screen.height-p.y); bottom = Math.Max(bottom,Screen.height-p.y);
  }
  float size = Vector2.Distance(Screen2(camera,rt.TransformPoint(new Vector3(l,t,0))),
                                Screen2(camera,rt.TransformPoint(new Vector3(l,t-em,0))));
  return line+" "+Screen.width+" "+Screen.height+" "+F(left)+" "+F(top)+" "+F(right)+" "+F(bottom)+" "+F(size);
 }

 List<KeyValuePair<char, float[]>> GlyphBoxes(Component component, out float tmpEm) {
  tmpEm = 0;
  var all = new List<KeyValuePair<char, float[]>>();
  var cam = CameraOf(component); var tr = component.transform; float sh = Screen.height;
  Action<char, Vector3, Vector3> add = (ch, bl, trc) => {
   Vector2 a = Screen2(cam, tr.TransformPoint(bl)), b = Screen2(cam, tr.TransformPoint(trc));
   float x = Math.Min(a.x, b.x), top = sh - Math.Max(a.y, b.y), w = Math.Abs(b.x - a.x), h = Math.Abs(b.y - a.y);
   if (w <= 0 || h <= 0 || char.IsWhiteSpace(ch) || ch == '　') return;
   all.Add(new KeyValuePair<char, float[]>(ch, new[] { x, top, w, h }));
  };
  if (tmpType != null && tmpType.IsInstanceOfType(component)) {
   object info = tmpInfo.GetValue(component, null); int n = (int)infoCount.GetValue(info); var arr = (Array)infoChars.GetValue(info);
   // ruby: characters set in a clearly smaller point size than the line's body are left out
   var sizes = new List<float>(); if (ciPoint != null) for (int i = 0; i < n && i < arr.Length; i++) { object e = arr.GetValue(i); if ((bool)ciVisible.GetValue(e)) sizes.Add(Convert.ToSingle(ciPoint.GetValue(e))); }
   sizes.Sort(); float body = sizes.Count > 0 ? sizes[sizes.Count / 2] : 0f; tmpEm = body;
   for (int i = 0; i < n && i < arr.Length; i++) {
    object ci = arr.GetValue(i);
    if (!(bool)ciVisible.GetValue(ci)) continue;
    if (body > 0 && Convert.ToSingle(ciPoint.GetValue(ci)) < body * 0.75f) continue;
    add((char)ciChar.GetValue(ci), (Vector3)ciBL.GetValue(ci), (Vector3)ciTR.GetValue(ci));
   }
  } else if (NovelGlyphs(component, add)) {
  } else if (uGen != null) {
   var gen = (TextGenerator)uGen.GetValue(component, null); float ppu = uPpu != null ? (float)uPpu.GetValue(component, null) : 1f; if (ppu <= 0) ppu = 1f;
   // Which characters got a quad differs by Unity version: rich-text tags (empty quads before 2019, none after),
   // spaces and line breaks (none since 2019.1). The sequence whose length matches the quad count is the one drawn.
   string raw = TextOf(component) ?? ""; int quads = gen.verts.Count / 4; var verts = gen.verts;
   bool rich = uRich == null || (bool)uRich.GetValue(component, null);
   string plain = rich ? System.Text.RegularExpressions.Regex.Replace(raw, "</?(b|i|size|color|material|quad)(=[^>]*)?>", "") : raw;
   string s = null;
   foreach (var cand in new[] { Keep(plain, false), Keep(plain, true), plain, Keep(raw, false), Keep(raw, true), raw }) if (cand.Length == quads) { s = cand; break; }
   if (s == null) s = Keep(plain, false);
   for (int i = 0, ci = 0; i + 3 < verts.Count && ci < s.Length; i += 4, ci++) {
    Vector3 p0 = verts[i].position / ppu, p2 = verts[i + 2].position / ppu;
    add(s[ci], new Vector3(Math.Min(p0.x, p2.x), Math.Min(p0.y, p2.y), 0), new Vector3(Math.Max(p0.x, p2.x), Math.Max(p0.y, p2.y), 0));
   }
  }
  return all;
 }

 void Report() {
  float tmpEm;
  var all = GlyphBoxes(current, out tmpEm);
  Publish(all, tmpEm, current);
 }
 // boxOwner: the TextMeshPro component whose text box goes with the line (null for a component family's line)
 void Publish(List<KeyValuePair<char, float[]>> all, float tmpEm, Component boxOwner, bool familyHidden = false) {
  if (all.Count == 0) { ClearPublished(); return; }
  // Quads far smaller than the line's glyphs in both directions are not readable characters (markup some games leave as near-empty
  // glyphs, underline / cursor quads): left out, so the record holds what a reader sees.
  var hs = new List<float>(); foreach (var e in all) hs.Add(e.Value[3]); hs.Sort(); float median = hs[hs.Count / 2];
  var rects = new List<float[]>(); var text = new StringBuilder(); float prevTop = float.NaN;
  foreach (var e in all) {
   var r = e.Value; if (r[3] < median * 0.15f && r[2] < median * 0.15f) continue; // both sides tiny: a long dash (一 ー) is flat but wide
   float mid = r[1] + r[3] / 2; // row change by glyph centre: kana and punctuation sit lower than kanji
   if (!float.IsNaN(prevTop) && Math.Abs(mid - prevTop) > median * 0.9f) text.Append('\n');
   prevTop = mid; text.Append(e.Key); rects.Add(r);
  }
  if (rects.Count == 0) { ClearPublished(); return; }
  string flat = text.ToString().Replace("\n", "");
  if (!(lastText.Length > 0 && (flat.StartsWith(lastText) || lastText.StartsWith(flat)))) line++;
  string target = Norm(wanted), visible = Norm(flat);
  bool dialogue = target.Length > 0 && visible.Length > 0 && (target.StartsWith(visible) || visible == target);
  PublishBox(dialogue && tmpEm > 0 && boxOwner != null ? DialogueBox(boxOwner,CameraOf(boxOwner),tmpEm) : "");
  bool hidden = boxOwner != null ? hidingCurrent && AllHidden(boxOwner) : familyHidden;
  var sb = new StringBuilder();
  foreach (var r in rects) { if (sb.Length > 0) sb.Append(';'); sb.Append(F(r[0])).Append(',').Append(F(r[1])).Append(',').Append(F(r[2])).Append(',').Append(F(r[3])); }
  string key = line + "|" + hidden + "|" + sb;
  if (key == lastKey) return;
  lastKey = key; lastText = flat; published = true;
  Send("ToMe_CHARS engine=unity line=" + line + " hidden=" + (hidden ? 1 : 0) + " sw=" + Screen.width + " sh=" + Screen.height + " vx=0 vy=0 vw=" + Screen.width + " vh=" + Screen.height + " n=" + rects.Count + " rects=" + sb + " text=" + text);
 }
 static string Keep(string s, bool blanks) { var b = new StringBuilder(); foreach (char c in s) if (c != (char)10 && c != (char)13 && (blanks || !char.IsWhiteSpace(c))) b.Append(c); return b.ToString(); }
 static string F(float v) { return Math.Round(v, 1).ToString(System.Globalization.CultureInfo.InvariantCulture); }

 internal void OnDestroy() { BacklogFrame(false); stopping = true; kemcoPages.Reset(Screen.width,Screen.height,Send); ClearPublished(); Restore(); FamilyDrop(); self = null; HideLegacyDialogue(false); try { Unpatch(); } catch (Exception e) { logWarning("unpatch " + e.Message); } }

 // Exact original Raging Loop assembly only; this observer never writes renderers, text, roles or input
 volatile bool kemcoAsked, kemcoRoles;
 int kemcoEpoch, kemcoObservedEpoch=-1;
 string kemcoScope=""; long kemcoSequence;
 int kemcoPid; long kemcoStarted;
 void KemcoOwner() { try { using(var self=System.Diagnostics.Process.GetCurrentProcess()) { kemcoPid=self.Id; kemcoStarted=self.StartTime.ToUniversalTime().Ticks; } } catch { kemcoPid=0; kemcoStarted=0; } }
 bool kemcoTried, kemcoReady; float kemcoNext;
 Type kemcoMain, kemcoMessage, kemcoButton;
 FieldInfo kemcoBody, kemcoName, kemcoDialogs, kemcoRows, kemcoParent, kemcoLastMes, kemcoButtonText, kemcoButtonEnabled;
 readonly KemcoSpriteSnapshot kemcoPages = new KemcoSpriteSnapshot();
 void KemcoControl(bool on,bool roles=false) { lock(gate) { kemcoAsked=on; kemcoRoles=roles; kemcoScope=""; kemcoEpoch++; } }
 void KemcoSend(string wire) { lock(gate) { if (connected && kemcoAsked && kemcoObservedEpoch==kemcoEpoch) Send(wire); } }
 void KemcoScope(string scope) {
  bool valid=scope.Length==32;
  if(valid) foreach(char c in scope) if (!(c>='a'&&c<='f'||c>='0'&&c<='9')) valid=false;
  lock(gate) { string next=kemcoAsked&&valid?scope:""; if(next==kemcoScope)return; kemcoScope=next; kemcoEpoch++; }
 }
 void KemcoSendSource(string kind,int page,string text) {
  lock(gate) {
   if(!connected || !kemcoAsked || kemcoScope.Length!=32 || kemcoObservedEpoch!=kemcoEpoch || kemcoPid<=0 || kemcoStarted<=0) return;
   if(text.Length>4127 || Encoding.UTF8.GetByteCount(text)>8223) { kind="pending"; text=""; }
   if(kemcoSequence>=9007199254740991L) return;
   string encoded=Convert.ToBase64String(Encoding.UTF8.GetBytes(text));
   Send("ToMe_UNITY kemco2 "+kemcoScope+"\t"+(++kemcoSequence).ToString(System.Globalization.CultureInfo.InvariantCulture)+"\t"+page.ToString(System.Globalization.CultureInfo.InvariantCulture)+"\t"+kind+"\tc4d74235dc06d19630d8b826e49bd3d047c09bc03e8d8badeb0d60dd71dd7314\t"+kemcoPid.ToString(System.Globalization.CultureInfo.InvariantCulture)+"\t"+kemcoStarted.ToString(System.Globalization.CultureInfo.InvariantCulture)+"\t"+encoded);
  }
 }
 void KemcoSource(Component message,int page,KemcoSpriteSnapshot.Page p) {
  if(message==null || page==0) { KemcoSendSource("gone",0,""); return; }
  string expected=kemcoLastMes.GetValue(message) as string;
  if(p==null || !p.complete || expected==null || expected.TrimEnd('\n')!=p.text) { KemcoSendSource("pending",page,""); return; }
  KemcoSendSource("full",page,p.text);
 }
 internal static bool KemcoFlag(string command,string name="kemcoSprites") {
  int count=0; bool on=false;
  foreach (string token in command.Split(' ')) if (token.StartsWith(name+"=",StringComparison.Ordinal)) { count++; on=token==name+"=1"; }
  return count==1 && on;
 }
 static FieldInfo KemcoField(Type t,string name,Type value) {
  if (t==null) return null;
  var f=t.GetField(name,BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.Instance);
  return f!=null && f.FieldType==value ? f : null;
 }
 internal static bool KemcoMethod(Type type) {
  if (type==null) return false;
  var mes=type.GetMethod("Mes",BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.Instance,null,new[]{typeof(string),typeof(bool)},null);
  return mes!=null && mes.ReturnType==typeof(string);
 }
 bool KemcoSchema() {
  if (kemcoTried) return kemcoReady; kemcoTried=true;
  foreach (var a in AppDomain.CurrentDomain.GetAssemblies()) {
   if (a.GetName().Name!="Assembly-CSharp") continue;
   var file=new FileInfo(a.Location); if (!file.Exists || file.Length!=361472) return false;
   string hash; var bytes=new byte[361472]; using (var s=File.OpenRead(a.Location)) {
    int at=0; while(at<bytes.Length) { int n=s.Read(bytes,at,bytes.Length-at); if(n<=0) return false; at+=n; }
    if(s.ReadByte()!=-1) return false;
   }
   using (var sha=SHA256.Create()) hash=BitConverter.ToString(sha.ComputeHash(bytes)).Replace("-","").ToLowerInvariant();
   if (hash!="c4d74235dc06d19630d8b826e49bd3d047c09bc03e8d8badeb0d60dd71dd7314") return false;
   kemcoMain=a.GetType("MainScene",false); kemcoMessage=a.GetType("Message",false); kemcoButton=a.GetType("Button",false);
   if (kemcoMain==null || kemcoMessage==null || kemcoButton==null || !typeof(MonoBehaviour).IsAssignableFrom(kemcoMain) || !typeof(MonoBehaviour).IsAssignableFrom(kemcoMessage) || !typeof(Component).IsAssignableFrom(kemcoButton)) return false;
   kemcoBody=KemcoField(kemcoMain,"message",kemcoMessage); kemcoName=KemcoField(kemcoMain,"nameMessage",kemcoMessage);
   kemcoDialogs=KemcoField(kemcoMain,"dialogList",typeof(List<GameObject>));
   kemcoRows=KemcoField(kemcoMessage,"messageSprite",typeof(List<List<GameObject>>)); kemcoParent=KemcoField(kemcoMessage,"parentObject",typeof(GameObject));
   kemcoLastMes=KemcoField(kemcoMessage,"LastMes",typeof(string));
   kemcoButtonText=KemcoField(kemcoButton,"Text",typeof(GameObject)); kemcoButtonEnabled=KemcoField(kemcoButton,"Enabled",typeof(bool));
   kemcoReady=kemcoBody!=null && kemcoName!=null && kemcoDialogs!=null && kemcoRows!=null && kemcoParent!=null && kemcoLastMes!=null && kemcoButtonText!=null && kemcoButtonEnabled!=null && KemcoMethod(kemcoMessage);
   Send("ToMe_UNITY status kemco-sprites schema="+(kemcoReady?"original-readonly":"unsupported")); return kemcoReady;
  }
  return false;
 }
 static float[] KemcoBox(GameObject root,out bool shown) {
  shown=false; if (root==null || !root.activeInHierarchy) return null;
  var mesh=root.GetComponent<TextMesh>(); var renderer=root.GetComponent<Renderer>();
  if (mesh==null || renderer==null || !renderer.enabled) return null;
  float alpha=mesh.color.a; if (float.IsNaN(alpha) || float.IsInfinity(alpha)) { shown=true; return null; } if (alpha<=0) return null;
  // Reading sharedMaterial avoids the instantiating material getter and preserves the game's ownership
  var material=renderer.sharedMaterial;
  if (material==null || !material.HasProperty("_Color")) { shown=true; return null; }
  alpha=material.color.a; if (float.IsNaN(alpha) || float.IsInfinity(alpha)) { shown=true; return null; } if (alpha<=0) return null;
  var cameras=Camera.allCameras; if (cameras.Length>8) { shown=true; return null; }
  Camera camera=null;
  foreach (var c in cameras) if (c!=null && c.enabled && c.gameObject.activeInHierarchy && c.targetTexture==null && (c.cullingMask & (1<<root.layer))!=0) { if (camera!=null) { shown=true; return null; } camera=c; }
  if (camera==null) return null;
  shown=true; var bounds=renderer.bounds; var lo=bounds.min; var hi=bounds.max;
  float x=float.PositiveInfinity,y=x,r=float.NegativeInfinity,b=r;
  for (int i=0;i<8;i++) {
   var p=camera.WorldToScreenPoint(new Vector3((i&1)==0?lo.x:hi.x,(i&2)==0?lo.y:hi.y,(i&4)==0?lo.z:hi.z));
   if (p.z<=0 || float.IsNaN(p.z) || float.IsInfinity(p.z) || float.IsNaN(p.x) || float.IsNaN(p.y) || float.IsInfinity(p.x) || float.IsInfinity(p.y)) return null;
   x=Math.Min(x,p.x); r=Math.Max(r,p.x); y=Math.Min(y,Screen.height-p.y); b=Math.Max(b,Screen.height-p.y);
  }
  // Completely parked glyphs are a typewriter suffix; a partially clipped glyph is unsupported
  if (r<=0 || b<=0 || x>=Screen.width || y>=Screen.height) { shown=false; return null; }
  var box=new[]{x,y,r-x,b-y}; var viewport=camera.pixelRect;
  if (x<viewport.xMin || r>viewport.xMax || Screen.height-b<viewport.yMin || Screen.height-y>viewport.yMax) return null;
  return box;
 }
 KemcoSpriteSnapshot.Page KemcoRead(Component message,out int generation) {
  generation=0; if (message==null || !Shown(message)) return null;
  var parent=kemcoParent.GetValue(message) as GameObject; if (parent==null || !parent.activeInHierarchy) return null;
  generation=parent.GetInstanceID(); var source=kemcoRows.GetValue(message) as List<List<GameObject>>;
  if (source==null || source.Count>32) return null;
  var rows=new List<IList<KemcoSpriteSnapshot.Glyph>>(); int count=0;
  foreach (var row in source) {
   if (row==null || row.Count>256 || (count+=row.Count)>2048) return null;
   var glyphs=new List<KemcoSpriteSnapshot.Glyph>(); rows.Add(glyphs);
   foreach (var root in row) {
    if (root==null || root.transform.parent!=parent.transform) return null;
    var mesh=root.GetComponent<TextMesh>(); if (mesh==null) return null;
    bool shown; var box=KemcoBox(root,out shown);
    glyphs.Add(new KemcoSpriteSnapshot.Glyph { id=root.GetInstanceID(),text=mesh.text,shown=shown,box=box });
   }
  }
  return KemcoSpriteSnapshot.Read(rows,Screen.width,Screen.height);
 }
 static float[] KemcoUnion(KemcoSpriteSnapshot.Page p) {
  if (p==null || p.text.IndexOf('\n')>=0) return null;
  float x=float.PositiveInfinity,y=x,r=0,b=0;
  foreach(var q in p.rects) { x=Math.Min(x,q[0]); y=Math.Min(y,q[1]); r=Math.Max(r,q[0]+q[2]); b=Math.Max(b,q[1]+q[3]); }
  return new[]{x,y,r-x,b-y};
 }
 sealed class KemcoChoice { internal int generation; internal string text; internal float[] box; }
 void KemcoTick() {
  int epoch; lock(gate) epoch=kemcoEpoch;
  if (epoch!=kemcoObservedEpoch) { kemcoPages.Reset(Screen.width,Screen.height,Send); kemcoObservedEpoch=epoch; }
  if (!connected || !kemcoAsked) { kemcoPages.Reset(Screen.width,Screen.height,Send); return; }
  if (Time.unscaledTime<kemcoNext) return; kemcoNext=Time.unscaledTime+0.1f;
  if (!KemcoSchema()) { kemcoPages.Reset(Screen.width,Screen.height,Send); return; }
  var all=UnityEngine.Object.FindObjectsOfType(kemcoMain); Component main=null; int active=0;
  foreach (var obj in all) { var c=obj as Component; if (Shown(c)) { main=c; active++; } }
  if (active!=1) { kemcoPages.Reset(Screen.width,Screen.height,Send); KemcoSendSource("gone",0,""); return; }
  int generation; var bodyMessage=kemcoBody.GetValue(main) as Component; var body=KemcoRead(bodyMessage,out generation);
  kemcoPages.Publish("body",generation,body,null,null,Screen.width,Screen.height,KemcoSend);
  KemcoSource(bodyMessage,generation,body);
  var name=kemcoRoles?KemcoRead(kemcoName.GetValue(main) as Component,out generation):null;
  kemcoPages.Publish("name",generation,null,name==null?null:name.text,KemcoUnion(name),Screen.width,Screen.height,KemcoSend);
  var dialogs=kemcoDialogs.GetValue(main) as List<GameObject>;
  if (dialogs==null || dialogs.Count>32) { for (int i=0;i<16;i++) kemcoPages.Drop("choice"+i,Screen.width,Screen.height,Send); return; }
  var seenChoices=new HashSet<int>(); var choices=new List<KemcoChoice>();
  foreach (var go in dialogs) {
   if (!kemcoRoles || go==null || !go.activeInHierarchy) continue;
   var button=go.GetComponent(kemcoButton); if (button==null || !(bool)kemcoButtonEnabled.GetValue(button)) continue;
   if (!seenChoices.Add(go.GetInstanceID()) || choices.Count>=16) { for (int i=0;i<16;i++) kemcoPages.Drop("choice"+i,Screen.width,Screen.height,Send); return; }
   var text=kemcoButtonText.GetValue(button) as GameObject; var mesh=text==null?null:text.GetComponent<TextMesh>(); bool shown;
   var box=KemcoBox(text,out shown); if (!shown) box=null;
   choices.Add(new KemcoChoice { generation=go.GetInstanceID(),text=mesh==null?null:mesh.text,box=box });
  }
  int index=0;
  foreach(var choice in choices) kemcoPages.Publish("choice"+index++,choice.generation,null,choice.text,choice.box,Screen.width,Screen.height,KemcoSend);
  for (;index<16;index++) kemcoPages.Drop("choice"+index,Screen.width,Screen.height,Send);
 }
}
