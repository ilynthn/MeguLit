// SPDX-License-Identifier: GPL-3.0-or-later
// Identify a visible game window in the selected bottle for the existing bridge.
using System;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

internal static class WineWindow {
    private delegate bool Visitor(IntPtr window, IntPtr data);
    [DllImport("user32.dll")] private static extern bool EnumWindows(Visitor visitor, IntPtr data);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetWindowText(IntPtr window, StringBuilder title, int capacity);

    private static int Main(string[] args) {
        if (args.Length != 2 || !Path.IsPathRooted(args[0]) || String.IsNullOrEmpty(args[1])) return 2;
        string image = Path.GetFullPath(args[0]);
        int images = 0, windows = 0;
        string identity = null;
        foreach (Process game in Process.GetProcessesByName(Path.GetFileNameWithoutExtension(image))) using (game) {
            if (!String.Equals(game.MainModule.FileName, image, StringComparison.OrdinalIgnoreCase)) continue;
            images++;
            EnumWindows(delegate(IntPtr window, IntPtr unused) {
                uint pid;
                GetWindowThreadProcessId(window, out pid);
                if (pid != (uint)game.Id || !IsWindowVisible(window)) return true;
                var title = new StringBuilder(4096);
                GetWindowText(window, title, title.Capacity);
                if (title.ToString() != args[1]) return true;
                windows++;
                identity = String.Format(CultureInfo.InvariantCulture, "{0} {1} {2}", pid, window.ToInt64(), game.StartTime.ToUniversalTime().Ticks);
                return true;
            }, IntPtr.Zero);
        }
        if (images != 1 || windows != 1) return 3;
        Console.WriteLine(identity);
        return 0;
    }
}
