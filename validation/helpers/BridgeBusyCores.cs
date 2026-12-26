// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Diagnostics;
using System.Reflection;
using System.Threading;

// Compiled with the bridge. One core, kept busy by another thread, as on a machine where the game and the rest use every core:
// a worker below normal priority hands over a picture, then the window loop says that Alt+H was pressed.
static class BridgeBusyCores {
    static volatile bool spinning=true;
    static readonly Action<object> emit=(Action<object>)Delegate.CreateDelegate(typeof(Action<object>),
        typeof(GalWindowBridge).GetMethod("Emit",BindingFlags.NonPublic|BindingFlags.Static));
    static void Worker(ThreadStart work){
        new Thread(work){IsBackground=true,Priority=ThreadPriority.BelowNormal}.Start();
    }
    sealed class Plain:IDisposable{readonly object gate;public Plain(object g){gate=g;Monitor.Enter(g);}public void Dispose(){Monitor.Exit(gate);}}
    static void Spin(){new Thread(()=>{while(spinning){}}){IsBackground=true}.Start();}
    static int Main(string[] args){
        Console.OutputEncoding=new System.Text.UTF8Encoding(false);
        emit(new{type="warm"});
        Process.GetCurrentProcess().ProcessorAffinity=(IntPtr)1;
        var started=new ManualResetEvent(false);var clock=new Stopwatch();
        if(args[0]=="output"){
            var picture=new string('x',3500000);
            Worker(()=>{started.Set();emit(new{type="picture",data=picture});});
            started.WaitOne();Thread.Sleep(5);Spin();
            clock.Start();emit(new{type="cover"});
        }else if(args[0]=="start"){
            // the bridge's own way to hand work to a worker, called by the loop
            var hand=(Action<ThreadStart>)Delegate.CreateDelegate(typeof(Action<ThreadStart>),typeof(GalWindowBridge).GetMethod("MediaWork",BindingFlags.NonPublic|BindingFlags.Static));
            var own=ThreadPriority.Normal;
            Spin();clock.Start();hand(()=>{own=Thread.CurrentThread.Priority;started.Set();});clock.Stop();
            started.WaitOne();emit(new{type="worker",priority=own.ToString()});
        }else{
            var gate=new object();
            // "plain": an ordinary lock, to see what the priority is good for
            var hold=args[0]=="plain"?(Func<object,IDisposable>)(g=>new Plain(g)):(Func<object,IDisposable>)(g=>(IDisposable)Activator.CreateInstance(typeof(LoopLock),
                BindingFlags.NonPublic|BindingFlags.Instance,null,new[]{g},null));
            // the sleep lets the loop come to the lock while the worker has it
            Worker(()=>{using(hold(gate)){started.Set();Thread.Sleep(50);var work=Stopwatch.StartNew();while(work.ElapsedMilliseconds<60){}}});
            started.WaitOne();Spin();
            clock.Start();lock(gate){}
        }
        long waited=clock.ElapsedMilliseconds;spinning=false;
        emit(new{type="waited",ms=waited});
        Thread.Sleep(1500); // the picture is still to be written
        return 0;
    }
}
