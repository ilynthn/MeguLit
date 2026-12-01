// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Text;
public static class UnityIl2CppWire {
 public const int MaxCharacters = 4000;
 public enum Hide { Off, On }
 public static bool ValidScope(string value) {
  if (value == null || value.Length != 32) return false;
  foreach (char c in value) if (!(c >= '0' && c <= '9') && !(c >= 'a' && c <= 'f')) return false;
  return true;
 }
 public static bool TryControl(string line, string scope, out bool on) {
  on = false;
  if (!ValidScope(scope)) return false;
  if (line == "SOURCE " + scope + " 1") { on = true; return true; }
  return line == "SOURCE " + scope + " 0";
 }
 // The Mono plugin's control lines (core/text-paths-unity.cjs): HIDE 0|1, WANT <the line MeguLit shows, breaks as U+001F>
 public static bool TryHide(string line, out Hide hide) {
  hide = Hide.Off;
  if (line == "HIDE 1") { hide = Hide.On; return true; }
  return line == "HIDE 0";
 }
 public static bool TryWant(string line, out string text) {
  text = null;
  if (line == null || !line.StartsWith("WANT ", StringComparison.Ordinal) || line.Length > MaxCharacters + 5) return false;
  text = line.Substring(5).Replace('\u001f', '\n');
  return true;
 }
 // The text a reader compares: no rich-text tags, no white space.
 public static string Norm(string s) {
  var b = new StringBuilder(); bool tag = false;
  foreach (char c in s ?? "") { if (c == '<') tag = true; else if (c == '>') tag = false; else if (!tag && !char.IsWhiteSpace(c) && c != '　') b.Append(c); }
  return b.ToString();
 }
 // A component shows MeguLit's line when one holds the other, and the shorter is at least half of it (a game tag MeguLit
 // turned into characters, such as a dash, may make either side longer).
 public static bool SameLine(string shown, string want) {
  if (shown.Length == 0 || want.Length < 2) return false;
  if (shown == want) return true;
  string small = shown.Length < want.Length ? shown : want, big = small == shown ? want : shown;
  return small.Length >= Math.Min(4, big.Length) && small.Length * 2 >= big.Length && big.Contains(small);
 }
 public static string Packet(string scope, long seq, int pid, string birth, string stream, string kind, string text) {
  if (!ValidScope(scope) || seq < 1 || seq > 9007199254740991L || pid < 1 || text == null || text.Length > MaxCharacters || !Digits(birth, false) || !Digits(stream, true) || (kind != "hello" && kind != "full" && kind != "clear") || (kind != "full" && text.Length != 0)) throw new ArgumentException("invalid source packet");
  return "ToMe_UNITY il2cpp1 " + scope + "\t" + seq.ToString(System.Globalization.CultureInfo.InvariantCulture) + "\t" + pid.ToString(System.Globalization.CultureInfo.InvariantCulture) + "\t" + birth + "\t" + stream + "\t" + kind + "\t" + Convert.ToBase64String(new UTF8Encoding(false, true).GetBytes(text));
 }
 static bool Digits(string value, bool hex) {
  if (String.IsNullOrEmpty(value) || value.Length > (hex ? 16 : 19)) return false;
  foreach (char c in value) if (!(c >= '0' && c <= '9') && !(hex && c >= 'a' && c <= 'f')) return false;
  return true;
 }
}
