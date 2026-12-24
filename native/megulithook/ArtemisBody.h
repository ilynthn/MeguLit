// SPDX-License-Identifier: GPL-3.0-or-later
// The dialogue of an Artemis game nobody calibrated, hidden as a layer (draw.artemisLayerHide, control line "#layerhide").
//
// The write-back hands the layout call blanks, so the engine has no copy of the sentence: with the hide switched off, or MeguLit
// gone, the line on screen stayed empty until the next one. Here the engine lays out its own words and the layer that holds them is
// drawn with alpha 0, through the engine's own [lyprop id= alpha=] handler; giving the alpha back shows the sentence in that frame.
//
// Which layer: the one the bridge has just answered with blanks (texthook.cc MeguLitKeepText). A layer that also gets a piece the
// bridge did not take is shown again and stays with the write-back for the rest of that page, so nothing is hidden that the
// reader was not given. The game's own alpha of that layer is remembered and given back; a layer the game fades itself is left to
// the write-back for good.
//
// The handler takes the tag and a byte; the byte 1 keeps the tag out of the engine's record of what the scripts did (the save
// data). A build whose handler does not read exactly that, or does not know "alpha", is left with the write-back, and so is one whose
// tag thread owns no window: the alpha has to come back while the game waits for a click, and that is done on this thread, from a
// message of its own (Look).
//
// 2026-12-24 an older build (Shift-JIS scripts, [chgmsg layered=] with 0 as its default) keeps its message layers outside the tree
// [lyprop] looks an id up in, and the one the dialogue stands in has the empty id: nothing the scripts could say reaches it. The
// method [lyprop] hands the number to in the end (Field) says which build it is, but it only notes a byte that nobody carries over to
// such a layer. What is drawn is the display part of the object: its alpha (a float, multiplied into everything below it) stands
// behind its place, a fixed way before its matrix, which is known by its class (MatrixOf, ArtemisLines.h). That alpha is set as the
// engine's own setter does it, with the mark "alpha changed". Every other build keeps the way through [lyprop]. Such a layer is known
// here by its object, "@<address>".
#pragma once
#include "ArtemisTags.h"
#ifndef ARTEMISBODY_ACTIVE // the bridge hides this stream now (the self-test has its own)
extern bool host_connected;
extern bool check_embed_able(const ThreadParam &tp);
#define ARTEMISBODY_ACTIVE(tp) (host_connected && check_embed_able(tp))
#define ARTEMISBODY_HOST host_connected
#endif
extern volatile bool MeguLitAskPairs;                                                 // texthook.cc: a piece of one Shift-JIS character is asked for too
extern bool (*MeguLitKeepText)(const ThreadParam &tp, const char *answer, size_t size); // texthook.cc
namespace ArtemisBody {
#ifdef _WIN64
typedef void (*Handler)(uintptr_t self, uintptr_t tag, int quiet);
#else
typedef void(__thiscall *Handler)(uintptr_t self, uintptr_t tag, int quiet);
#endif
volatile bool Asked = false, Ran = false, Stopping = false;
volatile bool Following = false; // the characters were asked for once: which layer holds what is kept up to date with the reader switched off too
bool Own = false;
Handler Lyprop = nullptr;
uintptr_t Self = 0;
DWORD Thread = 0;
HWND Window = nullptr;
HHOOK Pump = nullptr;
ThreadParam Stream{};
static const WPARAM Magic = 0x4d4c4159; // of our own WM_NULL
struct Alpha { char id[24], value[8]; } Alphas[32]; // what the game itself last asked for
unsigned AlphaCount = 0, AlphaNext = 0;
unsigned Slots[8], SlotCount = 0; // where the engine calls a method of the object it has read an "alpha" for
char HeldId[24] = "", LaidId[24] = ""; // the scripts' id of a layer held by its object, when it has one
float Was = 1;                         // its alpha before it was hidden, 0 to 1
char Held[24] = "", Refused[24] = "", Never[24] = ""; // the hidden layer; one left alone until its next page; one the game fades
volatile bool ByLines = false, LinesHide = false;     // the layer is held for ArtemisLines.h, which asks for the hide itself; the reader hides the text
void (*Lines)() = nullptr;                            // ArtemisLines.h: one look at the text layers
bool (*LinesDue)(bool often) = nullptr;
uintptr_t (*MatrixOf)(uintptr_t object) = nullptr;    // ArtemisLines.h: where the object keeps its matrix, 0: it has none. On the thread of the scripts
ULONGLONG TweenUntil = 0; float TweenTo = 1; // the game fades the layer ArtemisLines.h holds: where that ends
volatile LONG Posted = 0;
volatile bool Hidden = false, Open = false;            // Open: a piece was laid out in Held and the bridge has not answered for it

// A tag as the handler reads it: nothing but the attribute map (ArtemisTags.h), here "alpha" with "id" to its right.
struct Tag {
  uintptr_t words[16];
  uintptr_t head[8], node[2][24];
  static void Text(uintptr_t *at, const char *text) { size_t n = strlen(text); memset(at, 0, ArtemisTags::StringSize); memcpy(at, text, n); at[16 / ArtemisTags::Word] = n; at[16 / ArtemisTags::Word + 1] = 15; }
  bool Make(const char *id, const char *alpha) {
    if (strlen(id) > 15 || strlen(alpha) > 15) return false; // kept in the string itself: nothing of ours is ever freed by the engine
    memset(this, 0, sizeof(*this));
    uintptr_t h = (uintptr_t)head, a = (uintptr_t)node[0], i = (uintptr_t)node[1];
    uintptr_t *map = (uintptr_t *)((char *)words + ArtemisTags::MapAt); map[0] = h; map[1] = 2;
    head[0] = a; head[1] = a; head[2] = i; ((unsigned char *)(head + 3))[0] = 1; ((unsigned char *)(head + 3))[1] = 1;
    node[0][0] = h; node[0][1] = h; node[0][2] = i; ((unsigned char *)(node[0] + 3))[0] = 1;
    node[1][0] = h; node[1][1] = a; node[1][2] = h; // red, a leaf
    size_t key = ArtemisTags::KeyAt / ArtemisTags::Word, value = key + ArtemisTags::StringSize / ArtemisTags::Word;
    Text(node[0] + key, "alpha"); Text(node[0] + value, alpha); Text(node[1] + key, "id"); Text(node[1] + value, id);
    return true;
  }
};
// SetAlpha(byte) of this object: where the byte is kept, 0 when no candidate slot holds exactly that method.
//   push ebp / mov ebp,esp / mov al,[ebp+8] / cmp [ecx+n],al / je / or dword ptr [ecx+m],4 / mov [ecx+n],al / pop ebp / ret 4
static unsigned Field(uintptr_t object, uintptr_t &method) {
  uintptr_t table; unsigned char c[29];
  if (!object || !SlotCount || !ArtemisTags::Peek(object, &table, sizeof(table))) return 0;
  for (unsigned i = 0; i < SlotCount; i++) {
    if (!ArtemisTags::Peek(table + Slots[i], &method, sizeof(method)) || !ArtemisTags::Peek(method, c, sizeof(c))) continue;
    if (memcmp(c, "\x55\x8b\xec\x8a\x45\x08\x38\x81", 8) || c[12] != 0x74 || c[14] != 0x83 || c[15] != 0x49 || c[17] != 4 || c[18] != 0x88 || c[19] != 0x81 || memcmp(c + 8, c + 20, 4) || memcmp(c + 24, "\x5d\xc2\x04", 3)) continue;
    unsigned at; memcpy(&at, c + 8, 4); if (at && at < 0x1000) return at;
  }
  return 0;
}
static uintptr_t Object(const char *layer) { return layer[0] == '@' ? (uintptr_t)strtoull(layer + 1, nullptr, 16) : 0; }
// The display part, 32-bit: x, y, alpha from +8 on, what has changed at +2ch, the matrix at +3ch.
static float *AlphaIn(uintptr_t object) {
  uintptr_t matrix = MatrixOf ? MatrixOf(object) : 0; float alpha;
  return matrix && ArtemisTags::Peek(matrix - 0x3c + 0x10, &alpha, sizeof(alpha)) && alpha >= 0 && alpha <= 1 ? (float *)(matrix - 0x3c + 0x10) : nullptr;
}
static float *HeldAlpha = nullptr; // of the layer in Held, for the watch thread
static bool Drawn(const char *layer, float &alpha) { uintptr_t method; return HeldAlpha && Field(Object(layer), method) && ArtemisTags::Peek((uintptr_t)HeldAlpha, &alpha, sizeof(alpha)); }
// How the layer a text is laid out in is called here: by its object where the engine has the method, by the scripts' id elsewhere.
static void Name(char (&out)[24], const char *id, uintptr_t object) {
  uintptr_t method; strcpy_s(LaidId, id);
  if (!Thread) Thread = GetCurrentThreadId();
  if ((Asked || Following) && Field(object, method) && AlphaIn(object)) _snprintf_s(out, sizeof(out), _TRUNCATE, "@%llx", (unsigned long long)object); else strcpy_s(out, id);
}
static bool Put(float *alpha, float value) { __try { *alpha = value; ((unsigned *)alpha)[(0x2c - 0x10) / 4] |= 2; return true; } __except (EXCEPTION_EXECUTE_HANDLER) { return false; } }
static bool Call(uintptr_t tag) { __try { Lyprop(Self, tag, 1); return true; } __except (EXCEPTION_EXECUTE_HANDLER) { return false; } }
static bool Set(const char *id, const char *alpha) {
  if (uintptr_t object = Object(id)) {
    uintptr_t method; float *at = GetCurrentThreadId() == Thread && Field(object, method) ? AlphaIn(object) : nullptr;
    if (!at) return false; // the engine is done with that object
    if (strcmp(alpha, "0")) return Put(at, Was);
    if (*at > 0) Was = GetTickCount64() < TweenUntil ? TweenTo : *at;
    HeldAlpha = at;
    return Put(at, 0);
  }
  static Tag tag;
  if (!Lyprop || !Self || GetCurrentThreadId() != Thread || !tag.Make(id, alpha)) return false;
  Own = true; bool ok = Call((uintptr_t)&tag); Own = false;
  if (!ok) Lyprop = nullptr; // not the handler this file knows
  return ok;
}
static const char *AlphaOf(const char *id) { if (id[0] == '@') return "Was"; for (unsigned i = 0; i < AlphaCount; i++) if (!strcmp(Alphas[i].id, id)) return Alphas[i].value; return "255"; }
static void Release() { if (Held[0] && Hidden) Set(Held, AlphaOf(Held)); Hidden = Open = ByLines = false; TweenUntil = 0; Held[0] = 0; }
// this layer, and no other, is not drawn from here on
static bool Hold(const char *layer, bool lines) {
  if (strcmp(Held, layer)) { Release(); if (!Set(layer, "0")) return false; strcpy_s(Held, layer); strcpy_s(HeldId, layer[0] == '@' ? LaidId : ""); Hidden = true; }
  else if (!Hidden) { if (!Set(layer, "0")) return false; Hidden = true; }
  ByLines = lines; Open = false;
  return true;
}
// a piece went out without the bridge's blanks: the layer holds words the reader was not given
static void Settle() { if (!Open) return; char id[24]; strcpy_s(id, Held); Release(); strcpy_s(Refused, id); }
// a piece is about to be laid out in this layer (every layout call, before the bridge is asked)
static void Laid(const char *layer) { Settle(); if (Held[0] && !strcmp(Held, layer)) Open = true; }
static bool Blank(const char *text, size_t size) {
  for (size_t i = 0; i < size && text[i];) {
    unsigned char c = (unsigned char)text[i];
    if (c <= 0x20) i++;
    else if (i + 2 < size && !memcmp(text + i, "\xe3\x80\x80", 3) || i + 2 < size && !memcmp(text + i, "\xe2\x80\x8b", 3)) i += 3;
    else if (i + 1 < size && !memcmp(text + i, "\x81\x40", 2)) i += 2; // Shift-JIS
    else return false;
  }
  return true;
}
// The bridge answered with blanks for the piece being laid out in `layer`: true when the layer is hidden and the engine may keep its words.
static bool Take(const char *layer, const ThreadParam &tp, const char *answer, size_t size) {
  if (!Asked || !Ran || Stopping || !layer[0] || !Blank(answer, size) || !strcmp(layer, Refused) || !strcmp(layer, Never)) return false;
  if (!Hold(layer, false)) return false;
  Stream = tp;
  return true;
}
static void Page(const char *layer) { if (!strcmp(Refused, layer) || Refused[0] == '@') Refused[0] = 0; } // [rp]
static bool Wanted() { return Asked && !Stopping && (ByLines ? LinesHide && ARTEMISBODY_HOST : ARTEMISBODY_ACTIVE(Stream)); }
// on the tag thread, between two frames
static void Tick() {
  Ran = true; Posted = 0; Settle();
  if (Lines) Lines();
  if (!Held[0]) return;
  bool want = Wanted(); float now;
  if (Held[0] == '@') {
    if (!Drawn(Held, now)) { Held[0] = 0; Hidden = Open = ByLines = false; return; }
    if (Hidden && now) Hidden = false; // the game set an alpha of its own: that is what it gets back
  }
  else if (Hidden && GetTickCount64() < TweenUntil) Hidden = false; // nothing says what the fade has made of it
  if (want != Hidden) Hidden = Set(Held, want ? "0" : AlphaOf(Held)) ? want : false;
}
static LRESULT CALLBACK OnMessage(int code, WPARAM removed, LPARAM message) {
  const MSG *m = (const MSG *)message;
  if (code == HC_ACTION && removed == PM_REMOVE && m->message == WM_NULL && m->wParam == Magic) Tick();
  return CallNextHookEx(nullptr, code, removed, message);
}
static BOOL CALLBACK Visible(HWND window, LPARAM out) { if (!IsWindowVisible(window)) return TRUE; *(HWND *)out = window; return FALSE; }
// from the watch thread, `often` ten times a second
static void Look(bool often = true) {
  if (!Asked && !Held[0]) return;
  if (!Thread || !Lyprop && !SlotCount) return;
  if (!IsWindow(Window)) { Window = nullptr; EnumThreadWindows(Thread, Visible, (LPARAM)&Window); }
  if (!Window) return;
  if (!Pump) Pump = SetWindowsHookExW(WH_GETMESSAGE, OnMessage, nullptr, Thread);
  float now;
  const bool lines = LinesDue && LinesDue(often) && !InterlockedExchange(&Posted, 1); // one at a time: a game that takes no messages is not sent a heap of them
  if (Pump && (lines || (!Ran || Open || Held[0] && (Wanted() != Hidden || Held[0] == '@' && Hidden && (!Drawn(Held, now) || now) || ByLines && GetTickCount64() < TweenUntil)))) PostMessageW(Window, WM_NULL, Magic, 0);
}
static void Keep(const char *id, const char *value) {
  Alpha *known = nullptr;
  for (unsigned i = 0; i < AlphaCount; i++) if (!strcmp(Alphas[i].id, id)) known = &Alphas[i];
  if (!known) { known = &Alphas[AlphaCount < 32 ? AlphaCount++ : AlphaNext++ % 32]; strcpy_s(known->id, id); }
  strcpy_s(known->value, value);
}
// [lyprop] of the game, before its handler runs
static void Prop(uintptr_t self, uintptr_t tag) {
  Self = self; Thread = GetCurrentThreadId();
  char id[24], value[8];
  if (!ArtemisTags::Attr(tag, "id", id, sizeof(id)) || !ArtemisTags::Attr(tag, "alpha", value, sizeof(value))) return;
  Keep(id, value);
  if (!strcmp(Held, id)) Hidden = false; // the next Tick or piece hides it again
}
static void Tween(uintptr_t tag) {
  char id[24], param[12], to[8];
  if (Asked && ArtemisTags::Attr(tag, "id", id, sizeof(id)) && ArtemisTags::Attr(tag, "param", param, sizeof(param)) && !strcmp(param, "alpha") && ArtemisTags::Attr(tag, "to", to, sizeof(to))) {
    Keep(id, to); // where the fade ends is what the game asked for
    if (ByLines && (!strcmp(id, Held) || HeldId[0] && !strcmp(id, HeldId))) { TweenTo = Was = (unsigned char)atoi(to) / 255.f; TweenUntil = GetTickCount64() + 3000; return; } // the layer stays hidden all the while
  }
  if (ArtemisTags::Attr(tag, "id", id, sizeof(id)) && ArtemisTags::Attr(tag, "param", param, sizeof(param)) && !strcmp(param, "alpha") && (!strcmp(id, Held) || Held[0] && !strcmp(id, HeldId))) { strcpy_s(Never, Held); Release(); }
}
static void Gone(uintptr_t tag) {
  char id[24]; if (!ArtemisTags::Attr(tag, "id", id, sizeof(id)) || !*id) return;
  for (unsigned i = 0; i < AlphaCount;) if (ArtemisTags::Places::Under(Alphas[i].id, id)) Alphas[i] = Alphas[--AlphaCount]; else i++;
  if (ArtemisTags::Places::Under(Held, id) || ArtemisTags::Places::Under(HeldId, id)) { Held[0] = 0; Hidden = Open = ByLines = false; }
  if (ArtemisTags::Places::Under(Refused, id)) Refused[0] = 0;
}
static void Forget() { Held[0] = Refused[0] = 0; Hidden = Open = ByLines = false; AlphaCount = AlphaNext = 0; }
// The handler reads (tag, byte) and compares the byte with 0 where it would record the tag, and it reads an attribute "alpha".
static bool Known(const unsigned char *code, size_t size, uintptr_t alpha) {
  bool named = false, recorded = false;
#ifdef _WIN64
  int slot = -1;
  for (size_t i = 0; i + 7 < size; i++) {
    if (slot < 0 && i < 0x80 && code[i] == 0x44 && code[i + 1] == 0x88 && code[i + 2] == 0x44 && code[i + 3] == 0x24) slot = code[i + 4]; // mov [rsp+n], r8b
    if (code[i] == 0xcc && code[i + 1] == 0xcc && code[i + 2] == 0xcc) break; // the end of the function
    if (slot >= 0 && code[i] == 0x80 && code[i + 1] == 0x7c && code[i + 2] == 0x24 && code[i + 3] == slot && !code[i + 4]) recorded = true;
    int rel; memcpy(&rel, code + i, 4); if ((uintptr_t)code + i + 4 + (intptr_t)rel == alpha) named = true;
  }
#else
  for (size_t i = 0; i + 7 < size; i++) {
    if (code[i] == 0x80 && code[i + 1] == 0x7d && code[i + 2] == 0x0c && !code[i + 3]) recorded = true; // cmp byte ptr [ebp+0ch], 0
    uintptr_t word; memcpy(&word, code + i, 4); if (word == alpha) named = true;
    if (code[i] == 0x5d && code[i + 1] == 0xc2) return named && recorded && code[i + 2] == 8 && !code[i + 3]; // pop ebp / ret 8
  }
  return false;
#endif
  return named && recorded;
}
// The engine reads "alpha" and hands the number to a method of the object: push offset "alpha" / … / call dword ptr [vtable+slot].
static void Find(const unsigned char *code, size_t size, uintptr_t alpha) {
#ifndef _WIN64
  unsigned char push[5] = {0x68}; memcpy(push + 1, &alpha, 4);
  __try { for (size_t i = 0; i + 0x120 < size; i++) {
    if (code[i] != 0x68 || memcmp(code + i, push, 5)) continue;
    for (size_t k = i + 5; k < i + 0x120; k++) {
      if (code[k] != 0xff || code[k + 1] < 0x50 || code[k + 1] > 0x57 || code[k + 1] == 0x54) continue;
      unsigned slot = code[k + 2], known = 0;
      if (slot & 3 || slot > 0x7f) continue;
      while (known < SlotCount && Slots[known] != slot) known++;
      if (known == SlotCount && SlotCount < 8) Slots[SlotCount++] = slot;
      break;
    }
  } } __except (EXCEPTION_EXECUTE_HANDLER) {}
#endif
}
static void Init(uintptr_t lyprop, size_t available, uintptr_t alpha) {
  if (!lyprop || !alpha || !Known((const unsigned char *)lyprop, available < 0x2000 ? available : 0x2000, alpha)) return;
  Lyprop = (Handler)lyprop;
}
// MeguLit is about to take its hooks out: the layer gets its alpha back first, and nothing of this file stays in the game's queue
static void BeforeDetach() {
  Stopping = true;
  for (int i = 0; i < 30 && Held[0] && Hidden; i++) { Look(); Sleep(10); }
  if (Pump) { UnhookWindowsHookEx(Pump); Pump = nullptr; }
  Asked = Ran = Stopping = false;
}
}
