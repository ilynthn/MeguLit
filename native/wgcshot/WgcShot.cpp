// SPDX-License-Identifier: GPL-3.0-or-later
// MeguLitWgcShot.exe — one picture of a window's client area with Windows.Graphics.Capture (WGC).
//
// WGC reads the window's own surface from DWM, so the picture is the game's even when other windows cover it, when it is
// in the background or not topmost, and for Direct3D games (where BitBlt and PrintWindow often give black). Tests and
// adaptation runs use it so that a game whose picture is all they need can run without the foreground.
//
// When WGC cannot be used (Windows older than 1903 / no WGC, the window minimised, the capture item or the first frame
// failing) it falls back to the picture MeguLit's cold test takes today: PrintWindow(PW_CLIENTONLY | PW_RENDERFULLCONTENT).
// The result line always says which method gave the picture and why it fell back.
//
// The WGC item creation (with the WS_EX_APPWINDOW retry for windows outside the Alt+Tab list), the D3D11 device for WGC
// and the client box inside the captured frame follow native/compositor/Compositor.cpp, which takes them from Magpie
// v0.13 (https://github.com/Blinue/Magpie, GPL-3.0; see THIRD-PARTY.md).
//
// Usage: MeguLitWgcShot.exe (--hwnd <n|0xhex> | --pid <n>) --out <file.png> [--method auto|wgc|print] [--timeout-ms 3000] [--stages <file>]
//        MeguLitWgcShot.exe --session --hwnd <n> --pid <n> (binary stdin/stdout for the style probe and a layout calibration)
//        MeguLitWgcShot.exe --selftest [--onscreen]
// stdout: one JSON line {"ok":..,"method":"wgc"|"printwindow","fallback":null|"<why>","w":..,"h":..,"blank":..,"mean":[b,g,r]}
// Exit: 0 picture written, 1 no picture, 2 bad arguments, 3 self-test failed.
#define NOMINMAX
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <dwmapi.h>
#include <d3d11_4.h>
#include <dxgi1_2.h>
#include <wincodec.h>
#include <unknwn.h>
#include <winrt/base.h>
#include <winrt/Windows.Foundation.h>
#include <winrt/Windows.Foundation.Metadata.h>
#include <winrt/Windows.Graphics.h>
#include <winrt/Windows.Graphics.Capture.h>
#include <winrt/Windows.Graphics.DirectX.h>
#include <winrt/Windows.Graphics.DirectX.Direct3D11.h>
#include <windows.graphics.capture.interop.h>
#include <windows.graphics.directx.direct3d11.interop.h>
#include <chrono>
#include <cstdio>
#include <fcntl.h>
#include <io.h>
#include <memory>
#include <mutex>
#include <string>
#include <vector>

using winrt::com_ptr;
namespace wgc = winrt::Windows::Graphics::Capture;
namespace wdx = winrt::Windows::Graphics::DirectX;
namespace wd3d = winrt::Windows::Graphics::DirectX::Direct3D11;
static const char Marker[] = "MeguLitWgcShot version=3";

static std::string Utf8(const std::wstring &w) { if (w.empty()) return {}; int n = WideCharToMultiByte(CP_UTF8, 0, w.data(), int(w.size()), nullptr, 0, nullptr, nullptr); std::string s(n, 0); WideCharToMultiByte(CP_UTF8, 0, w.data(), int(w.size()), s.data(), n, nullptr, nullptr); return s; }
static std::string Esc(const std::string &s) { std::string o; for (char c : s) { if (c == '"' || c == '\\') { o += '\\'; o += c; } else if (unsigned(c) < 0x20) o += ' '; else o += c; } return o; }

struct Picture { int w = 0, h = 0; std::vector<uint8_t> bgra; };
struct Result { bool ok = false; std::string method, fallback, error; Picture pic; };

// ---------------------------------------------------------------- the picture: stats and PNG
static void Stats(const Picture &p, bool &blank, double mean[3]) {
  double s[3] = { 0, 0, 0 }; size_t n = 0; int bright = 0;
  for (int y = 0; y < p.h; y += 2) for (int x = 0; x < p.w; x += 2) {
    const uint8_t *q = &p.bgra[(size_t(y) * p.w + x) * 4]; s[0] += q[0]; s[1] += q[1]; s[2] += q[2]; ++n;
    if (q[0] > 16 || q[1] > 16 || q[2] > 16) ++bright;
  }
  for (int i = 0; i < 3; ++i) mean[i] = n ? s[i] / n : 0;
  blank = n == 0 || bright * 200 < int(n); // under 0.5 % of the samples not black
}

static bool SavePng(const Picture &p, const std::wstring &path, std::string &err) {
  com_ptr<IWICImagingFactory> f; com_ptr<IWICStream> st; com_ptr<IWICBitmapEncoder> enc; com_ptr<IWICBitmapFrameEncode> fr;
  if (FAILED(CoCreateInstance(CLSID_WICImagingFactory, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(f.put())))) { err = "WIC"; return false; }
  if (FAILED(f->CreateStream(st.put())) || FAILED(st->InitializeFromFilename(path.c_str(), GENERIC_WRITE))) { err = "cannot write the file"; return false; }
  if (FAILED(f->CreateEncoder(GUID_ContainerFormatPng, nullptr, enc.put())) || FAILED(enc->Initialize(st.get(), WICBitmapEncoderNoCache))) { err = "PNG encoder"; return false; }
  if (FAILED(enc->CreateNewFrame(fr.put(), nullptr)) || FAILED(fr->Initialize(nullptr))) { err = "PNG frame"; return false; }
  fr->SetSize(p.w, p.h); WICPixelFormatGUID fmt = GUID_WICPixelFormat32bppBGRA; fr->SetPixelFormat(&fmt);
  if (fmt != GUID_WICPixelFormat32bppBGRA) { err = "PNG pixel format"; return false; }
  if (FAILED(fr->WritePixels(p.h, UINT(p.w * 4), UINT(p.bgra.size()), const_cast<BYTE *>(p.bgra.data()))) || FAILED(fr->Commit()) || FAILED(enc->Commit())) { err = "PNG write"; return false; }
  return true;
}

// ---------------------------------------------------------------- the window's client box on screen
static bool ClientOnScreen(HWND w, RECT &c) {
  RECT cr; if (!GetClientRect(w, &cr)) return false; POINT o{ 0, 0 }; ClientToScreen(w, &o);
  c = { o.x, o.y, o.x + cr.right, o.y + cr.bottom }; return c.right - c.left >= 1 && c.bottom - c.top >= 1;
}

// ---------------------------------------------------------------- fallback: what the cold test does today
static bool PrintWindowShot(HWND w, Picture &p, std::string &err) {
  RECT c; if (!ClientOnScreen(w, c)) { err = "no client area"; return false; }
  p.w = c.right - c.left; p.h = c.bottom - c.top; p.bgra.assign(size_t(p.w) * p.h * 4, 0);
  BITMAPINFO bi{}; bi.bmiHeader = { sizeof(BITMAPINFOHEADER), p.w, -p.h, 1, 32, BI_RGB };
  void *bits = nullptr; HDC screen = GetDC(nullptr); HDC dc = CreateCompatibleDC(screen);
  HBITMAP bmp = CreateDIBSection(screen, &bi, DIB_RGB_COLORS, &bits, nullptr, 0); ReleaseDC(nullptr, screen);
  if (!bmp) { DeleteDC(dc); err = "CreateDIBSection"; return false; }
  HGDIOBJ old = SelectObject(dc, bmp);
  const BOOL ok = PrintWindow(w, dc, 3 /* PW_CLIENTONLY | PW_RENDERFULLCONTENT */);
  GdiFlush(); memcpy(p.bgra.data(), bits, p.bgra.size());
  SelectObject(dc, old); DeleteObject(bmp); DeleteDC(dc);
  for (size_t i = 3; i < p.bgra.size(); i += 4) p.bgra[i] = 255;
  if (!ok) { err = "PrintWindow failed"; return false; }
  return true;
}

// ---------------------------------------------------------------- stages
// 2026-12-03 (ひぐらしのなく頃に奉 綿流し編, 校准当前句 ended 「本次校准未完成」: the probe waited 8 s for this helper and nothing said where the
// time went; on the same window the helper took 0.5 s most times and 2 to 23 s a few). With --stages <file> every stage reached
// is appended to that file at once, as `<stage> <ms since this process was created>`, so a caller that gives up waiting still
// finds how far the helper got: launch (main entered), device, item, session, frame, copied, closed, saved, done.
static std::wstring g_stages; static ULONGLONG g_created = 0;
static ULONGLONG NowFileTime() { FILETIME f; GetSystemTimeAsFileTime(&f); return (ULONGLONG(f.dwHighDateTime) << 32) | f.dwLowDateTime; }
static void Stage(const char *name) {
  if (g_stages.empty()) return;
  FILE *f = nullptr; if (_wfopen_s(&f, g_stages.c_str(), L"ab") || !f) return;
  std::fprintf(f, "%s %llu\n", name, (unsigned long long)((NowFileTime() - g_created) / 10000)); std::fclose(f);
}
static void StagesStart(const std::wstring &file) {
  g_stages = file; FILETIME c, e, k, u; g_created = GetProcessTimes(GetCurrentProcess(), &c, &e, &k, &u) ? (ULONGLONG(c.dwHighDateTime) << 32) | c.dwLowDateTime : NowFileTime();
  FILE *f = nullptr; if (!_wfopen_s(&f, g_stages.c_str(), L"wb") && f) std::fclose(f);
  Stage("launch");
}

// ---------------------------------------------------------------- WGC
struct Wgc {
  com_ptr<ID3D11Device> dev; com_ptr<ID3D11DeviceContext> ctx; wd3d::IDirect3DDevice wdev{ nullptr };
  wgc::GraphicsCaptureItem item{ nullptr };
  wgc::Direct3D11CaptureFramePool pool{ nullptr };
  wgc::GraphicsCaptureSession session{ nullptr };
  winrt::Windows::Graphics::SizeInt32 poolSize{};
  winrt::event_token subscription{};
  com_ptr<ID3D11Texture2D> staging;
  UINT stagingW = 0, stagingH = 0;
  unsigned starts = 0;
  bool software = false; // no GPU (Microsoft Basic Render Driver)
  // Every arriving frame is copied to a texture of this process on the GPU and handed straight back to the pool, as the
  // one-shot path always did. A frame kept checked out stopped all further WGC frames on a machine without a GPU
  // (windows-2025 CI image: this session got no second frame and no other session got its first). Only a request copies
  // pixels to the CPU.
  struct Frames {
    std::mutex lock; // also serialises the device context between the FrameArrived thread and the requesting thread
    com_ptr<ID3D11Device> dev; com_ptr<ID3D11DeviceContext> ctx;
    com_ptr<ID3D11Texture2D> kept; D3D11_TEXTURE2D_DESC desc{}; com_ptr<ID3D11Query> copied;
    winrt::Windows::Graphics::SizeInt32 content{};
    uint64_t received = 0, notifications = 0;
    int64_t firstStamp = 0, stamp = 0;
    void Keep(const wgc::Direct3D11CaptureFrame &frame) {
      auto access = frame.Surface().as<::Windows::Graphics::DirectX::Direct3D11::IDirect3DDxgiInterfaceAccess>();
      com_ptr<ID3D11Texture2D> tex; winrt::check_hresult(access->GetInterface(IID_PPV_ARGS(tex.put())));
      D3D11_TEXTURE2D_DESC d{}; tex->GetDesc(&d);
      if (!kept || d.Width != desc.Width || d.Height != desc.Height || d.Format != desc.Format) {
        D3D11_TEXTURE2D_DESC own = d; own.MipLevels = 1; own.ArraySize = 1; own.SampleDesc = { 1, 0 };
        own.Usage = D3D11_USAGE_DEFAULT; own.BindFlags = D3D11_BIND_SHADER_RESOURCE; own.CPUAccessFlags = 0; own.MiscFlags = 0;
        kept = nullptr; winrt::check_hresult(dev->CreateTexture2D(&own, nullptr, kept.put()));
      }
      ctx->CopySubresourceRegion(kept.get(), 0, 0, 0, 0, tex.get(), 0, nullptr);
      // The buffer goes back to the pool only when the copy has run, as the one-shot path's Map waited for it.
      if (!copied) { D3D11_QUERY_DESC q{ D3D11_QUERY_EVENT, 0 }; winrt::check_hresult(dev->CreateQuery(&q, copied.put())); }
      ctx->End(copied.get());
      BOOL ran = FALSE; const ULONGLONG lost = GetTickCount64() + 500; // a removed device never answers
      while (ctx->GetData(copied.get(), &ran, sizeof ran, 0) == S_FALSE && GetTickCount64() < lost) SwitchToThread();
      desc = d; content = frame.ContentSize(); stamp = frame.SystemRelativeTime().count();
      if (++received == 1) firstStamp = stamp;
    }
    void Drain(const wgc::Direct3D11CaptureFramePool &sender) {
      while (auto next = sender.TryGetNextFrame()) {
        try { Keep(next); } catch (const winrt::hresult_error &) {}
        next.Close();
      }
    }
  };
  std::shared_ptr<Frames> frames = std::make_shared<Frames>();
  // WS_EX_APPWINDOW added for CreateForWindow stays until the first read ends, as in the one-shot path.
  struct WindowStyle { HWND hwnd; LONG_PTR previous; ~WindowStyle() { SetWindowLongPtrW(hwnd, GWL_EXSTYLE, previous); } };
  std::unique_ptr<WindowStyle> style;
  ~Wgc() { Close(); }
  void Close() {
    try {
      if (pool) pool.FrameArrived(subscription);
      if (session) session.Close();
      if (pool) { pool.Close(); Stage("closed"); }
    } catch (const winrt::hresult_error &) {}
    pool = nullptr; session = nullptr; item = nullptr;
  }
  // Without a GPU DWM gives a session its first frames and none for what the window draws later (the self-test says so): the next
  // picture needs a session of its own there. The process and its device stay.
  void Renew() {
    if (!software || !session) return;
    Close(); frames = std::make_shared<Frames>(); frames->dev = dev; frames->ctx = ctx;
  }
  bool Device(std::string &err) {
    const D3D_FEATURE_LEVEL levels[] = { D3D_FEATURE_LEVEL_11_1, D3D_FEATURE_LEVEL_11_0, D3D_FEATURE_LEVEL_10_1, D3D_FEATURE_LEVEL_10_0 };
    dev = nullptr; ctx = nullptr;
    HRESULT hr = D3D11CreateDevice(nullptr, D3D_DRIVER_TYPE_HARDWARE, nullptr, D3D11_CREATE_DEVICE_BGRA_SUPPORT, levels, 4, D3D11_SDK_VERSION, dev.put(), nullptr, ctx.put());
    if (FAILED(hr)) hr = D3D11CreateDevice(nullptr, D3D_DRIVER_TYPE_WARP, nullptr, D3D11_CREATE_DEVICE_BGRA_SUPPORT, levels, 4, D3D11_SDK_VERSION, dev.put(), nullptr, ctx.put());
    if (FAILED(hr)) { err = "no D3D11 device"; return false; }
    com_ptr<IDXGIDevice> dxgi = dev.as<IDXGIDevice>(); com_ptr<::IInspectable> insp;
    if (FAILED(CreateDirect3D11DeviceFromDXGIDevice(dxgi.get(), insp.put()))) { err = "no WinRT D3D device"; return false; }
    wdev = insp.as<wd3d::IDirect3DDevice>();
    com_ptr<IDXGIAdapter> adapter; DXGI_ADAPTER_DESC desc{};
    software = SUCCEEDED(dxgi->GetAdapter(adapter.put())) && SUCCEEDED(adapter->GetDesc(&desc)) && desc.VendorId == 0x1414 && desc.DeviceId == 0x8c;
    { std::lock_guard guard(frames->lock); frames->dev = dev; frames->ctx = ctx; }
    return true;
  }

  // Borderless: no capture at all where Windows keeps its yellow border round the window (every Windows 10 client). Windows itself is asked,
  // before the capture starts: the property is missing there, or stays set.
  bool borderless = false;
  bool Start(HWND w, std::string &err) {
      using winrt::Windows::Foundation::Metadata::ApiInformation;
      const auto cls = winrt::name_of<wgc::GraphicsCaptureSession>();
      const bool canDrop = ApiInformation::IsPropertyPresent(cls, L"IsBorderRequired");
      if (borderless && !canDrop) { err = "wgc-border"; return false; }
      if (!wdev && !Device(err)) return false;
      Stage("device");
      auto interop = winrt::get_activation_factory<wgc::GraphicsCaptureItem, IGraphicsCaptureItemInterop>();
      wgc::GraphicsCaptureItem target{nullptr};
      HRESULT hr = interop->CreateForWindow(w, winrt::guid_of<wgc::GraphicsCaptureItem>(), winrt::put_abi(target));
      if (FAILED(hr)) { // Magpie: a window outside the Alt+Tab list (e.g. owned by a zero-size window) needs WS_EX_APPWINDOW
        style.reset(new WindowStyle{ w, GetWindowLongPtrW(w, GWL_EXSTYLE) });
        SetWindowLongPtrW(w, GWL_EXSTYLE, style->previous | WS_EX_APPWINDOW);
        hr = interop->CreateForWindow(w, winrt::guid_of<wgc::GraphicsCaptureItem>(), winrt::put_abi(target));
      }
      if (FAILED(hr)) { char b[64]; std::snprintf(b, sizeof b, "CreateForWindow 0x%08lx", hr); err = b; return false; }
      Stage("item");
      const auto size = target.Size();
      auto framePool = wgc::Direct3D11CaptureFramePool::CreateFreeThreaded(wdev, wdx::DirectXPixelFormat::B8G8R8A8UIntNormalized, 3, size);
      // Arm the pool before creating and starting the session. A covered, stationary surface may only supply its first frame.
      subscription = framePool.FrameArrived([state=frames](auto &&sender, auto &&) {
        try { std::lock_guard guard(state->lock); ++state->notifications; state->Drain(sender); } catch (const winrt::hresult_error &) {}
      });
      auto capture = framePool.CreateCaptureSession(target);
      if (ApiInformation::IsPropertyPresent(cls, L"IsCursorCaptureEnabled")) capture.IsCursorCaptureEnabled(false);
      if (canDrop) capture.IsBorderRequired(false);
      if (borderless && capture.IsBorderRequired()) { capture.Close(); framePool.Close(); err = "wgc-border"; return false; }
      capture.StartCapture();
      Stage("session");
      item=std::move(target); pool=std::move(framePool); session=std::move(capture); poolSize=size;
      ++starts;
      return true;
  }
  // the client area of the kept frame; the caller holds frames->lock
  bool Copy(HWND w, Picture &p, std::string &err) {
      const D3D11_TEXTURE2D_DESC &d = frames->desc; ID3D11Texture2D *tex = frames->kept.get();
      // Where the client area sits in the frame: the frame is the extended frame bounds (Win10, Win11 24H2+) or the whole
      // window rectangle; whichever has the frame's size is the origin (Magpie CalcWindowCapturedFrameBounds).
      RECT c{}; if (!ClientOnScreen(w, c)) { err = "no client area"; return false; }
      RECT fb{}, wr{}; GetWindowRect(w, &wr);
      if (FAILED(DwmGetWindowAttribute(w, DWMWA_EXTENDED_FRAME_BOUNDS, &fb, sizeof fb))) fb = wr;
      const auto content = frames->content;
      if (content.Width > LONG(d.Width) || content.Height > LONG(d.Height)) { err = "resizing frame"; return false; }
      RECT origin = fb;
      if (content.Width == wr.right - wr.left && content.Height == wr.bottom - wr.top && !(content.Width == fb.right - fb.left && content.Height == fb.bottom - fb.top)) origin = wr;
      int x0 = std::max<LONG>(0, c.left - origin.left), y0 = std::max<LONG>(0, c.top - origin.top);
      int x1 = std::min<LONG>(content.Width, c.right - origin.left), y1 = std::min<LONG>(content.Height, c.bottom - origin.top);
      if (x1 - x0 < 1 || y1 - y0 < 1) { err = "no client pixels"; return false; }
      D3D11_TEXTURE2D_DESC sd = d; sd.Width = UINT(x1 - x0); sd.Height = UINT(y1 - y0); sd.MipLevels = 1; sd.ArraySize = 1; sd.SampleDesc = { 1, 0 };
      sd.Usage = D3D11_USAGE_STAGING; sd.BindFlags = 0; sd.CPUAccessFlags = D3D11_CPU_ACCESS_READ; sd.MiscFlags = 0;
      if (!staging || stagingW != sd.Width || stagingH != sd.Height) {
        staging = nullptr; winrt::check_hresult(dev->CreateTexture2D(&sd, nullptr, staging.put()));
        stagingW = sd.Width; stagingH = sd.Height;
      }
      D3D11_BOX box{ UINT(x0), UINT(y0), 0, UINT(x1), UINT(y1), 1 };
      ctx->CopySubresourceRegion(staging.get(), 0, 0, 0, 0, tex, 0, &box);
      D3D11_MAPPED_SUBRESOURCE m{}; winrt::check_hresult(ctx->Map(staging.get(), 0, D3D11_MAP_READ, 0, &m));
      p.w = int(sd.Width); p.h = int(sd.Height); p.bgra.resize(size_t(p.w) * p.h * 4);
      for (int y = 0; y < p.h; ++y) memcpy(&p.bgra[size_t(y) * p.w * 4], static_cast<uint8_t *>(m.pData) + size_t(y) * m.RowPitch, size_t(p.w) * 4);
      ctx->Unmap(staging.get(), 0);
      for (size_t i = 3; i < p.bgra.size(); i += 4) p.bgra[i] = 255;
      return true;
  }
  std::string Counts(HWND w, int64_t after = 0, const std::string &copyFailure = {}) {
    std::lock_guard guard(frames->lock);
    RECT client{}; GetClientRect(w, &client);
    char detail[384];
    std::snprintf(detail, sizeof detail,
      " (frames=%llu events=%llu firstStamp=%lld lastStamp=%lld after=%lld content=%dx%d texture=%ux%u pool=%dx%d client=%ldx%ld copy=%s)",
      frames->received, frames->notifications, frames->firstStamp, frames->stamp, after, frames->content.Width, frames->content.Height,
      frames->desc.Width, frames->desc.Height, poolSize.Width, poolSize.Height, client.right, client.bottom,
      copyFailure.empty() ? "not-attempted" : copyFailure.c_str());
    return detail;
  }
  bool Shot(HWND w, DWORD timeoutMs, Picture &p, std::string &err, void (*pump)() = nullptr,
            int64_t after = 0, int64_t *stamp = nullptr) {
    try {
      struct FirstRead { Wgc &self; bool first; ~FirstRead() { if (first) self.style.reset(); } } firstRead{ *this, !session };
      if (!session && !Start(w, err)) return false;
      const ULONGLONG end = GetTickCount64() + timeoutMs;
      std::string copyFailure;
      do {
        if (!IsWindow(w) || IsIconic(w)) { err = "window unavailable"; return false; }
        if (pump) pump();
        auto size = poolSize;
        bool copied = false;
        {
          std::lock_guard guard(frames->lock);
          // A still window can already have a frame without having raised FrameArrived.
          frames->Drain(pool);
          if (frames->kept) {
            // GraphicsCaptureItem.Size is the starting size. ContentSize is the size of this particular frame.
            size = frames->content;
            if (frames->stamp >= after) {
              Stage("frame");
              copied = Copy(w, p, err);
              if (copied) Stage("copied");
              else copyFailure = err;
            }
            if (copied && stamp) *stamp = frames->stamp;
            if (size.Width != poolSize.Width || size.Height != poolSize.Height) frames->kept = nullptr;
          }
        }
        if (size.Width > 0 && size.Height > 0 && (size.Width != poolSize.Width || size.Height != poolSize.Height)) {
          pool.Recreate(wdev, wdx::DirectXPixelFormat::B8G8R8A8UIntNormalized, 3, size);
          poolSize = size;
        }
        if (copied) return true;
        if (GetTickCount64() >= end) break;
        Sleep(10);
      } while (GetTickCount64() < end);
      Stage("no-frame"); err = "no current frame within the timeout";
      if (timeoutMs) err += Counts(w, after, copyFailure);
      return false;
    } catch (const winrt::hresult_error &e) {
      err = "WGC: " + Utf8(std::wstring(e.message())); if (err.size() <= 5) { char b[32]; std::snprintf(b, sizeof b, "WGC 0x%08lx", e.code().value); err = b; }
      return false;
    }
  }
};

static bool WgcSupported() { try { return wgc::GraphicsCaptureSession::IsSupported(); } catch (...) { return false; } }

// WGC only works for windows on the desktop the user sees: on a hidden desktop (ColdDesk, tools/run-isolated.cjs)
// CreateForWindow fails with E_INVALIDARG, so there the old way is used and the reason says why.
static bool OnInputDesktop() {
  wchar_t mine[256] = L"", input[256] = L""; DWORD n = 0;
  if (!GetUserObjectInformationW(GetThreadDesktop(GetCurrentThreadId()), UOI_NAME, mine, sizeof mine, &n)) return true;
  HDESK in = OpenInputDesktop(0, FALSE, DESKTOP_READOBJECTS); if (!in) return false;
  const BOOL ok = GetUserObjectInformationW(in, UOI_NAME, input, sizeof input, &n); CloseDesktop(in);
  return !ok || _wcsicmp(mine, input) == 0;
}

// GameStyleProbe owns both ends of this private pipe. A request is a QPC time (100 ns units) and a client size.
// A response has the same layout followed by tightly packed BGRA pixels. A zero header means no matching frame.
struct FramePacket { int64_t time; int32_t width, height; };
static_assert(sizeof(FramePacket) == 16);
// A borderless session Windows would draw its border for answers every request with stamp -1 and no picture.
static int Serve(HWND window, DWORD pid, DWORD timeout, bool borderless) {
  _setmode(_fileno(stdin), _O_BINARY); _setmode(_fileno(stdout), _O_BINARY);
  Wgc capture; capture.borderless = borderless;
  const bool supported = WgcSupported() && OnInputDesktop();
  FramePacket request{};
  while (std::fread(&request, sizeof request, 1, stdin) == 1) {
    FramePacket response{}; Picture picture; std::string why; DWORD actual = 0;
    RECT client{};
    if (supported && GetWindowThreadProcessId(window, &actual) && actual == pid && !IsIconic(window)
        && GetClientRect(window, &client) && client.right == request.width && client.bottom == request.height
        && request.time > 0 && request.width > 0 && request.height > 0 && int64_t(request.width)*request.height <= 36000000) {
      int64_t stamp = 0;
      // Only startup waits for a frame. Later reads inspect the current buffer and release the shared
      // capture budget immediately if the game hasn't painted the new sentence or size yet.
      capture.Renew();
      const bool startup = !capture.session;
      if (capture.Shot(window, startup ? timeout : 0, picture, why, nullptr, request.time, &stamp)
          && picture.w == request.width && picture.h == request.height)
        response = {stamp, picture.w, picture.h};
      else if (why == "wgc-border") response.time = -1;
      else if (startup && !why.empty()) std::fprintf(stderr, "WGC first frame: %s\n", why.c_str());
    }
    if (std::fwrite(&response, sizeof response, 1, stdout) != 1) return 1;
    if (response.time > 0 && std::fwrite(picture.bgra.data(), 1, picture.bgra.size(), stdout) != picture.bgra.size()) return 1;
    if (std::fflush(stdout) != 0) return 1;
  }
  return 0;
}

// auto: WGC first, then PrintWindow with the reason; wgc: WGC only; print: PrintWindow only (the old way).
static Result Capture(HWND w, const std::string &method, DWORD timeoutMs, void (*pump)() = nullptr, bool borderless = false) {
  Result r; std::string why;
  if (method != "print") {
    if (!IsWindow(w)) { r.error = "no such window"; return r; }
    if (IsIconic(w)) why = "minimized";
    else if (!WgcSupported()) why = "wgc-unsupported";
    else if (!OnInputDesktop()) why = "hidden-desktop";
    else { Wgc g; g.borderless = borderless; std::string err; const bool ok = g.Shot(w, timeoutMs, r.pic, err, pump); if (ok) { r.ok = true; r.method = "wgc"; return r; } why = "wgc-failed: " + err; }
    if (method == "wgc") { r.error = why; return r; }
  }
  r.fallback = why; r.method = "printwindow";
  std::string err; r.ok = PrintWindowShot(w, r.pic, err); if (!r.ok) r.error = err;
  return r;
}

static void Print(const Result &r, const std::string &extra = "") {
  bool blank = true; double mean[3] = { 0, 0, 0 }; if (r.ok) Stats(r.pic, blank, mean);
  std::printf("{\"ok\":%s,\"method\":\"%s\",\"fallback\":%s,\"w\":%d,\"h\":%d,\"blank\":%s,\"mean\":[%.0f,%.0f,%.0f]%s%s}\n",
    r.ok ? "true" : "false", r.method.c_str(), r.fallback.empty() ? "null" : ("\"" + Esc(r.fallback) + "\"").c_str(), r.pic.w, r.pic.h, blank ? "true" : "false",
    mean[0], mean[1], mean[2], r.error.empty() ? "" : (",\"error\":\"" + Esc(r.error) + "\"").c_str(), extra.c_str());
  std::fflush(stdout);
}

// ---------------------------------------------------------------- finding the window of a pid
struct Find { DWORD pid; HWND best; LONGLONG area; };
static BOOL CALLBACK EnumBest(HWND w, LPARAM l) {
  auto *f = reinterpret_cast<Find *>(l); DWORD pid = 0; GetWindowThreadProcessId(w, &pid);
  if (pid != f->pid || !IsWindowVisible(w) || GetWindow(w, GW_OWNER) && (GetWindowLongPtrW(w, GWL_EXSTYLE) & WS_EX_TOOLWINDOW)) return TRUE;
  RECT r; GetClientRect(w, &r); const LONGLONG a = LONGLONG(r.right) * r.bottom; if (a > f->area) { f->area = a; f->best = w; }
  return TRUE;
}
static HWND WindowOf(DWORD pid) { Find f{ pid, nullptr, 0 }; EnumWindows(EnumBest, LPARAM(&f)); return f.best; }

// ---------------------------------------------------------------- self-test: a D3D11 window covered by another window
static float Target[3] = { 0.16f, 0.78f, 0.35f }; // green the target window presents (r, g, b)
static HWND g_target = nullptr; static com_ptr<IDXGISwapChain1> g_swap; static com_ptr<ID3D11Device> g_dev; static com_ptr<ID3D11DeviceContext> g_ctx; static com_ptr<ID3D11RenderTargetView> g_rtv;
static void PumpAndPresent() {
  MSG m; while (PeekMessageW(&m, nullptr, 0, 0, PM_REMOVE)) { TranslateMessage(&m); DispatchMessageW(&m); }
  if (g_swap) { const float c[4] = { Target[0], Target[1], Target[2], 1 }; g_ctx->ClearRenderTargetView(g_rtv.get(), c); g_swap->Present(0, 0); }
}
static void PumpOnly() { MSG m; while (PeekMessageW(&m, nullptr, 0, 0, PM_REMOVE)) { TranslateMessage(&m); DispatchMessageW(&m); } }
static LRESULT CALLBACK CoverProc(HWND h, UINT m, WPARAM w, LPARAM l) {
  if (m == WM_PAINT) { PAINTSTRUCT ps; HDC dc = BeginPaint(h, &ps); HBRUSH b = CreateSolidBrush(RGB(220, 30, 30)); FillRect(dc, &ps.rcPaint, b); DeleteObject(b); EndPaint(h, &ps); return 0; }
  if (m == WM_MOUSEACTIVATE) return MA_NOACTIVATE;
  return DefWindowProcW(h, m, w, l);
}
static bool Near(const double mean[3], int r, int g, int b) { return std::abs(mean[2] - r) < 24 && std::abs(mean[1] - g) < 24 && std::abs(mean[0] - b) < 24; }

static std::wstring TempPng() { wchar_t dir[MAX_PATH]; GetTempPathW(MAX_PATH, dir); return std::wstring(dir) + L"megulit-wgcshot-selftest-" + std::to_wstring(GetCurrentProcessId()) + L".png"; }
// runs this exe with args and returns its stdout
static std::string RunSelf(const std::wstring &args) {
  wchar_t self[MAX_PATH]; GetModuleFileNameW(nullptr, self, MAX_PATH);
  std::wstring cmd = L"\"" + std::wstring(self) + L"\" " + args;
  SECURITY_ATTRIBUTES sa{ sizeof sa, nullptr, TRUE }; HANDLE rd = nullptr, wr = nullptr; if (!CreatePipe(&rd, &wr, &sa, 0)) return {};
  SetHandleInformation(rd, HANDLE_FLAG_INHERIT, 0);
  STARTUPINFOW si{ sizeof si }; si.dwFlags = STARTF_USESTDHANDLES; si.hStdOutput = wr; si.hStdError = wr; si.hStdInput = GetStdHandle(STD_INPUT_HANDLE);
  PROCESS_INFORMATION pi{}; std::string out;
  if (CreateProcessW(nullptr, cmd.data(), nullptr, nullptr, TRUE, CREATE_NO_WINDOW, nullptr, nullptr, &si, &pi)) {
    CloseHandle(wr); wr = nullptr; char buf[1024]; DWORD n = 0; while (ReadFile(rd, buf, sizeof buf, &n, nullptr) && n) out.append(buf, n);
    WaitForSingleObject(pi.hProcess, 10000); CloseHandle(pi.hProcess); CloseHandle(pi.hThread);
  }
  if (wr) CloseHandle(wr); CloseHandle(rd); DeleteFileW(TempPng().c_str());
  const size_t at = out.find("{\"ok\""); if (at == std::string::npos) return out;
  std::string line = out.substr(at); const size_t nl = line.find('\n'); if (nl != std::string::npos) line.resize(nl);
  while (!line.empty() && (line.back() == '\r' || line.back() == '}')) line.pop_back();
  return line + ",\"selftest\":\"covered-still\"}\n";
}

// one solid colour (0xAARRGGBB) as the whole picture of a layered window
static void PaintLayered(HWND window, int x, int y, int w, int h, uint32_t argb) {
  BITMAPINFO bi{}; bi.bmiHeader = { sizeof(BITMAPINFOHEADER), w, -h, 1, 32, BI_RGB }; void *bits = nullptr;
  HDC screen = GetDC(nullptr), mem = CreateCompatibleDC(screen); HBITMAP bmp = CreateDIBSection(screen, &bi, DIB_RGB_COLORS, &bits, nullptr, 0);
  for (int i = 0; i < w * h; ++i) static_cast<uint32_t *>(bits)[i] = argb;
  HGDIOBJ old = SelectObject(mem, bmp); POINT at{ x, y }, zero{ 0, 0 }; SIZE sz{ w, h }; BLENDFUNCTION bf{ AC_SRC_OVER, 0, 255, AC_SRC_ALPHA };
  UpdateLayeredWindow(window, screen, &at, &sz, mem, &zero, 0, &bf, ULW_ALPHA);
  SelectObject(mem, old); DeleteObject(bmp); DeleteDC(mem); ReleaseDC(nullptr, screen);
}

static int SelfTest(bool onscreen) {
  // Placed past the right edge of the virtual screen so nothing shows on the desktop; --onscreen puts both windows at the
  // top left of the primary monitor, where a screen copy sees only the cover.
  const int W = 320, H = 200;
  int x = GetSystemMetrics(SM_XVIRTUALSCREEN) + GetSystemMetrics(SM_CXVIRTUALSCREEN) + 400, y = 100;
  if (onscreen) { x = 60; y = 60; }
  WNDCLASSEXW wc{ sizeof wc }; wc.lpfnWndProc = DefWindowProcW; wc.hInstance = GetModuleHandleW(nullptr); wc.lpszClassName = L"MeguLitWgcShotTarget"; RegisterClassExW(&wc);
  WNDCLASSEXW cc{ sizeof cc }; cc.lpfnWndProc = CoverProc; cc.hInstance = wc.hInstance; cc.lpszClassName = L"MeguLitWgcShotCover"; RegisterClassExW(&cc);
  RECT r{ 0, 0, W, H }; AdjustWindowRectEx(&r, WS_OVERLAPPEDWINDOW, FALSE, 0);
  g_target = CreateWindowExW(WS_EX_NOACTIVATE, wc.lpszClassName, L"MeguLit WGC target", WS_OVERLAPPEDWINDOW, x, y, r.right - r.left, r.bottom - r.top, nullptr, nullptr, wc.hInstance, nullptr);
  if (!g_target) { std::printf("{\"selftest\":\"fail\",\"why\":\"target window\"}\n"); return 3; }
  ShowWindow(g_target, SW_SHOWNOACTIVATE);
  const D3D_FEATURE_LEVEL levels[] = { D3D_FEATURE_LEVEL_11_0, D3D_FEATURE_LEVEL_10_0 };
  HRESULT hr = D3D11CreateDevice(nullptr, D3D_DRIVER_TYPE_HARDWARE, nullptr, D3D11_CREATE_DEVICE_BGRA_SUPPORT, levels, 2, D3D11_SDK_VERSION, g_dev.put(), nullptr, g_ctx.put());
  if (FAILED(hr)) hr = D3D11CreateDevice(nullptr, D3D_DRIVER_TYPE_WARP, nullptr, D3D11_CREATE_DEVICE_BGRA_SUPPORT, levels, 2, D3D11_SDK_VERSION, g_dev.put(), nullptr, g_ctx.put());
  if (FAILED(hr)) { std::printf("{\"selftest\":\"fail\",\"why\":\"no D3D11 device\"}\n"); return 3; }
  // Microsoft Basic Render Driver (no GPU, e.g. the CI image): DWM gives a capture its first frames and none for later presents
  // of a swap chain, so there the frame after a present is reported and the repainted layered window below is what is asserted.
  bool gpu = true;
  com_ptr<IDXGIFactory2> fac; { com_ptr<IDXGIAdapter> ad; g_dev.as<IDXGIDevice>()->GetAdapter(ad.put()); ad->GetParent(IID_PPV_ARGS(fac.put()));
    DXGI_ADAPTER_DESC desc{}; if (SUCCEEDED(ad->GetDesc(&desc))) gpu = !(desc.VendorId == 0x1414 && desc.DeviceId == 0x8c); }
  DXGI_SWAP_CHAIN_DESC1 sd{}; sd.Width = W; sd.Height = H; sd.Format = DXGI_FORMAT_B8G8R8A8_UNORM; sd.SampleDesc.Count = 1; sd.BufferUsage = DXGI_USAGE_RENDER_TARGET_OUTPUT; sd.BufferCount = 2; sd.SwapEffect = DXGI_SWAP_EFFECT_FLIP_DISCARD;
  if (FAILED(fac->CreateSwapChainForHwnd(g_dev.get(), g_target, &sd, nullptr, nullptr, g_swap.put()))) { std::printf("{\"selftest\":\"fail\",\"why\":\"swap chain\"}\n"); return 3; }
  { com_ptr<ID3D11Texture2D> bb; g_swap->GetBuffer(0, IID_PPV_ARGS(bb.put())); g_dev->CreateRenderTargetView(bb.get(), nullptr, g_rtv.put()); }
  // a window that is drawn once and never changes (a title screen, a dialog), in another process like a game: WGC raises
  // no FrameArrived for it, the frame has to be fetched (see Shot). Run by this exe with --still-window.
  const int SW = r.right - r.left, SH = r.bottom - r.top;
  PROCESS_INFORMATION child{}; HWND still = nullptr;
  {
    wchar_t self[MAX_PATH]; GetModuleFileNameW(nullptr, self, MAX_PATH);
    std::wstring cmd = L"\"" + std::wstring(self) + L"\" --still-window " + std::to_wstring(x + SW + 20) + L" " + std::to_wstring(y) + L" " + std::to_wstring(SW) + L" " + std::to_wstring(SH);
    STARTUPINFOW si{ sizeof si };
    if (CreateProcessW(nullptr, cmd.data(), nullptr, nullptr, FALSE, 0, nullptr, nullptr, &si, &child))
      for (int i = 0; i < 300 && !still; ++i) { Sleep(10); still = WindowOf(child.dwProcessId); }
  }
  RECT c; ClientOnScreen(g_target, c);
  const int coverW = (r.right - r.left) + 20 + SW + 40;
  HWND cover = CreateWindowExW(WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE, cc.lpszClassName, L"MeguLit WGC cover", WS_POPUP, c.left - 40, c.top - 40, coverW + 40, H + 80, nullptr, nullptr, wc.hInstance, nullptr);
  ShowWindow(cover, SW_SHOWNOACTIVATE);
  for (int i = 0; i < 30; ++i) { PumpAndPresent(); Sleep(16); }
  const int tr = int(Target[0] * 255 + .5), tg = int(Target[1] * 255 + .5), tb = int(Target[2] * 255 + .5);
  int code = 0; std::string verdict;
  if (!WgcSupported() || !OnInputDesktop()) {
    const char *why = !WgcSupported() ? "wgc-unsupported" : "hidden-desktop";
    Result p = Capture(g_target, "auto", 3000, PumpAndPresent); Print(p, std::string(",\"selftest\":\"") + why + "\"");
    verdict = p.ok && p.method == "printwindow" && p.fallback == why ? std::string("skip: ") + why + "; fell back to PrintWindow and said so" : "fail: no fallback";
    if (verdict[0] == 'f') code = 3;
  } else {
    auto held = std::make_unique<Wgc>(); Wgc &sequence = *held; int64_t first = 0, second = 0;
    Result w; w.method = "wgc"; w.ok = sequence.Shot(g_target, 3000, w.pic, w.error, PumpAndPresent, 0, &first);
    bool blank; double mean[3]; Stats(w.pic, blank, mean);
    Print(w, ",\"selftest\":\"covered-d3d\"");
    if (!w.ok) { verdict = "fail: WGC gave no picture"; code = 3; }
    else if (!Near(mean, tr, tg, tb)) { verdict = Near(mean, 220, 30, 30) ? "fail: WGC returned the covering window" : blank ? "fail: WGC returned black" : "fail: WGC returned something else"; code = 3; }
    else verdict = "pass: covered D3D window captured";
    if (w.ok) {
      Target[0]=0.72f; Target[1]=0.25f; Target[2]=0.85f;
      const ULONGLONG end=GetTickCount64()+3000; bool changed=false;
      auto newer = [&](DWORD ms) { // a frame later than the last one read, in the new colour
        if (!sequence.Shot(g_target, ms, w.pic, w.error, PumpAndPresent, std::max(first,second)+1, &second)) return false;
        Stats(w.pic,blank,mean); return Near(mean,184,64,217);
      };
      do changed=newer(900); while(!changed && GetTickCount64()<end);
      bool rejected=!sequence.Shot(g_target,40,w.pic,w.error,PumpAndPresent,second+100000000);
      std::printf("{\"selftest\":\"session\",\"starts\":%u,\"changed\":%s,\"staleRejected\":%s,\"asserted\":%s,\"counts\":\"%s\"}\n",
                  sequence.starts,changed?"true":"false",rejected?"true":"false",gpu?"true":"false",sequence.Counts(g_target).c_str());
      if(gpu && (!changed || second<=first || !rejected || sequence.starts!=1)) { verdict="fail: session frame order or reuse"; code=3; }
      Target[0]=0.16f; Target[1]=0.78f; Target[2]=0.35f; PumpAndPresent();
    }
    for (int i = 0; i < 20; ++i) { PumpOnly(); Sleep(25); } // nothing on this desktop changes while the still window is read
    // read by a separate capture process, as tools do: the exe's own CLI with --pid of the still window's process
    std::string line = still ? RunSelf(L"--pid " + std::to_wstring(child.dwProcessId) + L" --method wgc --timeout-ms 3000 --out \"" + TempPng() + L"\"") : "";
    std::printf("%s", line.empty() ? "{\"error\":\"the still window did not start\",\"selftest\":\"covered-still\"}\n" : line.c_str());
    if (line.find("\"method\":\"wgc\"") == std::string::npos || line.find("\"ok\":true") == std::string::npos || line.find("\"mean\":[200,60,30]") == std::string::npos) { verdict += "; fail: still window in another process gave no WGC picture"; code = 3; }
    if (still) {
      Wgc stillSession; Result firstStill; Picture again; int64_t stamp = 0;
      firstStill.method = "wgc";
      firstStill.ok = stillSession.Shot(still, 3000, firstStill.pic, firstStill.error, PumpOnly, 0, &stamp);
      Print(firstStill, ",\"selftest\":\"session-still-first\"");
      double color[3]; Stats(firstStill.pic, blank, color);
      const bool reused = firstStill.ok && Near(color, 30, 60, 200) && firstStill.pic.w == SW && firstStill.pic.h == SH
        && stillSession.Shot(still, 0, again, firstStill.error, PumpOnly, stamp)
        && again.w == SW && again.h == SH && again.bgra == firstStill.pic.bgra && stillSession.starts == 1;
      std::printf("{\"selftest\":\"session-still-repeat\",\"ok\":%s,\"starts\":%u}\n", reused ? "true" : "false", stillSession.starts);
      if (!reused) { verdict += "; fail: cannot read the current still frame twice without a repaint"; code = 3; }
      if (!firstStill.ok) { // says whether the first session, still open on the other window, is what kept this one without a frame
        held.reset(); Wgc alone; Result r; r.method = "wgc"; r.ok = alone.Shot(still, 3000, r.pic, r.error, PumpOnly);
        Print(r, ",\"selftest\":\"diagnostic-still-alone\"");
      }
    }
    { // one session on a layered window that is painted again: the later picture is read, an earlier one is not accepted
      const int rx = x, ry = y + SH + 40;
      HWND repaint = CreateWindowExW(WS_EX_LAYERED | WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW, wc.lpszClassName, L"MeguLit WGC repaint", WS_POPUP, rx, ry, SW, SH, nullptr, nullptr, wc.hInstance, nullptr);
      PaintLayered(repaint, rx, ry, SW, SH, 0xFFC88C14); ShowWindow(repaint, SW_SHOWNOACTIVATE); // r200 g140 b20
      for (int i = 0; i < 10; ++i) { PumpOnly(); Sleep(25); }
      { // the session ends before its window
      Wgc session; Picture pic; std::string error; int64_t before = 0, after = 0; double color[3] = { 0, 0, 0 };
      const bool started = session.Shot(repaint, 3000, pic, error, PumpOnly, 0, &before);
      if (started) Stats(pic, blank, color);
      const bool firstColor = started && Near(color, 200, 140, 20);
      PaintLayered(repaint, rx, ry, SW, SH, 0xFF14AAA0); // r20 g170 b160
      auto later = [&](DWORD ms) { // a frame after the last one read, in the new colour
        const ULONGLONG end = GetTickCount64() + ms;
        while (started && GetTickCount64() < end) {
          if (!session.Shot(repaint, 300, pic, error, PumpOnly, std::max(before, after) + 1, &after)) continue;
          Stats(pic, blank, color); if (Near(color, 20, 170, 160)) return true;
        }
        return false;
      };
      bool repainted = later(3000);
      if (started && !repainted) { // what makes DWM hand this session another frame on this machine
        const char *steps[] = { "dwm-flush", "capture-of-another-window", "capture-of-this-window" };
        for (int i = 0; i < 3 && !repainted; ++i) {
          if (i == 0) for (int n = 0; n < 3; ++n) DwmFlush();
          else { Wgc other; Picture p; std::string e; other.Shot(i == 1 ? g_target : repaint, 1000, p, e, PumpOnly); }
          repainted = later(1500);
          std::printf("{\"selftest\":\"diagnostic-repaint\",\"step\":\"%s\",\"got\":%s,\"counts\":\"%s\"}\n", steps[i], repainted ? "true" : "false", session.Counts(repaint).c_str());
        }
        repainted = false; // only a frame that came by itself counts
      }
      const bool rejected = started && !session.Shot(repaint, 40, pic, error, PumpOnly, std::max(before, after) + 100000000);
      std::printf("{\"selftest\":\"session-repaint\",\"starts\":%u,\"first\":%s,\"repainted\":%s,\"staleRejected\":%s,\"asserted\":%s,\"counts\":\"%s\"}\n",
                  session.starts, firstColor ? "true" : "false", repainted ? "true" : "false", rejected ? "true" : "false", gpu ? "true" : "false", session.Counts(repaint).c_str());
      // without a GPU (see above) no session gets a frame after its first ones, however the window is drawn: reported there
      if (!gpu && firstColor) { // what a request to --session does there
        session.Renew(); const bool renewed = session.Shot(repaint, 3000, pic, error, PumpOnly, 0, &after); if (renewed) Stats(pic, blank, color);
        const bool current = renewed && session.starts == 2 && Near(color, 20, 170, 160);
        std::printf("{\"selftest\":\"session-renewed\",\"ok\":%s}\n", current ? "true" : "false");
        if (!current) { verdict += "; fail: a renewed session did not read the repainted window"; code = 3; }
      } else if (!firstColor || session.starts != 1 || gpu && (!repainted || after <= before || !rejected)) { verdict += "; fail: one session did not read the repainted window"; code = 3; }
      }
      DestroyWindow(repaint);
    }
    // for the record: what the old way (PrintWindow) gives for the same window
    Result old = Capture(g_target, "print", 0, PumpAndPresent); Print(old, ",\"selftest\":\"old-printwindow\"");
    // the minimised window: WGC is not used, the fallback says so
    ShowWindow(g_target, SW_SHOWMINNOACTIVE); for (int i = 0; i < 5; ++i) { PumpAndPresent(); Sleep(10); }
    Result m = Capture(g_target, "auto", 1000, PumpAndPresent); Print(m, ",\"selftest\":\"minimized\"");
    if (!(m.method == "printwindow" && m.fallback == "minimized")) { verdict += "; fail: minimised window did not fall back"; code = 3; }
  }
  std::printf("{\"selftest\":\"%s\"}\n", Esc(verdict).c_str());
  if (child.hProcess) { TerminateProcess(child.hProcess, 0); WaitForSingleObject(child.hProcess, 3000); CloseHandle(child.hProcess); CloseHandle(child.hThread); }
  DestroyWindow(cover); g_rtv = nullptr; g_swap = nullptr; DestroyWindow(g_target);
  return code;
}

// --still-window x y w h: a layered window (its picture exists even past the edge of the screen, where GDI painting is
// clipped away) drawn once in a solid colour, kept for at most 20 s; the self-test ends it earlier.
static int StillWindow(int x, int y, int w, int h) {
  WNDCLASSEXW sc{ sizeof sc }; sc.lpfnWndProc = DefWindowProcW; sc.hInstance = GetModuleHandleW(nullptr); sc.lpszClassName = L"MeguLitWgcShotStill"; RegisterClassExW(&sc);
  HWND still = CreateWindowExW(WS_EX_LAYERED | WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW, sc.lpszClassName, L"MeguLit WGC still", WS_POPUP, x, y, w, h, nullptr, nullptr, sc.hInstance, nullptr);
  if (!still) return 1;
  PaintLayered(still, x, y, w, h, 0xFF1E3CC8); // r30 g60 b200
  ShowWindow(still, SW_SHOWNOACTIVATE);
  const ULONGLONG end = GetTickCount64() + 20000;
  while (GetTickCount64() < end) { PumpOnly(); MsgWaitForMultipleObjects(0, nullptr, FALSE, 100, QS_ALLINPUT); }
  return 0;
}

int wmain(int argc, wchar_t **argv) {
  SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
  winrt::init_apartment(winrt::apartment_type::multi_threaded);
  HWND w = nullptr; DWORD pid = 0; std::wstring out; std::string method = "auto"; DWORD timeout = 3000; bool borderless = false, self = false, onscreen = false, serve = false;
  for (int i = 1; i < argc; ++i) {
    std::wstring a = argv[i]; auto next = [&]() -> std::wstring { return i + 1 < argc ? argv[++i] : L""; };
    if (a == L"--hwnd") w = HWND(uintptr_t(wcstoull(next().c_str(), nullptr, 0)));
    else if (a == L"--pid") pid = DWORD(wcstoul(next().c_str(), nullptr, 10));
    else if (a == L"--out") out = next();
    else if (a == L"--method") method = Utf8(next());
    else if (a == L"--timeout-ms") timeout = DWORD(wcstoul(next().c_str(), nullptr, 10));
    else if (a == L"--stages") StagesStart(next());
    else if (a == L"--selftest") self = true;
    else if (a == L"--session") serve = true;
    else if (a == L"--onscreen") onscreen = true;
    else if (a == L"--borderless") borderless = true;
    else if (a == L"--still-window" && i + 4 < argc) { const int x = _wtoi(argv[i + 1]), y = _wtoi(argv[i + 2]), sw = _wtoi(argv[i + 3]), sh = _wtoi(argv[i + 4]); return StillWindow(x, y, sw, sh); }
    else if (a == L"--version") { std::printf("%s\n", Marker); return 0; }
    else { std::fprintf(stderr, "unknown argument\n"); return 2; }
  }
  if (self) return SelfTest(onscreen);
  if (serve) return w && pid ? Serve(w, pid, timeout, borderless) : 2;
  if (!w && pid) w = WindowOf(pid);
  if (!w || out.empty() || (method != "auto" && method != "wgc" && method != "print")) { std::fprintf(stderr, "usage: MeguLitWgcShot.exe (--hwnd n | --pid n) --out file.png [--method auto|wgc|print]\n"); if (!w && pid) { Result r; r.error = "no visible window for the pid"; Print(r); return 1; } return 2; }
  Result r = Capture(w, method, timeout, nullptr, borderless);
  if (r.ok) { std::string err; if (!SavePng(r.pic, out, err)) { r.ok = false; r.error = err; } Stage("saved"); }
  char hw[64]; std::snprintf(hw, sizeof hw, ",\"hwnd\":%llu", (unsigned long long)uintptr_t(w));
  Print(r, hw);
  Stage("done");
  return r.ok ? 0 : 1;
}
