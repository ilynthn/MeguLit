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
    [DllImport("kernel32.dll", SetLastError=true)] static extern uint ResumeThread(IntPtr thread);
    [DllImport("kernel32.dll", SetLastError=true)] static extern uint WaitForMultipleObjects(uint count,IntPtr[] handles,bool all,uint ms);
    [DllImport("kernel32.dll", SetLastError=true)] static extern bool GetExitCodeProcess(IntPtr process, out uint code);
    [DllImport("kernel32.dll")] static extern bool TerminateProcess(IntPtr process, uint code);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);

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

    // Headless Edge can hand off to another PID. Keep the job until all its members
    // have exited. EOF on our private control pipe also covers startup failures.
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
            bool terminating = false;
            var cancel = new[]{owner, stopHandle};
            for (;;) {
                JobAccounting state;
                if (!QueryInformationJobObject(job, 1, out state, (uint)Marshal.SizeOf(typeof(JobAccounting)), IntPtr.Zero))
                    throw Error("Query browser job");
                if (state.ActiveProcesses == 0) {LockTrace.Sample("count-zero");return;}
                if (wake != 0 && !terminating) {
                    LockTrace.Sample("before-terminate"); if (!TerminateJobObject(job, 2)) throw Error("Terminate browser job");
                    terminating = true;
                }
                if (terminating) Thread.Sleep(25);
                else {
                    uint result = WaitForMultipleObjects(2, cancel, false, 50);
                    if (result != 258 && result > 1) throw Error("Wait for browser teardown");
                    wake = result == 258 ? 0u : 1u; // WAIT_TIMEOUT: still draining naturally
                }
            }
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
            var limits=new JobLimits { Flags=0x2000 }; // JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
            if(!SetInformationJobObject(job,9,ref limits,(uint)Marshal.SizeOf(typeof(JobLimits))))
                throw Error("SetInformationJobObject");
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
                LockTrace.Start(Array.Find(args,a=>a.StartsWith("--user-data-dir=")).Substring(16),job,child.Pid); WaitForTree(job,child.Process,parent);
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
