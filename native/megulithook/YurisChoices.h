// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once
// ERIS 0.450 draws a label into a button surface before making the button interactive.
// SET supplies the phrases, not the coordinates. Match both draws and the complete
// run at the existing rasterizer. The button, its states and its events stay intact.
#include "YurisLogRows.h"

namespace YurisChoices {
class Buttons {
  struct Item {
    std::string text;
    int x = -1, y = -1;
    std::string placed;
  };
  Item items[10];
  DWORD thread = 0;
  int count = 0, button = 0, size = 0, dx = -1, dy = -1;
  UINT cp = 0;
  bool ready = false;
  size_t offset = 0;
  std::string row;

  void ResetDraw() { button = size = 0; dx = dy = -1; ready = false; offset = 0; row.clear(); }
  static bool Surface(const char *target, const char *prefix) {
    size_t n = strlen(prefix);
    if (!n || !target || _strnicmp(target, prefix, n)) return false;
    size_t i = 0;
    while (i < 10 && target[n + i] >= '0' && target[n + i] <= '9') ++i;
    return i && !target[n + i];
  }
  bool Prepare(const YurisBacklog::Config &cfg, const char *label) {
    const Item &item = items[button - 1];
    if (!size || dx < 0 || dy < 0 || item.x < 0 || item.y < 0 || !label || item.text != label) return false;
    int x = item.x + dx, y = item.y + dy;
    std::wstring chars(item.text.size(), 0);
    int n = MultiByteToWideChar(cp, MB_ERR_INVALID_CHARS, label, (int)item.text.size(), &chars[0], (int)chars.size());
    if (!n || n > 128 || x >= cfg.w || y + size > cfg.h) return false;
    int width = 0;
    for (int i = 0; i < n; ++i) {
      wchar_t c = chars[i];
      if (c <= 0x20 || c == 0x7f || (c >= 0xd800 && c < 0xe000) || c == 0x3000 || (cp == CP_UTF8 && c >= 0x80 && c < 0x800)) return false;
      width += c < 0x80 || (c >= 0xff61 && c <= 0xff9f) ? size : 2 * size;
    }
    if (width > 2 * (cfg.w - x)) return false;
    std::string text = YurisNamePlate::Utf8(item.text, cp);
    if (text.empty() || text.size() > 384) return false;
    char head[192];
    _snprintf_s(head, sizeof head, _TRUNCATE, "ToMe_ENGINE_TEXT engine=yuris ev=text role=choice id=sel%d x=%d y=%d size=%d canvas=%dx%d hidden=1 text=",
                button, x, y, size, cfg.w, cfg.h);
    row = head + text;
    return true;
  }
public:
  bool Active() const { return thread && thread == GetCurrentThreadId(); }
  void Visible(bool show) {
    for (int i = 0; i < count; ++i) {
      if (items[i].placed.empty()) continue;
      if (show) Msg::Log("%s", items[i].placed.c_str());
      else Msg::Log("ToMe_ENGINE_TEXT engine=yuris ev=gone id=sel%d", i + 1);
    }
  }
  void Close() {
    if (!thread) return;
    Visible(false);
    for (int i = 0; i < count; ++i) items[i] = {};
    ResetDraw(); count = 0; thread = 0;
  }
  void Call(const YurisBacklog::Config &cfg, const YurisLogRows::Args &a, int params, const char *label, UINT codepage, bool enabled) {
    if (!_stricmp(label, "es.SEL.SET")) {
      Close();
      if (!enabled || !cfg.choices || params < 1 || params > 10 || (codepage != 932 && codepage != CP_UTF8)) return;
      thread = GetCurrentThreadId(); cp = codepage;
      for (int k = 1; k <= params; ++k) {
        const char *s = a.Text(2 * params + k);
        if (!s || !*s) break;
        size_t len = strnlen(s, 385);
        if (len > 384) { Close(); return; }
        items[count++].text.assign(s, len);
      }
      return;
    }
    if (!thread || thread != GetCurrentThreadId()) return;
    if (!_stricmp(label, "es.SEL.QUIT") || !_stricmp(label, "es.SEL.ENDEXEC") || !_stricmp(label, "es.SEL.END") ||
        !_stricmp(label, "es.SEL.HIDE") || !_stricmp(label, "es.LOAD.INIT") || !_stricmp(label, "es.TITLE.INIT")) { Close(); return; }
    if (!enabled) { ResetDraw(); return; }
    // The button draw resolves the numeric surface before entering FONT.DRAW.
    if (button && !ready && (!_stricmp(label, "es.BT.NONONO.GET") || !_stricmp(label, "es.BT.NO.GET"))) return;
    if (button && ready && (!_stricmp(label, "es.GAIJI.MARK.SEARCH") || !_stricmp(label, "es._txsize") || !_stricmp(label, "es._txcolor"))) return;
    const int slot = params * 2 + 1;
    if (button && !ready && !_stricmp(label, "es.FONT.DRAW.SET")) {
      if (Surface(a.Text(slot), cfg.target) && Prepare(cfg, a.Text(slot + 1))) { ready = true; return; }
    }
    if (button) ResetDraw();
    if (!_stricmp(label, "es.FONT.SIZE.SET")) {
      int w, h; size = 0;
      if (a.Int(1, w) && a.Int(2, h) && w == h && w >= 8 && w <= 128) size = w;
    } else if (!_stricmp(label, "es.FONT.XY.SET")) {
      dx = dy = -1; a.Int(1, dx); a.Int(2, dy);
    } else {
      bool setX = !_stricmp(label, "es.BT.X.SET"), setY = !_stricmp(label, "es.BT.Y.SET");
      if (!setX && !setY && _stricmp(label, "es.BT.FONT.DRAW.SET")) return;
      int index; const char *layer = a.Text(slot);
      if (!layer || _stricmp(layer, cfg.choiceLayer) || !a.Int(2, index) || index < 1 || index > count) return;
      Item &item = items[index - 1];
      if (setX || setY) {
        int &axis = setX ? item.x : item.y;
        axis = -1; a.Int(3, axis);
      } else if (a.Text(slot + 2) && item.text == a.Text(slot + 2)) button = index;
    }
  }
  const unsigned char *Glyph(const unsigned char *ch) {
    if (!ready || thread != GetCurrentThreadId()) return nullptr;
    Item &item = items[button - 1];
    const size_t left = item.text.size() - offset;
    if (!ch || strnlen((const char *)ch, left + 1) != left || memcmp(ch, item.text.data() + offset, left)) {
      ResetDraw(); return nullptr;
    }
    auto blank = YurisMessageHide::Instead(ch, cp == CP_UTF8, false);
    if (!blank) { ResetDraw(); return nullptr; }
    if (item.placed != row) { Msg::Log("%s", row.c_str()); item.placed = row; }
    offset += YurisMessageHide::Step(*ch, cp == CP_UTF8);
    if (offset == item.text.size()) offset = 0; // outline and fill repeat the same run
    return blank;
  }
};
}
