// SPDX-License-Identifier: GPL-3.0-or-later
// A window that behaves like a game no engine layer knows, for the whole chain of placement.placeFromOneLine (HookBridge, FontProbe, the
// core and the reader; docs/auto-profile.md): every frame the sentence is drawn whole into a surface in memory, and the surface is copied
// into the window away from its corner, stretched with the window. A click, Enter or Space brings the next sentence: it is measured, then
// drawn from the next frame on. Built and played on a hosted machine by hand, no part of run.cmd.
//   USE_D2D  0: TextOutW and ExtTextOutW with widths, by turns, into a DIB. 1: DrawText and DrawTextLayout, by turns, into a
//            compatible Direct2D target. LIGHT 1: dark letters on a light box.
// Next to the program, <name>.truth.txt says where each character really stands: one line a sentence, "index|client w,h|x,y,w,h ...|text",
// in client pixels. It is written again when the window changes size.
#include <windows.h>
#include <d2d1.h>
#include <dwrite.h>
#include <stdio.h>
#include <string>
#include <vector>
#ifndef USE_D2D
#define USE_D2D 0
#endif
#ifndef LIGHT
#define LIGHT 0
#endif
static const int BW = 1280, BH = 720, SW = 940, SH = 132, SX = 173, SY = 541, PX = 21, PY = 13, CELL = 30, PITCH = 42;
static const COLORREF Box = LIGHT ? RGB(238, 230, 214) : RGB(28, 34, 58), Ink = LIGHT ? RGB(46, 34, 30) : RGB(245, 245, 240);
static const wchar_t *Lines[] = {
 L"春の風が、古い駅舎の窓を静かに揺らしていた。",
 L"「おはよう。今日は早いんだね」",
 L"彼は小さくうなずいて、改札の向こうに目をやった。",
 L"線路のわきには黄色い花が咲いていて、遠くの山にはまだ雪が残っている。汽車が来るまでには、もう少し時間がありそうだった。",
 L"「切符はもう買った？」",
 L"ポケットの中で、折れ曲がった紙が指に触れる。",
 L"「うん、海の見える町まで」",
 L"そう答えると、相手は少しだけ寂しそうに笑った。",
 L"汽笛が鳴り、白い煙が屋根の上を流れていく。荷物を持ち上げると、思ったよりもずっと軽かった。",
 L"「手紙、書いてね」",
 L"窓の外で手を振る姿が、だんだん小さくなっていく。",
 L"次の駅の名前を、車掌がゆっくりと読み上げた。",
 L"「ここ、空いていますか？」",
 L"顔を上げると、見知らぬ旅人が立っていた。"};
static int At; static HWND Win; static std::wstring Truth;
struct Cell { float x, y, w, h; }; static std::vector<Cell> Cells;
static void Tell() {
 RECT r; GetClientRect(Win, &r); if (r.right <= 0) return; float sx = r.right / (float)BW, sy = r.bottom / (float)BH; char b[96];
 std::string s; sprintf_s(b, "%d|%ld,%ld|", At, r.right, r.bottom); s = b;
 for (auto &c : Cells) { sprintf_s(b, "%.1f,%.1f,%.1f,%.1f ", (SX + c.x) * sx, (SY + c.y) * sy, c.w * sx, c.h * sy); s += b; }
 // by hand: a conversion call would hand the text to a text hook a second time
 std::string u; for (const wchar_t *t = Lines[At]; *t; t++) { u += (char)(0xE0 | *t >> 12); u += (char)(0x80 | (*t >> 6 & 63)); u += (char)(0x80 | (*t & 63)); }
 s += "|" + u + "\n"; FILE *f; if (!_wfopen_s(&f, Truth.c_str(), L"ab")) { fwrite(s.data(), 1, s.size(), f); fclose(f); }
}
#if USE_D2D
static ID2D1Factory *D2; static IDWriteFactory *Dw; static ID2D1HwndRenderTarget *Target; static ID2D1BitmapRenderTarget *Surface; static IDWriteTextFormat *Format;
static D2D1_COLOR_F Color(COLORREF c) { return D2D1::ColorF(GetRValue(c) / 255.f, GetGValue(c) / 255.f, GetBValue(c) / 255.f); }
static void Setup() {
 D2D1CreateFactory(D2D1_FACTORY_TYPE_SINGLE_THREADED, &D2); DWriteCreateFactory(DWRITE_FACTORY_TYPE_SHARED, __uuidof(IDWriteFactory), (IUnknown **)&Dw);
 Dw->CreateTextFormat(L"MS Gothic", NULL, DWRITE_FONT_WEIGHT_NORMAL, DWRITE_FONT_STYLE_NORMAL, DWRITE_FONT_STRETCH_NORMAL, (float)CELL, L"ja-jp", &Format);
 Format->SetLineSpacing(DWRITE_LINE_SPACING_METHOD_UNIFORM, (float)PITCH, CELL * .88f);
 RECT r; GetClientRect(Win, &r);
 D2->CreateHwndRenderTarget(D2D1::RenderTargetProperties(D2D1_RENDER_TARGET_TYPE_DEFAULT, D2D1::PixelFormat(), 96, 96), D2D1::HwndRenderTargetProperties(Win, D2D1::SizeU(r.right, r.bottom)), &Target);
 Target->CreateCompatibleRenderTarget(D2D1::SizeF((float)SW, (float)SH), &Surface);
}
static void DrawLine() {
 const wchar_t *t = Lines[At]; UINT32 n = (UINT32)wcslen(t); ID2D1SolidColorBrush *ink = NULL; IDWriteTextLayout *lay = NULL;
 Dw->CreateTextLayout(t, n, Format, (float)(SW - 2 * PX), (float)(SH - PY), &lay);
 Surface->BeginDraw(); Surface->Clear(Color(Box)); Surface->CreateSolidColorBrush(Color(Ink), &ink);
 if (At % 2) Surface->DrawTextLayout(D2D1::Point2F((float)PX, (float)PY), lay, ink);
 else Surface->DrawText(t, n, Format, D2D1::RectF((float)PX, (float)PY, (float)(SW - PX), (float)SH), ink);
 Surface->EndDraw(); Cells.clear();
 // uniform spacing: the baseline is CELL * .88 under the row's top, the em square of the font reaches .86 above it
 for (UINT32 i = 0; i < n; i++) { FLOAT x, y; DWRITE_HIT_TEST_METRICS m; lay->HitTestTextPosition(i, FALSE, &x, &y, &m); Cells.push_back({PX + m.left, PY + m.top + CELL * .02f, m.width, (float)CELL}); }
 ink->Release(); lay->Release();
}
static void Show() {
 RECT r; GetClientRect(Win, &r); float sx = r.right / (float)BW, sy = r.bottom / (float)BH; Target->Resize(D2D1::SizeU(r.right, r.bottom));
 ID2D1Bitmap *bmp = NULL; ID2D1SolidColorBrush *b = NULL; Surface->GetBitmap(&bmp); Target->BeginDraw();
 for (int i = 0; i < 24; i++) { Target->CreateSolidColorBrush(D2D1::ColorF(.35f + i * .02f, .5f + i * .012f, .62f), &b); Target->FillRectangle(D2D1::RectF(0, i * r.bottom / 24.f, (float)r.right, (i + 1) * r.bottom / 24.f), b); b->Release(); }
 if (!Cells.empty()) Target->DrawBitmap(bmp, D2D1::RectF(SX * sx, SY * sy, (SX + SW) * sx, (SY + SH) * sy));
 Target->EndDraw(); bmp->Release(); ValidateRect(Win, NULL);
}
#else
static HDC Mem; static HFONT Font;
static void Setup() {
 HDC dc = GetDC(Win); Mem = CreateCompatibleDC(dc); ReleaseDC(Win, dc); BITMAPINFO bi{}; bi.bmiHeader = {sizeof(BITMAPINFOHEADER), SW, -SH, 1, 32, BI_RGB}; void *bits;
 SelectObject(Mem, CreateDIBSection(Mem, &bi, DIB_RGB_COLORS, &bits, NULL, 0));
 Font = CreateFontW(-CELL, 0, 0, 0, FW_NORMAL, 0, 0, 0, SHIFTJIS_CHARSET, 0, 0, ANTIALIASED_QUALITY, FIXED_PITCH, L"MS Gothic"); SelectObject(Mem, Font); SetBkMode(Mem, TRANSPARENT);
}
static void DrawLine() {
 RECT all = {0, 0, SW, SH}; HBRUSH b = CreateSolidBrush(Box); FillRect(Mem, &all, b); DeleteObject(b); SetTextColor(Mem, Ink); Cells.clear();
 const std::wstring t = Lines[At]; const int wide = At % 2 ? CELL + 1 : CELL, per = (SW - 2 * PX) / wide; int row = 0;
 for (size_t i = 0; i < t.size(); i += per, row++) {
  const std::wstring part = t.substr(i, per); int y = PY + row * PITCH;
  if (At % 2) { std::vector<INT> dx(part.size(), wide); ExtTextOutW(Mem, PX, y, 0, NULL, part.c_str(), (UINT)part.size(), dx.data()); } else TextOutW(Mem, PX, y, part.c_str(), (int)part.size());
  for (size_t k = 0; k < part.size(); k++) Cells.push_back({(float)(PX + (int)k * wide), (float)y, (float)CELL, (float)CELL});
 }
 GdiFlush();
}
static void Show() {
 PAINTSTRUCT p; HDC dc = BeginPaint(Win, &p); RECT r; GetClientRect(Win, &r);
 for (int i = 0; i < 24; i++) { RECT s = {0, i * r.bottom / 24, r.right, (i + 1) * r.bottom / 24}; HBRUSH b = CreateSolidBrush(RGB(90 + i * 5, 128 + i * 3, 158)); FillRect(dc, &s, b); DeleteObject(b); }
 int x = MulDiv(SX, r.right, BW), y = MulDiv(SY, r.bottom, BH), w = MulDiv(SX + SW, r.right, BW) - x, h = MulDiv(SY + SH, r.bottom, BH) - y;
 if (!Cells.empty()) { SetStretchBltMode(dc, HALFTONE); SetBrushOrgEx(dc, 0, 0, NULL); StretchBlt(dc, x, y, w, h, Mem, 0, 0, SW, SH, SRCCOPY); } EndPaint(Win, &p);
}
#endif
static bool Playing, Fresh;
static void Next() {
 if (Playing) At = (At + 1) % (int)(sizeof Lines / sizeof *Lines); Playing = Fresh = true;
 HDC dc = GetDC(NULL); SIZE z; GetTextExtentPoint32W(dc, Lines[At], (int)wcslen(Lines[At]), &z); ReleaseDC(NULL, dc);
}
static void Frame() { if (!Playing) return; DrawLine(); if (Fresh) Tell(); Fresh = false; InvalidateRect(Win, NULL, FALSE); }
static LRESULT CALLBACK Proc(HWND w, UINT m, WPARAM a, LPARAM l) {
 switch (m) {
 case WM_PAINT: Show(); return 0;
 case WM_ERASEBKGND: return 1;
 case WM_SIZE: Fresh = true; InvalidateRect(w, NULL, FALSE); return 0;
 case WM_TIMER: Frame(); return 0;
 case WM_LBUTTONUP: Next(); return 0;
 case WM_KEYDOWN: if (a == VK_RETURN || a == VK_SPACE) Next(); return 0;
 case WM_DESTROY: PostQuitMessage(0); return 0;
 }
 return DefWindowProcW(w, m, a, l);
}
int WINAPI wWinMain(HINSTANCE inst, HINSTANCE, PWSTR, int) {
 SetProcessDPIAware(); CoInitialize(NULL); wchar_t path[MAX_PATH]; GetModuleFileNameW(NULL, path, MAX_PATH); Truth = std::wstring(path) + L".truth.txt"; DeleteFileW(Truth.c_str());
 WNDCLASSW c{}; c.lpszClassName = L"OneLineGame"; c.lpfnWndProc = DefWindowProcW; c.hInstance = inst; c.hCursor = LoadCursor(NULL, IDC_ARROW); RegisterClassW(&c);
 RECT r = {0, 0, BW, BH}; AdjustWindowRect(&r, WS_OVERLAPPEDWINDOW, FALSE);
 Win = CreateWindowW(c.lpszClassName, L"一行の物語", WS_OVERLAPPEDWINDOW, 200, 120, r.right - r.left, r.bottom - r.top, NULL, NULL, inst, NULL);
 Setup(); SetWindowLongPtrW(Win, GWLP_WNDPROC, (LONG_PTR)Proc); SetTimer(Win, 1, 16, NULL); ShowWindow(Win, SW_SHOW); // an empty scene until the first click, as a title has
 MSG m; while (GetMessageW(&m, NULL, 0, 0)) { TranslateMessage(&m); DispatchMessageW(&m); } return 0;
}
