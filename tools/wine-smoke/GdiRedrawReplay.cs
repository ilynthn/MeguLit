// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Reflection;
using System.Web.Script.Serialization;

// Replay the Luna output on either side of the fixture's window move through
// the same selected stream that writes hookSource to the Wine reader.
class GdiRedrawReplay {
    const BindingFlags Fields = BindingFlags.NonPublic | BindingFlags.Static;

    static int Main() {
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
        var capture = new StringWriter();
        bridge.GetField("OutTarget", Fields).SetValue(null, capture);
        var output = bridge.GetMethod("OnOutput", Fields);
        Action<string> draw = text => output.Invoke(null, new object[] {code, name, stream, text});
        const string first = "今日は図書館へ行きます。", next = "明日は海に出かけます。";
        const string multiline = "風がやんだ。\n船が見えた。";
        const string intentional = "はい。はい。";
        draw(first);
        // Intel Wine trace: ten repaints of the old page and seven of the new
        // page in a single callback while the moved window is being repainted.
        draw(String.Concat(System.Linq.Enumerable.Repeat(first, 10)) +
             String.Concat(System.Linq.Enumerable.Repeat(next, 7)));
        draw(next);
        draw(next + next + multiline + multiline);
        draw(intentional);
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
        string[] expected = {first, next, next, multiline, intentional};
        if (!System.Linq.Enumerable.SequenceEqual(pages, expected)) {
            Console.Error.WriteLine("FAIL selected GDI hookSource pages: " + json.Serialize(pages));
            return 1;
        }
        Console.WriteLine("PASS selected GDI hookSource pages across window move");
        return 0;
    }
}
