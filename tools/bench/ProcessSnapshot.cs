// SPDX-License-Identifier: GPL-3.0-or-later
// Run inside the benchmark desktop. Enumerate parent IDs once, then read
// counters only for the requested process and descendants, without WMI.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

static class ProcessSnapshot {
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct Entry {
        public uint size, usage, pid;
        public UIntPtr heap;
        public uint module, threads, parent;
        public int priority;
        public uint flags;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string name;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct Memory {
        public uint size, faults;
        public UIntPtr peakWorking, working, peakPaged, paged, peakNonpaged, nonpaged, pageFile, peakPageFile, privateBytes;
    }
    [DllImport("kernel32.dll", SetLastError=true)] static extern IntPtr CreateToolhelp32Snapshot(uint flags, uint pid);
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)] static extern bool Process32First(IntPtr handle, ref Entry entry);
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)] static extern bool Process32Next(IntPtr handle, ref Entry entry);
    [DllImport("kernel32.dll", SetLastError=true)] static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
    [DllImport("kernel32.dll", SetLastError=true)] static extern bool GetProcessTimes(IntPtr handle, out long birth, out long exit, out long kernel, out long user);
    [DllImport("kernel32.dll", SetLastError=true)] static extern bool GetProcessHandleCount(IntPtr handle, out uint handles);
    [DllImport("psapi.dll", SetLastError=true)] static extern bool GetProcessMemoryInfo(IntPtr handle, out Memory info, uint size);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);

    static bool PrintCounters(Entry entry) {
        IntPtr handle = OpenProcess(0x1000, false, entry.pid); // PROCESS_QUERY_LIMITED_INFORMATION
        if (handle == IntPtr.Zero) {
            if (Marshal.GetLastWin32Error() == 87) return false; // exited after the snapshot
            throw new Win32Exception();
        }
        try {
            Memory m;
            long birth, exit, kernel, user;
            uint handles;
            if (!GetProcessTimes(handle, out birth, out exit, out kernel, out user)) throw new Win32Exception();
            if (exit != 0) return false;
            if (!GetProcessMemoryInfo(handle, out m, (uint)Marshal.SizeOf(typeof(Memory))) ||
                !GetProcessHandleCount(handle, out handles)) throw new Win32Exception();
            Console.WriteLine("{0} {1} {2} {3} {4} {5} {6} {7}", entry.pid, entry.parent, birth,
                m.working.ToUInt64(), m.privateBytes.ToUInt64(), kernel + user, handles, entry.name);
            return true;
        } finally { CloseHandle(handle); }
    }

    static void Main(string[] args) {
        Console.OutputEncoding = new UTF8Encoding(false);
        uint root = uint.Parse(args[0]);
        var children = new Dictionary<uint, List<Entry>>();
        var work = new Queue<Entry>();
        IntPtr snapshot = CreateToolhelp32Snapshot(2, 0); // TH32CS_SNAPPROCESS
        if (snapshot == new IntPtr(-1)) throw new Win32Exception();
        try {
            var p = new Entry {size = (uint)Marshal.SizeOf(typeof(Entry))};
            if (!Process32First(snapshot, ref p)) throw new Win32Exception();
            do {
                if (p.pid == root) work.Enqueue(p);
                else {
                    List<Entry> list;
                    if (!children.TryGetValue(p.parent, out list)) children[p.parent] = list = new List<Entry>();
                    list.Add(p);
                }
            } while (Process32Next(snapshot, ref p));
            if (Marshal.GetLastWin32Error() != 18) throw new Win32Exception(); // ERROR_NO_MORE_FILES
        } finally { CloseHandle(snapshot); }
        Console.WriteLine(Stopwatch.GetTimestamp() * 1000L / Stopwatch.Frequency);
        while (work.Count != 0) {
            var p = work.Dequeue();
            List<Entry> list;
            if (PrintCounters(p) && children.TryGetValue(p.pid, out list))
                foreach (var child in list) work.Enqueue(child);
        }
    }
}
