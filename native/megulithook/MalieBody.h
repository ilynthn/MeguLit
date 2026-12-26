// SPDX-License-Identifier: GPL-3.0-or-later
// Malie, x86 (Direct3D 9): the message window's text left undrawn, and where each of its characters goes (draw.engineBody,
// docs/engine-malie-embed.md). A page of dialogue is one laid out text in a scene node; the message window (a word balloon too)
// says which characters of it are on show, one click after another. Only nodes it said that of are taken: names, options, the
// backlog and every other text are nodes of the same class nobody says it of, and stay the game's.
//   - a stretch between two clicks is one message; the page keeps its messages until its text changes;
//   - hidden = the draw gets a copy of its place with alpha 0, for that one call; nothing in the game is changed, and without this
//     hook (MeguLit gone, the bridge gone) the next frame shows the text again;
//   - a page with something the reader cannot draw (a picture among the characters) stays the game's as a whole;
//   - the characters' places go through the device's own view, projection and viewport, and are said once they stand still.
#pragma once
#include <windows.h>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <string>
#include <vector>
#include "MalieBodySig.h"
#include "EngineBodyControl.h"
#include "EngineBodyRows.h"
#include "BodyStream.h"
namespace MalieBody {
struct Item { std::uint16_t code, index; int cell[4], picture[4]; unsigned char color[4]; std::uint16_t face, size; std::uint16_t reading, row; float scale; };
static_assert(sizeof(Item) == 0x34, "Malie character");
struct Part { size_t from, to; unsigned serial; bool told; };
struct Node { std::uintptr_t self; std::vector<Item> items; std::vector<Part> parts; bool whole, said; int missed; unsigned until; float place[16]; }; // until = the last message said
struct View { float world[16]; float alpha; int x, y, w, h; };
static MalieBodySig::Hit Sig; static bool Found = false, Watching = false;
static volatile LONG Hide = 0, Fresh = 0;
static std::vector<Node> Nodes; static unsigned Serial = 0; // the game's drawing thread only
static unsigned char Clear[8][0x50]; static unsigned NextClear = 0;

template <class T> static T At(std::uintptr_t p, int off) { return *(const T *)(p + off); }
static void Times(float *out, const float *a, const float *b) {
  float r[16];
  for (int i = 0; i < 4; i++) for (int k = 0; k < 4; k++) { r[i * 4 + k] = 0; for (int j = 0; j < 4; j++) r[i * 4 + k] += a[i * 4 + j] * b[j * 4 + k]; }
  std::memcpy(out, r, sizeof r);
}
// text space -> the game's canvas: the node's offset and place, then what the device draws with
static bool Look(std::uintptr_t node, std::uintptr_t place, View *v) {
  __try {
    const std::uintptr_t text = At<std::uintptr_t>(node, 0x1c), device = *(const std::uintptr_t *)Sig.device; if (!text || !device) return false;
    float shift[16] = {1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, At<float>(text, 0x90), At<float>(text, 0x94), At<float>(text, 0x98), 1}, m[16];
    const std::uintptr_t table = At<std::uintptr_t>(device, 0); DWORD port[6];
    typedef HRESULT(__stdcall * GetTransform)(std::uintptr_t, DWORD, float *); typedef HRESULT(__stdcall * GetViewport)(std::uintptr_t, DWORD *);
    Times(v->world, shift, (const float *)place);
    for (DWORD kind = 2; kind <= 3; kind++) { if (FAILED(At<GetTransform>(table, 0xb4)(device, kind, m))) return false; Times(v->world, v->world, m); }
    if (FAILED(At<GetViewport>(table, 0xc0)(device, port))) return false;
    v->alpha = At<float>(place, 0x40); v->x = (int)port[0]; v->y = (int)port[1]; v->w = (int)port[2]; v->h = (int)port[3];
    return v->w >= 320 && v->w <= 8192 && v->h >= 240 && v->h <= 8192;
  } __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
}
static bool Point(const View &v, float x, float y, float *px, float *py) {
  const float *m = v.world, w = x * m[3] + y * m[7] + m[15]; if (!(w > 0.0001f)) return false;
  *px = v.x + ((x * m[0] + y * m[4] + m[12]) / w + 1) * v.w / 2; *py = v.y + (1 - (x * m[1] + y * m[5] + m[13]) / w) * v.h / 2;
  return std::fabs(*px) < 20000 && std::fabs(*py) < 20000;
}
// the characters on show: `to` of them
static bool Items(std::uintptr_t node, std::vector<Item> *to, int *from) {
  static Item copy[4000]; int n = 0;
  __try {
    const std::uintptr_t text = At<std::uintptr_t>(node, 0x1c); if (!text) return false;
    const Item *all = At<const Item *>(text, 0x84); *from = At<int>(text, 0xa4);
    n = At<int>(text, At<float>(text, 0xa0) > 0 ? 0xa8 : 0xa4); // the stretch from..to has not begun to appear: a page just laid out says all of it
    if (n > At<int>(text, 0x88)) n = At<int>(text, 0x88);
    if (!all || n <= 0 || n > 4000) return false;
    std::memcpy(copy, all, n * sizeof *copy);
  } __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
  to->assign(copy, copy + n); return true;
}
static bool Readable(const Item &i) { return !i.code || (i.code >= 0x20 && !(i.code >= 0xd800 && i.code < 0xf900)); }
static bool Same(const Item &a, const Item &b) { return a.code == b.code && !std::memcmp(a.cell, b.cell, sizeof a.cell); }
static std::string Utf8(wchar_t c) { char u[8]; const int n = WideCharToMultiByte(CP_UTF8, 0, &c, 1, u, sizeof u, nullptr, nullptr); return n > 0 && c > 0x20 ? std::string(u, n) : std::string(" "); }
static void Out(const std::string &row) { Msg::Log("%s", row.c_str()); }
static void Leave() {
  for (Node &n : Nodes) if (n.said && !n.parts.empty()) { Msg::Log("ToMe_DRAWRUN engine=malie cleared=%u", n.parts.back().serial); break; }
  for (Node &n : Nodes) n.said = false;
}
static bool Say(const Node &n, const Part &p, const View &v) {
  std::vector<EngineBody::Glyph> all, base; std::vector<EngineBody::Reading> readings; EngineBody::Page page = {v.w, v.h, 0, 0xffffffff}; bool ink = false;
  for (size_t i = p.from; i < p.to; i++) {
    const Item &c = n.items[i]; float l, t, r, b; if (!c.code) continue;
    if (!Point(v, (float)c.cell[0], (float)c.cell[1], &l, &t) || !Point(v, (float)c.cell[2], (float)c.cell[3], &r, &b)) return false;
    if (r <= l || b <= t) return false;
    const bool reads = c.reading == 1; const int size = (int)std::lround(b - t);
    if (!reads && size > page.size) page.size = size;
    if (!reads && !ink) { ink = true; page.color = 0xff000000u | c.color[0] << 16 | c.color[1] << 8 | c.color[2]; }
    all.push_back({(int)std::lround(l), (int)std::lround(t), (int)std::lround(r) - (int)std::lround(l), reads, Utf8(c.code)});
  }
  EngineBody::Split(all, &base, &readings);
  if (base.empty()) return true;
  if (page.size < 8 || page.size > 200) return false;
  EngineBody::Rows("malie", p.serial, page, base, readings, Out); return true;
}
static std::wstring Words(const Node &n, const Part &p) {
  std::wstring s; for (size_t i = p.from; i < p.to; i++) if (n.items[i].code && n.items[i].reading != 1) s += (wchar_t)n.items[i].code;
  return s;
}
static Node *Of(std::uintptr_t self) { for (Node &n : Nodes) if (n.self == self) return &n; return nullptr; }
// the message window says which characters are on show
static void Range(std::uintptr_t self) {
  if (InterlockedExchange(&Fresh, 0)) Nodes.clear();
  if (!self || Of(self)) return;
  if (Nodes.size() >= 16) Nodes.erase(Nodes.begin());
  Nodes.push_back({self}); Nodes.back().whole = true;
}
static void Destroy(std::uintptr_t self) {
  for (size_t i = 0; i < Nodes.size(); i++) if (Nodes[i].self == self) { if (Nodes[i].said) Leave(); Nodes.erase(Nodes.begin() + i); return; }
}
// a draw of any laid out text. true = with alpha 0; `line` = the words of a message on show for the first time
static bool Draw(std::uintptr_t self, std::uintptr_t place, std::wstring *line) {
  if (InterlockedExchange(&Fresh, 0)) Nodes.clear();
  Node *n = Of(self); std::vector<Item> items; View v; int from = 0;
  if (!n || !Look(self, place, &v) || (int)(v.alpha * 255) <= 0 || !Items(self, &items, &from)) return false;
  n->missed = 0;
  size_t had = n->items.size(), same = 0; while (same < had && same < items.size() && Same(items[same], n->items[same])) same++;
  if (same < had) { if (n->said) Leave(); n->parts.clear(); had = 0; } // another page
  if (items.size() > had) {
    if (!had && from > 0 && (size_t)from < items.size()) { n->parts.push_back({0, (size_t)from, ++Serial, false}); had = from; }
    n->parts.push_back({had, items.size(), ++Serial, false});
  }
  n->items.swap(items);
  n->whole = true; for (const Item &i : n->items) if (!Readable(i)) n->whole = false;
  const bool still = !std::memcmp(n->place, v.world, sizeof n->place); std::memcpy(n->place, v.world, sizeof n->place);
  for (Part &p : n->parts) if (!p.told) { p.told = true; *line = Words(*n, p); }
  if (!Hide || !host_connected) { for (Node &k : Nodes) k.said = false; return false; }
  if (!n->whole) { if (n->said) Leave(); return false; }
  if (n->said && !still) Leave();
  if (!still) return true;
  if (!n->said) n->until = 0;
  for (Part &p : n->parts) if (p.serial > n->until) { if (!Say(*n, p, v)) { if (n->said) Leave(); return false; } n->said = true; n->until = p.serial; }
  return true;
}
// the end of a scene: a page that was not drawn in the last ones is not on the screen any more
static void Scene() { for (Node &n : Nodes) if (++n.missed > 4 && n.said) { Leave(); return; } }
static std::uintptr_t Unseen(std::uintptr_t place) {
  unsigned char *copy = Clear[NextClear++ % 8];
  __try { std::memcpy(copy, (const void *)place, 0x50); } __except (EXCEPTION_EXECUTE_HANDLER) { return place; }
  *(float *)(copy + 0x40) = 0; return (std::uintptr_t)copy;
}
static bool FindIn(std::uintptr_t base) {
  __try {
    const auto *dos = (const IMAGE_DOS_HEADER *)base; const auto *nt = (const IMAGE_NT_HEADERS32 *)(base + dos->e_lfanew); const auto *s = IMAGE_FIRST_SECTION(nt);
    return MalieBodySig::Find({(const unsigned char *)base, base, nt->OptionalHeader.SizeOfImage, s->VirtualAddress, s->VirtualAddress + s->Misc.VirtualSize}, &Sig);
  } __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
}
static DWORD WINAPI Watch(void *) {
  for (;; ControlWait::Pause(100)) { EngineBody::Ready("malie", Found); const LONG hide = EngineBody::Control(); if (InterlockedExchange(&Hide, hide) != hide && hide) BodyStream::Undrawn("malie", Sig.draw); }
}
static bool Hook(std::uintptr_t at, const char *name, void (*run)(hook_context *, HookParam *, TextBuffer *, uintptr_t *)) {
  HookParam hp; hp.address = at; hp.type = CODEC_UTF16 | USING_STRING | NO_CONTEXT; hp.text_fun = run; return NewHook(hp, name);
}
// a new bridge installs the hooks again and knows nothing of the page
static bool Attach(std::uintptr_t base) {
  if (!Found && !(Found = FindIn(base))) return false;
  InterlockedExchange(&Fresh, 1); EngineBody::Renew();
  if (!Hook(Sig.destroy, "MalieBodyEnd", [](hook_context *context, HookParam *, TextBuffer *, uintptr_t *) { Destroy(context->stack[1]); }) ||
      !Hook(Sig.scene, "MalieBodyScene", [](hook_context *, HookParam *, TextBuffer *, uintptr_t *) { Scene(); }) ||
      !Hook(Sig.range, "MalieBodyRange", [](hook_context *context, HookParam *, TextBuffer *, uintptr_t *) { Range(context->stack[1]); }) ||
      !Hook(Sig.draw, BodyStream::Name, [](hook_context *context, HookParam *, TextBuffer *buffer, uintptr_t *) {
        std::wstring line;
        if (Draw(context->stack[1], context->stack[2], &line)) context->stack[2] = Unseen(context->stack[2]);
        if (!line.empty()) buffer->from(line);
      })) return false;
  if (!Watching) { Watching = true; HANDLE t = CreateThread(nullptr, 0, Watch, nullptr, 0, nullptr); if (t) CloseHandle(t); }
  return true;
}
}
