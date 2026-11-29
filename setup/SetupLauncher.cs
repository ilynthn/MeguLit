// SPDX-License-Identifier: GPL-3.0-or-later
using Microsoft.Win32;
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Principal;
using System.Threading;
using System.Windows.Forms;

internal static class SetupLauncher
{
    private const string Package = "MeguLit.Package.zip";
    private const string App = "MeguLit.exe";
    private const string Runtime = @"setup\setup-runtime.ps1";
    private static readonly string Language = CultureInfo.CurrentUICulture.TwoLetterISOLanguageName;

    [STAThread]
    private static int Main()
    {
        Application.EnableVisualStyles();
        try
        {
            string sid = WindowsIdentity.GetCurrent().User.Value;
            using (var gate = new Mutex(false, @"Global\MeguLit.Setup." + sid))
            {
                bool acquired;
                try { acquired = gate.WaitOne(0); }
                catch (AbandonedMutexException) { acquired = true; }
                if (!acquired)
                {
                    MessageBox.Show(Text("MeguLit 安装程序已在运行", "MeguLit のセットアップは実行中です",
                        "MeguLit Setup is already running"), "MeguLit");
                    return 1;
                }
                try
                {
                    string installed = FindInstalled(InstalledRoots());
                    if (installed != null)
                    {
                        if (ConfirmOpen())
                            Process.Start(new ProcessStartInfo(installed) { WorkingDirectory = Path.GetDirectoryName(installed) });
                        return 0;
                    }
                    using (Stream zip = Assembly.GetExecutingAssembly().GetManifestResourceStream(Package))
                    {
                        if (zip == null) throw new InvalidDataException("Embedded package missing.");
                        int result = Run(zip, Path.GetTempPath(), RunRuntime);
                        if (result == 0 || result == 3) return 0;
                        if (result == 1) return 1; // The setup window handles cancellation and retry.
                        throw new InvalidOperationException("Setup exited with code " + result);
                    }
                }
                finally { gate.ReleaseMutex(); }
            }
        }
        catch (Exception e)
        {
            MessageBox.Show(Text("无法启动 MeguLit 安装程序", "MeguLit のセットアップを起動できません",
                "Could not start MeguLit Setup") + "\n\n" + e.Message, "MeguLit",
                MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 2;
        }
    }

    internal static int Run(Stream zip, string tempRoot, Func<string, int> runRuntime)
    {
        string scratch = Path.Combine(tempRoot, "MeguLit-Setup-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(scratch);
        try
        {
            string root = Path.Combine(scratch, "MeguLit");
            string prefix = root + Path.DirectorySeparatorChar;
            using (var archive = new ZipArchive(zip, ZipArchiveMode.Read, true))
            {
                foreach (var entry in archive.Entries)
                {
                    var relative = entry.FullName.Replace('/', Path.DirectorySeparatorChar);
                    string output = Path.GetFullPath(Path.Combine(scratch, relative));
                    if (!relative.StartsWith("MeguLit" + Path.DirectorySeparatorChar, StringComparison.Ordinal)
                        || relative.Contains(":") || !output.StartsWith(prefix, StringComparison.OrdinalIgnoreCase))
                        throw new InvalidDataException("Unexpected package path: " + entry.FullName);
                    if (relative.EndsWith(Path.DirectorySeparatorChar.ToString(), StringComparison.Ordinal))
                    {
                        Directory.CreateDirectory(output);
                        continue;
                    }
                    Directory.CreateDirectory(Path.GetDirectoryName(output));
                    entry.ExtractToFile(output);
                }
            }
            if (!File.Exists(Path.Combine(root, App)) || !File.Exists(Path.Combine(root, Runtime)))
                throw new InvalidDataException("The package is missing the setup runtime or MeguLit.exe.");
            return runRuntime(root);
        }
        finally
        {
            for (int attempt = 0; ; attempt++)
            {
                try { Directory.Delete(scratch, true); break; }
                catch (IOException) { if (attempt == 9) throw; }
                catch (UnauthorizedAccessException) { if (attempt == 9) throw; }
                Thread.Sleep(100);
            }
        }
    }

    internal static int RunRuntime(string root)
    {
        string powershell = Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\powershell.exe");
        var start = new ProcessStartInfo(powershell)
        {
            Arguments = "-NoProfile -ExecutionPolicy Bypass -STA -File \"" + Path.Combine(root, Runtime)
                + "\" -Root \"" + root + "\" -InstallFromPackage -FromSetupLauncher",
            WorkingDirectory = root,
            CreateNoWindow = true,
            UseShellExecute = false,
        };
        using (var child = Process.Start(start))
        {
            child.WaitForExit();
            return child.ExitCode;
        }
    }

    internal static string FindInstalled(IEnumerable<string> roots)
    {
        foreach (string root in roots)
        {
            if (String.IsNullOrWhiteSpace(root) || !Path.IsPathRooted(root)) continue;
            string exe = Path.Combine(root, App);
            if (File.Exists(exe)) return exe;
        }
        return null;
    }

    private static IEnumerable<string> InstalledRoots()
    {
        using (var key = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\MeguLit"))
        {
            if (key != null) yield return key.GetValue("InstallLocation") as string;
        }
        yield return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"Programs\MeguLit");
        yield return ShortcutRoot(Environment.SpecialFolder.Programs);
        yield return ShortcutRoot(Environment.SpecialFolder.DesktopDirectory);
    }

    private static string ShortcutRoot(Environment.SpecialFolder folder)
    {
        string path = Path.Combine(Environment.GetFolderPath(folder), "MeguLit.lnk");
        if (!File.Exists(path)) return null;
        object shell = null, shortcut = null;
        try
        {
            Type type = Type.GetTypeFromProgID("WScript.Shell");
            if (type == null) return null;
            shell = Activator.CreateInstance(type);
            shortcut = type.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { path });
            string target = shortcut.GetType().InvokeMember("TargetPath", BindingFlags.GetProperty, null, shortcut, null) as string;
            return String.Equals(Path.GetFileName(target), App, StringComparison.OrdinalIgnoreCase) ? Path.GetDirectoryName(target) : null;
        }
        catch (COMException) { return null; }
        catch (TargetInvocationException) { return null; }
        finally
        {
            if (shortcut != null) Marshal.ReleaseComObject(shortcut);
            if (shell != null) Marshal.ReleaseComObject(shell);
        }
    }

    private static string Text(string zh, string ja, string en)
    {
        return Language == "zh" ? zh : Language == "ja" ? ja : en;
    }

    private static bool ConfirmOpen()
    {
        using (var window = new Form
        {
            Text = "MeguLit",
            StartPosition = FormStartPosition.CenterScreen,
            FormBorderStyle = FormBorderStyle.FixedDialog,
            MaximizeBox = false,
            MinimizeBox = false,
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            Padding = new Padding(16),
        })
        using (var layout = new TableLayoutPanel { AutoSize = true, ColumnCount = 1, Dock = DockStyle.Fill })
        using (var buttons = new FlowLayoutPanel { AutoSize = true, FlowDirection = FlowDirection.RightToLeft, Dock = DockStyle.Fill })
        using (var open = new Button { Text = Text("打开", "開く", "Open"), DialogResult = DialogResult.OK, AutoSize = true })
        using (var close = new Button { Text = Text("关闭", "閉じる", "Close"), DialogResult = DialogResult.Cancel, AutoSize = true })
        using (var note = new Label
        {
            AutoSize = true,
            Margin = new Padding(3, 3, 3, 12),
            Text = Text("已经装好了，直接打开 MeguLit，在软件里更新",
                "MeguLit はインストール済みです。アプリを開いて更新してください",
                "MeguLit is already installed. Open the app to update it."),
        })
        {
            buttons.Controls.Add(open);
            buttons.Controls.Add(close);
            layout.Controls.Add(note);
            layout.Controls.Add(buttons);
            window.Controls.Add(layout);
            window.AcceptButton = open;
            window.CancelButton = close;
            return window.ShowDialog() == DialogResult.OK;
        }
    }
}
