// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Runtime.InteropServices;
using System.Windows.Forms;

internal sealed class AnkiWindowProbe : NativeWindow {
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int height, uint flags);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern void PostQuitMessage(int code);

    bool shown, hidden;

    protected override void WndProc(ref Message m) {
        base.WndProc(ref m);
        if (m.Msg != 0x47) return; // WM_WINDOWPOSCHANGED
        if (IsWindowVisible(m.HWnd)) shown = true;
        else if (shown && !hidden) {
            hidden = true;
            PostQuitMessage(0);
        }
    }

    bool Observe() {
        CreateHandle(new CreateParams {
            ClassName = "STATIC", Caption = "Profile loaded", Style = unchecked((int)0x80000000),
            ExStyle = 0x08000080, X = -32000, Y = -32000, Width = 1, Height = 1
        });
        try {
            if (!SetWindowPos(Handle, IntPtr.Zero, 0, 0, 0, 0, 0x57) || !shown) return false;
            Application.Run(); // Dispatch the watcher's cross-thread hide.
            return hidden && !IsWindowVisible(Handle);
        } finally {
            DestroyHandle();
        }
    }

    [STAThread]
    static int Main() {
        for (int i = 1; i <= 2; ++i) {
            if (!new AnkiWindowProbe().Observe()) return 4;
            Console.WriteLine("hidden " + i);
            // The next HWND is created only after the watcher hid this one.
        }
        return 0;
    }
}
