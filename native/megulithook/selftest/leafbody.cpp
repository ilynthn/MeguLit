// SPDX-License-Identifier: GPL-3.0-or-later
/* Leaf (LeafBody.h), 32-bit only:
   1. The three message routines are found by their shape in the bytes of WHITE ALBUM2, once each, and not in other bytes.
   2. A small game that sets, appends, draws, saves and loads messages the way that program does. What it saves with the hide on is what it
      saves without MeguLit; not a character of a hidden line is drawn, and the original is back in the next frame.
   --old: the hook as it was, blanks in the script's string. The saves then hold them, and this must fail.
   Exit code = failures. */
#include <windows.h>
#include <cstdarg>
#include <cstdio>
#include <cstring>
#include <string>
#include <vector>
static int Failures = 0;
static void Check(bool ok, const char *what) { printf("%s %s\n", ok ? "PASS" : "FAIL", what); if (!ok) Failures++; }
static std::vector<std::string> Logs;
namespace Msg { static void Log(const char *f, ...) { char b[600]; va_list a; va_start(a, f); vsnprintf(b, sizeof b, f, a); va_end(a); Logs.push_back(b); } }
#include "../LeafBody.h"
static bool Hides = false, Answers = true, Late = false, Old = false;
bool MeguLitHostHides(uintptr_t) { return Hides; }

// ---- the shapes ----
static const char *const Glyph = "0fbf4424548b9424100100006bc0340fbe88b323a8002b9424080100003bca7408";
static const char *const Set = "53558b6c240c56576a0055e8904fffff8bd0e8096dffff4850e8e26cffffa194e44b0083c40c6a018bc88d349568e44b008d3c9569e44b008d1c956ae44b000fb6d40fb60596e44b0081e1ff000000518b0e520fb617500fb60381e1ff000000833d242d4d00005152506a016a286a206a0e6a0074066a0f6a28eb046a046a1c6a1c556a0068c4010000e861af030083c448";
static const char *const Append = "5657e8696bffff4850e8426bffff6854254a00683c2d4d00e893fb06008b74241856683c2d4d00e884fb0600566894324d00e879fb0600a1382d4d00";
static void Put(std::vector<unsigned char> &m, unsigned at, const char *hex) { for (; *hex; hex += 2) { unsigned b; sscanf(hex, "%2x", &b); m[at++] = (unsigned char)b; } }
static void Shapes() {
  const unsigned va = 0x400000; std::vector<unsigned char> m(0x690000, 0xcc);
  Put(m, 0x462e0, Glyph); Put(m, 0xe4d0, Set); Put(m, 0xe680, Append);
  CodePattern::Image image{m.data(), va, (unsigned)m.size(), va + 0x1000, 0x9f000}; LeafBody::Sig::Found f;
  Check(LeafBody::Sig::Find(image, &f) && f.set == 0x40e4d0 && f.append == 0x40e680 && f.glyph == 0x4462e0 && f.slots == 0xa823b0, "WHITE ALBUM2: the three routines and the text slots");
  auto twice = m; Put(twice, 0x50000, Set); image.mem = twice.data(); Check(!LeafBody::Sig::Find(image, &f), "a routine that is there twice is not taken");
  auto other = m; other[0xe680 + 24] ^= 4; image.mem = other.data(); Check(!LeafBody::Sig::Find(image, &f), "an append that fills another buffer than it shows is not taken");
}

// ---- the game ----
static char Buffer[0x400], Slot[0x400]; static std::string Screen; static std::vector<std::string> Stream;
static int __cdecl SetText(const char *text, int) { strcpy(Buffer, text); strcpy(Slot, Buffer); return 1; }
static int __cdecl AppendText(const char *text, int) { strcat(Buffer, "\\k"); strcat(Buffer, text); strcpy(Slot, Buffer); return 1; }
struct Sprite { char a[0x50]; short slot; char b[0x100 - 0x52]; };
static __declspec(noinline) void __cdecl DrawGlyph(Sprite, int c) { Screen += (char)c; }
static const uintptr_t DrawGlyph_ = (uintptr_t)&DrawGlyph;
// EmbedLeaf: the string of the script on its way to the message
static std::string Pop(const char *text) {
  if (!Old) LeafBody::Heard(text);
  Stream.push_back(text); if (Hides && Late && !Old) LeafBody::Late(); if (!Hides || !Answers || Late) return text;
  std::string blank; for (const char *p = text; *p; p++) { if (*p == '\\') { blank += p[0]; blank += p[1]; p++; } else { blank += "\x81\x40"; p++; } }
  if (!Old && LeafBody::Answered(text, blank.data(), blank.size())) return text;
  return blank;
}
static void SpeakLine(const char *text) { Pop(text); }
static void Frame() { // the slot's characters, and one of another slot
  Sprite s = {}; for (const char *p = Slot; *p; p++) { if (*p == '\\') { p++; continue; } if (Old) DrawGlyph(s, *p); else ((void(__cdecl *)(Sprite, int))(void *)&LeafBody::OnGlyph)(s, *p); }
  s.slot = 2; if (Old) DrawGlyph(s, '!'); else ((void(__cdecl *)(Sprite, int))(void *)&LeafBody::OnGlyph)(s, '!');
}
static std::string Drawn() { Screen.clear(); Frame(); std::string out; for (char c : Screen) out += c; size_t at; while ((at = out.find("\x81\x40")) != std::string::npos) out.erase(at, 2); return out; }
static void Say(const char *text) { std::string s = Pop(text); if (Old) SetText(s.c_str(), 1); else LeafBody::OnSet(s.c_str(), 1); }
static void Add(const char *text) { std::string s = Pop(text); if (Old) AppendText(s.c_str(), 1); else LeafBody::OnAppend(s.c_str(), 1); }
static void Load(const char *text) { if (Old) SetText(text, 1); else LeafBody::OnSet(text, 1); }
#define ONE "\x82\xa0\x82\xa2"
#define TWO "\x82\xa4\x82\xa6\\n\x82\xa8"
static void Game() {
  LeafBody::Set_ = SetText; LeafBody::Append_ = AppendText; LeafBody::Glyph_ = (void *)DrawGlyph_; LeafBody::Speak = SpeakLine; LeafBody::On = 1;
  Say(ONE); Check(Drawn() == ONE "!" && !strcmp(Buffer, ONE), "hide off: the game's own line");
  Hides = true; if (!Old) Check(Drawn() == "!", "the hide goes on: the line that stands goes at once");
  Say(TWO); Check(Drawn() == "!", "a hidden line: none of its characters, the other text stays"); Check(!strcmp(Buffer, TWO), "and the save holds the line as the script wrote it");
  Add(ONE); Check(Drawn() == "!", "its second half after a click"); Check(!strcmp(Buffer, TWO "\\k" ONE), "and the save holds both");
  Hides = false; Check(Drawn() == "\x82\xa4\x82\xa6\x82\xa8" ONE "!", "the hide goes off, or MeguLit is closed: the original in the next frame");
  Hides = true; Stream.clear(); Load(ONE); Check(Stream.size() == 1 && Stream[0] == ONE, "a loaded save: its line is said to the stream, once"); Check(Drawn() == "!", "and hidden");
  Stream.clear(); Load(ONE); Check(Stream.size() == 1, "loaded again: said again");
  Stream.clear(); Load("\x81\x40\x81\x40\\k\x81\x40"); Check(Stream.empty(), "a save with blanks from an older version: nothing to say");
  Say(TWO); Check(Drawn() == "!" && !strcmp(Buffer, TWO), "the line after it is whole again");
  Answers = false; Say(ONE); Check(Drawn() == ONE "!", "a line the host said no to stays the game's"); Answers = true;
  if (!Old) { Late = true; Say(TWO); Check(Drawn() == "!", "one whose answer came late is hidden: the reader has it"); Late = false; }
  if (!Old) {
    LeafBody::Window w; w.gone.turn(1000);
    Check(w.seen(1010) && !w.seen(1020), "the message comes: said once");
    bool off = false; DWORD t = 1020; for (; t < 1200; t += 16) off |= w.turned(t); Check(!off, "a few frames without it say nothing");
    for (; t < 1300; t += 16) off |= w.turned(t); Check(off && !w.shown, "the game goes on without it: the message is away"); Check(w.seen(1400), "and back");
  }
}
int main(int argc, char **argv) { Old = argc > 1 && !strcmp(argv[1], "--old"); if (!Old) Shapes(); Game(); printf("%d failures\n", Failures); return Failures; }
