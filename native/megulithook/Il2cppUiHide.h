// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once
// MeguLit 2026-12-01 (星空鉄道とシロの旅, Unity IL2CPP 32-bit, Utage): hiding a uGUI dialogue without touching its text.
// When this game's diff turns draw.unityUiHide on (control file %TEMP%\MeguLit\draw\<pid>.txt, "#cfg ... unityUiHide=1",
// core/engine-draw.cjs), the UnityEngine.UI.Text.set_text stream the bridge switched on for replacement is not written
// back. Instead the component's CanvasRenderer, and that of the name plate in the same message window, draws nothing: alpha 0
// (CanvasRenderer.SetAlpha), or culled (CanvasRenderer.cull) where the build stripped the alpha calls (星空列车 keeps only cull).
// The value each renderer had is kept and given back when the bridge switches the stream off, the host goes away, or the hook
// is detached. Main thread: the set_text hook (UnityEngine.cpp) and one hook on UnityEngine.UI.CanvasUpdateRegistry.PerformUpdate,
// which Unity runs once per frame. Only exported il2cpp_* functions and the game's own internal calls are called (cdecl).
#include <windows.h>
#include <cstring>
#include <cwchar>
#include <string>
#include <vector>

bool check_embed_able(const ThreadParam &tp);

namespace Il2cppUiHide
{
  typedef void *(*class_of_t)(void *);
  typedef void *(*method_t)(void *, const char *, int);
  typedef void *(*invoke_t)(const void *, void *, void **, void **);
  typedef void *(*unbox_t)(void *);
  typedef uint32_t (*gc_new_t)(void *, bool);
  typedef void (*gc_free_t)(uint32_t);
  typedef void *(*parent_t)(void *);
  typedef void *(*icall_t)(const char *);
  struct Api { class_of_t class_of; method_t method; parent_t parent; invoke_t invoke; unbox_t unbox; gc_new_t gc_new; gc_free_t gc_free; icall_t icall; };
  static Api A{};
  static volatile LONG Armed = 0, On = 0, Detaching = 0;
  static HANDLE Restored = nullptr;
  static bool (*InstallFrame)() = nullptr; // UnityEngine.cpp: the per-frame hook, made the first time this game asks for the hide

  /* tp, known: the stream this component's last text went out on (Sent). late: that text was set while the stream was not switched on,
     so the bridge was never asked about it. hidden: the bridge had it hidden (Hide). order: newest text has the highest.
     epoch: the hook session the text was set in (Epoch); a detach ends the session, and what was set before it is never hidden late. */
  struct Plate { void *component; bool name; ThreadParam tp; bool known; bool late; bool hidden; unsigned order; LONG epoch; };
  struct Hidden { void *component; void *renderer; uint32_t handle; float saved; bool name; };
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
    else if ((GetCall = A.icall("UnityEngine.CanvasRenderer::GetAlpha()")) && (SetCall = A.icall("UnityEngine.CanvasRenderer::SetAlpha(System.Single)"))) How = AlphaCalls;
    else if ((GetMethod = Find(renderer, "get_cull", 0)) && (SetMethod = Find(renderer, "set_cull", 1))) How = CullMethods;
    else if ((GetCall = A.icall("UnityEngine.CanvasRenderer::get_cull()")) && (SetCall = A.icall("UnityEngine.CanvasRenderer::set_cull(System.Boolean)"))) How = CullCalls;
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
  static bool IsShown(void *component) { for (auto &h : Shown) if (h.component == component) return true; return false; }
  static void HideOne(void *component, bool name)
  {
    if (IsShown(component)) return;
    void *renderer = Call(component, "get_canvasRenderer");
    float saved = 1.f;
    if (!renderer) { Msg::Log("ToMe_UIHIDE skip %s: no canvas renderer (%s)", name ? "name" : "line", Why); return; }
    if (!Alpha(renderer, saved)) { Msg::Log("ToMe_UIHIDE skip %s: no alpha (%s)", name ? "name" : "line", Why); return; }
    Hidden h{component, renderer, A.gc_new(component, false), saved, name};
    if (!SetAlpha(renderer, HiddenValue)) { A.gc_free(h.handle); Msg::Log("ToMe_UIHIDE skip %s: refused (%s)", name ? "name" : "line", Why); return; }
    Shown.push_back(h);
    Msg::Log("ToMe_UIHIDE hide %s by %s, kept %.2f", name ? "name" : "line", WayName(), saved);
  }
  static void RestoreAll()
  {
    if (!Shown.empty()) Msg::Log("ToMe_UIHIDE restore %u", (unsigned)Shown.size());
    // A renderer that was culled draws again only once its mesh is built again: the component is marked dirty (no text change)
    for (auto &h : Shown) { __try { if (SetAlpha(h.renderer, h.saved) && HiddenValue != 0.f) Call(h.component, "SetVerticesDirty"); } __except (EXCEPTION_EXECUTE_HANDLER) {} A.gc_free(h.handle); }
    Shown.clear();
    HaveStream = false;
  }

  static bool Asked()
  {
    wchar_t tmp[MAX_PATH], file[MAX_PATH + 64];
    DWORD n = GetTempPathW(MAX_PATH, tmp);
    if (!n || n >= MAX_PATH) return false;
    swprintf_s(file, L"%sMeguLit\\draw\\%lu.txt", tmp, GetCurrentProcessId());
    HANDLE h = CreateFileW(file, GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, nullptr, OPEN_EXISTING, 0, nullptr);
    if (h == INVALID_HANDLE_VALUE) return false;
    unsigned char b[1024] = {};
    DWORD got = 0;
    bool ok = ReadFile(h, b, sizeof b, &got, nullptr) != FALSE;
    CloseHandle(h);
    if (!ok) return false;
    std::string line;  // the first line, UTF-16LE with BOM as core/engine-draw.cjs writes it
    for (DWORD p = (got >= 2 && b[0] == 0xff && b[1] == 0xfe) ? 2 : 0; p + 1 < got; p += 2)
    {
      if (b[p + 1] || b[p] == '\r' || b[p] == '\n') break;
      line += (char)b[p];
    }
    if (line.compare(0, 5, "#cfg ")) return false;
    return (" " + line + " ").find(" unityUiHide=1 ") != std::string::npos;
  }
  static DWORD WINAPI Watch(void *)
  {
    bool frame = false;
    for (;;)
    {
      bool asked = Asked();
      if (asked && !frame)
      {
        frame = InstallFrame && InstallFrame();
        Msg::Log(frame ? "ToMe_UIHIDE on canvas" : "ToMe_UIHIDE off: no canvas update method");
        if (!frame) return 0;
      }
      InterlockedExchange(&On, asked && frame ? 1 : 0);
      Sleep(1000);
    }
  }

  // UnityEngine.cpp, when GameAssembly.dll is there; never fails the engine
  static void Arm(HMODULE gameAssembly, bool (*installFrame)())
  {
    if (InterlockedExchange(&Armed, 1)) return;
    InstallFrame = installFrame;
    if (!Get(gameAssembly, "il2cpp_object_get_class", A.class_of) || !Get(gameAssembly, "il2cpp_class_get_method_from_name", A.method) || !Get(gameAssembly, "il2cpp_class_get_parent", A.parent) ||
        !Get(gameAssembly, "il2cpp_runtime_invoke", A.invoke) || !Get(gameAssembly, "il2cpp_object_unbox", A.unbox) ||
        !Get(gameAssembly, "il2cpp_gchandle_new", A.gc_new) || !Get(gameAssembly, "il2cpp_gchandle_free", A.gc_free) ||
        !Get(gameAssembly, "il2cpp_resolve_icall", A.icall))
      return;
    Restored = CreateEventW(nullptr, TRUE, TRUE, nullptr);
    HANDLE t = CreateThread(nullptr, 0, Watch, nullptr, 0, nullptr);
    if (t) CloseHandle(t);
  }
  static bool Enabled() { return A.invoke && On; }

  // set_text of a uGUI Text (main thread): remember the component, and let a new name plate of the hidden window join it
  static void Saw(void *component)
  {
    if (!Enabled() || !component) return;
    __try
    {
      LastSeen = component;
      for (auto &p : Seen) if (p.component == component) { p.order = ++Order; p.late = false; p.hidden = false; p.epoch = Epoch; goto known; }
      if (Seen.size() >= 256) Seen.erase(Seen.begin());
      Seen.push_back({component, NamePlate(component), ThreadParam{}, false, false, false, ++Order, Epoch});
    known:
      for (auto &p : Seen)
        if (p.component == component && p.name && !Shown.empty())
          for (auto &h : Shown) if (!h.name && SameWindow(h.component, component)) { HideOne(component, true); break; }
    }
    __except (EXCEPTION_EXECUTE_HANDLER) {}
  }
  /* 2026-12-03 (owner, test pack combined-1203b, 星空鉄道とシロの旅: the first line of a new game stayed in the original for about 6 s,
     under the reader's line). A stream exists for the bridge only once its first text went out, so that text is set before the
     bridge can switch the stream on, and the embed function (Hide) is not called for it. The same call that set the text tells
     here which stream it went out on (UnityEngine.cpp, after Saw); Frame hides that component once its stream is on (Late). */
  static void Sent(void *component, const ThreadParam &tp)
  {
    if (!Enabled() || !component || component != LastSeen) return;
    LastSeen = nullptr;
    for (auto &p : Seen) if (p.component == component)
    {
      p.tp = tp; p.known = true; p.late = !check_embed_able(tp);
      /* 2026-12-03 (test pack combined-1203c: a first line stayed and the log had no 「late」 line, with nothing to tell why): a text
         set before its stream is on is rare (the first line of a stream), so it is logged; a 「waiting」 line without a 「late」
         line after it means the stream never counted as on in the game until the next text */
      if (p.late) Msg::Log("ToMe_UIHIDE waiting: %s set before its stream is on (ctx %llx)", p.name ? "name" : "line", (unsigned long long)tp.ctx);
      return;
    }
  }
  // The bridge switched this stream on for this line (texthook.cc calls the embed function only then): hide, never write
  static void Hide(void *component, const ThreadParam &tp)
  {
    __try
    {
      if (!HaveStream) Msg::Log("ToMe_UIHIDE stream on");
      Stream = tp; HaveStream = true;
      for (auto &p : Seen) if (p.component == component) p.hidden = true;
      ResetEvent(Restored);
      HideOne(component, false);
      for (auto &p : Seen) if (p.name && p.component != component && SameWindow(component, p.component)) HideOne(p.component, true);
    }
    __except (EXCEPTION_EXECUTE_HANDLER) {}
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
  // Once per frame (main thread): keep the alpha at 0 while the stream stays on, give it back once it is not
  static void Frame()
  {
    if (!HaveStream && !Detaching && Enabled()) Late();
    if (Shown.empty() && !HaveStream) { if (Restored) SetEvent(Restored); return; }
    __try
    {
      if (Detaching || !Enabled() || !HaveStream || !check_embed_able(Stream)) { RestoreAll(); SetEvent(Restored); return; }
      for (size_t i = 0; i < Shown.size();)
      {
        float now = 0.f;
        if (!Alpha(Shown[i].renderer, now)) { A.gc_free(Shown[i].handle); Shown.erase(Shown.begin() + i); continue; }
        if (now != HiddenValue) { Shown[i].saved = now; SetAlpha(Shown[i].renderer, HiddenValue); } // the game set a value of its own (a fade)
        i++;
      }
    }
    __except (EXCEPTION_EXECUTE_HANDLER) {}
  }
  // main.cc, before the hooks are removed when the host goes away: the next frame gives every alpha back
  static void BeforeDetach()
  {
    InterlockedIncrement(&Epoch);
    if (!Restored) return;
    InterlockedExchange(&Detaching, 1);
    WaitForSingleObject(Restored, 1000); // one frame normally; a game that stopped drawing frames keeps its renderers as they are
    InterlockedExchange(&Detaching, 0);
  }
}
