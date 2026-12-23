# SPDX-License-Identifier: GPL-3.0-or-later
# What a hosted Windows machine can do for game tests: desktop session, drawing APIs, screenshots, real input, WebView2,
# sound, code page, fonts. Prints facts, writes pictures to probe-out.
$ErrorActionPreference = 'Continue'
$out = New-Item -ItemType Directory -Force probe-out
Start-Transcript "$out\probe.txt" | Out-Null
Add-Type -AssemblyName System.Drawing, System.Windows.Forms
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class In {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out System.Drawing.Point p);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [StructLayout(LayoutKind.Sequential)] public struct MI { public int dx, dy; public uint data, flags, time; public IntPtr ex; }
  [StructLayout(LayoutKind.Sequential)] public struct KI { public ushort vk, scan; public uint flags, time; public IntPtr ex; }
  [StructLayout(LayoutKind.Explicit)] public struct U { [FieldOffset(0)] public MI m; [FieldOffset(0)] public KI k; }
  [StructLayout(LayoutKind.Sequential)] public struct IN { public uint type; public U u; }
  [DllImport("user32.dll", SetLastError=true)] static extern uint SendInput(uint n, IN[] i, int cb);
  static uint S(IN i) { return SendInput(1, new[] { i }, Marshal.SizeOf(typeof(IN))); }
  public static string Click(int x, int y) { bool c = SetCursorPos(x, y); System.Threading.Thread.Sleep(80); var i = new IN(); i.u.m.flags = 2; uint a = S(i); System.Threading.Thread.Sleep(60); i.u.m.flags = 4; uint b = S(i); return c + "/" + a + "/" + b; }
  public static string Key(ushort vk) { var i = new IN { type = 1 }; i.u.k.vk = vk; i.u.k.scan = 0x1C; uint a = S(i); System.Threading.Thread.Sleep(60); i.u.k.flags = 2; return a + "/" + S(i); }
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] public struct DM { [MarshalAs(UnmanagedType.ByValTStr, SizeConst=32)] public string dev; public short ver, drv, size, extra; public int fields, px, py, orient, fixedOut; public short color, duplex, yres, tt, collate; [MarshalAs(UnmanagedType.ByValTStr, SizeConst=32)] public string form; public short log; public int bpp, w, h, flags, freq, a, b, c, d, e, f, g, i; }
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern bool EnumDisplaySettings(string d, int n, ref DM m);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int ChangeDisplaySettings(ref DM m, int f);
  public static string Modes() { var s = ""; var m = new DM(); m.size = (short)Marshal.SizeOf(typeof(DM)); for (int n = 0; EnumDisplaySettings(null, n, ref m); n++) { var t = m.w + "x" + m.h + "x" + m.bpp + " "; if (!s.Contains(t)) s += t; } return s; }
  public static int Res(int w, int h) { var m = new DM(); m.size = (short)Marshal.SizeOf(typeof(DM)); EnumDisplaySettings(null, -1, ref m); m.w = w; m.h = h; m.fields = 0x180000; return ChangeDisplaySettings(ref m, 0); }
}
'@ -ReferencedAssemblies System.Drawing
[void][In]::SetProcessDPIAware()
function Shot($n) { try { $b = [Windows.Forms.SystemInformation]::VirtualScreen; $i = New-Object Drawing.Bitmap $b.Width, $b.Height; $g = [Drawing.Graphics]::FromImage($i); $g.CopyFromScreen($b.X, $b.Y, 0, 0, $i.Size); $i.Save("$out\$n.png"); $i } catch { "shot failed: $_" } }
'== machine'
Get-CimInstance Win32_OperatingSystem | Select-Object Caption, Version, @{n='FreeGB';e={[math]::Round($_.FreePhysicalMemory/1MB,1)}} | Format-List
"cpu $([Environment]::ProcessorCount); $(Get-CimInstance Win32_VideoController | ForEach-Object { $_.Name + ' ' + $_.DriverVersion })"
Get-PSDrive -PSProvider FileSystem | Format-Table Name, Used, Free | Out-String
"session $((Get-Process -Id $PID).SessionId) interactive=$([Environment]::UserInteractive) user=$([Security.Principal.WindowsIdentity]::GetCurrent().Name) admin=$(([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole('Administrators'))"
"EnableLUA $((Get-ItemProperty HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System).EnableLUA)"
"explorer: $(@(Get-Process explorer,dwm -ErrorAction SilentlyContinue | ForEach-Object { $_.Name + '#' + $_.SessionId }) -join ' ')"
query user 2>&1
'== windows'; Get-Process | Where-Object MainWindowHandle -ne 0 | ForEach-Object { "$($_.ProcessName) $($_.Id) $($_.MainWindowTitle)" }
(New-Object -ComObject Shell.Application).MinimizeAll(); Start-Sleep 1
'== display'; "screen $([Windows.Forms.SystemInformation]::VirtualScreen)"; [In]::Modes()
"1920x1080 -> $([In]::Res(1920,1080))"; Start-Sleep 2; "screen $([Windows.Forms.SystemInformation]::VirtualScreen)"
[void](Shot '0-desktop')
'== locale'; "ACP $((Get-ItemProperty HKLM:\SYSTEM\CurrentControlSet\Control\Nls\CodePage).ACP) culture $((Get-Culture).Name) system $((Get-WinSystemLocale).Name) tz $((Get-TimeZone).Id)"
'== fonts'; $fam = [Drawing.FontFamily]::Families.Name; foreach ($f in 'MS Gothic','MS PGothic','MS Mincho','Meiryo','Yu Gothic','Yu Gothic UI','Yu Mincho','Microsoft YaHei UI') { "$f $($fam -contains $f)" }
$sw = [Diagnostics.Stopwatch]::StartNew(); "font capability: $((Get-WindowsCapability -Online -Name 'Language.Fonts.Jpan*').State) $($sw.Elapsed.TotalSeconds)s"
'== sound'; Get-Service Audiosrv, AudioEndpointBuilder | Format-Table Name, Status, StartType | Out-String; Get-CimInstance Win32_SoundDevice | Format-Table Name, Status | Out-String
'== webview2'; foreach ($k in 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}') { try { (Get-ItemProperty $k -ErrorAction Stop).pv } catch { 'not installed' } }
'== runtimes'; foreach ($d in 'd3dx9_43.dll','d3dx9_36.dll','xinput1_3.dll','msvcr100.dll','msvcp120.dll','vcruntime140.dll','quartz.dll','mfplat.dll','wmvcore.dll','ddraw.dll','dinput8.dll') { "$d x86=$(Test-Path C:\Windows\SysWOW64\$d) x64=$(Test-Path C:\Windows\System32\$d)" }
'== vs'; $vs = & "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe" -latest -products * -property installationPath; $vs; Get-ChildItem "$vs\VC\Tools\MSVC\*\atlmfc\lib\*\atls.lib" | ForEach-Object FullName
'== build probe'
cmd /c "`"$vs\Common7\Tools\VsDevCmd.bat`" -arch=x86 -no_logo && cl /nologo /EHsc /O2 tools\cloud-matrix\probe\render-probe.cpp /Fe:$out\render-probe.exe /Fo:$out\ " 2>&1
$pos = @{ gdi = @(0, 0); d3d9 = @(450, 0); d3d11 = @(0, 330); opengl = @(450, 330) }; $procs = @{}
foreach ($m in $pos.Keys) { $procs[$m] = Start-Process "$out\render-probe.exe" "$m $($pos[$m][0]) $($pos[$m][1])" -PassThru -RedirectStandardOutput "$out\$m.json" }
Start-Sleep 4
function Colors($n) { $i = Shot $n; if ($i -is [string]) { return $i }; foreach ($m in $pos.Keys) { $c = $i.GetPixel($pos[$m][0] + 300, $pos[$m][1] + 250); "$n $m rgb=$($c.R),$($c.G),$($c.B)" } }
Colors '1-start'
foreach ($m in $pos.Keys) { "click $m $([In]::Click($pos[$m][0] + 300, $pos[$m][1] + 200))"; Start-Sleep -Milliseconds 400 }
Colors '2-clicked'
foreach ($m in $pos.Keys) { [void][In]::Click($pos[$m][0] + 300, $pos[$m][1] + 200); Start-Sleep -Milliseconds 300; "key $m $([In]::Key(13)) fg=$([In]::GetForegroundWindow()) win=$($procs[$m].MainWindowHandle)" ; Start-Sleep -Milliseconds 300 }
Colors '3-keyed'
foreach ($m in $pos.Keys) { Get-Content "$out\$m.json"; Stop-Process -Id $procs[$m].Id -ErrorAction SilentlyContinue }
Remove-Item "$out\*.obj", "$out\*.exe" -ErrorAction SilentlyContinue
Stop-Transcript | Out-Null
exit 0
