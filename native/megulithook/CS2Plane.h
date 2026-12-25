// SPDX-License-Identifier: GPL-3.0-or-later
// CatSystem2, a game nobody calibrated (draw.cs2Plane, docs/engine-catsystem2-embed.md): the line is read and hidden where the
// message window's text plane is given it (CS2PlaneSig.h).
// The script runs ahead of the screen: the string EmbedCS2 reads (CatSystem.cpp) is one or two lines before the one that is drawn.
// The plane gets a line at the moment it goes on screen, so what is read here is always what the player sees, and a line is hidden
// by handing the plane blanks of the same width. The script's string, the backlog and the saves keep the original.
// The script can give the next line while the window is still closed (a chapter title waits for a click): it is hidden at once and
// read when the plane is shown.
// The plane keeps its text, so the line can be drawn again: the engine's own messages (clear, text, show all) put the original
// back at the next frame when the hide is switched off or MeguLit goes, and take it away again when it is switched on.
// Opt-in: nothing is hooked until MeguLit's control file says cs2Plane=1. cs2Keep=1: read, but leave the text on screen.
#pragma once
#include "ControlWait.h"
#include <windows.h>
#include <cstdint>
#include <cstring>
#include <string>
#include <vector>
#include "CS2PlaneSig.h"
namespace CS2Plane {
using CS2PlaneSig::Classes;
// ---- the engine's text: Shift-JIS or UTF-8, "\n" and other backslash codes, [word/reading] ----
// A byte no character starts with. The plane is given 0xff on its own after a line, twice: a mark of the engine's, not text
inline bool Mark(char c, bool wide) { return (unsigned char)c >= (wide ? 0xf8 : 0xfd); }
inline size_t Step(const std::string &s, size_t i, bool wide) {
  const unsigned char c = (unsigned char)s[i]; size_t n = 1;
  if (Mark(s[i], wide)) return 1;
  if (wide) n = c >= 0xf0 ? 4 : c >= 0xe0 ? 3 : c >= 0xc0 ? 2 : 1;
  else if ((c >= 0x81 && c <= 0x9f) || (c >= 0xe0 && c <= 0xfc)) n = 2;
  return i + n <= s.size() ? n : s.size() - i;
}
// the length of a backslash code: \n \r \@, else up to two letters and a number that ends in ";" (\fs \pc \w500;)
inline size_t Code(const std::string &s, size_t i) {
  size_t at = i + 1;
  if (at >= s.size()) return 1;
  if (s[at] == 'n' || s[at] == 'r' || s[at] == '@' || s[at] == '\\') return 2;
  while (at < s.size() && at < i + 3 && s[at] >= 'a' && s[at] <= 'z') at++;
  if (at == i + 1) return 2;
  size_t number = at;
  while (number < s.size() && s[number] >= '0' && s[number] <= '9') number++;
  return (number > at && number < s.size() && s[number] == ';' ? number + 1 : at) - i;
}
// [word/reading]: where the slash and the closing bracket are
inline bool Ruby(const std::string &s, size_t i, bool wide, size_t *slash, size_t *close) {
  *slash = 0;
  for (size_t at = i + 1; at < s.size(); at += Step(s, at, wide)) {
    if (s[at] == '/' && !*slash) *slash = at;
    else if (s[at] == ']') { *close = at; return *slash > i + 1; }
    else if (s[at] == '[' || s[at] == '\\') return false;
  }
  return false;
}
inline std::string Blank(const std::string &s, bool wide) {
  std::string out; size_t slash = 0, close = 0, end = 0;
  for (size_t i = 0; i < s.size();) {
    if (s[i] == '\\') { size_t n = Code(s, i); out.append(s, i, n); i += n; continue; }
    if (s[i] == '[' && Ruby(s, i, wide, &slash, &close)) { end = close; out += '['; i++; continue; }
    if (end && (i == slash || i == end)) { out += s[i]; if (i == end) end = 0; i++; continue; }
    size_t n = Step(s, i, wide);
    if (n == 1) out += (unsigned char)s[i] < 0x20 || Mark(s[i], wide) ? s[i] : ' ';
    else if (!wide) out += "\x81\x40";
    else out += n == 2 ? "  " : "\xe3\x80\x80";
    i += n;
  }
  return out;
}
// what the player reads: no codes, the word of a [word/reading]
inline std::string Clean(const std::string &s, bool wide) {
  std::string out; size_t slash = 0, close = 0, end = 0;
  for (size_t i = 0; i < s.size();) {
    if (s[i] == '\\') { if (i + 1 < s.size() && s[i + 1] == 'n') out += '\n'; i += Code(s, i); continue; }
    if (s[i] == '[' && Ruby(s, i, wide, &slash, &close)) { end = close; i++; continue; }
    if (end && i == slash) { i = end + 1; end = 0; continue; }
    size_t n = Step(s, i, wide); if (!Mark(s[i], wide)) out.append(s, i, n); i += n;
  }
  return out;
}
inline bool OnlyBlank(const std::string &s, bool wide) {
  for (size_t i = 0; i < s.size();) {
    size_t n = Step(s, i, wide);
    if (n == 1 ? (unsigned char)s[i] > 0x20 && !Mark(s[i], wide) : s.compare(i, n, wide ? "\xe3\x80\x80" : "\x81\x40") != 0) return false;
    i += n;
  }
  return true;
}
// 、。！…―「」『』 : a sentence, never a name plate
inline bool Sentence(const std::string &s, bool wide) {
  static const char *const sjis[] = {"\x81\x41", "\x81\x42", "\x81\x49", "\x81\x63", "\x81\x5c", "\x81\x75", "\x81\x76", "\x81\x77", "\x81\x78"};
  static const char *const utf8[] = {"\xe3\x80\x81", "\xe3\x80\x82", "\xef\xbc\x81", "\xe2\x80\xa6", "\xe2\x80\x95", "\xe3\x80\x8c", "\xe3\x80\x8d", "\xe3\x80\x8e", "\xe3\x80\x8f"};
  for (size_t i = 0; i < s.size();) {
    size_t n = Step(s, i, wide);
    for (const char *p : wide ? utf8 : sjis) if (n == strlen(p) && !s.compare(i, n, p)) return true;
    i += n;
  }
  return false;
}
// the same in a language with Latin letters: a letter, and what ends or parts a sentence
inline bool LatinSentence(const std::string &s) {
  bool letter = false, mark = false;
  for (size_t i = 0; i < s.size(); i++) {
    if (s[i] == '\\') { i += Code(s, i) - 1; continue; }
    if ((s[i] | 0x20) >= 'a' && (s[i] | 0x20) <= 'z') letter = true;
    else if (letter && strchr(".!?,\"", s[i])) mark = true;
  }
  return letter && mark;
}
// the engine's text from one of its two encodings to the other (a script in Shift-JIS, a window in UTF-8)
inline std::string Recoded(const std::string &s, bool wide) {
  std::wstring u(s.size(), 0); std::string out(s.size() * 3, 0);
  u.resize(MultiByteToWideChar(wide ? CP_UTF8 : 932, 0, s.data(), (int)s.size(), &u[0], (int)u.size()));
  if (u.empty()) return std::string();
  out.resize(WideCharToMultiByte(wide ? 932 : CP_UTF8, 0, u.data(), (int)u.size(), &out[0], (int)out.size(), nullptr, nullptr));
  return out;
}

// ---- the planes ----
struct Said { std::uint32_t kind; std::uintptr_t a, w, x; std::string text, blank; bool hidden; }; // kind: the message, from the plane's first one
struct Plane {
  std::uintptr_t self = 0; int cls = 0; std::vector<Said> said;
  bool dialogue = false;                      // it has shown a line of the script
  bool second = false;                        // the same line in another language, under it: hidden with it, never read
  bool refused = false;                       // the host does not take the line on it: the game's text stays until it is cleared
  bool cleared = false; DWORD goneAt = 0;     // empty, or off the screen, since
  bool shown = true;                          // on screen (its "disp"); what was missed before the hook counts as shown
  bool drawn = false; std::uintptr_t pause = 0; // it was told to draw up to this pause of the page
  bool waiting = false;                       // has a line the player does not see yet: the script fills the window before it opens it
};
static CS2PlaneSig::Hit Hits[CS2PlaneSig::Count]; static std::uintptr_t Updates[CS2PlaneSig::Count] = {};
// The script's last lines, as the engine wrote them. taken: a message window has it, so a plane that comes with it later is the
// game's own list of what was said (the backlog, a save's preview)
struct Line { std::string text, other; bool wide, taken; const std::string &in(bool w) const { return w == wide ? text : other; } }; // other: in the other encoding
static std::vector<Plane> Planes; static std::vector<Line> Script;
static SRWLOCK Lock = SRWLOCK_INIT;
static volatile LONG Armed = 0, Hooked = 0, On = 0, Keep = 0, Off = 0, Leaving = 0, Spoke = 0, Inside = 0, Unseen = 0;
static std::uintptr_t Speaker = 0; static int SpeakerClass = 0; static bool Away = true; // the plane that spoke last; the reader was told its window is empty (or nothing yet)
// A game in several languages has a plane for each in the same window and gives them their lines one after the other, also the one it
// does not show. The first is the window's; a plane that is given a line before the next frame of that one has the second language
static std::uintptr_t First = 0; static int FirstClass = 0; static bool Given = false;
static DWORD Replaying = 0; // the thread that is sending a plane its own messages again
// the message the hook runtime is in, for the host's answer to it
static hook_context *Now = nullptr; static std::uintptr_t NowText = 0, NowSelf = 0;
enum { TextArgument = 4, MostPlanes = 32, MostSaid = 64, MostUnseen = 16 };

static bool Shows() { return !On || Keep || Off || Leaving; } // the game's own text is to be on screen
// This layer has the dialogue: the script stream stays quiet and never writes into the script's string (CatSystem.cpp)
static bool Owns() { return On && Hooked && !Off; }
static Plane *Of(std::uintptr_t self) { for (auto &p : Planes) if (p.self == self) return &p; return nullptr; }
static bool ReadText(std::uintptr_t at, std::string *out) {
  size_t n = 0;
  __try { n = strnlen((const char *)at, 0x1000); } __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
  if (!n || n >= 0x1000) return false;
  out->assign((const char *)at, n);
  return true;
}
// This build does not work the way this layer reads it: the host takes the game off it (core/cs2-plane.cjs)
static void Leave(const char *why) {
  if (InterlockedExchange(&Off, 1)) return;
  Msg::Log("CS2_PLANE off: %s", why);
  Msg::Log("ToMe_DRAWRUN engine=cs2 plane=off");
}
// A string of the script (EmbedCS2, not a name or an option); `dialogue` = the hook takes it for a line. Each line passes there
// twice, once in another role and further ahead. Latin text comes with dialogue=false and is only kept to know its plane by. True = this layer gives it when it goes on screen
static bool Scenario(const char *raw, bool dialogue, bool wide) {
  if (!Owns()) return false;
  std::string line(raw); const bool sentence = Sentence(line, wide);
  if (!dialogue && !sentence && !LatinSentence(line)) return false;
  const std::string other = Recoded(line, wide);
  AcquireSRWLockExclusive(&Lock);
  if (Script.size() >= 32) Script.erase(Script.begin());
  bool taken = false; for (const auto &s : Script) if (s.taken && s.text == line) taken = true; // its second pass
  Script.push_back({line, other, wide, taken});
  ReleaseSRWLockExclusive(&Lock);
  if (!Spoke && sentence && InterlockedIncrement(&Unseen) > MostUnseen) { Leave("the script's lines go to no text plane"); return false; }
  return true;
}
static bool Lives(std::uintptr_t self, int cls) { __try { return self && *(std::uint32_t *)self == Hits[cls].vtable; } __except (EXCEPTION_EXECUTE_HANDLER) { return false; } }
// A line that no window has had yet makes a plane the message window. One it had already does so only when that window is made again
static bool FromScript(std::uintptr_t self, const std::string &text, bool wide) {
  const bool again = self == Speaker || !Lives(Speaker, SpeakerClass);
  for (const auto &s : Script) { const auto &line = s.in(wide); if ((again || !s.taken) && line.size() >= 4 && text.size() >= line.size() && !text.compare(0, line.size(), line)) return true; }
  return false;
}
static void Take(const std::string &text, bool wide) { for (auto &s : Script) { const auto &line = s.in(wide); if (line.size() >= 4 && text.find(line) != std::string::npos) s.taken = true; } }
static std::string PageOf(const Plane &p) {
  std::string page;
  for (const auto &s : p.said) if (!s.text.empty()) page += Clean(s.text, Classes[p.cls].wide);
  return page;
}
static void Told(bool visible) { if (Away == visible) { Away = !visible; Msg::Log("ToMe_DIALOG engine=cs2 visible=%d", visible ? 1 : 0); } }
static int ClassAt(std::uintptr_t address) { for (int i = 0; i < CS2PlaneSig::Count; i++) if (Hits[i].message && Hits[i].message == address) return i; return -1; }

// At a plane's message routine. `hp->address` says which class
static void Message(hook_context *c, HookParam *hp, TextBuffer *buffer, uintptr_t *) {
  if (Replaying == GetCurrentThreadId()) return;
  const int k = ClassAt((std::uintptr_t)hp->address);
  if (k < 0) return;
  const auto &cls = Classes[k];
  const bool shows = Hits[k].shown && (std::uint32_t)c->stack[2] == Hits[k].shown;
  const std::uint32_t kind = (std::uint32_t)c->stack[2] - Hits[k].first;
  if (!shows && kind > 0x10) return;
  const bool text = kind == CS2PlaneSig::Text || (int)kind == cls.more, clear = (int)kind == cls.clear || kind == CS2PlaneSig::Setup, draw = (int)kind == cls.draw;
  if (!shows && !text && !clear && !draw && (int)kind != cls.paragraph) return;
  const std::uintptr_t self = (std::uintptr_t)c->ecx, given = (std::uintptr_t)c->stack[TextArgument]; std::string raw, page;
  if (text && !ReadText((std::uintptr_t)c->stack[TextArgument], &raw)) return;
  AcquireSRWLockExclusive(&Lock);
  Plane *p = Of(self);
  if (!p) {
    if (Planes.size() >= MostPlanes) { auto old = Planes.begin(); while (old != Planes.end() && (old->dialogue || old->second)) ++old; Planes.erase(old == Planes.end() ? Planes.begin() : old); } // a backlog has a plane for each row
    Planes.emplace_back(); p = &Planes.back(); p->self = self; p->cls = k;
  }
  bool speaks = false;
  if (shows) {
    const bool on = c->stack[TextArgument] != 0;
    if (p->shown && !on) p->goneAt = GetTickCount();
    if (on && !p->shown && p->dialogue && !p->cleared && Owns()) { if (p->waiting) speaks = true; else if (self == Speaker) Told(true); }
    p->shown = on;
  } else if (clear) {
    if (kind == CS2PlaneSig::Setup) p->dialogue = p->second = false; // a new text object, maybe another window's: the script says again
    if (!p->said.empty() || !p->cleared) p->goneAt = GetTickCount();
    p->said.clear(); p->refused = p->waiting = p->drawn = false; p->cleared = true;
  } else if (draw) { p->drawn = true; p->pause = c->stack[TextArgument];
  } else if (p->said.size() < MostSaid) {
    Said s = {kind, (std::uintptr_t)c->stack[1], (std::uintptr_t)c->stack[3], (std::uintptr_t)c->stack[5], raw, std::string(), false};
    if (text) {
      s.blank = Blank(raw, cls.wide); p->cleared = false;
      const bool beside = Given && First != self && Lives(First, FirstClass);
      if (!p->dialogue && Owns() && (Sentence(raw, cls.wide) || LatinSentence(raw)) && FromScript(self, raw, cls.wide)) (beside ? p->second : p->dialogue) = true;
      if (p->dialogue || p->second) Take(raw, cls.wide);
      if (p->dialogue && !beside) { First = self; FirstClass = k; Given = true; }
      s.hidden = (p->dialogue || p->second) && !p->refused && !Shows();
    }
    p->said.push_back(s);
    if (s.hidden) c->stack[TextArgument] = (uintptr_t)p->said.back().blank.c_str(); // before any answer: the host cannot answer the line that makes it choose this stream
    // a piece that shows nothing (a mark, a code) does not make the page a new one
    if (text && p->dialogue && Owns() && !OnlyBlank(Clean(raw, cls.wide), cls.wide)) { if (p->shown) speaks = true; else p->waiting = true; }
  } else p->refused = true; // too many pieces to send again: this page stays the game's
  if (speaks) {
    page = PageOf(*p); p->waiting = false; Speaker = self; SpeakerClass = k; Told(true);
    if (!InterlockedExchange(&Spoke, 1)) Msg::Log("CS2_PLANE dialogue on %s", cls.name);
    Now = c; NowText = shows ? 0 : given; NowSelf = self;
  }
  ReleaseSRWLockExclusive(&Lock);
  if (!page.empty()) buffer->from(page.c_str(), page.size());
}
// The host does not take this line (a line it filters): the plane gets the original, and what is already blank on
// this page comes back at the next frame
static void GiveBack() {
  AcquireSRWLockExclusive(&Lock);
  Plane *p = Of(NowSelf);
  if (Now && p && !p->said.empty()) { p->refused = true; if (NowText && p->said.back().hidden) { p->said.back().hidden = false; Now->stack[TextArgument] = NowText; } }
  Now = nullptr;
  ReleaseSRWLockExclusive(&Lock);
}
static void Embed(hook_context *, TextBuffer buffer, HookParam *hp) {
  const int k = ClassAt((std::uintptr_t)hp->address);
  if (Shows()) return; // nothing is hidden: an answer decides nothing about the line
  if (k < 0 || !buffer.size || !OnlyBlank(std::string((const char *)buffer.data, buffer.size), Classes[k].wide)) GiveBack();
  Now = nullptr;
}
// late: the host did not answer in time. It draws the line all the same, so what is blank stays blank
static void Refused(HookParam *hp, bool late) { if (!Shows() && hp && hp->embed_fun == Embed) { if (late) Now = nullptr; else GiveBack(); } }

typedef int(__thiscall *Routine)(void *, std::uintptr_t, std::uint32_t, std::uintptr_t, std::uintptr_t, std::uintptr_t, std::uintptr_t);
typedef int(__thiscall *Frame)(void *, std::uintptr_t, std::uintptr_t);
static bool Send(const Plane &p) {
  static std::uintptr_t out[16]; // a message's answer goes nowhere
  const auto &hit = Hits[p.cls]; const auto &cls = Classes[p.cls]; Routine call = (Routine)(std::uintptr_t)hit.message; bool ok = true;
  Replaying = GetCurrentThreadId();
  __try {
    const std::uintptr_t id = p.said.front().a;
    call((void *)p.self, id, hit.first + cls.clear, 0, 0, 1, (std::uintptr_t)out);
    for (const auto &s : p.said) call((void *)p.self, s.a, hit.first + s.kind, s.w, (std::uintptr_t)(s.hidden ? s.blank : s.text).c_str(), s.x, (std::uintptr_t)out);
    if (p.drawn) call((void *)p.self, id, hit.first + cls.draw, 0, p.pause, 1, (std::uintptr_t)out); // the clear forgot it: only the first piece would come back
    call((void *)p.self, id, hit.first + cls.show, 0, 0, 1, (std::uintptr_t)out);
  } __except (EXCEPTION_EXECUTE_HANDLER) { ok = false; }
  Replaying = 0;
  return ok;
}
// Every frame of a plane, on the engine's own thread between two of its messages
static void Tick(std::uintptr_t self) {
  if (Replaying == GetCurrentThreadId()) return;
  Plane again; bool stale = false;
  AcquireSRWLockExclusive(&Lock);
  if (self == First) Given = false;
  Plane *p = Of(self);
  if (p && (p->dialogue || p->second)) {
    const Plane *main = p->second ? Of(First) : nullptr;
    const bool hide = !Shows() && !p->refused && !(main && main->refused);
    for (auto &s : p->said) if (!s.text.empty() && s.hidden != hide) { s.hidden = hide; stale = true; }
    if (stale) again = *p;
    // the line left and none came that can be seen: the window is closed, a chapter title, a scene without text
    if ((p->cleared || !p->shown) && self == Speaker && Owns() && GetTickCount() - p->goneAt >= 300) Told(false);
  }
  ReleaseSRWLockExclusive(&Lock);
  if (stale && !Send(again)) Leave("a plane does not take its own messages again");
}
template <int K> static int __fastcall Update(void *self, void *, std::uintptr_t a, std::uintptr_t b) {
  InterlockedIncrement(&Inside);
  Tick((std::uintptr_t)self);
  int r = ((Frame)Updates[K])(self, a, b);
  InterlockedDecrement(&Inside);
  return r;
}
static bool Slot(std::uint32_t vtable, std::uintptr_t value) {
  auto at = (std::uintptr_t *)(std::uintptr_t)(vtable + 4 * CS2PlaneSig::UpdateSlot); DWORD old;
  if (!VirtualProtect(at, sizeof *at, PAGE_READWRITE, &old)) return false;
  InterlockedExchange((volatile LONG *)at, (LONG)value);
  VirtualProtect(at, sizeof *at, old, &old);
  return true;
}
static bool Blanked() {
  bool any = false;
  AcquireSRWLockShared(&Lock);
  for (const auto &p : Planes) for (const auto &s : p.said) if (s.hidden) any = true;
  ReleaseSRWLockShared(&Lock);
  return any;
}
// main.cc, before the hooks go: the line on screen is the game's own again first
static void BeforeDetach() {
  if (!Hooked) return;
  InterlockedExchange(&Leaving, 1);
  for (int waited = 0; Blanked() && waited < 400; waited += 10) Sleep(10);
  for (int i = 0; i < CS2PlaneSig::Count; i++) if (Updates[i]) Slot(Hits[i].vtable, Updates[i]); // Updates stays: a frame that is still in here calls it
  Sleep(20); // a call that took the address just before is past its first instructions
  while (Inside) Sleep(1);
}

// "#cfg ..." is the control file's first line (UTF-16LE): the tokens cs2Plane=1 and cs2Keep=1
static bool Control(const unsigned char *raw, size_t bytes, bool *keep) {
  size_t at = bytes >= 2 && raw[0] == 0xff && raw[1] == 0xfe ? 2 : 0; std::string line;
  for (; at + 2 <= bytes; at += 2) {
    if (raw[at + 1] || raw[at] > 0x7e) return false;
    if (raw[at] == '\n' || raw[at] == '\r') break;
    line += (char)raw[at];
  }
  if (at + 2 > bytes || line.compare(0, 5, "#cfg ")) return false;
  line += ' ';
  *keep = line.find(" cs2Keep=1 ") != std::string::npos;
  return line.find(" cs2Plane=1 ") != std::string::npos;
}
static bool Asked() {
  wchar_t tmp[MAX_PATH]; DWORD n = GetTempPathW(MAX_PATH, tmp); if (!n || n >= MAX_PATH) return false;
  std::wstring path = std::wstring(tmp) + L"MeguLit\\draw\\" + std::to_wstring(GetCurrentProcessId()) + L".txt";
  HANDLE h = CreateFileW(path.c_str(), GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, nullptr, OPEN_EXISTING, 0, nullptr);
  if (h == INVALID_HANDLE_VALUE) return false;
  unsigned char raw[2048]; DWORD got = 0; bool ok = ReadFile(h, raw, sizeof raw, &got, nullptr) != FALSE, keep = false; CloseHandle(h);
  if (!ok || !Control(raw, got, &keep)) return false;
  InterlockedExchange(&Keep, keep ? 1 : 0);
  return true;
}
static void Install() {
  if (Hooked || Off) return;
  static const std::uintptr_t mine[CS2PlaneSig::Count] = {(std::uintptr_t)Update<0>, (std::uintptr_t)Update<1>, (std::uintptr_t)Update<2>, (std::uintptr_t)Update<3>};
  int n = 0;
  for (int i = 0; i < CS2PlaneSig::Count; i++) {
    if (!Hits[i].message) continue;
    HookParam hp;
    hp.address = Hits[i].message;
    hp.type = USING_STRING | NO_CONTEXT | EMBED_ABLE | (Classes[i].wide ? CODEC_UTF8 : EMBED_DYNA_SJIS);
    hp.codepage = Classes[i].wide ? CP_UTF8 : 932;
    hp.embed_hook_font = F_GetGlyphOutlineA;
    hp.text_fun = Message;
    hp.embed_fun = Embed;
    MeguLitEmbedRefused = Refused;
    if (!NewHook(hp, "EmbedCS2Plane")) { Leave("hook failed"); return; }
    Updates[i] = Hits[i].update;
    if (!Slot(Hits[i].vtable, mine[i])) { Updates[i] = 0; Leave("the frame routine cannot be followed"); return; }
    n++;
    Msg::Log("CS2_PLANE on: %s vtable=%x message=%x first=%x", Classes[i].name, Hits[i].vtable, Hits[i].message, Hits[i].first);
  }
  if (n) InterlockedExchange(&Hooked, 1); else Leave("no text plane of a known shape");
}
static DWORD WINAPI Watch(void *) {
  for (;;) {
    bool asked = Asked();
    if (asked) Install();
    InterlockedExchange(&On, asked ? 1 : 0);
    ControlWait::Pause(Hooked ? 200 : 1000);
  }
}
static void FindAll(std::uintptr_t base) {
  auto nt = (const IMAGE_NT_HEADERS *)(base + ((const IMAGE_DOS_HEADER *)base)->e_lfanew);
  CS2PlaneSig::Image im = {(const unsigned char *)base, (std::uint32_t)base, nt->OptionalHeader.SizeOfImage};
  for (int i = 0; i < CS2PlaneSig::Count; i++) { CS2PlaneSig::Hit h; if (CS2PlaneSig::Find(im, Classes[i], &h)) Hits[i] = h; }
}
static void FindGuarded(std::uintptr_t base) { __try { FindAll(base); } __except (EXCEPTION_EXECUTE_HANDLER) {} }
static DWORD WINAPI Start(void *base) { while (!Asked()) Sleep(1000); FindGuarded((std::uintptr_t)base); return Watch(nullptr); }
// from CatSystem::attach_function; never fails the engine
static void Arm(std::uintptr_t base) {
  /* a new bridge connected to this process: the old one took every hook out with it (YurisMessage.h Arm). What went by meanwhile
     was not seen */
  if (InterlockedExchange(&Armed, 1)) {
    AcquireSRWLockExclusive(&Lock); Planes.clear(); Script.clear(); Given = false; ReleaseSRWLockExclusive(&Lock);
    InterlockedExchange(&Spoke, 0); InterlockedExchange(&Unseen, 0); InterlockedExchange(&Leaving, 0); InterlockedExchange(&Off, 0); InterlockedExchange(&Hooked, 0); Away = true;
    return;
  }
  HANDLE t = CreateThread(nullptr, 0, Start, (void *)base, 0, nullptr); if (t) CloseHandle(t);
}
}
