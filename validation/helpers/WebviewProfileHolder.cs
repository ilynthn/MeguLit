// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.Principal;
using System.Text;
using System.Threading;

// Test desktop only. The parent exits, leaving the stand-in browser holding the real Chromium lock.
class WebviewProfileHolder {
    delegate bool WindowVisitor(IntPtr window, IntPtr data);
    [DllImport("user32")] static extern bool EnumWindows(WindowVisitor visitor, IntPtr data);
    [DllImport("user32")] static extern bool EnumChildWindows(IntPtr parent, WindowVisitor visitor, IntPtr data);
    [DllImport("user32")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
    [DllImport("user32", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr window, StringBuilder text, int length);
    [DllImport("user32")] static extern bool PostMessage(IntPtr window, uint message, IntPtr w, IntPtr l);
    [DllImport("user32", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr window, StringBuilder text, int length);
    [DllImport("user32")] static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32")] static extern bool ShowWindowAsync(IntPtr window, int command);

    static bool HomeVisible(uint pid, bool hide) {
        bool found = false;
        EnumWindows(delegate(IntPtr window, IntPtr unused) {
            uint owner; GetWindowThreadProcessId(window, out owner);
            if (owner != pid) return true;
            var title = new StringBuilder(256); GetWindowText(window, title, title.Capacity);
            if (title.ToString() != "MeguLit") return true;
            if (hide && IsWindowVisible(window)) ShowWindowAsync(window, 0);
            found = IsWindowVisible(window) != hide;
            return !found;
        }, IntPtr.Zero);
        return found;
    }

    // What Alt+F4 and the taskbar's "Close window" send to the home window.
    static bool CloseHome(uint pid) {
        bool found = false;
        EnumWindows(delegate(IntPtr window, IntPtr unused) {
            uint owner; GetWindowThreadProcessId(window, out owner);
            if (owner != pid) return true;
            var title = new StringBuilder(256); GetWindowText(window, title, title.Capacity);
            if (title.ToString() != "MeguLit" || !IsWindowVisible(window)) return true;
            found = PostMessage(window, 0x0010, IntPtr.Zero, IntPtr.Zero); // WM_CLOSE
            return !found;
        }, IntPtr.Zero);
        return found;
    }

    static bool ConfirmDialog(uint pid) {
        bool found = false;
        EnumWindows(delegate(IntPtr window, IntPtr unused) {
            uint owner;
            GetWindowThreadProcessId(window, out owner);
            if (owner != pid) return true;
            bool recoveryText = false;
            IntPtr button = IntPtr.Zero;
            EnumChildWindows(window, delegate(IntPtr child, IntPtr data) {
                var text = new StringBuilder(1024);
                GetWindowText(child, text, text.Capacity);
                var cls = new StringBuilder(128);
                GetClassName(child, cls, cls.Capacity);
                if (cls.ToString() == "Button") button = child;
                if (text.ToString().Contains("WebView2") && text.ToString().Contains("0x800700AA") &&
                    text.ToString().Contains("startup logs")) recoveryText = true;
                return true;
            }, IntPtr.Zero);
            if (recoveryText && button != IntPtr.Zero)
                found = PostMessage(button, 0x00F5, IntPtr.Zero, IntPtr.Zero); // BM_CLICK on the sole visible action
            return !found;
        }, IntPtr.Zero);
        return found;
    }

    static int Main(string[] args) {
        string root = Environment.GetEnvironmentVariable("MEGULIT_ROOT");
        if (args.Length == 2 && (args[0] == "--hide-home" || args[0] == "--visible-home")) {
            var elapsed = Stopwatch.StartNew();
            while (elapsed.ElapsedMilliseconds < 5000) {
                if (HomeVisible(UInt32.Parse(args[1]), args[0] == "--hide-home")) return 0;
                Thread.Sleep(50);
            }
            return 1;
        }
        if (args.Length == 2 && args[0] == "--close-home") {
            var elapsed = Stopwatch.StartNew();
            while (elapsed.ElapsedMilliseconds < 5000) {
                if (CloseHome(UInt32.Parse(args[1]))) return 0;
                Thread.Sleep(50);
            }
            return 1;
        }
        if (Path.GetFileNameWithoutExtension(Process.GetCurrentProcess().MainModule.FileName) == "StartupIsland") {
            File.WriteAllText(Path.Combine(root, "splash.pid"), Process.GetCurrentProcess().Id.ToString());
            Thread.Sleep(Timeout.Infinite);
        }
        if (args.Length == 2 && args[0] == "--confirm") {
            var elapsed = Stopwatch.StartNew();
            while (elapsed.ElapsedMilliseconds < 4000) {
                if (ConfirmDialog(UInt32.Parse(args[1]))) return 0;
                Thread.Sleep(50);
            }
            return 1;
        }
        bool elevated = new WindowsPrincipal(WindowsIdentity.GetCurrent()).IsInRole(WindowsBuiltInRole.Administrator);
        string name = Environment.GetEnvironmentVariable("MEGULIT_DIALOG_FIXTURE") == "1" ? "webview-profile" : "smoke-profile";
        string profile = Path.Combine(root, "cache", elevated ? name + "-admin" : name, "EBWebView");
        Directory.CreateDirectory(profile);
        if (args.Length == 2 && args[0] == "--launch") {
            bool scanner = args[1] == "scanner";
            Process.Start(new ProcessStartInfo(Path.Combine(root, scanner ? "FixtureScanner.exe" : "msedgewebview2.exe"),
                scanner ? "" : "--embedded-browser-webview=1 --webview-exe-name=" + args[1] + " --user-data-dir=\"" + profile + "\"") {
                UseShellExecute = false, CreateNoWindow = true
            }).Dispose();
            return 0;
        }
        using (File.Open(Path.Combine(profile, "lockfile"), FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None)) {
            File.WriteAllText(Path.Combine(root, "locked"), Process.GetCurrentProcess().Id.ToString());
            Thread.Sleep(Timeout.Infinite);
        }
        return 0;
    }
}
