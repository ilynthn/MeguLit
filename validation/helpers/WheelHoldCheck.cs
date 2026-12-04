// SPDX-License-Identifier: GPL-3.0-or-later
// A stand-in for a Unity game that reads the wheel from Raw Input (validation/unity-wheel-hold.test.cjs). It connects to
// MeguLit's control socket as the Unity text plugin does and hands every line to the plugin's own wheel code
// (native/unitytext/WheelHold.cs, found by reflection: a build without that file is a game with no wheel protection).
// stdin: "wheel <delta>" moves the wheel once; stdout answers "read <n>": how many wheels the game read. "quit" ends.
//        "wait-mode <n>" waits for the plugin's wheel mode and replies with the actual mode, also on timeout.
//        "key" presses a key once: "read <n>" counts the ways it reached the game (2: its Raw Input packet and its WM_KEYDOWN).
//        A key is never injected: it is always handed to the game's message filter, in both modes.
//   WheelHoldCheck <port>        the wheel is a Raw Input packet handed to the game's message filter: nothing touches the desktop
//   WheelHoldCheck <port> live   a real wheel is injected (1/120 of a notch, marked) and swallowed by a low-level mouse hook as
//                                MeguLit's ReaderPointerGate does; the game reads Raw Input behind the real message hook.
//                                A foreground program that reads Raw Input sees these wheels: CI or an explicit switch only.
using System;
using System.Diagnostics;
using System.IO;
using System.Net.Sockets;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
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
 [DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr hook, int code, IntPtr message, ref LowLevelMouse mouse);
 [DllImport("user32.dll")] static extern uint SendInput(uint count, Input[] inputs, int size);
 [DllImport("kernel32.dll")] static extern IntPtr GetModuleHandle(string name);
 const uint Mark = 0x4D474C57u;
 static readonly Type Plugin = Assembly.GetExecutingAssembly().GetType("WheelHold");
 static int read, swallowed;
 static MouseProc keep;

 static object Call(string name, params object[] args) {
  if (Plugin == null) return null;
  var types = new Type[args.Length]; for (int i = 0; i < args.Length; i++) types[i] = args[i].GetType();
  var method = Plugin.GetMethod(name, types);
  return method == null ? null : method.Invoke(null, args);
 }

 static int? CurrentMode() { return (int?)Call("get_Mode"); }

 // the game: every wheel that reaches its window procedure in a Raw Input packet is read
 protected override void WndProc(ref Message m) {
  if (m.Msg == 0xFF) {
   uint header = (uint)(8 + 2 * IntPtr.Size), size = 64; var data = new byte[64];
   uint got = GetRawInputData(m.LParam, 0x10000003, data, ref size, header);
   if (got != 0xFFFFFFFFu && BitConverter.ToInt32(data, 0) == 0 && (BitConverter.ToUInt16(data, (int)header + 4) & 0x400) != 0 &&
       BitConverter.ToUInt32(data, (int)header + 20) == Mark) read++;
  }
  base.WndProc(ref m);
 }
 static IntPtr Swallow(int code, IntPtr message, ref LowLevelMouse mouse) {
  if (code == 0 && (int)message == 0x20A && mouse.Extra.ToUInt64() == Mark) { swallowed++; return new IntPtr(1); }
  return CallNextHookEx(IntPtr.Zero, code, message, ref mouse);
 }

 static int Simulated(int delta) {
  int header = 8 + 2 * IntPtr.Size; var packet = new byte[header + 24];
  BitConverter.GetBytes((ushort)0x400).CopyTo(packet, header + 4); BitConverter.GetBytes((short)delta).CopyTo(packet, header + 6);
  return true.Equals(Call("Drops", packet, packet.Length)) ? 0 : 1;
 }
 static int KeyPress() {
  int header = 8 + 2 * IntPtr.Size; var packet = new byte[header + 16];
  BitConverter.GetBytes(1).CopyTo(packet, 0); BitConverter.GetBytes((ushort)0x1C).CopyTo(packet, header); BitConverter.GetBytes((ushort)0x0D).CopyTo(packet, header + 6);
  return (true.Equals(Call("Drops", packet, packet.Length)) ? 0 : 1) + (true.Equals(Call("DropsMessage", 0x100)) ? 0 : 1);
 }
 static int Live(int delta) {
  read = swallowed = 0;
  var input = new[] { new Input { Type = 0, Mouse = new MouseInput { Data = unchecked((uint)delta), Flags = 0x800, Extra = new UIntPtr(Mark) } } };
  SendInput(1, input, Marshal.SizeOf(typeof(Input)));
  Thread.Sleep(300);
  return swallowed == 1 ? read : -1; // -1: this desktop let no injected wheel through (a window of higher integrity has the focus)
 }

 static int Main(string[] args) {
  bool live = args.Length > 1 && args[1] == "live";
  var client = new TcpClient(); client.Connect("127.0.0.1", int.Parse(args[0]));
  string scope = args.Length > 2 ? args[2] : null;
  if (scope != null) using (var process = Process.GetCurrentProcess()) {
   string hello = UnityIl2CppWire.Packet(scope, 1, process.Id, process.StartTime.ToUniversalTime().Ticks.ToString(), "0", "hello", "");
   byte[] bytes = Encoding.UTF8.GetBytes(hello + "\n"); client.GetStream().Write(bytes, 0, bytes.Length);
  }
  var socket = new Thread(() => {
   try { using (var lines = new StreamReader(client.GetStream(), Encoding.UTF8)) {
    string line; bool capture = false;
    var scopedWheel = typeof(UnityIl2CppWire).GetMethod("TryWheel");
    while ((line = lines.ReadLine()) != null) {
     bool on;
     if (scope == null) Call("Command", line);
     else if (UnityIl2CppWire.TryControl(line, scope, out on)) { capture = on; if (!on) Call("Command", "WHEEL 0"); }
     else if (capture && scopedWheel != null) {
      object[] argsForWheel = {line, scope, 0};
      if ((bool)scopedWheel.Invoke(null, argsForWheel)) Plugin.GetProperty("Mode").SetValue(null, argsForWheel[2], null);
     }
    }
   } } catch (IOException) {}
   finally { Call("Command", "WHEEL 0"); }
  }) { IsBackground = true };
  socket.Start();
  if (live) {
   var ready = new ManualResetEvent(false); bool ok = false;
   var game = new Thread(() => {
    var window = new WheelHoldCheck(); window.CreateHandle(new CreateParams { Parent = new IntPtr(-3) });
    var devices = new[] { new Device { Page = 1, Usage = 2, Flags = 0x100 /* RIDEV_INPUTSINK */, Target = window.Handle } };
    keep = Swallow;
    ok = RegisterRawInputDevices(devices, 1, (uint)Marshal.SizeOf(typeof(Device))) && SetWindowsHookEx(14, keep, GetModuleHandle(null), 0) != IntPtr.Zero;
    Call("Install"); // the plugin does this on Unity's main thread, the thread of the game window
    ready.Set(); Application.Run();
   }) { IsBackground = true };
   game.SetApartmentState(ApartmentState.STA); game.Start(); ready.WaitOne();
   if (!ok) { Console.WriteLine("error input"); return 1; }
  }
  Console.WriteLine("ready " + (Plugin == null ? "unprotected" : "plugin"));
  string request;
  while ((request = Console.ReadLine()) != null && request != "quit")
   if (request.StartsWith("wait-mode ")) {
    int expected = int.Parse(request.Substring("wait-mode ".Length));
    SpinWait.SpinUntil(() => CurrentMode() == expected, 10000);
    Console.WriteLine("mode " + CurrentMode());
   } else if (request == "key") Console.WriteLine("read " + KeyPress());
   else if (request.StartsWith("wheel ")) { int delta = int.Parse(request.Substring(6)); Console.WriteLine("read " + (live ? Live(delta) : Simulated(delta))); }
  return 0;
 }
}
