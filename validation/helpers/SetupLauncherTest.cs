// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.IO;
using System.IO.Compression;

internal static class SetupLauncherTest
{
    private static void Require(bool condition, string description)
    {
        if (!condition) throw new Exception(description);
    }

    private static void Main(string[] args)
    {
        string scratch = Path.Combine(args[1], "独立 scratch");
        Directory.CreateDirectory(scratch);
        string extracted = null;
        using (Stream zip = File.OpenRead(args[0]))
        {
            int result = SetupLauncher.Run(zip, scratch, root =>
            {
                extracted = root;
                Require(root.StartsWith(scratch + "\\", StringComparison.OrdinalIgnoreCase), "private scratch");
                return SetupLauncher.RunRuntime(root);
            });
            Require(result == 3, "same package, install switches, quoted paths and child exit code");
        }
        Require(!Directory.Exists(extracted) && Directory.GetDirectories(scratch).Length == 0, "scratch removed after exit");

        using (Stream zip = File.OpenRead(args[0]))
        {
            try { SetupLauncher.Run(zip, scratch, _ => { throw new InvalidOperationException(); }); }
            catch (InvalidOperationException) { }
            Require(Directory.GetDirectories(scratch).Length == 0, "scratch removed after a child launch failure");
        }

        using (var zip = new MemoryStream())
        {
            using (var archive = new ZipArchive(zip, ZipArchiveMode.Create, true))
            using (var writer = new StreamWriter(archive.CreateEntry("MeguLit/../../outside.txt").Open()))
                writer.Write("escape");
            zip.Position = 0;
            try
            {
                SetupLauncher.Run(zip, scratch, _ => { throw new Exception("invalid ZIP reached setup"); });
                throw new Exception("ZIP traversal accepted");
            }
            catch (InvalidDataException) { }
            Require(!File.Exists(Path.Combine(scratch, "outside.txt")), "no writes outside extraction");
            Require(Directory.GetDirectories(scratch).Length == 0, "scratch removed on extraction error");
        }

        string stale = Path.Combine(args[1], "stale");
        string installed = Path.Combine(args[1], "custom install");
        Directory.CreateDirectory(installed);
        string exe = Path.Combine(installed, "MeguLit.exe");
        File.WriteAllText(exe, "installed build");
        Require(SetupLauncher.FindInstalled(new[] { stale, installed }) == exe, "detect existing custom install after stale record");
        Require(SetupLauncher.FindInstalled(new[] { stale, "", null }) == null, "ignore missing installs");
    }
}
