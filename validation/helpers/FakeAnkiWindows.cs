// SPDX-License-Identifier: GPL-3.0-or-later
// Anki 25.x as its windows come: a launcher, and a process it starts that shows the window.
// Compiled and run on a private desktop by validation/anki-window-flash.test.cjs.
// No argument: the launcher; once "go" is beside it, it starts itself five times in turn. Each of those writes to "seen.txt"
// for how many milliseconds its window was visible.
using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;

internal static class FakeAnkiWindows {
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern IntPtr CreateWindowEx(uint ex, string cls, string title, uint style, int x, int y, int w, int h, IntPtr parent, IntPtr menu, IntPtr inst, IntPtr p);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int c);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [StructLayout(LayoutKind.Sequential)] struct Msg { public IntPtr H; public uint M; public IntPtr W, L; public uint T; public int X, Y; }
    [DllImport("user32.dll")] static extern bool PeekMessage(out Msg m, IntPtr h, uint a, uint b, uint remove);
    [DllImport("user32.dll")] static extern IntPtr DispatchMessage(ref Msg m);

    static int Main(string[] args) {
        string folder = AppDomain.CurrentDomain.BaseDirectory, exe = Process.GetCurrentProcess().MainModule.FileName;
        if (args.Length == 0) {
            while (!File.Exists(Path.Combine(folder, "go"))) Thread.Sleep(20);
            for (int i = 0; i < 5; i++) using (var child = Process.Start(new ProcessStartInfo(exe, "window") { UseShellExecute = false })) child.WaitForExit();
            File.WriteAllText(Path.Combine(folder, "done"), "");
            return 0;
        }
        IntPtr h = CreateWindowEx(0, "STATIC", "User 1 - Anki", 0x00CF0000, 50, 50, 300, 200, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero);
        ShowWindow(h, 5); // the first call obeys the way this process was started; the second shows
        var clock = Stopwatch.StartNew();
        ShowWindow(h, 5);
        Msg m;
        while (IsWindowVisible(h) && clock.ElapsedMilliseconds < 1000) { while (PeekMessage(out m, IntPtr.Zero, 0, 0, 1)) DispatchMessage(ref m); Thread.Sleep(1); }
        File.AppendAllText(Path.Combine(folder, "seen.txt"), clock.ElapsedMilliseconds + "\n");
        return 0;
    }
}
