// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

// GUI fixtures can create a window long after the test process starts. Give the
// whole process tree a private desktop before any of its code runs.
internal static class RunOnTestDesktop {
    [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
    struct StartupInfo {
        public int Size;
        public string Reserved, Desktop, Title;
        public int X, Y, Width, Height, Columns, Rows, Fill, Flags;
        public short Show, ReservedSize;
        public IntPtr ReservedData, Input, Output, Error;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct ProcessInfo { public IntPtr Process, Thread; public uint Pid, Tid; }
    [StructLayout(LayoutKind.Sequential)]
    struct JobAccounting {
        public long UserTime, KernelTime, PeriodUserTime, PeriodKernelTime;
        public uint PageFaults, TotalProcesses, ActiveProcesses, TerminatedProcesses;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct JobLimits {
        public long PerProcessTime, PerJobTime;
        public uint Flags;
        public UIntPtr MinWorkingSet, MaxWorkingSet;
        public uint ActiveProcessLimit;
        public UIntPtr Affinity;
        public uint Priority, Scheduling;
        public ulong ReadOps, WriteOps, OtherOps, ReadBytes, WriteBytes, OtherBytes;
        public UIntPtr ProcessMemory, JobMemory, PeakProcessMemory, PeakJobMemory;
    }

    [DllImport("user32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
    static extern IntPtr CreateDesktop(string name, IntPtr device, IntPtr mode, uint flags, uint access, IntPtr security);
    [DllImport("user32.dll")] static extern bool CloseDesktop(IntPtr desktop);
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
    static extern bool CreateProcess(string file, StringBuilder command, IntPtr processSecurity, IntPtr threadSecurity,
        bool inherit, uint flags, IntPtr env, string cwd, ref StartupInfo startup, out ProcessInfo process);
    [DllImport("kernel32.dll")] static extern IntPtr GetStdHandle(int kind);
    [DllImport("kernel32.dll", SetLastError=true)] static extern IntPtr OpenProcess(uint access,bool inherit,uint pid);
    [DllImport("kernel32.dll", SetLastError=true)] static extern IntPtr CreateJobObject(IntPtr security, IntPtr name);
    [DllImport("kernel32.dll", SetLastError=true)]
    static extern bool SetInformationJobObject(IntPtr job, int kind, ref JobLimits limits, uint size);
    [DllImport("kernel32.dll", SetLastError=true)] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
    [DllImport("kernel32.dll", SetLastError=true)] static extern bool TerminateJobObject(IntPtr job, uint code);
    [DllImport("kernel32.dll", SetLastError=true)]
    static extern bool QueryInformationJobObject(IntPtr job, int kind, out JobAccounting info, uint size, IntPtr returned);
    [DllImport("kernel32.dll", SetLastError=true)]
    static extern bool QueryInformationJobObject(IntPtr job, int kind, [Out] byte[] info, int size, IntPtr returned);
    [DllImport("kernel32.dll", SetLastError=true)]
    static extern bool IsProcessInJob(IntPtr process, IntPtr job, out bool member);
    [DllImport("kernel32.dll", SetLastError=true)] static extern uint WaitForSingleObject(IntPtr handle, uint ms);
    [DllImport("kernel32.dll", SetLastError=true)] static extern uint ResumeThread(IntPtr thread);
    [DllImport("kernel32.dll", SetLastError=true)] static extern uint WaitForMultipleObjects(uint count,IntPtr[] handles,bool all,uint ms);
    [DllImport("kernel32.dll", SetLastError=true)] static extern bool GetExitCodeProcess(IntPtr process, out uint code);
    [DllImport("kernel32.dll")] static extern bool TerminateProcess(IntPtr process, uint code);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
    [DllImport("kernel32.dll")] static extern bool GetProcessTimes(IntPtr process, out long creation, out long exit, out long kernel, out long user);
    [DllImport("kernel32.dll")] static extern void GetSystemTimeAsFileTime(out long now);
    [DllImport("ntdll.dll")] static extern int NtQueryInformationProcess(IntPtr process, int kind, IntPtr info, int size, out int needed);

    static Win32Exception Error(string operation) {
        int code=Marshal.GetLastWin32Error();
        return new Win32Exception(code, operation+": "+new Win32Exception(code).Message);
    }

    // Quote argv for the Windows C runtime, including trailing slashes and embedded quotes.
    static string Quote(string value) {
        var result=new StringBuilder("\"");
        int slashes=0;
        foreach(char ch in value) {
            if(ch=='\\') { slashes++; continue; }
            result.Append('\\', ch=='"'?2*slashes+1:slashes).Append(ch);
            slashes=0;
        }
        return result.Append('\\',2*slashes).Append('"').ToString();
    }

    const uint KillOnClose = 0x2000, LimitActiveProcesses = 0x8;

    static void SetJobLimits(IntPtr job, uint flags) {
        var limits = new JobLimits { Flags = flags, ActiveProcessLimit = 0 };
        if (!SetInformationJobObject(job, 9, ref limits, (uint)Marshal.SizeOf(typeof(JobLimits))))
            throw Error("SetInformationJobObject");
    }

    static uint ActiveProcesses(IntPtr job) {
        JobAccounting state;
        if (!QueryInformationJobObject(job, 1, out state, (uint)Marshal.SizeOf(typeof(JobAccounting)), IntPtr.Zero))
            throw Error("Query browser job");
        return state.ActiveProcesses;
    }

    // The --type of an Edge process (renderer, gpu-process, utility ...); "browser" for the main one.
    static string ProcessType(IntPtr process) {
        IntPtr info = IntPtr.Zero;
        try {
            int needed;
            NtQueryInformationProcess(process, 60, IntPtr.Zero, 0, out needed); // ProcessCommandLineInformation
            if (needed <= 0) return "?";
            info = Marshal.AllocHGlobal(needed);
            if (NtQueryInformationProcess(process, 60, info, needed, out needed) != 0) return "?";
            string line = Marshal.PtrToStringUni(Marshal.ReadIntPtr(info, IntPtr.Size), Marshal.ReadInt16(info) / 2);
            int at = line.IndexOf("--type=");
            if (at < 0) return "browser";
            int end = line.IndexOf(' ', at);
            return line.Substring(at + 7, (end < 0 ? line.Length : end) - at - 7);
        } catch (Exception) {
            return "?";
        } finally {
            if (info != IntPtr.Zero) Marshal.FreeHGlobal(info);
        }
    }

    // CI 2026-12-10: on a busy runner the members of a terminated job took up to a
    // minute to exit. Each stop writes, per process, how long after the terminate it
    // exited, so the test log shows which processes were slow. Only written, never acted on.
    static void ReportExits(IntPtr[] members, uint[] pids, string[] types, long terminatedAt) {
        var report = new StringBuilder("BrowserJob: terminated, exit after ms (pid type ms):");
        for (int i = 0; i < members.Length; i++) {
            if (members[i] == IntPtr.Zero) continue;
            long creation, exit, kernel, user;
            string ms = GetProcessTimes(members[i], out creation, out exit, out kernel, out user)
                ? ((exit - terminatedAt) / 10000).ToString() : "?";
            report.Append(' ').Append(pids[i]).Append(' ').Append(types[i]).Append(' ').Append(ms).Append(';');
        }
        Console.Error.WriteLine(report.ToString());
    }

    static void TerminateBrowserTree(IntPtr job) {
        // TerminateJobObject can clear the PID list while msedge still holds its
        // profile database. Block new children and retain waitable handles first.
        SetJobLimits(job, KillOnClose | LimitActiveProcesses);
        uint active = ActiveProcesses(job);
        if (active == 0) return;
        // JOBOBJECT_BASIC_PROCESS_ID_LIST starts with two DWORDs, then ULONG_PTR PIDs.
        var ids = new byte[checked(8 + (int)active * IntPtr.Size)];
        if (!QueryInformationJobObject(job, 3, ids, ids.Length, IntPtr.Zero))
            throw Error("List browser job members");
        var members = new IntPtr[BitConverter.ToInt32(ids, 4)];
        var pids = new uint[members.Length];
        var types = new string[members.Length];
        try {
            for (int i = 0; i < members.Length; i++) {
                uint pid = pids[i] = BitConverter.ToUInt32(ids, 8 + i * IntPtr.Size);
                members[i] = OpenProcess(0x101000, false, pid); // SYNCHRONIZE | PROCESS_QUERY_LIMITED_INFORMATION
                if (members[i] == IntPtr.Zero) {
                    if (Marshal.GetLastWin32Error() == 87) continue; // PID exited since the snapshot.
                    throw Error("Open browser job member");
                }
                bool member;
                if (!IsProcessInJob(members[i], job, out member)) throw Error("Check browser job member");
                if (!member) { // The PID was reused outside this job.
                    CloseHandle(members[i]);
                    members[i] = IntPtr.Zero;
                    continue;
                }
                types[i] = ProcessType(members[i]);
            }
            long terminatedAt;
            GetSystemTimeAsFileTime(out terminatedAt);
            if (!TerminateJobObject(job, 2)) throw Error("Terminate browser job");
            foreach (IntPtr member in members)
                if (member != IntPtr.Zero && WaitForSingleObject(member, uint.MaxValue) != 0)
                    throw Error("Wait for browser process exit");
            ReportExits(members, pids, types, terminatedAt);
        } finally {
            foreach (IntPtr member in members) if (member != IntPtr.Zero) CloseHandle(member);
        }
    }

    // Headless Edge can hand off to another PID. EOF on the private control pipe
    // requests a forced stop even if startup never got as far as opening CDP.
    static void WaitForTree(IntPtr job, IntPtr root, IntPtr owner) {
        using (var stop = new ManualResetEvent(false)) {
            var control = new Thread(() => {
                try { Console.OpenStandardInput().ReadByte(); }
                catch (IOException) { } // The owner closed the other end.
                try { stop.Set(); }
                catch (ObjectDisposedException) { }
            });
            control.IsBackground = true;
            control.Start();
            var stopHandle = stop.SafeWaitHandle.DangerousGetHandle();
            uint wake = WaitForMultipleObjects(3, new[]{root, owner, stopHandle}, false, uint.MaxValue);
            if (wake > 2) throw Error("Wait for browser");
            if (wake == 0) {
                var cancel = new[]{owner, stopHandle};
                for (;;) {
                    if (ActiveProcesses(job) == 0) return;
                    uint result = WaitForMultipleObjects(2, cancel, false, 50);
                    if (result <= 1) break;
                    if (result != 258) throw Error("Wait for browser teardown");
                }
            }
            TerminateBrowserTree(job);
        }
    }

    static int Main(string[] args) {
        uint parentPid;
        bool waitTree = args.Length > 1 && args[1] == "--wait-tree";
        int app = waitTree ? 2 : 1;
        if(args.Length<=app || !uint.TryParse(args[0],out parentPid) || !Path.IsPathRooted(args[app])) {
            Console.Error.WriteLine("Usage: RunOnTestDesktop <parent pid> [--wait-tree] <absolute executable path> [arguments]");
            return 2;
        }
        string desktopName=null;
        IntPtr desktop=IntPtr.Zero, job=IntPtr.Zero, parent=IntPtr.Zero;
        var child=new ProcessInfo();
        bool completed=false;
        try {
            parent=OpenProcess(0x00100000,false,parentPid); // SYNCHRONIZE
            if(parent==IntPtr.Zero)throw Error("Open parent process");
            if(!waitTree) {
                desktopName="MeguLitTest-"+Guid.NewGuid().ToString("N");
                desktop=CreateDesktop(desktopName,IntPtr.Zero,IntPtr.Zero,0,0x10000000,IntPtr.Zero);
                if(desktop==IntPtr.Zero)throw Error("CreateDesktop");
            }
            job=CreateJobObject(IntPtr.Zero,IntPtr.Zero);
            if(job==IntPtr.Zero)throw Error("CreateJobObject");
            SetJobLimits(job, KillOnClose);
            var startup=new StartupInfo { Size=Marshal.SizeOf(typeof(StartupInfo)), Desktop=desktopName };
            if(!waitTree) {
                startup.Flags=0x100; // STARTF_USESTDHANDLES
                startup.Input=GetStdHandle(-10); startup.Output=GetStdHandle(-11); startup.Error=GetStdHandle(-12);
            }
            const uint CREATE_SUSPENDED=4, CREATE_NO_WINDOW=0x08000000;
            string[] commandArgs=Array.ConvertAll(args,Quote);
            var command=new StringBuilder(string.Join(" ",commandArgs,app,commandArgs.Length-app));
            if(!CreateProcess(args[app],command,IntPtr.Zero,IntPtr.Zero,!waitTree,CREATE_SUSPENDED|CREATE_NO_WINDOW,
                IntPtr.Zero,null,ref startup,out child))throw Error("CreateProcess");
            if(!AssignProcessToJobObject(job,child.Process))throw Error("AssignProcessToJobObject");
            if(ResumeThread(child.Thread)==uint.MaxValue)throw Error("ResumeThread");
            if(waitTree) {
                WaitForTree(job,child.Process,parent);
                completed=true;
                return 0;
            }
            uint signaled=WaitForMultipleObjects(2,new[]{child.Process,parent},false,uint.MaxValue);
            if(signaled==1)return 2; // parent was cancelled
            uint code;
            if(signaled!=0||!GetExitCodeProcess(child.Process,out code))
                throw Error("Wait for test process");
            completed=true;
            return unchecked((int)code);
        } catch (Win32Exception e) {
            Console.Error.WriteLine(e.Message);
            return 2;
        } finally {
            if(child.Process!=IntPtr.Zero&&!completed)TerminateProcess(child.Process,2);
            if(job!=IntPtr.Zero)CloseHandle(job);
            if(child.Thread!=IntPtr.Zero)CloseHandle(child.Thread);
            if(child.Process!=IntPtr.Zero)CloseHandle(child.Process);
            if(desktop!=IntPtr.Zero)CloseDesktop(desktop);
            if(parent!=IntPtr.Zero)CloseHandle(parent);
        }
    }
}
