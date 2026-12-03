// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Runtime.InteropServices;
using System.Diagnostics;
using System.IO;
using System.Threading;
internal static class LockTrace {
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
    static extern IntPtr CreateFile(string path, uint access, uint share, IntPtr sa, uint disposition, uint flags, IntPtr template);
    [DllImport("ntdll.dll")] static extern int NtQueryInformationFile(IntPtr file, IntPtr io, IntPtr result, uint length, int info);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
    [DllImport("kernel32.dll",SetLastError=true)] static extern IntPtr OpenProcess(uint access,bool inherit,uint pid);
    [DllImport("kernel32.dll")] static extern bool IsProcessInJob(IntPtr proc,IntPtr job,out bool member);
    [DllImport("kernel32.dll")] static extern uint WaitForSingleObject(IntPtr handle,uint ms);
    [DllImport("kernel32.dll", EntryPoint="QueryInformationJobObject",SetLastError=true)]
    static extern bool ListJob(IntPtr job,int info,IntPtr result,uint length,IntPtr used);
    public static string profile; public static IntPtr job; public static uint root;
    static string last; static readonly object sync = new object();
        [DllImport("ntdll.dll")] static extern int NtQueryInformationProcess(IntPtr p,int info,IntPtr[] buf,int size,out int used);
    static string Parent(IntPtr proc) {
        IntPtr[] values=new IntPtr[6];int used;
        if(NtQueryInformationProcess(proc,0,values,IntPtr.Size*6,out used)!=0)return "";
        int parent=(int)values[5].ToInt64();
        string name="gone";try{using(var p=Process.GetProcessById(parent)){name=p.ProcessName;}}catch{}
        return "(parent="+parent+"/"+name+")";
    }
    static string Pid(uint id) {
        string name="exited";
        try { using(var p=Process.GetProcessById((int)id)){name=p.ProcessName;} }catch {}
        var proc=OpenProcess(0x101000,false,id);
        if(proc==IntPtr.Zero)return id+"/"+name+"/?"+Marshal.GetLastWin32Error();
        bool member;
        try { return id+"/"+name+Parent(proc)+(job==IntPtr.Zero?"":IsProcessInJob(proc,job,out member)?(member?"/job":"/OUTSIDE"):"/?")+(id==root?"/root":"")+"/wait="+WaitForSingleObject(proc,0); }
        finally { CloseHandle(proc); }
    }
    static string FindOwners(string path) {
        var file=CreateFile(path,0x80,7,IntPtr.Zero,3,0,IntPtr.Zero);
        if(file==new IntPtr(-1))return "open="+Marshal.GetLastWin32Error();
        var buf=Marshal.AllocHGlobal(4096);var io=Marshal.AllocHGlobal(IntPtr.Size*2);
        try {
            int st=NtQueryInformationFile(file,io,buf,4096,47);
            if(st!=0)return "nt="+st.ToString("X8");
            string res="";
            for(int i=0;i<Marshal.ReadInt32(buf);i++) {
                uint id=(uint)Marshal.ReadIntPtr(buf,(i+1)*IntPtr.Size).ToInt64();
                if(id!=(uint)Process.GetCurrentProcess().Id)res+=" "+Pid(id);
            }
            return res;
        } finally { Marshal.FreeHGlobal(io);Marshal.FreeHGlobal(buf);CloseHandle(file); }
    }
    static string Members() {
        var buf=Marshal.AllocHGlobal(16384);
        try {
            if(!ListJob(job,3,buf,16384,IntPtr.Zero))return "err="+Marshal.GetLastWin32Error();
            var res="";
            for(int i=0;i<Marshal.ReadInt32(buf,4);i++)res+=" "+Pid((uint)Marshal.ReadIntPtr(buf,8+IntPtr.Size*i).ToInt64());
            return res;
        } finally{Marshal.FreeHGlobal(buf);}
    }
    public static void Sample(string reason) {
        if(profile==null)return;
        lock(sync) {
            string owners=FindOwners(Path.Combine(profile,"Default","Affiliation Database"));
            if(reason=="tick" && owners==last)return;
            last=owners;
            Console.Error.WriteLine("TRACE "+(job==IntPtr.Zero?"observer":"owner")+" "+Path.GetFileName(Path.GetDirectoryName(profile))+" "+DateTime.UtcNow.ToString("HH:mm:ss.ffff")+" "+reason+" owners=["+owners+"]"+(reason!="tick"&&job!=IntPtr.Zero?" members=["+Members()+"]":""));
        }
    }
    public static void Start(string dir,IntPtr j,uint r) {
        profile=dir;job=j;root=r;
        var th=new Thread(()=>{while(true){Sample("tick");Thread.Sleep(10);}});
        th.IsBackground=true;th.Start();
    }
}
