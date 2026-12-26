// SPDX-License-Identifier: GPL-3.0-or-later
// YU-RIS: the hidden message comes back on the spot, and goes again (draw.yurisBody, docs/engine-yuris-embed.md).
// The engine draws a message once, into a layer of its own in ordinary memory, and only composes that layer afterwards. A character
// drawn blank is therefore missing until the next message, whatever is switched off meanwhile. Each call of the glyph blitter that
// belongs to the message is kept (its registers and arguments are plain values), and made again with the character itself when the
// game's text is wanted back: the engine's own code writes the pixels, marks the layer changed and extends the region to compose.
// The picture of the layer before that is kept too, so hiding again puts it back.
// Everything here runs on the thread the engine draws on (Pump): between two of its messages, never beside its own drawing.
// A page may hold several messages (a script that does not clear its text layer between them): the calls of the earlier ones are
// kept too, so the whole page comes back and goes again. Whether the page goes on is only known when the next message draws on the
// same layer: its first character on a place an earlier one held = the page started again, what was kept there is over; anywhere
// else = the earlier messages are still on the layer. Until then they are held, and nothing is drawn for them.
#pragma once
#include <windows.h>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <vector>
namespace YurisRedraw {
// the pixel writer behind the blitter: "mov L, [node + 34h]; mov byte [L + changed], 1", then the first three fields it loads from
// the layer object L: the pixels, the width and the height
struct Layout { int changed = -1, pixels = -1, width = -1, height = -1; bool ok() const { return pixels > 0; } };
inline Layout LayoutOf(const unsigned char *code, size_t size) {
  Layout out; int fields[3], n = 0, reg = -1; size_t at = 0;
  auto disp = [&](size_t i, unsigned mod) { if (mod == 1) return (int)(signed char)code[i]; std::int32_t wide; memcpy(&wide, code + i, 4); return (int)wide; };
  for (; at + 16 <= size && at < 0x40; at++) {
    if (code[at] != 0x8b || (code[at + 1] & 0xc0) != 0x40 || (code[at + 1] & 7) == 4 || code[at + 2] != 0x34 || code[at + 3] != 0xc6) continue;
    int r = (code[at + 1] >> 3) & 7; unsigned mod = code[at + 4] >> 6;
    if (r == 4 || (code[at + 4] & 0x3f) != r || (mod != 1 && mod != 2)) continue;
    size_t imm = at + 5 + (mod == 1 ? 1 : 4);
    if (code[imm] != 1) continue;
    out.changed = disp(at + 5, mod); reg = r; at = imm + 1; break;
  }
  if (reg < 0) return Layout();
  for (size_t end = at + 0x40; at + 6 <= size && at < end && n < 3; at++) {
    unsigned mod = code[at + 1] >> 6;
    if (code[at] != 0x8b || (code[at + 1] & 7) != (unsigned)reg || (mod != 1 && mod != 2)) continue;
    fields[n++] = disp(at + 2, mod); at += mod == 1 ? 2 : 5;
  }
  if (n < 3 || fields[2] != fields[1] + 4 || fields[0] <= fields[2] || fields[1] < 8 || fields[0] > 0x4000) return Layout();
  out.pixels = fields[0]; out.width = fields[1]; out.height = fields[2];
  return out;
}
// the engine's current font, read just before the call: "mov R, [font]", then "mov ?, [R * 4 + table]" with a table that lies just
// behind it (some builds read byte tables in between). 0 unless one address is read so
inline std::uint32_t FontOf(const unsigned char *code, size_t before) {
  std::uint32_t found = 0;
  for (size_t i = before > 0x90 ? before - 0x90 : 0; i + 13 <= before; i++) {
    if (code[i] != 0x8b || (code[i + 1] & 0xc7) != 0x05) continue;
    unsigned r = (code[i + 1] >> 3) & 7;
    std::uint32_t at, table; bool index = false; memcpy(&at, code + i + 2, 4);
    for (size_t k = i + 6; k + 7 <= before && !index; k++) {
      if (code[k] != 0x8b || (code[k + 1] & 0xc7) != 0x04 || code[k + 2] != (0x85 | r << 3)) continue;
      memcpy(&table, code + k + 3, 4); index = table > at && table - at <= 0x40;
    }
    if (!index) continue;
    if (found && found != at) return 0;
    found = at;
  }
  return found;
}

struct Call {
  unsigned char text[5], blank[5]; std::uint32_t ecx, edx, font, node, layer, stack[16]; // stack = the caller's, from its ESP at the call
  long x, y, sx, sy, ink; // the character's cell on the canvas, and its colour (YurisBody.h InkOf)
  unsigned message; bool held; // which message drew it; held = an earlier message's, its page not known to go on yet
};
struct Kept { std::uint32_t layer, pixels; int width, height; std::vector<unsigned char> copy; };
static std::uintptr_t Blitter = 0; static std::uint32_t Font = 0; static Layout Fields;
static std::vector<Call> Calls; static std::vector<Kept> Layers; static bool Shown = false; static unsigned Message = 0;
static volatile LONG Wanted = 0, Drawn = 0, Inside = 0, Thread = 0, Stale = 0; // Wanted / Drawn: 1 = the game's own characters
static HHOOK Hook = nullptr; static SRWLOCK HookLock = SRWLOCK_INIT;

inline bool Ready() { return Blitter && Fields.ok(); }
inline bool Geometry(std::uint32_t node, std::uint32_t layer, std::uint32_t *pixels, int *width, int *height) {
  std::uint32_t now = 0;
  __try {
    memcpy(&now, (const void *)(std::uintptr_t)(node + 0x34), 4);
    if (now != layer) return false;
    memcpy(pixels, (const void *)(std::uintptr_t)(layer + Fields.pixels), 4);
    memcpy(width, (const void *)(std::uintptr_t)(layer + Fields.width), 4); memcpy(height, (const void *)(std::uintptr_t)(layer + Fields.height), 4);
  } __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
  return *pixels > 0x10000 && *width > 0 && *width <= 8192 && *height > 0 && *height <= 8192;
}
inline bool Copy(void *to, const void *from, size_t bytes) {
  __try { memcpy(to, from, bytes); } __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
  return true;
}
// the layer as it was kept, and the same layer still
inline Kept *Of(const Call &c) {
  for (auto &k : Layers) {
    std::uint32_t pixels; int width, height;
    if (k.layer == c.layer) return Geometry(c.node, c.layer, &pixels, &width, &height) && pixels == k.pixels && width == k.width && height == k.height ? &k : nullptr;
  }
  return nullptr;
}
inline void Keep(const Call &c) {
  for (const auto &k : Layers) if (k.layer == c.layer) return;
  Kept k; k.layer = c.layer;
  if (Layers.size() >= 4 || !Geometry(c.node, c.layer, &k.pixels, &k.width, &k.height)) return;
  k.copy.resize((size_t)k.width * k.height * 4);
  if (Copy(k.copy.data(), (const void *)(std::uintptr_t)k.pixels, k.copy.size())) Layers.push_back(std::move(k));
}
#ifdef _M_IX86
static void Invoke(std::uintptr_t function, const std::uint32_t *stack, std::uint32_t text, std::uint32_t c, std::uint32_t d) {
  __asm {
    mov esi, stack
    mov eax, text
    mov ecx, c
    mov edx, d
    mov ebx, function
    push ecx
    push edx
    sub esp, 64
    mov edi, esp
    mov ecx, 16
    cld
    rep movsd
    mov edx, [esp + 64]
    mov ecx, [esp + 68]
    call ebx
    add esp, 72
  }
}
#else
static void Invoke(std::uintptr_t, const std::uint32_t *, std::uint32_t, std::uint32_t, std::uint32_t) {}
#endif
inline bool Draw(const Call &c, const unsigned char *text) {
  volatile std::uint32_t *font = (volatile std::uint32_t *)(std::uintptr_t)Font; bool done = false;
  __try {
    std::uint32_t was = *font; *font = c.font;
    __try { Invoke(Blitter, c.stack, (std::uint32_t)(std::uintptr_t)text, c.ecx, c.edx); done = true; } __finally { *font = was; }
  } __except (EXCEPTION_EXECUTE_HANDLER) { done = false; }
  return done;
}
inline void Drop(bool (*gone)(const Call &, std::uint32_t), std::uint32_t layer) {
  size_t n = 0;
  for (size_t i = 0; i < Calls.size(); i++) if (!gone(Calls[i], layer)) Calls[n++] = Calls[i];
  Calls.resize(n);
}
// a new message: what was kept may still stand on its layers (a page of several messages), it is held until the message draws there.
// Calls held since the message before are not on a page that went on: they go. So does everything when the layers were not drawn the
// way the switch now wants (Sync has not run since), or when the hooks were away
inline void Begin() {
  bool keep = !InterlockedExchange(&Stale, 0) && Shown == (Wanted != 0);
  if (!keep) { Calls.clear(); Layers.clear(); }
  Drop([](const Call &c, std::uint32_t) { return c.held; }, 0);
  for (auto &c : Calls) c.held = true;
  for (size_t i = 0; i < Layers.size();) { bool used = false; for (const auto &c : Calls) used |= c.layer == Layers[i].layer; if (used) i++; else Layers.erase(Layers.begin() + i); }
  Message++; Shown = Wanted != 0; InterlockedExchange(&Drawn, Shown ? 1 : 0);
}
// the message draws on a layer whose earlier calls are held: on the place of one of them, that page is over; elsewhere it goes on
inline void Page(const Call &c) {
  bool held = false, again = false;
  for (const auto &k : Calls) if (k.held && k.layer == c.layer) { held = true; again |= labs(k.x + k.sx / 2 - (c.x + c.sx / 2)) * 2 < c.sx && labs(k.y + k.sy / 2 - (c.y + c.sy / 2)) * 2 < c.sy; }
  if (!held) return;
  if (again) {
    Drop([](const Call &k, std::uint32_t layer) { return k.held && k.layer == layer; }, c.layer);
    for (size_t i = 0; i < Layers.size(); i++) if (Layers[i].layer == c.layer) { Layers.erase(Layers.begin() + i); break; }
  } else for (auto &k : Calls) if (k.held && k.layer == c.layer) k.held = false;
}
// one character of the message at the blitter's call. regs = pushad's block (edi esi ebp esp ebx edx ecx eax), stack = the caller's ESP
inline void Add(const std::uint32_t *regs, const std::uint32_t *stack, const unsigned char *text, size_t bytes, const unsigned char *blank, std::uint32_t node, long x, long y, long sx, long sy, long ink = -1) {
  if (!Ready() || !regs || bytes > 4 || Calls.size() >= 6000) return;
  Call c = {}; memcpy(c.text, text, bytes);
  if (blank) memcpy(c.blank, blank, bytes); else memcpy(c.blank, text, bytes);
  c.edx = regs[5]; c.ecx = regs[6]; c.node = node; c.x = x; c.y = y; c.sx = sx; c.sy = sy; c.ink = ink;
  if (!Copy(c.stack, stack, sizeof c.stack) || !Copy(&c.font, (const void *)(std::uintptr_t)Font, 4) || !Copy(&c.layer, (const void *)(std::uintptr_t)(node + 0x34), 4)) return;
  c.message = Message; Page(c);
  InterlockedExchange(&Thread, (LONG)GetCurrentThreadId());
  if (Shown) Keep(c); // drawn as it is: hiding it later puts this picture back
  Calls.push_back(c);
}
static void (*Hidden)(const std::vector<Call> &) = nullptr; // the message went again: its places are told anew (YurisMessage.h)
// the hooks were away: messages went by unseen, what is kept may not be on screen any more
inline void Forget() { InterlockedExchange(&Stale, 1); }
inline void Sync() {
  if (InterlockedExchange(&Stale, 0)) { Calls.clear(); Layers.clear(); }
  bool show = Wanted != 0;
  if (show == Shown) return;
  Shown = show; InterlockedExchange(&Drawn, show ? 1 : 0);
  if (Calls.empty()) return;
  if (show) for (const auto &c : Calls) { if (!c.held) Keep(c); }
  else for (auto &k : Layers) for (const auto &c : Calls) if (!c.held && c.layer == k.layer) { if (Of(c) == &k) Copy((void *)(std::uintptr_t)k.pixels, k.copy.data(), k.copy.size()); break; }
  for (const auto &c : Calls) if (!c.held && Of(c) && !Draw(c, show ? c.text : c.blank)) break;
  if (!show && Hidden) { std::vector<Call> now; for (const auto &c : Calls) if (c.message == Message) now.push_back(c); Hidden(now); } // the places of this message only
}
static LRESULT CALLBACK Pump(int code, WPARAM w, LPARAM l) {
  InterlockedIncrement(&Inside);
  if (code >= 0) Sync();
  LRESULT r = CallNextHookEx(nullptr, code, w, l);
  InterlockedDecrement(&Inside);
  return r;
}
// any thread: what the message is to look like. The drawing thread does it at its next window message
static void Unhook() { if (Hook) { UnhookWindowsHookEx(Hook); Hook = nullptr; } }
static void Want(bool show) {
  if (!Ready()) return;
  InterlockedExchange(&Wanted, show ? 1 : 0);
  DWORD thread = (DWORD)Thread;
  AcquireSRWLockExclusive(&HookLock);
  if ((Drawn != 0) == show || !thread) Unhook();
  else {
    if (!Hook) Hook = SetWindowsHookExW(WH_GETMESSAGE, Pump, nullptr, thread);
    PostThreadMessageW(thread, WM_NULL, 0, 0);
  }
  ReleaseSRWLockExclusive(&HookLock);
}
// the hooks are about to go: the message on screen is the game's again first
static void Leave(DWORD ms) {
  for (DWORD waited = 0; Ready() && Thread; waited += 10) { Want(true); if (Drawn || waited >= ms) break; Sleep(10); }
  AcquireSRWLockExclusive(&HookLock); Unhook(); ReleaseSRWLockExclusive(&HookLock);
  while (Inside) Sleep(1);
}
// this build's blitter: the target of the call the glyph loop hook sits on. [code, code + size) = the section at `va`
inline bool Find(const unsigned char *code, size_t size, std::uintptr_t va, std::uintptr_t call, int xSlot) {
  size_t at = call - va; std::int32_t rel;
  if (xSlot < 0 || xSlot + 16 > 64) return false; // the arguments end with the node, 12 bytes after the pen's X: all of them are kept
  if (at + 5 > size || code[at] != 0xe8) return false;
  memcpy(&rel, code + at + 1, 4);
  size_t blit = at + 5 + rel; Layout found;
  if (blit + 0x10 > size) return false;
  std::uint32_t font = FontOf(code, at);
  for (size_t i = blit; i + 5 <= size && i < blit + 0x700; i++) {
    if (code[i] != 0xe8) continue;
    memcpy(&rel, code + i + 1, 4); size_t to = i + 5 + rel;
    if (to + 0x90 > size) continue;
    Layout l = LayoutOf(code + to, 0x90);
    if (!l.ok()) continue;
    if (found.ok() && (l.pixels != found.pixels || l.width != found.width || l.changed != found.changed)) return false;
    found = l;
  }
  if (!font || !found.ok()) return false;
  Blitter = va + blit; Font = font; Fields = found;
  return true;
}
}
