// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once
// ERIS renders each entry into a reusable CG layer. Its name and wrapped lines have their own
// font cursors. CG moves the whole layer on scroll, even when no text is rasterized again.
#include "YurisBacklog.h"
#include "YurisMessageHide.h"
#include <string>
#include <vector>

namespace YurisLogRows {
struct Args {
  const unsigned char *slots;
  const char *const *strings;
  const std::int64_t *numbers;
  size_t limit;

  const char *Text(int id) const {
    unsigned i = slots[id];
    return i && i < limit ? strings[i] : nullptr;
  }
  bool Int(int id, int &value) const {
    unsigned i = slots[id];
    if (!i || i >= limit || !numbers || numbers[i] < -32768 || numbers[i] > 32767) return false;
    value = (int)numbers[i]; return true;
  }
};
struct Line {
  int x, y, size, font, units;
  std::string text;
};
struct Layer {
  int x = 0, y = 0, w = 0, h = 0;
  std::vector<Line> lines;
};
struct Pending {
  char bytes[4] = {};
  int length = 0;
  bool blank = false;
};
class Page {
  static constexpr int Count = 16;
  Layer layers[Count + 1];
  YurisBacklog::Config config;
  DWORD thread = 0;
  UINT cp = 0;
  int current = 0, x = -1, y = -1, font = 0, total = 0;
  bool dirty = false;
  Pending next;
  std::vector<std::string> sent;

  int Id(const char *layer) const {
    size_t n = strlen(config.layer);
    if (!layer || _strnicmp(layer, config.layer, n) || layer[n] < '1' || layer[n] > '9') return 0;
    int i = layer[n++] - '0';
    if (layer[n] >= '0' && layer[n] <= '9') i = i * 10 + layer[n++] - '0';
    return !layer[n] && i <= Count ? i : 0;
  }
  void Clear(int id) {
    total -= (int)layers[id].lines.size(); layers[id].lines.clear(); dirty = true;
  }
  // A single validated draw may produce several passes (shadow, outline, fill).
  bool Append() {
    Layer &layer = layers[current];
    const bool half = next.length == 1;
    const std::string u = YurisNamePlate::Utf8(std::string(next.bytes, next.length), cp);
    if (u.empty() || u == "\xef\xbf\xbd") return false;
    Line *line = layer.lines.empty() ? nullptr : &layer.lines.back();
    if (line && line->y == y && line->font == font && line->text.size() + u.size() <= 180) {
      // Infer the pitch from successive cursors. The character size need not include letter spacing.
      int pitch = (line->units <= 2) ? (x - line->x) * 2 / line->units : line->size;
      if (pitch >= font && pitch <= font + 3 && (x - line->x) * 2 == pitch * line->units) {
        line->size = pitch; line->units += half ? 1 : 2; line->text += u; dirty = true;
        return true;
      }
    }
    if (total >= 48) return false;
    layer.lines.push_back({x, y, font, font, half ? 1 : 2, u});
    ++total; dirty = true;
    return true;
  }
  void Publish() {
    if (!dirty) return;
    dirty = false;
    size_t i = 0;
    for (const auto &layer : layers) {
      for (const Line &line : layer.lines) {
        int left = layer.x + line.x, top = layer.y + line.y;
        if (left < 0 || top < 0 || left >= config.w || top >= config.h) continue;
        char row[384];
        sprintf_s(row, "ToMe_ENGINE_TEXT engine=yuris ev=text role=log id=log%u x=%d y=%d size=%d canvas=%dx%d hidden=1 text=%s",
                  (unsigned)i, left, top, line.size, config.w, config.h, line.text.c_str());
        if (sent.size() == i) sent.emplace_back();
        if (sent[i] != row) { sent[i] = row; Msg::Log("%s", row); }
        ++i;
      }
    }
    while (sent.size() > i) { sent.pop_back(); Msg::Log("ToMe_ENGINE_TEXT engine=yuris ev=gone id=log%u", (unsigned)sent.size()); }
  }
public:
  bool Active() const { return thread && thread == GetCurrentThreadId(); }
  void Close() {
    if (!thread) return;
    for (auto &layer : layers) layer = Layer{};
    current = total = 0; next = {}; x = y = -1; font = 0;
    dirty = true; Publish(); thread = 0;
  }
  void Open(const YurisBacklog::Config &c, UINT codepage) {
    Close();
    if (!c.rows || (codepage != 932 && codepage != CP_UTF8)) return;
    config = c; cp = codepage; thread = GetCurrentThreadId();
  }
  void Cg(const Args &a) {
    if (!Active()) return;
    int id = Id(a.Text(0));
    if (!id) return;
    Layer &layer = layers[id];
    if (a.slots[5] || a.slots[6]) {
      Clear(id); layer = Layer{};
      int w, h;
      if (!a.Int(5, w) || !a.Int(6, h) || w < 1 || w > config.w || h < 1 || h > config.h ||
          !a.Int(3, layer.x) || !a.Int(4, layer.y)) return;
      layer.w = w; layer.h = h;
    }
    if (a.Int(3, layer.x)) dirty = true;
    if (a.Int(4, layer.y)) dirty = true;
  }
  void Call(const Args &a, int params, const char *label, bool hide) {
    if (!Active()) return;
    // These helper calls occur inside DRAW.SET, including between outline and fill passes.
    // No other script call may reuse the preceding glyph.
    if (hide && next.length && (!_stricmp(label, "es.GAIJI.MARK.SEARCH") ||
        !_stricmp(label, "es._txsize") || !_stricmp(label, "es._txcolor"))) return;
    next = {};
    if (!_stricmp(label, config.ready)) {
      current = 0; Publish(); return;
    }
    if (!_stricmp(label, config.draw)) {
      int id; current = 0; x = y = -1; font = 0;
      if (!a.Int(1, id) || id < 1 || id > Count || !layers[id].w) return;
      Clear(id); current = id; return;
    }
    if (!current || !hide) return;
    if (!_stricmp(label, "es.FONT.SIZE.SET")) {
      int w, h; font = 0;
      if (a.Int(1, w) && a.Int(2, h) && w >= 8 && w <= 128 && w == h) font = w;
    } else if (!_stricmp(label, "es.FONT.XY.SET")) {
      x = y = -1; a.Int(1, x); a.Int(2, y);
    } else if (!_stricmp(label, "es.FONT.DRAW.SET")) {
      const Layer &layer = layers[current];
      if (!font || x < 0 || y < 0 || x + font > layer.w || y + font > layer.h ||
          Id(a.Text(2 * params + 1)) != current) return;
      const char *s = a.Text(2 * params + 2);
      if (!s || (unsigned char)*s < 0x20) return;
      size_t n = YurisMessageHide::Step((unsigned char)*s, cp == CP_UTF8);
      if (n > 3 || strnlen(s, 4) != n || MultiByteToWideChar(cp, MB_ERR_INVALID_CHARS, s, (int)n, nullptr, 0) != 1) return;
      memcpy(next.bytes, s, n); next.length = (int)n;
    }
  }
  const unsigned char *Glyph(const unsigned char *ch) {
    if (!Active() || !next.length || !ch) return nullptr;
    if (strncmp((const char *)ch, next.bytes, next.length) || ch[next.length]) { next = {}; return nullptr; }
    auto blank = YurisMessageHide::Instead(ch, cp == CP_UTF8, false);
    if (!blank || (!next.blank && !Append())) { next = {}; return nullptr; }
    next.blank = true;
    return blank;
  }
};
}
