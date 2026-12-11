// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once
// MeguLit 2026-12-08: which text component of a Unity framework's message window is the dialogue body and which is the name plate.
// docs/engine-unity-embed.md is this table for people; tools/engine-sigs/unity-roles.cjs is the same table in JavaScript and the
// static test compares the two.
//
// A framework keeps its text components in named fields of its own component, the owner (Utage: AdvUguiMessageWindow.text /
// nameText; Naninovel: RevealableTextPrinterPanel.revealableText / authorNamePanel; Fungus: SayDialog.storyText / nameText). The
// names are the framework's, so one row serves every version of it and both runtimes (Mono and IL2CPP keep field names). The owner
// is met when one of its site methods runs (UnityEngine.cpp hooks the method's entry and hands over `this`); from then on a text
// component is the owner's body or name when one of the owner's fields holds it, directly or through a wrapper component
// (Utage's TextMeshProNovelText keeps the TMP_Text in its field textMeshPro). Fields are read from the object's memory at the
// offset the runtime gives; nothing of the game is called and nothing is written.
// No Windows or LunaHook types here, so selftest/uihide.cpp runs this file against stand-in objects.
#include <cstdint>
#include <cstring>
#include <vector>

namespace UnityRoles
{
  enum Role : int { None = 0, Line = 1, Name = 2, Choice = 3 };
  struct FieldRule { const char *name; Role role; };
  struct SiteRule { const char *method; int argc; };
  // assemblies: where the class lives, most likely first (a hint only: the lookup also searches every loaded assembly)
  struct OwnerRule { const char *framework; const char *assemblies[3]; const char *ns; const char *klass; FieldRule fields[4]; SiteRule sites[6]; };
  static const OwnerRule Owners[] = {
    {"utage", {"Utage", "Assembly-CSharp", nullptr}, "Utage", "AdvUguiMessageWindow",
     {{"text", Line}, {"textPro", Line}, {"nameText", Name}, {"nameTextPro", Name}},
     {{"OnTextChanged", 1}}},
    {"naninovel", {"Elringus.Naninovel.Runtime", "Naninovel.Runtime", "Assembly-CSharp"}, "Naninovel.UI", "RevealableTextPrinterPanel",
     {{"revealableText", Line}, {"authorNamePanel", Name}},
     {{"SetMessages", 1}, {"AddMessage", 1}, {"AppendText", 1}, {"SetAuthorNameText", 1}, {"set_PrintedText", 1}, {"set_AuthorNameText", 1}}},
    {"fungus", {"Assembly-CSharp", "Fungus", "Fungus.Runtime"}, "Fungus", "SayDialog",
     {{"storyText", Line}, {"nameText", Name}},
     {{"SetCharacterName", 2}, {"SetActive", 1}}},
    {"utage", {"Utage", "Assembly-CSharp", nullptr}, "Utage", "AdvUguiSelection",
     {{"text", Choice}, {"textMeshPro", Choice}},
     {{"Init", 2}}},
  };
  static const int OwnerCount = sizeof(Owners) / sizeof(Owners[0]);
  // a field value that is not the text component itself but a component of this class holding it in `field`
  struct WrapperRule { const char *ns; const char *klass; const char *field; };
  static const WrapperRule Wrappers[] = {
    {"Utage", "TextMeshProNovelText", "textMeshPro"},
    {"Naninovel.UI", "AuthorNameTMProPanel", "textCompCache"},
  };
  static const int WrapperCount = sizeof(Wrappers) / sizeof(Wrappers[0]);

  // The runtime, Mono or IL2CPP (UnityEngine.cpp fills it from the game's exports). offset: from the object's start.
  struct Meta
  {
    void *(*class_of)(void *object);
    void *(*parent)(void *klass);
    void *(*field)(void *klass, const char *name); // searches the base classes too, in both runtimes
    int (*offset)(void *field);
    const char *(*class_name)(void *klass);
    const char *(*class_namespace)(void *klass);
    uintptr_t (*weak)(void *object, int trackResurrection); // 32 bits in Mono and older IL2CPP, pointer-sized in newer IL2CPP
    void *(*target)(uintptr_t handle);
    void (*release)(uintptr_t handle);
    /* the runtime's handles are 32 bits (Mono's exports): only the low half of the returned register is the handle. 2026-12-08 live,
       制服カノジョ3 (Unity 6 Mono x64): mono_gchandle_new_weakref left the upper half of rax set, and the whole value handed to
       mono_gchandle_get_target raised */
    bool narrow;
  };
  static Meta M{};
  static bool Ready() { return M.class_of && M.parent && M.field && M.offset && M.class_name && M.class_namespace && M.weak && M.target && M.release; }

  struct Owner { uintptr_t handle; int row; int offsets[4]; };
  static std::vector<Owner> Known;              // owners met, oldest first (main thread only)
  struct WrapperClass { void *klass; int offset; }; // offset -1: this class is no wrapper
  static std::vector<WrapperClass> WrapperCache;

  static void *Ref(void *object, int offset) { return offset > 0 ? *(void **)((char *)object + offset) : nullptr; }
  // Whether value is a wrapper component; inner: the text component it holds now (nullptr while the wrapper has none yet)
  static bool Wrapper(void *value, void *&inner)
  {
    inner = nullptr;
    void *klass = M.class_of(value);
    if (!klass) return false;
    for (auto &w : WrapperCache) if (w.klass == klass) { inner = Ref(value, w.offset); return w.offset > 0; }
    int offset = -1;
    for (void *k = klass; k && offset < 0; k = M.parent(k))
    {
      const char *name = M.class_name(k), *ns = M.class_namespace(k);
      if (!name) continue;
      for (int i = 0; i < WrapperCount; i++)
        if (!strcmp(name, Wrappers[i].klass) && !strcmp(ns ? ns : "", Wrappers[i].ns))
        {
          void *f = M.field(klass, Wrappers[i].field);
          offset = f ? M.offset(f) : -1;
          break;
        }
    }
    if (WrapperCache.size() >= 64) WrapperCache.erase(WrapperCache.begin());
    WrapperCache.push_back({klass, offset});
    inner = Ref(value, offset);
    return offset > 0;
  }
  // A site method of row runs on this owner (main thread). An owner the game destroyed leaves when its handle has no target.
  static void Met(void *owner, int row)
  {
    if (!owner || row < 0 || row >= OwnerCount || !Ready()) return;
    for (size_t i = 0; i < Known.size();)
    {
      void *o = M.target(Known[i].handle);
      if (!o) { M.release(Known[i].handle); Known.erase(Known.begin() + i); continue; }
      if (o == owner) return;
      i++;
    }
    void *klass = M.class_of(owner);
    if (!klass) return;
    Owner entry{0, row, {0, 0, 0, 0}};
    bool any = false;
    for (int f = 0; f < 4 && Owners[row].fields[f].name; f++)
    {
      void *field = M.field(klass, Owners[row].fields[f].name);
      entry.offsets[f] = field ? M.offset(field) : 0;
      any = any || entry.offsets[f] > 0;
    }
    if (!any) return; // a class of that name without these fields: not this framework's
    entry.handle = M.weak(owner, 0);
    if (M.narrow) entry.handle = (uint32_t)entry.handle;
    if (!entry.handle) return;
    if (Known.size() >= 32)
    {
      // one option button each comes and goes; a message window is met again at its next text anyway
      size_t drop = 0;
      for (size_t i = 0; i < Known.size(); i++) if (Owners[Known[i].row].fields[0].role == Choice) { drop = i; break; }
      M.release(Known[drop].handle);
      Known.erase(Known.begin() + drop);
    }
    Known.push_back(entry);
  }
  struct Found { Role role; void *owner; };
  // What component is to the owners met so far: its role and the owner that holds it, or {None, nullptr}
  static Found RoleOf(void *component)
  {
    if (!component || !Ready()) return {None, nullptr};
    for (auto &entry : Known)
    {
      void *owner = M.target(entry.handle);
      if (!owner) continue;
      for (int f = 0; f < 4 && Owners[entry.row].fields[f].name; f++)
      {
        void *value = Ref(owner, entry.offsets[f]);
        if (!value) continue;
        void *inner = nullptr;
        if (value == component || (Wrapper(value, inner) && inner == component)) return {Owners[entry.row].fields[f].role, owner};
      }
    }
    return {None, nullptr};
  }
  // The text components that are owner's name plate now
  static std::vector<void *> NamesOf(void *owner)
  {
    std::vector<void *> out;
    if (!owner || !Ready()) return out;
    for (auto &entry : Known)
    {
      if (M.target(entry.handle) != owner) continue;
      for (int f = 0; f < 4 && Owners[entry.row].fields[f].name; f++)
      {
        if (Owners[entry.row].fields[f].role != Name) continue;
        void *value = Ref(owner, entry.offsets[f]);
        if (!value) continue;
        void *inner = nullptr;
        if (!Wrapper(value, inner)) out.push_back(value);
        else if (inner) out.push_back(inner);
      }
    }
    return out;
  }
  static void Forget()
  {
    if (M.release) for (auto &entry : Known) M.release(entry.handle);
    Known.clear();
    WrapperCache.clear();
  }
}
