// SPDX-License-Identifier: GPL-3.0-or-later
// Self-test for the glyph hide in MeguLitFont<bit>.dll without a game and without a window: plays HookBridge (serves
// both pipes, pushes a line), then draws that line and some menu text through every covered path into an off-screen
// DIB and checks which pixels appear. Usage: hidehost.exe <path to MeguLitFont dll>
// The DLL must export MeguLitFontVersion() >= 2 (glyph hide). A machine without any Japanese font (CI runners) only
// gets the version check and prints SKIP for the drawing part.
#include <windows.h>
#include <gdiplus.h>
#include <d2d1.h>
#include <dwrite.h>
#include <stdio.h>
#include <string>
#include <vector>
#include "../../shared/minhook/include/MinHook.h"
static std::string Got;
static SRWLOCK ReportLock = SRWLOCK_INIT;
static HANDLE D2dStatus;
static std::string Reports() {
 AcquireSRWLockShared(&ReportLock);
 std::string copy = Got;
 ReleaseSRWLockShared(&ReportLock);
 return copy;
}
static HANDLE Ctl = INVALID_HANDLE_VALUE;
static int Failed = 0;
static void Check(bool ok, const char *what) { printf("%s %s\n", ok ? "ok  " : "FAIL", what); if (!ok) Failed++; }
DWORD WINAPI Listen(void *) {
 wchar_t name[64]; swprintf_s(name, L"\\\\.\\pipe\\MeguLitFont-%lu", GetCurrentProcessId());
 HANDLE p = CreateNamedPipeW(name, PIPE_ACCESS_INBOUND, PIPE_TYPE_BYTE, 1, 0, 65536, 0, NULL);
 if (p == INVALID_HANDLE_VALUE || !ConnectNamedPipe(p, NULL) && GetLastError() != ERROR_PIPE_CONNECTED) return 1;
 char buf[4096]; DWORD n;
 while (ReadFile(p, buf, sizeof buf, &n, NULL) && n) {
  AcquireSRWLockExclusive(&ReportLock);
  Got.append(buf, n);
  if (Got.find("ToMe_FONT status d2d1 hooked text") != std::string::npos ||
      Got.find("ToMe_FONT status d2d1 not hooked") != std::string::npos) SetEvent(D2dStatus);
  ReleaseSRWLockExclusive(&ReportLock);
 }
 return 0;
}
static void Push(const char *utf8) { std::string l = std::string(utf8) + "\n"; DWORD done = 0; WriteFile(Ctl, l.data(), (DWORD)l.size(), &done, NULL); Sleep(150); }
static volatile LONG Measured = 0;
static decltype(&GetTextExtentExPointW) RealSteps; static BOOL WINAPI SeenSteps(HDC dc, LPCWSTR s, int n, int max, LPINT fit, LPINT dx, LPSIZE size) { InterlockedIncrement(&Measured); return RealSteps(dc, s, n, max, fit, dx, size); }
static decltype(&GetTextExtentPoint32W) RealExtent; static BOOL WINAPI SeenExtent(HDC dc, LPCWSTR s, int n, LPSIZE size) { InterlockedIncrement(&Measured); return RealExtent(dc, s, n, size); }
static decltype(&GetGlyphIndicesW) RealIndices; static DWORD WINAPI SeenIndices(HDC dc, LPCWSTR s, int n, LPWORD out, DWORD flags) { InterlockedIncrement(&Measured); return RealIndices(dc, s, n, out, flags); }
static void HookEntry(const char *name, void *to, void **real) { void *at = (void *)GetProcAddress(GetModuleHandleW(L"gdi32.dll"), name); Check(at && MH_CreateHook(at, to, real) == MH_OK && MH_EnableHook(at) == MH_OK, name); }
static const int W = 1000, H = 80;
static HDC Dc; static DWORD *Bits; static HBITMAP Bmp; static const wchar_t *Face = L"MS Gothic";
static void Clear() { for (int i = 0; i < W * H; i++) Bits[i] = 0xffffffff; GdiFlush(); }
static int Ink() { GdiFlush(); int n = 0; for (int i = 0; i < W * H; i++) if ((Bits[i] & 0xff) < 128) n++; return n; }
static bool AnyBits(const std::vector<BYTE> &b) { for (BYTE x : b) if (x) return true; return false; }
static std::vector<BYTE> Glyph(wchar_t c, UINT format, GLYPHMETRICS *out = NULL) {
 MAT2 m = {{0, 1}, {0, 0}, {0, 0}, {0, 1}}; GLYPHMETRICS gm{}; DWORD n = GetGlyphOutlineW(Dc, c, format, &gm, 0, NULL, &m);
 std::vector<BYTE> b(n == GDI_ERROR || !n ? 0 : n); if (!b.empty()) GetGlyphOutlineW(Dc, c, format, &gm, n, b.data(), &m); if (out) *out = gm; return b;
}
// the size a rendering call returns (the buffer as large as the size query said); 0 on error
static DWORD Served(wchar_t c, UINT format) {
 MAT2 m = {{0, 1}, {0, 0}, {0, 0}, {0, 1}}; GLYPHMETRICS gm{}; DWORD need = GetGlyphOutlineW(Dc, c, format, &gm, 0, NULL, &m); if (need == GDI_ERROR || !need) return 0;
 std::vector<BYTE> b(need); DWORD r = GetGlyphOutlineW(Dc, c, format, &gm, need, b.data(), &m); return r == GDI_ERROR ? 0 : r;
}
static bool SameMetrics(const GLYPHMETRICS &a, const GLYPHMETRICS &b) { return a.gmBlackBoxX == b.gmBlackBoxX && a.gmBlackBoxY == b.gmBlackBoxY && a.gmptGlyphOrigin.x == b.gmptGlyphOrigin.x && a.gmptGlyphOrigin.y == b.gmptGlyphOrigin.y && a.gmCellIncX == b.gmCellIncX; }
static bool Collapsed(const std::vector<BYTE> &b) {
 const BYTE *p = b.data(), *end = p + b.size(); bool any = false;
 while (p + sizeof(TTPOLYGONHEADER) <= end) { auto *h = (const TTPOLYGONHEADER *)p; if (h->cb < sizeof(TTPOLYGONHEADER) || p + h->cb > end) return false; const BYTE *q = p + sizeof(TTPOLYGONHEADER), *e = p + h->cb;
  while (q + 4 <= e) { auto *c = (const TTPOLYCURVE *)q; for (WORD i = 0; i < c->cpfx; i++) { any = true; if (memcmp(&c->apfx[i], &h->pfxStart, sizeof(POINTFX))) return false; } q += 4 + sizeof(POINTFX) * c->cpfx; }
  p += h->cb; }
 return any;
}
int wmain(int argc, wchar_t **argv) {
 const bool testUnavailable = argc == 3 && wcscmp(argv[2], L"--check-unavailable-d2d") == 0;
 if (argc != 2 && !testUnavailable) return 2;
 // gdiplus, dwrite and d2d1 are loaded first, as in a game that uses them: the probe hooks them on its next pass.
 ULONG_PTR token; Gdiplus::GdiplusStartupInput in; Gdiplus::GdiplusStartup(&token, &in, NULL);
 ID2D1Factory *d2 = NULL; D2D1CreateFactory(D2D1_FACTORY_TYPE_SINGLE_THREADED, &d2); IDWriteFactory *dw = NULL; DWriteCreateFactory(DWRITE_FACTORY_TYPE_SHARED, __uuidof(IDWriteFactory), (IUnknown **)&dw);
 D2dStatus = CreateEventW(NULL, TRUE, FALSE, NULL);
 CreateThread(NULL, 0, Listen, NULL, 0, NULL);
 wchar_t name[64]; swprintf_s(name, L"\\\\.\\pipe\\MeguLitFontCtl-%lu", GetCurrentProcessId());
 Ctl = CreateNamedPipeW(name, PIPE_ACCESS_OUTBOUND, PIPE_TYPE_BYTE, 1, 65536, 0, 0, NULL);
 Sleep(100);
 HMODULE dll = LoadLibraryW(argv[1]); if (!dll) { printf("load failed\n"); return 3; }
 typedef DWORD(__cdecl * VER)(); VER ver = (VER)GetProcAddress(dll, "MeguLitFontVersion"); DWORD version = ver ? ver() : 0;
 Check(version >= 2 && GetProcAddress(dll, "MeguLitFontVersionTag"), "exports MeguLitFontVersion >= 2 (glyph hide)"); printf("version %lu\n", version);
 if (!version) { printf("FAIL old DLL\n"); return 5; }
 if (!ConnectNamedPipe(Ctl, NULL) && GetLastError() != ERROR_PIPE_CONNECTED) { printf("control pipe not connected\n"); return 4; }
 BITMAPINFO bi{}; bi.bmiHeader = {sizeof(BITMAPINFOHEADER), W, -H, 1, 32, BI_RGB};
 Dc = CreateCompatibleDC(NULL); Bmp = CreateDIBSection(Dc, &bi, DIB_RGB_COLORS, (void **)&Bits, NULL, 0); SelectObject(Dc, Bmp);
 bool japanese = false;
 for (const wchar_t *f : {L"MS Gothic", L"Yu Gothic", L"Meiryo", L"MS Mincho", L"IPAGothic"}) {
  HFONT probe = CreateFontW(-28, 0, 0, 0, 400, 0, 0, 0, DEFAULT_CHARSET, 0, 0, ANTIALIASED_QUALITY, 0, f); HGDIOBJ old = SelectObject(Dc, probe); wchar_t got[64] = {}; GetTextFaceW(Dc, 64, got); WORD gi = 0xffff; GetGlyphIndicesW(Dc, L"猫", 1, &gi, GGI_MARK_NONEXISTING_GLYPHS); SelectObject(Dc, old); DeleteObject(probe);
  if (!_wcsicmp(got, f) && gi != 0xffff) { Face = f; japanese = true; break; } }
 if (!japanese) { printf("SKIP drawing checks: no Japanese font on this machine\n"); printf(Failed ? "FAIL %d\n" : "PASS\n", Failed); return Failed ? 1 : 0; }
 printf("font %ls\n", Face);
 // Connecting the control pipe only establishes GDI readiness. The probe
 // reports the Direct2D result after applying the later graphics hooks.
 const DWORD ready = WaitForSingleObject(D2dStatus, 30000);
 const std::string setup = Reports();
 const bool d2dHooked = setup.find("ToMe_FONT status d2d1 hooked text") != std::string::npos;
 const bool d2dUnavailable = setup.find("ToMe_FONT status d2d1 not hooked") != std::string::npos;
 if (ready != WAIT_OBJECT_0 || (!d2dHooked && !(testUnavailable && d2dUnavailable))) {
  printf("%sFAIL Direct2D text hook was not ready before drawing\n", Reports().c_str());
  return 1;
 }
 HFONT dialogue = CreateFontW(-28, 0, 0, 0, 400, 0, 0, 0, SHIFTJIS_CHARSET, 0, 0, ANTIALIASED_QUALITY, 0, Face);
 HFONT menu = CreateFontW(-16, 0, 0, 0, 400, 0, 0, 0, SHIFTJIS_CHARSET, 0, 0, ANTIALIASED_QUALITY, 0, Face);
 SetBkMode(Dc, TRANSPARENT); SetTextColor(Dc, 0);
 const wchar_t *line = L"吾輩は猫である。名前はまだ無い。";
 SelectObject(Dc, dialogue);
 GLYPHMETRICS ref{}; std::vector<BYTE> before = Glyph(L'猫', GGO_GRAY8_BITMAP, &ref);
 Check(AnyBits(before), "before any line: the glyph has pixels");

 Push("MODE blank-blind");
 { char seed[96]; sprintf_s(seed, "FONT 28 %ls", Face); Push(seed); }
 Check(AnyBits(Glyph(L'猫', GGO_GRAY8_BITMAP)), "blind mode plus remembered font before dialogue: title glyph keeps pixels");
 Clear(); TextOutW(Dc, 0, 10, L"最初から", 4); Check(Ink() > 20, "blind mode before dialogue: title menu keeps pixels");
 Push("LINE 吾輩は猫である。名前はまだ無い。");
 for (const wchar_t *c = line; *c; c++) Glyph(*c, GGO_GRAY8_BITMAP); // first pass learns the dialogue font
 bool blank = true; GLYPHMETRICS gm{};
 for (const wchar_t *c = line; *c; c++) { GLYPHMETRICS g{}; auto b = Glyph(*c, GGO_GRAY8_BITMAP, &g); if (*c == L'猫') gm = g; blank = blank && !AnyBits(b); }
 Check(blank, "GetGlyphOutlineW, dialogue font, the line again: every glyph blank");
 Check(SameMetrics(ref, gm), "blank glyph keeps its metrics (black box, origin, advance)");
 Check(Collapsed(Glyph(L'猫', GGO_NATIVE)), "GGO_NATIVE outline collapsed to a point");
 Check(AnyBits(Glyph(L'セ', GGO_GRAY8_BITMAP)), "a character not in the line, dialogue font: drawn");
 SelectObject(Dc, menu);
 Check(AnyBits(Glyph(L'猫', GGO_GRAY8_BITMAP)), "the same character in the menu size: drawn");
 SelectObject(Dc, dialogue);
 { std::vector<WORD> gi(32); GetGlyphIndicesW(Dc, L"猫", 1, gi.data(), 0); MAT2 m = {{0, 1}, {0, 0}, {0, 0}, {0, 1}}; GLYPHMETRICS g{};
  DWORD n = GetGlyphOutlineW(Dc, gi[0], GGO_GRAY8_BITMAP | GGO_GLYPH_INDEX, &g, 0, NULL, &m); std::vector<BYTE> b(n); GetGlyphOutlineW(Dc, gi[0], GGO_GRAY8_BITMAP | GGO_GLYPH_INDEX, &g, n, b.data(), &m);
  Check(n && !AnyBits(b), "GGO_GLYPH_INDEX of a line character: blank"); }

 Clear(); ExtTextOutW(Dc, 0, 10, 0, NULL, line, (UINT)wcslen(line), NULL); Check(Ink() == 0, "ExtTextOutW of the line: not drawn");
 Clear(); ExtTextOutW(Dc, 0, 10, 0, NULL, L"セーブ　ロード", 7, NULL); Check(Ink() > 50, "ExtTextOutW of a menu string: drawn");
 Clear(); { RECT r = {0, 0, 300, 60}; SetBkColor(Dc, RGB(0, 0, 0)); ExtTextOutW(Dc, 0, 10, ETO_OPAQUE, &r, line, (UINT)wcslen(line), NULL); SetBkColor(Dc, RGB(255, 255, 255)); Check(Ink() == 300 * 60, "ETO_OPAQUE: background still filled, text left out"); }
 Clear(); { std::vector<WORD> gi(wcslen(line)); GetGlyphIndicesW(Dc, line, (int)gi.size(), gi.data(), 0); ExtTextOutW(Dc, 0, 10, ETO_GLYPH_INDEX, NULL, (LPCWSTR)gi.data(), (UINT)gi.size(), NULL); Check(Ink() == 0, "ExtTextOutW with ETO_GLYPH_INDEX: not drawn"); }
 Clear(); { const char sj[] = "\x8c\xe1\x94\x79\x82\xcd\x94\x4c\x82\xc5\x82\xa0\x82\xe9\x81\x42"; TextOutA(Dc, 0, 10, sj, (int)strlen(sj)); Check(Ink() == 0, "TextOutA (Shift-JIS) of part of the line: not drawn"); }
 Clear(); for (int i = 0; line[i]; i++) TextOutW(Dc, i * 28, 10, line + i, 1); Check(Ink() == 0, "TextOutW one character at a time: not drawn");
 SelectObject(Dc, menu); Clear(); TextOutW(Dc, 0, 10, L"猫", 1); Check(Ink() > 10, "TextOutW of one line character in the menu font: drawn"); SelectObject(Dc, dialogue);

 { using namespace Gdiplus; GpGraphics *g = NULL; DllExports::GdipCreateFromHDC(Dc, &g); GpFontFamily *fam = NULL; DllExports::GdipCreateFontFamilyFromName(Face, NULL, &fam); GpFont *font = NULL; DllExports::GdipCreateFont(fam, 28, FontStyleRegular, UnitPixel, &font); GpSolidFill *brush = NULL; DllExports::GdipCreateSolidFill(0xff000000, &brush); RectF rc(0, 0, (REAL)W, (REAL)H);
  Clear(); DllExports::GdipDrawString(g, line, -1, font, &rc, NULL, brush); DllExports::GdipFlush(g, FlushIntentionSync); Check(Ink() == 0, "GdipDrawString of the line: not drawn");
  Clear(); DllExports::GdipDrawString(g, L"セーブ　ロード", -1, font, &rc, NULL, brush); DllExports::GdipFlush(g, FlushIntentionSync); Check(Ink() > 50, "GdipDrawString of a menu string: drawn");
  DllExports::GdipDeleteBrush(brush); DllExports::GdipDeleteFont(font); DllExports::GdipDeleteFontFamily(fam); DllExports::GdipDeleteGraphics(g); }

 { D2D1_RENDER_TARGET_PROPERTIES props = D2D1::RenderTargetProperties(D2D1_RENDER_TARGET_TYPE_DEFAULT, D2D1::PixelFormat(DXGI_FORMAT_B8G8R8A8_UNORM, D2D1_ALPHA_MODE_IGNORE));
  ID2D1DCRenderTarget *rt = NULL; if (d2) d2->CreateDCRenderTarget(&props, &rt);
  RECT r = {0, 0, W, H}; IDWriteTextFormat *format = NULL;
  if (dw) dw->CreateTextFormat(Face, NULL, DWRITE_FONT_WEIGHT_NORMAL, DWRITE_FONT_STYLE_NORMAL, DWRITE_FONT_STRETCH_NORMAL, 28, L"ja-jp", &format);
  ID2D1SolidColorBrush *brush = NULL; D2D1_RECT_F box = D2D1::RectF(0, 0, (FLOAT)W, (FLOAT)H);
  auto draw = [&](const wchar_t *text, bool layout) {
   if (!rt || !format || FAILED(rt->BindDC(Dc, &r))) return -1;
   rt->BeginDraw();
   // Wine presents a separate DXGI surface to the DC at EndDraw. Clear the
   // render target itself so a previous menu cannot count as dialogue ink.
   rt->Clear(D2D1::ColorF(D2D1::ColorF::White));
   if (!brush && FAILED(rt->CreateSolidColorBrush(D2D1::ColorF(0, 0, 0), &brush))) { rt->EndDraw(); return -1; }
   if (text && layout) {
    IDWriteTextLayout *l = NULL;
    if (FAILED(dw->CreateTextLayout(text, (UINT32)wcslen(text), format, (FLOAT)W, (FLOAT)H, &l))) { rt->EndDraw(); return -1; }
    rt->DrawTextLayout(D2D1::Point2F(0, 0), l, brush);
    l->Release();
   } else if (text) rt->DrawText(text, (UINT32)wcslen(text), format, box, brush);
   if (FAILED(rt->EndDraw())) return -1;
   int ink = Ink();
   printf("Direct2D %s ink=%d\n", !text ? "blank" : layout ? "layout" : "text", ink);
   return ink;
  };
  if (d2dHooked) {
   Check(draw(NULL, false) == 0, "empty Direct2D target: no ink");
   Check(draw(line, false) == 0, "ID2D1RenderTarget::DrawText of the line: not drawn");
   Check(draw(L"セーブ　ロード", false) > 50, "ID2D1RenderTarget::DrawText of a menu string: drawn");
   Check(draw(line, true) == 0, "ID2D1RenderTarget::DrawTextLayout of the line: not drawn");
   Check(draw(L"セーブ　ロード", true) > 50, "ID2D1RenderTarget::DrawTextLayout of a menu string: drawn");
  }
  Push("OFF");
  if (d2dHooked || (rt && format)) {
   Check(draw(NULL, false) == 0, "after OFF: empty Direct2D target is white");
   Check(draw(line, false) > 50 && draw(line, true) > 50, "after OFF: Direct2D text and layout visible");
   if (!d2dHooked) Check(draw(L"セーブ　ロード", true) > 50, "read-only fallback: Direct2D menu stays visible");
  }
  if (!d2dHooked) {
   printf("DEGRADED Direct2D hide unavailable; Direct2D drawing target %s\n", rt && format ? "available" : "unavailable");
   Clear(); TextOutW(Dc, 0, 10, L"セーブ　ロード", 7);
   Check(Ink() > 50, "read-only fallback: GDI menu stays visible");
  }
  if (brush) brush->Release(); if (format) format->Release(); if (rt) rt->Release(); }

 Push("OFF");
 Check(AnyBits(Glyph(L'猫', GGO_GRAY8_BITMAP)), "after OFF: the line's glyph is drawn again");
 Push("MODE blank-blind");
 Check(AnyBits(Glyph(L'猫', GGO_GRAY8_BITMAP)), "after OFF and blind mode replay: original glyph stays visible");
 Clear(); ExtTextOutW(Dc, 0, 10, 0, NULL, line, (UINT)wcslen(line), NULL); Check(Ink() > 50, "after OFF: ExtTextOutW of the line drawn again");
 // WATCH (a game whose text is not hidden yet): nothing is blanked, not even in the known dialogue font; what the line rasterises is counted
 Push("WATCH 雨と猫。"); Check(AnyBits(Glyph(L'雨', GGO_GRAY8_BITMAP)) && AnyBits(Glyph(L'猫', GGO_GRAY8_BITMAP)) && AnyBits(Glyph(L'と', GGO_GRAY8_BITMAP)), "WATCH: the line's glyphs keep their pixels");
 Clear(); TextOutW(Dc, 0, 10, L"。", 1); TextOutW(Dc, 0, 10, L"雨と猫。", 4); Check(Ink() > 20, "WATCH: the line drawn as a string is drawn");
 // where the game's own calls put the line's characters on their surface: the line is drawn again after its text came, a shadow under each character
 auto typed = [&](const wchar_t *s, int y) { for (int i = 0; s[i]; i++) { TextOutW(Dc, 41 + i * 30, y + 1, s + i, 1); TextOutW(Dc, 40 + i * 30, y, s + i, 1); } };
 Push("WATCH "); Clear(); typed(L"月と星…3つ。", 50);
 Push("WATCH 月と星…3つ。"); typed(L"月と星…3つ。", 11); Sleep(90); Check(Ink() > 50, "WATCH: characters drawn one by one are drawn");
 // typed out before its text came and never drawn again: leaving its characters out would come too late for every line
 Push("WATCH "); typed(L"丘に鐘が鳴る。", 11); Push("WATCH 丘に鐘が鳴る。"); Sleep(90);
 Sleep(90); Push("WATCH 風の　音がする。"); { INT dx[8] = {30, 30, 30, 30, 30, 30, 30, 30}; ExtTextOutW(Dc, 20, 40, 0, NULL, L"風の　音がする。", 8, dx); }
 Sleep(90); Push("WATCH 雨と犬。"); Glyph(L'犬', GGO_GRAY8_BITMAP); Push("OFF");
 // a text hook at the entries the system exports sees the game's calls only, never the probe's own measuring: it took them for the dialogue
 { MH_Initialize(); HookEntry("GetTextExtentExPointW", (void *)&SeenSteps, (void **)&RealSteps); HookEntry("GetTextExtentPoint32W", (void *)&SeenExtent, (void **)&RealExtent); HookEntry("GetGlyphIndicesW", (void *)&SeenIndices, (void **)&RealIndices);
  const wchar_t *said = L"波の音が聞こえる。"; const UINT count = (UINT)wcslen(said); std::vector<WORD> glyphs(count); SIZE size{};
  GetTextExtentPoint32W(Dc, said, (int)count, &size); GetGlyphIndicesW(Dc, said, (int)count, glyphs.data(), 0); Check(Measured == 2, "a text hook sees the game's own measuring"); Measured = 0;
  Push("WATCH 波の音が聞こえる。"); Clear(); TextOutW(Dc, 20, 10, said, (int)count); ExtTextOutW(Dc, 20, 40, ETO_GLYPH_INDEX, NULL, (LPCWSTR)glyphs.data(), count, NULL); Check(Ink() > 50, "WATCH: the measured line is drawn");
  Push("LINE 波の音が聞こえる。"); SetTextAlign(Dc, TA_UPDATECP); MoveToEx(Dc, 20, 10, NULL); Clear(); TextOutW(Dc, 0, 0, said, (int)count); SetTextAlign(Dc, 0); Check(Ink() == 0, "the measured line is left out");
  Check(Measured == 0, "a text hook sees none of the probe's own measuring"); MH_DisableHook(MH_ALL_HOOKS); Push("OFF"); }
 Push("LINE どこで生れたかとんと見当がつかぬ。");
 { char seed[96]; sprintf_s(seed, "FONT 28 %ls", Face); Push(seed); }
 Push("LINE 何でも薄暗いじめじめした所でニャーニャー泣いていた事だけは記憶している。");
 Check(!AnyBits(Glyph(L'何', GGO_GRAY8_BITMAP)), "FONT seed: the very first glyph of a line is blank");
 // FONTBLANK (an engine with a glyph cache): every glyph of the one font is blank, in no line or any, until FONTBLANK off
 Push("OFF");
 GLYPHMETRICS whale{}; Check(AnyBits(Glyph(L'鯨', GGO_GRAY8_BITMAP, &whale)), "before FONTBLANK: a character in no line has pixels");
 { char fb[96]; sprintf_s(fb, "FONTBLANK 28 %ls", Face); Push(fb); }
 { GLYPHMETRICS g{}; Check(!AnyBits(Glyph(L'鯨', GGO_GRAY8_BITMAP, &g)), "FONTBLANK: a character in no line, that font: blank"); Check(SameMetrics(whale, g), "FONTBLANK: blank glyph keeps its metrics"); }
 Check(Collapsed(Glyph(L'鯨', GGO_NATIVE)), "FONTBLANK: GGO_NATIVE outline collapsed");
 { Push("FONTBLANK off"); DWORD plain = Served(L'鯨', GGO_GRAY8_BITMAP), plainNative = Served(L'鯨', GGO_NATIVE); { char fb[96]; sprintf_s(fb, "FONTBLANK 28 %ls", Face); Push(fb); }
  Check(plain && Served(L'鯨', GGO_GRAY8_BITMAP) == plain && plainNative && Served(L'鯨', GGO_NATIVE) == plainNative, "FONTBLANK: the original call's size is returned"); }
 SelectObject(Dc, menu);
 Check(AnyBits(Glyph(L'鯨', GGO_GRAY8_BITMAP)), "FONTBLANK: the same character in another size keeps its pixels");
 SelectObject(Dc, dialogue);
 Push("FONTBLANK off");
 Check(AnyBits(Glyph(L'鯨', GGO_GRAY8_BITMAP)), "FONTBLANK off: that font is drawn again");
 Push("FONTBLANK 28");
 Check(!AnyBits(Glyph(L'鯨', GGO_GRAY8_BITMAP)), "FONTBLANK <px> without a face: that size is blank in any font");
 SelectObject(Dc, menu); Check(AnyBits(Glyph(L'鯨', GGO_GRAY8_BITMAP)), "FONTBLANK <px>: another size keeps its pixels"); SelectObject(Dc, dialogue);
 Push("FONTBLANK off");
 Sleep(1500);
 const std::string reports = Reports();
 printf("%s", reports.c_str());
 Check(reports.find("ToMe_GLYPHHIDE hit path=ggo size=28") != std::string::npos, "first hidden glyph reported");
 Check(reports.find("fresh=4 late=0 repeat=0 kept=0") != std::string::npos && reports.find("fresh=1 late=0 repeat=3 kept=3") != std::string::npos, "WATCH: characters the line rasterised and those it did not are reported");
 Check(reports.find("ToMe_GLYPHDOT seen path=text list=0:6708:") != std::string::npos && reports.find(":0:0:0:d:40:11:m1000x80;1:3068:") != std::string::npos && reports.find(":d:220:11:m1000x80 text=月と星…3つ。") != std::string::npos, "WATCH: a line drawn again once its text came is reported with its places");
 Check(reports.find("text=丘に鐘が鳴る。") == std::string::npos, "WATCH: a line only drawn before its text came is not: hiding it would come too late");
 Check(reports.find(":d:20:40:m1000x80;1:306e:") != std::string::npos && reports.find(";2:97f3:") != std::string::npos && reports.find(":d:230:40:m1000x80 text=風の音がする。") != std::string::npos, "WATCH: a string with its own steps and a blank");
 Check(reports.find("ToMe_GLYPHHIDE ready version=") != std::string::npos, "control connection answered with the version");
 Check(reports.find("ToMe_GLYPHHIDE fontblank hit size=28") != std::string::npos, "FONTBLANK: first blanked glyph reported");
 if (d2dHooked) Check(reports.find("layout") != std::string::npos, "Direct2D and DirectWrite layout hooks installed");
 printf(Failed ? "FAIL %d\n" : "PASS\n", Failed); return Failed ? 1 : 0;
}
