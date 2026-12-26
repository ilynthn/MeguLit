// SPDX-License-Identifier: GPL-3.0-or-later
// FVP (FAVORITE), a game nobody calibrated (draw.engineBody, control file "srcHide=<mask> body=1"): the dialogue is laid out by the game
// as written, its characters go into the slot's picture as empty ones, and each one's place goes to the reader (FvpBodySig.h).
//
// Which slot is the dialogue is the script's own word: it puts each line into the game's backlog and then prints that same line. A slot
// that prints anything else (the name, options, menus) is drawn by the game; one that prints a line read back from the backlog is the
// backlog's page. A loaded save prints nothing: its slots are filled and drawn again, right after its backlog was read back, so the slot that
// says what a row of that backlog says is the dialogue. The typewriter and the game's own waiting go on as they were: they work on the picture's rows, empty or not.
#pragma once
#ifndef _WIN64
#include <windows.h>
#include <map>
#include <set>
#include "FvpBodySig.h"
#include "EngineBodyRows.h"
#include "EngineBodyControl.h"
#include "BodyAway.h"
#ifndef FVP_BODY_NO_HOOK
#include "MinHook.h"
#endif
namespace FvpBody {
using namespace FvpBodySig;
typedef std::vector<WORD> Text;
enum { MaxChars = 1500, Unseen = 150, Settled = 3 };
template <class T> static T Read(uintptr_t at) { return *(const T *)at; }
struct Offsets { unsigned app, slots, words, wordsEnd, styles, stylesEnd, queue, queueEnd, width, height, penX, penY, originX, originY, waiting, skip; };
static std::string Utf8(WORD c) {
  const char s[2] = {(char)(c >> 8), (char)c}; wchar_t w[4]; char out[16]; const int skip = c > 0xff ? 0 : 1;
  const int n = MultiByteToWideChar(932, MB_ERR_INVALID_CHARS, s + skip, 2 - skip, w, 4); if (n <= 0 || w[0] < 0x20) return "";
  if (w[0] == L' ') w[0] = 0x3000;
  const int k = WideCharToMultiByte(CP_UTF8, 0, w, n, out, sizeof out, nullptr, nullptr); return std::string(out, k > 0 ? k : 0);
}
// a script string as the slot keeps it: one word a character
static Text Split(const char *s) {
  Text out; if (s) for (const unsigned char *p = (const unsigned char *)s; *p && out.size() < 4 * MaxChars; p++) { const bool lead = (*p >= 0x81 && *p <= 0x9f) || (*p >= 0xe0 && *p <= 0xfc); if (lead && p[1]) { out.push_back((WORD)(p[0] << 8 | p[1])); p++; } else out.push_back(*p); }
  return out;
}
struct Page {
  Offsets o{};
  int mask = 0;
  struct Spot { long x = 0, y = 0; int width = 0, height = 0, still = 0; bool ok = false; };
  std::map<uintptr_t, Spot> spots;
  Text armed, line;                         // the text just put into the backlog; the dialogue on screen
  std::set<Text> loaded;                    // the backlog of the save being loaded, until the next picture
  std::set<Text> taken; std::set<uintptr_t> logs; bool logOpen = false; BodyAway::Absence logGone;
  uintptr_t body = 0, laying = 0; BodyAway::Absence gone;
  bool hidden = false, refused = false, owed = false, up = false, shut = false, look = false; // look: the hide just went on, is the slot on the screen? owed: laid out without points and not handed over
  struct Item { std::string text; bool above; }; std::vector<Item> items;
  struct Pen { long x, y, w; bool above; }; std::vector<Pen> pens;
  struct Over { int first, n; std::string text; }; std::vector<Over> readings;
  int size = 0; unsigned rgb = 0, message = 0; bool told = false; long toldX = 0, toldY = 0;

  Text words(uintptr_t slot) const { const uintptr_t a = Read<DWORD>(slot + o.words), b = Read<DWORD>(slot + o.wordsEnd); return !a || b < a || (b - a) / 2 > 4 * MaxChars ? Text() : Text((const WORD *)a, (const WORD *)b); }
  // what one print wrote: its style mark, the text, the end of the row
  static Text printed(const Text &w) { if (w.size() < 3 || w.front() != 1 || w.back() != 0x7e) return Text(); Text t(w.begin() + 1, w.end() - 1); for (WORD c : t) if (c == 1) return Text(); return t; }
  bool typing(uintptr_t slot) const { return Read<BYTE>(slot + o.waiting) || Read<DWORD>(slot + o.queue) != Read<DWORD>(slot + o.queueEnd); }
  // Drawing a slot again drops what is still to be typed and the mark that the script waits for it, but does not let the script go on:
  // the game would answer to nothing any more. So the rest is shown first, the way a click has it shown. -> the slot can be drawn again
  bool typed(uintptr_t slot) const { if (!typing(slot)) return true; *(BYTE *)(slot + o.skip) = 1; return false; }

  void put(const char *s) { armed = Split(s); }
  void read(const char *s) { if (!s || !*s) return; if (taken.size() > 200) taken.clear(); taken.insert(Split(s)); }
  void restored(const char *s) { if (s && *s) loaded.insert(Split(s)); }
  int kind(const char *s) const { const Text t = Split(s); return !t.empty() && (t == armed || t == line) ? 1 : 3; }
  void cleared(bool restored = false) { if (told) (restored ? EngineBody::Restored : EngineBody::Cleared)("fvp", message); told = false; }
  void dialog(bool visible) { if (shut == !visible) return; shut = !visible; Msg::Log("ToMe_DIALOG engine=fvp visible=%d", visible ? 1 : 0); }
  void log(bool open) { if (logOpen == open) return; logOpen = open; Msg::Log("ToMe_ENGINE_LOG engine=fvp ev=%s", open ? "open" : "close"); }
  void configure(int now) { if (now == mask) return; mask = now; look = now & 1; if (!look) { dialog(true); log(false); cleared(true); } }
  void leave() { cleared(); hidden = refused = owed = false; line.clear(); }
  void clear(uintptr_t slot) { logs.erase(slot); if (slot == body) leave(); }

  // the characters the layout is going to draw, and the readings over them -> false: something in it has no character to say
  bool expect(uintptr_t slot) {
    items.clear(); readings.clear(); size = 0; const Text w = words(slot);
    const uintptr_t styles = Read<DWORD>(slot + o.styles); const unsigned count = (Read<DWORD>(slot + o.stylesEnd) - styles) / StyleBytes; unsigned next = 0; const unsigned char *style = nullptr; int body = 0;
    auto say = [&](WORD c, bool above) { items.push_back({Utf8(c), above}); if (!above) body++; return !items.back().text.empty() && items.size() <= MaxChars; };
    for (size_t i = 0; i < w.size(); i++) {
      const WORD c = w[i];
      if (c == 1) { if (next >= count) return false; style = (const unsigned char *)(styles + StyleBytes * next++); if (style[2] > size) size = style[2]; if (next == 1) std::memcpy(&rgb, style + 8, 4); continue; }
      if (!style) return false;
      if (style[0x14] && c == '[') {
        std::string over; size_t k = i + 1;
        for (; k < w.size() && w[k] != '|'; k++) { over += Utf8(w[k]); if (style[0x14] == 2 && !say(w[k], true)) return false; }
        const int first = body;
        for (k++; k < w.size() && w[k] != ']'; k++) if (!say(w[k], false)) return false;
        if (k >= w.size()) return false;
        if (body > first && !over.empty()) readings.push_back({first, body - first, over});
        i = k; continue;
      }
      if (style[0x16] && c == '{') { while (i < w.size() && w[i] != '}') i++; if (i >= w.size()) return false; continue; }
      if (style[0x15] && c == '<') return false;
      if (c != 0x7e && !say(c, false)) return false;
    }
    if (size < 8) size = 8; if (size > 0x40) size = 0x40; // the engine's own limits
    return true;
  }
  // a slot is laid out from its first word -> its characters are to be left undrawn
  bool begin(uintptr_t slot) {
    laying = 0; if (slot == body) owed = false; const Text t = printed(words(slot));
    if (!t.empty() && t == armed) { armed.clear(); leave(); body = slot; line = t; logs.erase(slot); }
    else if (!t.empty() && loaded.count(t)) { leave(); body = slot; line = t; logs.erase(slot); }
    else if (slot != body || t.empty() || t != line) { if (slot == body) leave(); if (!t.empty() && slot != body && taken.count(t)) logs.insert(slot); else logs.erase(slot); return false; }
    cleared(); hidden = false; const auto spot = spots.find(slot);
    if (!(mask & 1) || refused || spot == spots.end() || !spot->second.ok) return false;
    if (!expect(slot)) { refused = true; return false; }
    pens.clear(); laying = slot; return true;
  }
  void before(uintptr_t slot, uintptr_t style, bool above) {
    long y = Read<short>(slot + o.penY); if (!above && Read<BYTE>(style + 0x14) == 2) y += Read<BYTE>(style + 4) + Read<short>(style + 0x24);
    pens.push_back({Read<short>(slot + o.penX), y, 0, above});
  }
  void after(uintptr_t slot, int width) { const long w = Read<short>(slot + o.penX) - pens.back().x; pens.back().w = w > 0 ? w : width; }
  // not every character came by: none is handed over, the game has to draw the slot itself (node)
  void end(uintptr_t slot) {
    laying = 0; bool same = pens.size() == items.size(); for (size_t i = 0; same && i < pens.size(); i++) same = pens[i].above == items[i].above;
    if (!same) { refused = owed = true; return; }
    hidden = true; say();
  }
  void say() {
    const Spot &at = spots[body]; std::vector<EngineBody::Cell> cells;
    for (size_t i = 0; i < pens.size(); i++) if (!pens[i].above) cells.push_back({at.x + pens[i].x, at.y + pens[i].y, pens[i].w, items[i].text});
    toldX = at.x; toldY = at.y; if (cells.empty()) return;
    message++; told = true;
    for (const auto &r : readings) if (r.n < 100) Msg::Log("ToMe_DRAWRUN engine=fvp ruby=%u at=%d n=%d text=%s", message, r.first, r.n, r.text.c_str());
    EngineBody::Say("fvp", "body", message, cells, 0, at.width, at.height, size, rgb & 0xffffff);
  }
  // a node of the scene shows this slot -> the slot has to be drawn again: hidden from now on, or by the game
  bool node(uintptr_t slot, int dx, int dy, uintptr_t node, DWORD now) {
    const uintptr_t app = Read<DWORD>(o.app); Spot &s = spots[slot]; const int w = Read<int>(app + 0x60), h = Read<int>(app + 0x64);
    const long x = dx + Read<short>(node + 0x14) + Read<short>(slot + 4 + o.originX), y = dy + Read<short>(node + 0x16) + Read<short>(slot + 4 + o.originY);
    const bool ok = !(Read<BYTE>(node + 6) & 7) && !Read<short>(node + 0x24) && Read<short>(node + 0x26) == 1000 && Read<short>(node + 0x28) == 1000 && w >= 320 && w <= 8192 && h >= 240 && h <= 8192 && x > -w && x < w && y > -h && y < h;
    s.still = ok && s.ok && s.x == x && s.y == y ? s.still + 1 : 0; s.x = x; s.y = y; s.width = w; s.height = h; s.ok = ok;
    const bool seen = Read<BYTE>(node + 7) != 0;
    if (seen && mask & 1 && logs.count(slot)) { logGone.here(now); log(true); }
    if (slot != body || line.empty() || !seen) return false; // under a menu or put away: what it shows is settled when it comes back
    gone.here(now); up = true; dialog(true);
    if (hidden) {
      if (!(mask & 1) || !ok) { cleared(); return typed(slot); }
      if (!told) say();
      if (told && (x != toldX || y != toldY) && s.still >= Settled) { cleared(); say(); }
      return false;
    }
    if (owed) return typed(slot);
    return mask & 1 && ok && !refused && s.still >= 1 && !typing(slot);
  }
  // some picture was drawn: what the game goes on without is off the screen, however slowly it draws (BodyAway.h)
  void alive(DWORD now) {
    loaded.clear();
    gone.turn(now); logGone.turn(now);
    if (logOpen && logGone.without > Unseen) log(false);
    if (look) { look = false; up = true; gone.here(now); }
    if (up && gone.without > Unseen) { up = false; if (hidden || (mask & 1 && !refused && !line.empty())) dialog(false); }
  }
};
static Page State;
#ifndef FVP_BODY_NO_HOOK
static Result Sig;
static volatile LONG Want = 0;
static BYTE Empty[GlyphWidth + 0x100]; // a character without a point; only its width is filled in
typedef void(__fastcall *LogSetter)(uintptr_t, void *, const char *);
typedef const char *(__fastcall *LogGetter)(uintptr_t, void *, int);
typedef void(__fastcall *LogLoader)(uintptr_t, void *, void *);
typedef int(__fastcall *Layouter)(uintptr_t, void *, int, int, int);
typedef void(__fastcall *Putter)(uintptr_t, void *, uintptr_t, const BYTE *, DWORD);
typedef void(__fastcall *Slotter)(uintptr_t, void *);
typedef void(__fastcall *Spriter)(uintptr_t, void *, int, int, uintptr_t, uintptr_t);
static LogSetter SetLog = nullptr; static LogGetter GetLog = nullptr; static LogLoader LoadLog = nullptr; static Layouter Layout = nullptr; static Putter Put_ = nullptr; static Slotter Clear_ = nullptr; static Spriter Sprite_ = nullptr;
static void Armed(const char *s) { __try { State.put(s); } __except (EXCEPTION_EXECUTE_HANDLER) {} }
static void Taken(const char *s) { __try { State.read(s); } __except (EXCEPTION_EXECUTE_HANDLER) {} }
static void Loaded_(uintptr_t entry) { __try { State.restored(Read<const char *>(entry + 4)); } __except (EXCEPTION_EXECUTE_HANDLER) {} }
static bool Begin(uintptr_t slot) { __try { State.configure(Want); return State.begin(slot); } __except (EXCEPTION_EXECUTE_HANDLER) { State.laying = 0; State.refused = true; return false; } }
static void End(uintptr_t slot) { __try { State.end(slot); } __except (EXCEPTION_EXECUTE_HANDLER) { State.refused = State.owed = true; } }
static void Again_(uintptr_t slot) { ((Slotter)(uintptr_t)Sig.f.get("again"))(slot, nullptr); }
static void __fastcall OnLogSet(uintptr_t entry, void *edx, const char *s) { Armed(s); SetLog(entry, edx, s); }
static const char *__fastcall OnLogGet(uintptr_t log, void *edx, int n) { const char *s = GetLog(log, edx, n); Taken(s); return s; }
static void __fastcall OnLogLoad(uintptr_t entry, void *edx, void *save) { LoadLog(entry, edx, save); Loaded_(entry); }
static int __fastcall OnLayout(uintptr_t slot, void *edx, int from, int style, int now) {
  const bool ours = from == 0 && Begin(slot); const int r = Layout(slot, edx, from, style, now);
  if (ours) End(slot);
  return r;
}
static void __fastcall OnPut(uintptr_t slot, void *edx, uintptr_t style, const BYTE *glyph, DWORD above) {
  if (State.laying != slot) { Put_(slot, edx, style, glyph, above); return; }
  const int width = Read<int>((uintptr_t)glyph + GlyphWidth); std::memcpy(Empty + GlyphWidth, &width, 4);
  State.before(slot, style, (above & 0xff) != 0); Put_(slot, edx, style, Empty, above); State.after(slot, width);
}
static void Cleared_(uintptr_t slot) { __try { State.clear(slot); } __except (EXCEPTION_EXECUTE_HANDLER) {} }
static void __fastcall OnClear(uintptr_t slot, void *edx) { Cleared_(slot); Clear_(slot, edx); }
// -> the slot to draw again before its picture goes out
static uintptr_t Seen(int x, int y, uintptr_t node, uintptr_t picture) {
  __try {
    const DWORD now = GetTickCount(); State.configure(Want); State.alive(now);
    const int n = Read<short>(node + 0x32); if (Read<BYTE>(node + 4) != 5 || n < 0 || n >= 32) return 0;
    const uintptr_t slot = Read<DWORD>(Read<DWORD>(State.o.app) + State.o.slots + 4 * n); return slot && picture == slot + 4 && State.node(slot, x, y, node, now) ? slot : 0;
  } __except (EXCEPTION_EXECUTE_HANDLER) { return 0; }
}
static void __fastcall OnSprite(uintptr_t screen, void *edx, int x, int y, uintptr_t node, uintptr_t picture) { if (const uintptr_t slot = Seen(x, y, node, picture)) Again_(slot); Sprite_(screen, edx, x, y, node, picture); }
// the text stream of the engine's print call: the dialogue apart from everything else that is printed
static uintptr_t Kind(uintptr_t, const char *s, const uintptr_t *) { __try { return State.kind(s); } __except (EXCEPTION_EXECUTE_HANDLER) { return 3; } }
static bool Locate() {
  Image m = Loaded(); if (!m.text || !String(m, "TextPrint") || !String(m, "HistorySet")) return false; // another engine: nothing to say
  Sig = FindAll(m); if (!Sig.ok) Msg::Log("ToMe_DRAWRUN engine=fvp body off: %s", Sig.why.c_str());
  return Sig.ok;
}
static bool LocateSeh() { __try { return Locate(); } __except (EXCEPTION_EXECUTE_HANDLER) { return false; } }
static bool Install() {
  auto f = [&](const char *n) { return Sig.f.get(n); };
  State.o = {f("app"), f("slots"), f("words"), f("wordsEnd"), f("styles"), f("stylesEnd"), f("queue"), f("queueEnd"), f("width"), f("height"), f("penX"), f("penY"), f("originX"), f("originY"), f("waiting"), f("skip")};
  const struct { const char *at; void *to; void **was; } hooks[] = {{"logSet", (void *)&OnLogSet, (void **)&SetLog}, {"logGet", (void *)&OnLogGet, (void **)&GetLog}, {"layout", (void *)&OnLayout, (void **)&Layout}, {"put", (void *)&OnPut, (void **)&Put_}, {"clear", (void *)&OnClear, (void **)&Clear_}, {"sprite", (void *)&OnSprite, (void **)&Sprite_}};
  for (const auto &h : hooks) if (MH_CreateHook((void *)(uintptr_t)f(h.at), h.to, h.was) != MH_OK) return false;
  for (const auto &h : hooks) if (MH_EnableHook((void *)(uintptr_t)f(h.at)) != MH_OK) { for (const auto &u : hooks) MH_DisableHook((void *)(uintptr_t)f(u.at)); return false; }
  if (Sig.logLoad) { void *at = (void *)(uintptr_t)Sig.logLoad; if (MH_CreateHook(at, (void *)&OnLogLoad, (void **)&LoadLog) == MH_OK) MH_EnableHook(at); }
  EngineBody::Kind = Kind; EngineBody::KindOf = "EmbedFVP"; return true;
}
static DWORD WINAPI Watch(void *) {
  bool installed = false;
  for (;; ControlWait::Pause(250)) {
    EngineBody::Ready("fvp", true);
    const int mask = EngineBody::Mask() & 1;
    if (mask && !installed) { if (!Install()) { Msg::Log("ToMe_DRAWRUN engine=fvp body off: no hook"); return 0; } installed = true; }
    Want = installed ? mask : 0; EngineBody::KeepText = Want ? "EmbedFVP" : nullptr;
  }
}
// engine detection runs again when the next MeguLit comes to the same game: the hooks and the watcher are still there, only it has to be told
static void Arm() { static volatile LONG once = 0; static bool found = false; const bool again = InterlockedExchange(&once, 1) != 0; if (!again) found = LocateSeh(); if (!found) return; EngineBody::Renew(); if (again) return; if (HANDLE t = CreateThread(nullptr, 0, Watch, nullptr, 0, nullptr)) CloseHandle(t); }
#endif
}
#else
namespace FvpBody { static void Arm() {} }
#endif
