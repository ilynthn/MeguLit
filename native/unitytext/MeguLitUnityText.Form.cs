// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Text;
using UnityEngine;

internal sealed partial class UnityTextCore {
 volatile string[] formRequest;
 string[] lastFormRequest;
 string lastFormPacket;

 bool ScanForm() {
  var request = formRequest;
  if (request == null || !connected) return false;
  if (request != lastFormRequest) { lastFormRequest = request; lastFormPacket = null; }
  var root = GameObject.Find(request[0]);
  // Utage can leave the window transform on screen after its last control disappears.
  bool visible = false;
  var packet = new StringBuilder(Screen.width + "," + Screen.height);
  var diagnostic = new StringBuilder();
  if (root != null && Seen(root.transform)) for (int i = 1; i < request.Length; i++) {
   var path = request[i];
   var tr = path == "." ? root.transform : root.transform.Find(path);
   if (tr == null || !tr.gameObject.activeInHierarchy) continue;
   Component field = tmpType == null ? null : tr.GetComponent(tmpType);
   if (field == null && uguiText != null) field = tr.GetComponent(uguiText);
   string value; float[] box;
   if (field != null) {
    if (!Shown(field) || !Seen(field)) continue;
    float unusedEm;
    var glyphs = GlyphBoxes(field, out unusedEm);
    if (glyphs.Count == 0) continue;
    var ink = new StringBuilder();
    float left = float.MaxValue, top = float.MaxValue, right = float.MinValue, bottom = float.MinValue;
    foreach (var glyph in glyphs) {
     ink.Append(glyph.Key); var b = glyph.Value;
     left = Math.Min(left, b[0]); top = Math.Min(top, b[1]);
     right = Math.Max(right, b[0]+b[2]); bottom = Math.Max(bottom, b[1]+b[3]);
    }
    value = ink.ToString(); box = new[] { left, top, right-left, bottom-top };
   } else {
    field = tr.GetComponent("Image");
    if (!Shown(field) || !Seen(field)) continue;
    var property = field.GetType().GetProperty("overrideSprite");
    var sprite = property == null ? null : property.GetValue(field,null) as Sprite;
    if (sprite == null) continue;
    value = sprite.name; box = ScreenBox(field);
    if (box == null) continue;
   }
   string coords = F(box[0])+","+F(box[1])+","+F(box[2])+","+F(box[3]);
   visible = true;
   packet.Append('\t').Append(i-1).Append('|').Append(coords).Append('|').Append(value);
   diagnostic.Append(" ").Append(path).Append(" ").Append(field.GetType().Name).Append(" ").Append(coords).Append(" ").Append(value);
  }
  var snapshot = visible ? packet.ToString() : "off";
  if (snapshot != lastFormPacket) {
   if (visible && (lastFormPacket == null || lastFormPacket == "off") && roleSig.Count > 0)
    RoleScan(new System.Collections.Generic.List<Component>());
   Send("ToMe_UNITY form\t"+snapshot);
   Send("ToMe_UNITY status form "+request[0]+(visible ? diagnostic.ToString() : " closed"));
   lastFormPacket = snapshot;
  }
  return visible;
 }
}
