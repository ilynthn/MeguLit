// SPDX-License-Identifier: GPL-3.0-or-later
// 2026-12-04 (QQ, v1.4.29, ひぐらしのなく頃に奉: scrolling a long entry in MeguLit's lookup card also advanced the game).
// Unity reads the wheel from Raw Input (WM_INPUT, RI_MOUSE_WHEEL), and Windows delivers WM_INPUT to the foreground game even
// when MeguLit's low-level mouse hook has swallowed the wheel (validation/unity-wheel-hold.test.cjs measures it). So while
// MeguLit says the wheel is its own (the pointer is on a reader panel), the wheel is dropped here, inside the game, before
// Unity sees it: a hook on this thread's own message queue turns that one WM_INPUT into WM_NULL. With the state off every
// message passes untouched. Nothing of the game is patched, and the game keeps the focus.
using System;
using System.Runtime.InteropServices;

public static class WheelHold {
 public const int Off = 0, All = 1, Up = 2;
 const int WmInput = 0x00FF, WheelFlag = 0x0400, HorizontalWheelFlag = 0x0800;
 delegate IntPtr HookProc(int code, IntPtr wParam, IntPtr lParam);
 [DllImport("user32.dll", SetLastError = true)] static extern IntPtr SetWindowsHookEx(int id, HookProc callback, IntPtr module, uint thread);
 [DllImport("user32.dll")] static extern bool UnhookWindowsHookEx(IntPtr hook);
 [DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr hook, int code, IntPtr wParam, IntPtr lParam);
 [DllImport("user32.dll")] static extern uint GetRawInputData(IntPtr input, uint command, byte[] data, ref uint size, uint headerSize);
 [DllImport("user32.dll", EntryPoint = "DefWindowProcW")] static extern IntPtr DefWindowProc(IntPtr window, uint message, IntPtr wParam, IntPtr lParam);
 [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();

 static volatile int mode;
 static IntPtr hook;
 static HookProc keep;
 static readonly byte[] packet = new byte[64];

 /* Off: the game reads every wheel. All: every wheel is MeguLit's. Up: only an upward wheel is (it opens MeguLit's log). */
 public static int Mode { get { return mode; } set { mode = value == All || value == Up ? value : Off; } }

 /* A line of the plugin's control socket: WHEEL 0|1|2 (core/text-paths-unity.cjs wheelHold). */
 public static bool Command(string line) {
  if (line == null || !line.StartsWith("WHEEL ")) return false;
  Mode = line.EndsWith("1") ? All : line.EndsWith("2") ? Up : Off;
  return true;
 }

 /* Whether the game must not read this Raw Input packet (a RAWINPUT as GetRawInputData returns it) in the current state. */
 public static bool Drops(byte[] rawInput, int length) {
  int held = mode, header = 8 + IntPtr.Size * 2;
  // RAWINPUTHEADER.dwType 0 is the mouse; RAWMOUSE: usFlags, (pad), usButtonFlags, usButtonData
  if (held == Off || rawInput == null || length < header + 8 || BitConverter.ToInt32(rawInput, 0) != 0) return false;
  int buttonFlags = BitConverter.ToUInt16(rawInput, header + 4), wheelDelta = BitConverter.ToInt16(rawInput, header + 6);
  if (held == All) return (buttonFlags & (WheelFlag | HorizontalWheelFlag)) != 0;
  return (buttonFlags & WheelFlag) != 0 && wheelDelta > 0;
 }

 /* Call on the thread that owns the game window (Unity's main thread). */
 public static bool Install() {
  if (hook != IntPtr.Zero) return true;
  keep = Filter;
  hook = SetWindowsHookEx(3 /* WH_GETMESSAGE */, keep, IntPtr.Zero, GetCurrentThreadId());
  return hook != IntPtr.Zero;
 }
 public static void Remove() { mode = Off; if (hook != IntPtr.Zero) { UnhookWindowsHookEx(hook); hook = IntPtr.Zero; } }

 static IntPtr Filter(int code, IntPtr wParam, IntPtr lParam) {
  try {
   // MSG: hwnd, message, wParam, lParam. Only a message being removed from the queue is the one the game will handle.
   if (code == 0 && mode != Off && (wParam.ToInt64() & 1) != 0 && Marshal.ReadInt32(lParam, IntPtr.Size) == WmInput) {
    IntPtr window = Marshal.ReadIntPtr(lParam), w = Marshal.ReadIntPtr(lParam, IntPtr.Size * 2), input = Marshal.ReadIntPtr(lParam, IntPtr.Size * 3);
    uint size = (uint)packet.Length;
    uint read = GetRawInputData(input, 0x10000003 /* RID_INPUT */, packet, ref size, (uint)(8 + IntPtr.Size * 2));
    if (read != 0xFFFFFFFFu && Drops(packet, (int)read)) {
     DefWindowProc(window, WmInput, w, input); // Windows frees the raw input packet here, as it would after the game handled it
     Marshal.WriteInt32(lParam, IntPtr.Size, 0);
    }
   }
  } catch { }
  return CallNextHookEx(IntPtr.Zero, code, wParam, lParam);
 }
}
