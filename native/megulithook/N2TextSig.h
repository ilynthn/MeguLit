// SPDX-License-Identifier: GPL-3.0-or-later
// engine-draw signature, Nitroplus N2System (docs/engine-n2system.md): the routines of the engine's typewriter, found by
// their shape. Pure byte matching, no Windows calls (selftest/n2text.cpp runs it on fixture windows). Every offset the
// observer reads comes out of the instructions matched here, never from a table of builds.
//
//   The script's text block is laid out once (LoadText) into a layout object: one record per character (its glyph sprite
//   holds where the glyph goes in the block's own image), tables beside them (click waits, page breaks, ruby). The
//   typewriter then copies one glyph a step into that image:
//       reveal(object)         cdecl   layout = [object+OL]; cur = [layout+CUR]; blit(image = [layout+IMG], glyph of record cur)
//   and the image is one sprite of the scene, composed in software every frame the scene is dirty:
//       block(object = eax)            a text block's own draw: its outline copies, then its image, each through the
//                                      object's blit routine [object+BLIT](sprite, ..) (cdecl, four arguments, set by the
//                                      script's blend mode; 0 = nothing was drawn)
//       draw(sprite, flags)    cdecl   the plain blit routine; returns 0 at once when the sprite's alpha [sprite+ALPHA] is 0
//       dirty(sprite)          ecx     adds the sprite's screen quad (four corners in [[sprite+XF]+CX..], +CY..) to the dirty box
//                                      and cuts the box to the screen: cmp edx,W; ..; mov edx,W; cmp edi,H; ..; mov eax,H (its end)
//       clear()                edi = layout   wipes the block's image (a new page)
//       destroy(&layout)       cdecl   frees the records
//   reveal's head (装甲悪鬼村正 1.0, 0x487510):
//       push ebp; mov ebp,[esp+8]; push esi; mov esi,[ebp+OL]; mov eax,[esi+CUR]; mov ecx,eax; imul ecx,ecx,STRIDE;
//       cmp [esi+eax*4+RUBY],0; push edi; lea edi,[ecx+esi+CHARS]; jge; cmp [esi+..],0; jl; mov edx,[esi+IMG]; push edx;
//       push ebp; call ruby; add esp,8; mov ecx,[esi+CUR]; mov edx,[esi+ecx*4+COLOUR]; mov eax,[edi+RSPR]; mov ecx,[eax+SX];
//       push ebx; push edx; mov edx,[eax+GIMG]; push ecx; mov ecx,[esi+IMG]; push edx; mov edx,[eax+SY]; push ecx; call blit;
//       add esp,10h; cmp [esi+VERT],0; jne J;  ...  J: mov ecx,[ebp+OS]; call dirty
//       step(object)           cdecl   the typewriter's turn, every frame while the block types or waits for the click; it calls reveal
//   its head: mov eax,[esp+4]; sub esp,..; push ebx; mov ebx,[eax+OL]; push ebp; push esi; xor esi,esi; cmp ebx,esi; push edi; je ..
//   and before a paragraph's first character, only for text the script lets into the backlog ([layout+LOG]):
//       cmp [ebx+..],esi; jne ..; cmp [ebx+LOG],esi; je ..; cmp [mode],190h
//   the object draw routine leaves out what the player or the script has taken off the screen (0x454c40), then sends an object
//   with a layout to block (0x454c68):
//       cmp [erased],0; push esi; mov esi,[esp+8]; je +13; cmp [esi+WIN],0; jne none; cmp [esi+VIS],0; je none;
//       cmp [esi+OL],0; jne T; cmp [esi+..],0; jne; mov eax,[esi+..]; mov edx,[esi+..]; push eax; mov eax,[esi+OS];
//       lea ecx,[esi+..]; push ecx; mov ecx,[esi+BLIT]; push edx; push eax; call ecx;  ...  T: mov eax,esi; call block; mov eax,1
//
// The engine of 2008 (CHAOS;HEAD, its web trial, base 0x400000) keeps the same records and tables, at other offsets, and differs in four routines:
//   reveal(object = eax), 0x46f440: push ebx; push esi; push edi; mov edi,eax; mov esi,[edi+OL]; .. the same reads, the copy through [esi+..]
//   no routine for the page clear: the step wipes the image in line where [layout+cur*4+PB] is set or [layout+ASK] is not negative, then
//   [layout+ASK] = -1 (and, unless it types the next character in the same turn, [layout+cur*4+PB] = 0), 0x46c5f9:
//       mov ecx,[ebx+CUR]; cmp [ebx+ecx*4+PB],esi; jne +5; cmp [ebx+ASK],esi; jl; mov eax,[ebx+IMG]; mov edx,[eax+W]; add edx,edx; add edx,edx;
//       imul edx,[eax+H]; mov eax,[eax+BITS]; push edx; push eax; call wipe; mov ecx,[esp+..]; mov ecx,[ecx+OS]; add esp,8; call dirty
//   no draw of its own for a text block: the object draw routine (cdecl, 0x444fb0) sends every object to its blit routine
//   no vertical text
//
// A frame ends the same way in both, 0x48ab40 and 0x472400 (jumped to): shown when something was blitted, then the dirty box is empty again:
//       cmp [BLT],0; je +6; call [present]; or eax,-1; mov [BOTTOM],eax; mov [RIGHT],eax; mov [TOP],eax; mov [LEFT],eax; mov [BLT],0; jmp
//   A picture the script takes of the screen (a save thumbnail) is composed too, but nobody shows it and it does not end here.
//
// The picture the frame is composed in, before the present copies it to the window, both engines, 0x48ca00 and 0x4740b0: its wipe
//       push ebp; mov ebp,esp; sub esp,8; mov eax,[SURFACE]; mov ecx,[eax+20h] (pixels, 32 bits, top row first); mov edx,[eax+0ch] (bytes); ..
//   the surface keeps its width at +4 and its height at +8.
// Nothing is an absolute address. A build whose routines have another shape matches nothing and the observer stays off.
#pragma once
#include <cstdint>
#include <cstddef>
namespace N2TextSig {
struct Seg { std::uint32_t va; const unsigned char *b; size_t n; };
struct Result {
  bool ok = false; const char *why = "";
  std::uint32_t reveal = 0, draw = 0, dirty = 0, clear = 0, destroy = 0, block = 0, step = 0;
  // object: its layout, its sprite, its blit routine, whether it is shown, whether it belongs to the text window. layout: current character, vertical flag, records, tables, image
  std::uint32_t objLayout = 0, objSprite = 0, objBlit = 0, objShown = 0, objWindow = 0, cur = 0, vertical = 0, stride = 0, chars = 0, rubyChars = 0, capacity = 0,
                rubyStart = 0, rubyBase = 0, rubyCount = 0, pageBreak = 0, wait = 0, image = 0, log = 0;
  // record: its glyph sprite. sprite: position, image, alpha, transform. transform: corner x / y (4 words each). image: size, pixels
  std::uint32_t recSprite = 0, spriteX = 0, spriteY = 0, spriteImage = 0, alpha = 0, xform = 0, cornerX = 0, cornerY = 0,
                imageW = 0, imageH = 0, imageBits = 0;
  // the screen the scene is composed for
  std::uint32_t screenW = 0, screenH = 0;
  // the engine of 2008: reveal takes the object in eax, block is the draw of every object (cdecl), there is no clear and no vertical;
  // asked: the layout's own request for a page clear, not negative while it stands
  bool flat = false; std::uint32_t asked = 0;
  // the end of a frame; the addresses of its "something was blitted" and of its dirty box (left, top, right, bottom), the only part of the screen it changes
  std::uint32_t frame = 0, blitted = 0, box = 0;
  // the address of the engine's own flag: the player has erased the text window (space, right click)
  std::uint32_t erased = 0;
  // the address of the engine's own state: 190h while a menu, the backlog or a dialog of the game has the screen and the script waits
  std::uint32_t mode = 0;
  // what the script's font draws around its glyphs, in the layout's own font: the sides (bits), behind it the glyphs' colour and
  // the sides' colour. 0 = the build was not understood there; the observer then leaves the look out and works as before
  std::uint32_t sides = 0;
  // the address of the engine's pointer to the picture it composes in; its fields: width, height, pixels. 0 = not understood there; a
  // text under another picture then stays reported as shown
  std::uint32_t surface = 0, surfaceW = 4, surfaceH = 8, surfaceBits = 0x20;
};
static const char REVEAL[] = "55 8b 6c 24 08 56 8b b5 ?? ?? ?? ?? 8b 46 ?? 8b c8 6b c9 ?? 83 bc 86 ?? ?? ?? ?? 00 57 8d bc 31 ?? ?? ?? ?? 7d 06 83 7e ?? 00 7c 10 "
                             "8b 96 ?? ?? ?? ?? 52 55 e8 ?? ?? ?? ?? 83 c4 08 8b 4e ?? 8b 94 8e ?? ?? ?? ?? 8b 47 ?? 8b 48 ?? 53 52 8b 50 ?? 51 8b 8e ?? ?? ?? ?? 52 "
                             "8b 50 ?? 51 e8 ?? ?? ?? ?? 83 c4 10 83 7e ?? 00 75";
static const char DRAW[] = "8b 44 24 04 83 ec ?? 80 78 ?? 00 75 06 33 c0 83 c4 ?? c3 8b 48 ?? 85 c9 75";
static const char BLOCK[] = "83 be ?? ?? ?? ?? 00 0f 85 ?? ?? ?? ?? 83 be ?? ?? ?? ?? 00 75 ?? 8b 86 ?? ?? ?? ?? 8b 96 ?? ?? ?? ?? 50 8b 86 ?? ?? ?? ?? 8d 8e ?? ?? ?? ?? 51 8b 8e ?? ?? ?? ?? 52 50 ff d1";
static const char OBJECTHEAD[] = "83 3d ?? ?? ?? ?? 00 56 8b 74 24 08 74 0d 83 be ?? ?? ?? ?? 00 0f 85 ?? ?? ?? ?? 83 be ?? ?? ?? ?? 00 0f 84 ?? ?? ?? ??";
static const char BLOCKHEAD[] = "55 8b ec 83 e4 f8 83 ec ?? 56 8b f0 8b 86";
// behind it: mov ecx,[eax+..]; mov [esp+..],ecx; mov ecx,[esi+OL]; cmp [ecx+SIDES],0: the copies under the glyphs, one a side
static const char BLOCKSIDES[] = "8b 48 ?? 89 4c 24 ?? 8b 8e ?? ?? ?? ?? 83 b9 ?? ?? ?? ?? 00";
static const char DIRTY[] = "83 ec ?? 85 c9 0f 84 ?? ?? ?? ?? 8b 41 ?? 8b 50 04 53 8b 18 55 8b 68 08 8b 40 0c 03 c2 89 54 24 ?? 8b 51 ?? 8b 49 ?? 56 0f b7 b1 ?? ?? ?? ?? 57 "
                            "66 8b ba ?? ?? ?? ?? 66 8b 92";
static const char SCREEN[] = "81 fa ?? ?? ?? ?? a3 ?? ?? ?? ?? 7e 05 ba ?? ?? ?? ?? 81 ff ?? ?? ?? ?? 89 15 ?? ?? ?? ?? b8 ?? ?? ?? ?? 7f 02 8b c7 a3";
static const char CLEAR[] = "8b 87 ?? ?? ?? ?? 56 8b 70 ?? 03 f6 03 f6 0f af 70 ?? 8b 40 ?? 56 50 e8 ?? ?? ?? ?? 8b 87 ?? ?? ?? ?? 83 c4 08 85 c0 74 0d 8b 48 ?? 56 51 e8";
static const char DESTROY[] = "56 8b 74 24 08 83 3e 00 75 04 33 c0 5e c3 53 55 8b 2d ?? ?? ?? ?? 57 33 db bf ?? ?? ?? ?? 8b ff 8b 06 8b 8c 03 ?? ?? ?? ??";
static const char STEP[] = "8b 44 24 04 83 ec ?? 53 8b 98 ?? ?? ?? ?? 55 56 33 f6 3b de 57 0f 84";
static const char LOGGED[] = "39 73 ?? 0f 85 ?? ?? ?? ?? 39 73 ?? 0f 84 ?? ?? ?? ?? 81 3d ?? ?? ?? ?? 90 01 00 00";
// the same two as the compiler wrote them for the trial 2.0: the object kept in esi, the zero in ebp
static const char STEP2[] = "83 ec ?? 53 55 56 8b 74 24 ?? 8b 9e ?? ?? ?? ?? 33 ed 3b dd 57 0f 84";
static const char LOGGED2[] = "39 6b ?? 0f 85 ?? ?? ?? ?? 39 6b ?? 0f 84 ?? ?? ?? ?? 81 3d ?? ?? ?? ?? 90 01 00 00";
static const char FLATREVEAL[] = "53 56 57 8b f8 8b b7 ?? ?? ?? ?? 8b 46 ?? 8b c8 6b c9 ?? 83 bc 86 ?? ?? ?? ?? 00 8d 9c 31 ?? ?? ?? ?? 7c ?? 8b 96 ?? ?? ?? ?? 52 e8 ?? ?? ?? ?? 83 c4 04 "
                                 "8b 43 ?? 8b 48 ?? 8b 50 ?? 8b 40 ?? 55 51 8b 8e ?? ?? ?? ?? 52 8b 96 ?? ?? ?? ?? 50 51 ff d2 8b 43 ?? 8b 48 ?? 8b 69 ?? 8b 49 ?? 8b 97";
static const char FRAME[] = "83 3d ?? ?? ?? ?? 00 74 06 ff 15 ?? ?? ?? ?? 83 c8 ff a3 ?? ?? ?? ?? a3 ?? ?? ?? ?? a3 ?? ?? ?? ?? a3 ?? ?? ?? ?? c7 05 ?? ?? ?? ?? 00 00 00 00 e9";
static const char FLATDRAW[] = "8b 44 24 04 80 78 ?? 00 75 03 33 c0 c3 8b 4c 24";
static const char FLATOBJECT[] = "83 3d ?? ?? ?? ?? 00 56 8b 74 24 08 74 09 83 be ?? ?? ?? ?? 00 75 ?? 83 be ?? ?? ?? ?? 00 74 ?? 8b 86 ?? ?? ?? ?? 8b 96 ?? ?? ?? ?? 50 "
                                 "8b 86 ?? ?? ?? ?? 8d 8e ?? ?? ?? ?? 51 8b 8e ?? ?? ?? ?? 52 50 ff d1 83 c4 10 85 c0 75 06 89 86";
static const char FLATDIRTY[] = "83 ec ?? 8b 41 ?? 8b 50 04 53 8b 18 55 8b 68 08 8b 40 0c 03 c2 89 54 24 ?? 8b 51 ?? 8b 49 ?? 56 0f b7 b1 ?? ?? ?? ?? 57 66 8b ba ?? ?? ?? ?? 66 8b 92";
static const char FLATSCREEN[] = "3d ?? ?? ?? ?? 89 0d ?? ?? ?? ?? 7d 03 83 c0 01 81 fe ?? ?? ?? ?? a3 ?? ?? ?? ?? 8d 46 01 7c 02 8b c6 a3";
static const char FLATCLEAR[] = "8b 4b ?? 39 b4 8b ?? ?? ?? ?? 75 05 39 73 ?? 7c ?? 8b 83 ?? ?? ?? ?? 8b 50 ?? 03 d2 03 d2 0f af 50 ?? 8b 40 ?? 52 50 e8 ?? ?? ?? ?? "
                                "8b 4c 24 ?? 8b 89 ?? ?? ?? ?? 83 c4 08 e8";
static const char FLATWAIT[] = "8b 4b ?? 8b 44 8b ?? 3b c6 8b 3d ?? ?? ?? ?? bd 90 01 00 00 0f 84";
static const char FLATLOGGED[] = "39 73 ?? 75 ?? 39 73 ?? 74 ?? 39 2d ?? ?? ?? ?? 74 ?? 33 d2 e8";
static const char WIPE[] = "55 8b ec 83 ec 08 a1 ?? ?? ?? ?? 8b 48 20 8b 50 0c 53 89 4d ?? 89 55 ?? 8b 45 ?? 8b 5d ?? c1 e8 08 0f ef";
inline int Hex(char c) { return c >= '0' && c <= '9' ? c - '0' : c >= 'a' && c <= 'f' ? c - 'a' + 10 : -1; }
inline bool Match(const unsigned char *b, size_t avail, const char *p) {
  size_t i = 0;
  while (*p) {
    while (*p == ' ') p++; if (!*p) break;
    if (i >= avail) return false;
    if (p[0] == '?') { p += 2; i++; continue; }
    if (b[i] != Hex(p[0]) * 16 + Hex(p[1])) return false;
    p += 2; i++;
  }
  return true;
}
inline std::uint32_t U32(const unsigned char *b) { return (std::uint32_t)b[0] | (std::uint32_t)b[1] << 8 | (std::uint32_t)b[2] << 16 | (std::uint32_t)b[3] << 24; }
// the one place a pattern matches; null when it matches nowhere or twice
inline const unsigned char *One(const Seg *s, int ns, const char *pattern, std::uint32_t &va, int &count) {
  const unsigned char *at = nullptr; int first = Hex(pattern[0]) * 16 + Hex(pattern[1]); count = 0;
  for (int k = 0; k < ns; k++) for (size_t i = 0; i < s[k].n; i++)
    if (s[k].b[i] == first && Match(s[k].b + i, s[k].n - i, pattern)) { if (!count) { at = s[k].b + i; va = s[k].va + (std::uint32_t)i; } count++; }
  return count == 1 ? at : nullptr;
}
// the one place either of two forms matches
inline const unsigned char *Either(const Seg *s, int ns, const char *a, const char *b, std::uint32_t &va, int &count, bool &second) {
  std::uint32_t vb = 0; int nb = 0; const unsigned char *h = One(s, ns, a, va, count), *k = One(s, ns, b, vb, nb);
  count += nb; second = !h && k; if (second) va = vb;
  return count == 1 ? (second ? k : h) : nullptr;
}
inline const unsigned char *At(const Seg *s, int ns, std::uint32_t va, size_t need) {
  for (int k = 0; k < ns; k++) if (va >= s[k].va && va - s[k].va + need <= s[k].n) return s[k].b + (va - s[k].va);
  return nullptr;
}
// records and tables stand one after another: CAP records, CAP ruby records, two tables of CAP ints, then the ruby tables
inline bool Tables(Result &r) {
  if (!r.stride || r.rubyStart <= r.chars || (r.rubyStart - r.chars) % (2 * r.stride + 8)) { r.why = "layout tables have another order"; return false; }
  r.capacity = (r.rubyStart - r.chars) / (2 * r.stride + 8);
  if (r.capacity < 64 || r.capacity > 0x4000) { r.why = "layout capacity out of range"; return false; }
  r.rubyChars = r.chars + r.capacity * r.stride; r.rubyBase = r.rubyStart + 4 * r.capacity; r.rubyCount = r.rubyStart + 8 * r.capacity;
  return true;
}
inline bool Destructor(const Seg *s, int ns, Result &r) {
  int n = 0; std::uint32_t va = 0; const unsigned char *h = One(s, ns, DESTROY, va, n);
  if (!h) { r.why = n ? "several layout destructors" : "no layout destructor"; return false; }
  if (U32(h + 37) != r.chars + r.recSprite) { r.why = "layout destructor frees other records"; return false; }
  r.destroy = va; return true;
}
inline bool FrameEnd(const Seg *s, int ns, Result &r) {
  int n = 0; std::uint32_t va = 0; const unsigned char *h = One(s, ns, FRAME, va, n);
  if (!h) { r.why = n ? "several ends of a frame" : "no end of a frame"; return false; }
  r.blitted = U32(h + 2); r.box = U32(h + 34);
  if (U32(h + 40) != r.blitted || U32(h + 29) != r.box + 4 || U32(h + 24) != r.box + 8 || U32(h + 19) != r.box + 12) { r.why = "end of a frame has another shape"; return false; }
  r.frame = va;
  h = One(s, ns, WIPE, va, n); if (h) r.surface = U32(h + 7);
  return true;
}
// the engine of 2008; h: its reveal routine
inline Result FindFlat(const Seg *s, int ns, const unsigned char *h, std::uint32_t reveal) {
  Result r; int n = 0; std::uint32_t va = 0; r.flat = true;
  r.reveal = reveal; r.objLayout = U32(h + 7); r.cur = h[13]; r.stride = h[18]; r.rubyStart = U32(h + 22); r.chars = U32(h + 30); r.image = U32(h + 38);
  r.recSprite = h[53]; r.spriteY = h[56]; r.spriteX = h[59]; r.spriteImage = h[62]; r.imageH = h[90]; r.imageW = h[93]; r.objSprite = U32(h + 96);
  if (U32(h + 67) != r.image || h[84] != r.recSprite || h[87] != r.spriteImage) { r.why = "typewriter routine reads two layouts"; return r; }
  if (!Tables(r)) return r;
  bool second = false; h = Either(s, ns, STEP, STEP2, va, n, second);
  if (!h) { r.why = n ? "several typewriter steps" : "no typewriter step"; return r; }
  if (U32(h + (second ? 12 : 10)) != r.objLayout) { r.why = "typewriter step of another object"; return r; }
  r.step = va;
  h = One(s, ns, FLATCLEAR, va, n);
  if (!h) { r.why = n ? "several page clears" : "no page clear"; return r; }
  if (h[2] != r.cur || U32(h + 19) != r.image || h[25] != r.imageW || h[33] != r.imageH || U32(h + 50) != r.objSprite || va <= r.step || va - r.step > 0x1000) { r.why = "page clear wipes another image"; return r; }
  r.pageBreak = U32(h + 6); r.asked = h[14]; r.imageBits = h[36]; r.dirty = va + 62 + U32(h + 58);
  h = One(s, ns, FLATWAIT, va, n);
  if (!h) { r.why = n ? "two click wait tables" : "no click wait table"; return r; }
  if (h[2] != r.cur || va <= r.step || va - r.step > 0x1000) { r.why = "click wait table of another layout"; return r; }
  r.wait = h[6];
  h = One(s, ns, FLATLOGGED, va, n);
  if (!h) { r.why = n ? "several backlog flags" : "no backlog flag"; return r; }
  if (va <= r.step || va - r.step > 0x1000) { r.why = "backlog flag outside the typewriter step"; return r; }
  r.log = h[7]; r.mode = U32(h + 12);
  const unsigned char *d = At(s, ns, r.dirty, 56);
  if (!d || !Match(d, 56, FLATDIRTY)) { r.why = "dirty routine has another shape"; return r; }
  if (d[27] != d[30] || U32(d + 35) != U32(d + 43)) { r.why = "dirty routine reads two transforms"; return r; }
  r.xform = d[27]; r.cornerX = U32(d + 35); r.cornerY = U32(d + 50);
  h = One(s, ns, FLATSCREEN, va, n);
  if (!h || va <= r.dirty || va - r.dirty >= 0x400) { r.why = "no screen size in the dirty routine"; return r; }
  r.screenW = U32(h + 1); r.screenH = U32(h + 18);
  if (r.screenW < 320 || r.screenW > 4096 || r.screenH < 200 || r.screenH > 4096) { r.why = "no screen size in the dirty routine"; return r; }
  h = One(s, ns, FLATDRAW, va, n);
  if (!h) { r.why = n ? "several sprite routines" : "no sprite routine"; return r; }
  r.draw = va; r.alpha = h[6];
  h = One(s, ns, FLATOBJECT, va, n);
  if (!h) { r.why = n ? "several object draw routines" : "no object draw routine"; return r; }
  if (U32(h + 47) != r.objSprite) { r.why = "object draw routine reads another object"; return r; }
  if (23 + h[22] != 32 + h[31]) { r.why = "object draw routine has another head"; return r; } // both ways out lead to the same place
  r.block = va; r.erased = U32(h + 2); r.objWindow = U32(h + 16); r.objShown = U32(h + 25); r.objBlit = U32(h + 60);
  if (!Destructor(s, ns, r) || !FrameEnd(s, ns, r)) return r;
  r.ok = true; return r;
}
inline Result Find(const Seg *s, int ns) {
  Result r; int n = 0; std::uint32_t va = 0;
  const unsigned char *h = One(s, ns, REVEAL, va, n);
  if (!n) { const unsigned char *f = One(s, ns, FLATREVEAL, va, n); if (f) return FindFlat(s, ns, f, va); }
  if (!h) { r.why = n ? "several typewriter routines" : "no typewriter routine"; return r; }
  r.reveal = va; r.objLayout = U32(h + 8); r.cur = h[14]; r.stride = h[19]; r.rubyStart = U32(h + 23); r.chars = U32(h + 32); r.image = U32(h + 46);
  r.recSprite = h[72]; r.spriteX = h[75]; r.spriteImage = h[80]; r.spriteY = h[91]; r.vertical = h[103];
  if (h[62] != r.cur || U32(h + 84) != r.image) { r.why = "typewriter routine reads two layouts"; return r; }
  // the vertical branch: mov ecx,[ebp+OS]; call dirty
  const unsigned char *j = At(s, ns, va + 107 + h[106], 11);
  if (!j || j[0] != 0x8b || j[1] != 0x8d || j[6] != 0xe8) { r.why = "no dirty call in the typewriter routine"; return r; }
  r.objSprite = U32(j + 2); r.dirty = va + 107 + h[106] + 11 + U32(j + 7);
  const unsigned char *d = At(s, ns, r.dirty, 64);
  if (!d || !Match(d, 64, DIRTY)) { r.why = "dirty routine has another shape"; return r; }
  if (d[35] != d[38] || U32(d + 43) != U32(d + 51)) { r.why = "dirty routine reads two transforms"; return r; }
  r.xform = d[35]; r.cornerX = U32(d + 43); r.cornerY = U32(d + 58);
  // the routine's end cuts the dirty box to the screen
  { int cuts = 0;
    for (int k = 0; k < ns; k++) for (size_t i = 0; i + 40 <= s[k].n; i++) {
      const std::uint32_t at = s[k].va + (std::uint32_t)i; if (at <= r.dirty || at - r.dirty >= 0x400) continue;
      const unsigned char *c = s[k].b + i; if (c[0] != 0x81 || !Match(c, s[k].n - i, SCREEN)) continue;
      if (U32(c + 2) != U32(c + 14) || U32(c + 20) != U32(c + 31)) { r.why = "dirty routine cuts to two screens"; return r; }
      r.screenW = U32(c + 2); r.screenH = U32(c + 20); cuts++;
    }
    if (cuts != 1 || r.screenW < 320 || r.screenW > 4096 || r.screenH < 200 || r.screenH > 4096) { r.why = "no screen size in the dirty routine"; return r; } }
  if (!Tables(r)) return r;
  h = One(s, ns, DRAW, va, n);
  if (!h) { r.why = n ? "several sprite routines" : "no sprite routine"; return r; }
  r.draw = va; r.alpha = h[9];
  h = One(s, ns, BLOCK, va, n);
  if (!h) { r.why = n ? "several object draw routines" : "no object draw routine"; return r; }
  if (U32(h + 2) != r.objLayout || U32(h + 37) != r.objSprite) { r.why = "object draw routine reads another object"; return r; }
  r.objBlit = U32(h + 50);
  // the head of that routine: both ways out lead to the same place, where nothing is drawn
  { const unsigned char *t = At(s, ns, va - 40, 40);
    if (!t || !Match(t, 40, OBJECTHEAD) || U32(t + 23) != U32(t + 36) + 13) { r.why = "object draw routine has another head"; return r; }
    r.erased = U32(t + 2); r.objWindow = U32(t + 16); r.objShown = U32(t + 29); }
  // T: mov eax,esi; call block; mov eax,1
  { const std::uint32_t to = va + 13 + U32(h + 9); const unsigned char *t = At(s, ns, to, 12);
    if (!t || t[0] != 0x8b || t[1] != 0xc6 || t[2] != 0xe8 || t[7] != 0xb8 || U32(t + 8) != 1) { r.why = "no text block call in the object draw routine"; return r; }
    r.block = to + 7 + U32(t + 3);
    const unsigned char *b = At(s, ns, r.block, 18);
    if (!b || !Match(b, 18, BLOCKHEAD) || U32(b + 14) != r.objSprite) { r.why = "text block routine has another shape"; return r; }
    const unsigned char *o = At(s, ns, r.block + 18, 20);
    if (o && Match(o, 20, BLOCKSIDES) && U32(o + 9) == r.objLayout) r.sides = U32(o + 15); }
  h = One(s, ns, CLEAR, va, n);
  if (!h) { r.why = n ? "several page clear routines" : "no page clear routine"; return r; }
  if (U32(h + 2) != r.image) { r.why = "page clear routine wipes another image"; return r; }
  r.clear = va; r.imageW = h[9]; r.imageH = h[17]; r.imageBits = h[20];
  if (!Destructor(s, ns, r) || !FrameEnd(s, ns, r)) return r;
  // the page break table: cmp [layout+cur*4+PB],reg; jne +5; cmp [layout+..],reg; jl; mov edi,layout; call clear
  int breaks = 0; std::uint32_t first = 0;
  for (int k = 0; k < ns; k++) for (size_t i = 16; i + 5 <= s[k].n; i++) {
    const unsigned char *c = s[k].b + i;
    if (c[0] != 0xe8 || s[k].va + (std::uint32_t)i + 5 + U32(c + 1) != r.clear) continue;
    if (c[-16] != 0x39 || (c[-15] & 0xc7) != 0x84 || (c[-14] & 0xc0) != 0x80 || c[-9] != 0x75 || c[-8] != 0x05 || c[-7] != 0x39 || c[-4] != 0x7c || c[-2] != 0x8b || c[-1] != 0xfb) continue;
    std::uint32_t pb = U32(c - 13);
    if (!breaks) first = pb; else if (pb != first) { r.why = "two page break tables"; return r; }
    breaks++;
  }
  if (!breaks) { r.why = "no page break table"; return r; }
  r.pageBreak = first;
  // the click wait table: the routine that calls reveal compares [layout+cur*4+W] with 3 (the wait a click ended)
  std::uint32_t lo = 0xffffffff;
  for (int k = 0; k < ns; k++) for (size_t i = 0; i + 5 <= s[k].n; i++)
    if (s[k].b[i] == 0xe8 && s[k].va + (std::uint32_t)i + 5 + U32(s[k].b + i + 1) == r.reveal && s[k].va + (std::uint32_t)i < lo) lo = s[k].va + (std::uint32_t)i;
  if (lo == 0xffffffff) { r.why = "no caller of the typewriter routine"; return r; }
  int waits = 0; std::uint32_t w = 0;
  for (std::uint32_t back = 5; back <= 0x1000; back++) {
    const unsigned char *c = At(s, ns, lo - back, 5); if (!c) break;
    if (c[0] == 0x83 && c[1] == 0x7c && (c[2] & 0xc0) == 0x80 && c[4] == 0x03) { if (waits && c[3] != w) { r.why = "two click wait tables"; return r; } w = c[3]; waits++; }
  }
  if (!waits) { r.why = "no click wait table"; return r; }
  r.wait = w;
  // step: the head of that routine; the backlog flag stands between it and its first call of the typewriter
  bool second = false; h = Either(s, ns, STEP, STEP2, va, n, second);
  if (!h) { r.why = n ? "several typewriter steps" : "no typewriter step"; return r; }
  if (U32(h + (second ? 12 : 10)) != r.objLayout || va >= lo || lo - va > 0x1000) { r.why = "typewriter step of another object"; return r; }
  r.step = va;
  h = Either(s, ns, LOGGED, LOGGED2, va, n, second);
  if (!h) { r.why = n ? "several backlog flags" : "no backlog flag"; return r; }
  if (va <= r.step || va >= lo) { r.why = "backlog flag outside the typewriter step"; return r; }
  r.log = h[11]; r.mode = U32(h + 20);
  r.ok = true; return r;
}
}
