// SPDX-License-Identifier: GPL-3.0-or-later
// 2026-11-29 read-only hardware probe for core/hardware-advisor.cjs, compiled by PowerShell Add-Type (no shipped binary):
// the graphics adapters from DXGI (64-bit dedicated memory, the LUID), the dedicated memory in use per adapter from the
// performance counter \GPU Adapter Memory(*)\Dedicated Usage added by its English name (PdhAddEnglishCounter, so a Chinese or
// Japanese Windows reads it too), and the commit charge from GlobalMemoryStatusEx. Returns one line of ASCII JSON. Anything it
// cannot read is left out; it never opens a window and needs no administrator rights.
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;

public static class MeguLitHardwareProbe {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct AdapterDesc1 {
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string Description;
    public uint VendorId, DeviceId, SubSysId, Revision;
    public UIntPtr DedicatedVideoMemory, DedicatedSystemMemory, SharedSystemMemory;
    public uint LuidLow; public int LuidHigh; public uint Flags;
  }
  [StructLayout(LayoutKind.Sequential)]
  struct MemoryStatusEx {
    public uint Length, MemoryLoad;
    public ulong TotalPhys, AvailPhys, TotalPageFile, AvailPageFile, TotalVirtual, AvailVirtual, AvailExtendedVirtual;
  }
  [DllImport("dxgi.dll")] static extern int CreateDXGIFactory1(ref Guid riid, out IntPtr factory);
  [DllImport("kernel32.dll")] static extern bool GlobalMemoryStatusEx(ref MemoryStatusEx status);
  [DllImport("pdh.dll", CharSet = CharSet.Unicode)] static extern uint PdhOpenQuery(string source, IntPtr user, out IntPtr query);
  [DllImport("pdh.dll", CharSet = CharSet.Unicode)] static extern uint PdhAddEnglishCounter(IntPtr query, string path, IntPtr user, out IntPtr counter);
  [DllImport("pdh.dll")] static extern uint PdhCollectQueryData(IntPtr query);
  [DllImport("pdh.dll", CharSet = CharSet.Unicode)] static extern uint PdhGetFormattedCounterArray(IntPtr counter, uint format, ref uint size, out uint count, IntPtr items);
  [DllImport("pdh.dll")] static extern uint PdhCloseQuery(IntPtr query);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate int EnumAdapters1Fn(IntPtr self, uint index, out IntPtr adapter);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate int GetDesc1Fn(IntPtr self, out AdapterDesc1 desc);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate uint ReleaseFn(IntPtr self);
  // vtable slots: IUnknown 3, IDXGIObject 4, IDXGIFactory 5, so IDXGIFactory1::EnumAdapters1 is 12; IDXGIAdapter 3, so IDXGIAdapter1::GetDesc1 is 10
  static T Slot<T>(IntPtr self, int slot) where T : class {
    IntPtr table = Marshal.ReadIntPtr(self);
    return Marshal.GetDelegateForFunctionPointer(Marshal.ReadIntPtr(table, slot * IntPtr.Size), typeof(T)) as T;
  }
  static string Str(string s) {
    var b = new StringBuilder("\"");
    foreach (char c in s ?? "") { if (c == '"' || c == '\\') b.Append('\\').Append(c); else if (c < 0x20 || c > 0x7e) b.AppendFormat("\\u{0:x4}", (int)c); else b.Append(c); }
    return b.Append('"').ToString();
  }
  static string Luid(uint low, int high) { return "0x" + ((uint)high).ToString("X8") + "_0x" + low.ToString("X8"); }

  public static string Read() {
    var parts = new List<string>();
    var adapters = new List<string>();
    try {
      Guid iid = new Guid("770aae78-f26f-4dba-a829-253c83d1b387");
      IntPtr factory;
      if (CreateDXGIFactory1(ref iid, out factory) == 0) {
        try {
          var enumerate = Slot<EnumAdapters1Fn>(factory, 12);
          for (uint i = 0; i < 16; i++) {
            IntPtr adapter;
            if (enumerate(factory, i, out adapter) != 0) break;
            try {
              AdapterDesc1 d;
              if (Slot<GetDesc1Fn>(adapter, 10)(adapter, out d) == 0)
                adapters.Add("{\"name\":" + Str(d.Description) + ",\"vendorId\":" + d.VendorId + ",\"dedicatedMB\":" + (d.DedicatedVideoMemory.ToUInt64() >> 20) +
                  ",\"sharedMB\":" + (d.SharedSystemMemory.ToUInt64() >> 20) + ",\"luid\":" + Str(Luid(d.LuidLow, d.LuidHigh)) + ",\"software\":" + ((d.Flags & 2) != 0 ? "true" : "false") + "}");
            } finally { Slot<ReleaseFn>(adapter, 2)(adapter); }
          }
        } finally { Slot<ReleaseFn>(factory, 2)(factory); }
      }
    } catch (Exception e) { parts.Add("\"dxgiError\":" + Str(e.GetType().Name)); }
    parts.Add("\"adapters\":[" + string.Join(",", adapters) + "]");

    var used = new Dictionary<string, ulong>();
    bool counterRead = false;
    try {
      IntPtr query, counter;
      if (PdhOpenQuery(null, IntPtr.Zero, out query) == 0) {
        try {
          if (PdhAddEnglishCounter(query, "\\GPU Adapter Memory(*)\\Dedicated Usage", IntPtr.Zero, out counter) == 0 && PdhCollectQueryData(query) == 0) {
            uint size = 0, count;
            PdhGetFormattedCounterArray(counter, 0x400, ref size, out count, IntPtr.Zero);
            if (size > 0) {
              IntPtr buffer = Marshal.AllocHGlobal((int)size);
              try {
                if (PdhGetFormattedCounterArray(counter, 0x400, ref size, out count, buffer) == 0) {
                  counterRead = true;
                  // PDH_FMT_COUNTERVALUE_ITEM_W: the name pointer, then PDH_FMT_COUNTERVALUE (CStatus, then the 8-byte aligned
                  // value): on x64 the value is at 16 and an item is 24 bytes; on x86 at 8 and 16 bytes
                  int valueAt = IntPtr.Size == 8 ? 16 : 8, stride = valueAt + 8;
                  for (int i = 0; i < count; i++) {
                    IntPtr item = new IntPtr(buffer.ToInt64() + i * stride);
                    string name = Marshal.PtrToStringUni(Marshal.ReadIntPtr(item));
                    uint status = (uint)Marshal.ReadInt32(item, IntPtr.Size);
                    if (status != 0 && status != 1) continue; // PDH_CSTATUS_VALID_DATA, PDH_CSTATUS_NEW_DATA
                    long value = Marshal.ReadInt64(item, valueAt);
                    var m = Regex.Match(name ?? "", "luid_0x([0-9A-Fa-f]{8})_0x([0-9A-Fa-f]{8})");
                    if (!m.Success || value < 0) continue;
                    string key = "0x" + m.Groups[1].Value.ToUpperInvariant() + "_0x" + m.Groups[2].Value.ToUpperInvariant();
                    ulong before; used.TryGetValue(key, out before); used[key] = before + (ulong)value;
                  }
                }
              } finally { Marshal.FreeHGlobal(buffer); }
            }
          }
        } finally { PdhCloseQuery(query); }
      }
    } catch (Exception e) { parts.Add("\"pdhError\":" + Str(e.GetType().Name)); }
    if (counterRead) {
      var usage = new List<string>();
      foreach (var pair in used) usage.Add(Str(pair.Key) + ":" + (pair.Value >> 20));
      parts.Add("\"usedMB\":{" + string.Join(",", usage) + "}");
    }

    try {
      var s = new MemoryStatusEx(); s.Length = (uint)Marshal.SizeOf(typeof(MemoryStatusEx));
      if (GlobalMemoryStatusEx(ref s)) parts.Add("\"commitLimitMB\":" + (s.TotalPageFile >> 20) + ",\"commitFreeMB\":" + (s.AvailPageFile >> 20));
    } catch (Exception e) { parts.Add("\"memoryError\":" + Str(e.GetType().Name)); }
    return "{" + string.Join(",", parts) + "}";
  }
}
