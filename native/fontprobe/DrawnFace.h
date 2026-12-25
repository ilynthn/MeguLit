// SPDX-License-Identifier: GPL-3.0-or-later
// Which face GDI really draws with. A game asks for ＭＳ 明朝; on a machine without it Windows quietly draws another font
// (MS Gothic), and the reader must follow what is on the screen, not the name in the LOGFONT.
#pragma once
#include <windows.h>
#include <string>
#include <vector>
namespace DrawnFace {
// The names a font answers to (family, full name, every language) are UTF-16BE strings in its 'name' table: ＭＳ 明朝 and
// MS Mincho are the same font. 1 = the selected font has this name, 0 = it has not, -1 = no table (raster and vector fonts).
inline int Answers(HDC dc, const std::wstring &name) {
 const DWORD table = 'n' | 'a' << 8 | 'm' << 16 | 'e' << 24; DWORD size = GetFontData(dc, table, 0, NULL, 0);
 if (size == GDI_ERROR || size < 6 || size > (4u << 20)) return -1;
 std::vector<BYTE> t(size); if (GetFontData(dc, table, 0, t.data(), size) != size) return -1;
 auto at = [&](size_t i) { return (UINT)(t[i] << 8 | t[i + 1]); };
 UINT count = at(2); size_t strings = at(4);
 for (UINT i = 0; i < count && 6 + 12 * (size_t)(i + 1) <= size; i++) {
  size_t r = 6 + 12 * (size_t)i; UINT platform = at(r), length = at(r + 8) / 2; size_t from = strings + at(r + 10);
  if ((platform != 3 && platform != 0) || length < name.size() || from + 2 * (size_t)length > size) continue;
  if (length > name.size() && name.size() < LF_FACESIZE - 1) continue; // a longer name counts only where the LOGFONT cut it
  std::wstring s; for (size_t k = 0; k < name.size(); k++) s += (wchar_t)at(from + 2 * k);
  if (CompareStringOrdinal(s.c_str(), (int)s.size(), name.c_str(), (int)name.size(), TRUE) == CSTR_EQUAL) return 1;
 }
 return 0;
}
// The substitute's name, or "" when the asked font is there (installed or loaded by the game), or when the substitute has
// no Japanese glyphs of its own (Windows then borrows them from a font GDI does not name).
inline std::wstring Substitute(HDC dc, const std::wstring &asked) {
 if (!dc || asked.empty() || asked.size() >= LF_FACESIZE || Answers(dc, asked) != 0) return L"";
 // The game's ANSI name may have been misread by the system code page although the font is there: ask for it by its real name.
 LOGFONTW lf{}; HFONT now = (HFONT)GetCurrentObject(dc, OBJ_FONT); if (!now || !GetObjectW(now, sizeof lf, &lf)) return L"";
 if (asked != (lf.lfFaceName[0] == L'@' ? lf.lfFaceName + 1 : lf.lfFaceName)) {
  wcscpy_s(lf.lfFaceName, asked.c_str()); HFONT named = CreateFontIndirectW(&lf); HDC own = CreateCompatibleDC(NULL); int there = -1;
  if (named && own) { HGDIOBJ old = SelectObject(own, named); there = Answers(own, asked); SelectObject(own, old); }
  if (own) DeleteDC(own); if (named) DeleteObject(named); if (there != 0) return L"";
 }
 WORD kana = 0xffff; if (GetGlyphIndicesW(dc, L"\x3042", 1, &kana, GGI_MARK_NONEXISTING_GLYPHS) != 1 || kana == 0xffff) return L"";
 wchar_t real[LF_FACESIZE] = {}; if (GetTextFaceW(dc, LF_FACESIZE, real) <= 0) return L"";
 return real[0] == L'@' ? real + 1 : real;
}
} // namespace DrawnFace
