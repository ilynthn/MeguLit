# SPDX-License-Identifier: GPL-3.0-or-later
# Lists the keys under HKCU\<root> whose LastWriteTime is at or after <since> (ISO 8601 UTC), one path relative to <root> per line.
# Read only. Windows' own top-level keys (Microsoft, Classes, Policies, ...) are not walked. core/cold-test/registry.cjs
param([Parameter(Mandatory=$true)][string]$Root,[Parameter(Mandatory=$true)][string]$Since)
$ErrorActionPreference='Stop'
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using Microsoft.Win32;
public static class MeguLitRegWritten {
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode)]
  static extern int RegQueryInfoKey(Microsoft.Win32.SafeHandles.SafeRegistryHandle hKey, IntPtr lpClass, IntPtr lpcClass, IntPtr lpReserved,
    IntPtr lpcSubKeys, IntPtr lpcMaxSubKeyLen, IntPtr lpcMaxClassLen, IntPtr lpcValues, IntPtr lpcMaxValueNameLen, IntPtr lpcMaxValueLen,
    IntPtr lpcbSecurityDescriptor, out long lpftLastWriteTime);
  static readonly HashSet<string> Skip = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "Microsoft", "Classes", "Policies", "RegisteredApplications", "Clients" };
  public static List<string> Walk(string root, DateTime since) {
    var outList = new List<string>();
    using (var key = Registry.CurrentUser.OpenSubKey(root, false)) { if (key != null) Visit(key, "", since.ToFileTimeUtc(), outList, 0); }
    return outList;
  }
  static void Visit(RegistryKey key, string rel, long since, List<string> outList, int depth) {
    long t;
    if (rel != "" && RegQueryInfoKey(key.Handle, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, out t) == 0 && t >= since) outList.Add(rel);
    if (depth > 12) return;
    string[] names;
    try { names = key.GetSubKeyNames(); } catch { return; }
    foreach (var name in names) {
      if (depth == 0 && Skip.Contains(name)) continue;
      if (depth == 1 && rel.Equals("Wow6432Node", StringComparison.OrdinalIgnoreCase) && Skip.Contains(name)) continue;
      try { using (var sub = key.OpenSubKey(name, false)) { if (sub != null) Visit(sub, rel == "" ? name : rel + "\\" + name, since, outList, depth + 1); } } catch { }
    }
  }
}
'@
$sinceTime=[DateTime]::Parse($Since,[Globalization.CultureInfo]::InvariantCulture,[Globalization.DateTimeStyles]::AdjustToUniversal)
[Console]::OutputEncoding=[Text.Encoding]::UTF8
foreach($k in [MeguLitRegWritten]::Walk($Root,$sinceTime)){[Console]::Out.WriteLine($k)}
