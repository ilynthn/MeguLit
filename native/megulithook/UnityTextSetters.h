// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once
// MeguLit 2026-12-18: the managed text setters of the Unity UI libraries, one list for both places that hook them.
//   UnityEngine.cpp (a PC game, Mono or IL2CPP): looked up by name through the runtime's exports and hooked in the game.
//   GuestIl2cpp.h / YuzuEngine.cpp (a Switch game in yuzu and its forks): found in the guest's IL2CPP records and hooked in the
//   emulator's JIT. The guest sees the class that declares the method, so `declared` names it where it is a base class.
// A row says what the component is (Kind), not how a runtime hooks it: each side keeps its own reader and write-back.
// No Windows or LunaHook types here: selftest/guestil2cpp.cpp runs it on its own.
#include <cstring>

namespace UnityTextSetters
{
  enum Kind : int
  {
    Tmp,   // TextMeshPro: the rich text the component gets, written back in place (tmpembed on PC)
    Ugui,  // UnityEngine.UI.Text (uguiembed on PC: write-back, or the CanvasRenderer hide)
    Plain, // another text component: read, written back like any C# string
    Input, // what the player typed into a field (a name kept in the save): read, never written back
  };
  struct Row
  {
    const char *assembly, *ns, *klass, *name;
    int argc;             // parameters after `this`
    Kind kind;
    const char *declared; // the class that declares the method when it is a base class of `klass`, else nullptr
  };
  inline constexpr Row Rows[] = {
      {"Unity.TextMeshPro", "TMPro", "TMP_Text", "set_text", 1, Tmp, nullptr},
      {"Unity.TextMeshPro", "TMPro", "TextMeshPro", "set_text", 1, Tmp, "TMP_Text"},
      {"Unity.TextMeshPro", "TMPro", "TextMeshProUGUI", "SetText", 2, Tmp, "TMP_Text"},
      {"UnityEngine.UI", "UnityEngine.UI", "Text", "set_text", 1, Ugui, nullptr},
      {"UnityEngine.UIElementsModule", "UnityEngine.UIElements", "TextElement", "set_text", 1, Plain, nullptr},
      {"UnityEngine.UIElementsModule", "UnityEngine.UIElements", "TextField", "set_value", 1, Input, nullptr},
      {"UnityEngine.TextRenderingModule", "UnityEngine", "GUIText", "set_text", 1, Plain, nullptr},
      {"UnityEngine.TextRenderingModule", "UnityEngine", "TextMesh", "set_text", 1, Plain, nullptr},
      {"UGUI", "", "UILabel", "set_text", 1, Plain, nullptr}, // NGUI: no namespace
  };
  inline constexpr int Count = sizeof(Rows) / sizeof(Rows[0]);

  // The row of a method the guest found: its name, and the namespace and name of the class its record points at, which is the
  // class that declares it (a row's own class, or the base class in `declared`). Only rows whose text may be written: the guest
  // hooks no input fields.
  inline bool Declares(const Row &r, const char *klass)
  {
    return !strcmp(r.klass, klass) || (r.declared && !strcmp(r.declared, klass));
  }
  inline const Row *Guest(const char *ns, const char *klass, const char *name)
  {
    for (const auto &r : Rows)
      if (r.kind != Input && !strcmp(r.ns, ns) && !strcmp(r.name, name) && Declares(r, klass))
        return &r;
    return nullptr;
  }
}
