// SPDX-License-Identifier: GPL-3.0-or-later
// The opt-in Wine fixture renders the production GDI hide decision into its
// own client. Count the actual pixels in the surface copied to the window.
#include "../../native/megulithook/selftest/GdiHideFixture.h"

extern "C" void fixture_hide(BOOL enabled, const wchar_t *line) {
    selected = enabled;
    if (selected) FeedChars({GetCurrentProcessId(), 1, 2, 3}, line);
}

extern "C" int fixture_paint(HDC display, const wchar_t *line) {
    const int width = 380, height = 50;
    BITMAPINFO info{};
    info.bmiHeader = {sizeof(BITMAPINFOHEADER), width, -height, 1, 32, BI_RGB};
    DWORD *pixels = nullptr;
    HDC surface = CreateCompatibleDC(display);
    HBITMAP image = CreateDIBSection(display, &info, DIB_RGB_COLORS, reinterpret_cast<void **>(&pixels), NULL, 0);
    if (!surface || !image) { if (surface) DeleteDC(surface); if (image) DeleteObject(image); return -1; }
    HGDIOBJ previous = SelectObject(surface, image);
    PatBlt(surface, 0, 0, width, height, WHITENESS);
    SetBkMode(surface, TRANSPARENT);
    if (!MeguLitGdiHide::Skip(surface, line, (int)wcslen(line), "TextOutW"))
        TextOutW(surface, 2, 2, line, (int)wcslen(line));
    GdiFlush();
    int ink = 0;
    for (int i = 0; i < width * height; ++i) if ((pixels[i] & 255) < 128) ++ink;
    if (!BitBlt(display, 0, 0, width, height, surface, 0, 0, SRCCOPY)) ink = -1;
    SelectObject(surface, previous);
    DeleteObject(image);
    DeleteDC(surface);
    return ink;
}
