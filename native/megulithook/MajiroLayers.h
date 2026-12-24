// SPDX-License-Identifier: GPL-3.0-or-later
// Majiro, x86: where on the screen a surface (「ページ」) stands. The scripts draw a message on a page of the text window, often as large as the
// screen, and a sprite puts that page somewhere else: 「Closed GAME」 draws at y=78 what stands at the bottom of the screen.
// The engine's own script functions name themselves in their error messages, the same in every build looked at (2008-2015, two compilers):
//   sprite_get_pos_x : ...   walks the list of sprites:  mov eax,[LIST]; cmp eax,ecx; mov eax,[eax+628h]
//   grp_copy : ...         fits the rectangle into both pages first (CLIP), as every other copy of the scripts does, and says at the end
//                            that the page changed (INVALIDATE): the two calls around any copy, whatever it blends on the way
//   invalidate_rect : ...    ends in  push rect; push page; call INVALIDATE; push 0   -> the sprites that show that page are composed again
// A sprite: +0 its page, +4/+8 the page's point at its corner, +0C/+10 its size, +14 the page it is put on, +18/+1C where it stands (100000
// before the first time), +3C it was moved, +4C/+54 and +50/+58 where to, +3AC it is turned or scaled, +628 the next one.
#pragma once
#include <windows.h>
#include <cstdint>
#include <cstring>
#include "MinHook.h"
namespace MajiroLayers {
struct Map { std::uintptr_t list, invalidate, clip; int alpha; };   // alpha: where a page holds the page of its alpha channel, its pixels 0Ch further
struct Copy { std::uintptr_t from, to; int dx, dy; unsigned at; };
static Copy Copies[256]; static unsigned Copying = 0;               // the last copy of a page to another one; the game's thread only
// a copy between two pages is about to happen, with its two rectangles x,y,w,h ; the page has changed there
static void (*OnCopy)(std::uintptr_t from, const int *src, std::uintptr_t to, const int *dst) = nullptr;
static void (*OnChange)(std::uintptr_t page, const int *rect) = nullptr;
static Map Known{};
inline size_t Named(const unsigned char *image, std::uintptr_t base, size_t lo, size_t hi, size_t size, const char *name) {
  const size_t n = std::strlen(name); std::uint32_t at = 0; size_t one = 0;
  for (size_t i = 1; i + n < size && !at; i++) if (!image[i - 1] && image[i] == (unsigned char)name[0] && !std::memcmp(image + i, name, n)) at = (std::uint32_t)(base + i);
  for (size_t i = lo; at && i + 5 <= hi; i++) if (image[i] == 0x68 && !std::memcmp(image + i + 1, &at, 4)) { if (one) return 0; one = i; }
  return one;
}
inline Map Find(const unsigned char *image, std::uintptr_t base, size_t lo, size_t hi, size_t size) {
  Map m{};
  const unsigned char next[] = {0x8b, 0x80, 0x28, 0x06, 0, 0}, place[] = {0x8b, 0x41, 0x54, 0x03, 0x41, 0x4c};
  const size_t get = Named(image, base, lo, hi, size, "sprite_get_pos_x : "), redraw = Named(image, base, lo, hi, size, "invalidate_rect : ");
  if (get < lo + 0x20 || !redraw || get + 0x40 > hi || redraw + 0xa0 > hi) return m;
  std::uint32_t list = 0; bool walks = false, reads = false;
  for (size_t i = get - 0x20; i + 6 <= get; i++) {
    if (!list && image[i] == 0xa1 && image[i + 5] == 0x85 && image[i + 6] == 0xc0) std::memcpy(&list, image + i + 1, 4);
    walks |= !std::memcmp(image + i, next, sizeof next);
  }
  for (size_t i = get; i + 6 <= get + 0x40; i++) reads |= !std::memcmp(image + i, place, sizeof place);
  if (!walks || !reads || list < base || list - base + 4 > size) return m;
  std::ptrdiff_t fn = 0;
  for (size_t i = redraw; i + 10 <= redraw + 0xa0 && !fn; i++)
    if (image[i] == 0x50 && image[i + 1] == 0x56 && image[i + 2] == 0xe8 && image[i + 7] == 0x6a && !image[i + 8] && image[i + 9] == 0xe8) {
      std::int32_t rel; std::memcpy(&rel, image + i + 3, 4); fn = (std::ptrdiff_t)i + 7 + rel;
    }
  if (fn < (std::ptrdiff_t)lo || fn >= (std::ptrdiff_t)hi) return m;
  const size_t copy = Named(image, base, lo, hi, size, "grp_copy : ");
  for (size_t i = copy; copy && i + 0x60 <= hi && i < copy + 0x100 && !m.clip; i++) {
    if (image[i] != 0xe8 || std::memcmp(image + i + 5, "\x83\xc4\x10\x85\xc0\x75", 6)) continue;
    std::int32_t rel; std::memcpy(&rel, image + i + 1, 4); const std::ptrdiff_t clip = (std::ptrdiff_t)i + 5 + rel;
    for (size_t k = i + 11; k < i + 0x40 && !m.alpha; k++) if (image[k] == 0x8b && (image[k + 1] >> 6) == 1 && (image[k + 1] & 7) >= 6 && (image[k + 2] == 0x1c || image[k + 2] == 0x20)) m.alpha = image[k + 2];
    if (m.alpha && clip >= (std::ptrdiff_t)lo && clip < (std::ptrdiff_t)hi) m.clip = base + clip;
  }
  m.list = list; m.invalidate = base + fn;
  return m;
}
typedef int(__cdecl *ClipFn)(std::uintptr_t from, int *src, std::uintptr_t to, int *dst);
typedef void(__cdecl *ChangeFn)(std::uintptr_t page, int *rect);
static ClipFn ClipOriginal = nullptr; static ChangeFn ChangeOriginal = nullptr;
static void Remember(std::uintptr_t from, std::uintptr_t to, int dx, int dy) {
  Copy *old = Copies; for (Copy &c : Copies) { if (c.from == from && c.to == to) { old = &c; break; } if (c.at < old->at) old = &c; }
  *old = {from, to, dx, dy, ++Copying};
}
static int __cdecl ClipHook(std::uintptr_t from, int *src, std::uintptr_t to, int *dst) {
  const int none = ClipOriginal(from, src, to, dst);
  if (!none && from != to) { Remember(from, to, dst[0] - src[0], dst[1] - src[1]); if (OnCopy) OnCopy(from, src, to, dst); }
  return none;
}
static void __cdecl ChangeHook(std::uintptr_t page, int *rect) { if (OnChange) OnChange(page, rect); ChangeOriginal(page, rect); }
static bool Watch() {
  static bool in = false; if (in || !Known.clip) return in;
  const MH_STATUS ready = MH_Initialize(); if (ready != MH_OK && ready != MH_ERROR_ALREADY_INITIALIZED) return false;
  void *clip = (void *)Known.clip, *change = (void *)Known.invalidate;
  if (MH_CreateHook(clip, (void *)ClipHook, (void **)&ClipOriginal) != MH_OK || MH_CreateHook(change, (void *)ChangeHook, (void **)&ChangeOriginal) != MH_OK) return false;
  return in = MH_EnableHook(change) == MH_OK && MH_EnableHook(clip) == MH_OK;
}
// a point of `page` as a point of `screen`; false = nothing shows that part of the page on the screen, or not upright and at its own size
// `by`: the copy that puts it on a page which is shown, when the page itself is not: the last one that does (the backlog of a game may
// take the same page for its rows, and is gone afterwards)
static bool Shown(std::uintptr_t page, std::uintptr_t screen, int *x, int *y, const Copy **by, int depth) {
  if (page == screen) return true;
  if (depth > 3) return false;
  const int *s = *(const int *const *)Known.list; int left = 4096;
  for (; s && left; s = (const int *)s[0x628 / 4], left--)
    if ((std::uintptr_t)s[0] == page && !s[0x3ac / 4] && *x >= s[1] && *y >= s[2] && *x < s[1] + s[3] && *y < s[2] + s[4]) break;
  if (s && left) {
    const bool to = s[0x3c / 4] || s[0x18 / 4] == 100000;
    *x += (to ? s[0x4c / 4] + s[0x54 / 4] : s[0x18 / 4]) - s[1];
    *y += (to ? s[0x50 / 4] + s[0x58 / 4] : s[0x1c / 4]) - s[2];
    return Shown((std::uintptr_t)s[5], screen, x, y, by, depth + 1);
  }
  for (unsigned before = ~0u;;) {
    const Copy *last = nullptr; for (const Copy &c : Copies) if (c.from == page && c.at < before && (!last || c.at > last->at)) last = &c;
    if (!last) return false;
    int px = *x + last->dx, py = *y + last->dy; const Copy *deeper = nullptr; before = last->at;
    if (Shown(last->to, screen, &px, &py, &deeper, depth + 1)) { *x = px; *y = py; *by = last; return true; }
  }
}
static bool Place(std::uintptr_t page, std::uintptr_t screen, int *x, int *y, const Copy **by) {
  *by = nullptr;
  __try { int px = *x, py = *y; if (!Shown(page, screen, &px, &py, by, 0)) return false; *x = px; *y = py; return true; }
  __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
}
// the engine composes the screen again wherever that page is shown; on the game's thread
static void Redraw(std::uintptr_t page) {
  if (!Known.invalidate) return;
  __try { int rect[4] = {0, 0, ((const int *)page)[0], ((const int *)page)[1]}; ((void(__cdecl *)(std::uintptr_t, int *))Known.invalidate)(page, rect); }
  __except (EXCEPTION_EXECUTE_HANDLER) {}
}
}
