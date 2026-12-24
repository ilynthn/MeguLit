// SPDX-License-Identifier: GPL-3.0-or-later
// Self-test for ..\MeguLitGdiHide.h outside a game: LunaHook's types are stubbed, the GDI side is a real memory DC.
// Replays the BRUNS flow seen in ダストマニア・グロテスク (libscr.dll builds the line with std::wstring::push_back, one
// UTF-16 character per hook call, then draws it with TextOutW into a DIB) and checks what may and may not be drawn.
// Build and run: run.cmd (prints PASS/FAIL per case, exit code = failures).
#include "GdiHideFixture.h"

static int failures = 0;
static void Check(bool ok, const char *name)
{
  printf("%s %s\n", ok ? "PASS" : "FAIL", name);
  if (!ok)
    failures++;
}
static HDC FontDC(int height)
{
  HDC dc = CreateCompatibleDC(nullptr);
  SelectObject(dc, CreateFontW(height, 0, 0, 0, 400, 0, 0, 0, SHIFTJIS_CHARSET, 0, 0, 0, 0, L"MS Gothic"));
  return dc;
}
static bool SkipW(HDC dc, const wchar_t *s) { return MeguLitGdiHide::Skip(dc, s, (int)wcslen(s), "TextOutW"); }
static std::string Sjis(const wchar_t *s, int n)
{
  char out[512];
  int m = WideCharToMultiByte(932, 0, s, n, out, sizeof out, nullptr, nullptr);
  return std::string(out, m > 0 ? m : 0);
}
// A hook that hands over the whole line at once in Shift-JIS (LunaHook's Ciel hook: 【隼人】「もう、大丈夫なのか？」).
static void FeedSjis(const ThreadParam &tp, const wchar_t *s)
{
  HookParam hp{0, 932};
  std::string a = Sjis(s, (int)wcslen(s));
  TextBuffer b{};
  memcpy(b.data, a.data(), a.size());
  b.size = a.size();
  MeguLitGdiHide::Feed(tp, hp, b);
}
// The declaration HookBridge maps (native/HookBridge.cs SyncNameSpan): Local\MeguLitNameSpan-<pid> {magic 'MGNB', version 1, open, close}.
#pragma pack(push, 4)
struct SpanDecl
{
  DWORD magic, version;
  wchar_t open, close;
};
#pragma pack(pop)
// One character per TextOutA call, as Ciel draws its text window and its name plate.
static bool CharA(HDC dc, wchar_t c)
{
  std::string a = Sjis(&c, 1);
  return MeguLitGdiHide::SkipA(dc, a.data(), (int)a.size(), "TextOutA");
}
// Ciel's way, one line: the hook text (name in brackets, then the line), the plate drawn one character per call, then the line's
// characters after the name. Returns how many of the line's characters were hidden; *plate how many of the plate's.
static int CielLine(const ThreadParam &tp, HDC plateFont, HDC textFont, const wchar_t *hooked, const wchar_t *name, const wchar_t *line, int *plate)
{
  Sleep(450);
  FeedSjis(tp, hooked);
  *plate = 0;
  for (const wchar_t *p = name; *p; p++)
    *plate += CharA(plateFont, *p);
  int hidden = 0;
  for (const wchar_t *p = line; *p; p++)
    hidden += CharA(textFont, *p);
  return hidden;
}

int main()
{
  ThreadParam dialogue{1, 0x7000, 0x1011d000, 0};
  HDC body = FontDC(26), ruby = FontDC(12);
  // A manually selected draw API has already reported its text from inside
  // that very call. Replacing it there would wait for its own return.
  for (uintptr_t api : {(uintptr_t)TextOutA, (uintptr_t)TextOutW, (uintptr_t)ExtTextOutA, (uintptr_t)ExtTextOutW,
                        (uintptr_t)DrawTextA, (uintptr_t)DrawTextW, (uintptr_t)DrawTextExA, (uintptr_t)DrawTextExW})
  {
    FeedSjis({1, api, 0x26b14, 0}, L"診察を受ける男");
    Check(attached == 0 && !SkipW(body, L"診察を受ける男"), "a draw stream stays readable without replacing itself");
  }
  Check(!SkipW(body, L"そう思って"), "nothing is hidden before the selected stream delivered text");
  FeedChars(dialogue, L"そう思って、耳を澄まそうとする。");
  Check(attached == 1, "GDI functions attached on the first delivered text");
  Check(SkipW(body, L"そう思って、耳を澄まそうとする。"), "the whole line drawn by TextOutW is hidden");
  Check(SkipW(body, L"耳を澄まそうとする。"), "a wrapped second row of the line is hidden");
  Check(SkipW(body, L"  そう思って、\x3000"), "padding blanks around the drawn text are ignored");
  Check(logs >= 2, "the first hidden string of the line is reported (armed + hit)");
  Check(SkipW(ruby, L"みみ"), "ruby (kana only, smaller font) right after the line is hidden");
  Check(!SkipW(body, L"みみ"), "kana in the body font that is not in the line stays");
  Check(!SkipW(body, L"セーブ"), "menu text that is not in the line stays");
  Check(!SkipW(body, L"   "), "blank strings pass through");
  Check(MeguLitGdiHide::SkipA(body, "\x82\xbb\x82\xa4\x8e\x76\x82\xc1\x82\xc4", -1, "TextOutA"), "Shift-JIS TextOutA of the line is hidden");
  Sleep(450);
  FeedChars(dialogue, L"次の行だ。");
  Check(SkipW(body, L"次の行だ。"), "the next line is hidden");
  Check(SkipW(body, L"そう思って、耳を澄まそうとする。"), "the previous line (still on the page) stays hidden");
  Sleep(450);
  FeedChars(dialogue, L"よく聴き知っている類たぐいの音だ。");
  Check(SkipW(body, L"よく聴き知っている類の音だ。"), "a line drawn without the inline ruby reading the stream carries is hidden");
  Check(SkipW(body, L"類"), "a ruby base drawn on its own is hidden");
  Check(SkipW(ruby, L"たぐい"), "its reading in the ruby font is hidden");
  Check(!SkipW(body, L"よく知らない音だ。"), "a different line with the same kana stays");
  selected = false;
  Check(!SkipW(body, L"次の行だ。"), "nothing is hidden once the host switches the stream off");
  selected = true;
  // E578 character blanking: the engine gets a same-width blank for every drawn character; markup and controls stay
  Check(MeguLitGdiHide::BlankChar(L'\x985e') == 0x3000, "a kanji becomes an ideographic space");
  Check(MeguLitGdiHide::BlankChar(L'\x3042') == 0x3000 && MeguLitGdiHide::BlankChar(L'\x3001') == 0x3000, "kana and punctuation become ideographic spaces");
  Check(MeguLitGdiHide::BlankChar(L'\xff71') == L' ', "a half-width katakana becomes a half-width space");
  Check(MeguLitGdiHide::BlankChar(L'&') == L'&' && MeguLitGdiHide::BlankChar(L'R') == L'R' && MeguLitGdiHide::BlankChar(L'\n') == L'\n', "ASCII script markup and line breaks stay");
  Sleep(450);
  FeedChars(dialogue, L"\x3042");
  int before = logs;
  MeguLitGdiHide::BlankChar(L'\x3042');
  MeguLitGdiHide::BlankChar(L'\x3044');
  Check(logs == before + 1, "the first blanked character of a new line is reported once");

  // 2026-11-29 revert of #1436: a font-height rule for every engine let short strings of the line in another font be drawn (a
  // wrapped tail, ruby, a second dialogue size showed through). Without an engine declaration the GDI hide decides by the text alone.
  Sleep(450);
  FeedChars(dialogue, L"「美咲も鷹也も、もう帰ろうよ」");
  Check(SkipW(body, L"「美咲も鷹也も、もう帰ろうよ」"), "the line is hidden");
  HDC other = FontDC(20);
  Check(SkipW(other, L"美咲") && SkipW(other, L"よ」"), "short strings of the line in another font are hidden too (no font rule for every engine)");
  // 2026-11-29 name plates, per engine (群友, a Ciel game: 「人名也会被隐藏」; the hook text carries the speaker as 【隼人】 before the line)
  ThreadParam ciel{1, 0x43d1f7, 0, 0};
  HDC name40 = FontDC(40), text48 = FontDC(48);
  const wchar_t *q1 = L"「もう、大丈夫なのか？」";
  int plate = 0, n = CielLine(ciel, name40, text48, L"【隼人】「もう、大丈夫なのか？」", L"隼人", q1, &plate);
  Check(n == (int)wcslen(q1) && plate == 2, "an engine without a name declaration: unchanged, the plate's 隼人 is hidden with the line (the reader shows the speaker)");
  // the engine profile declares hide.nameChannel 'inline' with hide.nameBrackets '【】' (core/profiles/engines/ciel.cjs): HookBridge maps it
  wchar_t mapName[64];
  swprintf_s(mapName, L"Local\\MeguLitNameSpan-%lu", GetCurrentProcessId());
  HANDLE span = CreateFileMappingW(INVALID_HANDLE_VALUE, nullptr, PAGE_READWRITE, 0, sizeof(SpanDecl), mapName);
  auto *decl = (SpanDecl *)MapViewOfFile(span, FILE_MAP_WRITE, 0, 0, sizeof(SpanDecl));
  decl->magic = 0x424E474D;
  decl->version = 1;
  decl->open = L'【';
  decl->close = L'】';
  Sleep(1100); // the DLL looks for the declaration at most once a second
  n = CielLine(ciel, name40, text48, L"【隼人】「もう、大丈夫なのか？」", L"隼人", q1, &plate);
  Check(plate == 0, "declared 【】: the plate keeps 隼人");
  Check(n == (int)wcslen(q1), "declared 【】: the line after the name is hidden");
  const wchar_t *q2 = L"「隼人も、もう帰ろうよ」";
  n = CielLine(ciel, name40, text48, L"　【美咲】\n「隼人も、もう帰ろうよ」", L"美咲", q2, &plate);
  Check(plate == 0 && n == (int)wcslen(q2), "declared 【】: blanks and a line break around the name; a name the line itself says (隼人) stays hidden as the line's");
  // the plate's characters are also in the line, or in the previous line (the speaker was just addressed by name)
  n = CielLine(ciel, name40, text48, L"【美咲】「隼人も、もう帰ろうよ」", L"美咲", q2, &plate);
  const wchar_t *q4 = L"「ああ」";
  n = CielLine(ciel, name40, text48, L"【隼人】「ああ」", L"隼人", q4, &plate);
  Check(plate == 0 && n == (int)wcslen(q4), "declared 【】: the plate keeps 隼人 although the previous line said 隼人");
  const wchar_t *q5 = L"「隼人って呼んでくれ」";
  n = CielLine(ciel, name40, text48, L"【隼人】「隼人って呼んでくれ」", L"隼人", q5, &plate);
  Check(plate == 0 && n == (int)wcslen(q5), "declared 【】: the plate keeps 隼人 although its own line says 隼人, and that line is hidden whole");
  const wchar_t *q6 = L"「人が多いね」";
  n = CielLine(ciel, name40, text48, L"【真人】「人が多いね」", L"真人", q6, &plate);
  Check(plate == 0 && n == (int)wcslen(q6), "declared 【】: one kanji shared with the line (人) stays on the plate");
  // not a speaker the way the reader splits one: the whole line is the line's
  const wchar_t *q7 = L"【注意】この作品はフィクションです";
  n = CielLine(ciel, name40, text48, q7, L"", q7, &plate);
  Check(n == (int)wcslen(q7), "declared 【】: 【注意】 followed by narration is not a speaker, the whole line is hidden (as the reader shows it whole)");
  n = CielLine(ciel, name40, text48, L"【注意は大事だ", L"", L"【注意は大事だ", &plate);
  Check(n == (int)wcslen(L"【注意は大事だ"), "declared 【】: an unclosed bracket leaves the whole line to hide (nothing of the text is swallowed)");
  n = CielLine(ciel, name40, text48, L"そう思って、耳を澄まそうとする。", L"", L"そう思って、耳を澄まそうとする。", &plate);
  Check(n == (int)wcslen(L"そう思って、耳を澄まそうとする。"), "declared 【】: a narration line without a name is hidden whole");
  decl->open = 0;
  n = CielLine(ciel, name40, text48, L"【隼人】「もう、大丈夫なのか？」", L"隼人", q1, &plate);
  Check(plate == 2, "the declaration withdrawn: unchanged behaviour again");

  // 2026-11-29 (たいせつなきみのために、ぼくにできるいちばんのこと, Ciel; 群友: 原文第二行没藏住): the engine draws one character per
  // TextOutA call (shadow, then body) at the game's text speed; the second row of a long line comes more than
  // SingleCharWindow after the hook delivered the line. Without the engine's switch (the kernel rule) it is drawn.
  const wchar_t *longLine = L"「うわっ！　オーボー！　いいですよ？　だったら生徒会長権限で先輩も道連れにしちゃいますから」";
  const size_t row = wcslen(L"「うわっ！　オーボー！　いいですよ？　だったら生徒会長権");
  auto drawLine = [&](size_t from, size_t to) { bool hidden = true; for (size_t i = from; i < to; i++) { if (longLine[i] == 0x3000) continue; /* a blank: nothing to hide */ hidden = CharA(text48, longLine[i]) && hidden; hidden = CharA(text48, longLine[i]) && hidden; } return hidden; };
  Sleep(450);
  FeedSjis(ciel, longLine);
  Check(drawLine(0, row), "slow text: the first row, drawn inside the time window, is hidden");
  Sleep(MeguLitGdiHide::SingleCharWindow + 200);
  Check(!CharA(text48, L'限'), "kernel rule (no engine switch): a single character after the time window is drawn");
  MeguLitGdiHide::CharsInOrder = true;
  Sleep(450);
  FeedSjis(ciel, longLine);
  Check(drawLine(0, row), "Ciel switch: the first row is hidden");
  Sleep(MeguLitGdiHide::SingleCharWindow + 200);
  Check(drawLine(row, wcslen(longLine)), "Ciel switch: the second row, drawn after the time window, is hidden (shadow and body)");
  Check(drawLine(0, wcslen(longLine)), "Ciel switch: the page drawn again from its start is hidden");
  Check(!CharA(text48, L'セ') && !CharA(name40, L'京'), "Ciel switch: a character that does not continue the line stays");
  // a run of one character (ああああああ, ――――) and an inline ruby reading longer than three kana, both drawn after the window
  auto drawAll = [&](const wchar_t *s, size_t from) { bool hidden = true; for (size_t i = from; s[i]; i++) { if (s[i] == 0x3000) continue; hidden = CharA(text48, s[i]) && hidden; hidden = CharA(text48, s[i]) && hidden; } return hidden; };
  const wchar_t *runLine = L"「もう、本当にいい加減にしてよね……ああああああっ、もうだめだって言ってるでしょ」";
  const size_t runRow = wcslen(L"「もう、本当にいい加減にしてよね……");
  Sleep(450);
  FeedSjis(ciel, runLine);
  for (size_t i = 0; i < runRow; i++)
    CharA(text48, runLine[i]);
  Sleep(MeguLitGdiHide::SingleCharWindow + 200);
  Check(drawAll(runLine, runRow), "Ciel switch: after the window, a row past a run of one character (ああああああっ) is hidden");
  Sleep(450);
  FeedSjis(ciel, L"「君の大切たいせつな約束やくそくだから、ずっと覚えてるよ。だから忘れないで、絶対ぜったいに」");
  const wchar_t *drawnRuby = L"「君の大切な約束だから、ずっと覚えてるよ。だから忘れないで、絶対に」";
  const size_t rubyRow = wcslen(L"「君の大切な約束だから、ずっと");
  for (size_t i = 0; i < rubyRow; i++)
    CharA(text48, drawnRuby[i]);
  Sleep(MeguLitGdiHide::SingleCharWindow + 200);
  Check(drawAll(drawnRuby, rubyRow), "Ciel switch: after the window, a row drawn without inline ruby readings of four kana is hidden");
  // the line names the speaker first (京梅さんは…) and the name plate is drawn again after the window (a menu closed): the
  // plate stays, and the dialogue's place in the line is not moved by it
  const wchar_t *nameLine = L"京梅さんは、寮長権限で休日外出禁止にしちゃうって言ってたけど、本当にやるのかな";
  const size_t nameRow = wcslen(L"京梅さんは、寮長権限で休日外出禁止にしちゃうって");
  Sleep(450);
  FeedSjis(ciel, nameLine);
  CharA(name40, L'京');
  CharA(name40, L'梅');
  for (size_t i = 0; i < nameRow; i++)
    CharA(text48, nameLine[i]);
  Sleep(MeguLitGdiHide::SingleCharWindow + 200);
  bool plateStays = !CharA(name40, L'京') & !CharA(name40, L'梅');
  Check(plateStays, "Ciel switch: the name plate drawn again after the window stays");
  Check(drawAll(nameLine, nameRow), "Ciel switch: the dialogue drawn after the name plate is still hidden");
  MeguLitGdiHide::CharsInOrder = false;
  // both declarations at once (Ciel: name brackets and the in-order switch): the plate drawn again after the time window keeps
  // its name, the second row of the line is still hidden
  MeguLitGdiHide::CharsInOrder = true;
  decl->open = L'【';
  Sleep(1100); // the DLL looks for the declaration at most once a second
  const wchar_t *both = L"「隼人も、もう帰ろうよ。だって先輩も待ってるって言ってたじゃない」";
  const size_t bothRow = wcslen(L"「隼人も、もう帰ろうよ。だって");
  Sleep(450);
  FeedSjis(ciel, L"【隼人】「隼人も、もう帰ろうよ。だって先輩も待ってるって言ってたじゃない」");
  CharA(name40, L'隼');
  CharA(name40, L'人');
  for (size_t i = 0; i < bothRow; i++)
    CharA(text48, both[i]);
  Sleep(MeguLitGdiHide::SingleCharWindow + 200);
  Check(!CharA(name40, L'隼') && !CharA(name40, L'人'), "brackets and in-order: the plate drawn again after the window keeps 隼人");
  bool rest = true;
  for (size_t i = bothRow; both[i]; i++)
    rest = CharA(text48, both[i]) && rest;
  Check(rest, "brackets and in-order: the second row after the window is hidden");
  MeguLitGdiHide::CharsInOrder = false;
  decl->open = 0;
  // review cases (in-order switch on): a choice drawn in the dialogue font after the window is not the line's
  MeguLitGdiHide::CharsInOrder = true;
  const wchar_t *tired = L"「そうだね、もう帰ろうか。今日はもう疲れたし」";
  Sleep(450);
  FeedSjis(ciel, tired);
  for (const wchar_t *p = tired; *p; p++)
    CharA(text48, *p);
  Sleep(MeguLitGdiHide::SingleCharWindow + 200);
  int choice = 0;
  for (const wchar_t *p = L"今日は疲れた"; *p; p++)
    choice += CharA(text48, *p);
  Check(choice <= 1, "in-order: a choice drawn after the window (今日は疲れた) is not hidden as the line");
  // a name the line mentions mid-line (no brackets) drawn on the plate after the window stays
  const wchar_t *mid = L"「それなら隼人も一緒に行こうよ、きっと楽しいから」";
  Sleep(450);
  FeedSjis(ciel, mid);
  CharA(name40, L'隼');
  CharA(name40, L'人');
  for (const wchar_t *p = mid; *p; p++)
    CharA(text48, *p);
  Sleep(MeguLitGdiHide::SingleCharWindow + 200);
  Check(!CharA(name40, L'隼') && !CharA(name40, L'人'), "in-order: the plate naming someone mid-line stays after the window");
  // brackets declared: the plate drawn with a shadow (each character twice) stays; plate and dialogue in one height keep the dialogue hidden
  decl->open = L'【';
  Sleep(1100);
  const wchar_t *same = L"「ああ、そうかあ。あたしも行く」";
  Sleep(450);
  FeedSjis(ciel, L"【あかり】「ああ、そうかあ。あたしも行く」");
  int shadowPlate = 0;
  for (const wchar_t *p = L"あかり"; *p; p++)
    shadowPlate += CharA(name40, *p) + CharA(name40, *p);
  Check(shadowPlate == 0, "brackets: the plate drawn with a shadow (each character twice) stays");
  Sleep(450);
  FeedSjis(ciel, L"【あかり】「ああ、そうかあ。あたしも行く」");
  for (const wchar_t *p = L"あかり"; *p; p++)
    CharA(text48, *p);
  int sameHidden = 0;
  for (const wchar_t *p = same; *p; p++)
    sameHidden += CharA(text48, *p);
  Check(sameHidden == (int)wcslen(same), "brackets: plate and dialogue in the same height, every dialogue character is hidden (あ of the line is not the plate)");
  decl->open = 0;
  MeguLitGdiHide::CharsInOrder = false;
  UnmapViewOfFile(decl);
  CloseHandle(span);
  // DDSystem (樟屋敷の物語, blind test): each character is drawn once, its picture is kept and used in every later line
  {
    wchar_t name[64];
    swprintf_s(name, L"Local\\MeguLitGdiWatch-%lu", GetCurrentProcessId());
    HANDLE m = CreateFileMappingW(INVALID_HANDLE_VALUE, nullptr, PAGE_READWRITE, 0, 12, name);
    auto *watch = (DWORD *)MapViewOfFile(m, FILE_MAP_WRITE, 0, 0, 12);
    watch[0] = 0x5747474D, watch[1] = 1, watch[2] = 1;
    Sleep(1100); // the DLL looks for it at most once a second
    struct Game
    {
      bool keeps;
      std::map<wchar_t, bool> kept; // character -> has a picture (false: the hole)
      std::wstring show(HDC dc, const wchar_t *line)
      {
        std::wstring screen;
        for (const wchar_t *p = line; *p; p++)
        {
          if (!keeps || !kept.count(*p))
            kept[*p] = !SkipW(dc, std::wstring(1, *p).c_str());
          screen += kept[*p] ? *p : L'_';
        }
        return screen;
      }
    };
    const wchar_t *script[] = {L"夜の庭はとても静かだ。", L"庭の奥で猫が鳴いた。", L"猫はとても小さかった。", L"夜の奥から声がした。", L"静かな声だった。"};
    const auto play = [&](Game &game, DWORD ctx, DWORD mode) {
      std::wstring screen;
      watch[2] = mode;
      for (const wchar_t *line : script)
      {
        Sleep(450);
        FeedChars({1, 0x7000, ctx, 0}, line);
        screen += game.show(body, line);
      }
      return screen;
    };
    std::wstring all;
    for (const wchar_t *line : script)
      all += line;
    Game caching{true};
    Check(play(caching, 1, 1) == all, "while its places are learned the game draws every line whole");
    Check(play(caching, 1, 2) == all, "a game that keeps its characters' pictures is never given a hole to keep");
    selected = false;
    Check(play(caching, 1, 1) == all, "hide switched off: every line is whole");
    selected = true;
    // a new game: the counts begin again
    MeguLitGdiHide::DrawnAt.clear(), MeguLitGdiHide::Known.clear(), MeguLitGdiHide::Repeats = MeguLitGdiHide::Kept = 0, MeguLitGdiHide::Keeps = false;
    Game drawing{false};
    Check(play(drawing, 2, 1) == all, "a game that draws every character anew: whole while its places are learned");
    Check(play(drawing, 2, 2) == std::wstring(all.size(), L'_'), "then its lines are left out");
    Check(play(drawing, 2, 1) == all, "and they are whole again when the game is to draw them");
    UnmapViewOfFile(watch);
    CloseHandle(m);
  }
  printf("%d failure(s)\n", failures);
  return failures;
}
