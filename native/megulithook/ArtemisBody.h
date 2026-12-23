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
#pragma once
#include "ArtemisTags.h"
#ifndef ARTEMISBODY_ACTIVE // the bridge hides this stream now (the self-test has its own)
extern bool host_connected;
extern bool check_embed_able(const ThreadParam &tp);
#define ARTEMISBODY_ACTIVE(tp) (host_connected && check_embed_able(tp))
#endif
extern bool (*MeguLitKeepText)(const ThreadParam &tp, const char *answer, size_t size); // texthook.cc
namespace ArtemisBody {
#ifdef _WIN64
typedef void (*Handler)(uintptr_t self, uintptr_t tag, int quiet);
#else
typedef void(__thiscall *Handler)(uintptr_t self, uintptr_t tag, int quiet);
#endif
volatile bool Asked = false, Ran = false, Stopping = false;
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
char Held[24] = "", Refused[24] = "", Never[24] = ""; // the hidden layer; one left alone until its next page; one the game fades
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
static bool Call(uintptr_t tag) { __try { Lyprop(Self, tag, 1); return true; } __except (EXCEPTION_EXECUTE_HANDLER) { return false; } }
static bool Set(const char *id, const char *alpha) {
  static Tag tag;
  if (!Lyprop || !Self || GetCurrentThreadId() != Thread || !tag.Make(id, alpha)) return false;
  Own = true; bool ok = Call((uintptr_t)&tag); Own = false;
  if (!ok) Lyprop = nullptr; // not the handler this file knows
  return ok;
}
static const char *AlphaOf(const char *id) { for (unsigned i = 0; i < AlphaCount; i++) if (!strcmp(Alphas[i].id, id)) return Alphas[i].value; return "255"; }
static void Release() { if (Held[0] && Hidden) Set(Held, AlphaOf(Held)); Hidden = Open = false; Held[0] = 0; }
// a piece went out without the bridge's blanks: the layer holds words the reader was not given
static void Settle() { if (!Open) return; char id[24]; strcpy_s(id, Held); Release(); strcpy_s(Refused, id); }
// a piece is about to be laid out in this layer (every layout call, before the bridge is asked)
static void Laid(const char *layer) { Settle(); if (Held[0] && !strcmp(Held, layer)) Open = true; }
static bool Blank(const char *text, size_t size) {
  for (size_t i = 0; i < size && text[i];) {
    unsigned char c = (unsigned char)text[i];
    if (c <= 0x20) i++;
    else if (i + 2 < size && !memcmp(text + i, "\xe3\x80\x80", 3) || i + 2 < size && !memcmp(text + i, "\xe2\x80\x8b", 3)) i += 3;
    else return false;
  }
  return true;
}
// The bridge answered with blanks for the piece being laid out in `layer`: true when the layer is hidden and the engine may keep its words.
static bool Take(const char *layer, const ThreadParam &tp, const char *answer, size_t size) {
  if (!Asked || !Ran || Stopping || !layer[0] || !Blank(answer, size) || !strcmp(layer, Refused) || !strcmp(layer, Never)) return false;
  if (strcmp(Held, layer)) { Release(); if (!Set(layer, "0")) return false; strcpy_s(Held, layer); Hidden = true; }
  else if (!Hidden) { if (!Set(layer, "0")) return false; Hidden = true; }
  Open = false; Stream = tp;
  return true;
}
static void Page(const char *layer) { if (!strcmp(Refused, layer)) Refused[0] = 0; } // [rp]
static bool Wanted() { return Asked && !Stopping && ARTEMISBODY_ACTIVE(Stream); }
// on the tag thread, between two frames
static void Tick() {
  Ran = true; Settle();
  if (!Held[0]) return;
  bool want = Wanted();
  if (want != Hidden) Hidden = Set(Held, want ? "0" : AlphaOf(Held)) ? want : false;
}
static LRESULT CALLBACK OnMessage(int code, WPARAM removed, LPARAM message) {
  const MSG *m = (const MSG *)message;
  if (code == HC_ACTION && removed == PM_REMOVE && m->message == WM_NULL && m->wParam == Magic) Tick();
  return CallNextHookEx(nullptr, code, removed, message);
}
static BOOL CALLBACK Visible(HWND window, LPARAM out) { if (!IsWindowVisible(window)) return TRUE; *(HWND *)out = window; return FALSE; }
// ten times a second, from the watch thread
static void Look() {
  if (!Asked && !Held[0]) return;
  if (!Thread || !Lyprop) return;
  if (!IsWindow(Window)) { Window = nullptr; EnumThreadWindows(Thread, Visible, (LPARAM)&Window); }
  if (!Window) return;
  if (!Pump) Pump = SetWindowsHookExW(WH_GETMESSAGE, OnMessage, nullptr, Thread);
  if (Pump && (!Ran || Open || Held[0] && Wanted() != Hidden)) PostMessageW(Window, WM_NULL, Magic, 0);
}
// [lyprop] of the game, before its handler runs
static void Prop(uintptr_t self, uintptr_t tag) {
  Self = self; Thread = GetCurrentThreadId();
  char id[24], value[8];
  if (!ArtemisTags::Attr(tag, "id", id, sizeof(id)) || !ArtemisTags::Attr(tag, "alpha", value, sizeof(value))) return;
  Alpha *known = nullptr;
  for (unsigned i = 0; i < AlphaCount; i++) if (!strcmp(Alphas[i].id, id)) known = &Alphas[i];
  if (!known) { known = &Alphas[AlphaCount < 32 ? AlphaCount++ : AlphaNext++ % 32]; strcpy_s(known->id, id); }
  strcpy_s(known->value, value);
  if (!strcmp(Held, id)) Hidden = false; // the next Tick or piece hides it again
}
static void Tween(uintptr_t tag) {
  char id[24], param[12];
  if (ArtemisTags::Attr(tag, "id", id, sizeof(id)) && ArtemisTags::Attr(tag, "param", param, sizeof(param)) && !strcmp(param, "alpha") && !strcmp(id, Held)) { strcpy_s(Never, id); Release(); }
}
static void Gone(uintptr_t tag) {
  char id[24]; if (!ArtemisTags::Attr(tag, "id", id, sizeof(id)) || !*id) return;
  for (unsigned i = 0; i < AlphaCount;) if (ArtemisTags::Places::Under(Alphas[i].id, id)) Alphas[i] = Alphas[--AlphaCount]; else i++;
  if (ArtemisTags::Places::Under(Held, id)) { Held[0] = 0; Hidden = Open = false; }
  if (ArtemisTags::Places::Under(Refused, id)) Refused[0] = 0;
}
static void Forget() { Held[0] = Refused[0] = 0; Hidden = Open = false; AlphaCount = AlphaNext = 0; }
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
