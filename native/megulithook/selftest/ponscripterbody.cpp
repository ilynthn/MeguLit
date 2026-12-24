// SPDX-License-Identifier: GPL-3.0-or-later
// PONScripter: the places of the calls (PonscripterBodySig.h) in the bytes of two programs, and PonscripterBody.h against a small interpreter
// that paints its text the way PONScripter does: a picture for the message, a text it is painted from again after a menu, a log that walks
// through the older texts. What the player sees is that picture; what the reader has is what the records say. Exit code = failures.
#include <windows.h>
#include <cstdarg>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <string>
#include <vector>
struct hook_context { uintptr_t ecx, stack[16]; };
struct TextBuffer { uint8_t data[4000]; size_t size; void from(const std::string &s) { size = s.size(); memcpy(data, s.data(), size); } };
struct HookParam {
  uint64_t address = 0, type = 0;
  void (*text_fun)(hook_context *, HookParam *, TextBuffer *, uintptr_t *) = nullptr;
  void (*embed_fun)(hook_context *, TextBuffer, HookParam *) = nullptr;
};
enum : uint64_t { USING_STRING = 1, EMBED_ABLE = 2, NO_CONTEXT = 4, CODEC_UTF8 = 8 };
static bool host_connected = true;
static std::vector<std::string> Logs;
namespace Msg { inline void Log(const char *f, ...) { char s[4096]; va_list a; va_start(a, f); vsnprintf(s, sizeof s, f, a); va_end(a); Logs.push_back(s); } }
static bool NewHook(HookParam, const char *) { return true; }
#include "../CodePattern.h"
#include "../PonscripterBodySig.h"
namespace NScripterTextSig { struct Pin {}; enum Role : unsigned { Body = 1 }; }
namespace NScripterText { static bool On = false, HideOn = false; inline bool ReadControl(bool *on, NScripterTextSig::Pin *, bool *hide, unsigned *roles, bool *placed) { *on = On; *hide = HideOn; *roles = 1; *placed = true; return true; } }
#define PONSCRIPTER_SELFTEST
#include "../PonscripterBody.h"
#include "ponscripterbody-snippets.h"
using namespace PonscripterBody;
static int Failures = 0;
static void Check(bool ok, const char *what) { printf("%s %s\n", ok ? "PASS" : "FAIL", what); Failures += !ok; }
static int Count(const char *a, const char *b = "") { int n = 0; for (const auto &l : Logs) n += l.find(a) != std::string::npos && l.find(b) != std::string::npos; return n; }

static void Signatures() {
  for (const Program &p : Programs) {
    std::vector<unsigned char> mem(p.size);
    auto image = [&](size_t skip) { std::fill(mem.begin(), mem.end(), (unsigned char)0); for (size_t i = 0; i < p.pieces.size(); i++) if (i != skip) { unsigned at = p.pieces[i].va - p.base; for (const char *h = p.pieces[i].hex; *h; h += 2) mem[at++] = (unsigned char)strtoul(std::string(h, 2).c_str(), nullptr, 16); } return CodePattern::Image{mem.data(), p.base, p.size, p.base + p.lo, p.hi - p.lo}; };
    PonscripterBodySig::Hit h{}; bool found = PonscripterBodySig::Find(image(~(size_t)0), &h); h.letterEnd = 0;
    Check(found && !memcmp(&h, &p.expect, sizeof h), (std::string(p.name) + ": every place is found").c_str());
    bool alone = true; for (size_t i = 0; i < 7; i++) if (PonscripterBodySig::Find(image(i), &h)) alone = false;
    Check(alone, (std::string(p.name) + ": without any part of it nothing is taken").c_str());
  }
}

// ---- the interpreter ----
struct Text { Text *previous, *next; int bstr[2]; int length; const char *data; std::string s; void sync() { length = (int)s.size(); data = s.c_str(); } };
struct FontInfo { float indent, x; int y, size, mod; unsigned char vertical, both; };
struct Surface { unsigned flags; void *format; int w, h; };
struct Interpreter { unsigned char body[0x400]; };
static Interpreter Game; static FontInfo Sentence; static Surface Screen = {0, nullptr, 800, 600}, Kanji = {0, nullptr, 24, 24}, Bracket = {0, nullptr, 8, 20};
static Text Texts[2]; static std::string Seen, Painted; // Seen: on the message's picture; Painted: what the player last had on the screen
static int Pic;
template <class T> static T &Of(int at) { return *(T *)(Game.body + at); }
static const int Mode = 0x20, Shows = 0x24, Buf = 0x30;
static hook_context Args(uintptr_t self, std::initializer_list<uintptr_t> a, uintptr_t from = 0) { hook_context c{self}; c.stack[0] = from; int i = 1; for (uintptr_t v : a) c.stack[i++] = v; return c; }
static void Fill() { auto c = Args((uintptr_t)&Pic, {0, 0, 0, 0}); OnFill(&c, nullptr, nullptr, nullptr); Seen.clear(); }
static void Draw(const std::string &ch, unsigned code, FontInfo *f, bool lookback, Surface *to) {
  auto l = Args((uintptr_t)&Game, {(uintptr_t)ch.c_str(), (uintptr_t)f, 0, lookback, (uintptr_t)to, (uintptr_t)&Pic, 0}); OnLetter(&l, nullptr, nullptr, nullptr);
  if (f->x + f->size > 100 + 24 * 10) { f->x = 0; f->y += 30; }
  const float x = f->x + 100; uintptr_t bits; memcpy(&bits, &x, 4); unsigned char ink[4] = {255, 238, 221, 0}; int box[4];
  for (int shadow = 1; shadow >= 0; shadow--) {
    auto g = Args((uintptr_t)&Game, {(uintptr_t)to, (uintptr_t)f, (uintptr_t)ink, code, bits, (uintptr_t)(400 + f->y), (uintptr_t)shadow, (uintptr_t)&Pic, 0, (uintptr_t)box}, Hit.letter + 4);
    OnGlyph(&g, nullptr, nullptr, nullptr);
    Surface *s = code < 0x3040 ? &Bracket : &Kanji; auto b = Args((uintptr_t)&Pic, {(uintptr_t)s, (uintptr_t)(int)x, (uintptr_t)(400 + f->y + 5 + shadow), (uintptr_t)ink, g.stack[9], 0});
    OnBlend(&b, nullptr, nullptr, nullptr);
    if (!shadow && !g.stack[9]) Seen += ch.substr(0, 3);
  }
  f->x += f->size;
}
static unsigned Decode(const char *p) { return ((unsigned char)p[0] & 15) << 12 | ((unsigned char)p[1] & 63) << 6 | ((unsigned char)p[2] & 63); }
static void Type(const char *line) { // one line of the script up to its wait
  static std::string script; script = line; Texts[0].sync();
  for (size_t i = 0; script[i] != '@' && script[i] != '\\' && script[i]; i += 3) { Text *t = Of<Text *>(Buf); Draw(script.substr(i), Decode(&script[i]), &Sentence, true, &Screen); t->s += script.substr(i, 3); t->sync(); }
  Painted = Seen;
}
static void __fastcall Restore(void *self, void *) {
  auto c = Args((uintptr_t)self, {}); OnRestore(&c, nullptr, nullptr, nullptr); Fill();
  FontInfo f = Sentence; f.x = 0; f.y = 0; const Text *t = Of<Text *>(Buf);
  for (int i = 0; i < t->length; i += 3) Draw(t->s.substr(i), Decode(t->data + i), &f, false, nullptr);
}
static int __fastcall Show(void *, void *, void *) { Of<int>(Shows) = 13; Painted = Seen; return 2; }
static void NewPage() { Text *t = Of<Text *>(Buf)->next; Of<Text *>(Buf) = t; Sentence.x = 0; Sentence.y = 0; t->s.clear(); t->sync(); Fill(); Painted = Seen; }
static void Open() { Fill(); Painted = Seen; }                                     // a menu
static void Log(Text *t) { Of<Text *>(Buf) = t; Restore(&Game, nullptr); Painted = Seen; } // the log at one page, and back
static void Look(int ms = 40, bool taken = true) { At -= ms; if (PonscripterBody::Look(GetTickCount())) { if (taken) Repaint(); Asked(taken); } PonscripterBody::Look(GetTickCount()); } // as Watch; taken: the game's thread took the repaint
static void Want(bool on) { Hide = on; Look(); }
#define KIMI "\xE5\x90\x9B" // 君
#define GA "\xE3\x81\x8C"   // が
#define KITA "\xE6\x9D\xA5" // 来
#define OPEN "\xE3\x80\x8C" // 「
#define SHUT "\xE3\x80\x8D" // 」
int main() {
  Signatures();
  Hit = {1, 0x1000, 0x2000, 1, (unsigned)(uintptr_t)&Restore, 1, (unsigned)(uintptr_t)&Show, Mode, Shows, Buf, 0};
  Texts[0].next = Texts[0].previous = &Texts[1]; Texts[1].next = Texts[1].previous = &Texts[0]; for (Text &t : Texts) t.sync();
  Sentence = {0, 0, 0, 26, 0, 0, 0}; Of<int>(Mode) = 1; Of<int>(Shows) = 13; Of<Text *>(Buf) = &Texts[0];
  Hide = 1; Page.setHide(true);
  Type(OPEN KIMI GA SHUT "\\"); Look();
  Check(Painted.empty(), "the first line: nothing of it reaches the picture");
  Check(Count("body=", "canvas=800,600 size=26 color=ffffeedd") == 1 && Count("body=", "pen=100,404,26;126,404,26;152,404,26;178,404,26 text=" OPEN KIMI GA SHUT) == 1, "and each character is said in its own box and colour");
  Check(BodyStream::Said != nullptr, "the line goes to the text stream");
  BodyStream::Said = nullptr;
  Logs.clear(); Open(); Look(); Check(Count("cleared=") == 1, "a menu: the reader's page goes with the game's");
  Logs.clear(); Restore(&Game, nullptr); Painted = Seen; Look(); Look();
  Check(Painted.empty() && Count("body=", KIMI GA) == 1 && !BodyStream::Said, "back from it: hidden again, in its place again, and not a new line");
  Logs.clear(); Want(false); Check(Painted == OPEN KIMI GA SHUT && Count("cleared=") == 1 && Count("shown=") == 1, "the hide goes off: the game's own line is back at once, whole");
  Logs.clear(); Want(true); Check(Painted.empty() && Count("body=", KIMI GA) == 1, "and on again: gone from the game, back with the reader");
  Logs.clear(); NewPage(); Look(); Check(Count("cleared=") == 1, "a new page: the reader's is cleared");
  Type(KIMI KITA "@"); Look(); Type(GA "\\"); Look();
  Check(Count("body=", " at=0 ") == 2 && Count("body=", "text=" KIMI KITA) == 1 && Count("body=", "text=" GA) == 1, "after a click wait the page goes on with a line of its own");
  Logs.clear(); Text *here = Of<Text *>(Buf); Open(); Log(here->previous); Look();
  Check(Painted == OPEN KIMI GA SHUT && !Count("body="), "the log shows an older page: that one is the game's");
  Log(here); Look(); Look(); Check(Painted.empty() && Count("body=", KIMI KITA GA) == 1, "and the page itself is the reader's again");
  Logs.clear(); Of<int>(Mode) = 0; Look(); Check(Count("cleared=") == 1, "the text window is put away: so is the reader's page");
  Of<int>(Mode) = 1; Look(); Look(); Check(Count("body=") == 1, "and it comes back with it");
  host_connected = false; Look(40, false); Check(Painted.empty(), "MeguLit is gone while the game takes no message (a load): nothing drawn yet");
  host_connected = false; Look(); Check(Painted == KIMI KITA GA, "and once it takes one: the page on the screen is the game's again");
  host_connected = true; Want(true); NewPage(); Look(); Logs.clear(); Type(KIMI "\xEE\x80\x80" "\\"); Look(); Look();
  Check(Painted == KIMI "\xEE\x80\x80" && !Count("body=") && Count("shown=") == 1, "a character the reader does not have: the page is the game's as a whole");
  NewPage(); Type(KIMI "\\"); Look(); Check(Painted.empty(), "the next one is the reader's again");
  NewPage(); Sentence.vertical = 1; Type(KIMI "\\"); Look(); Check(Painted == KIMI, "vertical text is the game's");
  if (Failures) for (const auto &l : Logs) printf("  %s\n", l.c_str());
  printf("%d failure(s)\n", Failures); return Failures ? 1 : 0;
}
