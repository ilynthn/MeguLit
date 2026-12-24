// SPDX-License-Identifier: GPL-3.0-or-later
// AdvHD (WillPlus), a game nobody calibrated (draw.engineBody, control file "srcHide=<mask> body=1"): the message and the speaker's name
// are laid out by the game as written, their layers draw no character, and each one's place goes to the reader (AdvhdBodySig.h).
//
// Which layer is which is the script's own word: the engine asks its script for the message or the name layer and then writes a line to
// it, so the line writer's caller says what the layer is from that line on. The backlog is another class, options and every other text
// layer are written by other callers: the game draws those. While a layer of ours is drawn, its lines are told to be typing with nothing
// shown yet; the layout, the typewriter and the game's own waiting go on as they were.
#pragma once
#ifndef _WIN64
#include <windows.h>
#include <cmath>
#include <map>
#include "AdvhdBodySig.h"
#include "EngineBodyRows.h"
#include "EngineBodyControl.h"
#include "BodyAway.h"
#ifndef ADVHD_BODY_NO_HOOK
#include "MinHook.h"
#endif
namespace AdvhdBody {
using namespace AdvhdBodySig;
enum { MaxLines = 64, MaxChars = 1500, Unseen = 150 };
template <class T> static T Read(uintptr_t at) { return *(const T *)at; }
struct Line { uintptr_t at; std::vector<EngineBody::Cell> cells; struct Reading { int first, n; std::string text; }; std::vector<Reading> readings; std::wstring text; std::vector<int> index; int size; unsigned rgb; }; // index: the cell of each character
struct Offsets { unsigned lines, linesEnd, typing, shown, cells, cellsEnd, boxes, boxesEnd, pad, ink, middleX, middleY, projection, changed; };
struct Saved { uintptr_t line; int typing, shown; };
static std::string Utf8(const wchar_t *s, int n) { char out[16] = {}; const int k = WideCharToMultiByte(CP_UTF8, 0, s, n, out, sizeof out, nullptr, nullptr); return std::string(out, k > 0 ? k : 0); }
// a line's text is the std::wstring it starts with
static const wchar_t *Text(uintptr_t s, int *n) { *n = Read<int>(s + 0x14); const int cap = Read<int>(s + 0x18); return *n < 0 || *n > cap || cap > 0x10000 ? nullptr : cap >= 8 ? Read<const wchar_t *>(s + 4) : (const wchar_t *)(s + 4); }
struct Page {
  Offsets o{}; uintptr_t vtable = 0;
  int mask = 0;
  std::map<uintptr_t, int> roles;           // of the layers written last; 0: this page of it could not be read, the game draws it
  struct Shown { uintptr_t layer = 0; BodyAway::Absence gone; unsigned page = 0; bool up = false, shut = false; } body, name;
  unsigned page = 1, told = 0, message = 0; std::vector<std::wstring> had; std::string nameSaid; // had: the lines said for this page

  int wanted(uintptr_t layer) const { const auto i = roles.find(layer); return i == roles.end() || layer != (i->second == Body ? body.layer : name.layer) ? 0 : i->second & mask & (Body | Name); }
  static bool Canvas(int w, int h) { return w >= 320 && w <= 8192 && h >= 240 && h <= 8192; }
  int count(uintptr_t layer) const { const uintptr_t a = Read<DWORD>(layer + o.lines), b = Read<DWORD>(layer + o.linesEnd); return b < a || (b - a) % 4 || (b - a) / 4 > MaxLines ? -1 : (int)((b - a) / 4); }
  // a line is about to be written to this layer
  void writes(uintptr_t layer, int role) {
    if (role & (Body | Name)) { if (roles.size() > 256) roles.clear(); roles[layer] = role; } else { roles.erase(layer); return; }
    if (role == Name) { name.layer = layer; return; }
    if (layer != body.layer) { cleared(); body = Shown(); body.layer = layer; page++; }
    else if (!count(layer)) page++;
  }
  void cleared(bool restored = false) { if (told) (restored ? EngineBody::Restored : EngineBody::Cleared)("advhd", message); told = 0; had.clear(); }
  void dialog(bool visible) { if (body.shut == !visible) return; body.shut = !visible; Msg::Log("ToMe_DIALOG engine=advhd visible=%d", visible ? 1 : 0); }
  void dropName() { if (!nameSaid.empty()) Msg::Log("ToMe_ENGINE_TEXT engine=advhd ev=gone id=name"); nameSaid.clear(); }
  void configure(int now) { if (now == mask) return; if (!(now & Body)) { dialog(true); cleared(true); body.up = false; } if (!(now & Name)) { dropName(); name.up = false; } mask = now; }

  bool upright(uintptr_t layer) const { for (int at = 0x14; at <= 0x1c; at += 4) if (Read<float>(layer + at) != 0) return false; const float a = Read<float>(layer + 0x20), b = Read<float>(layer + 0x24); return a > 0 && a < 16 && b > 0 && b < 16; }
  bool sound(uintptr_t line) const { int n; if (!Text(line, &n) || n > MaxChars) return false; return Read<DWORD>(line + o.cellsEnd) - Read<DWORD>(line + o.cells) == (DWORD)n * CellBytes; }
  // -> the layer is ours to leave undrawn now: `was` undoes it
  bool hide(uintptr_t layer, std::vector<Saved> *was) const {
    const int n = Read<DWORD>(layer + 4) && upright(layer) ? count(layer) : -1; if (n <= 0) return false;
    const uintptr_t first = Read<DWORD>(layer + o.lines);
    for (int i = 0; i < n; i++) if (!sound(Read<DWORD>(first + 4 * i))) return false;
    for (int i = 0; i < n; i++) { const uintptr_t l = Read<DWORD>(first + 4 * i); was->push_back({l, Read<int>(l + o.typing), Read<int>(l + o.shown)}); *(int *)(l + o.typing) = 1; *(int *)(l + o.shown) = 0; }
    return true;
  }
  void restore(const std::vector<Saved> &was) const { for (const Saved &s : was) { *(int *)(s.line + o.typing) = s.typing; *(int *)(s.line + o.shown) = s.shown; } }

  bool toScreen(uintptr_t layer, int w, int h, float x, float y, float *sx, float *sy) const {
    const float mx = Read<float>(layer + o.middleX), my = Read<float>(layer + o.middleY);
    const float px = Read<float>(layer + 8) + mx + (x - mx) * Read<float>(layer + 0x20), py = Read<float>(layer + 0xc) + my + (y - my) * Read<float>(layer + 0x24);
    float v[4] = {px * 2 / w - 1, 1 - py * 2 / h, 0, 1};
    for (const uintptr_t m : {layer + 0x74, layer + o.projection}) { float t[4]; for (int c = 0; c < 4; c++) { t[c] = 0; for (int r = 0; r < 4; r++) t[c] += v[r] * Read<float>(m + 16 * r + 4 * c); } std::memcpy(v, t, sizeof v); }
    if (!(std::fabs(v[3]) > 1e-6f)) return false;
    *sx = (v[0] / v[3] + 1) * w / 2; *sy = (1 - v[1] / v[3]) * h / 2; return *sx > -w && *sx < 2 * w && *sy > -h && *sy < 2 * h;
  }
  bool read(uintptr_t layer, int w, int h, std::vector<Line> *out) const {
    const int count = this->count(layer); const uintptr_t first = Read<DWORD>(layer + o.lines);
    for (int k = 0; k < count; k++) {
      Line line; const uintptr_t l = line.at = Read<DWORD>(first + 4 * k); int n; const wchar_t *s = Text(l, &n);
      const uintptr_t cells = Read<DWORD>(l + o.cells), boxes = Read<DWORD>(l + o.boxes);
      if (!s || Read<DWORD>(l + o.cellsEnd) - cells != (DWORD)n * CellBytes || Read<DWORD>(l + o.boxesEnd) - boxes != (DWORD)n * 16) return false;
      line.text.assign(s, n); const float pad = (float)Read<int>(l + o.pad); int em = 0; unsigned rgb = 0; std::vector<int> &index = line.index; index.assign(n + 1, 0);
      { const float *c = (const float *)(l + o.ink); for (int i = 0; i < 3; i++) rgb = rgb << 8 | (unsigned)((c[i] < 0 ? 0 : c[i] > 1 ? 1 : c[i]) * 255 + .5f); }
      for (int i = 0; i < n; i++) {
        index[i] = (int)line.cells.size();
        const uintptr_t c = cells + CellBytes * i; if (Read<unsigned char>(c + CellSkip) || s[i] < 0x20) continue;
        if ((s[i] & 0xfc00) == 0xdc00 && i && !line.cells.empty()) { line.cells.back().text = Utf8(s + i - 1, 2); continue; }
        const float *b = (const float *)(boxes + 16 * i); float x, y, x2, y2;
        if (!toScreen(layer, w, h, b[0] + pad, b[1] + pad, &x, &y) || !toScreen(layer, w, h, b[0] + pad + b[2], b[1] + pad + Read<int>(c + CellStep), &x2, &y2)) return false;
        const int step = Read<int>(c + CellStep), font = MulDiv(Read<short>(c + CellPoints), 96, 72); // as the engine asks for the font
        const float tall = step > 0 && font * 4 >= step && font <= step * 2 ? (y2 - y) * font / step : y2 - y;
        if (s[i] >= 0x3000 && tall > em) em = (int)std::lround(tall);
        // a colour of the character's own: four bits each of red, green, blue and opacity
        if (const unsigned ink = Read<WORD>(c + CellInk)) if (line.cells.empty()) rgb = (ink >> 12) * 17 << 16 | (ink >> 8 & 15) * 17 << 8 | (ink >> 4 & 15) * 17;
        line.cells.push_back({std::lround(x), std::lround(y), std::lround(x2 - x), s[i] == L' ' ? std::string("\xe3\x80\x80") : Utf8(s + i, 1)});
      }
      index[n] = (int)line.cells.size(); line.size = em; line.rgb = rgb;
      const uintptr_t ra = Read<DWORD>(l + 0x28), rb = Read<DWORD>(l + 0x2c);
      if (rb > ra && (rb - ra) / 4 <= 200) for (uintptr_t r = ra; r < rb; r += 4) {
        const uintptr_t p = Read<DWORD>(r); const int at = Read<int>(p), len = Read<int>(p + 4); int rn; const wchar_t *rs = Text(p + 8, &rn);
        if (!rs || rn <= 0 || rn > 40 || at < 0 || len <= 0 || at + len > n) continue;
        std::string reading; for (int i = 0; i < rn; i++) reading += Utf8(rs + i, 1);
        if (index[at + len] > index[at]) line.readings.push_back({index[at], index[at + len] - index[at], reading});
      }
      out->push_back(line);
    }
    return true;
  }
  // the layer was drawn, its characters were not
  void drawn(uintptr_t layer, int role, int w, int h, DWORD now) {
    std::vector<Line> all; if (!read(layer, w, h, &all)) { roles[layer] = None; if (role == Name) dropName(); else cleared(); return; }
    if (role == Name) {
      name.gone.here(now); name.up = true;
      std::string text; const EngineBody::Cell *at = nullptr; int size = 0; for (const Line &l : all) { if (!at && !l.cells.empty()) { at = &l.cells[0]; size = l.size; } for (const auto &c : l.cells) text += c.text; }
      if (!at) { dropName(); return; }
      if (text.size() > 200) { roles[layer] = None; dropName(); return; }
      if (!size) size = (int)at->w * 2;
      char head[96]; sprintf_s(head, "x=%ld y=%ld size=%d canvas=%dx%d", at->x, at->y, size, w, h);
      const std::string row = std::string(head) + " hidden=1 text=" + text; if (row == nameSaid) return;
      nameSaid = row; Msg::Log("ToMe_ENGINE_TEXT engine=advhd ev=text role=name id=name %s", row.c_str()); return;
    }
    body.gone.here(now); body.up = true; dialog(true);
    // the page is the one said before while its lines say the same; the last one may have been written on
    auto written = [&](size_t i) { const std::wstring &now = all[i].text; return now == had[i] || (i + 1 == had.size() && !had[i].empty() && now.size() > had[i].size() && !now.compare(0, had[i].size(), had[i])); };
    { bool same = all.size() >= had.size(); for (size_t i = 0; same && i < had.size(); i++) same = written(i); if (!same) page++; }
    if (told != page) { cleared(); told = page; }
    size_t from = had.size(); int part = 0; if (from && all[from - 1].text.size() > had[from - 1].size()) part = all[--from].index[had[from].size()];
    if (from >= all.size()) return;
    // what was written since the layer was last drawn is one message
    std::vector<EngineBody::Cell> cells; std::vector<Line::Reading> readings; int size = 0; unsigned rgb = 0xffffff;
    for (size_t i = from; i < all.size(); i++, part = 0) { if (cells.empty()) rgb = all[i].rgb; for (auto r : all[i].readings) if (r.first >= part) { r.first += (int)cells.size() - part; readings.push_back(r); } cells.insert(cells.end(), all[i].cells.begin() + part, all[i].cells.end()); if (all[i].size > size) size = all[i].size; }
    had.clear(); for (const Line &l : all) had.push_back(l.text); if (cells.empty()) return;
    if (!size) size = (int)cells[0].w * 2;
    message++;
    for (const auto &r : readings) if (r.n < 100) Msg::Log("ToMe_DRAWRUN engine=advhd ruby=%u at=%d n=%d text=%s", message, r.first, r.n, r.text.c_str());
    EngineBody::Say("advhd", "body", message, cells, 0, w, h, size, rgb);
  }
  // some layer was drawn: ours, when the game goes on without it, is off the screen, however slowly the game draws (BodyAway.h)
  void alive(DWORD now) {
    name.gone.turn(now); body.gone.turn(now);
    if (name.up && name.gone.without > Unseen) { name.up = false; dropName(); }
    if (!body.up || body.gone.without <= Unseen) return;
    body.up = false; if (Read<DWORD>(body.layer) == vtable && count(body.layer) > 0) dialog(false); else cleared();
  }
};
static Page State;
#ifndef ADVHD_BODY_NO_HOOK
static Result Sig;
static volatile LONG Want = 0;
typedef void(__fastcall *Drawer)(uintptr_t, void *, void *, void *, const DWORD *, DWORD, DWORD, DWORD);
static Drawer DrawText_ = nullptr, DrawLayer = nullptr; static void *AddLine = nullptr;
static bool Begin(uintptr_t layer, const DWORD *surface, std::vector<Saved> *was, int *role) {
  __try { State.configure(Want); *role = Read<DWORD>(layer) == State.vtable ? State.wanted(layer) : 0; return *role && Page::Canvas((int)surface[6], (int)surface[7]) && State.hide(layer, was); } __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
}
static void End(uintptr_t layer, const std::vector<Saved> &was, int role, const DWORD *surface) {
  __try { State.restore(was); State.drawn(layer, role, (int)surface[6], (int)surface[7], GetTickCount()); } __except (EXCEPTION_EXECUTE_HANDLER) {}
}
static void __fastcall OnText(uintptr_t layer, void *edx, void *device, void *context, const DWORD *surface, DWORD a, DWORD b, DWORD c) {
  std::vector<Saved> was; int role = 0; const bool ours = Begin(layer, surface, &was, &role);
  DrawText_(layer, edx, device, context, surface, a, b, c);
  if (ours) End(layer, was, role, surface);
}
static void Alive() { __try { State.configure(Want); State.alive(GetTickCount()); } __except (EXCEPTION_EXECUTE_HANDLER) {} }
static void __fastcall OnLayer(uintptr_t layer, void *edx, void *device, void *context, const DWORD *surface, DWORD a, DWORD b, DWORD c) { Alive(); DrawLayer(layer, edx, device, context, surface, a, b, c); }
static void __stdcall Writes(uintptr_t layer, const DWORD *stack) {
  __try {
    int role = None;
    for (int i = 1; i < 0x100 && !role; i++) for (const Site &s : Sig.sites) if (stack[i] == s.ret) { role = s.role ? s.role : -1; break; }
    State.writes(layer, role > 0 ? role : None);
  } __except (EXCEPTION_EXECUTE_HANDLER) {}
}
static __declspec(naked) void OnAdd() {
  __asm {
    pushfd
    pushad
    lea eax, [esp + 36]
    push eax
    push esi
    call Writes
    popad
    popfd
    jmp dword ptr [AddLine]
  }
}
static bool Locate() {
  const Image m = Loaded(); if (!m.text) return false;
  if (String(m, ".?AVCTextLayer@@") && String(m, "getMessageWindowKey")) Sig = FindAll(m); else return false; // another engine: nothing to say
  if (!Sig.ok) { Msg::Log("ToMe_DRAWRUN engine=advhd body off: %s", Sig.why.c_str()); return false; }
  return true;
}
static bool LocateSeh() { __try { return Locate(); } __except (EXCEPTION_EXECUTE_HANDLER) { return false; } }
static bool Install() {
  auto f = [&](const char *n) { return Sig.f.get(n); };
  State.o = {f("lines"), f("linesEnd"), f("typing"), f("shown"), f("cells"), f("cellsEnd"), f("boxes"), f("boxesEnd"), f("pad"), f("ink"), f("middleX"), f("middleY"), f("projection"), f("changed")}; State.vtable = Sig.vtable;
  const struct { unsigned at; void *to; void **was; } hooks[] = {{Sig.add, (void *)&OnAdd, &AddLine}, {Sig.base, (void *)&OnLayer, (void **)&DrawLayer}, {Sig.draw, (void *)&OnText, (void **)&DrawText_}};
  for (const auto &h : hooks) if (MH_CreateHook((void *)(uintptr_t)h.at, h.to, h.was) != MH_OK) return false;
  for (const auto &h : hooks) if (MH_EnableHook((void *)(uintptr_t)h.at) != MH_OK) { for (const auto &u : hooks) MH_DisableHook((void *)(uintptr_t)u.at); return false; }
  return true;
}
static DWORD WINAPI Watch(void *) {
  bool installed = false;
  for (;; Sleep(250)) {
    EngineBody::Ready("advhd", true);
    const int mask = EngineBody::Mask() & (Body | Name);
    if (mask & Body && !installed) { if (!Install()) { Msg::Log("ToMe_DRAWRUN engine=advhd body off: no hook"); return 0; } installed = true; }
    Want = installed && mask & Body ? mask : 0; EngineBody::KeepText = Want ? "EmbedWillplusW" : nullptr;
  }
}
// engine detection runs again when the next MeguLit comes to the same game: the hooks and the watcher are still there, only it has to be told
static void Arm() { static volatile LONG once = 0; static bool found = false; const bool again = InterlockedExchange(&once, 1) != 0; if (!again) found = LocateSeh(); if (!found) return; EngineBody::Renew(); if (again) return; if (HANDLE t = CreateThread(nullptr, 0, Watch, nullptr, 0, nullptr)) CloseHandle(t); }
#endif
}
#else
namespace AdvhdBody { static void Arm() {} }
#endif
