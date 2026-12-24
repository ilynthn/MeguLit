// SPDX-License-Identifier: GPL-3.0-or-later
// Self-test for ..\Il2cppUiHide.h outside a game: LunaHook's types and the il2cpp runtime are stand-ins (objects with a canvas
// renderer whose alpha is a plain float), the hide logic is the real header.
// Replays the order recorded from 星空鉄道とシロの旅 on 2026-12-03 (test pack combined-1203b, hook-events 08:18-08:19): the dialogue
// stream exists for the bridge only after its first text went out, so the first line of a new game is set before the stream is
// switched on and the embed function is never called for it. Build and run: run-uihide.cmd (PASS/FAIL per case, exit code = failures).
// The header is driven only the way the engine file (UnityEngine.cpp) drives it, so the same file builds against the header of a
// commit from before the fix (copy that Il2cppUiHide.h next to this folder's parent, or set the include path): there the first
// check after the stream is switched on fails, the line is still drawn.
// 2026-12-08 draw.unityNameHide (cases 9 on): the game's name plate while the dialogue line is hidden by write-back. Against a
// header from before it, build with /DUIHIDE_BEFORE_NAMES (the entries the engine file calls did not exist and it made no such
// calls): the name plate cases fail there, the plate is still drawn.
#include <windows.h>
#include <cstdarg>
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
static bool host_connected = true; // main.cc: a MeguLit is connected
static int lateLogs = 0;
static std::vector<std::wstring> wire; // the lines the hook says to the bridge on the choice wire (ToMe_NANICHOICE ...)
namespace Msg {
  void Log(const char *f, ...) { if (strstr(f, "ToMe_UIHIDE late")) lateLogs++; }
  void Log(const wchar_t *f, ...) { wchar_t line[600]; va_list a; va_start(a, f); _vsnwprintf_s(line, _TRUNCATE, f, a); va_end(a); wire.push_back(line); }
}
// What the engine file tells the hide after a set_text went out: which stream it went out on. A header from before the fix has no
// such entry and its engine file made no such call; this stand-in (any arguments, does nothing) is what is called then.
namespace Il2cppUiHide { inline void Sent(...) {} }
#ifndef UIHIDE_HEADER
#define UIHIDE_HEADER "../Il2cppUiHide.h"
#endif
#include "../UnityRoles.h"
#include UIHIDE_HEADER
#ifdef UIHIDE_BEFORE_NAMES
namespace Il2cppUiHide {
  static volatile LONG NameOn = 0;
  static void Saw(void *component, bool) { Saw(component); }
  inline void Written(...) {}
  inline void Met(...) {}
}
#endif

// ---- a stand-in il2cpp world: components (a Text with a renderer and a transform), transforms with a parent and a named object.
// klass / slots: what UnityRoles.h reads (the object's class with its named reference fields, the fields' values);
// tmp / textAlpha: a TextMeshPro text has an alpha of its own (TMP_Text.alpha) besides its renderer
struct Klass { const char *ns, *name; Klass *parent; const char *fields[4]; };
struct Obj { int kind; float alpha; Obj *renderer, *transform, *parent, *gameObject; MonoString name; Klass *klass; void *slots[4]; bool tmp; float textAlpha; bool stripped; float colour[4];
  // a label's place (UnityChoiceText.h): its rectangle and transform, its canvas, font size (an int in uGUI, a float in TextMeshPro), alignment
  float rect[4]; float matrix[16]; Obj *canvas; int renderMode; int fontPoints; float fontSize; int alignment; float preferredWidth; bool active; };
enum { Component = 1, Renderer, Transform, GameObject };
static float boxed;
static void *ClassOf(void *o) { return o; }
static void *Parent(void *) { return nullptr; }
static void *Method(void *obj, const char *name, int) { // the name is the method; unknown names do not exist
  static const char *known[] = {"get_canvasRenderer", "GetAlpha", "SetAlpha", "get_transform", "get_parent", "get_gameObject", "get_name", "SetVerticesDirty",
                                "get_rectTransform", "get_rect", "get_localToWorldMatrix", "get_canvas", "get_rootCanvas", "get_renderMode", "get_fontSize",
                                "get_alignment", "get_preferredWidth", "get_isActiveAndEnabled", "get_width", "get_height"};
  for (auto k : known) if (!strcmp(k, name)) return (void *)k;
  static const char *text[] = {"get_alpha", "set_alpha"}, *colour[] = {"get_color", "set_color"};
  if (((Obj *)obj)->tmp && !((Obj *)obj)->stripped) for (auto k : text) if (!strcmp(k, name)) return (void *)k;
  if (((Obj *)obj)->tmp) for (auto k : colour) if (!strcmp(k, name)) return (void *)k;
  return nullptr;
}
static void *Invoke(const void *method, void *obj, void **args, void **exc) {
  *exc = nullptr; auto o = (Obj *)obj; const char *m = (const char *)method;
  static int screen[2] = {800, 600};
  if (!strcmp(m, "get_width")) return &screen[0];
  if (!strcmp(m, "get_height")) return &screen[1];
  if (!strcmp(m, "get_rectTransform") || !strcmp(m, "get_rootCanvas")) return o;
  if (!strcmp(m, "get_rect")) return o->rect;
  if (!strcmp(m, "get_localToWorldMatrix")) return o->matrix;
  if (!strcmp(m, "get_canvas")) return o->canvas;
  if (!strcmp(m, "get_renderMode")) return &o->renderMode;
  if (!strcmp(m, "get_fontSize")) return o->tmp ? (void *)&o->fontSize : (void *)&o->fontPoints;
  if (!strcmp(m, "get_alignment")) return &o->alignment;
  if (!strcmp(m, "get_preferredWidth")) return &o->preferredWidth;
  if (!strcmp(m, "get_isActiveAndEnabled")) return &o->active;
  if (!strcmp(m, "get_canvasRenderer")) return o->renderer;
  if (!strcmp(m, "GetAlpha")) { boxed = o->alpha; return &boxed; }
  if (!strcmp(m, "SetAlpha")) { o->alpha = *(float *)args[0]; return nullptr; }
  if (!strcmp(m, "get_alpha")) { boxed = o->textAlpha; return &boxed; }
  if (!strcmp(m, "set_alpha")) { o->textAlpha = *(float *)args[0]; return nullptr; }
  if (!strcmp(m, "get_color")) return o->colour;
  if (!strcmp(m, "set_color")) { memcpy(o->colour, args[0], sizeof o->colour); return nullptr; }
  if (!strcmp(m, "get_transform")) return o->transform;
  if (!strcmp(m, "get_parent")) return o->parent;
  if (!strcmp(m, "get_gameObject")) return o->gameObject;
  if (!strcmp(m, "get_name")) return &o->name;
  return nullptr;
}
static void *Unbox(void *b) { return b; }
#ifdef UIHIDE_BEFORE_NAMES
typedef uint32_t Handle; // a header from before draw.unityNameHide kept the GC handle at 32 bits
#else
typedef uintptr_t Handle;
#endif
static Handle GcNew(void *, bool) { return 1; }
static void GcFree(Handle) {}
static void *Icall(const char *) { return nullptr; }
// the runtime as UnityRoles.h reads it: a field is its 1-based slot, a weak handle its 1-based entry (cleared = the object is gone)
static std::vector<void *> handles;
static void *MetaClass(void *o) { return ((Obj *)o)->klass; }
static void *MetaParent(void *k) { return ((Klass *)k)->parent; }
static void *MetaField(void *k, const char *name) {
  for (auto c = (Klass *)k; c; c = c->parent) for (int i = 0; i < 4; i++) if (c->fields[i] && !strcmp(c->fields[i], name)) return (void *)(intptr_t)(i + 1);
  return nullptr;
}
static int MetaOffset(void *f) { return (int)(offsetof(Obj, slots) + ((intptr_t)f - 1) * sizeof(void *)); }
static const char *MetaName(void *k) { return ((Klass *)k)->name; }
static const char *MetaSpace(void *k) { return ((Klass *)k)->ns; }
static uintptr_t dirtyHigh = 0; // a 32-bit export that leaves the upper half of rax set (Mono, 2026-12-08 live)
static uintptr_t MetaWeak(void *o, int) { handles.push_back(o); return handles.size() | dirtyHigh; }
static void *MetaTarget(uintptr_t h) { return h && h <= handles.size() ? handles[h - 1] : nullptr; }
static void MetaRelease(uintptr_t h) { if (h && h <= handles.size()) handles[h - 1] = nullptr; }
static Klass TextClass{"UnityEngine.UI", "Text"}, TmpBase{"TMPro", "TMP_Text"}, TmpClass{"TMPro", "TextMeshProUGUI", &TmpBase};
static Klass UtageWindow{"Utage", "AdvUguiMessageWindow", nullptr, {"text", "textPro", "nameText", "nameTextPro"}};
static Klass GameWindow{"Game", "MyMessageWindow", &UtageWindow}; // a game's own subclass keeps the framework's fields
static Klass UtageNovelText{"Utage", "TextMeshProNovelText", nullptr, {"textMeshPro"}};
static Klass UtageSelection{"Utage", "AdvUguiSelection", nullptr, {"text", "textMeshPro"}};

struct Text { Obj component, renderer, transform, object; };
static void Make(Text &t, const wchar_t *name, Obj *window) {
  t = Text{};
  t.component.kind = Component; t.renderer.kind = Renderer; t.transform.kind = Transform; t.object.kind = GameObject;
  t.component.renderer = &t.renderer; t.component.transform = &t.transform; t.renderer.alpha = 1.f;
  t.transform.parent = window; t.transform.gameObject = &t.object;
  t.object.name.length = (int)wcslen(name); wcscpy_s(t.object.name.chars, name);
  t.component.klass = &TextClass;
}
static void MakeTmp(Text &t, const wchar_t *name, Obj *window) { Make(t, name, window); t.component.klass = &TmpClass; t.component.tmp = true; t.component.textAlpha = 1.f; }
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
static void Reset() { Il2cppUiHide::RestoreAll(); Il2cppUiHide::Seen.clear(); on.clear(); lateLogs = 0; UnityRoles::Forget(); handles.clear(); }
// one text set of a game whose dialogue is hidden by write-back, as UnityEngine.cpp runs it: the text hook sees the component and
// whether the text has something to see (observed_text -> Saw); with the stream switched on and the bridge answering with a
// replacement, the embed function writes it back and tells the name hide (tmpembed / uguiembed / csharpembed -> Written)
static void WriteText(Text &t, const ThreadParam &tp, bool bridgeWrites, bool shows = true) {
  Il2cppUiHide::Saw(&t.component, shows);
  Il2cppUiHide::Sent(&t.component, tp);
  if (check_embed_able(tp) && bridgeWrites) Il2cppUiHide::Written(&t.component, tp);
}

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
  Check(name.renderer.alpha == 1.f, "the first line leaves its own name plate visible by default");
  Check(button.renderer.alpha == 1.f, "a text of another window on another stream stays");
  Check(lateLogs == 1, "the late hide is reported once");
  Il2cppUiHide::Frame(); Il2cppUiHide::Frame();
  Check(line.renderer.alpha == 0.f && lateLogs == 1, "later frames keep it hidden and report nothing more");

  // 2. the next line goes the usual way (the bridge is asked and hides it): nothing late
  SetText(line, dialogue, true); Il2cppUiHide::Frame();
  Check(line.renderer.alpha == 0.f && lateLogs == 1, "the second line is hidden by the embed function, not late");
  SetText(name, menu, false); Il2cppUiHide::Frame();
  Check(line.renderer.alpha == 0.f && name.renderer.alpha == 1.f, "a name set after its line stays visible");
  SetText(name, dialogue, true); Il2cppUiHide::Frame();
  Check(name.renderer.alpha == 1.f, "a name on the same stream is not a body component");
  InterlockedExchange(&Il2cppUiHide::NameOn, 1);
  SetText(line, dialogue, true); Il2cppUiHide::Frame();
  Check(line.renderer.alpha == 0.f && name.renderer.alpha == 0.f, "explicit name replacement hides both components");
  InterlockedExchange(&Il2cppUiHide::NameOn, 0);
  Il2cppUiHide::Frame();
  Check(line.renderer.alpha == 0.f && name.renderer.alpha == 1.f, "disabling name replacement restores just the name");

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
  InterlockedExchange(&Il2cppUiHide::NameOn, 1);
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
  Il2cppUiHide::Attached();
  Reset(); Make(line, L"Text", &windowT); SetText(line, dialogue, false); on.push_back(dialogue); Il2cppUiHide::Frame();
  Check(line.renderer.alpha == 0.f, "after a detach, a line set in the new session is hidden once its stream is on");
  Reset();

  // ---- draw.unityNameHide: the dialogue is hidden by write-back (unityUiHide off), the game's name plate with it
  UnityRoles::M = {MetaClass, MetaParent, MetaField, MetaOffset, MetaName, MetaSpace, MetaWeak, MetaTarget, MetaRelease};
  InterlockedExchange(&Il2cppUiHide::On, 0);
  InterlockedExchange(&Il2cppUiHide::NameOn, 1);
  // Two message windows of a framework. Their objects carry no telling names and the plates sit in panels of their own, so only
  // the framework's fields say which text is whose name plate.
  Obj panelAT{Transform}, panelAO{GameObject}, panelBT{Transform}, panelBO{GameObject}, bodyAT{Transform}, bodyAO{GameObject}, bodyBT{Transform}, bodyBO{GameObject};
  panelAT.gameObject = &panelAO; panelBT.gameObject = &panelBO; bodyAT.gameObject = &bodyAO; bodyBT.gameObject = &bodyBO;
  for (Obj *o : {&panelAO, &panelBO, &bodyAO, &bodyBO}) { o->name.length = 5; wcscpy_s(o->name.chars, L"Panel"); }
  Obj windowA{}, windowB{}, wrapper{};
  Text lineA, plateA, lineB, plateB, tmpPlate;
  auto utage = [&] {
    Reset();
    Make(lineA, L"Body", &bodyAT); Make(plateA, L"Label", &panelAT); Make(lineB, L"Body", &bodyBT); Make(plateB, L"Label", &panelBT);
    windowA = Obj{}; windowA.klass = &GameWindow; windowA.slots[0] = &lineA.component; windowA.slots[2] = &plateA.component;
    windowB = Obj{}; windowB.klass = &UtageWindow; windowB.slots[0] = &lineB.component; windowB.slots[2] = &plateB.component;
    on.push_back(dialogue);
  };
  const int UtageRow = 0;

  // 9. Utage's order (AdvUguiMessageWindow.OnTextChanged sets the name, then the text): the name plate goes with its written line
  utage();
  Il2cppUiHide::Met(&windowA, UtageRow); WriteText(plateA, menu, false); WriteText(lineA, dialogue, true);
  Il2cppUiHide::Met(&windowB, UtageRow); WriteText(plateB, menu, false);
  Il2cppUiHide::Frame();
  Check(plateA.renderer.alpha == 0.f, "written back: the name plate the framework's field names is hidden with its line");
  Check(lineA.renderer.alpha == 1.f, "written back: the line's own renderer is not touched (its text is the bridge's)");
  Check(plateB.renderer.alpha == 1.f && lineB.renderer.alpha == 1.f, "another message window's name plate stays");
  // the next line of the same speaker: the game sets the bridge's replacement again from inside its setter (nothing to see)
  WriteText(lineA, dialogue, false, false); Il2cppUiHide::Frame();
  Check(plateA.renderer.alpha == 0.f, "the replacement set again by the game's own setter is no new line: the name stays hidden");
  // a new speaker: the name is set first, while the previous line still counts as hidden
  WriteText(plateA, menu, false);
  Check(plateA.renderer.alpha == 0.f, "a name set for the next line is hidden at once, before a frame is drawn");
  // a line the bridge leaves as the game drew it (a skip burst): its name plate is the game's again
  WriteText(lineA, dialogue, false); Il2cppUiHide::Frame();
  Check(plateA.renderer.alpha == 1.f, "a line left as the game drew it gets its name plate back");
  WriteText(lineA, dialogue, true); Il2cppUiHide::Frame();
  Check(plateA.renderer.alpha == 0.f, "the next written line hides the name plate again");
  // the hide is switched off
  on.clear(); Il2cppUiHide::Frame();
  Check(plateA.renderer.alpha == 1.f, "switched off: the name plate is drawn again");
  WriteText(plateA, menu, false); Il2cppUiHide::Frame();
  Check(plateA.renderer.alpha == 1.f, "switched off: a name set afterwards is not hidden for a line of before");

  // 10. a TextMeshPro plate behind Utage's wrapper (nameTextPro -> TextMeshProNovelText.textMeshPro): hidden by its own alpha
  utage();
  MakeTmp(tmpPlate, L"Label", &panelAT);
  wrapper = Obj{}; wrapper.klass = &UtageNovelText; wrapper.slots[0] = &tmpPlate.component;
  windowA.slots[2] = nullptr; windowA.slots[3] = &wrapper;
  Il2cppUiHide::Met(&windowA, UtageRow); WriteText(tmpPlate, menu, false); WriteText(lineA, dialogue, true); Il2cppUiHide::Frame();
  Check(tmpPlate.component.textAlpha == 0.f, "a TextMeshPro name plate is hidden through its own alpha");
  Check(tmpPlate.renderer.alpha == 1.f, "its CanvasRenderer (one mesh of several) is left alone");
  tmpPlate.component.textAlpha = 0.8f; Il2cppUiHide::Frame(); // the game sets the speaker's colour for the next line
  Check(tmpPlate.component.textAlpha == 0.f, "a colour the game sets on the hidden plate does not show it");
  on.clear(); Il2cppUiHide::Frame();
  Check(tmpPlate.component.textAlpha == 0.8f, "switched off: the plate gets the game's latest alpha back");

  // 10b. a build that stripped TMP_Text.alpha: the plate is hidden through the alpha of its colour, the colour itself is kept
  utage();
  MakeTmp(tmpPlate, L"Label", &panelAT); tmpPlate.component.stripped = true;
  const float pink[4] = {1.f, .5f, .7f, 1.f}; memcpy(tmpPlate.component.colour, pink, sizeof pink);
  wrapper = Obj{}; wrapper.klass = &UtageNovelText; wrapper.slots[0] = &tmpPlate.component;
  windowA.slots[2] = nullptr; windowA.slots[3] = &wrapper;
  Il2cppUiHide::Met(&windowA, UtageRow); WriteText(lineA, dialogue, true); Il2cppUiHide::Frame();
  Check(tmpPlate.component.colour[3] == 0.f && tmpPlate.component.colour[1] == .5f, "without TMP_Text.alpha the plate is hidden through its colour's alpha");
  Check(tmpPlate.renderer.alpha == 1.f, "and still not through the single CanvasRenderer");
  on.clear(); Il2cppUiHide::Frame();
  Check(tmpPlate.component.colour[3] == 1.f && tmpPlate.component.colour[2] == .7f, "switched off: the colour has its alpha back");

  // 11. a plate the framework holds but whose text was never set through a hooked setter is still found through the field
  utage();
  Il2cppUiHide::Met(&windowA, UtageRow); WriteText(lineA, dialogue, true); Il2cppUiHide::Frame();
  Check(plateA.renderer.alpha == 0.f, "the owner's name field is enough: the plate needs no text set of its own");

  // 11b. the framework names its plate: a label of the same panel that is merely called like a name is not taken with the line
  utage();
  Text label; Make(label, L"NameLabel", &bodyAT);
  Il2cppUiHide::Met(&windowA, UtageRow); WriteText(label, menu, false); WriteText(lineA, dialogue, true); WriteText(label, menu, false); Il2cppUiHide::Frame();
  Check(label.renderer.alpha == 1.f && plateA.renderer.alpha == 0.f, "with the owner's own name field, only that plate is hidden");
  // 11c. an owner whose name field is empty (a game that draws its plate itself) falls back to the object-name rule
  utage();
  windowA.slots[2] = nullptr; Make(label, L"SpeakerName", &bodyAT);
  Il2cppUiHide::Met(&windowA, UtageRow); WriteText(label, menu, false); WriteText(lineA, dialogue, true); Il2cppUiHide::Frame();
  Check(label.renderer.alpha == 0.f, "an owner without a name field of its own: a plate named like one in the line's window is hidden");

  // 12. no framework: the object-name rule and the shared window, as the uGUI hide always did
  Reset(); on.push_back(dialogue);
  Make(line, L"Text", &windowT); MakeTmp(name, L"NameText", &windowT); Make(button, L"Label", &otherT);
  WriteText(name, menu, false); WriteText(button, menu, false); WriteText(line, dialogue, true); Il2cppUiHide::Frame();
  Check(name.component.textAlpha == 0.f, "without a framework row, a plate named like one in the line's window is hidden");
  Check(button.renderer.alpha == 1.f && line.renderer.alpha == 1.f, "a label of another window and the line itself stay");

  // 13. a framework owner the game destroyed is forgotten: its fields are never read again
  utage();
  Il2cppUiHide::Met(&windowA, UtageRow);
  for (auto &h : handles) if (h == &windowA) h = nullptr;
  WriteText(lineA, dialogue, true); Il2cppUiHide::Frame();
  Check(plateA.renderer.alpha == 1.f, "after its owner is gone, a plate with no telling name is nobody's name plate");

  // 14. the kernel default (draw.unityNameHide not set): the write-back path hides nothing and records nothing
  utage(); InterlockedExchange(&Il2cppUiHide::NameOn, 0);
  Il2cppUiHide::Met(&windowA, UtageRow); WriteText(plateA, menu, false); WriteText(lineA, dialogue, true); Il2cppUiHide::Frame();
  Check(plateA.renderer.alpha == 1.f && Il2cppUiHide::Seen.empty(), "without draw.unityNameHide the name plate stays and nothing is watched");
  InterlockedExchange(&Il2cppUiHide::NameOn, 1);

  // 14b. Mono's 32-bit handles: the upper half of the returned register is not part of the handle
#ifndef UIHIDE_BEFORE_NAMES
  utage(); UnityRoles::M.narrow = true; dirtyHigh = (uintptr_t)0x281 << 32;
  Il2cppUiHide::Met(&windowA, UtageRow); WriteText(plateA, menu, false); WriteText(lineA, dialogue, true);
  Il2cppUiHide::Met(&windowA, UtageRow); WriteText(lineA, dialogue, true); Il2cppUiHide::Frame();
  Check(plateA.renderer.alpha == 0.f, "a 32-bit handle with garbage above it still finds its owner the next time");
  UnityRoles::M.narrow = false; dirtyHigh = 0;
#endif

  // 15. the bridge dies while a name plate is hidden: the detach gives it back and later frames leave it
  utage();
  Il2cppUiHide::Met(&windowA, UtageRow); WriteText(plateA, menu, false); WriteText(lineA, dialogue, true); Il2cppUiHide::Frame();
  Check(plateA.renderer.alpha == 0.f, "before the detach the name plate is hidden");
  detach();
  Il2cppUiHide::Frame(); Il2cppUiHide::Frame();
  Check(plateA.renderer.alpha == 1.f, "the detach gives the name plate back and frames after it do not hide it again");
  Il2cppUiHide::Attached();
  Reset();

  // ---- the choice labels (UnityChoiceText.h): told on the choice wire with their place; hidden only when the diff asks
  using UnityChoiceText::Estimate;
  // 16. the estimate: two full-width characters centred in a 200 x 40 label at 20 units are two cells of one em around the middle
  {
    auto cells = Estimate(L"はい", {-100, -20, 200, 40}, 20, 0, 1, 1);
    Check(cells.size() == 2 && cells[0].x0 == -20 && cells[0].x1 == 0 && cells[1].x1 == 20 && cells[0].y0 == -10 && cells[0].y1 == 10, "estimate: centred text, one em per full-width character");
    cells = Estimate(L"<b>OK</b> 了", {0, 0, 100, 30}, 20, 0, 0, 0);
    Check(cells.size() == 4 && cells[0].x0 == 0 && cells[0].x1 == 10 && cells[3].x0 == 30 && cells[3].x1 == 50 && cells[0].y1 == 30, "estimate: tags are no characters, half-width takes half an em, top left");
    cells = Estimate(L"はい", {0, 0, 100, 30}, 20, 30, 2, 2);
    Check(cells.size() == 2 && cells[0].x0 == 70 && cells[1].x1 == 100 && cells[0].y0 == 0, "estimate: the preferred width scales the cells, right and bottom aligned");
    int h = -1, v = -1;
    UnityChoiceText::Alignment(true, 0x202, h, v); bool ok = h == 1 && v == 1;
    UnityChoiceText::Alignment(false, 5, h, v); ok = ok && h == 2 && v == 1;
    Check(ok, "alignment: TextMeshPro's flags and uGUI's anchor give the same start / middle / end");
  }
  // 17. Utage's option: AdvUguiSelection.Init runs (the owner is met), then the label's text is set
  const int SelectionRow = 3;
  Obj canvas{}, selection{}, screenClass{};
  Text option;
  auto choice = [&] {
    Reset(); wire.clear(); while (!Il2cppUiHide::Choices.empty()) Il2cppUiHide::ChoiceDrop(0); wire.clear();
    Il2cppUiHide::ScreenClass = &screenClass; Il2cppUiHide::ChoiceNext = 0;
    Make(option, L"Text", &otherT);
    Obj &c = option.component;
    const float rect[4] = {-100, -20, 200, 40}, identity[16] = {1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 400, 300, 0, 1};
    memcpy(c.rect, rect, sizeof rect); memcpy(c.matrix, identity, sizeof identity);
    c.canvas = &canvas; c.fontPoints = 20; c.preferredWidth = 40; c.alignment = 4; c.active = true;
    selection = Obj{}; selection.klass = &UtageSelection; selection.slots[0] = &c;
    on.push_back(dialogue);
  };
  auto said = [&](const wchar_t *part) { for (auto &l : wire) if (l.find(part) != std::wstring::npos) return true; return false; };
  wchar_t id[32]; swprintf_s(id, L"%p", (void *)&option.component);
  InterlockedExchange(&Il2cppUiHide::ChoiceBoxes, 1);
  choice();
  Il2cppUiHide::Met(&selection, SelectionRow);
  Il2cppUiHide::ChoiceSet(&option.component, L"はい", 2);
  Check(wire.size() == 1 && wire[0] == std::wstring(L"ToMe_NANICHOICE add\t55\t") + id + L"\tはい", "an option's text is told once, on the panel of the game's options");
  Il2cppUiHide::Frame();
  Check(said((std::wstring(L"ToMe_NANICHOICE box\t55\t") + id + L"\t800\t600\t300,280,500,320\t20\t0\t2\t380,290,400,310;400,290,420,310").c_str()), "its place: the label's rectangle and one box per character on screen");
  Check(option.renderer.alpha == 1.f, "reported only: the label is drawn by the game");
  size_t lines = wire.size(); Il2cppUiHide::ChoiceNext = 0; Il2cppUiHide::Frame();
  Check(wire.size() == lines, "a label that did not move is not told again");
  Il2cppUiHide::ChoiceSet(&button.component, L"設定", 2);
  Check(wire.size() == lines, "a text no framework row names as an option is not told");
  option.component.active = false; Il2cppUiHide::ChoiceNext = 0; Il2cppUiHide::Frame();
  Check(said((std::wstring(L"ToMe_NANICHOICE remove\t55\t") + id).c_str()) && said(L"ToMe_NANICHOICE clear\t55"), "a label the game switched off is taken back, and the panel with the last one");

  // 18. draw.unityChoiceHide: the label draws nothing while the dialogue stream is switched on, and comes back with it
  InterlockedExchange(&Il2cppUiHide::ChoiceHide, 1);
  choice();
  Make(line, L"Text", &windowT);
  Il2cppUiHide::Met(&selection, SelectionRow);
  Il2cppUiHide::ChoiceSet(&option.component, L"はい", 2);
  Il2cppUiHide::Frame();
  Check(option.renderer.alpha == 0.f, "hide mode also covers choices before the first dialogue");
  WriteText(line, dialogue, true); Il2cppUiHide::ChoiceNext = 0; Il2cppUiHide::Frame();
  Check(option.renderer.alpha == 0.f, "with the dialogue hidden, the option's label draws nothing");
  Check(said(L"ToMe_NANICHOICE box"), "and its place is still told, for the reader to draw it there");
  option.component.preferredWidth = 400; Il2cppUiHide::ChoiceNext = 0; Il2cppUiHide::Frame();
  Check(option.renderer.alpha == 1.f && said(L"ToMe_NANICHOICE lost"), "a wrapped option keeps the game's label when single-line boxes no longer fit");
  on.clear(); Il2cppUiHide::ChoiceHide = 0; Il2cppUiHide::ChoiceNext = 0; Il2cppUiHide::Frame();
  Check(option.renderer.alpha == 1.f, "switched off: the label is drawn again");
  // 19. a label Naninovel's own reader tells: hidden the same way, never told a second time
  choice();
  Make(line, L"Text", &windowT);
  WriteText(line, dialogue, true);
  Il2cppUiHide::ChoiceHide = 1; Il2cppUiHide::ChoiceLabel(&option.component, &selection, L"A", L"yes"); Il2cppUiHide::ChoiceNext = 0; Il2cppUiHide::Frame();
  Check(option.renderer.alpha == 0.f && said(L"ToMe_NANICHOICE covered"), "a label another reader places is hidden with the dialogue and not told again");
  option.component.active = false; Il2cppUiHide::ChoiceNext = 0; Il2cppUiHide::Frame();
  Check(option.renderer.alpha == 1.f && said(L"ToMe_NANICHOICE uncovered") && Il2cppUiHide::Choices.empty(), "it is given back when the game switches it off");
  InterlockedExchange(&Il2cppUiHide::ChoiceHide, 0);
  InterlockedExchange(&Il2cppUiHide::ChoiceBoxes, 0);
  choice();
  Il2cppUiHide::Met(&selection, SelectionRow);
  Il2cppUiHide::ChoiceSet(&option.component, L"はい", 2); Il2cppUiHide::Frame();
  Check(wire.empty() && option.renderer.alpha == 1.f, "the kernel default: nothing is told and nothing hidden");
  Reset();
  MakeTmp(tmpPlate, L"BacklogMessage", &panelAT);
  Il2cppUiHide::BacklogHide = 1;
  Check(Il2cppUiHide::CoverBacklog(&tmpPlate.component) && tmpPlate.component.textAlpha == 0.f, "the measured history label draws nothing");
  Il2cppUiHide::ReleaseBacklog();
  Check(tmpPlate.component.textAlpha == 1.f, "a history label outside the viewport is restored");
  tmpPlate.component.textAlpha = 0.f;
  Check(!Il2cppUiHide::CoverBacklog(&tmpPlate.component), "inactive history labels are not copied to the reader");
  Il2cppUiHide::BacklogHide = 0;
  return failures;
}
