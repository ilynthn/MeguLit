// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Diagnostics;
using System.IO;
using System.IO.Pipes;

// A launcher hands off and exits. Its worker holds a real Windows delete lock
// until the owner closes the fixture pipe or terminates the process tree.
class LayoutProfileLock {
    static void Main(string[] args) {
        if (args[0] != "hold") {
            string profile = Array.Find(args, arg => arg.StartsWith("--user-data-dir=")).Substring(16);
            var self = Process.GetCurrentProcess();
            Process.Start(new ProcessStartInfo(self.MainModule.FileName, "hold " + self.Id + " \"" + profile + "\"") {
                UseShellExecute=false, CreateNoWindow=true
            });
            return;
        }
        try { Process.GetProcessById(int.Parse(args[1])).WaitForExit(); }
        catch (ArgumentException) { } // The launcher has already exited.
        string dir = Directory.CreateDirectory(Path.Combine(args[2], "Default", "DualEngine")).FullName;
        using (var pipe = new NamedPipeClientStream(".", Path.GetFileName(args[2]), PipeDirection.InOut)) {
            pipe.Connect(10000);
            using (File.Open(Path.Combine(dir, "busy.tmp"), FileMode.Create, FileAccess.Write, FileShare.None)) {
                File.WriteAllText(Path.Combine(args[2], "DevToolsActivePort"), "12345\n");
                pipe.ReadByte();
            }
        }
    }
}
