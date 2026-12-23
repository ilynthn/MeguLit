// SPDX-License-Identifier: GPL-3.0-or-later
// Eyes and hands of a cloud test machine: one command per stdin line (tab separated), one JSON answer per stdout line.
//   res W H | minimize | wins | front HWND | click X Y [right] | move X Y | key VK [alt|ctrl] | hold VK MS | wheel N
//   grab NAME                      keep the whole screen in memory under NAME
//   save NAME PATH [X Y W H] [MAX] write it (or a part) as JPEG, at most MAX pixels wide
//   ink NAME X Y W H ...           share of pixels in each box that stand out from the box's median grey
//   diff A B X Y W H               share of pixels that differ between two grabs
using System; using System.Collections.Generic; using System.Drawing; using System.Drawing.Imaging; using System.Globalization;
using System.IO; using System.Runtime.InteropServices; using System.Text; using System.Threading; using System.Web.Script.Serialization;
static class Desk {
  delegate bool EnumProc(IntPtr h, IntPtr l);
  [StructLayout(LayoutKind.Sequential)] struct RECT { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] struct POINT { public int X, Y; }
  [StructLayout(LayoutKind.Sequential)] struct MI { public int dx, dy; public uint data, flags, time; public IntPtr ex; }
  [StructLayout(LayoutKind.Sequential)] struct KI { public ushort vk, scan; public uint flags, time; public IntPtr ex; }
  [StructLayout(LayoutKind.Explicit)] struct U { [FieldOffset(0)] public MI m; [FieldOffset(0)] public KI k; }
  [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint type; public U u; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct DEVMODE {
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dev; public short ver, drv, size, extra; public int fields, px, py, orient, fixedOut;
    public short color, duplex, yres, tt, collate; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string form; public short log;
    public int bpp, w, h, flags, freq, a, b, c, d, e, f, g, i; }
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr h, ref POINT p);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [StructLayout(LayoutKind.Sequential)] struct GUITHREAD { public int size, flags; public IntPtr active, focus, capture, menu, move, caret; public RECT r; }
  [DllImport("user32.dll")] static extern bool GetGUIThreadInfo(uint t, ref GUITHREAD i);
  [DllImport("user32.dll")] static extern IntPtr SendMessageTimeout(IntPtr h, uint m, IntPtr w, IntPtr l, uint f, uint ms, out IntPtr r);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int n);
  [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool on);
  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] static extern int GetSystemMetrics(int n);
  [DllImport("user32.dll")] static extern uint MapVirtualKey(uint c, uint t);
  [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint n, INPUT[] i, int cb);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool EnumDisplaySettings(string d, int n, ref DEVMODE m);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int ChangeDisplaySettings(ref DEVMODE m, int f);
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint a, bool i, uint pid);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr h, int f, StringBuilder s, ref int n);
  static readonly Dictionary<string, Bitmap> Frames = new Dictionary<string, Bitmap>();
  static string PathOf(uint pid) { var h = OpenProcess(0x1000, false, pid); if (h == IntPtr.Zero) return ""; var s = new StringBuilder(1024); int n = 1024; bool ok = QueryFullProcessImageName(h, 0, s, ref n); CloseHandle(h); return ok ? s.ToString() : ""; }
  static List<object> Wins() {
    var o = new List<object>(); var fg = GetForegroundWindow();
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h)) return true;
      uint pid; GetWindowThreadProcessId(h, out pid); var t = new StringBuilder(256); GetWindowText(h, t, 256); var c = new StringBuilder(256); GetClassName(h, c, 256);
      RECT r, k; GetWindowRect(h, out r); GetClientRect(h, out k); var p = new POINT(); ClientToScreen(h, ref p);
      o.Add(new { hwnd = h.ToInt64(), pid, title = t.ToString(), cls = c.ToString(), rect = new[] { r.L, r.T, r.R - r.L, r.B - r.T }, client = new[] { p.X, p.Y, k.R, k.B }, min = IsIconic(h), fg = h == fg, path = PathOf(pid) });
      return true; }, IntPtr.Zero);
    return o;
  }
  static void Front(IntPtr w) {
    uint d; uint t = GetWindowThreadProcessId(GetForegroundWindow(), out d), me = GetCurrentThreadId(); bool at = t != 0 && t != me && AttachThreadInput(me, t, true);
    try { if (IsIconic(w)) ShowWindow(w, 9); BringWindowToTop(w); SetForegroundWindow(w); } finally { if (at) AttachThreadInput(me, t, false); }
  }
  static void Mouse(uint flags, uint data) { var i = new INPUT(); i.u.m.flags = flags; i.u.m.data = data; SendInput(1, new[] { i }, Marshal.SizeOf(typeof(INPUT))); }
  static void Key(int vk, bool up) { var i = new INPUT { type = 1 }; i.u.k.vk = (ushort)vk; i.u.k.scan = (ushort)MapVirtualKey((uint)vk, 0); i.u.k.flags = (uint)((up ? 2 : 0) | (vk >= 0x21 && vk <= 0x2E ? 1 : 0)); SendInput(1, new[] { i }, Marshal.SizeOf(typeof(INPUT))); }
  static Bitmap Screen() { int w = GetSystemMetrics(0), h = GetSystemMetrics(1); var b = new Bitmap(w, h, PixelFormat.Format24bppRgb); using (var g = Graphics.FromImage(b)) g.CopyFromScreen(0, 0, 0, 0, b.Size); return b; }
  static byte[] Grey(Bitmap b, int x, int y, int w, int h) {
    var r = Rectangle.Intersect(new Rectangle(0, 0, b.Width, b.Height), new Rectangle(x, y, w, h)); if (r.Width < 1 || r.Height < 1) return new byte[0];
    var d = b.LockBits(r, ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb); var row = new byte[r.Width * 3]; var o = new byte[r.Width * r.Height];
    for (int j = 0; j < r.Height; j++) { Marshal.Copy(d.Scan0 + j * d.Stride, row, 0, row.Length); for (int i = 0; i < r.Width; i++) o[j * r.Width + i] = (byte)((row[i * 3] * 114 + row[i * 3 + 1] * 587 + row[i * 3 + 2] * 299) / 1000); }
    b.UnlockBits(d); return o;
  }
  static double Ink(byte[] g) { if (g.Length < 16) return 0; var s = (byte[])g.Clone(); Array.Sort(s); int m = s[s.Length / 2], n = 0; foreach (var v in g) if (Math.Abs(v - m) > 70) n++; return Math.Round((double)n / g.Length, 4); }
  static object Run(string[] a) {
    Func<int, int> n = k => (int)double.Parse(a[k], CultureInfo.InvariantCulture);
    switch (a[0]) {
      case "res": { var m = new DEVMODE(); m.size = (short)Marshal.SizeOf(typeof(DEVMODE)); EnumDisplaySettings(null, -1, ref m); m.w = n(1); m.h = n(2); m.fields = 0x180000; return ChangeDisplaySettings(ref m, 0); }
      case "minimize": { int c = 0; EnumWindows((h, l) => { var s = new StringBuilder(256); GetClassName(h, s, 256); if (IsWindowVisible(h) && (s.ToString() == "CASCADIA_HOSTING_WINDOW_CLASS" || s.ToString() == "ConsoleWindowClass")) { ShowWindow(h, 6); c++; } return true; }, IntPtr.Zero); return c; }
      case "wins": return Wins();
      case "gui": { var h = new IntPtr(long.Parse(a[1])); uint pid; var i = new GUITHREAD(); i.size = Marshal.SizeOf(typeof(GUITHREAD)); GetGUIThreadInfo(GetWindowThreadProcessId(h, out pid), ref i); IntPtr z; var c = System.Diagnostics.Stopwatch.StartNew(); bool ok = SendMessageTimeout(h, 0, IntPtr.Zero, IntPtr.Zero, 2, 300, out z) != IntPtr.Zero; return new { i.flags, menu = i.menu.ToInt64(), active = i.active.ToInt64(), focus = i.focus.ToInt64(), capture = i.capture.ToInt64(), fg = GetForegroundWindow().ToInt64(), ok, ms = c.ElapsedMilliseconds }; }
      case "front": { var w = new IntPtr(long.Parse(a[1])); var t = new Thread(() => Front(w)) { IsBackground = true }; t.Start(); t.Join(4000); } // a game that is not answering would hold this thread for good
        Thread.Sleep(120); return GetForegroundWindow().ToInt64();
      case "click": { bool right = a.Length > 3 && a[3] == "right"; SetCursorPos(n(1), n(2)); Thread.Sleep(120); Mouse(right ? 8u : 2u, 0); Thread.Sleep(70); Mouse(right ? 16u : 4u, 0); return true; }
      case "move": return SetCursorPos(n(1), n(2));
      case "wheel": Mouse(0x800, unchecked((uint)(n(1) * 120))); return true;
      case "key": { int mod = a.Length > 2 ? (a[2] == "alt" ? 0x12 : a[2] == "ctrl" ? 0x11 : 0) : 0; if (mod != 0) { Key(mod, false); Thread.Sleep(40); } Key(n(1), false); Thread.Sleep(70); Key(n(1), true); if (mod != 0) { Thread.Sleep(40); Key(mod, true); } return true; }
      case "hold": Key(n(1), false); Thread.Sleep(n(2)); Key(n(1), true); return true;
      case "grab": { Bitmap old; if (Frames.TryGetValue(a[1], out old)) old.Dispose(); var b = Screen(); Frames[a[1]] = b; return new[] { b.Width, b.Height }; }
      case "save": {
        var b = Frames[a[1]]; var r = a.Length > 6 ? Rectangle.Intersect(new Rectangle(0, 0, b.Width, b.Height), new Rectangle(n(3), n(4), n(5), n(6))) : Rectangle.Empty; if (r.Width < 2 || r.Height < 2) r = new Rectangle(0, 0, b.Width, b.Height); // a window that is just opening has no size yet
        int max = a.Length == 4 ? n(3) : a.Length > 7 ? n(7) : 0; double k = max > 0 && r.Width > max ? (double)max / r.Width : 1;
        using (var o = new Bitmap((int)(r.Width * k), Math.Max(1, (int)(r.Height * k)), PixelFormat.Format24bppRgb)) using (var g = Graphics.FromImage(o)) {
          g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic; g.DrawImage(b, new Rectangle(0, 0, o.Width, o.Height), r, GraphicsUnit.Pixel);
          var p = new EncoderParameters(1); p.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 88L); foreach (var c in ImageCodecInfo.GetImageEncoders()) if (c.MimeType == "image/jpeg") o.Save(a[2], c, p); }
        return true; }
      case "ink": { var o = new List<double>(); for (int k = 2; k + 3 < a.Length; k += 4) o.Add(Ink(Grey(Frames[a[1]], n(k), n(k + 1), n(k + 2), n(k + 3)))); return o; }
      case "diff": { var x = Grey(Frames[a[1]], n(3), n(4), n(5), n(6)); var y = Grey(Frames[a[2]], n(3), n(4), n(5), n(6)); if (x.Length == 0 || x.Length != y.Length) return 1; int c = 0; for (int i = 0; i < x.Length; i++) if (Math.Abs(x[i] - y[i]) > 24) c++; return Math.Round((double)c / x.Length, 4); }
    }
    throw new Exception("unknown command " + a[0]);
  }
  static void Main() {
    SetProcessDPIAware(); Console.InputEncoding = new UTF8Encoding(false); var o = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)) { AutoFlush = true }; var js = new JavaScriptSerializer { MaxJsonLength = 1 << 26 };
    for (string l; (l = Console.In.ReadLine()) != null; ) { object r; try { r = new { ok = Run(l.TrimStart('\uFEFF').Split('\t')) }; } catch (Exception e) { r = new { error = e.Message }; } o.WriteLine(js.Serialize(r)); }
  }
}
