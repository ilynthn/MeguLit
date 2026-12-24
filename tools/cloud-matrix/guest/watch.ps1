# SPDX-License-Identifier: GPL-3.0-or-later
# Once a minute: what the kernel holds (nonpaged pool by tag) and what every process holds.  watch.ps1 -Out <folder> [-Every 60]
param([Parameter(Mandatory)][string]$Out, [int]$Every = 60)
Add-Type -TypeDefinition @'
using System; using System.Collections.Generic; using System.Linq; using System.Runtime.InteropServices; using System.Text;
public static class Pool {
  [DllImport("ntdll")] static extern int NtQuerySystemInformation(int c, IntPtr p, int n, out int got);
  // SYSTEM_POOLTAG (x64): tag, paged allocs, frees, bytes, nonpaged allocs, frees, bytes
  public static string Top(int k) {
    int n = 1 << 20, got; IntPtr p; while (true) { p = Marshal.AllocHGlobal(n); int r = NtQuerySystemInformation(22, p, n, out got); if (r == 0) break; Marshal.FreeHGlobal(p); if (r != unchecked((int)0xC0000004)) return "error " + r.ToString("x"); n *= 2; }
    var l = new List<Tuple<long, string>>(); int count = Marshal.ReadInt32(p);
    for (int i = 0; i < count; i++) { IntPtr e = IntPtr.Add(p, 8 + i * 40); byte[] t = new byte[4]; Marshal.Copy(e, t, 0, 4);
      long bytes = Marshal.ReadInt64(e, 32); uint live = (uint)Marshal.ReadInt32(e, 24) - (uint)Marshal.ReadInt32(e, 28); l.Add(Tuple.Create(bytes, Encoding.ASCII.GetString(t).Replace(' ', '_') + "=" + bytes / 1024 + "K/" + live)); }
    Marshal.FreeHGlobal(p); return string.Join(" ", l.OrderByDescending(x => x.Item1).Take(k).Select(x => x.Item2));
  }
}
'@
$kind = @{}; $start = Get-Date
while ($true) {
  $t = [int]((Get-Date) - $start).TotalSeconds; $m = Get-CimInstance Win32_PerfRawData_PerfOS_Memory
  "$t nonpagedMB=$([int]($m.PoolNonpagedBytes/1MB)) pagedMB=$([int]($m.PoolPagedBytes/1MB)) commitMB=$([int]($m.CommittedBytes/1MB)) freeMB=$([int]($m.AvailableBytes/1MB)) tags $([Pool]::Top(16))" | Add-Content -Encoding utf8 "$Out\system.txt"
  $all = @(Get-Process); if ($all | Where-Object { -not $kind.ContainsKey($_.Id) }) { foreach ($q in Get-CimInstance Win32_Process) { $c = $q.CommandLine; $kind[[int]$q.ProcessId] = if ($c -match '--type=([\w-]+)') { $a = $matches[1]; if ($c -match '--utility-sub-type=([\w.]+)') { $a + ':' + $matches[1] } else { $a } } elseif ($q.Name -eq 'msedgewebview2.exe') { 'browser' } else { '' } } }
  $all | ForEach-Object { "$t`t$($_.Name)`t$($_.Id)`t$($kind[$_.Id])`t$($_.HandleCount)`t$($_.NonpagedSystemMemorySize64/1KB)`t$([int]($_.WorkingSet64/1MB))`t$([int]($_.PrivateMemorySize64/1MB))`t$($_.Threads.Count)" } | Add-Content -Encoding utf8 "$Out\process.txt"
  Start-Sleep -Seconds ([Math]::Max(1, $Every - ([int]((Get-Date) - $start).TotalSeconds - $t)))
}
