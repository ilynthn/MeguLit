// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Web.Script.Serialization;

// Replay the Luna output on either side of the fixture's window move through
// the same selected stream that writes hookSource to the Wine reader.
class GdiRedrawReplay {
    const BindingFlags Fields = BindingFlags.NonPublic | BindingFlags.Static;
    [DllImport("user32.dll", CharSet=CharSet.Unicode)]
    static extern IntPtr CreateWindowExW(int exStyle, string cls, string title, int style,
        int x, int y, int width, int height, IntPtr parent, IntPtr menu, IntPtr instance, IntPtr param);
    [DllImport("user32.dll")] static extern bool MoveWindow(IntPtr window, int x, int y, int w, int h, bool repaint);
    [DllImport("user32.dll")] static extern bool DestroyWindow(IntPtr window);

    static int Main() {
        // A hidden fixture window gives HookBridge real Win32 move boundaries.
        var window = CreateWindowExW(0, "STATIC", "Replay", unchecked((int)0x80000000),
            0, 0, 200, 100, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero);
        if (window == IntPtr.Zero) throw new Exception("Cannot create hidden replay window");
        try { return Replay(window); } finally { DestroyWindow(window); }
    }

    static int Replay(IntPtr window) {
        var bridge = typeof(HookBridge);
        var stream = new HookBridge.ThreadParam { processId = 42, addr = 1, ctx = 2 };
        const string name = "TextOutW", code = "fixture";
        var candidate = bridge.GetNestedType("Candidate", BindingFlags.NonPublic);
        var entry = Activator.CreateInstance(candidate, true);
        candidate.GetField("tp").SetValue(entry, stream);
        candidate.GetField("name").SetValue(entry, name);
        candidate.GetField("code").SetValue(entry, code);
        ((IDictionary)bridge.GetField("Candidates", Fields).GetValue(null)).Add(stream.Key(), entry);
        bridge.GetField("Pid", Fields).SetValue(null, stream.processId);
        bridge.GetField("Selected", Fields).SetValue(null, stream.Key());
        bridge.GetField("Enabled", Fields).SetValue(null, true);
        bridge.GetField("GameWindow", Fields).SetValue(null, window);
        var capture = new StringWriter();
        bridge.GetField("OutTarget", Fields).SetValue(null, capture);
        // the text host's own; the other one takes a line read off the hook itself
        var output = bridge.GetMethod("OnOutput", Fields, null,
            new[] {typeof(string), typeof(string), typeof(HookBridge.ThreadParam), typeof(string)}, null);
        Action<string> draw = text => output.Invoke(null, new object[] {code, name, stream, text});
        const string first = "今日は図書館へ行きます。", next = "明日は海に出かけます。";
        const string multiline = "風がやんだ。\n船が見えた。";
        const string yes = "はい。", intentional = yes + yes;
        int x = 0;
        Action move = () => {
            x += 20;
            if (!MoveWindow(window, x, 0, 200, 100, false)) throw new Exception("Window move failed");
        };
        draw(first);
        move();
        // Intel Wine trace: ten repaints of the old page and seven of the new
        // page in a single callback while the moved window is being repainted.
        draw(String.Concat(System.Linq.Enumerable.Repeat(first, 10)) +
             String.Concat(System.Linq.Enumerable.Repeat(next, 7)));
        draw(next);
        move();
        draw(next + next + multiline + multiline);
        draw(multiline);
        draw(yes);
        move();
        draw(yes);
        move();
        draw(intentional);
        draw(yes);
        const string prefix = intentional + "もう一度。もう一度。";
        draw(prefix);
        // The same bytes can also be an authored page immediately after a
        // move. Its next independent frame does not confirm the inferred tail.
        draw(yes);
        move();
        draw(prefix);
        draw(first);
        // The same flanking pages with the window stationary must not cut a
        // middle page that the author wrote out in full.
        string written = first + first + next + next;
        draw(written);
        draw(next);
        draw(yes);
        draw(yes + yes + yes);
        bridge.GetMethod("DrainOutput", Fields).Invoke(null, null);
        var pages = new List<string>();
        var json = new JavaScriptSerializer();
        using (var reader = new StringReader(capture.ToString())) {
            string row;
            while ((row = reader.ReadLine()) != null) {
                var record = json.Deserialize<Dictionary<string, object>>(row);
                if (Equals(record["type"], "hookSource")) pages.Add((string)record["text"]);
            }
        }
        string[] expected = {first, next, multiline, yes, yes, intentional, yes, prefix, yes, prefix, first,
            written, next, yes, yes + yes + yes};
        if (!System.Linq.Enumerable.SequenceEqual(pages, expected)) {
            Console.Error.WriteLine("FAIL selected GDI hookSource pages: " + json.Serialize(pages));
            return 1;
        }
        Console.WriteLine("PASS selected GDI hookSource pages across window move");
        return 0;
    }
}
