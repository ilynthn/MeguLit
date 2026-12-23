// SPDX-License-Identifier: GPL-3.0-or-later
// Small test windows for a new machine image: one window per drawing API. Blue at start, green after a real left click,
// red after Enter. Prints one JSON line about the device, then runs until killed or 40 s have passed.
//   render-probe.exe gdi|d3d9|d3d11|opengl <x> <y>
#include <windows.h>
#include <d3d9.h>
#include <d3d11.h>
#include <GL/gl.h>
#include <stdio.h>
#include <string.h>
#pragma comment(lib, "user32")
#pragma comment(lib, "gdi32")
#pragma comment(lib, "d3d9")
#pragma comment(lib, "d3d11")
#pragma comment(lib, "opengl32")
static int state = 0;
static const char *mode = "gdi";
static LRESULT CALLBACK proc(HWND h, UINT m, WPARAM w, LPARAM l) {
  if (m == WM_LBUTTONDOWN) { state = 1; InvalidateRect(h, 0, TRUE); }
  if (m == WM_KEYDOWN && w == VK_RETURN) { state = 2; InvalidateRect(h, 0, TRUE); }
  if (m == WM_PAINT && !strcmp(mode, "gdi")) {
    PAINTSTRUCT p; HDC d = BeginPaint(h, &p); RECT r; GetClientRect(h, &r);
    HBRUSH b = CreateSolidBrush(state == 0 ? RGB(0, 0, 255) : state == 1 ? RGB(0, 255, 0) : RGB(255, 0, 0));
    FillRect(d, &r, b); DeleteObject(b);
    LOGFONTW f = {}; f.lfHeight = -32; f.lfCharSet = SHIFTJIS_CHARSET; wcscpy_s(f.lfFaceName, L"\xFF2D\xFF33 \x30B4\x30B7\x30C3\x30AF");
    HFONT o = CreateFontIndirectW(&f); SelectObject(d, o); SetTextColor(d, RGB(255, 255, 255)); SetBkMode(d, TRANSPARENT);
    const wchar_t *t = L"\x65E5\x672C\x8A9E\x306E\x6587\x5B57\x3001\x9AA8\x3068\x76F4"; TextOutW(d, 20, 80, t, (int)wcslen(t));
    wchar_t face[64] = {}; GetTextFaceW(d, 64, face); wchar_t line[96]; swprintf_s(line, L"face=%s", face); TextOutW(d, 20, 140, line, (int)wcslen(line));
    DeleteObject(o); EndPaint(h, &p); return 0;
  }
  if (m == WM_DESTROY) PostQuitMessage(0);
  return DefWindowProcW(h, m, w, l);
}
int main(int c, char **v) {
  if (c > 1) mode = v[1];
  int x = c > 2 ? atoi(v[2]) : 0, y = c > 3 ? atoi(v[3]) : 0;
  WNDCLASSW k = {}; k.lpfnWndProc = proc; k.hInstance = GetModuleHandleW(0); k.lpszClassName = L"MeguLitRenderProbe"; k.hCursor = LoadCursor(0, IDC_ARROW); k.style = CS_OWNDC;
  RegisterClassW(&k);
  HWND h = CreateWindowExW(0, k.lpszClassName, L"render probe", WS_OVERLAPPEDWINDOW | WS_VISIBLE, x, y, 420, 300, 0, 0, k.hInstance, 0);
  RECT r; GetClientRect(h, &r);
  IDirect3DDevice9 *d9 = 0; IDXGISwapChain *sc = 0; ID3D11Device *d11 = 0; ID3D11DeviceContext *cx = 0; ID3D11RenderTargetView *rt = 0; HDC dc = GetDC(h);
  if (!strcmp(mode, "d3d9")) {
    IDirect3D9 *d = Direct3DCreate9(D3D_SDK_VERSION); D3DADAPTER_IDENTIFIER9 id = {}; D3DPRESENT_PARAMETERS p = {}; p.Windowed = TRUE; p.SwapEffect = D3DSWAPEFFECT_DISCARD; p.hDeviceWindow = h;
    if (d) d->GetAdapterIdentifier(0, 0, &id);
    HRESULT hr = d ? d->CreateDevice(0, D3DDEVTYPE_HAL, h, D3DCREATE_SOFTWARE_VERTEXPROCESSING, &p, &d9) : E_FAIL;
    printf("{\"api\":\"d3d9\",\"hr\":\"0x%08lx\",\"adapter\":\"%s\"}\n", hr, id.Description);
  } else if (!strcmp(mode, "d3d11")) {
    DXGI_SWAP_CHAIN_DESC s = {}; s.BufferCount = 1; s.BufferDesc.Format = DXGI_FORMAT_R8G8B8A8_UNORM; s.BufferUsage = DXGI_USAGE_RENDER_TARGET_OUTPUT; s.OutputWindow = h; s.SampleDesc.Count = 1; s.Windowed = TRUE;
    D3D_FEATURE_LEVEL fl = (D3D_FEATURE_LEVEL)0; const char *dev = "hardware";
    HRESULT hr = D3D11CreateDeviceAndSwapChain(0, D3D_DRIVER_TYPE_HARDWARE, 0, 0, 0, 0, D3D11_SDK_VERSION, &s, &sc, &d11, &fl, &cx);
    if (FAILED(hr)) { dev = "warp"; hr = D3D11CreateDeviceAndSwapChain(0, D3D_DRIVER_TYPE_WARP, 0, 0, 0, 0, D3D11_SDK_VERSION, &s, &sc, &d11, &fl, &cx); }
    if (SUCCEEDED(hr)) { ID3D11Texture2D *b = 0; sc->GetBuffer(0, __uuidof(ID3D11Texture2D), (void **)&b); d11->CreateRenderTargetView(b, 0, &rt); b->Release(); }
    printf("{\"api\":\"d3d11\",\"hr\":\"0x%08lx\",\"driver\":\"%s\",\"level\":\"0x%x\"}\n", hr, dev, fl);
  } else if (!strcmp(mode, "opengl")) {
    PIXELFORMATDESCRIPTOR p = {sizeof p, 1, PFD_DRAW_TO_WINDOW | PFD_SUPPORT_OPENGL | PFD_DOUBLEBUFFER, PFD_TYPE_RGBA, 32};
    SetPixelFormat(dc, ChoosePixelFormat(dc, &p), &p); wglMakeCurrent(dc, wglCreateContext(dc));
    printf("{\"api\":\"opengl\",\"version\":\"%s\",\"renderer\":\"%s\"}\n", glGetString(GL_VERSION), glGetString(GL_RENDERER));
  } else printf("{\"api\":\"gdi\"}\n");
  fflush(stdout);
  DWORD end = GetTickCount() + 40000; MSG m;
  while (GetTickCount() < end) {
    while (PeekMessageW(&m, 0, 0, 0, PM_REMOVE)) { if (m.message == WM_QUIT) return 0; TranslateMessage(&m); DispatchMessageW(&m); }
    float f[4] = {state == 2 ? 1.f : 0, state == 1 ? 1.f : 0, state == 0 ? 1.f : 0, 1};
    if (d9) { d9->Clear(0, 0, D3DCLEAR_TARGET, D3DCOLOR_XRGB((int)(f[0] * 255), (int)(f[1] * 255), (int)(f[2] * 255)), 1, 0); d9->Present(0, 0, 0, 0); }
    if (rt) { cx->OMSetRenderTargets(1, &rt, 0); cx->ClearRenderTargetView(rt, f); sc->Present(1, 0); }
    if (!strcmp(mode, "opengl")) { glClearColor(f[0], f[1], f[2], 1); glClear(GL_COLOR_BUFFER_BIT); SwapBuffers(dc); }
    Sleep(15);
  }
  return 0;
}
