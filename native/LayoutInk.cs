// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Text;

// 2026-12-23 calibrate, then hide (placement.calibrateThenHide; core/layout-calibrate.cjs): a game without a profile of its own shows
// its first lines itself, and one settled picture of each is read for where its characters are. This is the part that looks at the
// pixels: for a row of the line's text (a box from the text detection model, a column for vertical text) the ink in it and, along the
// row, which columns hold ink in the text's own fill colour. The outline round the glyphs and their drop shadow are another colour
// and are left out of that profile: with them the gaps between the glyphs close, and the gaps are what the fit takes the
// characters' cells from. Only the profile leaves here, no pixels.
//  - ink: a pixel further than 90 (sum over the channels) from a fill between the colours of its column's two ends across the row
//    (as TextErase tells a box's own colour from what is drawn on it);
//  - fill colour: the ink's pixels in two groups (k-means from the darkest and the lightest); when the groups differ, the one whose
//    profile shows more separate runs along the row is the glyphs' fill;
//  - cores: the rows once more, by one flat colour at a time (Cores). Behind a see-through box the scene comes through the row, and
//    the two groups above are then the scene's as much as the text's; the text's own colour is one of the few most of the row's
//    pixels share. Which one is the text's only the text tells: the host fits the first reading, then each of these.
//  - ink outside the detected band across the row (readings above it, the next row) is not this row's.
// C# 5 (the .NET Framework csc).
public static class LayoutInk {
    public sealed class Row {
        // Box: the detector's row; Ink: what the row's ink covers (outline and shadow included); From: the picture coordinate of
        // Cols[0] along the row (x; y for a column of vertical text); Cols: '1' where the fill colour has ink, '0' where it has none.
        public Rectangle Box, Ink; public int From; public string Cols; public List<Row> Cores = new List<Row>();
    }
    const int Far = 90, Apart = 120, Near = 110, PadAlong = 12, PadAcross = 3;
    // px: the picture, 32bpp BGRA, W x H. Null when the row has no ink.
    public static Row Read(byte[] px, int W, int H, Rectangle box, bool vertical) {
        // a = along the row, c = across it; for a column the picture is read with x and y swapped
        int limA = vertical ? H : W, limC = vertical ? W : H;
        int a0 = Math.Max(0, (vertical ? box.Top : box.Left) - PadAlong), a1 = Math.Min(limA, (vertical ? box.Bottom : box.Right) + PadAlong);
        int c0 = Math.Max(0, (vertical ? box.Left : box.Top) - PadAcross), c1 = Math.Min(limC, (vertical ? box.Right : box.Bottom) + PadAcross);
        int na = a1 - a0, nc = c1 - c0; if (na < 4 || nc < 5) return null;
        int band0 = Math.Max(0, (vertical ? box.Left : box.Top) - c0), band1 = Math.Min(nc, (vertical ? box.Right : box.Bottom) - c0);
        var ink = new bool[na * nc]; var colour = new byte[na * nc * 3]; int count = 0;
        for (int a = 0; a < na; a++) {
            double[] top = new double[3], bot = new double[3];
            for (int k = 0; k < 3; k++) {
                top[k] = (px[At(a0 + a, c0, vertical, W) + k] + px[At(a0 + a, c0 + 1, vertical, W) + k]) / 2.0;
                bot[k] = (px[At(a0 + a, c1 - 1, vertical, W) + k] + px[At(a0 + a, c1 - 2, vertical, W) + k]) / 2.0;
            }
            for (int c = 0; c < nc; c++) {
                int p = At(a0 + a, c0 + c, vertical, W), i = c * na + a; double w = (double)c / Math.Max(1, nc - 1), d = 0;
                for (int k = 0; k < 3; k++) { colour[i * 3 + k] = px[p + k]; d += Math.Abs(px[p + k] - (top[k] * (1 - w) + bot[k] * w)); }
                if (d > Far) { ink[i] = true; count++; }
            }
        }
        if (count == 0) return null;
        bool[] fill = Fill(ink, colour, na, nc, count);
        for (int c = 0; c < nc; c++) if (c < band0 || c >= band1) for (int a = 0; a < na; a++) { ink[c * na + a] = false; fill[c * na + a] = false; }
        int la = -1, ra = -1, tc = -1, bc = -1;
        for (int a = 0; a < na; a++) { bool any = false; for (int c = band0; c < band1 && !any; c++) any = ink[c * na + a]; if (any) { if (la < 0) la = a; ra = a; } }
        for (int c = band0; c < band1; c++) { int n = 0; for (int a = 0; a < na; a++) if (ink[c * na + a]) n++; if (n >= 2) { if (tc < 0) tc = c; bc = c; } }
        if (la < 0 || tc < 0) return null;
        var cols = new StringBuilder(na);
        for (int a = 0; a < na; a++) { bool any = false; for (int c = band0; c < band1 && !any; c++) any = fill[c * na + a]; cols.Append(any ? '1' : '0'); }
        var area = vertical ? Rectangle.FromLTRB(c0 + tc, a0 + la, c0 + bc + 1, a0 + ra + 1) : Rectangle.FromLTRB(a0 + la, c0 + tc, a0 + ra + 1, c0 + bc + 1);
        return new Row { Box = box, Ink = area, From = a0, Cols = cols.ToString() };
    }
    const int Same = 60, Colours = 5;
    // The colours most pixels of the rows have (steps of 32 a channel, then their mean), and the rows read by each of them: as long as
    // they really are, for the detector cuts a row at a full-width space or a bracket: followed out of the detected box both ways
    // while the next ink is close. rows[i].Cores[k] is null when that row has nothing of colour k.
    public static void Cores(byte[] px, int W, int H, List<Row> rows, bool vertical) {
        var bins = new Dictionary<int, long[]>();
        foreach (var r in rows) for (int y = Math.Max(0, r.Box.Top); y < Math.Min(H, r.Box.Bottom); y++) for (int x = Math.Max(0, r.Box.Left); x < Math.Min(W, r.Box.Right); x++) {
            int p = (y * W + x) * 4, key = (px[p] >> 5) << 10 | (px[p + 1] >> 5) << 5 | px[p + 2] >> 5; long[] bin;
            if (!bins.TryGetValue(key, out bin)) bins[key] = bin = new long[4];
            bin[0]++; for (int k = 0; k < 3; k++) bin[k + 1] += px[p + k];
        }
        var sorted = new List<long[]>(bins.Values); sorted.Sort((a, b) => b[0].CompareTo(a[0])); var centres = new List<double[]>();
        foreach (var bin in sorted) {
            if (centres.Count >= Colours) break;
            var c = new double[3]; for (int k = 0; k < 3; k++) c[k] = (double)bin[k + 1] / bin[0];
            if (!centres.Exists(o => Math.Abs(o[0] - c[0]) + Math.Abs(o[1] - c[1]) + Math.Abs(o[2] - c[2]) < Same * 2)) centres.Add(c);
        }
        foreach (var c in centres) foreach (var r in rows) r.Cores.Add(Core(px, W, H, r.Box, vertical, c));
    }
    static Row Core(byte[] px, int W, int H, Rectangle box, bool vertical, double[] centre) {
        int limA = vertical ? H : W, limC = vertical ? W : H, c0 = Math.Max(0, vertical ? box.Left : box.Top), c1 = Math.Min(limC, vertical ? box.Right : box.Bottom);
        int b0 = Math.Max(0, vertical ? box.Top : box.Left), b1 = Math.Min(limA, vertical ? box.Bottom : box.Right); var on = new bool[limA]; var across = new int[Math.Max(1, c1 - c0)];
        Func<int, int, bool> hit = (a, c) => { int p = At(a, c, vertical, W); return Math.Abs(px[p] - centre[0]) + Math.Abs(px[p + 1] - centre[1]) + Math.Abs(px[p + 2] - centre[2]) <= Same; };
        for (int a = 0; a < limA; a++) for (int c = c0; c < c1; c++) if (hit(a, c)) { on[a] = true; break; }
        int from = -1, to = -1; for (int a = b0; a < b1; a++) if (on[a]) { if (from < 0) from = a; to = a; }
        if (from < 0) return null;
        int reach = (int)((c1 - c0) * 2.4);
        for (int a = from - 1, gap = 0; a >= 0 && gap <= reach; a--) if (on[a]) { from = a; gap = 0; } else gap++;
        for (int a = to + 1, gap = 0; a < limA && gap <= reach; a++) if (on[a]) { to = a; gap = 0; } else gap++;
        for (int a = from; a <= to; a++) for (int c = c0; c < c1; c++) if (hit(a, c)) across[c - c0]++;
        int tc = -1, bc = -1; for (int c = c0; c < c1; c++) if (across[c - c0] >= 2) { if (tc < 0) tc = c; bc = c; }
        if (tc < 0) return null;
        int start = Math.Max(0, from - PadAlong), end = Math.Min(limA, to + 1 + PadAlong); var cols = new StringBuilder(end - start); for (int a = start; a < end; a++) cols.Append(on[a] ? '1' : '0');
        return new Row { Box = box, Ink = vertical ? Rectangle.FromLTRB(tc, from, bc + 1, to + 1) : Rectangle.FromLTRB(from, tc, to + 1, bc + 1), From = start, Cols = cols.ToString() };
    }
    static int At(int a, int c, bool vertical, int W) { return vertical ? (a * W + c) * 4 : (c * W + a) * 4; }
    // The ink that is the glyphs' fill: of two colours among the ink, the one that leaves more separate runs along the row.
    static bool[] Fill(bool[] ink, byte[] colour, int na, int nc, int count) {
        if (count <= 50) return (bool[])ink.Clone();
        int dark = -1, light = -1, lo = int.MaxValue, hi = -1;
        for (int i = 0; i < ink.Length; i++) { if (!ink[i]) continue; int s = colour[i * 3] + colour[i * 3 + 1] + colour[i * 3 + 2]; if (s < lo) { lo = s; dark = i; } if (s > hi) { hi = s; light = i; } }
        double[][] centre = { new double[] { colour[dark * 3], colour[dark * 3 + 1], colour[dark * 3 + 2] }, new double[] { colour[light * 3], colour[light * 3 + 1], colour[light * 3 + 2] } };
        for (int round = 0; round < 8; round++) {
            double[][] sum = { new double[3], new double[3] }; int[] n = new int[2];
            for (int i = 0; i < ink.Length; i++) { if (!ink[i]) continue; int q = Distance(colour, i, centre[0]) <= Distance(colour, i, centre[1]) ? 0 : 1; n[q]++; for (int k = 0; k < 3; k++) sum[q][k] += colour[i * 3 + k]; }
            for (int q = 0; q < 2; q++) if (n[q] > 0) for (int k = 0; k < 3; k++) centre[q][k] = sum[q][k] / n[q];
        }
        double apart = 0; for (int k = 0; k < 3; k++) apart += Math.Abs(centre[0][k] - centre[1][k]);
        if (apart <= Apart) return (bool[])ink.Clone();
        bool[] best = null; int bestRuns = -1;
        for (int q = 0; q < 2; q++) {
            var mask = new bool[ink.Length];
            for (int i = 0; i < ink.Length; i++) { if (!ink[i]) continue; double mine = Distance(colour, i, centre[q]); mask[i] = mine < Distance(colour, i, centre[1 - q]) && mine < Near; }
            int runs = 0; bool before = false;
            for (int a = 0; a < na; a++) { bool any = false; for (int c = 0; c < nc && !any; c++) any = mask[c * na + a]; if (any && !before) runs++; before = any; }
            if (runs > bestRuns) { bestRuns = runs; best = mask; }
        }
        return best;
    }
    static double Distance(byte[] colour, int i, double[] centre) { return Math.Abs(colour[i * 3] - centre[0]) + Math.Abs(colour[i * 3 + 1] - centre[1]) + Math.Abs(colour[i * 3 + 2] - centre[2]); }
    // The rows as the reader's host gets them: [{"box":[x,y,w,h],"ink":[x,y,w,h],"from":n,"cols":"0110…","cores":[{"ink","from","cols"}]}]
    public static List<object> Message(List<Row> rows) {
        var list = new List<object>();
        foreach (var r in rows) list.Add(new { box = new[] { r.Box.X, r.Box.Y, r.Box.Width, r.Box.Height }, ink = new[] { r.Ink.X, r.Ink.Y, r.Ink.Width, r.Ink.Height }, from = r.From, cols = r.Cols, cores = r.Cores.ConvertAll(c => c == null ? null : (object)new { ink = new[] { c.Ink.X, c.Ink.Y, c.Ink.Width, c.Ink.Height }, from = c.From, cols = c.Cols }) });
        return list;
    }
}
