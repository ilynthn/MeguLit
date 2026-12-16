// SPDX-License-Identifier: GPL-3.0-or-later
// Self-test for ..\GuestText.h outside an emulator. Guest memory is a committed page of this process; the hook's filter and the
// bridge's answer are the rules of the real rows replayed here:
//   yuzu   OZMAFIA!! -vivace- (0100 2BE0 118A E000, Shift-JIS string at x1, LunaHook filter F0100509013040000 drops 「^」)
//   yuzu   ハミダシクリエイティブ (0100 6FF0 1415 2000, UTF-8 string at x1, no filter)
//   yuzu   an IL2CPP setter row (UTF-16 at x0 + 0x14) and a UTF-32 row
//   PPSSPP CLANNAD (ULJM05338, UTF-16 string at a0, filter ULJM05282 drops a line equal to the one before)
// The answers are what EmbedTextPolicy.Hide / Mark return for the line. Before the change these hooks were read-only
// ("embed=False" in the hook diagnostics), so the game's own text stayed in its text box whatever the hide mode.
// Build and run: run-guesttext.cmd (PASS/FAIL per case, exit code = failures). A tree from before the change has no GuestText.h:
// this file does not build there.
#include <cstdio>
#include <regex>
#include "../GuestText.h"

using namespace MeguLitGuest;
static int failures = 0;
static void Check(bool ok, const char *what)
{
  printf("%s %s\n", ok ? "PASS" : "FAIL", what);
  if (!ok)
    failures++;
}

// Two pages: the string lives at the end of the first, the second is the guard the game's next object would be in.
struct Guest
{
  uint8_t *page;
  Guest() { page = (uint8_t *)VirtualAlloc(nullptr, 0x2000, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE); }
  ~Guest() { VirtualFree(page, 0, MEM_RELEASE); }
  // puts `bytes` + terminator at `at`, 0xA5 everywhere else
  uintptr_t Put(const Bytes &bytes, size_t unit, size_t at = 0x100)
  {
    memset(page, 0xA5, 0x2000);
    memcpy(page + at, bytes.data(), bytes.size());
    memset(page + at + bytes.size(), 0, unit);
    return (uintptr_t)page + at;
  }
  bool Intact(size_t at, size_t n, size_t unit) const
  {
    for (size_t i = 0; i < 0x2000; i++)
      if ((i < at || i >= at + n + unit) && page[i] != 0xA5)
        return false;
    for (size_t k = 0; k < unit; k++)
      if (page[at + n + k])
        return false;
    return true;
  }
};
static Bytes Encode(const std::wstring &w, Codec c)
{
  Bytes b;
  if (c == Utf16)
    b.assign((const uint8_t *)w.data(), (const uint8_t *)w.data() + w.size() * 2);
  else if (c == Utf32)
    for (wchar_t ch : w)
    {
      uint32_t cp = ch;
      b.insert(b.end(), (uint8_t *)&cp, (uint8_t *)&cp + 4);
    }
  else
  {
    char buf[0x2000];
    int n = WideCharToMultiByte(c == Utf8 ? CP_UTF8 : 932, 0, w.data(), (int)w.size(), buf, sizeof(buf), nullptr, nullptr);
    b.assign(buf, buf + n);
  }
  return b;
}
// EmbedTextPolicy.Hide / Mark on a line without constructs
static std::wstring Hide(const std::wstring &s, bool marks = false)
{
  std::wstring r = s;
  for (auto &c : r)
    if (c != L' ' && c != L'\n' && c != L'\r' && c != 0x3000)
      c = c <= 0x7f ? (marks ? 0xFF65 : L' ') : ((marks && c >= 0xFF61 && c <= 0xFF9F) ? 0xFF65 : marks ? 0x30FB : 0x3000);
  return r;
}
static std::wstring NoCaret(const std::wstring &s) { return std::regex_replace(s, std::wregex(L"\\^"), L""); }
static std::wstring Same(const std::wstring &s) { return s; }

// One hook hit as GuestTextHook.h runs it: read, the row's filter, the line goes out, the bridge answers.
struct Hook
{
  Session session;
  uint32_t em;
  Codec codec;
  std::wstring (*filter)(const std::wstring &);
  std::wstring sent; // what the reader got for the last hit ("" = nothing went out)
  size_t Hit(uintptr_t p, const std::wstring *answer, bool marks = false, DWORD thread = 1)
  {
    sent.clear();
    Span s;
    Bytes text;
    if (!Terminated(p, codec, s) || !session.Read(thread, em, (uint64_t)em << 32, s, text))
      return 0;
    std::wstring line = filter(Wide(text.data(), text.size(), codec));
    if (line.empty())
    {
      session.Dropped(thread, em);
      return 0;
    }
    if (!session.Sent(thread, em, line))
      return 0;
    sent = line;
    std::wstring hidden = Hide(line, marks);
    return session.Answer(thread, em, answer ? *answer : hidden);
  }
};
static std::wstring Now(uintptr_t p, Codec c)
{
  Span s;
  return Terminated(p, c, s) ? Wide((const uint8_t *)s.p, s.n, c) : L"";
}
static bool Blank(const std::wstring &s, const std::wstring &keep = L"")
{
  if (s.empty())
    return false;
  for (wchar_t c : s)
    if (c != L' ' && c != 0x3000 && c != L'\n' && keep.find(c) == std::wstring::npos)
      return false;
  return true;
}

int main()
{
  Guest g;
  const std::wstring none;

  {
    // OZMAFIA!! -vivace-: 「^」 is the script's line break, the filter drops it; half-width kana is one byte
    const std::wstring text = L"「ｱﾊﾊ……ようこそ、^オズの国へ！」";
    Hook h{{}, 0x80058544, Sjis, NoCaret};
    Bytes raw = Encode(text, Sjis);
    uintptr_t p = g.Put(raw, 1);
    size_t wrote = h.Hit(p, nullptr);
    std::wstring now = Now(p, Sjis);
    Check(h.sent == NoCaret(text), "sjis: the reader gets the line as before (filter applied once)");
    Check(wrote > 0 && Blank(now, L"^"), "sjis: every character of the line is a blank in guest memory");
    Check(now.find(L'^') == text.find(L'^') && now.size() == text.size(), "sjis: the script's line break stays where it was");
    Check(g.Intact(0x100, raw.size(), 1), "sjis: same byte length, terminator and neighbours untouched");
    Check(g.page[0x100] == 0x81 && g.page[0x101] == 0x40 && g.page[0x102] == 0x20, "sjis: full-width -> 81 40, half-width kana -> 20");
  }
  {
    // ハミダシクリエイティブ: UTF-8, ASCII digits and a 2-byte character among 3-byte kana
    const std::wstring text = L"詩桜「あと10分……ね、é？」";
    Hook h{{}, 0x8003F6D4, Utf8, Same};
    Bytes raw = Encode(text, Utf8);
    uintptr_t p = g.Put(raw, 1);
    size_t wrote = h.Hit(p, nullptr);
    Check(wrote > 0 && Blank(Now(p, Utf8)), "utf8: every character is a blank in guest memory");
    Check(g.Intact(0x100, raw.size(), 1), "utf8: same byte length (3 bytes -> U+3000, 1 and 2 bytes -> spaces), neighbours untouched");
    // the same string again (the game redraws the line): read again as the original, hidden again
    wrote = h.Hit(p, nullptr);
    Check(h.sent == text, "revisit: a blanked string is read as the game wrote it");
    Check(Blank(Now(p, Utf8)), "revisit: and is blank again after the answer");
    // hide switched off: the bridge leaves the line alone (no answer reaches the hook), the original is back
    std::wstring unchanged = text;
    h.Hit(p, &unchanged);
    Check(Now(p, Utf8) == text, "hide off: the string is back as the game wrote it");
  }
  {
    // an IL2CPP row: UTF-16 at +0x14, rich-text tag and line break kept by the bridge's answer
    const std::wstring text = L"<color=#ff0000>ヤッベー……</color>\nこれマジでカッコイイじゃん！";
    std::wstring answer = Hide(text); // the bridge keeps rich-text tags: only what is outside them is blanked
    for (size_t i = 0, tag = 0; i < text.size(); i++)
    {
      tag = text[i] == L'<' ? 1 : tag;
      if (tag)
        answer[i] = text[i];
      tag = text[i] == L'>' ? 0 : tag;
    }
    Hook h{{}, 0x81541CB4, Utf16, Same};
    Bytes raw = Encode(text, Utf16);
    uintptr_t p = g.Put(raw, 2);
    size_t wrote = h.Hit(p, &answer);
    Check(wrote > 0 && Now(p, Utf16) == answer && g.Intact(0x100, raw.size(), 2), "utf16: glyphs blanked, tag and line break kept");
    // a translation is never written
    g.Put(raw, 2);
    Hook h2{{}, 0x81541CB4, Utf16, Same};
    std::wstring translation = L"糟了……这也太帅了吧！";
    Check(h2.Hit(p, &translation) == 0 && Now(p, Utf16) == text, "a translation is not written");
    std::wstring sameLength(text.size(), L'好');
    Check(h2.Hit(p, &sameLength) == 0 && Now(p, Utf16) == text, "an answer of the same length that is not the blanked line is not written");
    std::wstring empty;
    Check(h2.Hit(p, &empty) == 0 && Now(p, Utf16) == text, "an empty answer is not written");
  }
  {
    const std::wstring text = L"そう、だね……ABC";
    Hook h{{}, 0x80011111, Utf32, Same};
    Bytes raw = Encode(text, Utf32);
    uintptr_t p = g.Put(raw, 4);
    Check(h.Hit(p, nullptr) > 0 && Now(p, Utf32) == Hide(text) && g.Intact(0x100, raw.size(), 4), "utf32: blanked in place");
  }
  {
    // CLANNAD on PPSSPP: the function runs again for the line on screen, the row's filter drops the repeat
    static std::wstring last;
    last.clear();
    auto dedupe = [](const std::wstring &s) -> std::wstring
    {
      if (s == last)
        return L"";
      last = s;
      return s;
    };
    const std::wstring text = L"朋也「……なんだ、おまえか」";
    Hook h{{}, 0x880F240, Utf16, dedupe};
    Bytes raw = Encode(text, Utf16);
    uintptr_t p = g.Put(raw, 2);
    Check(h.Hit(p, nullptr) > 0 && Blank(Now(p, Utf16)), "repeat: the first call hides the line");
    h.Hit(p, nullptr);
    Check(h.sent.empty() && Blank(Now(p, Utf16)), "repeat: a call the filter drops sends nothing and the line stays hidden");
    h.Hit(p, nullptr);
    Check(Blank(Now(p, Utf16)), "repeat: and again");
  }
  {
    // the game copies the blanked string (its backlog): the copy is not a line
    const std::wstring text = L"うん、わかった。";
    Hook h{{}, 0x8003F6D4, Utf8, Same};
    uintptr_t p = g.Put(Encode(L"　　　", Utf8), 1);
    h.Hit(p, &none);
    Check(h.sent == L"　　　", "before anything was hidden a blank line goes out as it always did");
    p = g.Put(Encode(text, Utf8), 1);
    h.Hit(p, nullptr);
    Bytes copy((uint8_t *)p, (uint8_t *)p + Encode(text, Utf8).size());
    uintptr_t q = g.Put(copy, 1, 0x800);
    h.Hit(q, nullptr);
    Check(h.sent.empty(), "copy: a copy of a blanked line at another address is not sent as text");
  }
  {
    // marks mode
    const std::wstring text = L"ねえ、聞いてる？ｱ";
    Hook h{{}, 0x80058544, Sjis, Same};
    Bytes raw = Encode(text, Sjis);
    uintptr_t p = g.Put(raw, 1);
    h.Hit(p, nullptr, true);
    Check(Now(p, Sjis) == L"・・・・・・・・･" && g.Intact(0x100, raw.size(), 1), "marks: every character is a mark of its own width");
    Bytes copy((uint8_t *)p, (uint8_t *)p + raw.size());
    uintptr_t q = g.Put(copy, 1, 0x800);
    h.Hit(q, nullptr, true);
    Check(h.sent.empty(), "marks: a copy of a marked line is not sent as text");
    q = g.Put(Encode(L"・・・", Sjis), 1, 0x800);
    h.Hit(q, &none, true);
    Check(h.sent == L"・・・", "marks: a line of the game's own that is only 「・・・」 still goes out");
  }
  {
    // guards
    const std::wstring text = L"ここは読み取り専用。";
    Hook h{{}, 0x80058544, Sjis, Same};
    Bytes raw = Encode(text, Sjis);
    uintptr_t p = g.Put(raw, 1);
    DWORD old;
    VirtualProtect(g.page, 0x1000, PAGE_READONLY, &old);
    size_t wrote = h.Hit(p, nullptr);
    VirtualProtect(g.page, 0x1000, PAGE_READWRITE, &old);
    Check(wrote == 0 && h.sent == text && Now(p, Sjis) == text, "read-only guest memory: the line is read, nothing is written");

    // the string changed between the read and the answer
    Hook h2{{}, 0x80058544, Sjis, Same};
    Span s;
    Bytes got;
    Terminated(p, Sjis, s);
    h2.session.Read(1, h2.em, 0, s, got);
    h2.session.Sent(1, h2.em, text);
    Bytes other = Encode(L"べつの文字列だよ。。", Sjis);
    memcpy((void *)p, other.data(), other.size());
    Check(h2.session.Answer(1, h2.em, Hide(text)) == 0 && !memcmp((void *)p, other.data(), other.size()), "a string that changed since the read is not written");

    // an answer on another thread, or for another hook, is not this hit's answer
    p = g.Put(raw, 1);
    Terminated(p, Sjis, s);
    h2.session.Read(1, h2.em, 0, s, got);
    h2.session.Sent(1, h2.em, text);
    Check(h2.session.Answer(2, h2.em, Hide(text)) == 0 && h2.session.Answer(1, h2.em + 4, Hide(text)) == 0 && Now(p, Sjis) == text, "another thread's or another hook's answer is not written");
    // an answer without a line that went out (the filter was not reached)
    h2.session.Read(1, h2.em, 0, s, got);
    Check(h2.session.Answer(1, h2.em, Hide(text)) == 0 && Now(p, Sjis) == text, "no answer is written for a line that did not go out");

    // no terminator before the end of mapped memory, and a string over MaxBytes
    memset(g.page, 0x41, 0x2000);
    Check(!Terminated((uintptr_t)g.page + 0x1FF0, Sjis, s), "a string without a terminator inside mapped memory is not followed");
    g.page[0x1800] = 0;
    Check(!Terminated((uintptr_t)g.page, Sjis, s), "a string over MaxBytes is not followed");
    Check(!Terminated((uintptr_t)g.page + 0x1800, Sjis, s), "an empty string is not followed");

    // the address holds another string later: the old original is not put back over it
    Hook h3{{}, 0x80058544, Sjis, Same};
    p = g.Put(raw, 1);
    h3.Hit(p, nullptr);
    Bytes next = Encode(L"つぎの台詞。", Sjis);
    p = g.Put(next, 1);
    std::wstring unchanged = L"つぎの台詞。";
    h3.Hit(p, &unchanged);
    Check(h3.sent == L"つぎの台詞。" && Now(p, Sjis) == L"つぎの台詞。", "a reused address: the new string is read and left alone");
  }

  {
    // The setter has separate arguments. Test the actual name switch on the process control file.
    Guest names;
    const std::wstring line = L"ヤッベー…… これマジでカッコイイじゃん！", who = L"風真 玲太";
    Session session;
    Bytes rawLine = Encode(line, Utf16), rawWho = Encode(who, Utf16), got;
    uintptr_t p = g.Put(rawLine, 2), q = names.Put(rawWho, 2);
    Span text, name;
    auto hit = [&](const std::wstring *answer, bool dropped = false)
    {
      Terminated(p, Utf16, text), Terminated(q, Utf16, name);
      session.Read(1, 0x817e7da8, 0, text, got);
      Bytes actor;
      session.Beside(1, 0x817e7da8, name, &actor);
      Check(got == rawLine && actor == rawWho, "name: the reader receives only the dialogue and separate metadata");
      if (dropped)
        return session.Dropped(1, 0x817e7da8);
      session.Sent(1, 0x817e7da8, Wide(got.data(), got.size(), Utf16));
      if (answer)
        session.Answer(1, 0x817e7da8, *answer);
    };
    std::wstring hidden = Hide(line);
    wchar_t tmp[MAX_PATH];
    GetTempPathW(MAX_PATH, tmp);
    std::wstring folder = std::wstring(tmp) + L"MeguLit";
    CreateDirectoryW(folder.c_str(), nullptr);
    folder += L"\\draw";
    CreateDirectoryW(folder.c_str(), nullptr);
    auto file = folder + L"\\" + std::to_wstring(GetCurrentProcessId()) + L".txt";
    hit(&hidden);
    Check(Now(p, Utf16) == hidden && Now(q, Utf16) == who, "name: no request leaves the game plate visible");
    FILE *ctrl = nullptr;
    if (_wfopen_s(&ctrl, file.c_str(), L"wbx") != 0) return 1;
    const wchar_t on[] = L"\ufeff#cfg roles=0 embed=0 zh=0\r\n#names\r\n";
    fwrite(on, sizeof(wchar_t), _countof(on) - 1, ctrl);
    fclose(ctrl);
    hit(&hidden);
    Check(Now(p, Utf16) == hidden && Now(q, Utf16) == L"　　 　　" && names.Intact(0x100, rawWho.size(), 2), "name: hidden with the line, its blank kept, same length");
    hit(nullptr, true);
    Check(Now(p, Utf16) == hidden && Now(q, Utf16) == L"　　 　　", "name: a repeat the filter drops leaves line and name hidden");
    hit(nullptr);
    Check(Now(p, Utf16) == line && Now(q, Utf16) == who, "name: hide off, line and name are back as the game wrote them");
    std::wstring marked = Hide(line, true);
    hit(&marked);
    Check(Now(q, Utf16) == L"・・ ・・", "name: marks mode marks the name too");
    DeleteFileW(file.c_str());
    hit(&hidden);
    Check(Now(p, Utf16) == hidden && Now(q, Utf16) == who, "name: disabling replacement returns the plate while dialogue stays hidden");
  }

  {
    // only the line on screen stays blank: the next line of the same stream gives the line before its text back, another
    // stream's line stays; hide off (the bridge switches a stream off) and MeguLit going away give everything back
    Guest second, third;
    Session session;
    const std::wstring a = L"おはよう、朋也くん。", b = L"……ああ、おはよう。", c = L"古河 渚";
    Bytes rawA = Encode(a, Utf8), rawB = Encode(b, Utf8), rawC = Encode(c, Utf8), got;
    uintptr_t pa = g.Put(rawA, 1), pb = second.Put(rawB, 1), pc = third.Put(rawC, 1);
    const uint64_t dialogue = 1, name = 2;
    auto hit = [&](uintptr_t p, uint64_t stream, const std::wstring &text)
    {
      Span s;
      uint64_t held = ~0ull;
      Terminated(p, Utf8, s);
      session.Read(1, (uint32_t)stream, stream, s, got);
      session.Sent(1, (uint32_t)stream, text);
      session.Answer(1, (uint32_t)stream, Hide(text), &held);
      return held;
    };
    Check(hit(pa, dialogue, a) == dialogue && Blank(Now(pa, Utf8)), "ledger: the line is blank and its stream is reported as holding one");
    hit(pc, name, c);
    hit(pb, dialogue, b);
    Check(Now(pa, Utf8) == a && Blank(Now(pb, Utf8)), "ledger: the next line of the stream gives the line before its text back");
    Check(Blank(Now(pc, Utf8)), "ledger: another stream's line stays blank");
    Check(session.Restore(dialogue) == 1 && Now(pb, Utf8) == b && Blank(Now(pc, Utf8)), "ledger: a stream switched off gets its text back, the other stream keeps its blank");
    hit(pb, dialogue, b);
    Bytes other = Encode(L"かきかえた", Utf8);
    memcpy((void *)pc, other.data(), other.size()); // the game wrote something else over the name
    Check(session.RestoreAll() == 1 && Now(pb, Utf8) == b && !memcmp((void *)pc, other.data(), other.size()), "ledger: going away gives every blank its text back and leaves a string the game rewrote alone");
    Check(session.RestoreAll() == 0, "ledger: nothing is kept after that");
  }

  printf("%d failure(s)\n", failures);
  return failures;
}
