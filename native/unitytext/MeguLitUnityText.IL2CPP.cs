// SPDX-License-Identifier: GPL-3.0-or-later
// MeguLitUnityText.IL2CPP.dll: text architecture ③ for Unity IL2CPP games (docs/engine-unity-il2cpp-play.md), a BepInEx 6
// plugin. It reports every TextMeshPro / uGUI text setter to MeguLit (ToMe_UNITY il2cpp1, scope-checked) and, with the same
// HIDE 0|1 / WANT <text> lines the Mono plugin takes, draws the dialogue component MeguLit shows (and the name plate of its
// message window) at CanvasRenderer alpha 0. The game's text, layout, typewriter and clicks stay its own; nothing is written
// into the text. The saved alpha is put back when MeguLit stops asking, the socket closes or the plugin unloads.
// Unity types are found by name at run time (BepInEx generates the interop on the first start), so no game assembly is
// referenced at compile time.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net.Sockets;
using System.Reflection;
using System.Text;
using System.Threading;
using BepInEx;
using BepInEx.Unity.IL2CPP;
using HarmonyLib;
using Il2CppInterop.Runtime.InteropTypes;

[BepInPlugin("com.megulit.unitytext.il2cpp", "MeguLit Unity Text (IL2CPP)", "1.1.0")]
public class MeguLitUnityTextIl2Cpp : BasePlugin {
 static MeguLitUnityTextIl2Cpp Instance;
 readonly object gate = new object();
 readonly Queue<string> outbox = new Queue<string>();
 readonly Dictionary<string,string> seen = new Dictionary<string,string>();
 Harmony harmony;
 Thread network;
 TcpClient client;
 volatile bool capture, stopped, hideAsked;
 volatile string wanted = "";
 string scope, birth;
 int pid;
 long sequence;
 [ThreadStatic] static bool reading;

 public override void Load() {
  string dir = Path.GetDirectoryName(GetType().Assembly.Location);
  int port;
  string portFile = Path.Combine(dir, "MeguLitUnityText.port"), authFile = Path.Combine(dir, "MeguLitUnityText.auth");
  if (!File.Exists(portFile) || !int.TryParse(File.ReadAllText(portFile).Trim(), out port) || port < 1 || port > 65535 || !File.Exists(authFile)) { Log.LogInfo("no private MeguLit session: idle"); return; }
  scope = File.ReadAllText(authFile).Trim();
  if (!UnityIl2CppWire.ValidScope(scope)) { Log.LogWarning("invalid private session: idle"); return; }
  using (var process = Process.GetCurrentProcess()) { pid = process.Id; birth = process.StartTime.ToUniversalTime().Ticks.ToString(System.Globalization.CultureInfo.InvariantCulture); }
  Instance = this;
  harmony = new Harmony("com.megulit.unitytext.il2cpp.capture");
  int count = Install("Unity.TextMeshPro", "TMPro.TMP_Text", true) + Install("UnityEngine.UI", "UnityEngine.UI.Text", false);
  Log.LogInfo("IL2CPP source setters installed: " + count);
  if (count == 0) { Stop(); return; }
  Log.LogInfo(Renderers.Install(harmony) ? "dialogue hiding on the canvas update" : "no canvas update: the game's text stays visible");
  network = new Thread(() => Net(port)) { IsBackground = true, Name = "MeguLitUnityText" };
  network.Start();
 }
 int Install(string assembly, string name, bool tmp) {
  int count = 0;
  try {
   Type type = Assembly.Load(assembly).GetType(name, false);
   if (type == null) return 0;
   var postfix = new HarmonyMethod(typeof(MeguLitUnityTextIl2Cpp).GetMethod(nameof(TextChanged), BindingFlags.Static | BindingFlags.NonPublic));
   MethodInfo setter = type.GetProperty("text")?.GetSetMethod();
   if (setter != null) { harmony.Patch(setter, postfix: postfix); count++; }
   MethodInfo setText = tmp ? type.GetMethod("SetText", new Type[] { typeof(string), typeof(bool) }) : null;
   if (setText != null) { harmony.Patch(setText, postfix: postfix); count++; }
   return count;
  } catch (Exception e) { Log.LogWarning("setter unavailable: " + name + " (" + e.GetType().Name + ")"); return count; }
 }
 static void TextChanged(object __instance, MethodBase __originalMethod) {
  var self = Instance;
  if (self == null || self.stopped || reading || __instance == null) return;
  try {
   reading = true;
   var native = __instance as Il2CppObjectBase;
   if (native == null || native.Pointer == IntPtr.Zero) return;
   string text = __originalMethod.DeclaringType.GetProperty("text")?.GetValue(__instance) as string;
   if (text == null || text.Length > UnityIl2CppWire.MaxCharacters) return;
   Renderers.Seen(native, text);
   if (self.capture) self.Record(native.Pointer.ToInt64().ToString("x"), text);
  } catch { /* Unsupported game getters must never interrupt their setters. */ }
  finally { reading = false; }
 }
 // Main thread, once per canvas update: the hide state MeguLit asked for is applied to the components it names.
 internal static void Frame() {
  var self = Instance;
  if (self == null || reading) return;
  try { reading = true; Renderers.Apply(self.hideAsked && self.capture && !self.stopped, self.wanted); }
  catch (Exception e) { self.Log.LogWarning("hide " + e.GetType().Name); }
  finally { reading = false; }
 }
 void Record(string stream, string text) {
  lock (gate) {
   if (!capture || stopped) return;
   if (seen.TryGetValue(stream, out string before) && before == text) return;
   if (seen.Count >= 256 && !seen.ContainsKey(stream)) seen.Clear();
   seen[stream] = text;
   if (outbox.Count >= 256) outbox.Dequeue();
   outbox.Enqueue(UnityIl2CppWire.Packet(scope, ++sequence, pid, birth, stream, text.Length == 0 ? "clear" : "full", text));
  }
 }
 void Command(string line) {
  UnityIl2CppWire.Hide hide; string want;
  if (UnityIl2CppWire.TryHide(line, out hide)) { hideAsked = hide == UnityIl2CppWire.Hide.On; return; }
  if (UnityIl2CppWire.TryWant(line, out want)) { wanted = want; return; }
  if (!UnityIl2CppWire.TryControl(line, scope, out bool on)) return;
  lock (gate) { capture = on && !stopped; seen.Clear(); outbox.Clear(); }
 }
 void Net(int port) {
  try {
   using (client = new TcpClient()) {
    client.Connect("127.0.0.1", port); client.NoDelay = true;
    using (var stream = client.GetStream()) {
     byte[] hello = Encoding.UTF8.GetBytes(UnityIl2CppWire.Packet(scope, Interlocked.Increment(ref sequence), pid, birth, "0", "hello", "") + "\n");
     stream.Write(hello, 0, hello.Length);
     var input = new StringBuilder(); var bytes = new byte[8192]; var chars = new char[8192]; var decoder = new UTF8Encoding(false, true).GetDecoder();
     while (!stopped) {
      if (stream.DataAvailable) {
       int n = stream.Read(bytes, 0, bytes.Length); if (n == 0) return;
       int used = decoder.GetChars(bytes, 0, n, chars, 0, false); input.Append(chars, 0, used);
       if (input.Length > 32768) return;
       int at; string pending = input.ToString();
       while ((at = pending.IndexOf('\n')) >= 0) { Command(pending.Substring(0, at).TrimEnd('\r')); pending = pending.Substring(at + 1); }
       input.Clear(); input.Append(pending);
      }
      string[] lines; lock (gate) { lines = outbox.ToArray(); outbox.Clear(); }
      foreach (string line in lines) { byte[] data = Encoding.UTF8.GetBytes(line + "\n"); stream.Write(data, 0, data.Length); }
      if (client.Client.Poll(0, SelectMode.SelectRead) && client.Client.Available == 0) return;
      Thread.Sleep(15);
     }
    }
   }
  } catch (Exception e) { Log.LogInfo("source session closed: " + e.GetType().Name); }
  finally { Stop(); }
 }
 // The socket thread only marks the session over; the next canvas update (main thread) gives every hidden renderer its alpha
 // back, and the inert patches stay until Unload.
 void Stop() {
  lock (gate) { if (stopped) return; stopped = true; capture = false; hideAsked = false; outbox.Clear(); seen.Clear(); }
  try { client?.Close(); } catch { }
 }
 public override bool Unload() {
  Stop();
  if (network != null && Thread.CurrentThread != network) network.Join(1000);
  try { Renderers.Apply(false, ""); } catch { }
  try { harmony?.UnpatchSelf(); } catch (Exception e) { Log.LogWarning("unpatch: " + e.GetType().Name); }
  if (Instance == this) Instance = null;
  return true;
 }
}

// The components whose text was set, and the renderers drawn at alpha 0. Main thread only (setter postfix and canvas update).
static class Renderers {
 sealed class Text { public object Component; public string Norm = ""; public long At; public bool Name; }
 sealed class Hidden { public object Renderer; public float Saved; }
 static readonly Dictionary<long, Text> texts = new Dictionary<long, Text>();
 static readonly Dictionary<long, Hidden> hidden = new Dictionary<long, Hidden>();
 static readonly HashSet<long> chosen = new HashSet<long>();
 static string pickedFor;
 static long clock;
 static PropertyInfo canvasRenderer, transform, parent, gameObject, objectName;
 static MethodInfo getAlpha, setAlpha;

 public static bool Install(Harmony harmony) {
  Type graphic = Assembly.Load("UnityEngine.UI").GetType("UnityEngine.UI.Graphic", false);
  Type registry = Assembly.Load("UnityEngine.UI").GetType("UnityEngine.UI.CanvasUpdateRegistry", false);
  Type renderer = Assembly.Load("UnityEngine.UIModule").GetType("UnityEngine.CanvasRenderer", false);
  Type component = Assembly.Load("UnityEngine.CoreModule").GetType("UnityEngine.Component", false);
  Type transformType = Assembly.Load("UnityEngine.CoreModule").GetType("UnityEngine.Transform", false);
  Type objectType = Assembly.Load("UnityEngine.CoreModule").GetType("UnityEngine.Object", false);
  if (graphic == null || registry == null || renderer == null || component == null || transformType == null || objectType == null) return false;
  canvasRenderer = graphic.GetProperty("canvasRenderer"); getAlpha = renderer.GetMethod("GetAlpha", Type.EmptyTypes); setAlpha = renderer.GetMethod("SetAlpha", new[] { typeof(float) });
  transform = component.GetProperty("transform"); gameObject = component.GetProperty("gameObject"); parent = transformType.GetProperty("parent"); objectName = objectType.GetProperty("name");
  MethodInfo update = AccessTools.Method(registry, "PerformUpdate");
  if (canvasRenderer == null || getAlpha == null || setAlpha == null || transform == null || gameObject == null || parent == null || objectName == null || update == null) return false;
  harmony.Patch(update, postfix: new HarmonyMethod(typeof(MeguLitUnityTextIl2Cpp).GetMethod(nameof(MeguLitUnityTextIl2Cpp.Frame), BindingFlags.Static | BindingFlags.NonPublic)));
  return true;
 }

 public static void Seen(Il2CppObjectBase component, string text) {
  if (canvasRenderer == null) return;
  long key = component.Pointer.ToInt64();
  Text t;
  if (!texts.TryGetValue(key, out t)) {
   if (texts.Count >= 512) Forget();
   t = new Text { Component = component, Name = NamePlate(component) };
   texts[key] = t;
  }
  t.Norm = UnityIl2CppWire.Norm(text); t.At = ++clock;
  if (chosen.Count > 0) NameSeen(key, t);
 }
 static void Forget() {
  var keep = new Dictionary<long, Text>();
  foreach (var kv in texts) if (chosen.Contains(kv.Key)) keep[kv.Key] = kv.Value;
  texts.Clear(); foreach (var kv in keep) texts[kv.Key] = kv.Value;
 }

 public static void Apply(bool on, string want) {
  if (!on) { Restore(); return; }
  if (want != pickedFor) { pickedFor = want; Pick(UnityIl2CppWire.Norm(want)); }
  var gone = new List<long>();
  foreach (long key in chosen) {
   Text t; if (!texts.TryGetValue(key, out t)) { gone.Add(key); continue; }
   try {
    object r = canvasRenderer.GetValue(t.Component);
    Hidden h;
    if (!hidden.TryGetValue(key, out h)) { h = new Hidden { Renderer = r, Saved = (float)getAlpha.Invoke(r, null) }; hidden[key] = h; }
    float now = (float)getAlpha.Invoke(r, null);
    // The game set an alpha of its own since the last frame (a fade): that is the alpha given back later.
    if (now != 0f) { h.Saved = now; setAlpha.Invoke(r, new object[] { 0f }); }
   } catch { gone.Add(key); }
  }
  foreach (long key in gone) { chosen.Remove(key); hidden.Remove(key); texts.Remove(key); }
 }
 static void Restore() {
  foreach (var h in hidden.Values) { try { setAlpha.Invoke(h.Renderer, new object[] { h.Saved }); } catch { } }
  hidden.Clear(); chosen.Clear(); pickedFor = null;
 }

 // The dialogue component is the newest one showing the line MeguLit shows; the name plate of its message window goes with it.
 static void Pick(string want) {
  if (want.Length < 2) return;
  long best = 0, bestAt = -1;
  foreach (var kv in texts) {
   if (kv.Value.Name || !UnityIl2CppWire.SameLine(kv.Value.Norm, want)) continue;
   if (kv.Value.At > bestAt) { best = kv.Key; bestAt = kv.Value.At; }
  }
  if (best == 0 || chosen.Contains(best)) return;
  if (chosen.Count >= 8) Restore();
  chosen.Add(best);
  foreach (var kv in texts) if (kv.Value.Name && !chosen.Contains(kv.Key) && SameWindow(kv.Value.Component)) chosen.Add(kv.Key);
 }
 // A name plate set after its dialogue was chosen joins it at once.
 static void NameSeen(long key, Text t) { if (t.Name && !chosen.Contains(key) && SameWindow(t.Component)) chosen.Add(key); }
 static bool SameWindow(object name) {
  var plate = Ancestors(name, 4);
  foreach (long d in chosen) { Text t; if (texts.TryGetValue(d, out t) && !t.Name) foreach (long a in Ancestors(t.Component, 3)) if (plate.Contains(a)) return true; }
  return false;
 }
 static HashSet<long> Ancestors(object component, int depth) {
  var set = new HashSet<long>();
  try {
   object tr = parent.GetValue(transform.GetValue(component));
   for (int d = 0; tr != null && d < depth; d++) { set.Add(((Il2CppObjectBase)tr).Pointer.ToInt64()); tr = parent.GetValue(tr); }
  } catch { }
  return set;
 }
 // A name plate: its own object or one of the two above it is called name / speaker / author (the Mono plugin's rule).
 static bool NamePlate(object component) {
  try {
   object tr = transform.GetValue(component);
   for (int d = 0; tr != null && d < 3; d++) {
    string n = ((string)objectName.GetValue(gameObject.GetValue(tr)) ?? "").ToLowerInvariant();
    if (n.Contains("name") || n.Contains("speaker") || n.Contains("author")) return true;
    tr = parent.GetValue(tr);
   }
  } catch { }
  return false;
 }
}
