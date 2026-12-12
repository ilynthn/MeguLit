// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once
#ifndef _WIN64
#include <string>
#include <vector>
#include "RealliveDrawSig.h"

// The same page caller paints both a backlog entry and the current dialogue
// on return. The two verified versions pass different foreground palette
// entries to that caller, with the same shadow. Never infer a log from the
// text, from past lines matching, or from the call site by itself.
namespace RealliveRows {
struct Layout {
  int canvas[2], text[7], name[6], ink[3], sites[3];
  bool valid() const {
    int w = canvas[0], h = canvas[1], p = text[4], q = name[4];
    return w >= 320 && h >= 240 && w <= 8192 && h <= 8192 &&
      text[0] <= w && text[2] <= w - text[0] && text[1] <= h && text[3] <= h - text[1] &&
      p >= 8 && p <= 128 && text[2] >= p && text[5] <= text[3] - p && text[6] >= p && text[6] <= text[3] &&
      name[0] <= w && name[5] <= w - name[0] && name[1] <= h && name[3] <= h - name[1] &&
      q >= 8 && q <= 128 && name[2] >= q && name[3] >= q && name[2] <= name[5] && (name[5] - name[2]) % q == 0 &&
      ink[0] > 0 && ink[0] < ink[1] && ink[2] - ink[1] == 4 &&
      sites[0] > 0 && sites[1] > 0 && sites[2] > 0 && sites[0] != sites[1] && sites[0] != sites[2] && sites[1] != sites[2];
  }
  bool matches(const RealliveDrawSig::Result &sig, DWORD base) const {
    using namespace RealliveDrawSig;
    if (!valid() || SiteKind(sig, base + sites[0]) != K_TYPE) return false;
    for (int i = 1; i <= 2; ++i) {
      DWORD va = base + sites[i];
      if (SiteOf(sig, va + 5) != va || SiteKind(sig, va) != K_NONE) return false;
    }
    return true;
  }
  static bool ints(const char *s, const char *end, int *values, int count) {
    for (int i = 0; i < count; i++) {
      if (i && (s == end || *s++ != ',')) return false;
      if (s == end || *s < '0' || *s > '9') return false;
      int v = 0;
      while (s < end && *s >= '0' && *s <= '9') {
        int digit = *s++ - '0';
        if (v > (INT_MAX - digit) / 10) return false;
        v = 10 * v + digit;
      }
      values[i] = v;
    }
    return s == end;
  }
  bool parse(const char *s, const char *end) {
    struct Field { const char *key; int *out; int n; bool set; };
    Field fields[] = {{"canvas=", canvas, 2}, {"textBox=", text, 7}, {"nameBox=", name, 6}, {"ink=", ink, 3}, {"sites=", sites, 3}};
    while (s < end) {
      while (s < end && *s == ' ') s++;
      const char *e = s;
      while (e < end && *e != ' ') e++;
      for (auto &f : fields) {
        size_t n = strlen(f.key);
        if ((size_t)(e - s) < n || memcmp(s, f.key, n)) continue;
        if (f.set || !ints(s + n, e, f.out, f.n)) return false;
        f.set = true;
      }
      s = e;
    }
    for (const auto &f : fields) if (!f.set) return false;
    return valid();
  }
};

struct Row {
  int x, y, size, next;
  std::string text;
};
struct Page {
  Layout layout{};
  bool active = false, backlog = false, open = false, pending = false, freshName = false;
  int roles = 0;
  DWORD tick = 0;
  std::vector<Row> rows;
  std::vector<std::string> sent;
  void publish() {
    if (!pending) return;
    pending = false;
    size_t i = 0;
    for (const Row &r : rows) {
      char line[760];
      sprintf_s(line, "ToMe_ENGINE_TEXT engine=reallive ev=text role=%s id=rl%u x=%d y=%d size=%d canvas=%dx%d hidden=1 text=%s",
        open ? "log" : "name", (unsigned)i, r.x, r.y, r.size, layout.canvas[0], layout.canvas[1], r.text.c_str());
      if (sent.size() == i) sent.emplace_back();
      if (sent[i] != line) { sent[i] = line; Msg::Log("%s", line); }
      ++i;
    }
    while (sent.size() > i) { sent.pop_back(); Msg::Log("ToMe_ENGINE_TEXT engine=reallive ev=gone id=rl%u", (unsigned)sent.size()); }
  }
  void flush(DWORD now) {
    if (pending && now - tick >= 12) publish();
    if (bodyPending) {
      if (now - bodyTick >= 48) publishBody(false);
      else if (bodySent != live.size()) publishBody(true);
    }
  }
  void start(bool log) {
    rows.clear();
    if (log != open) Msg::Log("ToMe_ENGINE_LOG engine=reallive ev=%s", log ? "open" : "close");
    open = log;
    pending = true;
    tick = GetTickCount();
    freshName = false;
  }
  void leave() {
    if (!open && !pending && sent.empty()) return;
    start(false);
    publish();
  }
  void configure(const Layout *next, int mask, bool log) {
    if (next && active && mask == roles && log == backlog && !memcmp(&layout, next, sizeof layout)) return;
    leave();
    showMenu(false);
    live.clear();
    bodyPending = false;
    page = 0;
    cursor = 0;
    active = next != nullptr;
    if (active) layout = *next;
    roles = mask;
    backlog = log;
  }
  bool add(int x, int y, int size, unsigned ch, const std::string &text) {
    if (text.empty() || text.size() > 4 || ch < 0x20 || x < 0 || y < 0 || x >= layout.canvas[0] || y >= layout.canvas[1]) return false;
    // Ruby may be interleaved with a run. Join only at the actual next pen,
    // and keep the game's indent and gaps even on the second line.
    Row *r = nullptr;
    for (auto &row : rows) if (row.y == y && row.size == size && row.next == x && row.text.size() < 190) { r = &row; break; }
    if (!r) {
      if (rows.size() >= 48) return false;
      rows.push_back({x, y, size, x, {}});
      r = &rows.back();
    }
    r->text += text;
    r->next += ch < 256 ? size / 2 : size;
    pending = true;
    tick = GetTickCount();
    return true;
  }
  struct Glyph { int x, y; unsigned ch; std::string text; };
  // During typing send only new pens. After a pause send the whole
  // current surface, in short chunks that fit Msg::Log. Never join pages.
  DWORD bodyTick = 0;
  unsigned page = 0;
  bool bodyPending = false;
  size_t bodySent = 0;
  unsigned typed = 0;
  void publishBody(bool typing) {
    bodyPending = typing;
    std::string pens, text;
    unsigned count = 0;
    for (const auto &g : live) if (!g.text.empty()) ++count;
    unsigned start = typing ? typed : 0, n = 0;
    for (size_t i = typing ? bodySent : 0; i < live.size(); ++i) {
      const auto &g = live[i];
      if (g.text.empty()) continue; // the string caller paints the ruby separately
      if (n) pens += ';';
      pens += std::to_string(g.x) + "," + std::to_string(g.y);
      text += g.text;
      ++n;
      if (n < 22 && start + n < count) continue;
      Msg::Log("ToMe_DRAWRUN engine=reallive line=%u at=%u n=%u%s pen=%s text=%s",
               page, start, count, typing ? " typing=1" : "", pens.c_str(), text.c_str());
      start += n;
      n = 0;
      pens.clear();
      text.clear();
    }
    bodySent = typing ? live.size() : 0;
    typed = typing ? count : 0;
  }
  std::vector<Glyph> live;
  size_t cursor = 0;
  bool menu = false;
  void showMenu(bool visible) {
    if (menu != visible) Msg::Log("ToMe_DIALOG engine=reallive visible=%d", visible ? 0 : 1);
    menu = visible;
  }
  bool draw(DWORD base, DWORD site, int kind, const unsigned char *esp, unsigned ch, const std::string &text, bool hide) {
    using namespace RealliveDrawSig;
    DWORD rva = site - base;
    if (kind == K_NONE) {
      if (rva == (DWORD)layout.sites[1] || rva == (DWORD)layout.sites[2]) { leave(); showMenu(true); }
      return hide;
    }
    int w = *(const int *)(esp + WidthAtHook), h = *(const int *)(esp + HeightAtHook);
    int x = *(const int *)(esp + XAtHook), y = *(const int *)(esp + YAtHook);
    DWORD ink = *(const DWORD *)(esp + InkAtHook) - base;
    bool shadow = *(const DWORD *)(esp + ShadowAtHook) - base == (DWORD)layout.ink[2];
    bool log = shadow && ink == (DWORD)layout.ink[1];
    bool normal = shadow && ink == (DWORD)layout.ink[0];
    bool name = kind == K_NAME || kind == K_PGNAME;
    const int *box = name ? layout.name : layout.text;
    if (x < 0 || y < 0 || x >= w || y >= h || h != box[3] ||
        (name ? w < box[2] || w > box[5] || (w - box[2]) % box[4] : w != box[2])) {
      if (kind == K_NAME || kind == K_TYPE || kind == K_PAGE) leave();
      return false;
    }
    if (name) {
      if (kind == K_NAME) {
        if (!(roles & 2) || ch < 0x20) return false;
        if (!freshName || rows.empty() || x + box[0] <= rows.front().x) start(false);
        freshName = true;
      } else if (open ? !log || !backlog : !normal || !(roles & 2)) return false;
      return add(box[0] + x, box[1] + y, box[4], ch, text);
    }
    if (kind != K_TYPE && kind != K_PAGE && kind != K_STRING) return hide;
    bool first = x == 0 && y == box[5];
    bool ruby = box[5] && y % box[6] == 0;
    if (kind == K_TYPE || kind == K_STRING) {
      if (kind == K_STRING && !ruby) return hide;
      if (first) {
        showMenu(false);
        if (!freshName) leave();
        else publish();
        freshName = false;
        live.clear();
        ++page;
        typed = 0;
        bodySent = 0;
        bodyPending = false;
      }
      // A restored page is eligible only for glyphs actually hidden on this
      // very typewriter page. A page-only load cannot erase a new line.
      if (kind == K_STRING) hide = (roles & 1) && !live.empty();
      if (page && (roles & 1) && (hide || ch == 0x8140 || ch == 0x20) && live.size() < 384) {
        live.push_back({x, y, ch, kind == K_TYPE ? text : std::string{}});
        bodyPending = true;
        bodyTick = GetTickCount();
      }
      return hide;
    }
    if (!log && !normal) { leave(); return false; }
    if (first) { showMenu(false); start(log); cursor = 0; }
    if (log != open) return false;
    if (log) return backlog && add(box[0] + x, box[1] + y, ruby ? box[5] : box[4], ch, text);
    if (!(roles & 1) || cursor >= live.size()) return false;
    const Glyph &g = live[cursor];
    if (g.x != x || g.y != y || g.ch != ch) { cursor = live.size(); return false; }
    ++cursor;
    return true;
  }
};
}
#endif
