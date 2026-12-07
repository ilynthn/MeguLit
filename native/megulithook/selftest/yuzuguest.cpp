// SPDX-License-Identifier: GPL-3.0-or-later
// Self-test for ..\YuzuGuestText.h outside the emulator: the guest System.String is a plain struct, the hook's filter is the
// same rule as LunaHook F0100982015606000 (ときめきメモリアル4 1.0.0: line breaks and "\n" escapes become one space), the answers
// are what EmbedTextPolicy.Hide / Mark return for that line. Replays the user's yuzu session of 2026-12-07 (hook-diagnostics:
// BQXN2@817E7DA8:JIT:YUZU, mode=hide, "embed=False"; reader: 「ヤッベー…… これマジでカッコイイじゃん！」 21 chars): the original
// stayed on screen because nothing wrote the guest string. Build and run: run-yuzuguest.cmd (PASS/FAIL per case, exit code =
// failures). A tree from before the fix has no YuzuGuestText.h: this file does not build there.
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <regex>
#include <string>
#include "../YuzuGuestText.h"

static int failures = 0;
static void Check(bool ok, const char *what)
{
  printf("%s %s\n", ok ? "PASS" : "FAIL", what);
  if (!ok)
    failures++;
}

// An IL2CPP System.String in guest memory, followed by the next object (it must never be touched).
#pragma pack(push, 1)
struct GuestString
{
  uint64_t klass, monitor;
  int32_t length;
  wchar_t chars[96];
  uint64_t next;
};
#pragma pack(pop)
static_assert(offsetof(GuestString, length) == MeguLitYuzu::LengthAt, "System.String length");
static_assert(offsetof(GuestString, chars) == MeguLitYuzu::CharsAt, "System.String chars");

static void Put(GuestString &g, const std::wstring &s)
{
  memset(&g, 0, sizeof(g));
  g.klass = 0x1111, g.monitor = 0, g.next = 0xA5A5A5A5A5A5A5A5ull;
  g.length = (int32_t)s.size();
  wmemcpy(g.chars, s.data(), s.size());
}
static std::wstring Text(const GuestString &g) { return std::wstring(g.chars, (size_t)g.length); }

// LunaHook yuzu_1.cpp F0100982015606000: re::sub(s, L"\\n+|(\\\\n)+", L" ")
static std::wstring Filter100(const std::wstring &s) { return std::regex_replace(s, std::wregex(L"\\n+|(\\\\n)+"), L" "); }
// EmbedTextPolicy.Hide / Mark on a line without constructs: wide glyphs -> U+3000 / U+30FB, ASCII glyphs -> ' ' / U+FF65
static std::wstring Hide(const std::wstring &s, bool marks = false)
{
  std::wstring r = s;
  for (auto &c : r)
    if (c != L' ' && c != L'\n' && c != 0x3000)
      c = c <= 0x7f ? (marks ? 0xFF65 : L' ') : (marks ? 0x30FB : 0x3000);
  return r;
}
// What the hook does with the bridge's answer: the hook sent filter(guest), the answer comes back for that line
static size_t Answer(GuestString &g, std::wstring (*filter)(const std::wstring &), const std::wstring &reply)
{
  return MeguLitYuzu::Embed((uintptr_t)&g, filter, reply.data(), reply.size());
}

int main()
{
  // the streams that are written: ときめきメモリアル4's dialogue setters, nothing else
  Check(MeguLitYuzu::Writable(0x0100B0100E26C000ull, 0x817e7da8) && MeguLitYuzu::Writable(0x0100B0100E26C000ull, 0x817e7da8)->arg == 2,
        "ときメモ4 1.0.0 dialogue setter (x2) writes back");
  Check(MeguLitYuzu::Writable(0x0100B0100E26C000ull, 0x8154C5E0) != nullptr, "ときメモ4 1.1.0 dialogue setter writes back");
  Check(!MeguLitYuzu::Writable(0x0100B0100E26C000ull, 0x81429f54) && !MeguLitYuzu::Writable(0x0100B0100E26C000ull, 0x8180633c) &&
            !MeguLitYuzu::Writable(0x0100B0100E26C000ull, 0x81DB3210),
        "ときメモ4 choices, help and the other 1.1.0 stream stay read-only");
  Check(!MeguLitYuzu::Writable(0x010079201BD88000ull, 0x817e7da8) && !MeguLitYuzu::Writable(0x0100982015606000ull, 0x817e7da8),
        "another title at the same address stays read-only");

  GuestString g;
  // the user's line: the game breaks it after 「……」, the reader got it with a space
  const std::wstring line1 = L"ヤッベー……\nこれマジでカッコイイじゃん！";
  Put(g, line1);
  std::wstring sent = Filter100(Text(g));
  Check(sent == L"ヤッベー…… これマジでカッコイイじゃん！" && sent.size() == 21, "the hook sends the user's 21-character line");
  size_t n = Answer(g, Filter100, Hide(sent));
  Check(n == 20 && Text(g) == L"\x3000\x3000\x3000\x3000\x3000\x3000\n\x3000\x3000\x3000\x3000\x3000\x3000\x3000\x3000\x3000\x3000\x3000\x3000\x3000\x3000",
        "hide: every glyph of the guest string is blank, its line break kept");
  Check(g.length == 21 && g.klass == 0x1111 && g.next == 0xA5A5A5A5A5A5A5A5ull, "hide: length, header and the next object untouched");
  // the game hands the same (now blank) string again: the hook sends blanks, the bridge passes them through, nothing changes
  const std::wstring blanked = Text(g);
  Check(Answer(g, Filter100, Filter100(blanked)) == 0 && Text(g) == blanked, "a blank line read again is left alone");

  // an escaped "\n" (two characters in the string) collapses to one space in the line; the escape stays in the guest
  Put(g, L"（あ……\\n男子がはばチャの新刊見てるみたい）");
  sent = Filter100(Text(g));
  Check(sent == L"（あ…… 男子がはばチャの新刊見てるみたい）", "an escaped line break reaches the reader as a space");
  Answer(g, Filter100, Hide(sent));
  Check(Text(g) == L"\x3000\x3000\x3000\x3000\\n\x3000\x3000\x3000\x3000\x3000\x3000\x3000\x3000\x3000\x3000\x3000\x3000\x3000\x3000\x3000\x3000\x3000",
        "hide: the escape is kept, every glyph blank");

  // marks mode: the bridge answers with 「・」 marks, the guest string gets the marks
  Put(g, L"だよな～。\nやっぱモデルが着ると違うよな。");
  sent = Filter100(Text(g));
  Answer(g, Filter100, Hide(sent, true));
  Check(Text(g) == Hide(L"だよな～。", true) + L"\n" + Hide(L"やっぱモデルが着ると違うよな。", true), "marks: every glyph becomes a mark");

  // a character the filter rewrote (1.1.0 filter: 「∥」 -> "!!") has no partner in the line and is blanked like its neighbours
  auto bars = [](const std::wstring &s) { return std::regex_replace(s, std::wregex(L"\x2225"), L"!!"); };
  Put(g, L"えっ\x2225 そうなの");
  sent = bars(Text(g));
  MeguLitYuzu::Embed((uintptr_t)&g, bars, Hide(sent).data(), sent.size());
  Check(Text(g) == L"\x3000\x3000\x3000 \x3000\x3000\x3000\x3000", "a glyph the filter rewrote is blanked too");

  // never written: a translation (other length), a same-length answer that is not a blanking, an unchanged answer
  Put(g, line1);
  sent = Filter100(Text(g));
  Check(Answer(g, Filter100, L"哎呀……这个真的好帅啊！") == 0 && Text(g) == line1, "a translation is not written into guest memory");
  std::wstring same = sent;
  same[0] = L'哎';
  Check(Answer(g, Filter100, same) == 0 && Text(g) == line1, "a same-length answer that is not a blanking is not written");
  Check(Answer(g, Filter100, sent) == 0 && Answer(g, Filter100, L"") == 0 && Text(g) == line1, "an unchanged or empty answer leaves the line");

  // a string header that is not a line: nothing is read past it or written
  Put(g, line1);
  g.length = 0;
  Check(Answer(g, Filter100, Hide(sent)) == 0, "length 0: nothing written");
  g.length = 0x7fffffff;
  Check(Answer(g, Filter100, Hide(sent)) == 0, "a runaway length: nothing written");
  Check(MeguLitYuzu::Embed((uintptr_t)0, Filter100, Hide(sent).data(), sent.size()) == 0, "no string: nothing written");

  printf("%d failure(s)\n", failures);
  return failures;
}
