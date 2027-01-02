// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once
#include "ControlWait.h"
// MeguLit 2026-12-01 (星空鉄道とシロの旅, Unity IL2CPP 32-bit, Utage): hiding a uGUI dialogue without touching its text.
// When this game's diff turns draw.unityUiHide on (control file %TEMP%\MeguLit\draw\<pid>.txt, "#cfg ... unityUiHide=1",
// core/engine-draw.cjs), the UnityEngine.UI.Text.set_text stream the bridge switched on for replacement is not written
// back. Instead the component's CanvasRenderer draws nothing (the name plate only with unityNameHide): alpha 0
// (CanvasRenderer.SetAlpha), or culled (CanvasRenderer.cull) where the build stripped the alpha calls (星空列车 keeps only cull).
// The value each renderer had is kept and given back when the bridge switches the stream off, the host goes away, or the hook
// is detached. Main thread: the set_text hook (UnityEngine.cpp) and one hook on UnityEngine.UI.CanvasUpdateRegistry.PerformUpdate,
// which Unity runs once per frame. Only exported il2cpp_* functions and the game's own internal calls are called (cdecl).
//
// 2026-12-08 draw.unityNameHide ("#cfg ... unityNameHide=1"): the name plate alone, for the games whose dialogue is hidden by
// having its text written back (TextMeshPro and uGUI, Mono and IL2CPP). The reader draws its own speaker plate above its line
// while the game's text is hidden (core HookNative.speakerPlate), so the game's plate under it showed the original name twice
// over. While the bridge has the dialogue line written back (Written, from the embed functions of UnityEngine.cpp), the name
// plate of the same message window draws nothing; it comes back when the stream is switched off, when the game draws a line the
// bridge left alone, and on detach. Which component is the name plate: the framework's own field (UnityRoles.h), else the
// object-name rule below. A TextMeshPro plate is hidden through its own alpha (TMP_Text.alpha), which reaches the sub-meshes a
// fallback font adds; a uGUI plate through its CanvasRenderer as before. Mono games get the same calls from the mono_* exports.
#include <windows.h>
#include <algorithm>
#include <cstring>
#include <cwchar>
#include <string>
#include <vector>
#include "UnityRoles.h"
#include "UnityChoiceText.h"

bool check_embed_able(const ThreadParam &tp);

namespace Il2cppUiHide
{
  typedef void *(*class_of_t)(void *);
  typedef void *(*method_t)(void *, const char *, int);
  typedef void *(*invoke_t)(const void *, void *, void **, void **);
  typedef void *(*unbox_t)(void *);
  // a GC handle is 32 bits in Mono and in older IL2CPP, pointer-sized in newer IL2CPP: kept at pointer width (the low half is
  // all there is where the runtime returns 32 bits)
  typedef uintptr_t (*gc_new_t)(void *, bool);
  typedef void (*gc_free_t)(uintptr_t);
  typedef void *(*parent_t)(void *);
  typedef void *(*icall_t)(const char *);
  struct Api { class_of_t class_of; method_t method; parent_t parent; invoke_t invoke; unbox_t unbox; gc_new_t gc_new; gc_free_t gc_free; icall_t icall; };
  static Api A{};
  static bool GcNarrow = false; // Mono: 32-bit handles, the upper half of the returned register is not part of it
  static uintptr_t Keep(void *obj) { uintptr_t h = A.gc_new(obj, false); return GcNarrow ? (uint32_t)h : h; }
  static volatile LONG Armed = 0, On = 0, NameOn = 0, ChoiceBoxes = 0, ChoiceHide = 0, BacklogHide = 0, Detaching = 0, HooksGone = 0;
  /* draw.unityLines: the dialogue component itself is followed, hidden and told with its characters' places (UnityLines.h).
     LinesHide: the reader hides the game's text now */
  static volatile LONG LinesOn = 0, LinesHide = 0;
  static bool Lines() { return A.invoke && LinesOn; }
  static volatile LONG FairyRead = 0; // draw.unityComponents 'fairygui': UnityEngine.cpp fairygui_text reads FairyGUI.TextField.set_text
  static HANDLE Restored = nullptr;
  static bool (*InstallFrame)() = nullptr; // UnityEngine.cpp: the per-frame hook, made the first time this game asks for the hide
  static void (*InstallOwners)() = nullptr; // UnityEngine.cpp: the framework owner hooks (UnityRoles.h), made the first time this game asks for the name hide

  /* tp, known: the stream this component's last text went out on (Sent). late: that text was set while the stream was not switched on,
     so the bridge was never asked about it. hidden: the bridge had it hidden (Hide). order: newest text has the highest.
     epoch: the hook session the text was set in (Epoch); a detach ends the session, and what was set before it is never hidden late.
     owner: the framework component that holds this text in a field (UnityRoles.h), nullptr when no framework row knows it.
     weak: a handle without a target once the runtime took the component's memory back (0: a runtime without such handles). */
  struct Plate { void *component; bool name; ThreadParam tp; bool known; bool late; bool hidden; unsigned order; LONG epoch; void *owner; uintptr_t weak; };
  /* line: the dialogue component a name plate was hidden with. way: 0 the CanvasRenderer (alpha or cull), 1 the TextMeshPro alpha,
     2 the alpha of the TextMeshPro colour (a build that stripped TMP_Text.alpha). */
  struct Hidden { void *component; void *renderer; uintptr_t handle; float saved; bool name; void *line; int way; };
  static std::vector<Plate> Seen;      // components whose text was set, newest last (main thread only)
  static std::vector<Hidden> Shown;    // renderers drawn at alpha 0 (main thread only)
  static ThreadParam Stream{};         // the stream the bridge switched on when the dialogue was hidden
  static bool HaveStream = false;
  static void *LastSeen = nullptr;     // the component of the set_text call that is running (Saw -> Sent, main thread)
  static unsigned Order = 0;
  /* Counts the detaches (BeforeDetach, any thread). When the host goes away without switching the stream off (the bridge died), main.cc
     gives every renderer back and then removes the hooks one by one, with the stream still marked on until the end; a frame in
     between must not hide a line again that nothing would ever give back. */
  static volatile LONG Epoch = 0;

  static const char *Why = ""; // the last Call that gave nothing, for the diagnostics
  template <class T> static bool Get(HMODULE m, const char *n, T &f) { f = (T)GetProcAddress(m, n); return f != nullptr; }

  // il2cpp_class_get_method_from_name looks at one class only: the base classes are walked here (Text -> Graphic)
  static void *Find(void *obj, const char *name, int count)
  {
    for (void *k = A.class_of(obj); k; k = A.parent(k))
      if (void *m = A.method(k, name, count)) return m;
    return nullptr;
  }
  // A method of the object's class or a base class; nullptr on any managed exception
  static void *Call(void *obj, const char *name, void **args = nullptr, int count = 0)
  {
    if (!obj) { Why = "null object"; return nullptr; }
    void *method = Find(obj, name, count);
    if (!method) { Why = "no method"; return nullptr; }
    void *exc = nullptr;
    void *r = A.invoke(method, obj, args, &exc);
    Why = exc ? "managed exception" : (r ? "" : "null result");
    return exc ? nullptr : r;
  }
  // How the renderer is hidden. A game's build strips what its own code never calls (星空列车: CanvasRenderer.GetAlpha has neither
  // a managed wrapper nor a registered internal call), so the first renderer decides, in this order: alpha through the managed
  // methods, alpha through the internal calls, CanvasRenderer.cull (the renderer draws nothing while culled) likewise. The value
  // kept is the renderer's own (its alpha, or whether it was culled) and is what it gets back.
  enum Way { Unknown, AlphaMethods, AlphaCalls, CullMethods, CullCalls, NoWay };
  static Way How = Unknown;
  static float HiddenValue = 0.f; // alpha 0, or cull 1
  static void *GetMethod = nullptr, *SetMethod = nullptr;
  typedef float (*get_alpha_t)(void *);
  typedef void (*set_alpha_t)(void *, float);
  typedef bool (*get_cull_t)(void *);
  typedef void (*set_cull_t)(void *, bool);
  static void *GetCall = nullptr, *SetCall = nullptr;
  static const char *WayName() { return How == AlphaMethods ? "alpha (methods)" : How == AlphaCalls ? "alpha (internal calls)" : How == CullMethods ? "cull (methods)" : How == CullCalls ? "cull (internal calls)" : "none"; }
  static void Choose(void *renderer)
  {
    if (How != Unknown) return;
    if ((GetMethod = Find(renderer, "GetAlpha", 0)) && (SetMethod = Find(renderer, "SetAlpha", 1))) How = AlphaMethods;
    else if (A.icall && (GetCall = A.icall("UnityEngine.CanvasRenderer::GetAlpha()")) && (SetCall = A.icall("UnityEngine.CanvasRenderer::SetAlpha(System.Single)"))) How = AlphaCalls;
    else if ((GetMethod = Find(renderer, "get_cull", 0)) && (SetMethod = Find(renderer, "set_cull", 1))) How = CullMethods;
    else if (A.icall && (GetCall = A.icall("UnityEngine.CanvasRenderer::get_cull()")) && (SetCall = A.icall("UnityEngine.CanvasRenderer::set_cull(System.Boolean)"))) How = CullCalls;
    else How = NoWay;
    HiddenValue = How == CullMethods || How == CullCalls ? 1.f : 0.f;
    Msg::Log("ToMe_UIHIDE way %s", WayName());
  }
  // An internal call on a destroyed object raises a managed exception (a C++ exception); the handler here ends it
  static bool CallGet(void *renderer, float &out)
  {
    __try
    {
      if (How == AlphaCalls) out = ((get_alpha_t)GetCall)(renderer);
      else out = ((get_cull_t)GetCall)(renderer) ? 1.f : 0.f;
      return true;
    }
    __except (EXCEPTION_EXECUTE_HANDLER) { Why = "internal call raised"; return false; }
  }
  static bool CallSet(void *renderer, float v)
  {
    __try
    {
      if (How == AlphaCalls) ((set_alpha_t)SetCall)(renderer, v);
      else ((set_cull_t)SetCall)(renderer, v != 0.f);
      return true;
    }
    __except (EXCEPTION_EXECUTE_HANDLER) { Why = "internal call raised"; return false; }
  }
  static bool Alpha(void *renderer, float &out)
  {
    if (!renderer) return false;
    Choose(renderer);
    if (How == AlphaCalls || How == CullCalls) return CallGet(renderer, out);
    if (How != AlphaMethods && How != CullMethods) { Why = "no way to hide"; return false; }
    void *exc = nullptr, *boxed = A.invoke(GetMethod, renderer, nullptr, &exc);
    if (exc || !boxed) { Why = "managed exception"; return false; }
    out = How == AlphaMethods ? *(float *)A.unbox(boxed) : (*(bool *)A.unbox(boxed) ? 1.f : 0.f);
    return true;
  }
  static bool SetAlpha(void *renderer, float v)
  {
    if (!renderer) return false;
    if (How == AlphaCalls || How == CullCalls) return CallSet(renderer, v);
    if (How != AlphaMethods && How != CullMethods) return false;
    bool cull = v != 0.f;
    void *args[1] = {How == AlphaMethods ? (void *)&v : (void *)&cull};
    void *exc = nullptr;
    A.invoke(SetMethod, renderer, args, &exc);
    return exc == nullptr;
  }
  static std::wstring NameOf(void *obj)
  {
    auto s = (MonoString *)Call(obj, "get_name");
    return s ? std::wstring((const wchar_t *)s->chars, (size_t)s->length) : std::wstring();
  }
  // The transforms above a component (its parent first), at most depth of them
  static std::vector<void *> Above(void *component, int depth)
  {
    std::vector<void *> out;
    void *t = Call(Call(component, "get_transform"), "get_parent");
    for (int d = 0; t && d < depth; d++) { out.push_back(t); t = Call(t, "get_parent"); }
    return out;
  }
  // A name plate: the object or one of the two above it is called name / speaker / author (the Unity plugins' rule)
  static bool NamePlate(void *component)
  {
    void *t = Call(component, "get_transform");
    for (int d = 0; t && d < 3; d++)
    {
      std::wstring n = NameOf(Call(t, "get_gameObject"));
      for (auto &c : n) c = towlower(c);
      if (n.find(L"name") != std::wstring::npos || n.find(L"speaker") != std::wstring::npos || n.find(L"author") != std::wstring::npos) return true;
      t = Call(t, "get_parent");
    }
    return false;
  }
  static bool SameWindow(void *dialogue, void *plate)
  {
    auto a = Above(dialogue, 3), b = Above(plate, 4);
    for (void *x : a) for (void *y : b) if (x == y) return true;
    return false;
  }
  // What the framework says of this component (UnityRoles.h) comes first; a text no framework row holds keeps the object-name rule
  static bool IsName(void *component, void *&owner)
  {
    auto found = UnityRoles::RoleOf(component);
    owner = found.owner;
    if (found.role == UnityRoles::Name) return true;
    if (found.role == UnityRoles::Line) return false;
    return NamePlate(component);
  }
  // A name plate belongs to a dialogue line when one framework owner holds both. A line whose owner names its own plate takes
  // no other text with it (a label merely called like a name stays); without that, the plate is one that shares the line's window.
  static bool Belongs(const Plate &line, const Plate &plate)
  {
    if (line.owner && plate.owner) return line.owner == plate.owner;
    if (line.owner && !UnityRoles::NamesOf(line.owner).empty()) return false;
    return SameWindow(line.component, plate.component);
  }
  // TextMeshPro: TMP_Text.alpha. A CanvasRenderer is one mesh only, and a name in a fallback font is drawn by sub-meshes.
  static bool TmpAlpha(void *component, float &out)
  {
    void *method = Find(component, "get_alpha", 0);
    if (!method) return false;
    void *exc = nullptr, *boxed = A.invoke(method, component, nullptr, &exc);
    if (exc || !boxed) { Why = "managed exception"; return false; }
    out = *(float *)A.unbox(boxed);
    return true;
  }
  static bool SetTmpAlpha(void *component, float v)
  {
    void *method = Find(component, "set_alpha", 1);
    if (!method) return false;
    void *args[1] = {&v};
    void *exc = nullptr;
    A.invoke(method, component, args, &exc);
    return exc == nullptr;
  }
  // A build strips what the game never calls, TMP_Text.alpha included; Graphic.color stays (TextMeshPro overrides it and every
  // tint goes through it). Only for a TextMeshPro text: a uGUI text is one mesh and keeps the CanvasRenderer way.
  struct Rgba { float r, g, b, a; };
  static bool IsTmp(void *component)
  {
    auto &M = UnityRoles::M;
    if (!M.class_of || !M.parent || !M.class_name) return false;
    for (void *k = M.class_of(component); k; k = M.parent(k))
    {
      const char *name = M.class_name(k);
      if (name && !strcmp(name, "TMP_Text")) return true;
    }
    return false;
  }
  static bool TmpColor(void *component, Rgba &out)
  {
    void *method = Find(component, "get_color", 0);
    if (!method) return false;
    void *exc = nullptr, *boxed = A.invoke(method, component, nullptr, &exc);
    if (exc || !boxed) { Why = "managed exception"; return false; }
    out = *(Rgba *)A.unbox(boxed);
    return true;
  }
  static bool SetTmpColor(void *component, Rgba v)
  {
    void *method = Find(component, "set_color", 1);
    if (!method) return false;
    void *args[1] = {&v};
    void *exc = nullptr;
    A.invoke(method, component, args, &exc);
    return exc == nullptr;
  }
  // the alpha a hidden text has now, by its way (1 or 2)
  static bool TextAlpha(const Hidden &h, float &out)
  {
    if (h.way == 1) return TmpAlpha(h.component, out);
    Rgba c{};
    if (!TmpColor(h.component, c)) return false;
    out = c.a;
    return true;
  }
  static bool SetTextAlpha(const Hidden &h, float v)
  {
    if (h.way == 1) return SetTmpAlpha(h.component, v);
    Rgba c{};
    if (!TmpColor(h.component, c)) return false;
    c.a = v;
    return SetTmpColor(h.component, c);
  }
  static bool IsShown(void *component) { for (auto &h : Shown) if (h.component == component) return true; return false; }
  static void HideOne(void *component, bool name, void *line = nullptr, std::vector<Hidden> &hidden = Shown)
  {
    for (const auto &h : hidden) if (h.component == component) return;
    float saved = 1.f;
    if (name)
    {
      Rgba colour{};
      const int way = TmpAlpha(component, saved) ? 1 : IsTmp(component) && TmpColor(component, colour) ? 2 : 0;
      if (way)
      {
        if (way == 2) saved = colour.a;
        Hidden h{component, nullptr, Keep(component), saved, name, line, way};
        if (!SetTextAlpha(h, 0.f)) { A.gc_free(h.handle); Msg::Log("ToMe_UIHIDE skip name: text alpha refused (%s)", Why); return; }
        hidden.push_back(h);
        Msg::Log("ToMe_UIHIDE hide name by text %s, kept %.2f", way == 1 ? "alpha" : "colour", saved);
        return;
      }
    }
    void *renderer = Call(component, "get_canvasRenderer");
    if (!renderer) { Msg::Log("ToMe_UIHIDE skip %s: no canvas renderer (%s)", name ? "name" : "line", Why); return; }
    if (!Alpha(renderer, saved)) { Msg::Log("ToMe_UIHIDE skip %s: no alpha (%s)", name ? "name" : "line", Why); return; }
    Hidden h{component, renderer, Keep(component), saved, name, line, 0};
    if (!SetAlpha(renderer, HiddenValue)) { A.gc_free(h.handle); Msg::Log("ToMe_UIHIDE skip %s: refused (%s)", name ? "name" : "line", Why); return; }
    hidden.push_back(h);
    Msg::Log("ToMe_UIHIDE hide %s by %s, kept %.2f", name ? "name" : "line", WayName(), saved);
  }
  // A renderer that was culled draws again only once its mesh is built again: the component is marked dirty (no text change)
  static void Give(const Hidden &h)
  {
    __try
    {
      if (h.way) SetTextAlpha(h, h.saved);
      else if (SetAlpha(h.renderer, h.saved) && HiddenValue != 0.f) Call(h.component, "SetVerticesDirty");
    }
    __except (EXCEPTION_EXECUTE_HANDLER) {}
  }
  static void RestoreAll()
  {
    if (!Shown.empty()) Msg::Log("ToMe_UIHIDE restore %u", (unsigned)Shown.size());
    for (auto &h : Shown) { Give(h); A.gc_free(h.handle); }
    Shown.clear();
    HaveStream = false;
    // written back: once the stream is off the game draws every line itself, and no earlier line counts as hidden any more
    // (the renderer hide keeps the mark: Late hides that line again when the stream comes back)
    if (!On) for (auto &p : Seen) p.hidden = false;
  }

  // " key=a,b,c " names item
  static bool Listed(const std::string &line, const char *key, const char *item)
  {
    size_t at = line.find(std::string(" ") + key + "=");
    if (at == std::string::npos) return false;
    std::string list = "," + line.substr(at + strlen(key) + 2, line.find(' ', at + 1) - at - strlen(key) - 2) + ",";
    return list.find(std::string(",") + item + ",") != std::string::npos;
  }
  // What the control file's first line asks for: bit 0 unityUiHide=1, bit 1 unityNameHide=1, bit 2 unityChoiceBoxes=1,
  // bit 3 unityChoiceHide=1 (which reports the boxes too), bit 5 unityComponents=… naming fairygui, bit 6 unityLines=1 or 2, bit 7 unityLines=2
  static int Asked()
  {
    wchar_t tmp[MAX_PATH], file[MAX_PATH + 64];
    DWORD n = GetTempPathW(MAX_PATH, tmp);
    if (!n || n >= MAX_PATH) return 0;
    swprintf_s(file, L"%sMeguLit\\draw\\%lu.txt", tmp, GetCurrentProcessId());
    HANDLE h = CreateFileW(file, GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, nullptr, OPEN_EXISTING, 0, nullptr);
    if (h == INVALID_HANDLE_VALUE) return 0;
    unsigned char b[1024] = {};
    DWORD got = 0;
    bool ok = ReadFile(h, b, sizeof b, &got, nullptr) != FALSE;
    CloseHandle(h);
    if (!ok) return 0;
    std::string line;  // the first line, UTF-16LE with BOM as core/engine-draw.cjs writes it
    for (DWORD p = (got >= 2 && b[0] == 0xff && b[1] == 0xfe) ? 2 : 0; p + 1 < got; p += 2)
    {
      if (b[p + 1] || b[p] == '\r' || b[p] == '\n') break;
      line += (char)b[p];
    }
    if (line.compare(0, 5, "#cfg ")) return 0;
    line = " " + line + " ";
    return (line.find(" unityUiHide=1 ") != std::string::npos ? 1 : 0) | (line.find(" unityNameHide=1 ") != std::string::npos ? 2 : 0) |
           (line.find(" unityChoiceBoxes=1 ") != std::string::npos ? 4 : 0) | (line.find(" unityChoiceHide=1 ") != std::string::npos ? 12 : 0) | (line.find(" unityBacklog=1 ") != std::string::npos ? 16 : 0) |
           (Listed(line, "unityComponents", "fairygui") ? 32 : 0) |
           (line.find(" unityLines=1 ") != std::string::npos ? 64 : line.find(" unityLines=2 ") != std::string::npos ? 192 : 0);
  }
  static DWORD WINAPI Watch(void *)
  {
    bool frame = false, owners = false, tried = false;
    for (;;)
    {
      int asked = Asked();
      if (InterlockedExchange(&HooksGone, 0)) frame = owners = tried = false; // a second MeguLit in the same game: this file's hooks went with the first
      InterlockedExchange(&FairyRead, (asked & 32) ? 1 : 0);
      if ((asked & (31 | 64)) && !frame && !tried)
      {
        tried = true;
        frame = InstallFrame && InstallFrame();
        Msg::Log(frame ? "ToMe_UIHIDE on canvas" : "ToMe_UIHIDE off: no canvas update method");
        /* a FairyGUI game needs no canvas: only its read switch is kept watching */
        if (!frame && !(asked & 32)) return 0;
      }
      if ((asked & (14 | 64)) && frame && !owners)
      {
        owners = true;
        if (InstallOwners) InstallOwners();
      }
      InterlockedExchange(&On, (asked & 1) && frame ? 1 : 0);
      InterlockedExchange(&NameOn, (asked & 2) && frame ? 1 : 0);
      InterlockedExchange(&ChoiceBoxes, (asked & 4) && frame ? 1 : 0);
      InterlockedExchange(&ChoiceHide, (asked & 8) && frame ? 1 : 0);
      InterlockedExchange(&BacklogHide, (asked & 16) && frame ? 1 : 0);
      InterlockedExchange(&LinesHide, (asked & 128) && frame && host_connected ? 1 : 0); // MeguLit gone without its file: the game draws
      InterlockedExchange(&LinesOn, (asked & 64) && frame ? 1 : 0);
      ControlWait::Pause(LinesOn ? 200 : 1000); // the hide of the lines follows the player's switch through this file
    }
  }

  // The framework rows (UnityRoles.h) read the same runtime; a build without one of these exports keeps the object-name rule only
  static void ArmRoles(HMODULE runtime, const char *prefix)
  {
    auto &M = UnityRoles::M;
    std::string p = prefix;
    if (!Get(runtime, (p + "object_get_class").c_str(), M.class_of) || !Get(runtime, (p + "class_get_parent").c_str(), M.parent) ||
        !Get(runtime, (p + "class_get_field_from_name").c_str(), M.field) || !Get(runtime, (p + "field_get_offset").c_str(), M.offset) ||
        !Get(runtime, (p + "class_get_name").c_str(), M.class_name) || !Get(runtime, (p + "class_get_namespace").c_str(), M.class_namespace) ||
        !Get(runtime, (p + "gchandle_new_weakref").c_str(), M.weak) || !Get(runtime, (p + "gchandle_get_target").c_str(), M.target) ||
        !Get(runtime, (p + "gchandle_free").c_str(), M.release))
      M = UnityRoles::Meta{};
    M.narrow = p == "mono_";
  }
  static void ArmLines(HMODULE runtime, const char *prefix);
  static void Start(bool (*installFrame)(), void (*installOwners)())
  {
    InstallFrame = installFrame;
    InstallOwners = installOwners;
    Restored = CreateEventW(nullptr, TRUE, TRUE, nullptr);
    HANDLE t = CreateThread(nullptr, 0, Watch, nullptr, 0, nullptr);
    if (t) CloseHandle(t);
  }
  // UnityEngine.cpp, when GameAssembly.dll is there; never fails the engine
  static void Arm(HMODULE gameAssembly, bool (*installFrame)(), void (*installOwners)() = nullptr)
  {
    if (InterlockedExchange(&Armed, 1)) { InterlockedExchange(&HooksGone, 1); return; }
    if (!Get(gameAssembly, "il2cpp_object_get_class", A.class_of) || !Get(gameAssembly, "il2cpp_class_get_method_from_name", A.method) || !Get(gameAssembly, "il2cpp_class_get_parent", A.parent) ||
        !Get(gameAssembly, "il2cpp_runtime_invoke", A.invoke) || !Get(gameAssembly, "il2cpp_object_unbox", A.unbox) ||
        !Get(gameAssembly, "il2cpp_gchandle_new", A.gc_new) || !Get(gameAssembly, "il2cpp_gchandle_free", A.gc_free) ||
        !Get(gameAssembly, "il2cpp_resolve_icall", A.icall))
      return;
    ArmRoles(gameAssembly, "il2cpp_");
    ArmLines(gameAssembly, "il2cpp_");
    Start(installFrame, installOwners);
  }
  // UnityEngine.cpp, for a Mono game (mono.dll / mono-2.0-bdwgc.dll): the same calls through the mono_* exports. Mono has no
  // internal-call lookup by name and strips no managed method, so the methods are always there.
  static void ArmMono(HMODULE mono, bool (*installFrame)(), void (*installOwners)() = nullptr)
  {
    if (InterlockedExchange(&Armed, 1)) { InterlockedExchange(&HooksGone, 1); return; }
    A.icall = nullptr;
    GcNarrow = true;
    if (!Get(mono, "mono_object_get_class", A.class_of) || !Get(mono, "mono_class_get_method_from_name", A.method) || !Get(mono, "mono_class_get_parent", A.parent) ||
        !Get(mono, "mono_runtime_invoke", A.invoke) || !Get(mono, "mono_object_unbox", A.unbox) ||
        !Get(mono, "mono_gchandle_new", A.gc_new) || !Get(mono, "mono_gchandle_free", A.gc_free))
    {
      A.invoke = nullptr;
      return;
    }
    ArmRoles(mono, "mono_");
    ArmLines(mono, "mono_");
    Start(installFrame, installOwners);
  }
  static bool Enabled() { return A.invoke && On; }
  // Track both components even for body-only hiding. A shared setter can report the name on the dialogue stream.
  static bool Names() { return A.invoke && (On || NameOn || LinesOn); }
  // which runtime call of UnityRoles::Met raised, logged once (2026-12-08 live: 制服カノジョ3, Mono, raised on every owner)
  static void MetWhy(void *owner, int row)
  {
    static bool told = false;
    if (told) return;
    told = true;
    auto &M = UnityRoles::M;
    void *klass = nullptr, *field = nullptr;
    const char *name = "?";
    int offset = -1;
    uintptr_t handle = 0;
    int step = 0;
    __try
    {
      step = 1; klass = M.class_of(owner);
      step = 2; name = M.class_name(klass);
      step = 3; field = M.field(klass, UnityRoles::Owners[row].fields[0].name);
      step = 4; offset = field ? M.offset(field) : -2;
      step = 5; handle = M.weak(owner, 0); if (M.narrow) handle = (uint32_t)handle;
      step = 6; M.target(handle);
      step = 7; M.release(handle);
      step = 0;
    }
    __except (EXCEPTION_EXECUTE_HANDLER) {}
    Msg::Log("ToMe_UIHIDE owner %d: exception, owner %p class %p %s field %p offset %d handle %llx, raised at step %d", row, owner, klass, name ? name : "-", field, offset, (unsigned long long)handle, step);
  }
  // UnityEngine.cpp, the entry of a framework owner's site method (main thread): UnityRoles.h keeps the owner
  static void Met(void *owner, int row)
  {
    if (!Names() && !ChoiceBoxes) return;
    __try
    {
      const size_t before = UnityRoles::Known.size();
      UnityRoles::Met(owner, row);
      /* 2026-12-08 live (制服カノジョ3): what the framework row found is logged once per owner, so a plate that stays drawn can be
         told apart from an owner whose fields were not found */
      if (UnityRoles::Known.size() != before)
      {
        const auto &k = UnityRoles::Known.back();
        Msg::Log("ToMe_UIHIDE owner %s.%s fields %d %d %d %d", UnityRoles::Owners[k.row].ns, UnityRoles::Owners[k.row].klass, k.offsets[0], k.offsets[1], k.offsets[2], k.offsets[3]);
      }
    }
    __except (EXCEPTION_EXECUTE_HANDLER) { MetWhy(owner, row); }
  }

  // ---- choice labels (UnityChoiceText.h): the labels a framework row names as options, told on Naninovel's choice wire -------
  // quiet: a label another reader already tells with its place (Naninovel's choices, NaninovelChoices.h): only hidden here
  struct Choice { void *component; uintptr_t handle; std::wstring text, signature; bool quiet; void *panel = nullptr; std::wstring id; bool covered = false; ULONGLONG measured = 0; };
  static std::vector<Hidden> Covered, BacklogCovered;
  static std::vector<Choice> Choices;  // main thread
  static void *ScreenClass = nullptr;  // UnityEngine.Screen (UnityEngine.cpp looks it up when the owner hooks are made)
  static ULONGLONG ChoiceNext = 0;
  static const unsigned ChoicePanel = 0x55; // one panel per game: the framework's own list of options
  template <class T> static bool Read(void *obj, const char *getter, T &out)
  {
    void *boxed = Call(obj, getter);
    if (!boxed) return false;
    out = *(T *)A.unbox(boxed);
    return true;
  }
  /* The camera's way from the world to the screen; matrix: the component's own, whose place and scale say where to ask when the
     build stripped the matrix getters (UnityChoiceText.h FromPoints). The engine's _Injected calls would answer as well, but what
     they take for the camera changed between Unity versions. */
  static bool CameraWay(void *camera, const UnityChoiceText::Matrix &matrix, UnityChoiceText::Projection &projection)
  {
    if (!camera || !Read(camera, "get_pixelRect", projection.viewport)) return false;
    if (Read(camera, "get_worldToCameraMatrix", projection.view) && Read(camera, "get_projectionMatrix", projection.projection)) return projection.camera = true;
    const float *m = matrix.m, *origin = m + 12, step = 100 * std::sqrt(m[0] * m[0] + m[1] * m[1] + m[2] * m[2]);
    UnityChoiceText::Seen seen[5];
    for (int i = 0; i < 5; i++)
    {
      float point[3];
      for (int k = 0; k < 3; k++) point[k] = origin[k] + (i == 4 || i == k + 1 ? step : 0);
      int eye = 2; // Camera.MonoOrStereoscopicEye.Mono
      void *args[] = {point, &eye};
      void *boxed = Call(camera, "WorldToScreenPoint", args, 1);
      if (!boxed) boxed = Call(camera, "WorldToScreenPoint", args, 2);
      if (!boxed) return false;
      seen[i] = *(UnityChoiceText::Seen *)A.unbox(boxed);
    }
    return projection.camera = UnityChoiceText::FromPoints(origin, step, seen, projection);
  }
  static bool ScreenSize(int &w, int &h)
  {
    static void *width = nullptr, *height = nullptr;
    if (!ScreenClass) return false;
    if (!width) { width = A.method(ScreenClass, "get_width", 0); height = A.method(ScreenClass, "get_height", 0); }
    if (!width || !height) return false;
    void *exc = nullptr, *bw = A.invoke(width, nullptr, nullptr, &exc);
    if (exc || !bw) return false;
    void *bh = A.invoke(height, nullptr, nullptr, &exc);
    if (exc || !bh) return false;
    w = *(int *)A.unbox(bw); h = *(int *)A.unbox(bh);
    return w > 0 && h > 0;
  }
  static bool SetLabelHidden(void *component, bool on, std::vector<Hidden> &labels)
  {
    if (on && Restored) ResetEvent(Restored);
    if (on) HideOne(component, true, nullptr, labels);
    auto it = std::find_if(labels.begin(), labels.end(), [&](const Hidden &h){ return h.component == component; });
    if (it != labels.end() && !on) { Give(*it); A.gc_free(it->handle); labels.erase(it); }
    bool covered = on && it != labels.end();
    if (covered) {
      float value;
      const float wanted = it->way ? 0.f : HiddenValue;
      if (!(it->way ? TextAlpha(*it, value) : Alpha(it->renderer, value))) covered = false;
      else if (value != wanted) {
        it->saved = value;
        covered = it->way ? SetTextAlpha(*it, wanted) : SetAlpha(it->renderer, wanted);
      }
    }
    return covered;
  }
  static bool BacklogOn() { return A.invoke && BacklogHide && !Detaching; }
  static bool CoverBacklog(void *label) {
    if (!BacklogOn()) return false;
    bool known=std::any_of(BacklogCovered.begin(),BacklogCovered.end(),[&](const Hidden &h){ return h.component==label; });
    float alpha;
    if(!known && (!TmpAlpha(label,alpha)||alpha<=0)) return false;
    return SetLabelHidden(label,true,BacklogCovered);
  }
  static void KeepBacklog(const std::vector<void *> &keep)
  {
    for (size_t i = BacklogCovered.size(); i-- > 0;) {
      void *label = BacklogCovered[i].component;
      if (std::find(keep.begin(),keep.end(),label)==keep.end()) SetLabelHidden(label,false,BacklogCovered);
    }
  }
  static void Cover(Choice &c, bool on)
  {
    bool covered = SetLabelHidden(c.component,on,Covered);
    if (c.covered == covered) return;
    c.covered = covered;
    if (c.quiet) Msg::Log(L"ToMe_NANICHOICE %ls\t%p\t%ls", covered ? L"covered" : L"uncovered", c.panel, c.id.c_str());
    else Msg::Log(L"ToMe_NANICHOICE %ls\t%X\t%p", covered ? L"covered" : L"uncovered", ChoicePanel, c.component);
  }
  static void ReleaseBacklog() { KeepBacklog({}); }
  static void ChoiceDrop(size_t i)
  {
    const bool quiet = Choices[i].quiet;
    if (!quiet) Msg::Log(L"ToMe_NANICHOICE remove\t%X\t%p", ChoicePanel, Choices[i].component);
    Cover(Choices[i], false);
    A.gc_free(Choices[i].handle);
    Choices.erase(Choices.begin() + i);
    if (quiet) return;
    for (auto &c : Choices) if (!c.quiet) return;
    Msg::Log(L"ToMe_NANICHOICE clear\t%X", ChoicePanel);
  }
  static std::wstring Numbers(const UnityChoiceText::Box &b)
  {
    return std::to_wstring(b.l) + L"," + std::to_wstring(b.t) + L"," + std::to_wstring(b.r) + L"," + std::to_wstring(b.b);
  }
  // The label's rectangle and one estimated box per character, in screen pixels; false while the label has no place yet
  static bool ChoiceMeasure(const Choice &c, int sw, int sh, std::wstring &layout, std::vector<std::wstring> &glyphs)
  {
    using namespace UnityChoiceText;
    void *rt = Call(c.component, "get_rectTransform");
    Rect rect{};
    Matrix matrix{};
    if (!rt || !Read(rt, "get_rect", rect) || !Read(rt, "get_localToWorldMatrix", matrix)) return false;
    void *canvas = Call(Call(c.component, "get_canvas"), "get_rootCanvas");
    int mode = 0;
    if (!canvas || !Read(canvas, "get_renderMode", mode)) return false;
    Projection projection{sh, false};
    if (mode != 0)
    {
      if (!CameraWay(Call(canvas, "get_worldCamera"), matrix, projection)) return false;
    }
    const bool tmp = IsTmp(c.component);
    float font = 0, preferred = 0;
    int size = 0, alignment = 0;
    if (tmp ? !Read(c.component, "get_fontSize", font) : !Read(c.component, "get_fontSize", size)) return false;
    if (!tmp) font = (float)size;
    Read(c.component, "get_alignment", alignment);
    Read(c.component, "get_preferredWidth", preferred);
    int horizontal = 0, vertical = 0;
    Alignment(tmp, alignment, horizontal, vertical);
    Box bounds{}, em{};
    if (!projection.box(matrix, rect.x, rect.y, rect.x + rect.w, rect.y + rect.h, bounds) || bounds.r <= bounds.l || bounds.b <= bounds.t) return false;
    if (!projection.box(matrix, 0, 0, 0, font, em) || em.b <= em.t || preferred <= 0 || preferred > rect.w) return false;
    if (bounds.l < 0 || bounds.t < 0 || bounds.r > sw || bounds.b > sh) return false;
    for (const auto &cell : Estimate(c.text, rect, font, preferred, horizontal, vertical))
    {
      Box b{};
      if (!projection.box(matrix, cell.x0, cell.y0, cell.x1, cell.y1, b)) return false;
      glyphs.push_back(Numbers(b));
    }
    if (glyphs.empty() || glyphs.size() > 320) return false;
    layout = std::to_wstring(sw) + L"\t" + std::to_wstring(sh) + L"\t" + Numbers(bounds) + L"\t" + std::to_wstring(em.b - em.t);
    return true;
  }
  static void ChoiceSetText(void *component, const wchar_t *text, size_t length)
  {
    if (UnityRoles::RoleOf(component).role != UnityRoles::Choice) return;
    std::wstring s(text, length > 320 ? 320 : length);
    // These boxes describe a single unformatted row. A wrapped line or rich label needs actual glyph geometry.
    bool shows = length <= 200 && s.find_first_not_of(L" \u3000") != std::wstring::npos
      && s.find_first_of(L"<>\r\n\t") == std::wstring::npos && s.front() > L' ' && s.back() > L' '
      && s.front() != L'\u3000' && s.back() != L'\u3000'
      && std::none_of(s.begin(), s.end(), [](wchar_t ch){ return ch >= 0xd800 && ch <= 0xdfff; });
    for (size_t i = 0; i < Choices.size(); i++)
    {
      if (Choices[i].component != component) continue;
      if (!shows) { ChoiceDrop(i); return; }
      if (Choices[i].text == s) return;
      Cover(Choices[i], false);
      Choices[i].text = s; Choices[i].signature.clear();
      Msg::Log(L"ToMe_NANICHOICE add\t%X\t%p\t%ls", ChoicePanel, component, s.c_str());
      return;
    }
    if (!shows || length > 320) return;
    if (Choices.size() >= 12) ChoiceDrop(0);
    Choices.push_back({component, Keep(component), s, L"", false});
    Msg::Log(L"ToMe_NANICHOICE add\t%X\t%p\t%ls", ChoicePanel, component, s.c_str());
  }
  static void ChoiceLabelKeep(void *component, void *panel, const std::wstring &id, const std::wstring &caption)
  {
    for (size_t i = 0; i < Choices.size(); i++) {
      auto &c = Choices[i];
      if (c.component != component) continue;
      if (c.quiet && c.panel == panel && c.id == id && c.text == caption) { c.measured = GetTickCount64(); return; }
      ChoiceDrop(i); break;
    }
    if (Choices.size() >= 12) ChoiceDrop(0);
    Choices.push_back({component, Keep(component), caption, L"", true, panel, id, false, GetTickCount64()});
  }
  static void ChoiceLabel(void *component, void *panel, const std::wstring &id, const std::wstring &caption)
  {
    if (!A.invoke || !component || !ChoiceHide) return;
    __try { ChoiceLabelKeep(component, panel, id, caption); }
    __except (EXCEPTION_EXECUTE_HANDLER) {}
  }
  // UnityEngine.cpp, after a text setter saw its string (main thread)
  static void ChoiceSet(void *component, const wchar_t *text, size_t length)
  {
    if (!A.invoke || !component || !text || !(ChoiceBoxes || ChoiceHide)) return;
    __try { ChoiceSetText(component, text, length); }
    __except (EXCEPTION_EXECUTE_HANDLER) {}
  }
  static void ChoiceTickAll()
  {
    int sw = 0, sh = 0;
    const bool sized = ScreenSize(sw, sh);
    const bool hide = ChoiceHide && !Detaching;
    for (size_t i = 0; i < Choices.size();)
    {
      bool active = false;
      if (!Read(Choices[i].component, "get_isActiveAndEnabled", active) || !active) { ChoiceDrop(i); continue; }
      auto &c = Choices[i++];
      if (c.quiet) {
        if (GetTickCount64() - c.measured > 250) { ChoiceDrop(--i); continue; }
        Cover(c, hide);
        continue;
      }
      std::wstring layout;
      std::vector<std::wstring> glyphs;
      if (!sized || !ChoiceMeasure(c, sw, sh, layout, glyphs))
      {
        Cover(c, false);
        if (!c.signature.empty()) { c.signature.clear(); Msg::Log(L"ToMe_NANICHOICE lost\t%X\t%p", ChoicePanel, c.component); }
        continue;
      }
      std::wstring signature = layout;
      for (auto &g : glyphs) signature += L";" + g;
      Cover(c, hide);
      if (signature == c.signature) continue;
      // LunaHost's wide log holds 499 characters: the boxes go out in chunks, the reader takes the layout with the last one
      const int count = (int)glyphs.size();
      for (int at = 0; at < count;)
      {
        const int start = at;
        std::wstring chunk = glyphs[at++];
        while (at < count && chunk.size() + glyphs[at].size() < 290) chunk += L";" + glyphs[at++];
        Msg::Log(L"ToMe_NANICHOICE box\t%X\t%p\t%ls\t%d\t%d\t%ls", ChoicePanel, c.component, layout.c_str(), start, count, chunk.c_str());
      }
      c.signature = signature;
    }
  }
  // once per frame, on the cadence Naninovel's choices use; switched off, every label is forgotten and given back
  static void ChoiceTick()
  {
    if (Choices.empty()) return;
    __try
    {
      if (!(ChoiceBoxes || ChoiceHide) || Detaching) { while (!Choices.empty()) ChoiceDrop(Choices.size() - 1); return; }
      ULONGLONG now = GetTickCount64();
      if (now < ChoiceNext) return;
      ChoiceNext = now + 80;
      ChoiceTickAll();
    }
    __except (EXCEPTION_EXECUTE_HANDLER) {}
  }

  static uintptr_t WatchOf(void *component)
  {
    const uintptr_t h = UnityRoles::Ready() ? UnityRoles::M.weak(component, 0) : 0;
    return UnityRoles::M.narrow ? (uint32_t)h : h;
  }
  static void Unwatch(Plate &p) { if (p.weak) UnityRoles::M.release(p.weak); p.weak = 0; }
  // set_text of a uGUI Text or a TextMeshPro text (main thread): remember the component, and let a new name plate of the hidden
  // window join it. shows: the text set has something to see. A write-back game sets the bridge's own replacement again from
  // inside its setter (a blank or veiled text): that is no new line of the game, and the line stays counted as hidden.
  static void Saw(void *component, bool shows = true)
  {
    if (!Names() || !component) return;
    __try
    {
      LastSeen = component;
      void *owner = nullptr;
      for (auto &p : Seen) if (p.component == component)
      {
        p.order = ++Order; p.late = false; p.epoch = Epoch;
        if (p.weak && UnityRoles::M.target(p.weak) != component) { Unwatch(p); p.weak = WatchOf(component); } // a new one in the memory of an old one
        if (On || shows) p.hidden = false;
        auto found = UnityRoles::RoleOf(component); // the owner may have been met after this component's first text
        if (found.role != UnityRoles::None) { p.name = found.role == UnityRoles::Name; p.owner = found.owner; }
        goto known;
      }
      if (Seen.size() >= 256) { Unwatch(Seen.front()); Seen.erase(Seen.begin()); }
      {
        bool name = IsName(component, owner);
        Seen.push_back({component, name, ThreadParam{}, false, false, false, ++Order, Epoch, owner, WatchOf(component)});
      }
    known:
      if (!NameOn) return;
      for (auto &p : Seen)
      {
        if (p.component != component || !p.name) continue;
        if (!Shown.empty())
          for (auto &h : Shown) if (!h.name && SameWindow(h.component, component)) { HideOne(component, true, h.component); break; }
        // written back: no renderer of a line is hidden, the line the bridge had written back is the one counted as hidden
        if (!On)
          for (auto &line : Seen) if (!line.name && line.hidden && line.epoch == Epoch && Belongs(line, p)) { HideOne(component, true, line.component); break; }
        break;
      }
    }
    __except (EXCEPTION_EXECUTE_HANDLER) {}
  }
  /* 2026-12-03 (owner, test pack combined-1203b, 星空鉄道とシロの旅: the first line of a new game stayed in the original for about 6 s,
     under the reader's line). A stream exists for the bridge only once its first text went out, so that text is set before the
     bridge can switch the stream on, and the embed function (Hide) is not called for it. The same call that set the text tells
     here which stream it went out on (UnityEngine.cpp, after Saw); Frame hides that component once its stream is on (Late). */
  static void Sent(void *component, const ThreadParam &tp)
  {
    if (!(Enabled() || Lines()) || !component || component != LastSeen) return;
    LastSeen = nullptr;
    for (auto &p : Seen) if (p.component == component)
    {
      p.tp = tp; p.known = true; p.late = !check_embed_able(tp);
      /* 2026-12-03 (test pack combined-1203c: a first line stayed and the log had no 「late」 line, with nothing to tell why): a text
         set before its stream is on is rare (the first line of a stream), so it is logged; a 「waiting」 line without a 「late」
         line after it means the stream never counted as on in the game until the next text */
      if (p.late && On) Msg::Log("ToMe_UIHIDE waiting: %s set before its stream is on (ctx %llx)", p.name ? "name" : "line", (unsigned long long)tp.ctx);
      return;
    }
  }
  // The bridge switched this stream on for this line (texthook.cc calls the embed function only then): hide, never write
  static void Hide(void *component, const ThreadParam &tp)
  {
    __try
    {
      for (const auto &p : Seen) if (p.component == component && p.name) return;
      if (!HaveStream) Msg::Log("ToMe_UIHIDE stream on");
      Stream = tp; HaveStream = true;
      for (auto &p : Seen) if (p.component == component) p.hidden = true;
      ResetEvent(Restored);
      HideOne(component, false);
      if (!NameOn) return;
      for (auto &p : Seen) if (p.name && p.component != component && SameWindow(component, p.component)) HideOne(p.component, true, component);
    }
    __except (EXCEPTION_EXECUTE_HANDLER) {}
  }
  // draw.unityNameHide: the bridge had this line's text written back (the embed functions of UnityEngine.cpp call this after the
  // write, main thread). The line itself is the bridge's; the name plate of its window draws nothing from now on.
  static void WrittenLine(void *component, const ThreadParam &tp)
  {
    Plate *line = nullptr;
    for (auto &p : Seen) if (p.component == component) line = &p;
    if (!line)
    {
      // a framework's own setter (Naninovel RevealableText.SetTextValue) is no TextMeshPro / uGUI setter: its component was not seen
      void *owner = nullptr;
      bool name = IsName(component, owner);
      if (Seen.size() >= 256) { Unwatch(Seen.front()); Seen.erase(Seen.begin()); }
      Seen.push_back({component, name, tp, true, false, false, ++Order, Epoch, owner, WatchOf(component)});
      line = &Seen.back();
    }
    if (line->name)
    {
      // a name plate picked as the stream is not a line that takes name plates with it (logged once: the live check reads it)
      static bool told = false;
      if (!told) { told = true; Msg::Log("ToMe_UIHIDE written text counted as a name plate (owner %p)", line->owner); }
      return;
    }
    if (!HaveStream) Msg::Log("ToMe_UIHIDE stream on (names)");
    Stream = tp; HaveStream = true;
    line->hidden = true; line->epoch = Epoch;
    if (Restored) ResetEvent(Restored);
    for (void *plate : UnityRoles::NamesOf(line->owner)) HideOne(plate, true, component);
    const Plate copy = *line; // HideOne never touches Seen, the copy only keeps the loop below free of a pointer into it
    for (auto &p : Seen) if (p.name && p.component != component && Belongs(copy, p)) HideOne(p.component, true, component);
  }
  static void Written(void *component, const ThreadParam &tp)
  {
    if (On || !NameOn || Lines() || !A.invoke || !component || Detaching) return;
    __try { WrittenLine(component, tp); }
    __except (EXCEPTION_EXECUTE_HANDLER) { Msg::Log("ToMe_UIHIDE written: exception"); }
  }
  // written back: the game set a new text on the line of this name plate and the bridge left it as the game drew it
  static bool LineLeft(const Hidden &h)
  {
    if (h.name && !NameOn) return true;
    if (On || !h.name || !h.line) return false;
    for (auto &p : Seen) if (p.component == h.line) return !p.hidden;
    return false;
  }
  /* Nothing is hidden and a stream is on: the newest dialogue text of that stream that is on screen without the bridge having been
     asked (set before the stream was switched on), or that the bridge had hidden before the hide was paused, is hidden now. A
     line the bridge was asked about and left alone stays as the game drew it. */
  static void Late()
  {
    __try
    {
      Plate *line = nullptr;
      const LONG epoch = Epoch;
      for (auto &p : Seen) if (!p.name && p.known && p.epoch == epoch && (p.late || p.hidden) && (!line || p.order > line->order) && check_embed_able(p.tp)) line = &p;
      if (!line) return;
      Msg::Log("ToMe_UIHIDE late: the line on screen was set before its stream was on");
      Hide(line->component, line->tp);
    }
    __except (EXCEPTION_EXECUTE_HANDLER) {}
  }
}
#include "UnityLines.h"
namespace Il2cppUiHide
{
  // Once per frame (main thread): keep the alpha at 0 while the stream stays on, give it back once it is not
  static void Frame()
  {
    ChoiceTick();
    LinesTick();
    if (!BacklogOn() && !BacklogCovered.empty()) ReleaseBacklog();
    if (!HaveStream && !Detaching && Enabled()) Late();
    if (Shown.empty() && !HaveStream) { if (Restored && Covered.empty() && BacklogCovered.empty() && !LinesCover()) SetEvent(Restored); return; }
    __try
    {
      if (Detaching || !Names() || !HaveStream || !check_embed_able(Stream)) { RestoreAll(); if (Covered.empty() && BacklogCovered.empty() && !LinesCover()) SetEvent(Restored); return; }
      for (size_t i = 0; i < Shown.size();)
      {
        float now = 0.f;
        const bool text = Shown[i].way != 0;
        if (!(text ? TextAlpha(Shown[i], now) : Alpha(Shown[i].renderer, now))) { A.gc_free(Shown[i].handle); Shown.erase(Shown.begin() + i); continue; }
        if (LineLeft(Shown[i])) { Msg::Log("ToMe_UIHIDE name back: its line was left as the game drew it"); Give(Shown[i]); A.gc_free(Shown[i].handle); Shown.erase(Shown.begin() + i); continue; }
        const float hidden = text ? 0.f : HiddenValue;
        if (now != hidden) { Shown[i].saved = now; if (text) SetTextAlpha(Shown[i], 0.f); else SetAlpha(Shown[i].renderer, HiddenValue); } // the game set a value of its own (a fade)
        i++;
      }
    }
    __except (EXCEPTION_EXECUTE_HANDLER) {}
  }
  /* main.cc, before the hooks are removed when the host goes away: the next frame gives every alpha back. Nothing is hidden from then
     on until a host is there again (Attached): frames keep coming while the hooks are taken out one by one, and the control file of a
     MeguLit that has just closed still asks for the hide. */
  static void BeforeDetach()
  {
    InterlockedIncrement(&Epoch);
    if (!Restored) return;
    InterlockedExchange(&Detaching, 1);
    WaitForSingleObject(Restored, 1000); // one frame normally; a game that stopped drawing frames gets them back with its next one
  }
  static void Attached() { InterlockedExchange(&Detaching, 0); }
}
