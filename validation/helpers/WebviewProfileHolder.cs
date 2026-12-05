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

    static bool ConfirmDialog(uint pid) {
        bool found = false;
        EnumWindows(delegate(IntPtr window, IntPtr unused) {
            uint owner;
            GetWindowThreadProcessId(window, out owner);
            if (owner != pid) return true;
            EnumChildWindows(window, delegate(IntPtr child, IntPtr data) {
                var text = new StringBuilder(1024);
                GetWindowText(child, text, text.Capacity);
                if (text.ToString().Contains("Restart your computer") && text.ToString().Contains("0x800700AA"))
                    found = PostMessage(window, 0x111, (IntPtr)1, IntPtr.Zero); // WM_COMMAND / IDOK
                return !found;
            }, IntPtr.Zero);
            return !found;
        }, IntPtr.Zero);
        return found;
    }

    static int Main(string[] args) {
        string root = Environment.GetEnvironmentVariable("MEGULIT_ROOT");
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
            Process.Start(new ProcessStartInfo(Path.Combine(root, "msedgewebview2.exe"),
                "--embedded-browser-webview=1 --webview-exe-name=" + args[1] + " --user-data-dir=\"" + profile + "\"") {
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
