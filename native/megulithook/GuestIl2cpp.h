// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once
// MeguLit 2026-12-08 (yuzu: any Unity game, not only the titles in LunaHook's table). A Unity game on the Switch is IL2CPP: every
// text on screen goes through a handful of managed setters (TMPro.TMP_Text.set_text / SetText, UnityEngine.UI.Text.set_text),
// whose argument is the System.String the component draws. Their addresses differ per game and per version, but the IL2CPP
// runtime keeps a MethodInfo for each method of every class it has initialised, and the layout of that record is the same in
// every game of one IL2CPP generation:
//
//   MethodInfo   methodPointer, [virtualMethodPointer from metadata v29 on], invoker, name, klass, ...
//   Il2CppClass  image, gc_desc, name, namespaze, ...
//
// `name` points at the method's name in the metadata string table, which holds each name once. So: find the names in guest
// memory, find the pointers to them, read the class behind each and keep the ones that are text setters. No address is written
// down per game, and nothing is called in the guest.
// Pure logic over a list of readable memory runs: selftest/guestil2cpp.cpp drives this exact code on a made-up image.
#include <algorithm>
#include <cstdint>
#include <cstring>
#include <string>
#include <unordered_map>
#include <vector>

namespace MeguLitGuestIl2cpp
{
  struct Run
  {
    uint64_t gva; // guest address of the first byte
    const uint8_t *host;
    size_t size;
  };
  struct Memory
  {
    std::vector<Run> runs; // sorted by gva, not overlapping
    const uint8_t *At(uint64_t gva, size_t n) const
    {
      auto it = std::upper_bound(runs.begin(), runs.end(), gva, [](uint64_t v, const Run &r)
                                 { return v < r.gva; });
      if (it == runs.begin())
        return nullptr;
      --it;
      return gva - it->gva <= it->size && n <= it->size - (gva - it->gva) ? it->host + (gva - it->gva) : nullptr;
    }
    bool Pointer(uint64_t gva, uint64_t &out) const
    {
      auto p = At(gva, 8);
      if (!p)
        return false;
      memcpy(&out, p, 8);
      return true;
    }
    // a short zero-terminated ASCII name
    bool Name(uint64_t gva, std::string &out, size_t max = 48) const
    {
      out.clear();
      for (size_t i = 0; i <= max; i++)
      {
        auto p = At(gva + i, 1);
        if (!p)
          return false;
        if (!*p)
          return !out.empty();
        if (*p < 0x20 || *p > 0x7e)
          return false;
        out.push_back((char)*p);
      }
      return false;
    }
  };

  // A managed text setter: `method` is the guest address of its code, the string is its first argument after `this`.
  struct Setter
  {
    uint64_t method;
    std::string space, klass, name;
    bool operator==(const Setter &o) const { return method == o.method; }
  };
  inline bool TextClass(const std::string &space, const std::string &klass)
  {
    if (space == "TMPro")
      return klass == "TMP_Text" || klass == "TextMeshProUGUI" || klass == "TextMeshPro";
    if (space == "UnityEngine.UI")
      return klass == "Text";
    return space == "UnityEngine" && klass == "TextMesh";
  }

  // Guest addresses of a name that stands alone in a string table ("\0name\0").
  inline void Names(const Memory &m, const char *name, std::vector<uint64_t> &out)
  {
    size_t len = strlen(name) + 1; // with its terminator
    for (auto &r : m.runs)
    {
      if (r.size < len + 1)
        continue;
      const uint8_t *p = r.host + 1, *last = r.host + r.size - len; // the last place the name still fits
      while (p <= last && (p = (const uint8_t *)memchr(p, name[0], (size_t)(last - p) + 1)) != nullptr)
      {
        if (!p[-1] && !memcmp(p, name, len))
          out.push_back(r.gva + (uint64_t)(p - r.host));
        p++;
      }
    }
  }

  // The MethodInfo records whose name is at one of `names` and whose class `accept(namespace, class)` takes. Code lies in
  // [codeLo, codeHi): a record whose method pointer is elsewhere is not a record.
  template <class Accept>
  inline std::vector<Setter> Records(const Memory &m, uint64_t codeLo, uint64_t codeHi, std::vector<uint64_t> names, Accept accept)
  {
    std::vector<Setter> found;
    if (names.empty())
      return found;
    std::sort(names.begin(), names.end());
    uint64_t lo = names.front(), hi = names.back();
    for (auto &r : m.runs)
    {
      size_t skip = (size_t)((8 - (r.gva & 7)) & 7);
      for (size_t at = skip; at + 8 <= r.size; at += 8)
      {
        uint64_t v;
        memcpy(&v, r.host + at, 8);
        if (v < lo || v > hi || !std::binary_search(names.begin(), names.end(), v))
          continue;
        uint64_t field = r.gva + at; // MethodInfo::name
        for (uint64_t before : {(uint64_t)0x10, (uint64_t)0x18})
        {
          uint64_t method, klass, className, spaceName;
          if (!m.Pointer(field - before, method) || method < codeLo || method >= codeHi || (method & 3))
            continue;
          if (!m.Pointer(field + 8, klass) || !m.Pointer(klass + 0x10, className) || !m.Pointer(klass + 0x18, spaceName))
            continue;
          Setter s;
          s.method = method;
          if (!m.Name(className, s.klass) || !m.Name(spaceName, s.space) || !m.Name(v, s.name) || !accept(s.space, s.klass))
            continue;
          if (std::find(found.begin(), found.end(), s) == found.end())
            found.push_back(s);
          break;
        }
      }
    }
    return found;
  }

  // The text setters of TextMeshPro, uGUI and TextMesh.
  inline std::vector<Setter> TextSetters(const Memory &m, uint64_t codeLo, uint64_t codeHi)
  {
    std::vector<uint64_t> names;
    Names(m, "set_text", names);
    Names(m, "SetText", names);
    return Records(m, codeLo, codeHi, names, TextClass);
  }

  // One method of the game's own code, named in full (a title's draw.yuzuGuestMethods, YuzuGuestText.h GuestMethodsOf): a game that draws its dialogue through a
  // class of its own. The runtime makes the record when the class is first used, which may be well after boot.
  inline std::vector<Setter> Method(const Memory &m, uint64_t codeLo, uint64_t codeHi, const char *space, const char *klass, const char *name)
  {
    std::vector<uint64_t> names;
    Names(m, name, names);
    return Records(m, codeLo, codeHi, names, [&](const std::string &s, const std::string &k)
                   { return s == space && k == klass; });
  }

  // Where an instance field of a class lies in its objects, by name: the runtime keeps a FieldInfo for every field of a class it has
  // laid out (name, type, parent class, offset from the object's start), -1 when there is none yet. Two records that disagree are
  // no answer either.
  //
  //   FieldInfo   name, type, parent, int32 offset, token
  inline int Field(const Memory &m, const char *space, const char *klass, const char *name)
  {
    std::vector<uint64_t> names;
    Names(m, name, names);
    std::sort(names.begin(), names.end());
    int found = -1;
    for (auto &r : m.runs)
    {
      size_t skip = (size_t)((8 - (r.gva & 7)) & 7);
      for (size_t at = skip; at + 0x20 <= r.size; at += 8)
      {
        uint64_t v, parent, className, spaceName;
        memcpy(&v, r.host + at, 8);
        if (names.empty() || v < names.front() || v > names.back() || !std::binary_search(names.begin(), names.end(), v))
          continue;
        memcpy(&parent, r.host + at + 0x10, 8);
        int32_t offset;
        memcpy(&offset, r.host + at + 0x18, 4);
        std::string s, k;
        if (offset < 0x10 || offset >= 0x10000 || !m.Pointer(parent + 0x10, className) || !m.Pointer(parent + 0x18, spaceName) ||
            !m.Name(className, k) || !m.Name(spaceName, s) || s != space || k != klass)
          continue;
        if (found >= 0 && found != offset)
          return -1;
        found = offset;
      }
    }
    return found;
  }

  // Which stream a text component's lines go to. Each component is a stream of its own, except one: a scene that is loaded again
  // builds its text boxes again, so the dialogue box the bridge writes back into is destroyed (the runtime clears the managed
  // object's m_CachedPtr) and a new component of the same size takes its place. That new box keeps the stream of the box it
  // replaces, so its first line is hidden like the ones before it. 2026-12-18, 薄桜鬼異聞 on Eden: after a load the dialogue moved to
  // a new component, a stream the bridge had not switched on, and the first lines showed the game's own text until the bridge
  // followed. The name box is rebuilt at the same moment and is often called first; its size differs, so it stays a stream of its own.
  struct Box
  {
    float width = 0, height = 0;
    bool alive = true;
  };
  class Boxes
  {
    std::unordered_map<uint64_t, uint64_t> streams; // component -> its stream
    uint64_t armed = 0, armedStream = 0;            // the component last written back into, and its stream
    Box armedBox;

  public:
    // the stream of a call on `component`; look(c) reads component c as it is now. `took`: this call is the one where a rebuilt box
    // took over a stream
    template <class Look>
    uint64_t Stream(uint64_t component, Look look, bool *took = nullptr)
    {
      if (took)
        *took = false;
      auto known = streams.find(component);
      if (known != streams.end())
        return known->second;
      uint64_t stream = component;
      if (armed && armed != component && armedBox.width > 0 && armedBox.height > 0)
      {
        Box gone = look(armed), now = look(component);
        if (!gone.alive && now.alive && now.width == armedBox.width && now.height == armedBox.height)
          stream = armedStream;
      }
      if (took)
        *took = stream != component;
      streams[component] = stream;
      return stream;
    }
    // the bridge has switched `stream` on and `component` is the box it writes into
    void Armed(uint64_t component, uint64_t stream, const Box &box)
    {
      armed = component;
      armedStream = stream;
      armedBox = box;
    }
  };

  // The class of a managed object is System.String (an object starts with its Il2CppClass pointer).
  inline bool IsString(const Memory &m, uint64_t object)
  {
    uint64_t klass, className, spaceName;
    std::string name, space;
    return m.Pointer(object, klass) && m.Pointer(klass + 0x10, className) && m.Pointer(klass + 0x18, spaceName) && m.Name(className, name) &&
           m.Name(spaceName, space) && name == "String" && space == "System";
  }
}
