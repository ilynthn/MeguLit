// SPDX-License-Identifier: GPL-3.0-or-later
// A stand-in for Anki's single instance, compiled by validation/anki-give-back.test.cjs as anki.exe and run only on a
// private desktop. The first process owns the window; a later one asks it to come forward and exits, as Anki's does.
// Beside the exe: "popup" makes the window show itself (Anki does so for sync and dialogs), "visible.log" gets every change.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

internal static class FakeAnki {
    delegate IntPtr WndProc(IntPtr h, uint m, IntPtr w, IntPtr l);
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct WndClass { public uint Style; public WndProc Proc; public int A, B; public IntPtr Instance, Icon, Cursor, Brush; public string Menu, Name; }
    [StructLayout(LayoutKind.Sequential)]
    struct Msg { public IntPtr H; public uint M; public IntPtr W, L; public uint T; public int X, Y; }
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern ushort RegisterClass(ref WndClass c);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern IntPtr CreateWindowEx(uint ex, string cls, string title, uint style, int x, int y, int w, int h, IntPtr parent, IntPtr menu, IntPtr inst, IntPtr p);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr DefWindowProc(IntPtr h, uint m, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] static extern int GetMessage(out Msg m, IntPtr h, uint a, uint b);
    [DllImport("user32.dll")] static extern IntPtr DispatchMessage(ref Msg m);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int c);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern bool DestroyWindow(IntPtr h);
    [DllImport("user32.dll")] static extern void PostQuitMessage(int c);
    [DllImport("user32.dll")] static extern IntPtr SetTimer(IntPtr h, IntPtr id, uint ms, IntPtr p);

    static string folder;
    static EventWaitHandle raise;
    static int last = -1;
    static readonly WndProc Proc = Handle;

    static IntPtr Handle(IntPtr h, uint m, IntPtr w, IntPtr l) {
        if (m == 0x10) { DestroyWindow(h); return IntPtr.Zero; } // WM_CLOSE: Anki saves and exits
        if (m == 0x02) { PostQuitMessage(0); return IntPtr.Zero; }
        if (m == 0x113) {
            string popup = Path.Combine(folder, "popup");
            if (File.Exists(popup)) { File.Delete(popup); ShowWindow(h, 5); ShowWindow(h, 5); Note(1); }
            if (raise.WaitOne(0)) { ShowWindow(h, 6); ShowWindow(h, 9); } // aqt onAppMsg: minimize, then restore
            Note(IsWindowVisible(h) ? 1 : 0);
        }
        return DefWindowProc(h, m, w, l);
    }

    static void Note(int visible) {
        if (visible == last) return;
        last = visible;
        File.AppendAllText(Path.Combine(folder, "visible.log"), visible == 1 ? "shown\n" : "hidden\n");
    }

    static int Main() {
        folder = AppDomain.CurrentDomain.BaseDirectory;
        string key = "MeguLitFakeAnki" + (uint)folder.ToLowerInvariant().GetHashCode();
        bool first;
        using (var one = new Mutex(true, key, out first)) {
            raise = new EventWaitHandle(false, EventResetMode.AutoReset, key + "raise");
            if (!first) {
                Thread.Sleep(400); // Python and Qt start before Anki finds the running one
                raise.Set();
                return 0;
            }
            var cls = new WndClass { Proc = Proc, Name = "QtFakeAnkiWindow" };
            RegisterClass(ref cls);
            IntPtr h = CreateWindowEx(0, "QtFakeAnkiWindow", "User 1 - Anki", 0x00CF0000, 50, 50, 300, 200, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero);
            ShowWindow(h, 5); ShowWindow(h, 5);
            File.WriteAllText(Path.Combine(folder, "pid"), Process.GetCurrentProcess().Id.ToString());
            SetTimer(h, (IntPtr)1, 15, IntPtr.Zero);
            Msg m;
            while (GetMessage(out m, IntPtr.Zero, 0, 0) > 0) DispatchMessage(ref m);
            File.Delete(Path.Combine(folder, "pid"));
            return 0;
        }
    }
}
