// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.Globalization;
using UnityEngine;

// Stand-ins for the Unity scene only. The test compiles the plugin's actual ScanForm.
namespace UnityEngine {
 public static class Screen { public const int width = 1920, height = 1080; }
 public class Sprite { public string name; }
 public class Component {
  public GameObject gameObject;
  public virtual Component GetComponent(Type type) { return null; }
  public virtual Component GetComponent(string name) { return null; }
 }
 public class RoleLabel : Component { public string role; }
 public class Image : Component { public Sprite overrideSprite { get; set; } }
 public class Transform : Component {
  public Component image;
  public Transform Find(string path) { return null; }
  public override Component GetComponent(string name) { return name == "Image" ? image : null; }
 }
 public class GameObject {
  public static GameObject window;
  public bool activeInHierarchy = true;
  public Transform transform = new Transform();
  public static GameObject Find(string path) { return path == "/AdvEngine/UI/NameChange/Window" ? window : null; }
 }
}

internal sealed partial class UnityTextCore {
 readonly Dictionary<string,string> roleSig = new Dictionary<string,string>();
 Component current = null;
 int ui;
 static string Norm(string text) { return text; }
 static string TextOf(Component field) { return ((RoleLabel)field).role; }
 static string RoleOf(Component field, string text) { return ((RoleLabel)field).role; }
 bool connected = true;
 Type tmpType = null, uguiText = null;
 static bool Shown(Component field) { return field != null; }
 static bool Seen(Component field) { return field != null; }
 static float[] ScreenBox(Component field) { return new float[] {0, 0, Screen.width, Screen.height}; }
 static List<KeyValuePair<char, float[]>> GlyphBoxes(Component field) { throw new NotSupportedException(); }
 // The TMP position build also requests the measured font size.
 static List<KeyValuePair<char, float[]>> GlyphBoxes(Component field, out float em) { throw new NotSupportedException(); }
 static string F(float n) { return n.ToString(CultureInfo.InvariantCulture); }
 static void Send(string line) { Console.WriteLine(line); }

 static void Main(string[] nodes) {
  var plugin = new UnityTextCore { formRequest = nodes };
  plugin.ScanForm();
  var menu = new List<Component>();
  foreach (var role in new[] {"name", "choice", "button"}) menu.Add(new RoleLabel { role = role });
  plugin.RoleScan(menu);
  var window = GameObject.window = new GameObject();
  window.transform.gameObject = window;
  window.transform.image = new Image { overrideSprite = new Sprite { name = "NameChangeBase" } };
  Console.WriteLine("scan " + plugin.ScanForm());
  plugin.ScanForm();
  // The controls disappeared on confirmation, but GameObject.Find still resolved Window.
  window.transform.image = null;
  Console.WriteLine("scan " + plugin.ScanForm());
  plugin.RoleScan(menu);
 }
}
