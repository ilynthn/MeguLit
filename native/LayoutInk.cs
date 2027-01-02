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
        public Rectangle Box, Ink; public int From; public string Cols; public List<Row> Cores = new List<Row>(); public double[] Colour;
        // the other colour among the ink, when there are two: a shadow broken up by the picture behind it can leave more runs than the
        // glyphs do, and only the fit against the known characters tells them apart (core/layout-calibrate.cjs fitLine)
        public string Other; public bool Bright, Tail;
    }
    const int Far = 90, Apart = 120, Near = 110, Alike = 90, PadAlong = 12, PadAcross = 3;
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
        double[] tone; bool[] second; bool bright; bool[] fill = Fill(ink, colour, na, nc, count, out tone, out second, out bright);
        for (int c = 0; c < nc; c++) if (c < band0 || c >= band1) for (int a = 0; a < na; a++) { ink[c * na + a] = false; fill[c * na + a] = false; if (second != null) second[c * na + a] = false; }
        int la = -1, ra = -1, tc = -1, bc = -1;
        for (int a = 0; a < na; a++) { bool any = false; for (int c = band0; c < band1 && !any; c++) any = ink[c * na + a]; if (any) { if (la < 0) la = a; ra = a; } }
        for (int c = band0; c < band1; c++) { int n = 0; for (int a = 0; a < na; a++) if (ink[c * na + a]) n++; if (n >= 2) { if (tc < 0) tc = c; bc = c; } }
        if (la < 0 || tc < 0) return null;
        var area = vertical ? Rectangle.FromLTRB(c0 + tc, a0 + la, c0 + bc + 1, a0 + ra + 1) : Rectangle.FromLTRB(a0 + la, c0 + tc, a0 + ra + 1, c0 + bc + 1);
        return new Row { Box = box, Ink = area, From = a0, Cols = Along(fill, na, band0, band1), Other = second == null ? null : Along(second, na, band0, band1), Bright = bright, Colour = tone };
    }
    static string Along(bool[] mask, int na, int band0, int band1) {
        var cols = new StringBuilder(na);
        for (int a = 0; a < na; a++) { bool any = false; for (int c = band0; c < band1 && !any; c++) any = mask[c * na + a]; cols.Append(any ? '1' : '0'); }
        return cols.ToString();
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
        // Each colour three times. Followed, and the box alone: a picture beside the text box can have the text's own colour (LOOPERS,
        // 2026-12-24: a white wall 90 px right of white text joined every full row, and no line of two rows fitted). The host tries both.
        // Then followed to its end only (Tail; the host asks it when neither of the two fits. 2027-01-02, grey letters on a pale paper box with grey butterflies left of them): the detector leaves out
        // the dashes and dots a row ends with, so the box alone was too short, and followed both ways the butterflies were the row's start.
        foreach (var c in centres) {
            foreach (var r in rows) {
                // the picture is gone through once for the three
                var on = Inked(px, W, H, r.Box, vertical, c);
                r.Cores.Add(Core(px, W, H, r.Box, vertical, c, on, 2.4, 2.4)); r.Cores.Add(Core(px, W, H, r.Box, vertical, c, on, .3, .3));
                var tail = Core(px, W, H, r.Box, vertical, c, on, .3, 2.4); if (tail != null) tail.Tail = true; r.Cores.Add(tail);
            }
        }
    }
    static bool OfColour(byte[] px, int p, double[] centre) { return Math.Abs(px[p] - centre[0]) + Math.Abs(px[p + 1] - centre[1]) + Math.Abs(px[p + 2] - centre[2]) <= Same; }
    // along the whole picture at the row's height: where there is ink of this colour
    static bool[] Inked(byte[] px, int W, int H, Rectangle box, bool vertical, double[] centre) {
        int limA = vertical ? H : W, limC = vertical ? W : H, c0 = Math.Max(0, vertical ? box.Left : box.Top), c1 = Math.Min(limC, vertical ? box.Right : box.Bottom); var on = new bool[limA];
        for (int a = 0; a < limA; a++) for (int c = c0; c < c1; c++) if (OfColour(px, At(a, c, vertical, W), centre)) { on[a] = true; break; }
        return on;
    }
    static Row Core(byte[] px, int W, int H, Rectangle box, bool vertical, double[] centre, bool[] on, double before, double after) {
        int limA = vertical ? H : W, limC = vertical ? W : H, c0 = Math.Max(0, vertical ? box.Left : box.Top), c1 = Math.Min(limC, vertical ? box.Right : box.Bottom);
        int b0 = Math.Max(0, vertical ? box.Top : box.Left), b1 = Math.Min(limA, vertical ? box.Bottom : box.Right); var across = new int[Math.Max(1, c1 - c0)];
        int from = -1, to = -1; for (int a = b0; a < b1; a++) if (on[a]) { if (from < 0) from = a; to = a; }
        if (from < 0) return null;
        int ahead = (int)((c1 - c0) * before), reach = (int)((c1 - c0) * after);
        for (int a = from - 1, gap = 0; a >= 0 && gap <= ahead; a--) if (on[a]) { from = a; gap = 0; } else gap++;
        for (int a = to + 1, gap = 0; a < limA && gap <= reach; a++) if (on[a]) { to = a; gap = 0; } else gap++;
        for (int a = from; a <= to; a++) for (int c = c0; c < c1; c++) if (OfColour(px, At(a, c, vertical, W), centre)) across[c - c0]++;
        int tc = -1, bc = -1; for (int c = c0; c < c1; c++) if (across[c - c0] >= 2) { if (tc < 0) tc = c; bc = c; }
        if (tc < 0) return null;
        int start = Math.Max(0, from - PadAlong), end = Math.Min(limA, to + 1 + PadAlong); var cols = new StringBuilder(end - start); for (int a = start; a < end; a++) cols.Append(on[a] ? '1' : '0');
        return new Row { Box = box, Ink = vertical ? Rectangle.FromLTRB(tc, from, bc + 1, to + 1) : Rectangle.FromLTRB(from, tc, to + 1, bc + 1), From = start, Cols = cols.ToString(), Colour = centre };
    }
    static int At(int a, int c, bool vertical, int W) { return vertical ? (a * W + c) * 4 : (c * W + a) * 4; }
    // The ink that is the glyphs' fill: of two colours among the ink, the one that leaves more separate runs along the row.
    static bool[] Fill(bool[] ink, byte[] colour, int na, int nc, int count, out double[] tone, out bool[] second, out bool bright) {
        tone = Mean(ink, colour); second = null; bright = false;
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
            if (runs > bestRuns) { second = best; bestRuns = runs; best = mask; tone = centre[q]; bright = q == 1; } else second = mask;
        }
        return best;
    }
    static double[] Mean(bool[] ink, byte[] colour) {
        var sum = new double[3]; int n = 0; for (int i = 0; i < ink.Length; i++) { if (!ink[i]) continue; n++; for (int k = 0; k < 3; k++) sum[k] += colour[i * 3 + k]; }
        for (int k = 0; k < 3; k++) sum[k] /= Math.Max(1, n); return sum;
    }
    // Does the text stand still where the picture behind it moves? (2026-12-24, a box one can see the sea through: 0.6 to 1.6 % of the
    // box changed from picture to picture, so the line never stood still for TextErase.Settle and no line was ever read.) Here only the
    // text's own colour counts: Tone is where an area holds it, in cells of 2 x 2 pixels, and Stands compares two of them in squares of
    // one character. A character that came makes 20 cells or more; the sea changed 3 of 75 at most.
    public sealed class Tone { public Rectangle Area; public int Across; public bool[] Cells; }
    public static Tone Of(byte[] px, int W, int H, Rectangle area, double[] colour) {
        area = Rectangle.Intersect(area, new Rectangle(0, 0, W, H)); int nx = area.Width / 2, ny = area.Height / 2; var t = new Tone { Area = area, Across = nx, Cells = new bool[Math.Max(0, nx * ny)] };
        for (int y = 0; y < ny; y++) for (int x = 0; x < nx; x++) {
            int n = 0; for (int q = 0; q < 4; q++) { int p = ((area.Top + y * 2 + q / 2) * W + area.Left + x * 2 + q % 2) * 4; if (Math.Abs(px[p] - colour[0]) + Math.Abs(px[p + 1] - colour[1]) + Math.Abs(px[p + 2] - colour[2]) <= Alike) n++; }
            t.Cells[y * nx + x] = n >= 2;
        }
        return t;
    }
    public static bool Stands(Tone a, Tone b, int em) {
        if (a.Area != b.Area || a.Cells.Length == 0) return false;
        int s = Math.Max(4, em / 2), nx = a.Across, ny = a.Cells.Length / nx, full = 0, moved = 0;
        for (int y0 = 0; y0 < ny; y0 += s) for (int x0 = 0; x0 < nx; x0 += s) {
            int held = 0, other = 0;
            for (int y = y0; y < Math.Min(ny, y0 + s); y++) for (int x = x0; x < Math.Min(nx, x0 + s); x++) { bool p = a.Cells[y * nx + x]; if (p) held++; if (p != b.Cells[y * nx + x]) other++; }
            full = Math.Max(full, held); moved = Math.Max(moved, other);
        }
        return full >= 8 && moved * 8 <= full;
    }
    static double Distance(byte[] colour, int i, double[] centre) { return Math.Abs(colour[i * 3] - centre[0]) + Math.Abs(colour[i * 3 + 1] - centre[1]) + Math.Abs(colour[i * 3 + 2] - centre[2]); }
    // The rows as the reader's host gets them: [{"box":[x,y,w,h],"ink":[x,y,w,h],"from":n,"cols":"0110…","other":"0111…"|null,"light":bool,"cores":[{"ink","from","cols","tail":bool,"colour":[r,g,b]}]}]
    public static List<object> Message(List<Row> rows) {
        var list = new List<object>();
        foreach (var r in rows) list.Add(new { box = new[] { r.Box.X, r.Box.Y, r.Box.Width, r.Box.Height }, ink = new[] { r.Ink.X, r.Ink.Y, r.Ink.Width, r.Ink.Height }, from = r.From, cols = r.Cols, other = r.Other, light = r.Bright, cores = r.Cores.ConvertAll(c => c == null ? null : (object)new { ink = new[] { c.Ink.X, c.Ink.Y, c.Ink.Width, c.Ink.Height }, from = c.From, cols = c.Cols, tail = c.Tail, colour = c.Colour == null ? null : new[] { (int)c.Colour[2], (int)c.Colour[1], (int)c.Colour[0] } }) });
        return list;
    }
}
