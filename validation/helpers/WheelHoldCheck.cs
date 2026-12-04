// SPDX-License-Identifier: GPL-3.0-or-later
// Runs native/unitytext/WheelHold.cs the way the Unity plugin does, on a thread that reads the mouse from Raw Input as
// Unity does (validation/unity-wheel-hold.test.cjs). A low-level mouse hook swallows every injected wheel, as MeguLit's
// ReaderPointerGate does: the injected wheels (1/120 of a notch, marked) never reach a window of the desktop.
// Exit 0: passed. 1: failed. 3: this desktop lets no injected input through (a window of higher integrity has the focus).
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

public class WheelHoldCheck : NativeWindow {
 [StructLayout(LayoutKind.Sequential)] struct Device { public ushort Page, Usage; public uint Flags; public IntPtr Target; }
 [StructLayout(LayoutKind.Sequential)] struct LowLevelMouse { public int X, Y; public uint Data, Flags, Time; public UIntPtr Extra; }
 [StructLayout(LayoutKind.Sequential)] struct MouseInput { public int Dx, Dy; public uint Data, Flags, Time; public UIntPtr Extra; }
 [StructLayout(LayoutKind.Sequential)] struct Input { public uint Type; public MouseInput Mouse; }
 delegate IntPtr MouseProc(int code, IntPtr message, ref LowLevelMouse mouse);
 [DllImport("user32.dll", SetLastError = true)] static extern bool RegisterRawInputDevices(Device[] devices, uint count, uint size);
 [DllImport("user32.dll")] static extern uint GetRawInputData(IntPtr input, uint command, byte[] data, ref uint size, uint header);
 [DllImport("user32.dll", SetLastError = true)] static extern IntPtr SetWindowsHookEx(int id, MouseProc callback, IntPtr module, uint thread);
 [DllImport("user32.dll")] static extern bool UnhookWindowsHookEx(IntPtr hook);
 [DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr hook, int code, IntPtr message, ref LowLevelMouse mouse);
 [DllImport("user32.dll")] static extern uint SendInput(uint count, Input[] inputs, int size);
 [DllImport("kernel32.dll")] static extern IntPtr GetModuleHandle(string name);
 const uint Mark = 0x4D474C57u;
 static int swallowed, down, up;
 static MouseProc keep;

 protected override void WndProc(ref Message m) {
  if (m.Msg == 0xFF) {
   uint header = (uint)(8 + 2 * IntPtr.Size), size = 64; var data = new byte[64];
   uint read = GetRawInputData(m.LParam, 0x10000003, data, ref size, header);
   if (read != 0xFFFFFFFFu && BitConverter.ToInt32(data, 0) == 0 && (BitConverter.ToUInt16(data, (int)header + 4) & 0x400) != 0 &&
       BitConverter.ToUInt32(data, (int)header + 20) == Mark) { if (BitConverter.ToInt16(data, (int)header + 6) > 0) up++; else down++; }
  }
  base.WndProc(ref m);
 }
 static IntPtr Swallow(int code, IntPtr message, ref LowLevelMouse mouse) {
  if (code == 0 && (int)message == 0x20A && mouse.Extra.ToUInt64() == Mark) { swallowed++; return new IntPtr(1); }
  return CallNextHookEx(IntPtr.Zero, code, message, ref mouse);
 }
 static void Inject(int delta) {
  var input = new[] { new Input { Type = 0, Mouse = new MouseInput { Data = unchecked((uint)delta), Flags = 0x800, Extra = new UIntPtr(Mark) } } };
  var thread = new Thread(() => SendInput(1, input, Marshal.SizeOf(typeof(Input)))) { IsBackground = true }; thread.Start();
 }
 static bool Logic() {
  return !WheelHold.Drops(WheelHold.Off, 0x400, -1) && !WheelHold.Drops(WheelHold.Off, 0x400, 1) &&
   WheelHold.Drops(WheelHold.All, 0x400, -1) && WheelHold.Drops(WheelHold.All, 0x400, 1) && WheelHold.Drops(WheelHold.All, 0x800, 1) &&
   !WheelHold.Drops(WheelHold.All, 0x001, 0) && !WheelHold.Drops(WheelHold.All, 0, 0) &&
   WheelHold.Drops(WheelHold.Up, 0x400, 1) && !WheelHold.Drops(WheelHold.Up, 0x400, -1) && !WheelHold.Drops(WheelHold.Up, 0x800, 1);
 }

 [STAThread] static int Main() {
  if (!Logic()) { Console.WriteLine("{\"logic\":false}"); return 1; }
  WheelHold.Mode = 7; if (WheelHold.Mode != WheelHold.Off) { Console.WriteLine("{\"logic\":false,\"mode\":7}"); return 1; }
  var window = new WheelHoldCheck(); window.CreateHandle(new CreateParams { Parent = new IntPtr(-3) });
  var devices = new[] { new Device { Page = 1, Usage = 2, Flags = 0x100 /* RIDEV_INPUTSINK */, Target = window.Handle } };
  if (!RegisterRawInputDevices(devices, 1, (uint)Marshal.SizeOf(typeof(Device)))) { Console.WriteLine("{\"logic\":true,\"error\":\"raw input\"}"); return 1; }
  keep = Swallow; var hook = SetWindowsHookEx(14, keep, GetModuleHandle(null), 0);
  if (hook == IntPtr.Zero || !WheelHold.Install()) { Console.WriteLine("{\"logic\":true,\"error\":\"hook\"}"); return 1; }
  // each phase: the hold state, then two wheels down and two up, 100 ms apart, read 300 ms after the last
  int[] modes = { WheelHold.Off, WheelHold.All, WheelHold.Up, WheelHold.Off };
  var seen = new List<string>(); int phase = 0, tick = 0, result = 0;
  var timer = new System.Windows.Forms.Timer { Interval = 100 };
  timer.Tick += (s, e) => {
   if (tick == 0) { WheelHold.Mode = modes[phase]; swallowed = down = up = 0; }
   if (tick < 4) Inject(tick < 2 ? -1 : 1);
   if (++tick < 8) return;
   seen.Add("{\"mode\":" + modes[phase] + ",\"swallowed\":" + swallowed + ",\"down\":" + down + ",\"up\":" + up + "}");
   int wantDown = modes[phase] == WheelHold.All ? 0 : 2, wantUp = modes[phase] == WheelHold.Off ? 2 : 0;
   if (phase == 0 && swallowed == 0 && down == 0 && up == 0) result = 3;
   else if (swallowed != 4 || down != wantDown || up != wantUp) result = 1;
   tick = 0;
   if (++phase == modes.Length || result != 0) { timer.Stop(); Application.ExitThread(); }
  };
  timer.Start(); Application.Run();
  WheelHold.Remove(); UnhookWindowsHookEx(hook);
  Console.WriteLine("{\"logic\":true,\"phases\":[" + String.Join(",", seen.ToArray()) + "]}");
  return result;
 }
}
