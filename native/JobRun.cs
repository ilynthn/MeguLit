// SPDX-License-Identifier: GPL-3.0-or-later
// JobRun <memory MB> <seconds, 0 = no limit> <owner pid> <program> [arguments...]
// Runs one program inside a job object: memory is capped for the whole tree, and the tree ends when time is up, or when this process or its owner is gone.
// stdin/stdout/stderr are passed through unchanged. Used for yt-dlp and ffmpeg (services/video/contained.cjs).
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
static class JobRun {
 [StructLayout(LayoutKind.Sequential)] struct Basic { public long ProcessTime, JobTime; public uint Flags; public UIntPtr MinSet, MaxSet; public uint ActiveProcesses; public UIntPtr Affinity; public uint Priority, Scheduling; }
 [StructLayout(LayoutKind.Sequential)] struct Io { public ulong A, B, C, D, E, F; }
 [StructLayout(LayoutKind.Sequential)] struct Extended { public Basic Basic; public Io Io; public UIntPtr ProcessMemory, JobMemory, PeakProcess, PeakJob; }
 [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Startup { public int Size; public string Reserved, Desktop, Title; public int X, Y, XSize, YSize, XChars, YChars, Fill, Flags; public short Show, Reserved2; public IntPtr Reserved3, In, Out, Err; }
 [StructLayout(LayoutKind.Sequential)] struct Started { public IntPtr Process, Thread; public int ProcessId, ThreadId; }
 [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr CreateJobObject(IntPtr security, string name);
 [DllImport("kernel32.dll", SetLastError = true)] static extern bool SetInformationJobObject(IntPtr job, int kind, ref Extended info, int size);
 [DllImport("kernel32.dll", SetLastError = true)] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
 [DllImport("kernel32.dll")] static extern IntPtr GetCurrentProcess();
 [DllImport("kernel32.dll")] static extern IntPtr GetStdHandle(int which);
 [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr GetCommandLineW();
 [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool CreateProcessW(string program, System.Text.StringBuilder line, IntPtr a, IntPtr b, bool inherit, uint flags, IntPtr environment, string folder, ref Startup startup, out Started started);
 [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr OpenProcess(uint access, bool inherit, int id);
 [DllImport("kernel32.dll")] static extern uint WaitForMultipleObjects(uint count, IntPtr[] handles, bool all, uint milliseconds);
 [DllImport("kernel32.dll")] static extern bool GetExitCodeProcess(IntPtr process, out int code);

 // The program's own command line is kept exactly as the caller quoted it.
 static string Rest(string line, int skip) {
  int at = 0;
  while (skip-- > 0) {
   bool quoted = false;
   for (; at < line.Length && (quoted || line[at] != ' ' && line[at] != '\t'); at++) if (line[at] == '"') quoted = !quoted;
   while (at < line.Length && (line[at] == ' ' || line[at] == '\t')) at++;
  }
  return line.Substring(at);
 }
 static int Main(string[] args) {
  int megabytes, seconds, owner;
  if (args.Length < 4 || !int.TryParse(args[0], out megabytes) || !int.TryParse(args[1], out seconds) || !int.TryParse(args[2], out owner)) return 2;
  try {
   IntPtr parent = OpenProcess(0x00100000, false, owner), job = CreateJobObject(IntPtr.Zero, null);
   if (parent == IntPtr.Zero || job == IntPtr.Zero) return 125;
   var limits = new Extended();
   limits.Basic.Flags = 0x2000 | 0x200 | 0x400; /* KILL_ON_JOB_CLOSE | JOB_MEMORY | DIE_ON_UNHANDLED_EXCEPTION */
   limits.JobMemory = (UIntPtr)((ulong)megabytes * 1048576UL);
   if (!SetInformationJobObject(job, 9, ref limits, Marshal.SizeOf(typeof(Extended))) || !AssignProcessToJobObject(job, GetCurrentProcess())) return 125;
   var startup = new Startup { Size = Marshal.SizeOf(typeof(Startup)), Flags = 0x100, In = GetStdHandle(-10), Out = GetStdHandle(-11), Err = GetStdHandle(-12) };
   Started started;
   if (!CreateProcessW(null, new System.Text.StringBuilder(Rest(Marshal.PtrToStringUni(GetCommandLineW()), 4)), IntPtr.Zero, IntPtr.Zero, true, 0x08004000 /* no window, below normal */, IntPtr.Zero, null, ref startup, out started)) return 126;
   int code = 1;
   if (WaitForMultipleObjects(2, new[] { started.Process, parent }, false, seconds > 0 ? (uint)seconds * 1000 : 0xFFFFFFFF) == 0) GetExitCodeProcess(started.Process, out code);
   return code;
  } catch { return 125; }
 }
}
