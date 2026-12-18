// SPDX-License-Identifier: GPL-3.0-or-later
// Self-test for ..\YuzuGuestText.h outside the emulator: the guest System.String is a plain struct, the hook's filter is the
// same rule as LunaHook F0100982015606000 (ときめきメモリアル Girl's Side 4th Heart 1.0.0: line breaks and "\n" escapes become one space), the answers
// are what EmbedTextPolicy.Hide / Mark return for that line. Replays the user's yuzu session of 2026-12-07 (hook-diagnostics:
// BQXN2@817E7DA8:JIT:YUZU, mode=hide, "embed=False"; reader: 「ヤッベー…… これマジでカッコイイじゃん！」 21 chars): the original
// stayed on screen because nothing wrote the guest string. Build and run: run-yuzuguest.cmd (PASS/FAIL per case, exit code =
// failures). A tree from before the fix has no YuzuGuestText.h: this file does not build there.
#include <windows.h>
#include <shlobj.h>
#include <shellapi.h>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <regex>
#include <string>
#include "../GuestText.h" // includes YuzuGuestText.h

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
static MeguLitGuest::Session session;
static std::wstring Text(const GuestString &g) { return std::wstring(g.chars, (size_t)g.length); }
const uint32_t Hook = 0x817e7da8; // the 1.0.0 setter; the glue uses the hook address as its stream
// YuzuEngine.cpp ListedSpan: the characters of the System.String, when its length is a line
static bool Span(GuestString &g, MeguLitGuest::Span &s)
{
  if (g.length <= 0 || (size_t)g.length > MeguLitYuzu::MaxChars)
    return false;
  s.p = (uintptr_t)g.chars, s.n = (size_t)g.length * sizeof(wchar_t), s.codec = MeguLitGuest::Utf16;
  return true;
}
// YuzuEngine.cpp ListedRead: what the hook reads for this call (a string blanked earlier is put back first). Empty: not followed.
static std::wstring Read(GuestString &g)
{
  MeguLitGuest::Span s;
  MeguLitGuest::Bytes text;
  if (!Span(g, s) || !session.Read(GetCurrentThreadId(), Hook, Hook, s, text))
  {
    session.Forget(GetCurrentThreadId());
    return L"";
  }
  return MeguLitGuest::Wide(text.data(), text.size(), MeguLitGuest::Utf16);
}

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
// One call of the setter, as the glue runs it: ListedRead, the table's filter then Session::Sent (ListedFilter), and the
// bridge's answer to the line that went out (ListedEmbed). Returns the guest bytes changed.
template <class Filter>
static size_t Call(GuestString &g, Filter filter, const std::wstring &reply)
{
  std::wstring read = Read(g);
  if (read.empty())
    return 0;
  std::wstring line = filter(read);
  if (!session.Sent(GetCurrentThreadId(), Hook, line))
    return 0;
  return session.Answer(GetCurrentThreadId(), Hook, reply);
}
static size_t Answer(GuestString &g, std::wstring (*filter)(const std::wstring &), const std::wstring &reply) { return Call(g, filter, reply); }

int main()
{
  const uint64_t title = 0x01005F700DC56000ull;
  const auto *body = MeguLitYuzu::Utf8Row(title, "1.0.0", 0x800141d0, 2);
  const auto *speaker = MeguLitYuzu::Utf8Row(title, "1.0.0", 0x8004ce20, 0);
  Check(body && body->arg == 0 && speaker && speaker->arg == 2, "message and speaker match the displayed lines");
  Check(!MeguLitYuzu::Utf8Row(title, "1.0.0", 0x8002be90, 0) &&
        !MeguLitYuzu::Utf8Row(title, nullptr, 0x800141d0, 2) && !MeguLitYuzu::Utf8Row(title, "1.0.1", 0x800141d0, 2) &&
        !MeguLitYuzu::Utf8Row(title + 1, "1.0.0", 0x800141d0, 2) && !MeguLitYuzu::Utf8Row(title, "1.0.0", 0x800141d0, 1),
        "prompt, unknown build, another title or upstream change keeps its own argument");

  auto normal = MeguLitYuzu::Utf8Row(title, "1.0.0", 0x8004a9dc, 21);
  auto focus = MeguLitYuzu::Utf8Row(title, "1.0.0", 0x8004a70c, 21);
  Check(normal && focus && normal->role == 'o' && focus->role == 'o' &&
        !MeguLitYuzu::Utf8Row(title, "1.0.1", 0x8004a9dc, 21) &&
        !MeguLitYuzu::Utf8Row(title, "1.0.0", 0x8004a70c, 20), "two label renderers, never command text");
  MeguLitYuzu::ChoiceList options{0x1000, 0x8000, 2};
  Check(options.Index(0x1008, 0x8000, 0x1048) == 0 && options.Index(0x18f0, 0x80c8, 0x1930) == 1 &&
        options.Index(0x1008, 0x80c8, 0x1048) < 0 && options.Index(0x1008, 0x8000, 0x8000) < 0 &&
        options.Index(0x1008, 0x8001, 0x1048) < 0 && options.Index(0x21d8, 0x8190, 0x2218) < 0,
        "the original string, label copy and button must all refer to the same visible row");
  options.count = 5;
  Check(options.Index(0x1008, 0x8000, 0x1048) < 0, "leave a paged menu to the game");
  MeguLitYuzu::TalkLayout label;
  Check(label.Label(1, 2, L"……") && label.x == 1 && label.y == 2 && label.lines[0] == 2 &&
        !label.Label(0, 2, L"未#n知") && !label.Label(1, 1, L"閉じる") && !label.Label(2, 2, L"戻る") &&
        !label.Label(0, 3, L"行　頭") && !label.Label(0, 3, L"行\\末") &&
        !label.Label(1, 3, L"１２３４５６７８９０１２３４５"), "one complete label, no controls or wrapping");

  const char *enter = MeguLitYuzu::WindowEvent(title, "1.0.0", 0x80044960);
  const char *leave = MeguLitYuzu::WindowEvent(title, "1.0.0", 0x80044a84);
  Check(enter && !std::strcmp(enter, "history-open") && leave && !std::strcmp(leave, "history-close") &&
            !MeguLitYuzu::WindowEvent(title, nullptr, 0x80044960) && !MeguLitYuzu::WindowEvent(title + 1, "1.0.0", 0x80044960) &&
            !MeguLitYuzu::WindowEvent(title, "1.0.1", 0x80044a84) && !MeguLitYuzu::WindowEvent(title, "1.0.0", 0x800448e0),
        "the two log transitions only, no per-frame handler or other release");
  const char *ask = MeguLitYuzu::WindowEvent(title, "1.0.0", 0x80044790);
  const char *done = MeguLitYuzu::WindowEvent(title, "1.0.0", 0x80044740);
  Check(ask && done && !strcmp(ask, "confirm-open") && !strcmp(done, "confirm-close") &&
        !MeguLitYuzu::WindowEvent(title, "1.0.0", 0x800445c0) &&
        !MeguLitYuzu::WindowEvent(title, "1.0.1", 0x80044790), "confirmation lifetime excludes the per-frame handler");
  MeguLitYuzu::TalkHeader left{0, 1, 40, 352}, right{0, 1, 220, 352};
  MeguLitYuzu::TalkLayout page;
  Check(body && speaker && body->role == 't' && speaker->role == 'n' &&
        page.Measure(left, body->role, L"左側　#n　#Color[1]次の行#Color[0]#n三行目", L"左側次の行三行目") &&
        page.x == 40 && page.y == 352 && page.lines[0] == 2 && page.lines[1] == 3 && page.lines[2] == 3,
        "ADV rows and a coloured word preserve the game's hard breaks");
  Check(page.Measure(right, 'n', L"話し手", L"話し手") && page.x == 220 && page.lines[0] == 3 && !page.lines[1],
        "moving name box uses this page's anchor, not the previous speaker");
  Check(page.Measure({0, 0, 0, 374}, 't', L"風が#n吹く", L"風が吹く") &&
        page.x + 48 == 173 && page.y + 54 == 420 && page.lines[0] == 2 && page.lines[1] == 2,
        "measured narration: two lines on the wide window");
  Check(page.Measure({0, 4, 230, 350}, 't', L"風が吹く", L"風が吹く") &&
        page.x + 48 == 173 && page.y + 54 == 427 &&
        page.Measure({0, 4, 230, 350}, 'n', L"話し手", L"話し手") && page.x + 92 == 220 && page.y - 12 == 384,
        "measured illustration: body and speaker have distinct origins");
  Check(!page.Measure({0, 0, 0, 374}, 'n', L"声", L"声") &&
        !page.Measure({0, 0, 0, 375}, 't', L"別", L"別") &&
        !page.Measure({0, 4, 229, 350}, 't', L"別", L"別") &&
        !page.Measure({1, 4, 230, 350}, 'n', L"別", L"別") &&
        !page.Measure({0, 2, 230, 350}, 't', L"別", L"別"),
        "measured variants only: no narration name, other origins, record types or reserved flags");
  Check(!page.Measure(left, 't', L"一#n二#n三#n四", L"一二三四") &&
        !page.Measure(left, 't', L"1#nA", L"1B") &&
        !page.Measure(left, 'n', L"名前#n", L"名前") &&
        !page.Measure({0, 0, 40, 352}, 't', L"場面", L"場面") &&
        !page.Measure({0, 1, 920, 352}, 'n', L"名前", L"名前") &&
        !page.Measure({0, 1, 220, 461}, 't', L"場面", L"場面"),
        "unsupported rows stay in the game");

  // the streams that are written: Girl's Side 4th Heart's dialogue setters, nothing else
  Check(MeguLitYuzu::Writable(0x0100B0100E26C000ull, 0x817e7da8) && MeguLitYuzu::Writable(0x0100B0100E26C000ull, 0x817e7da8)->arg == 2,
        "GS4 1.0.0 dialogue setter (x2) writes back");
  Check(MeguLitYuzu::Writable(0x0100B0100E26C000ull, 0x8154C5E0) != nullptr, "GS4 1.1.0 dialogue setter writes back");
  Check(!MeguLitYuzu::Writable(0x0100B0100E26C000ull, 0x81429f54) && !MeguLitYuzu::Writable(0x0100B0100E26C000ull, 0x8180633c) &&
            !MeguLitYuzu::Writable(0x0100B0100E26C000ull, 0x81DB3210),
        "GS4 choices, help and the other 1.1.0 stream stay read-only");
  Check(!MeguLitYuzu::Writable(0x010079201BD88000ull, 0x817e7da8) && !MeguLitYuzu::Writable(0x0100982015606000ull, 0x817e7da8),
        "another title at the same address stays read-only");

  GuestString g;
  // the user's line: the game breaks it after 「……」, the reader got it with a space
  const std::wstring line1 = L"ヤッベー……\nこれマジでカッコイイじゃん！";
  Put(g, line1);
  std::wstring sent = Filter100(Text(g));
  Check(sent == L"ヤッベー…… これマジでカッコイイじゃん！" && sent.size() == 21, "the hook sends the user's 21-character line");
  size_t n = Answer(g, Filter100, Hide(sent));
  Check(n > 0 && Text(g) == L"\x3000\x3000\x3000\x3000\x3000\x3000\n\x3000\x3000\x3000\x3000\x3000\x3000\x3000\x3000\x3000\x3000\x3000\x3000\x3000\x3000",
        "hide: every glyph of the guest string is blank, its line break kept");
  Check(g.length == 21 && g.klass == 0x1111 && g.next == 0xA5A5A5A5A5A5A5A5ull, "hide: length, header and the next object untouched");
  // the game hands the same string to the setter again (a load, a replay): the hook reads the real line, the answer blanks it again
  const std::wstring blanked = Text(g);
  Check(Read(g) == line1 && Text(g) == line1, "read again: the original is back before the hook reads it (the reader gets the line)");
  Check(session.Sent(GetCurrentThreadId(), Hook, Filter100(line1)) && session.Answer(GetCurrentThreadId(), Hook, Hide(sent)) > 0 && Text(g) == blanked,
        "read again with hide on: blanked again before the game draws it");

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
  Call(g, bars, Hide(sent));
  Check(Text(g) ==L"\x3000\x3000\x3000 \x3000\x3000\x3000\x3000", "a glyph the filter rewrote is blanked too");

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

  // ---- the string may be the game's own copy of the script line, read again later (GuestText.h Session, same glue) ----
  session.RestoreAll();
  GuestString a, b;
  const std::wstring line2 = L"だよな～。\nやっぱモデルが着ると違うよな。";
  Put(a, line1);
  Answer(a, Filter100, Hide(Filter100(line1)));
  Check(Text(a) == Hide(L"ヤッベー……") + L"\n" + Hide(L"これマジでカッコイイじゃん！"), "hide: the line on screen is blank");
  // the next line of the stream: the previous one gets its text back (the game's backlog shows it), only the line on screen is blank
  Put(b, line2);
  Answer(b, Filter100, Hide(Filter100(line2)));
  Check(Text(a) == line1 && Text(b) != line2, "next line: the previous line has its text back, the new one is blank");
  // hide switched off (the bridge switches the stream off): the line on screen gets its text back
  Check(session.Restore(Hook) == 1 && Text(b) == line2, "hide off: the blanked line has its text back");
  // MeguLit going away: every line gets its text back
  Put(a, line1);
  Answer(a, Filter100, Hide(Filter100(line1)));
  Check(session.RestoreAll() == 1 && Text(a) == line1, "MeguLit going away: every blanked line has its text back");
  // a string the game rewrote after it was blanked (the object was reused for another line) is left as the game wrote it
  Put(a, line1);
  Answer(a, Filter100, Hide(Filter100(line1)));
  Put(a, line2);
  Check(session.RestoreAll() == 0 && Text(a) == line2, "a string the game rewrote is not overwritten with an old line");
  // the hook's filter drops a line (a repeat): no answer comes, the string put back for the read is blanked again at once
  Put(a, line1);
  Answer(a, Filter100, Hide(Filter100(line1)));
  const std::wstring blank1 = Text(a);
  Check(Read(a) == line1, "a repeat is read as the real line");
  session.Dropped(GetCurrentThreadId(), Hook);
  Check(Text(a) == blank1, "the filter dropped it: blank again, the game never draws the original");
  session.RestoreAll();

  // ---- the running title when the hook comes in after the boot (the boot log call already happened) ----
  const std::string boot1 = "[   1.204] Frontend <Info> main.cpp:BootGame:2133: Booting game: 01002BE0118AE000 | OZMAFIA!! -vivace- (64-bit) | 1.0.0\n";
  const std::string boot2 = "[  95.511] Frontend <Info> main.cpp:BootGame:2133: Booting game: 0100B0100E26C000 | \xE3\x81\xA8\xE3\x81\x8D\xE3\x82\x81\xE3\x81\x8D (64-bit) | 1.0.0\n[  96.000] Loader <Info> ...\n";
  Check(MeguLitYuzu::TitleFromLog(boot1 + boot2) == 0x0100B0100E26C000ull, "the last boot in the log is the running title");
  Check(MeguLitYuzu::TitleFromLog("Booting game: 0100b0100e26c000 | x | 1.0.0") == 0x0100B0100E26C000ull, "lower-case title id");
  Check(MeguLitYuzu::TitleFromLog("no boot yet\n") == 0 && MeguLitYuzu::TitleFromLog("Booting game: 0100B01 | x") == 0 &&
            MeguLitYuzu::TitleFromLog("Booting game: {:016X} | {} | {}") == 0,
        "no boot line, a cut id or the format string itself: unknown");
  wchar_t tmp[MAX_PATH];
  GetTempPathW(MAX_PATH, tmp);
  std::wstring root = std::wstring(tmp) + L"megulit-yuzuguest-" + std::to_wstring(GetCurrentProcessId());
  auto write = [](const std::wstring &dir, const std::wstring &name, const std::string &text) {
    SHCreateDirectoryExW(nullptr, dir.c_str(), nullptr);
    HANDLE h = CreateFileW((dir + L"\\" + name).c_str(), GENERIC_WRITE, 0, nullptr, CREATE_ALWAYS, 0, nullptr);
    DWORD n = 0;
    WriteFile(h, text.data(), (DWORD)text.size(), &n, nullptr);
    CloseHandle(h);
  };
  FILETIME now{}, hourAgo{}, hourLater{};
  GetSystemTimeAsFileTime(&now);
  ULARGE_INTEGER u{now.dwLowDateTime, now.dwHighDateTime}, v = u;
  u.QuadPart -= 36000000000ull, v.QuadPart += 36000000000ull;
  hourAgo = {u.LowPart, u.HighPart}, hourLater = {v.LowPart, v.HighPart};
  // portable Eden: emu\user\log\eden_log.txt next to eden.exe
  write(root + L"\\portable\\user\\log", L"eden_log.txt", boot1 + boot2);
  Check(MeguLitYuzu::TitleFromEmulatorLog(root + L"\\portable\\eden.exe", L"", hourAgo) == 0x0100B0100E26C000ull,
        "late attach, portable emulator: the title comes from user\\log");
  Check(MeguLitYuzu::TitleFromEmulatorLog(root + L"\\portable\\eden.exe", L"", hourLater) == 0,
        "a log older than the emulator process names no title");
  // installed yuzu: %APPDATA%\yuzu\log\yuzu_log.txt
  write(root + L"\\appdata\\yuzu\\log", L"yuzu_log.txt", boot2);
  Check(MeguLitYuzu::TitleFromEmulatorLog(root + L"\\installed\\yuzu.exe", root + L"\\appdata", hourAgo) == 0x0100B0100E26C000ull,
        "late attach, installed emulator: the title comes from %APPDATA%\\<name>\\log");
  Check(MeguLitYuzu::TitleFromEmulatorLog(root + L"\\installed\\citron.exe", root + L"\\appdata", hourAgo) == 0,
        "another emulator's log folder is not read");
  SHFILEOPSTRUCTW del{};
  std::wstring from = root + L'\0';
  del.wFunc = FO_DELETE, del.pFrom = from.c_str(), del.fFlags = FOF_NO_UI;
  SHFileOperationW(&del);

  // draw.yuzuGuestMethods (core/engine-draw.cjs): the game's own diff names its text method; the kernel names none
  {
    const uint64_t hakuouki = 0x01007FF023A0E000ull;
    const std::wstring control = L"\ufeff#cfg roles=0 embed=0 zh=1\r\n#names\r\n"
                                 L"#yuzumethod 01007FF023A0E000:App.TMPRuby.SetTextAndExpandRuby@1\r\n"
                                 L"#yuzumethod 01007FF023A0E000:App.TMPRuby.SetTextAndExpandRuby@1\r\n"
                                 L"#yuzumethod 0100AAAABBBB0000:.Talk.Say@2\r\n"
                                 L"#yuzumethod 01007FF023A0E000:TMPRuby.SetText@9\r\n"
                                 L"#yuzumethod 01007ff023a0e000:App.TMPRuby.Lower@1\r\n"
                                 L"#yuzumethod 01007FF023A0E000:App.1Bad.Name@1\r\n"
                                 L"#yuzumethod 01007FF023A0E000:App.Cut.Off@1";
    auto mine = MeguLitYuzu::GuestMethodsOf(control, hakuouki);
    Check(mine.size() == 1 && mine[0].space == "App" && mine[0].klass == "TMPRuby" && mine[0].name == "SetTextAndExpandRuby" && mine[0].arg == 1,
          "#yuzumethod: the title's one method, namespace, class, name and register, once");
    auto other = MeguLitYuzu::GuestMethodsOf(control, 0x0100AAAABBBB0000ull);
    Check(other.size() == 1 && other[0].space.empty() && other[0].klass == "Talk" && other[0].name == "Say" && other[0].arg == 2,
          "#yuzumethod: an empty namespace");
    Check(MeguLitYuzu::GuestMethodsOf(control, 0x0100000000001000ull).empty() &&
              MeguLitYuzu::GuestMethodsOf(L"\ufeff#cfg roles=0 embed=0 zh=1\r\n#names\r\n", hakuouki).empty(),
          "no #yuzumethod line for the title: no method of its own (the kernel default)");
    // source.yuzuUnitySetters (the Switch layer): a line of its own, never part of another
    Check(MeguLitYuzu::UnitySettersWanted(L"﻿#cfg roles=0 embed=0 zh=1\r\n#yuzuunity\r\n") &&
              !MeguLitYuzu::UnitySettersWanted(control) &&
              !MeguLitYuzu::UnitySettersWanted(L"﻿#cfg roles=0 embed=0 zh=1\r\n#yuzuunity2\r\n"),
          "#yuzuunity: the generic Unity setters only when the line is there");
    MeguLitYuzu::GuestMethod m;
    Check(!MeguLitYuzu::ParseGuestMethod(L"01007FF023A0E000:App.TMPRuby@1", m) && !MeguLitYuzu::ParseGuestMethod(L"01007FF023A0E000:App..Set@1", m) &&
              !MeguLitYuzu::ParseGuestMethod(L"01007FF023A0E000:App.TMP-Ruby.Set@1", m) && !MeguLitYuzu::ParseGuestMethod(L"1007FF023A0E000:App.T.S@1", m),
          "a malformed method name is not a method");
    Check(MeguLitYuzu::ParseGuestMethod(L"01007FF023A0E000:App.TMPRuby.SetTextAndExpandRuby@1/center", m) && m.arg == 1 && m.center &&
              MeguLitYuzu::ParseGuestMethod(L"01007FF023A0E000:App.TMPRuby.SetTextAndExpandRuby@1", m) && !m.center &&
              !MeguLitYuzu::ParseGuestMethod(L"01007FF023A0E000:App.TMPRuby.Set@1/2", m) && !MeguLitYuzu::ParseGuestMethod(L"01007FF023A0E000:App.TMPRuby.Set@1/centre", m) &&
              !MeguLitYuzu::ParseGuestMethod(L"01007FF023A0E000:App.TMPRuby.Set@1/", m) && !MeguLitYuzu::ParseGuestMethod(L"01007FF023A0E000:App.TMPRuby.Set@1/centerX", m),
          "#yuzumethod: the optional /center (the component's alignment says whether the line is centred)");
  }

  printf("%d failure(s)\n", failures);
  return failures;
}
