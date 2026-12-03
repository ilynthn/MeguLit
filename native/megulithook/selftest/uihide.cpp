// SPDX-License-Identifier: GPL-3.0-or-later
// Self-test for ..\Il2cppUiHide.h outside a game: LunaHook's types and the il2cpp runtime are stand-ins (objects with a canvas
// renderer whose alpha is a plain float), the hide logic is the real header.
// Replays the order recorded from 星空鉄道とシロの旅 on 2026-12-03 (test pack combined-1203b, hook-events 08:18-08:19): the dialogue
// stream exists for the bridge only after its first text went out, so the first line of a new game is set before the stream is
// switched on and the embed function is never called for it. Build and run: run-uihide.cmd (PASS/FAIL per case, exit code = failures).
// The header is driven only the way the engine file (UnityEngine.cpp) drives it, so the same file builds against the header of a
// commit from before the fix (copy that Il2cppUiHide.h next to this folder's parent, or set the include path): there the first
// check after the stream is switched on fails, the line is still drawn.
#include <windows.h>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <cwchar>
#include <string>
#include <vector>
struct ThreadParam
{
  bool operator==(const ThreadParam &o) const { return processId == o.processId && addr == o.addr && ctx == o.ctx && ctx2 == o.ctx2; }
  DWORD processId;
  uint64_t addr, ctx, ctx2;
};
struct MonoString { void *klass, *monitor; int length; wchar_t chars[64]; };
static std::vector<ThreadParam> on; // the streams the bridge switched on
bool check_embed_able(const ThreadParam &tp) { for (auto &t : on) if (t == tp) return true; return false; }
static int lateLogs = 0;
namespace Msg { void Log(const char *f, ...) { if (strstr(f, "ToMe_UIHIDE late")) lateLogs++; } }
// What the engine file tells the hide after a set_text went out: which stream it went out on. A header from before the fix has no
// such entry and its engine file made no such call; this stand-in (any arguments, does nothing) is what is called then.
namespace Il2cppUiHide { inline void Sent(...) {} }
#ifndef UIHIDE_HEADER
#define UIHIDE_HEADER "../Il2cppUiHide.h"
#endif
#include UIHIDE_HEADER

// ---- a stand-in il2cpp world: components (a Text with a renderer and a transform), transforms with a parent and a named object
struct Obj { int kind; float alpha; Obj *renderer, *transform, *parent, *gameObject; MonoString name; };
enum { Component = 1, Renderer, Transform, GameObject };
static float boxed;
static void *ClassOf(void *o) { return o; }
static void *Parent(void *) { return nullptr; }
static void *Method(void *obj, const char *name, int) { // the name is the method; unknown names do not exist
  static const char *known[] = {"get_canvasRenderer", "GetAlpha", "SetAlpha", "get_transform", "get_parent", "get_gameObject", "get_name", "SetVerticesDirty"};
  for (auto k : known) if (!strcmp(k, name)) return (void *)k;
  return nullptr;
}
static void *Invoke(const void *method, void *obj, void **args, void **exc) {
  *exc = nullptr; auto o = (Obj *)obj; const char *m = (const char *)method;
  if (!strcmp(m, "get_canvasRenderer")) return o->renderer;
  if (!strcmp(m, "GetAlpha")) { boxed = o->alpha; return &boxed; }
  if (!strcmp(m, "SetAlpha")) { o->alpha = *(float *)args[0]; return nullptr; }
  if (!strcmp(m, "get_transform")) return o->transform;
  if (!strcmp(m, "get_parent")) return o->parent;
  if (!strcmp(m, "get_gameObject")) return o->gameObject;
  if (!strcmp(m, "get_name")) return &o->name;
  return nullptr;
}
static void *Unbox(void *b) { return b; }
static uint32_t GcNew(void *, bool) { return 1; }
static void GcFree(uint32_t) {}
static void *Icall(const char *) { return nullptr; }

struct Text { Obj component, renderer, transform, object; };
static void Make(Text &t, const wchar_t *name, Obj *window) {
  t = Text{};
  t.component.kind = Component; t.renderer.kind = Renderer; t.transform.kind = Transform; t.object.kind = GameObject;
  t.component.renderer = &t.renderer; t.component.transform = &t.transform; t.renderer.alpha = 1.f;
  t.transform.parent = window; t.transform.gameObject = &t.object;
  t.object.name.length = (int)wcslen(name); wcscpy_s(t.object.name.chars, name);
}
static int failures = 0;
static void Check(bool ok, const char *name) { printf("%s %s\n", ok ? "PASS" : "FAIL", name); if (!ok) failures++; }

// one set_text of the game, as UnityEngine.cpp runs it: the text hook sees the component (observed_text -> Saw), the line goes out on
// its stream (ObserveNaninovelDrop -> Sent, in trees that have it); with the stream switched on and the bridge answering, the embed
// function runs (uguiembed -> Hide)
static void SetText(Text &t, const ThreadParam &tp, bool bridgeHides) {
  Il2cppUiHide::Saw(&t.component);
  Il2cppUiHide::Sent(&t.component, tp);
  if (check_embed_able(tp) && bridgeHides) Il2cppUiHide::Hide(&t.component, tp);
}
static void Reset() { Il2cppUiHide::RestoreAll(); Il2cppUiHide::Seen.clear(); on.clear(); lateLogs = 0; }

int main() {
  Il2cppUiHide::A = {ClassOf, Method, Parent, Invoke, Unbox, GcNew, GcFree, Icall};
  InterlockedExchange(&Il2cppUiHide::On, 1);
  Obj windowT{Transform}, windowO{GameObject}; windowT.gameObject = &windowO; windowO.name.length = 13; wcscpy_s(windowO.name.chars, L"MessageWindow");
  Obj otherT{Transform}, otherO{GameObject}; otherT.gameObject = &otherO; otherO.name.length = 4; wcscpy_s(otherO.name.chars, L"Menu");
  const ThreadParam dialogue{1, 0x6f6f9630, 0x2ccf63, 0}, menu{1, 0x6f6f9630, 0x111111, 0};
  Text line, name, button;

  // 1. the recorded order: the first line (and its name plate) is set, the stream is switched on afterwards
  Reset(); Make(line, L"Text", &windowT); Make(name, L"NameText", &windowT); Make(button, L"Label", &otherT);
  SetText(name, menu, false); SetText(line, dialogue, false); SetText(button, menu, false);
  Il2cppUiHide::Frame();
  Check(line.renderer.alpha == 1.f, "before the stream is on, the first line is drawn by the game");
  on.push_back(dialogue);
  Il2cppUiHide::Frame();
  Check(line.renderer.alpha == 0.f, "the first line, set before its stream was switched on, is hidden once the stream is on");
  Check(name.renderer.alpha == 0.f, "its name plate in the same window is hidden with it");
  Check(button.renderer.alpha == 1.f, "a text of another window on another stream stays");
  Check(lateLogs == 1, "the late hide is reported once");
  Il2cppUiHide::Frame(); Il2cppUiHide::Frame();
  Check(line.renderer.alpha == 0.f && lateLogs == 1, "later frames keep it hidden and report nothing more");

  // 2. the next line goes the usual way (the bridge is asked and hides it): nothing late
  SetText(line, dialogue, true); Il2cppUiHide::Frame();
  Check(line.renderer.alpha == 0.f && lateLogs == 1, "the second line is hidden by the embed function, not late");

  // 3. the hide is paused (calibration) and switched on again: the line on screen comes back and is taken away again
  on.clear(); Il2cppUiHide::Frame();
  Check(line.renderer.alpha == 1.f && name.renderer.alpha == 1.f, "paused: the line and its name plate are drawn again");
  on.push_back(dialogue); Il2cppUiHide::Frame();
  Check(line.renderer.alpha == 0.f, "switched on again: the line the bridge had hidden is hidden again");

  // 4. a line the bridge was asked about and left as the game drew it is not hidden behind its back
  Reset(); Make(line, L"Text", &windowT); on.push_back(dialogue);
  SetText(line, dialogue, false); Il2cppUiHide::Frame(); Il2cppUiHide::Frame();
  Check(line.renderer.alpha == 1.f && lateLogs == 0, "a line set while the stream was on and left alone by the bridge stays");

  // 5. only the newest text of the stream is taken: an older component of the same stream keeps what it shows
  Reset(); Text old; Make(old, L"Text", &otherT); Make(line, L"Text", &windowT);
  SetText(old, dialogue, false); SetText(line, dialogue, false); on.push_back(dialogue); Il2cppUiHide::Frame();
  Check(line.renderer.alpha == 0.f && old.renderer.alpha == 1.f, "of two components on the stream, the one that set text last is hidden");

  // 6. a name plate alone is never taken for the dialogue line
  Reset(); Make(name, L"NameText", &windowT); SetText(name, dialogue, false); on.push_back(dialogue); Il2cppUiHide::Frame();
  Check(name.renderer.alpha == 1.f, "a name plate is not hidden as a line");

  // 7. the hide switched off for this game (draw.unityUiHide not set): nothing is recorded, nothing hidden
  Reset(); InterlockedExchange(&Il2cppUiHide::On, 0); Make(line, L"Text", &windowT);
  SetText(line, dialogue, false); on.push_back(dialogue); Il2cppUiHide::Frame();
  Check(line.renderer.alpha == 1.f, "without draw.unityUiHide nothing is hidden");
  InterlockedExchange(&Il2cppUiHide::On, 1);

  // 8. the bridge dies with the stream still switched on: main.cc calls BeforeDetach (the next frame gives everything back), then
  //    removes the hooks one by one while frames keep coming and the stream still counts as on. Nothing is hidden again.
  Il2cppUiHide::Restored = CreateEventW(nullptr, TRUE, TRUE, nullptr);
  auto detach = [] { HANDLE t = CreateThread(nullptr, 0, [](void *) -> DWORD { Il2cppUiHide::BeforeDetach(); return 0; }, nullptr, 0, nullptr);
                     for (int i = 0; i < 400 && WaitForSingleObject(t, 5) == WAIT_TIMEOUT; i++) Il2cppUiHide::Frame(); // the game keeps drawing frames
                     WaitForSingleObject(t, 2000); CloseHandle(t); };
  Reset(); Make(line, L"Text", &windowT); Make(name, L"NameText", &windowT); on.push_back(dialogue);
  SetText(name, menu, false); SetText(line, dialogue, true); Il2cppUiHide::Frame();
  Check(line.renderer.alpha == 0.f && name.renderer.alpha == 0.f, "before the detach the line and its name plate are hidden");
  detach();
  Check(line.renderer.alpha == 1.f && name.renderer.alpha == 1.f, "the detach gives the line and its name plate back");
  Il2cppUiHide::Frame(); Il2cppUiHide::Frame();
  Check(line.renderer.alpha == 1.f && name.renderer.alpha == 1.f, "frames while the hooks are being removed do not hide them again");
  // the same with a line that was waiting for its stream when the bridge died
  Reset(); Make(line, L"Text", &windowT); SetText(line, dialogue, false);
  detach(); on.push_back(dialogue); Il2cppUiHide::Frame(); Il2cppUiHide::Frame();
  Check(line.renderer.alpha == 1.f, "a line set before the detach is not hidden late after it");
  // hooks inserted again (a new bridge): a line set from then on is hidden as in case 1
  Reset(); Make(line, L"Text", &windowT); SetText(line, dialogue, false); on.push_back(dialogue); Il2cppUiHide::Frame();
  Check(line.renderer.alpha == 0.f, "after a detach, a line set in the new session is hidden once its stream is on");
  Reset();
  return failures;
}
