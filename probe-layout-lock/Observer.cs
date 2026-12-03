// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Threading;
class Observer {
    static void Main(string[] args) {
        LockTrace.Start(args[0],IntPtr.Zero,0);
        Console.OpenStandardInput().ReadByte();
        LockTrace.Sample("rm-returned");
        Thread.Sleep(750);
        LockTrace.Sample("end");
    }
}
