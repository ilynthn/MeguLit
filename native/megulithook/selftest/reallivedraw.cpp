// SPDX-License-Identifier: GPL-3.0-or-later
/* engine-draw RealLive (RealliveDrawSig.h, RealliveDraw.h), 32-bit, no game:
   1. the signature on the fixture windows of RealLive 1.3.5.4 (智代アフター) and 1.4.8.8 (鬼畜眼鏡): the same routine, hook
      offset, call sites and caller kinds as tools/engine-sigs/reallive-draw.cjs (reallivedraw-snippets.h is generated from
      the same JSON); near misses match nothing;
   2. the hide gate on the stack the hook sees: per srcHide mask, which callers' characters are swapped for U+3000, what is
      never touched (the page drawn again and its name, which also draw the backlog page; another caller; a blank, a
      control code; a return address that is no caller), a #role line naming a caller;
   3. the hit report: it names the upstream text stream of the hidden character (routine : return address - image base :
      LunaHook's split: the hook's esp + 0Ch, live 1.3.5.4), once, again for another stream, else at most once a second;
   4. the control file's #cfg line: roles=1, srcHide=0..15, #role lines; anything else refused.
   5. a build nobody measured (RealliveBodySig.h, RealliveBody.h): the window's fields on both builds' windows, and what a window at
      those fields gives: each character's place on the screen, pages, readings, the name, the backlog, a hidden or closed window.
   Exit code = failures. */
#include <windows.h>
#include <cstdio>
#include <cstdarg>
#include <string>
#include <vector>
static std::vector<std::string> Logs;
static bool host_connected = true;
namespace Msg { void Log(const char *f, ...) { char b[700]; va_list a; va_start(a, f); vsnprintf(b, sizeof b, f, a); va_end(a); Logs.push_back(b); } }
#include "../RealliveDraw.h"
#include "reallivedraw-snippets.h"
#include "reallivebody-snippets.h"

static int Failures = 0, Checks = 0;
static void Check(bool ok, const std::string &what) { Checks++; if (!ok) { printf("FAIL %s\n", what.c_str()); Failures++; } }

struct Game { std::vector<std::vector<unsigned char>> bytes; std::vector<RealliveDrawSig::Seg> segs; };
template <class G> static Game Load(const G &g) {
  Game out; out.bytes.resize(g.n);
  for (int i = 0; i < g.n; i++) {
    const char *h = g.w[i].hex; size_t n = strlen(h) / 2; out.bytes[i].resize(n);
    for (size_t k = 0; k < n; k++) out.bytes[i][k] = (unsigned char)(RealliveDrawSig::Hex(h[2 * k]) * 16 + RealliveDrawSig::Hex(h[2 * k + 1]));
  }
  for (int i = 0; i < g.n; i++) out.segs.push_back({g.w[i].va, out.bytes[i].data(), out.bytes[i].size()});
  return out;
}
static unsigned SiteOfKind(const RealliveGame &g, int kind, int nth = 0) { for (int i = 0; i < g.ns; i++) if (g.sites[i].kind == kind && !nth--) return g.sites[i].va; return 0; }

/* the stack at the hook: esp+10h the caller's return address, +14h dst, +24h ch, +28h x, +2Ch y */
alignas(4) static unsigned char Stack[2][0x40];
static unsigned Draw(unsigned ret, unsigned ch, int frame = 0) {
  unsigned char *esp = Stack[frame]; memset(esp, 0, sizeof Stack[frame]);
  *(DWORD *)(esp + RealliveDrawSig::RetAtHook) = ret; *(DWORD *)(esp + RealliveDrawSig::DstAtHook) = 0x7448040;
  *(unsigned *)(esp + RealliveDrawSig::ChAtHook) = ch; *(long *)(esp + RealliveDrawSig::XAtHook) = 49; *(long *)(esp + RealliveDrawSig::YAtHook) = 0;
  RealliveDraw::HandleUnsafe(esp);
  return *(unsigned *)(esp + RealliveDrawSig::ChAtHook);
}
/* a game that runs: its text surfaces, its character routine on them, its thread taking messages, the observer's own thread beside it and
   the control file MeguLit writes. A character is a square of its size */
namespace Live {
  enum { TextW = 683, TextH = 92, NameW = 151, NameH = 28 };
  static std::vector<DWORD> Text(TextW * TextH), Name(NameW * NameH); static int Repaints = 0;
  static void Square(DWORD *s, int w, int h, int x, int y, int size) { for (int r = y; r < y + size && r < h; r++) for (int c = x; c < x + size && c < w; c++) s[r * w + c] = 0xffffffff; }
  static void __cdecl Paint(DWORD dst, DWORD, DWORD w, DWORD h, DWORD ch, DWORD x, DWORD y, DWORD, DWORD, DWORD, DWORD, DWORD) { if (ch != 0x8140) Square((DWORD *)(uintptr_t)dst, (int)w, (int)h, (int)x, (int)y, 20); }
  static void __cdecl Repaint(int, int, int, int) { Repaints++; }
  static int Ink(const std::vector<DWORD> &s) { int n = 0; for (DWORD p : s) n += p != 0; return n; }
  static std::wstring File;
  static void Hide(int mask) {
    if (File.empty()) {
      wchar_t t[MAX_PATH]; GetTempPathW(MAX_PATH, t); std::wstring d = std::wstring(t) + L"megulit-reallive-live"; CreateDirectoryW(d.c_str(), nullptr); SetEnvironmentVariableW(L"TMP", d.c_str());
      d += L"\\MeguLit"; CreateDirectoryW(d.c_str(), nullptr); d += L"\\draw"; CreateDirectoryW(d.c_str(), nullptr); File = d + L"\\" + std::to_wstring(GetCurrentProcessId()) + L".txt";
    }
    const std::string s = mask ? "#cfg roles=0 srcHide=" + std::to_string(mask) + " body=1\n" : "#cfg roles=0 srcHide=0\n"; DWORD n = 0;
    const HANDLE f = CreateFileW(File.c_str(), GENERIC_WRITE, FILE_SHARE_READ, nullptr, CREATE_ALWAYS, 0, nullptr); WriteFile(f, s.data(), (DWORD)s.size(), &n, nullptr); CloseHandle(f);
  }
  static void Run(int ms) { const DWORD t = GetTickCount(); MSG m; while (GetTickCount() - t < (DWORD)ms) { while (PeekMessageW(&m, nullptr, 0, 0, PM_REMOVE)) DispatchMessageW(&m); Sleep(5); } }
}
static int Hits() { int n = 0; for (auto &l : Logs) n += l.rfind("MeguLit_SRCHIDE hit ", 0) == 0; return n; }

static void BodyTest() {
  using namespace RealliveDrawSig; namespace S = RealliveBodySig;
  auto saw = [](const std::string &s) { for (const auto &l : Logs) if (l.find(s) != std::string::npos) return true; return false; };
  for (const RealliveBodyGame &g : RealliveBodyGames) {
    const std::string n = g.name; Game w = Load(g);
    const Result d = Find(w.segs.data(), (int)w.segs.size()); S::Result r = S::Find(w.segs.data(), (int)w.segs.size(), d);
    Check(d.ok && r.ok && r.name, n + ": the text window is found (" + r.why + ")");
    Check(r.winX == g.winX && r.penX == g.penX && r.width == g.width && r.height == g.height && r.hidden == g.hidden && r.hiddenByte == g.hiddenByte && r.repaint == g.repaint, n + ": its fields");
    Check(r.nameX == g.nameX && r.nameWinX == g.nameWinX && r.marginX == g.marginX && r.marginY == g.marginY && r.cfg == g.cfg, n + ": the name window's place");
    for (int part = 0; part < 4; part++) { // one byte off in each part: no window, and the build stays undrawn upon
      Game m = Load(g); static const char *const p[] = {S::COMPOSE, S::VISIBLE, S::ADVANCE, S::REPAINT}; const unsigned char *at = nullptr;
      S::Count(m.segs.data(), (int)m.segs.size(), p[part], &at); if (at) *const_cast<unsigned char *>(at) ^= 1;
      Check(at && !S::Find(m.segs.data(), (int)m.segs.size(), d).ok, n + ": a build with another window is left alone");
    }
    // a window like the engine's: 800 x 600, the text surface 683 x 92 at 64,484
    alignas(4) static unsigned char win[0x4000], state[0x100], cfg[S::CfgSpan], other[0x4000]; memset(win, 0, sizeof win); memset(state, 0, sizeof state); memset(cfg, 0, sizeof cfg); memset(other, 0, sizeof other);
    static int width, height, hidden; static unsigned char hiddenByte; width = 800; height = 600; hidden = 0; hiddenByte = 0;
    auto put = [](unsigned char *b, unsigned at, int v) { *(int *)(b + at) = v; };
    r.width = (DWORD)(uintptr_t)&width; r.height = (DWORD)(uintptr_t)&height; r.hidden = (DWORD)(uintptr_t)&hidden; r.hiddenByte = (DWORD)(uintptr_t)&hiddenByte; r.cfg = (DWORD)(uintptr_t)cfg;
    put(win, S::Surface, 0x7000000); put(win, S::TextW, 683); put(win, S::TextH, 92); put(win, S::TextX, 24); put(win, S::TextY, 34); put(win, r.winX, 40); put(win, r.winX + 4, 450);
    put(win, r.penX, 25); put(win, r.penX + 4, 29); put(win, S::Open, 1); win[S::Opacity] = 255; put(state, S::GlyphSize, 24);
    put(win, S::NameSurface, 0x7100000); put(win, 0x20, 151); put(win, 0x24, 28); put(win, r.nameX, 4); put(win, r.nameX + 4, 2); put(win, r.nameWinX, 10); put(win, r.nameWinX + 4, 440);
    unsigned char *entry = cfg + 0x354 * 2; put(entry, S::NameSize, 24); put(entry, S::NameGap, 1); put(entry, S::NameX, 6); put(entry, S::NameY, 6);
    static unsigned char ink[4] = {0xff, 0xe0, 0x10, 0xff}, gray[4] = {0x80, 0x80, 0x80, 0xff};
    int site[6]; for (int k = 0; k < 6; k++) { site[k] = 0; for (int i = 0; i < d.nSites; i++) if (d.siteKind[i] == k) { site[k] = (int)d.site[i]; break; } }
    RealliveDraw::Sig = d; RealliveDraw::Window = r; RealliveDraw::Body.sig = &RealliveDraw::Window; RealliveDraw::Placing = 0; RealliveDraw::NRoles = 0; RealliveDraw::HideMask = 3;
    auto &body = RealliveDraw::Body; body.message = 0; body.configure(3); RealliveDraw::Bodying = 1;
    alignas(4) static unsigned char frame[0x200]; DWORD face = 0x7000000, plateFace = 0x7100000;
    auto draw = [&](int kind, int x, int y, unsigned ch, unsigned char *color = ink, unsigned char *owner = win) {
      unsigned char *esp = frame + 0x40; memset(frame, 0, sizeof frame); const bool plate = kind == K_NAME || kind == K_PGNAME;
      *(DWORD *)(esp + RetAtHook) = site[kind] + 5; *(DWORD *)(esp + DstAtHook) = plate ? plateFace : face; *(int *)(esp + WidthAtHook) = plate ? 151 : 683; *(int *)(esp + HeightAtHook) = plate ? 28 : 92;
      *(DWORD *)(esp + ChAtHook) = ch; *(int *)(esp + XAtHook) = x; *(int *)(esp + YAtHook) = y; *(DWORD *)(esp + InkAtHook) = (DWORD)(uintptr_t)color;
      *(DWORD *)(esp - 32) = (DWORD)(uintptr_t)owner; *(DWORD *)(esp - 20) = (DWORD)(uintptr_t)state; if (plate) *(DWORD *)(esp + 0x54) = (DWORD)(uintptr_t)entry;
      RealliveDraw::HandleUnsafe(esp); return *(DWORD *)(esp + ChAtHook);
    };
    auto rest = [&](int ms) { body.tick -= ms; body.nameTick -= ms; body.flush(GetTickCount()); };
    const std::string at = "canvas=800,600 size=24 color=ffffe010 pen=";
    Logs.clear();
    Check(draw(K_NAME, 6, 6, 0x92a9) == 0x8140 && draw(K_TYPE, 0, 29, 0x8abf) == 0x8140 && draw(K_TYPE, 25, 29, 0x8e9a) == 0x8140 && draw(K_STRING, 2, 17, 0x82a9) == 0x8140 && draw(K_STRING, 26, 17, 0x82f1) == 0x8140, n + ": name, line and reading are left undrawn");
    body.flush(body.tick + 1); Check(saw("engine=reallive typing=1 at=0 " + at + "64,513,25;89,513,25 text=漢字"), n + ": a line being typed is said at the window's place");
    Check(draw(K_TYPE, 50, 29, 0x82f0) == 0x8140 && draw(K_TYPE, 75, 29, 0x21) == 0x8140, n + ": it goes on");
    rest(60);
    Check(saw("ToMe_DRAWRUN engine=reallive ruby=1 at=0 n=2 text=かん") && saw("ToMe_DRAWRUN engine=reallive body=1 at=0 " + at + "64,513,25;89,513,25;114,513,25;139,513,12 text=漢字を!"), n + ": the whole line, its reading first");
    { char want[160]; sprintf_s(want, "ev=text role=name id=name x=%d y=%d size=25 canvas=800x600 hidden=1 text=朝", 10 + 4 + 6 + r.marginX + 6, 440 + 2 + 6 + r.marginY + 6); Check(saw(want), n + ": the name at its window's place"); }
    Logs.clear(); rest(500); draw(K_TYPE, 0, 58, 0x82a0); rest(60);
    Check(saw("body=2 at=0 " + at + "64,542,25 text=あ") && !saw("cleared="), n + ": text after a click wait is another message of the page");
    Logs.clear(); draw(K_TYPE, 0, 0, 0x82a2); rest(60);
    Check(saw("engine=reallive cleared=2") && saw("body=3 at=0 " + at + "64,484,25 text=い"), n + ": the pen goes back: a new page");
    Logs.clear();
    Check(draw(K_PAGE, 0, 0, 0x82a2, gray) == 0x82a2 && saw("ToMe_ENGINE_LOG engine=reallive ev=open"), n + ": the backlog stays the game's own");
    Check(draw(K_PAGE, 0, 0, 0x82a2) == 0x8140 && saw("ToMe_ENGINE_LOG engine=reallive ev=close"), n + ": the page back after it is ours again");
    Logs.clear(); hidden = 1; rest(0); Check(saw("ToMe_DIALOG engine=reallive visible=0"), n + ": the player hides the window");
    hidden = 0; rest(0); Check(saw("ToMe_DIALOG engine=reallive visible=1"), n + ": and shows it");
    Logs.clear(); put(win, S::NameSurface, 0); rest(20); Check(saw("ev=gone id=name"), n + ": the name window is gone");
    Logs.clear(); put(win, S::Open, 0); rest(0); Check(saw("cleared=3") && !saw("visible="), n + ": a closed window ends its page");
    put(win, S::Open, 1);
    Check(draw(K_TYPE, 0, 0, 0x82a2, ink, other) == 0x82a2 && draw(K_NONE, 0, 0, 0x82a2) == 0x82a2, n + ": a surface of another object and the other callers are the game's");
    draw(K_TYPE, 0, 29, 0x82a2); draw(K_TYPE, 25, 29, 0x82a4); draw(K_TYPE, 50, 29, 0x82a6);
    Check(draw(K_STRING, 400, 17, 0x82a9) == 0x82a9 && draw(K_STRING, 22, 17, 0x82a9) == 0x8140, n + ": a small string over no character of the row stays the game's");
    Logs.clear(); rest(60); Check(saw(" ruby=") && saw(" n=1 text=か"), n + ": a reading narrower than its character is said all the same");
    put(win, S::Surface, 0x7000100); // the engine made the surface again after its backlog
    Logs.clear(); body.configure(0); put(win, S::Surface, 0x7000000);
    static int painted; static std::vector<DWORD> again; again.clear(); struct Routine { static void __cdecl Draw(DWORD dst, DWORD, DWORD, DWORD, DWORD ch, DWORD x, DWORD, DWORD, DWORD, DWORD, DWORD, DWORD) { again.insert(again.end(), {dst, ch, x}); }
      static void __cdecl Repaint(int l, int t, int right, int b) { painted = l == 0 && t == 0 && right == 800 && b == 600 ? (int)again.size() : -1; } };
    painted = 0; RealliveDraw::Window.repaint = (DWORD)(uintptr_t)&Routine::Repaint;
    RealliveDraw::Sig.draw = (DWORD)(uintptr_t)&Routine::Draw; RealliveDraw::DrawOwed(); RealliveDraw::Sig = d;
    Check(again.size() == 12 && again[0] == 0x7000100 && again[1] == 0x82a2 && again[2] == 0 && again[4] == 0x82a4 && again[10] == 0x82a9 && again[11] == 22, n + ": the game's own routine draws the page it has on the screen again");
    Check(painted == 12, n + ": and the engine is told to put it on the screen");
    RealliveDraw::DrawOwed(); Check(again.size() == 12, n + ": once");
    Check(saw("restored=") && draw(K_TYPE, 25, 0, 0x82a2) == 0x82a2, n + ": the user turns hiding off: the game draws");
    // Alt+H twice on one line. The first gives it back to the game; with the second it is the reader's again at once, not from the next line on
    face = (DWORD)(uintptr_t)Live::Text.data(); plateFace = (DWORD)(uintptr_t)Live::Name.data(); put(win, S::Surface, (int)face); put(win, S::NameSurface, (int)plateFace);
    RealliveDraw::Window.repaint = (DWORD)(uintptr_t)&Live::Repaint; RealliveDraw::Sig.draw = (DWORD)(uintptr_t)&Live::Paint; RealliveDraw::Installed = 1;
    auto type = [&](int kind, int x, int y, unsigned ch, unsigned char *color = ink) { const DWORD left = draw(kind, x, y, ch, color); const bool plate = kind == K_NAME || kind == K_PGNAME; Live::Paint(plate ? plateFace : face, 0, plate ? 151 : 683, plate ? 28 : 92, left, x, y, 0, 0, 0, 0, 0); };
    auto page = [&] { std::fill(Live::Text.begin(), Live::Text.end(), 0); }; // the engine makes a new surface for every page
    auto text = [&] { return Live::Ink(Live::Text); }; auto plate = [&] { return Live::Ink(Live::Name); };
    body.newPage(); page(); std::fill(Live::Name.begin(), Live::Name.end(), 0); Live::Hide(3); const HANDLE stop = CreateEventW(nullptr, TRUE, FALSE, nullptr), watch = CreateThread(nullptr, 0, RealliveDraw::Watch, stop, 0, nullptr); Live::Run(300);
    type(K_NAME, 6, 6, 0x92a9); type(K_TYPE, 0, 29, 0x8abf); type(K_STRING, 2, 17, 0x82a9); type(K_TYPE, 25, 29, 0x8e9a); Live::Run(500); type(K_TYPE, 0, 58, 0x82a0); Live::Run(200);
    Check(!text() && !plate(), n + ": two messages of one page and the name are the reader's");
    Logs.clear(); Live::Hide(0); Live::Run(600); const int whole = text();
    Check(whole && plate() && saw("restored="), n + ": Alt+H: the game's text is back");
    Logs.clear(); Live::Repaints = 0; Live::Hide(3); Live::Run(600);
    Check(!text() && !plate() && Live::Repaints, n + ": Alt+H again: nothing of the game's line is left on the screen");
    Check(saw("64,513,25;89,513,25 text=漢字") && saw(" n=1 text=か") && saw("64,542,25 text=あ") && saw("role=name id=name"), n + ": and the reader has the whole page and the name, without a new line");
    Live::Hide(0); Live::Run(600); Check(text() == whole && plate(), n + ": and the game's text comes back whole once more");
    page(); type(K_TYPE, 0, 0, 0x82a2); Live::Run(100); Check(text() == 400, n + ": the next line, typed by the game");
    Logs.clear(); Live::Hide(3); Live::Run(600); Check(!text() && saw("64,484,25 text=い") && !saw("漢字"), n + ": is the reader's as soon as the hide is on, and only that line");
    Live::Hide(0); Live::Run(600); page(); type(K_PAGE, 0, 0, 0x82a4, gray); const int log = text(); Logs.clear(); Live::Hide(3); Live::Run(600);
    Check(log && text() == log && !saw("body="), n + ": on in the backlog: its page stays the game's");
    page(); type(K_PAGE, 0, 0, 0x82a2); Live::Run(100); Check(!text() && saw("64,484,25 text=い"), n + ": and the line is the reader's when the backlog is left");
    // the hide goes off while the game takes no message for a while (a load, a transition): what it left undrawn is drawn once it takes one
    Logs.clear(); Live::Hide(0); Sleep(1600); Check(!text(), n + ": the game is busy: nothing of its line yet");
    Live::Run(600); Check(text() == 400, n + ": the hide went off while the game was busy: its line comes back when it takes messages again");
    // the same, and the game starts the next page before it takes one: nothing of the page before is drawn over it
    Live::Hide(3); Live::Run(600); page(); type(K_TYPE, 0, 0, 0x82a2); type(K_TYPE, 50, 29, 0x82a4); Live::Run(100); Check(!text(), n + ": a page of two lines is the reader's");
    Live::Hide(0); Sleep(1600); page(); type(K_TYPE, 0, 0, 0x82a6); Live::Run(600); Check(text() == 400, n + ": a new page while the game was busy: only its own line, the one before is not drawn on it");
    Live::Hide(0); Live::Run(600); SetEvent(stop); WaitForSingleObject(watch, INFINITE); CloseHandle(watch); CloseHandle(stop); DeleteFileW(Live::File.c_str());
    body.newPage(); body.name.clear(); RealliveDraw::Installed = 0; RealliveDraw::Sig = d; RealliveDraw::Bodying = 0;
  }
  RealliveDraw::Control c; const char *t = "#cfg roles=0 srcHide=3 body=1\n";
  Check(RealliveDraw::ParseControl(t, strlen(t), c) && c.body && c.hide == 3, "body=1 asks for it");
}

int main() {
  /* 1. signature */
  for (const RealliveGame &g : RealliveGames) {
    std::string n = g.name; Game w = Load(g);
    auto r = RealliveDrawSig::Find(w.segs.data(), (int)w.segs.size());
    Check(r.ok, n + ": matches (" + r.why + ")");
    Check(r.draw == g.draw && r.hook == g.hook && r.hook == r.draw + RealliveDrawSig::HookOffset, n + ": routine and hook");
    Check(r.nSites == g.ns, n + ": every caller");
    for (int i = 0; i < g.ns; i++) {
      unsigned s = g.sites[i].va; int k = RealliveDrawSig::SiteKind(r, s), role = RealliveDrawSig::SiteRole(r, s);
      Check(k == g.sites[i].kind, n + ": kind of a caller");
      int want = k == RealliveDrawSig::K_TYPE ? RealliveDrawSig::S_LINE : k == RealliveDrawSig::K_NAME ? RealliveDrawSig::S_NAME : RealliveDrawSig::S_NONE;
      Check(role == want, n + ": role of a caller");
      Check(RealliveDrawSig::SiteOf(r, s + 5) == s && RealliveDrawSig::SiteOf(r, s + 4) == 0, n + ": return address -> call site");
    }
    int type = 0, page = 0, string = 0, name = 0, pgname = 0;
    for (int i = 0; i < g.ns; i++) { int k = g.sites[i].kind; type += k == 1; page += k == 2; string += k == 3; name += k == 4; pgname += k == 5; }
    Check(type == 1 && page == 1 && string == 1 && name == 2 && pgname == 2, n + ": one typewriter, one page, one string, two live and two page name callers");
    /* near misses: the head one byte off; the typewriter's pen load gone */
    { Game m = Load(g); for (size_t i = 0; i < m.segs.size(); i++) if (m.segs[i].va <= g.draw && g.draw < m.segs[i].va + m.segs[i].n) m.bytes[i][g.draw - m.segs[i].va + 0x31] ^= 1;
      auto x = RealliveDrawSig::Find(m.segs.data(), (int)m.segs.size()); Check(!x.ok && !strcmp(x.why, "no character routine"), n + ": another head matches nothing"); }
    { Game m = Load(g); unsigned t = SiteOfKind(g, 1); int changed = 0;
      for (size_t i = 0; i < m.segs.size(); i++) { auto &b = m.bytes[i]; unsigned va = m.segs[i].va;
        for (size_t k = 0; k + 6 <= b.size(); k++) if (va + k + RealliveDrawSig::PenBytes >= t && va + k < t && b[k] == 0x8b && (b[k + 1] & 0xc0) == 0x80 && b[k + 2] == 0x90 && !b[k + 3]) { b[k + 2] = 0x98; changed++; } }
      auto x = RealliveDrawSig::Find(m.segs.data(), (int)m.segs.size());
      Check(changed == 1 && !x.ok && !strcmp(x.why, "no typewriter caller"), n + ": no typewriter, no hook"); }
  }

  /* 2. the hide gate (1.3.5.4) */
  const RealliveGame &g = RealliveGames[0]; Game w = Load(g);
  RealliveDraw::Sig = RealliveDrawSig::Find(w.segs.data(), (int)w.segs.size()); RealliveDraw::ImageBase = 0x400000; RealliveDraw::Prepared = 1;
  unsigned type = SiteOfKind(g, 1), page = SiteOfKind(g, 2), string = SiteOfKind(g, 3), name = SiteOfKind(g, 4), pgname = SiteOfKind(g, 5), other = SiteOfKind(g, 0);
  char want[160];
  RealliveDraw::HideMask = 0;
  Check(Draw(type + 5, 0x82a0) == 0x82a0 && Draw(name + 5, 0x92a9) == 0x92a9 && !Hits(), "mask 0: nothing is touched, nothing reported");
  RealliveDraw::HideMask = 3;
  Check(Draw(type + 5, 0x82a0) == 0x8140, "mask 3: the typewriter's character is drawn blank");
  /* the upstream stream of this character: routine : return address - image base : LunaHook's split, the hook's esp + 0Ch
     (2026-12-08 live, 1.3.5.4: upstream's dialogue stream 415b00:9a595:19fd80; esp + 10h said 19fd84 and the bridge never matched it) */
  sprintf_s(want, "MeguLit_SRCHIDE hit engine=reallive stream=415b00:9a595:%x n=1", (unsigned)(uintptr_t)(Stack[0] + 0x0c));
  Check(Hits() == 1 && Logs.back() == want, "the first hidden character of the dialogue is reported, naming its upstream text stream");
  Check(Draw(page + 5, 0x8a79) == 0x8a79 && Draw(pgname + 5, 0x92a9) == 0x92a9, "mask 3: the page drawn again and its name (they also draw the backlog page) are never touched");
  Check(Draw(name + 5, 0x92a9) == 0x8140, "mask 3: the live name window's character is blank");
  Check(Draw(type + 5, 0x82a2) == 0x8140 && Hits() == 1, "no second report for the same stream within a second, none for a name");
  Check(Draw(type + 5, 0x82a4, 1) == 0x8140 && Hits() == 2, "another stream (another esp) is reported at once");
  Check(Draw(string + 5, 0x82a0) == 0x82a0 && Draw(other + 5, 0x82a0) == 0x82a0, "a string drawn into the window and the other callers are never touched");
  Check(Draw(0x401234, 0x82a0) == 0x82a0 && Draw(type + 4, 0x82a0) == 0x82a0, "a return address that is no caller is never touched");
  Check(Draw(type + 5, 0x8140) == 0x8140 && Draw(type + 5, 0x20) == 0x20 && Draw(type + 5, 0x0a) == 0x0a, "blanks and control codes stay as they are");
  RealliveDraw::HideMask = 1;
  Check(Draw(type + 5, 0x82a0) == 0x8140 && Draw(name + 5, 0x92a9) == 0x92a9, "mask 1: the dialogue only, the game draws its name");
  RealliveDraw::HideMask = 2;
  Check(Draw(type + 5, 0x82a0) == 0x82a0 && Draw(name + 5, 0x92a9) == 0x8140, "mask 2: the name only");
  /* a #role line names a caller: the string caller as a line */
  RealliveDraw::HideMask = 1; RealliveDraw::Roles[0] = {string - 0x400000, RealliveDraw::R_LINE}; RealliveDraw::NRoles = 1;
  Check(Draw(string + 5, 0x82a0) == 0x8140, "#role <rva>=line hides a caller the structure leaves alone");
  RealliveDraw::Roles[0] = {type - 0x400000, RealliveDraw::R_SYSTEM};
  Check(Draw(type + 5, 0x82a0) == 0x82a0, "#role overrides the structure (the typewriter named system, system not in the mask)");
  RealliveDraw::NRoles = 0;


  /* 4. control file */
  RealliveDraw::Control c;
  auto parse = [&](const char *t) { return RealliveDraw::ParseControl(t, strlen(t), c); };
  Check(parse("#cfg roles=0 embed=0 zh=0 srcHide=3\r\n") && !c.roles && c.hide == 3 && c.n == 0, "srcHide=3 alone");
  Check(parse("#cfg roles=1 srcHide=15\n#role c2972=line\n#role 999ff=choice\n#role 9999999ff=line\n#role 1cea1=boss\n") && c.roles && c.hide == 15 && c.n == 2 && c.map[0].rva == 0xc2972 && c.map[0].role == RealliveDraw::R_LINE && c.map[1].role == RealliveDraw::R_CHOICE, "roles=1, #role lines (bad ones skipped)");
  Check(!parse("#cfg roles=0 srcHide=16\n") && !parse("#cfg srcHide=03\n") && !parse("#cfg srcHide=1 srcHide=2\n") && !parse("#cfg srcHide=-1\n"), "srcHide out of 0..15 or doubled: the line is refused");
  Check(!parse("#cfg roles=1 srcHide=3") && !parse("cfg roles=1\n"), "an unfinished line or no #cfg: refused");
  Check(parse("#cfg roles=10\n") && !c.roles, "roles=10 is not roles=1");

  /* The same page / pgname return addresses draw both a backlog entry
     and the restored current page. Report rows only in the former case. */
  const char *rows = "#cfg realliveLogHide=1\n#table reallive canvas=800,600 textBox=64,484,683,92,25,0,32 nameBox=4,442,151,28,25,151 ink=3234284,3235300,3235304 sites=632208,850168,851025\n";
  Check(!parse("#cfg realliveLogHide=10\n") && !parse("#cfg realliveLogHide=1 realliveLogHide=0\n"), "only a single explicit log grant");
  Check(parse("#cfg realliveLogHide=1\n#table reallive canvas=800,600\n") && !c.table, "an incomplete layout is not a grant");
  Check(parse(rows) && c.log && c.table && c.layout.matches(RealliveDraw::Sig, 0x400000), "measured surfaces, typewriter and menu callers");
  RealliveRows::Layout wrong = c.layout;
  wrong.sites[0] = page - 0x400000;
  Check(!wrong.matches(RealliveDraw::Sig, 0x400000), "an unrelated build cannot take over");
  InitializeCriticalSection(&RealliveDraw::Lock);
  RealliveDraw::Placing = 1;
  auto &state = RealliveDraw::Page;
  auto set = [&](int mask, bool log) { RealliveDraw::HideMask = mask; state.configure(&c.layout, mask, log); };
  auto draw = [&](unsigned site, int x, int y, unsigned color, unsigned ch, bool plate = false, int delta = 0) {
    using namespace RealliveDrawSig;
    unsigned char *esp = Stack[1]; memset(esp, 0, sizeof Stack[1]);
    *(DWORD *)(esp + RetAtHook) = site + 5;
    *(DWORD *)(esp + ChAtHook) = ch;
    *(int *)(esp + WidthAtHook) = (plate ? 151 : 683) + delta;
    *(int *)(esp + HeightAtHook) = plate ? 28 : 92;
    *(int *)(esp + XAtHook) = x;
    *(int *)(esp + YAtHook) = y;
    *(DWORD *)(esp + InkAtHook) = color;
    *(DWORD *)(esp + ShadowAtHook) = 0x715de8;
    RealliveDraw::HandleUnsafe(esp);
    return *(DWORD *)(esp + ChAtHook);
  };
  auto saw = [](const char *s) { for (const auto &l : Logs) if (l.find(s) != std::string::npos) return true; return false; };
  constexpr unsigned adv = 0x7159ec, log = 0x715de4, a = 0x82a0, i = 0x82a2, blank = 0x8140;
  set(0,true); Logs.clear();
  Check(draw(name,49,0,adv,a,true)==a && draw(type,0,0,adv,i)==i, "log alone keeps the current plate and line");
  Check(draw(page,0,0,log,a)==blank && draw(page,25,32,log,i)==blank && draw(pgname,49,0,log,i,true)==blank, "the original backlog is blank at source");
  state.flush(GetTickCount()+50);
  Check(saw("engine=reallive ev=open") && saw("role=log id=rl0 x=64 y=484 size=25 canvas=800x600 hidden=1 text=あ") &&
        saw("role=log id=rl1 x=89 y=516 size=25 canvas=800x600 hidden=1 text=い") && saw("role=log id=rl2 x=53 y=442"), "indent, row break and historical name");
  Logs.clear();
  draw(page,0,0,log,i); state.publish();
  Check(saw("ev=gone id=rl1") && saw("ev=gone id=rl2") && !saw("ev=close"), "page turn removes stale lines only");
  Check(draw(page,0,0,adv,i)==i && draw(pgname,49,0,adv,a,true)==a, "the restore is not another history line");
  state.publish();
  Check(saw("ev=close") && saw("ev=gone id=rl0") && Hits()==0, "history never selects a dialogue stream");
  set(2,false); Logs.clear();
  Check(draw(name,49,0,adv,a,true)==blank && draw(type,0,0,adv,i)==i && saw("role=name id=rl0 x=53 y=442"), "publish a plate independently");
  Check(draw(page,0,0,log,a)==a && draw(pgname,49,0,log,a,true)==a, "name grant never hides backlog");
  Check(draw(page,0,0,adv,i)==i && draw(pgname,49,0,adv,a,true)==blank, "only the plate is hidden on return");
  state.publish();
  draw(type,0,0,adv,a); Check(saw("ev=gone id=rl0"), "narration clears the previous plate");
  set(1,true);
  Check(draw(type,0,0,adv,i)==blank && draw(page,0,0,log,a)==blank && draw(page,0,0,adv,i)==blank, "already hidden live line stays hidden on restore");
  Check(draw(page,0,0,adv,a)==a && draw(page,0,0,log-4,i)==i && draw(page,0,0,log,i,false,1)==i, "new page, foreign ink and wrong surface stay visible");
  draw(0x4cf8f8,0,0,adv,a); Check(saw("ToMe_DIALOG engine=reallive visible=0"), "save preview removes dialogue");
  state.configure(nullptr,0,false);
  Check(!state.active && !state.open && state.sent.empty() && saw("ToMe_DIALOG engine=reallive visible=1"), "revoke drops state and restores visibility");
  BodyTest();
  DeleteCriticalSection(&RealliveDraw::Lock);

  printf("reallive draw: %d checks, %d failure(s)\n", Checks, Failures);
  return Failures;
}
