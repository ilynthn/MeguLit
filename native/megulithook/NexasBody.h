// SPDX-License-Identifier: GPL-3.0-or-later
// NeXAS (UTF-8 builds), x86: the message window's text left undrawn, and where each of its characters goes (draw.engineBody,
// docs/engine-nexas-embed.md). Every text of the game is one CString object, laid out as a whole when it is made; the message
// window's is the one its own global names (NexasBodySig.h), at the time it is first drawn. Names, options, the backlog and the
// menus are objects that global never names: they stay the game's.
//   - hidden = the object draws itself with its place moved off the picture, for that one call; nothing in the game is changed, and
//     without this hook (MeguLit gone, the bridge gone) the next frame shows the text again;
//   - a text with something the reader cannot draw (a picture of the game's own) stays the game's as a whole;
//   - a window that shakes or slides by a little keeps its page where it was said until it rests somewhere else, as in BodyPage.h: said
//     anew at every step, the page came and went with every frame of a shake;
//   - a script can set the rest of a sentence a pause later, into the text that stands there already: it goes on the same message;
//   - the engine updates the object each frame, drawn or not: a text updated for some frames and not drawn is not on the screen any more.
#pragma once
#include <windows.h>
#include <cstdint>
#include <cstdlib>
#include <string>
#include <vector>
#include "NexasBodySig.h"
#include "EngineBodyControl.h"
#include "EngineBodyRows.h"
#include "BodyStream.h"
#include "DirectMouse.h"
namespace NexasBody {
struct Text { std::uintptr_t self; unsigned serial; bool whole, said, gone; int missed, dx, dy; int px, py; DWORD since; LONGLONG updated; size_t count; std::vector<EngineBody::Glyph> all; EngineBody::Page page; };
static NexasBodySig::Hit Sig; static bool Found = false, Watching = false;
static volatile LONG Hide = 0, Fresh = 0;
static std::vector<Text> Texts; static unsigned Serial = 0; // the game's own thread only
static const int Away = 100000, Shake = 40; // px off the picture; px a window trembles by
enum : DWORD { Rest = 300 };                 // ms at one place after which the window is not shaking any more

template <class T> static T At(std::uintptr_t p, int off) { return *(const T *)(p + off); }
static bool Char(std::uintptr_t c, char (&ch)[5], int *n, int *box, std::uintptr_t *before, unsigned *color, bool *picture) {
  __try {
    const std::uintptr_t s = c + 0xa8; const unsigned size = At<unsigned>(s, 0x10); if (!size || size > 4) return false;
    const char *p = At<unsigned>(s, 0x14) > 15 ? At<const char *>(s, 0) : (const char *)s;
    for (unsigned i = 0; i < size; i++) ch[i] = p[i];
    ch[size] = 0; *n = (int)size;
    box[0] = At<int>(c, 0x28); box[1] = At<int>(c, 0x2c); box[2] = At<int>(c, 0x40); box[3] = At<int>(c, 0x44);
    *before = At<std::uintptr_t>(c, 0xa4); *color = At<unsigned>(c, 0xd0); *picture = At<unsigned char>(c, 0xf4) != 0; return true;
  } __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
}
static size_t Chars(std::uintptr_t self, std::uintptr_t *list, size_t room) {
  __try {
    const std::uintptr_t *a = At<const std::uintptr_t *>(self, 0xa0), *b = At<const std::uintptr_t *>(self, 0xa4);
    if (!a || b <= a || (size_t)(b - a) > room) return 0;
    for (size_t i = 0; i < (size_t)(b - a); i++) list[i] = a[i];
    return b - a;
  } __except (EXCEPTION_EXECUTE_HANDLER) { return 0; }
}
static size_t Count(std::uintptr_t self) {
  __try { const std::uintptr_t a = At<std::uintptr_t>(self, 0xa0), b = At<std::uintptr_t>(self, 0xa4); return a && b > a ? (b - a) / sizeof a : 0; } __except (EXCEPTION_EXECUTE_HANDLER) { return 0; }
}
static bool Readable(const char *ch, int n) {
  wchar_t w[4]; const int m = MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, ch, n, w, 4);
  return m > 0 && w[0] >= 0x20 && !(w[0] >= 0xe000 && w[0] < 0xf900);
}
// the characters as the engine laid them out; a reading's row has a chain of its own behind its base (CChar +a4)
static void Read(Text *t) {
  static std::uintptr_t list[2000]; const size_t n = Chars(t->self, list, 2000);
  t->all.clear(); t->count = n; t->whole = n > 0; t->page = {0, 0, 0, 0xffffffff};
  std::uintptr_t reading = 0;
  for (size_t i = 0; i < n && t->whole; i++) {
    char ch[5]; int bytes, box[4]; std::uintptr_t before; unsigned color; bool picture;
    if (!Char(list[i], ch, &bytes, box, &before, &color, &picture) || picture || !Readable(ch, bytes)) { t->whole = false; break; }
    const bool reads = i && (!before || before == reading);
    if (reads) reading = list[i];
    else { if (box[3] > t->page.size) t->page.size = box[3]; if (!i) t->page.color = 0xff000000 | (color & 0xffffff); }
    t->all.push_back({box[0], box[1], box[2], reads, std::string(ch, bytes)});
  }
  if (t->page.size < 8 || t->page.size > 200) t->whole = false;
}
static bool Shows(std::uintptr_t self, bool *body, bool *current) {
  __try {
    *body = (At<unsigned>(self, 0x154) & 0x200003) != 0; *current = *(const std::uintptr_t *)Sig.current == self;
    if (At<unsigned char>(self, 0x1fd) || At<unsigned char>(self, 0x206) || !At<std::uintptr_t>(self, 4)) return false;
    if (At<std::uintptr_t>(self, 0x9c) == Sig.typing) return true; // each character has its own fade then
    const int from = At<int>(self, 0x118), to = At<int>(self, 0x11c), at = At<int>(self, 0x110), of = At<int>(self, 0x10c);
    return !of || from + (int)((double)(to - from) * at / of) > 0;
  } __except (EXCEPTION_EXECUTE_HANDLER) { *body = *current = false; return false; }
}
// the picture the text is drawn on, as the game's own clip rectangle has it before a text sets one of its own
static bool Canvas(std::uintptr_t graphics, int *w, int *h) {
  __try {
    const float *r = (const float *)(graphics + 0x5c);
    if (r[0] != 0 || r[1] != 0) return false;
    *w = (int)r[2]; *h = (int)r[3];
  } __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
  return *w >= 320 && *w <= 8192 && *h >= 240 && *h <= 8192;
}
static void Out(const std::string &row) { Msg::Log("%s", row.c_str()); }
// the page is empty: whatever is still drawn after this is said again
static void Leave() {
  for (Text &t : Texts) if (t.said) { Msg::Log("ToMe_DRAWRUN engine=nexas cleared=%u", t.serial); break; }
  for (Text &t : Texts) t.said = false;
}
static bool Covers(const Text &a, const Text &b) {
  for (const auto &p : a.all) for (const auto &q : b.all)
    if (p.x + a.dx < q.x + b.dx + q.w && q.x + b.dx < p.x + a.dx + p.w && p.y + a.dy < q.y + b.dy + b.page.size && q.y + b.dy < p.y + a.dy + a.page.size) return true;
  return false;
}
static void Say(Text &t, bool moved = false, size_t from = 0) { // moved: the reader has the message with its readings and only moves it; from: it has as many characters
  std::vector<EngineBody::Glyph> base; std::vector<EngineBody::Reading> readings;
  EngineBody::Split(t.all, &base, &readings); if (moved) readings.clear();
  for (auto &g : base) { g.x += t.dx; g.y += t.dy; }
  EngineBody::Rows("nexas", t.serial, t.page, base, readings, Out, from); t.said = true;
}
// a text on the reader's page is drawn somewhere else than where it was said
static void Moved(Text &t, int dx, int dy, DWORD now) {
  const bool step = std::abs(dx - t.dx) <= Shake && std::abs(dy - t.dy) <= Shake; size_t page = 0; const Text *first = nullptr;
  for (const Text &k : Texts) if (k.said) { page++; if (!first || k.serial < first->serial) first = &k; }
  if (step && now - t.since < (first == &t ? Rest : 2 * Rest)) return; // the page moves as one: its first paragraph is asked first
  if (!step || page > 1) { Leave(); return; }
  t.dx = dx; t.dy = dy; Say(t, true);
}
static std::string Words(const Text &t) { std::string s; for (const auto &g : t.all) if (!g.reading) s += g.ch; return s; }
// the text has more characters than when it was read, or others
static void Changed(Text &t) {
  const std::vector<EngineBody::Glyph> was = t.all; const EngineBody::Page page = t.page; Read(&t); t.page.w = page.w; t.page.h = page.h; size_t base = 0; bool goes = t.whole && t.all.size() > was.size();
  for (size_t i = 0; i < was.size() && goes; i++) { const auto &a = was[i], &b = t.all[i]; goes = a.ch == b.ch && a.x == b.x && a.y == b.y && a.reading == b.reading; if (!a.reading) base++; }
  if (!goes) { if (t.said) Leave(); t.serial = ++Serial; } else if (t.said) Say(t, false, base);
}
static void Forget() { Texts.clear(); }
// a draw of any text. true = it goes off the picture; `line` = its words, the first time it is seen
static bool Draw(std::uintptr_t self, std::uintptr_t graphics, int dx, int dy, std::string *line) {
  if (InterlockedExchange(&Fresh, 0)) Forget();
  bool body, current; const bool shows = Shows(self, &body, &current);
  if (!body || !shows) return false;
  Text *t = nullptr; for (Text &k : Texts) if (k.self == self) t = &k;
  if (!t) {
    if (!current) return false;
    if (Texts.size() >= 64) Texts.erase(Texts.begin());
    Texts.push_back({self, ++Serial}); t = &Texts.back(); Read(t); t->dx = dx; t->dy = dy; *line = Words(*t);
  } else if (const size_t n = t->gone ? 0 : Count(self); n && n != t->count) { Changed(*t); *line = Words(*t); }
  t->missed = 0; const DWORD now = GetTickCount(); if (dx != t->px || dy != t->py || !t->since) { t->px = dx; t->py = dy; t->since = now ? now : 1; }
  if (!Hide || !host_connected) { for (Text &k : Texts) k.said = false; return false; }
  if (!t->whole) return false;
  if (t->gone) return true;
  if (t->said && (t->dx != dx || t->dy != dy)) Moved(*t, dx, dy, now);
  if (!t->said) {
    // hiding began halfway through this frame, an earlier paragraph of the page is drawn already: the page begins with the next frame
    for (const Text &k : Texts) if (k.serial < t->serial && k.whole && !k.said && !k.gone && !k.missed) return false;
    int w, h; if (!Canvas(graphics, &w, &h)) return false;
    t->page.w = w; t->page.h = h; t->dx = dx; t->dy = dy;
    // the last message is still fading out where this one stands
    for (Text &k : Texts) if (&k != t && k.serial < t->serial && !k.gone && Covers(k, *t)) { if (k.said) Leave(); k.gone = true; }
    Say(*t);
  }
  return true;
}
// a game that is late updates several times in a row before it draws: that is one frame
static void Update(std::uintptr_t self, LONGLONG now, LONGLONG second) {
  for (Text &t : Texts) if (t.self == self) { const bool frame = now - t.updated > second / 200; t.updated = now; if (frame && ++t.missed > 5 && t.said) Leave(); return; }
}
static void End(std::uintptr_t self) {
  for (size_t i = 0; i < Texts.size(); i++) if (Texts[i].self == self) { if (Texts[i].said) Leave(); Texts.erase(Texts.begin() + i); return; }
}
static bool FindIn(std::uintptr_t base) {
  __try {
    const auto *dos = (const IMAGE_DOS_HEADER *)base; const auto *nt = (const IMAGE_NT_HEADERS32 *)(base + dos->e_lfanew); const auto *s = IMAGE_FIRST_SECTION(nt);
    return NexasBodySig::Find({(const unsigned char *)base, base, nt->OptionalHeader.SizeOfImage, s->VirtualAddress, s->VirtualAddress + s->Misc.VirtualSize}, &Sig);
  } __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
}
static DWORD WINAPI Watch(void *) {
  for (;; ControlWait::Pause(100)) { EngineBody::Ready("nexas", Found); const LONG hide = EngineBody::Control(); if (InterlockedExchange(&Hide, hide) != hide && hide) BodyStream::Undrawn("nexas", Sig.draw);
#ifdef DIRECT_MOUSE_HOOK
    if (hide) DirectMouse::Arm(); // these games read the mouse through DirectInput
#endif
  }
}
// a new bridge installs the hooks again and knows nothing of the page
static bool Attach(std::uintptr_t base) {
  if (!Found && !(Found = FindIn(base))) return false;
  InterlockedExchange(&Fresh, 1); EngineBody::Renew();
  HookParam draw; draw.address = Sig.draw; draw.type = CODEC_UTF8 | USING_STRING | NO_CONTEXT;
  draw.text_fun = [](hook_context *context, HookParam *, TextBuffer *buffer, uintptr_t *) {
    std::string line;
    if (Draw(context->ecx, context->stack[1], (int)context->stack[2], (int)context->stack[3], &line)) context->stack[2] -= Away;
    if (!line.empty()) buffer->from(line);
  };
  HookParam update; update.address = Sig.update; update.type = CODEC_UTF8 | USING_STRING | NO_CONTEXT;
  update.text_fun = [](hook_context *context, HookParam *, TextBuffer *, uintptr_t *) { LARGE_INTEGER now, second; QueryPerformanceCounter(&now); QueryPerformanceFrequency(&second); Update(context->ecx, now.QuadPart, second.QuadPart); };
  HookParam end; end.address = Sig.end; end.type = CODEC_UTF8 | USING_STRING | NO_CONTEXT;
  end.text_fun = [](hook_context *context, HookParam *, TextBuffer *, uintptr_t *) { End(context->ecx); };
  if (!NewHook(end, "NexasBodyEnd") || !NewHook(update, "NexasBodyUpdate") || !NewHook(draw, BodyStream::Name)) return false;
  if (!Watching) { Watching = true; HANDLE t = CreateThread(nullptr, 0, Watch, nullptr, 0, nullptr); if (t) CloseHandle(t); }
  return true;
}
}
