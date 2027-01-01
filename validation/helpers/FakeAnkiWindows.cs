// SPDX-License-Identifier: GPL-3.0-or-later
// Anki 25.x as its windows come: a launcher, and a process it starts that shows the window.
// Compiled and run on a private desktop by validation/anki-window-flash.test.cjs.
// No argument: the launcher; once "go" is beside it, it starts itself five times in turn. Each of those writes to "seen.txt"
// for how many milliseconds its window could be seen, and whether it is an ordinary window again once it is hidden. As Anki does, it
// makes the window, goes on loading, shows it, and then reads no messages for a while.
using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;

internal static class FakeAnkiWindows {
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern IntPtr CreateWindowEx(uint ex, string cls, string title, uint style, int x, int y, int w, int h, IntPtr parent, IntPtr menu, IntPtr inst, IntPtr p);
    delegate IntPtr WndProc(IntPtr h, uint m, IntPtr w, IntPtr l);
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct WndClass { public uint Style; public WndProc Proc; public int A, B; public IntPtr Instance, Icon, Cursor, Brush; public string Menu, Name; }
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern ushort RegisterClass(ref WndClass c);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr DefWindowProc(IntPtr h, uint m, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
    [DllImport("user32.dll")] static extern bool GetLayeredWindowAttributes(IntPtr h, out uint key, out byte alpha, out uint flags);
    static readonly WndProc Proc = (h, m, w, l) => DefWindowProc(h, m, w, l);
    const int Layered = 0x80000, ToolWindow = 0x80;
    static bool Seen(IntPtr h) {
        uint key, flags; byte alpha = 255;
        if (!IsWindowVisible(h)) return false;
        return (GetWindowLong(h, -20) & Layered) == 0 || !GetLayeredWindowAttributes(h, out key, out alpha, out flags) || alpha != 0;
    }
    static void Pump(int ms) {
        Msg m;
        for (var clock = Stopwatch.StartNew(); clock.ElapsedMilliseconds < ms; Thread.Sleep(1)) while (PeekMessage(out m, IntPtr.Zero, 0, 0, 1)) DispatchMessage(ref m);
    }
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
        var cls = new WndClass { Proc = Proc, Name = "QtFakeQWindowIcon" };
        RegisterClass(ref cls);
        IntPtr h = CreateWindowEx(0, "QtFakeQWindowIcon", "User 1 - Anki", 0x00CF0000, 50, 50, 300, 200, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero);
        Pump(300);
        ShowWindow(h, 5); // the first call obeys the way this process was started; the second shows
        var clock = Stopwatch.StartNew();
        ShowWindow(h, 5);
        int seen = 0;
        for (; clock.ElapsedMilliseconds < 400; Thread.Sleep(1)) if (Seen(h)) seen = (int)clock.ElapsedMilliseconds;
        while (IsWindowVisible(h) && clock.ElapsedMilliseconds < 2000) Pump(20);
        Pump(300);
        File.AppendAllText(Path.Combine(folder, "seen.txt"), seen + " " + (IsWindowVisible(h) ? "visible" : "hidden") + ((GetWindowLong(h, -20) & (Layered | ToolWindow)) == 0 ? " ordinary" : " changed") + "\n");
        return 0;
    }
}
