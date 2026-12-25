// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;

// draw.lookFromPicture (core/glyph-look.cjs): how the game paints its letters, measured on two pictures of the window: one with a line of the
// game on it, and the next moment without any text. What differs inside the line's own cells is the game's text and nothing else, so
// no text has to be found and no background guessed: the letters' fill, the outline round them, how wide it is on the side a shadow does
// not fall on and on the other one, and how thick the strokes are. Only these numbers leave here, no pixels.
//  - a pixel on the way from the fill to what is behind it is a smoothed edge of the letter; one that is off that way is another colour
//    the game put there: the outline or the shadow;
//  - an outline goes round the letter, a shadow lies to the right and below: Around is the width to the left and above, Below the other.
// C# 5 (the .NET Framework csc).
public static class GlyphLook {
    public sealed class Look {
        public int[] Fill, Top, Bottom, Edge;      // rgb; Top, Bottom: of the letters' upper and lower quarter; Edge: null = none
        public double Around, Below, StemX, StemY, Em; // px of the picture; StemX: the width of upright strokes, StemY: of level ones
        public int Changed, Filled;                // pixels the text changed, and those of them in the fill
        public int[] Ground;                       // rgb: the mean colour of the picture under the characters
        public int[][] Inks;                       // for every cell, how wide and how high the letter in it is, px
    }
    const int Differs = 48, Bin = 60, Off = 60, Rings = 12;
    static int Far(int a, int b) { return Math.Abs((a >> 16 & 255) - (b >> 16 & 255)) + Math.Abs((a >> 8 & 255) - (b >> 8 & 255)) + Math.Abs((a & 255) - (b & 255)); }
    static int At(byte[] px, int i) { return px[i * 4 + 2] << 16 | px[i * 4 + 1] << 8 | px[i * 4]; }
    static int[] Rgb(int c) { return new[] { c >> 16 & 255, c >> 8 & 255, c & 255 }; }
    // how far `c` is from the straight way between two colours, and where on it (0 = from, 1 = to)
    static double Aside(int c, int from, int to, out double way) {
        double[] v = new double[3], w = new double[3]; double vv = 0, vw = 0; int[] a = Rgb(from), b = Rgb(to), p = Rgb(c);
        for (int k = 0; k < 3; k++) { v[k] = b[k] - a[k]; w[k] = p[k] - a[k]; vv += v[k] * v[k]; vw += v[k] * w[k]; }
        way = vv < 1 ? 0 : Math.Max(0, Math.Min(1, vw / vv)); double off = 0; for (int k = 0; k < 3; k++) off += Math.Abs(w[k] - way * v[k]); return off;
    }
    sealed class Group { public int N; public double Deep, R, G, B; public int Mean { get { return (int)(R / N + .5) << 16 | (int)(G / N + .5) << 8 | (int)(B / N + .5); } } }
    static void Put(Dictionary<int, Group> bins, int c, int deep) {
        int key = (c >> 19 & 31) << 10 | (c >> 11 & 31) << 5 | (c >> 3 & 31); Group g; if (!bins.TryGetValue(key, out g)) bins[key] = g = new Group();
        g.N++; g.Deep += deep; g.R += c >> 16 & 255; g.G += c >> 8 & 255; g.B += c & 255;
    }
    // the colours most of the pixels have, commonest first
    static List<Group> Groups(Dictionary<int, Group> bins, int least) {
        var all = new List<Group>(bins.Values); all.Sort((a, b) => b.N.CompareTo(a.N)); var to = new List<Group>();
        foreach (var g in all) { var near = to.Find(o => Far(o.Mean, g.Mean) < Bin); if (near == null) { if (to.Count < 24) to.Add(g); } else { near.N += g.N; near.Deep += g.Deep; near.R += g.R; near.G += g.G; near.B += g.B; } }
        to.RemoveAll(g => g.N < least); to.Sort((a, b) => b.N.CompareTo(a.N)); return to;
    }
    // chessboard distance of every pixel to the nearest one that is `on`, up to `most`
    static int[] Away(bool[] on, int w, int h, int most) {
        var d = new int[on.Length]; for (int i = 0; i < d.Length; i++) d[i] = on[i] ? 0 : most;
        for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) { int i = y * w + x, v = d[i]; if (x > 0) v = Math.Min(v, d[i - 1] + 1); if (y > 0) { v = Math.Min(v, d[i - w] + 1); if (x > 0) v = Math.Min(v, d[i - w - 1] + 1); if (x < w - 1) v = Math.Min(v, d[i - w + 1] + 1); } d[i] = v; }
        for (int y = h - 1; y >= 0; y--) for (int x = w - 1; x >= 0; x--) { int i = y * w + x, v = d[i]; if (x < w - 1) v = Math.Min(v, d[i + 1] + 1); if (y < h - 1) { v = Math.Min(v, d[i + w] + 1); if (x < w - 1) v = Math.Min(v, d[i + w + 1] + 1); if (x > 0) v = Math.Min(v, d[i + w - 1] + 1); } d[i] = v; }
        return d;
    }
    // without, with: 32bpp BGRA, W x H. cells: the line's characters on it. told: the colour the engine named for the line, -1 = none.
    // Null when too little of the text is there to say anything.
    // is the game's text there at all: as many pixels of the cells as Read asks for are another colour
    public static bool Drawn(byte[] without, byte[] with, int W, int H, List<Rectangle> cells) {
        if (cells.Count == 0 || with.Length != without.Length) return false; var sizes = cells.ConvertAll(c => Math.Max(c.Width, c.Height)); sizes.Sort(); int most = sizes[sizes.Count / 2] * 3, changed = 0;
        foreach (var c in cells) { var r = Rectangle.Intersect(c, new Rectangle(0, 0, W, H)); for (int y = r.Top; y < r.Bottom; y++) for (int x = r.Left; x < r.Right; x++) if (Far(At(without, y * W + x), At(with, y * W + x)) > Differs && ++changed >= most) return true; }
        return false;
    }
    public static List<Rectangle> Cells(string said) {
        var all = new List<Rectangle>(); foreach (string cell in (said ?? "").Split(';')) { var v = cell.Split(','); int x, y, w, h; if (v.Length == 4 && Int32.TryParse(v[0], out x) && Int32.TryParse(v[1], out y) && Int32.TryParse(v[2], out w) && Int32.TryParse(v[3], out h) && w > 0 && h > 0) all.Add(new Rectangle(x, y, w, h)); }
        return all;
    }
    // written from top to bottom: the next character stands under the one before
    static bool Down(List<Rectangle> cells) { return cells.Count > 1 && Math.Abs(cells[1].Y - cells[0].Y) * 2 >= cells[0].Height && Math.Abs(cells[1].X - cells[0].X) * 2 < cells[0].Width; }
    // The two pictures are of two moments, with another line between them: they say something only where nothing but the text is another. Letters
    // fill no more than part of their cells, and right above and below the rows (beside them, where a line runs down) little is on either picture
    public static bool Same(byte[] without, byte[] with, int W, int H, List<Rectangle> cells, bool tight = false) {
        var all = new Rectangle(0, 0, W, H); int inside = 0, changed = 0, round = 0, other = 0; bool down = Down(cells);
        foreach (var c in cells) {
            int tall = Math.Max(c.Width, c.Height), pad = Math.Max(3, tall / 5), far = pad + Math.Max(2, tall / 8); var r = Rectangle.Intersect(c, all);
            for (int y = r.Top; y < r.Bottom; y++) for (int x = r.Left; x < r.Right; x++) { inside++; if (Far(At(without, y * W + x), At(with, y * W + x)) > Differs) changed++; }
            if (!tight && down) for (int y = r.Top; y < r.Bottom; y++) for (int k = pad; k < far; k++) foreach (int x in new[] { c.Left - 1 - k, c.Right + k }) if (x >= 0 && x < W) { round++; if (Far(At(without, y * W + x), At(with, y * W + x)) > Differs) other++; }
            if (!tight && !down) for (int x = r.Left; x < r.Right; x++) for (int k = pad; k < far; k++) foreach (int y in new[] { c.Top - 1 - k, c.Bottom + k }) if (y >= 0 && y < H) { round++; if (Far(At(without, y * W + x), At(with, y * W + x)) > Differs) other++; }
        }
        return inside > 0 && changed * 10 <= inside * 8 && other * 4 <= round;
    }
    // Where the letters of a line are on its own part of a picture (null: there are none): what is another colour than before they came, or,
    // where they were there already or the whole box came with them, the borders of whatever is drawn finely there
    public static List<int> Letters(byte[] px, byte[] before, int W, int H, List<Rectangle> cells) {
        var sizes = cells.ConvertAll(c => Math.Max(c.Width, c.Height)); sizes.Sort(); int least = sizes[sizes.Count / 2] * 3, inside = 0; List<int> changed = new List<int>(), fine = new List<int>();
        foreach (var c in cells) { var r = Rectangle.Intersect(c, new Rectangle(0, 0, W, H)); for (int y = r.Top; y < r.Bottom; y++) for (int x = r.Left; x < r.Right; x++) {
            int i = y * W + x; inside++; if (before != null && Far(At(px, i), At(before, i)) > Differs) changed.Add(i); if (x + 2 < W && Far(At(px, i), At(px, i + 2)) > 150) fine.Add(i); } }
        if (changed.Count >= least && changed.Count * 10 <= inside * 6) return changed;
        return fine.Count >= least ? fine : null;
    }
    // nothing in the cells is another colour than a moment ago
    public static bool Still(byte[] was, byte[] now, int W, int H, List<Rectangle> cells) {
        int inside = 0, changed = 0; foreach (var c in cells) { var r = Rectangle.Intersect(c, new Rectangle(0, 0, W, H)); for (int y = r.Top; y < r.Bottom; y++) for (int x = r.Left; x < r.Right; x++) { inside++; if (Far(At(was, y * W + x), At(now, y * W + x)) > Differs / 2) changed++; } }
        return changed * 200 <= inside;
    }
    // half of the letters are not there any more
    public static bool Left(byte[] was, byte[] now, List<int> letters) {
        int gone = 0; foreach (int i in letters) if (Far(At(was, i), At(now, i)) > Differs) gone++;
        return gone * 2 > letters.Count;
    }
    // One black frame of the game's own (2026-12-25, S60: every now and then while its line stands): the whole of it black, and what was round the
    // letters a moment ago was not. No line has left by that
    public static bool Blackout(byte[] was, byte[] now, List<int> letters) {
        int n = was.Length / 4, lit = 0, light = 0; for (int i = 0; i < n; i++) { if (Far(At(now, i), 0) > 36) lit++; if (Far(At(was, i), 0) > 60) light++; }
        return lit * 50 <= n && (light - letters.Count) * 2 > n - letters.Count;
    }
    public static List<Rectangle> FirstRow(List<Rectangle> cells) { return cells.Count == 0 ? cells : cells.GetRange(0, Down(cells) ? cells.TakeWhile(c => Math.Abs(c.X - cells[0].X) * 2 < Math.Max(1, cells[0].Width)).Count() : cells.TakeWhile(c => Math.Abs(c.Y - cells[0].Y) * 2 < Math.Max(1, cells[0].Height)).Count()); }
    // one entry for every cell asked for: none was measured of the others
    public static int[][] Fill(int[][] inks, int all) { var to = new List<int[]>(inks); while (to.Count < all) to.Add(new[] { 0, 0 }); return to.ToArray(); }
    // tight: nothing outside the cells is looked at, there something else can stand
    public static Look Read(byte[] without, byte[] with, int W, int H, List<Rectangle> cells, int told, bool tight = false) {
        if (cells.Count == 0) return null;
        var sizes = cells.ConvertAll(c => Math.Max(c.Width, c.Height)); sizes.Sort(); int em = sizes[sizes.Count / 2]; if (em < 8) return null;
        int pad = tight ? 0 : Math.Max(3, em / 5); var area = cells[0]; foreach (var c in cells) area = Rectangle.Union(area, c);
        area = Rectangle.Intersect(Rectangle.Inflate(area, pad, pad), new Rectangle(0, 0, W, H)); int w = area.Width, h = area.Height; if (w < 8 || h < 8) return null;
        var near = new bool[w * h]; var high = new float[w * h]; // high: where in its cell's height a pixel is
        foreach (var c in cells) { var r = Rectangle.Intersect(Rectangle.Inflate(c, pad, pad), area); for (int y = r.Top; y < r.Bottom; y++) for (int x = r.Left; x < r.Right; x++) { int i = (y - area.Top) * w + x - area.Left; near[i] = true; if (c.Contains(x, y)) high[i] = (y - c.Top + .5f) / c.Height; } }
        int[] was = new int[w * h], now = new int[w * h]; var same = new bool[w * h]; int changed = 0;
        for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) { int i = y * w + x, p = (area.Top + y) * W + area.Left + x; was[i] = At(without, p); now[i] = At(with, p); if (near[i] && Far(was[i], now[i]) > Differs) changed++; else same[i] = true; }
        if (changed < em * 3) return null;
        var rim = Away(same, w, h, Rings); var bins = new Dictionary<int, Group>();
        for (int i = 0; i < now.Length; i++) if (!same[i]) Put(bins, now[i], rim[i]);
        bool run = false; var groups = Groups(bins, Math.Max(4, changed / 25)); if (groups.Count == 0) return null;
        // the fill: the engine's own word when that colour is there; else the common colour that lies deepest in what changed
        Group fill = null; if (told >= 0) foreach (var g in groups) if (Far(g.Mean, told) < 90 && (fill == null || Far(g.Mean, told) < Far(fill.Mean, told))) fill = g;
        // no word, or the letters run from one colour to another: the commonest colour, or all that is neither it nor a smoothed edge of it,
        // whichever lies deeper in what changed (an outline is outside)
        if (fill == null) {
            Group most = groups[0], rest = new Group(); double aside;
            for (int i = 0; i < now.Length; i++) if (!same[i] && Far(now[i], most.Mean) > 120 && Aside(now[i], most.Mean, was[i], out aside) > Off) { rest.N++; rest.Deep += rim[i]; rest.R += now[i] >> 16 & 255; rest.G += now[i] >> 8 & 255; rest.B += now[i] & 255; }
            fill = most; if (rest.N * 8 >= changed && rest.Deep / rest.N > most.Deep / most.N) { fill = groups.Find(g => g.N * 8 >= changed && g.Deep / g.N > most.Deep / most.N && Far(g.Mean, most.Mean) > 120); run = fill == null; if (run) fill = rest; }
        }
        int ink = fill.Mean; double way;
        // another colour round it: next to the fill, and not a smoothed edge of it
        var others = new Dictionary<int, Group>(); var body = new bool[w * h]; for (int i = 0; i < now.Length; i++) body[i] = !same[i] && Far(now[i], ink) <= Off;
        var out1 = Away(body, w, h, Rings); int beside = 0;
        for (int i = 0; i < now.Length; i++) if (!same[i] && !body[i] && out1[i] <= 3) { beside++; if (Aside(now[i], ink, was[i], out way) > Off) Put(others, now[i], 0); }
        var round = Groups(others, 1); Group edge = round.Count > 0 && round[0].N * 5 >= beside && Far(round[0].Mean, ink) > 120 ? round[0] : null;
        int line = edge == null ? -1 : edge.Mean; var look = new Look { Em = em, Changed = changed };
        // the letters: nearer to the fill than to what is round them. A fill that goes from one colour to another from top to bottom is whole then
        int filled = 0; double[] top = new double[3], low = new double[3]; int tops = 0, lows = 0; var part = new double[w * h];
        for (int i = 0; i < now.Length; i++) {
            body[i] = false; if (same[i]) continue; double off = Aside(now[i], ink, line >= 0 && rim[i] > 1 ? line : was[i], out way);
            if (line >= 0 ? Far(now[i], ink) < Far(now[i], line) && (rim[i] > 1 || Far(now[i], ink) < Far(now[i], was[i])) : way < .5) { body[i] = true; filled++; }
            part[i] = body[i] ? Math.Max(.5, 1 - way) : off > Off ? 0 : Math.Min(.5, 1 - way);
            if (!body[i] || way > .25) continue;
            var c = Rgb(now[i]); 
            if (high[i] > 0 && high[i] < .35) { tops++; for (int k = 0; k < 3; k++) top[k] += c[k]; } else if (high[i] > .7) { lows++; for (int k = 0; k < 3; k++) low[k] += c[k]; }
        }
        if (filled < em) return null;
        look.Filled = filled; look.Fill = Rgb(ink); look.Top = tops < 8 ? look.Fill : Array.ConvertAll(top, v => (int)(v / tops + .5)); look.Bottom = lows < 8 ? look.Fill : Array.ConvertAll(low, v => (int)(v / lows + .5));
        if (run) for (int k = 0; k < 3; k++) look.Fill[k] = (look.Top[k] + look.Bottom[k]) / 2; // the smoothed pixels of a small letter would grey the mean
        if (line >= 0) { look.Edge = Rgb(line); Widths(look, body, now, was, ink, line, w, h); if (look.Around < .5 && look.Below < .5) look.Edge = null; }
        var lost = new bool[w * h]; for (int i = 0; i < lost.Length; i++) lost[i] = same[i] && Far(was[i], ink) < 150;
        look.Inks = Inks(body, area, w, h, cells, pad);
        // a word set larger or smaller than the rest of its line (2026-12-25, S39): its strokes are as much thicker or thinner, and no share of `em`
        foreach (var c in cells) if (Math.Abs(Math.Max(c.Width, c.Height) - em) > em * .12) { var r = Rectangle.Intersect(c, area); for (int y = r.Top; y < r.Bottom; y++) for (int x = r.Left; x < r.Right; x++) { int i = (y - area.Top) * w + x - area.Left; part[i] = 0; lost[i] = true; } }
        look.Ground = Ground(without, W, H, cells);
        look.StemX = Stem(part, lost, w, h, em, true); look.StemY = Stem(part, lost, w, h, em, false);
        return look;
    }
    public static int[] Ground(byte[] px, int W, int H, List<Rectangle> cells) {
        double[] sum = new double[3]; double n = 0; foreach (var c in cells) { var r = Rectangle.Intersect(c, new Rectangle(0, 0, W, H)); for (int y = r.Top; y < r.Bottom; y += 2) for (int x = r.Left; x < r.Right; x += 2) { var v = Rgb(At(px, y * W + x)); for (int k = 0; k < 3; k++) sum[k] += v[k]; n++; } }
        return Array.ConvertAll(sum, v => (int)(v / Math.Max(1, n) + .5));
    }
    // a letter can stand out of its cell above and below, where nothing else is beside it; to the sides the next one begins
    static int[][] Inks(bool[] body, Rectangle area, int w, int h, List<Rectangle> cells, int pad) {
        return cells.ConvertAll(c => {
            int x0 = int.MaxValue, x1 = -1, y0 = int.MaxValue, y1 = -1;
            for (int y = Math.Max(0, c.Top - pad - area.Top); y < Math.Min(h, c.Bottom + pad - area.Top); y++) for (int x = Math.Max(0, c.Left - area.Left); x < Math.Min(w, c.Right - area.Left); x++)
                if (body[y * w + x]) { x0 = Math.Min(x0, x); x1 = Math.Max(x1, x); y0 = Math.Min(y0, y); y1 = Math.Max(y1, y); }
            return x1 < 0 ? new[] { 0, 0 } : new[] { x1 - x0 + 1, y1 - y0 + 1 };
        }).ToArray();
    }
    // how far the other colour goes from the letters, to the left and above and to the right and below: the middle one of the ways out of a
    // letter, each followed until the other colour ends (what stands farther out belongs to the next stroke)
    static void Widths(Look look, bool[] body, int[] now, int[] was, int ink, int line, int w, int h) {
        var ways = new[] { new List<double>(), new List<double>() };
        for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) {
            if (!body[y * w + x]) continue;
            for (int side = 0; side < 4; side++) { // left, up, right, down
                int dx = side == 0 ? -1 : side == 2 ? 1 : 0, dy = side == 1 ? -1 : side == 3 ? 1 : 0, nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= h || body[ny * w + nx]) continue;
                double far = 0; bool open = true;
                for (int k = 0; k < Rings; k++, nx += dx, ny += dy) {
                    if (nx < 0 || ny < 0 || nx >= w || ny >= h) break; int i = ny * w + nx; if (body[i]) { open = false; break; }
                    double way, inner; double off = Aside(now[i], was[i], line, out way);
                    if (k == 0 && Aside(now[i], ink, line, out inner) < off) way = inner; // the smoothed edge between the letter and its outline
                    else if (Far(was[i], now[i]) <= Differs || way < .1) break;
                    far += way;
                }
                if (open) ways[side / 2].Add(far); // else: it ends in another stroke
            }
        }
        for (int s = 0; s < 2; s++) { ways[s].Sort(); double v = ways[s].Count < 8 ? 0 : ways[s][ways[s].Count / 2]; if (s == 0) look.Around = v; else look.Below = v; }
    }
    // the middle thickness of the strokes a row (a column) crosses. lost: where the game's picture has nearly the fill's own colour, so that a
    // letter over it shows no difference: a stroke that ends there is cut, not thin
    static double Stem(double[] part, bool[] lost, int w, int h, int em, bool along) {
        var runs = new List<double>(); int n = along ? h : w, m = along ? w : h;
        for (int a = 0; a < n; a++) {
            double sum = 0, most = 0; bool cut = false;
            for (int b = 0; b <= m; b++) {
                int i = b == m ? -1 : along ? a * w + b : b * w + a; double v = i < 0 ? 0 : part[i];
                if (v > 0) { sum += v; most = Math.Max(most, v); continue; }
                if (most >= .6 && sum <= em * .3 && !cut && !(i >= 0 && lost[i])) runs.Add(sum);
                sum = most = 0; cut = i >= 0 && lost[i];
            }
        }
        if (runs.Count < 8) return 0; runs.Sort(); return runs[runs.Count / 2];
    }
}

// The font Windows gives a game that asks for a face this PC does not have (core/engine-font.cjs): Japanese text in MS Mincho comes out in
// MS Gothic on most of them. "" when the face is there.
public static class FontGiven {
    [DllImport("gdi32.dll", CharSet = CharSet.Unicode)] static extern IntPtr CreateFontW(int height, int width, int escapement, int orientation, int weight, uint italic, uint underline, uint strike, uint charset, uint precision, uint clip, uint quality, uint pitch, string face);
    [DllImport("gdi32.dll", CharSet = CharSet.Unicode)] static extern int GetTextFaceW(IntPtr dc, int count, StringBuilder face);
    [DllImport("gdi32.dll")] static extern IntPtr CreateCompatibleDC(IntPtr dc);
    [DllImport("gdi32.dll")] static extern IntPtr SelectObject(IntPtr dc, IntPtr value);
    [DllImport("gdi32.dll")] static extern bool DeleteDC(IntPtr dc);
    [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr value);
    const uint Japanese = 128;
    public static string For(string face) {
        if (string.IsNullOrEmpty(face) || face.Length > 31) return "";
        try { using (new FontFamily(face)) return ""; } catch (ArgumentException) { } // by its English or its Japanese name
        IntPtr dc = CreateCompatibleDC(IntPtr.Zero), font = CreateFontW(-26, 0, 0, 0, 400, 0, 0, 0, Japanese, 0, 0, 0, 0, face), old = SelectObject(dc, font);
        try { var real = new StringBuilder(64); GetTextFaceW(dc, 64, real); string name = real.ToString().TrimStart('@'); return string.Equals(name, face, StringComparison.OrdinalIgnoreCase) ? "" : name; }
        finally { SelectObject(dc, old); DeleteObject(font); DeleteDC(dc); }
    }
}
