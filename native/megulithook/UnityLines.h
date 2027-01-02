// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once
// MeguLit 2026-12-23 draw.unityLines ("#cfg ... unityLines=1", =2 while the reader hides the game's text): the dialogue of a Unity
// game nobody calibrated, hidden and told with the place of each character. Included by Il2cppUiHide.h after its runtime helpers.
//
// Which component is the dialogue: the one a framework's message window holds (UnityRoles.h, role Line), else one the text of a
// switched-on stream was set on (the bridge picked that stream as the dialogue). A stream is a call site; the component is what
// stands on screen, so it stays the dialogue whichever call sets its next text.
// While hiding, that component draws nothing (CanvasRenderer alpha or cull, and for a TextMeshPro text its own alpha, for the
// sub-meshes of a fallback font). Its string is never written: the game reads it back, appends to it and keeps it in its log.
// Where the characters stand comes from the component's own layout, read and never changed:
//   TextMeshPro       TMP_Text.textInfo.characterInfo (origin, xAdvance, baseLine, pointSize)
//   uGUI Text         TextGenerator.verts (the glyph quads)
//   Utage novel text  UguiNovelTextGenerator: lines -> characters -> verts, the readings apart
// A window may give each of its rows a text component of its own, one under the other: together they are one line (RowsOf).
// A component whose layout cannot be read is not hidden: the game goes on showing it, and "lost" tells the kernel to read the
// text streams. A text that is typed letter by letter stays the game's until it is told: at no moment both sides are empty.
//
// Wire (Msg::Log, below LunaHost's 499 characters; core/unity-lines.cjs puts it together):
//   ToMe_UNITYLINE on | off
//   ToMe_UNITYLINE cells <TAB> role <TAB> page <TAB> hidden <TAB> sw <TAB> sh <TAB> em <TAB> rrggbb <TAB> at <TAB> count <TAB> x,y,w,h,code[r][,rrggbb];...
//                                               (a colour of its own only where a character differs from the line's)
//   ToMe_UNITYLINE gone <TAB> role <TAB> page
//   ToMe_UNITYLINE who <TAB> code;code;...      the speaker, before the first cells of a page (UTF-16, hex)
//   ToMe_UNITYLINE lost                         the dialogue on screen cannot be placed
#include "UnityLineCells.h"
#include "LineReport.h"

namespace Il2cppUiHide
{
  using namespace LineReport;
  struct LineMeta
  {
    void *(*element)(void *klass);
    int (*size)(void *klass, uint32_t *align);
    void *(*type)(void *klass), *(*object)(void *type), *(*objectIn)(void *domain, void *type), *(*domain)(); // typeof(klass): IL2CPP, Mono
  };
  static LineMeta LM{};
  static void ArmLines(HMODULE runtime, const char *prefix)
  {
    const std::string p = prefix;
    if (!Get(runtime, (p + "class_get_element_class").c_str(), LM.element) || !Get(runtime, (p + "class_value_size").c_str(), LM.size)) { LM = LineMeta{}; return; }
    Get(runtime, (p + "class_get_type").c_str(), LM.type);
    if (Get(runtime, (p + "domain_get").c_str(), LM.domain) && p == "mono_") Get(runtime, "mono_type_get_object", LM.objectIn);
    else Get(runtime, (p + "type_get_object").c_str(), LM.object);
  }
  static void *CameraClass = nullptr, *GroupClass = nullptr, *ClickClass = nullptr; // UnityEngine.Camera, CanvasGroup and IPointerClickHandler, looked up with the owner hooks

  /* A component taken for the dialogue. sentences: how many different texts stood in it; from the second one on it stays one when the
     bridge moves on to another stream (a game with an ADV and an NVL window). words: what it said when last set, without the tags;
     order goes up with new words only, so a component that is given the same text every frame (a typewriter that recolours it) is not
     the newest for ever. set: the order of the last set_text looked at. */
  struct Body { void *component; uintptr_t handle; UnityLineCells::Pace pace; int sentences; unsigned order; std::wstring words; unsigned set; std::wstring name; UnityLineCells::TintPace tints;
    std::vector<void *> rows, copies; bool alone = false; }; // rows: the components of its window's rows, top first, itself among them (empty: it is the only one); copies: their shadows
  static std::vector<Body> Bodies;
  static std::vector<Hidden> LineMesh, LineText; // what is undrawn for the line and its name: the renderer, the TextMeshPro alpha
  static UnityLineCells::Pace NamePace;
  static Told ToldLine, ToldName;
  static unsigned LinePages = 0, WhoPage = 0;
  static bool LinesTold = false, LineLost = false;
  static ULONGLONG LineNext = 0;

  static void *FieldRef(void *object, const char *name)
  {
    auto &M = UnityRoles::M;
    void *f = object ? M.field(M.class_of(object), name) : nullptr;
    return f ? UnityRoles::Ref(object, M.offset(f)) : nullptr;
  }
  template <class T> static bool FieldValue(void *object, const char *name, T &out)
  {
    auto &M = UnityRoles::M;
    void *f = object ? M.field(M.class_of(object), name) : nullptr;
    if (!f) return false;
    out = *(T *)((char *)object + M.offset(f));
    return true;
  }
  /* a one-dimensional array: class and monitor, bounds, length, elements; the same in Mono and IL2CPP */
  static int ArrayLength(void *array) { return array ? *(int *)((char *)array + 3 * sizeof(void *)) : 0; }
  static char *ArrayData(void *array) { return (char *)array + 4 * sizeof(void *); }
  static int ElementSize(void *array, void *&element)
  {
    element = LM.element && LM.size ? LM.element(UnityRoles::M.class_of(array)) : nullptr;
    uint32_t align = 0;
    return element ? LM.size(element, &align) : 0;
  }
  /* a field inside an array element: the runtime counts from the start of the boxed value */
  static int Inside(void *klass, const char *name)
  {
    void *f = klass ? UnityRoles::M.field(klass, name) : nullptr;
    return f ? UnityRoles::M.offset(f) - 2 * (int)sizeof(void *) : -1;
  }
  static bool ListOf(void *list, void *&items, int &size)
  {
    items = FieldRef(list, "_items");
    return items && FieldValue(list, "_size", size) && size >= 0 && size <= ArrayLength(items);
  }

  struct Vec3 { float x, y, z; };
  struct Layout
  {
    std::vector<UnityLineCells::Cell> cells;
    float em = 0;
    int colour = -1; // rrggbb, -1 unknown
    void Colour(const unsigned char *c) { if (colour < 0) colour = c[0] << 16 | c[1] << 8 | c[2]; }
  };

  /* TMPro.TextMeshPro (3D) has ten font units to one of its own, TextMeshProUGUI one */
  static float TmpScale(void *component)
  {
    auto &M = UnityRoles::M;
    for (void *k = M.class_of(component); k; k = M.parent(k))
    {
      const char *name = M.class_name(k);
      if (name && !strcmp(name, "TextMeshPro")) return .1f;
    }
    return 1.f;
  }
  static bool TmpCells(void *component, Layout &out)
  {
    void *info = FieldRef(component, "m_textInfo"), *array = info ? FieldRef(info, "characterInfo") : nullptr, *element = nullptr;
    int count = 0;
    if (!array || !FieldValue(info, "characterCount", count) || count <= 0 || count > 4000 || count > ArrayLength(array)) return false;
    const int stride = ElementSize(array, element);
    const int character = Inside(element, "character"), size = Inside(element, "pointSize"), origin = Inside(element, "origin"),
              advance = Inside(element, "xAdvance"), base = Inside(element, "baseLine"), colour = Inside(element, "color");
    if (stride <= 0 || character < 0 || size < 0 || origin < 0 || advance < 0 || base < 0) return false;
    const float scale = TmpScale(component);
    char *first = ArrayData(array);
    float largest = 0;
    for (int i = 0; i < count; i++) largest = (std::max)(largest, *(float *)(first + i * stride + size));
    if (!(largest > 0)) return false;
    out.em = largest * scale;
    for (int i = 0; i < count; i++)
    {
      char *ch = first + i * stride;
      const wchar_t c = *(wchar_t *)(ch + character);
      if (c == L'\n' || c == L'\v') { out.cells.push_back({0, 0, 0, 0, L'\n', false}); continue; }
      if (c < 0x20 || c == 0x200b || c == 0x2060 || c == 0xfeff) continue;
      const float points = *(float *)(ch + size), em = points * scale, line = *(float *)(ch + base);
      const float x0 = *(float *)(ch + origin), x1 = *(float *)(ch + advance);
      const bool kana = c >= 0x3040 && c <= 0x30ff;
      out.cells.push_back({x0, line - em * .12f, x1 > x0 ? x1 : x0 + em, line + em * .88f, c, kana && points <= largest * .62f, colour >= 0 ? UnityLineCells::Colour((unsigned char *)(ch + colour)) : -1});
      if (colour >= 0) out.Colour((unsigned char *)(ch + colour));
    }
    return !out.cells.empty();
  }

  static bool Quad(char *first, int stride, float k, UnityLineCells::Ink &ink)
  {
    ink.x0 = ink.y0 = 1e30f; ink.x1 = ink.y1 = -1e30f;
    for (int i = 0; i < 4; i++)
    {
      const Vec3 &p = *(Vec3 *)(first + i * stride);
      ink.x0 = (std::min)(ink.x0, p.x * k); ink.x1 = (std::max)(ink.x1, p.x * k);
      ink.y0 = (std::min)(ink.y0, p.y * k); ink.y1 = (std::max)(ink.y1, p.y * k);
    }
    return ink.x1 > ink.x0 && ink.y1 > ink.y0;
  }
  static UnityLineCells::BodySizes Sizes; // main thread only
  static bool TextCells(void *component, const std::wstring &text, Layout &out)
  {
    void *generator = FieldRef(component, "m_TextCache"), *list = generator ? FieldRef(generator, "m_Verts") : nullptr;
    void *items = nullptr, *element = nullptr;
    int size = 0, points = 0;
    if (!list || !ListOf(list, items, size) || size < 4 || !Read(component, "get_fontSize", points) || points <= 0) return false;
    const int stride = ElementSize(items, element), colour = Inside(element, "color");
    if (stride <= 0 || Inside(element, "position") != 0) return false;
    float pixels = 1;
    Read(component, "get_pixelsPerUnit", pixels);
    if (!(pixels > 0)) return false;
    bool rich = true;
    Read(component, "get_supportRichText", rich);
    const auto quads = UnityLineCells::Quads(text, rich, size / 4);
    if (quads.size() != text.size()) return false;
    const auto tag = rich ? UnityLineCells::Tags(text) : std::vector<bool>(text.size(), false);
    std::vector<UnityLineCells::Ink> inks;
    std::vector<float> faces;
    for (size_t i = 0; i < text.size(); i++)
    {
      if (tag[i] || text[i] == L'\r') continue;
      UnityLineCells::Ink ink{0, 0, 0, 0, text[i], false, false};
      if (quads[i] >= 0)
      {
        char *q = ArrayData(items) + (size_t)quads[i] * 4 * stride;
        ink.drawn = Quad(q, stride, 1 / pixels, ink);
        if (ink.drawn && !UnityLineCells::Narrow(text[i]) && !UnityLineCells::Aside(text[i])) faces.push_back((std::max)(ink.x1 - ink.x0, ink.y1 - ink.y0));
        if (ink.drawn && colour >= 0) { out.Colour((unsigned char *)(q + colour)); ink.colour = UnityLineCells::Colour((unsigned char *)(q + colour)); }
      }
      inks.push_back(ink);
    }
    out.em = (float)points;
    /* a text that shrinks to its box (best fit) is smaller than its font size says */
    if (!faces.empty()) { const float face = UnityLineCells::Middle(faces); if (out.em > face * 1.45f) out.em = face / .92f; }
    out.em = Sizes.Of(component, inks, out.em);
    out.cells = UnityLineCells::FromInk(inks, out.em);
    return !out.cells.empty();
  }

  // Utage's own text (UguiNovelText), old (CharData.c, generator.lineDataList) and new (properties, generator.info)
  static bool UtageRow(void *list, bool reading, Layout &out, std::vector<UnityLineCells::Ink> &inks, float &em)
  {
    void *items = nullptr;
    int size = 0;
    if (!list || !ListOf(list, items, size) || size > 4000) return false;
    for (int i = 0; i < size; i++)
    {
      void *ch = ((void **)ArrayData(items))[i];
      void *data = ch ? FieldRef(ch, "charData") : nullptr, *verts = ch ? FieldRef(ch, "verts") : nullptr;
      wchar_t c = 0;
      if (!data || (!FieldValue(data, "c", c) && !FieldValue(data, "<Char>k__BackingField", c)) || c < 0x20) continue;
      UnityLineCells::Ink ink{0, 0, 0, 0, c, reading, false};
      int points = 0;
      if (!reading && FieldValue(ch, "fontSize", points) && (float)points > em) em = (float)points;
      void *element = nullptr;
      const int stride = verts && ArrayLength(verts) >= 4 ? ElementSize(verts, element) : 0;
      if (stride > 0 && Inside(element, "position") == 0)
      {
        ink.drawn = Quad(ArrayData(verts), stride, 1, ink);
        const int colour = Inside(element, "color");
        if (ink.drawn && !reading && colour >= 0)
        {
          out.Colour((unsigned char *)(ArrayData(verts) + colour));
          ink.colour = UnityLineCells::Colour((unsigned char *)(ArrayData(verts) + colour));
        }
      }
      inks.push_back(ink);
    }
    return true;
  }
  static void Fields(const char *what, void *object)
  {
    static void *(*next)(void *, void **) = nullptr;
    static const char *(*name)(void *) = nullptr;
    HMODULE module = GetModuleHandleW(L"GameAssembly.dll");
    if (!next && module) { next = (decltype(next))GetProcAddress(module, "il2cpp_class_get_fields"); name = (decltype(name))GetProcAddress(module, "il2cpp_field_get_name"); }
    if (!object) { Msg::Log("ToMe_UNITYWHY %s null", what); return; }
    auto &M = UnityRoles::M;
    for (void *k = M.class_of(object); k; k = M.parent(k))
    {
      std::string line;
      void *it = nullptr;
      if (next && name) while (void *f = next(k, &it)) { line += name(f); line += ':'; line += std::to_string(M.offset(f)); line += ' '; if (line.size() > 300) { Msg::Log("ToMe_UNITYWHY %s %s %s", what, M.class_name(k), line.c_str()); line.clear(); } }
      Msg::Log("ToMe_UNITYWHY %s %s %s", what, M.class_name(k), line.c_str());
      if (M.class_name(k) && (!strcmp(M.class_name(k), "MonoBehaviour") || !strcmp(M.class_name(k), "Text"))) break;
    }
  }
  static void *FirstOf(void *list)
  {
    void *items = nullptr; int size = 0;
    const bool ok = list && ListOf(list, items, size);
    Msg::Log("ToMe_UNITYWHY list %p ok %d size %d", list, (int)ok, size);
    return ok && size > 0 ? ((void **)ArrayData(items))[0] : nullptr;
  }
  static void TellWhy(void *component)
  {
    static int times = 0;
    if (times++ > 6) return;
    Fields("component", component);
    void *generator = FieldRef(component, "textGenerator");
    Fields("generator", generator);
    if (!generator) return;
    void *info = FieldRef(generator, "info");
    Fields("info", info);
    void *lines = FieldRef(generator, "lineDataList");
    if (!lines) lines = FieldRef(info, "<LineDataList>k__BackingField");
    void *line = FirstOf(lines);
    Fields("line", line);
    void *ch = FirstOf(FieldRef(line, "characters"));
    Fields("char", ch);
    Fields("data", FieldRef(ch, "charData"));
  }
  static bool UtageCells(void *generator, Layout &out)
  {
    void *lines = FieldRef(generator, "lineDataList");
    if (!lines) lines = FieldRef(FieldRef(generator, "info"), "<LineDataList>k__BackingField");
    void *items = nullptr;
    int size = 0;
    if (!lines || !ListOf(lines, items, size) || size <= 0 || size > 400) return false;
    std::vector<std::vector<UnityLineCells::Ink>> rows(size), readings(size);
    for (int i = 0; i < size; i++)
    {
      void *line = ((void **)ArrayData(items))[i];
      if (!line || !UtageRow(FieldRef(line, "characters"), false, out, rows[i], out.em)) return false;
      UtageRow(FieldRef(line, "rubyCharacters"), true, out, readings[i], out.em);
    }
    if (!(out.em > 0)) return false;
    std::vector<UnityLineCells::Ink> all;
    for (auto &row : rows) { all.insert(all.end(), row.begin(), row.end()); all.push_back({0, 0, 0, 0, L'\n', false, false}); }
    out.em = Sizes.Of(generator, all, out.em);
    for (int i = 0; i < size; i++)
    {
      for (auto &c : UnityLineCells::FromInk(rows[i], out.em)) out.cells.push_back(c);
      for (auto &k : readings[i]) if (k.drawn) out.cells.push_back({k.x0, k.y0, k.x1, k.y1, k.c, true});
    }
    return !out.cells.empty();
  }

  static std::wstring TextOf(void *component)
  {
    auto s = (MonoString *)Call(component, "get_text");
    return s && s->length > 0 && s->length < 8000 ? std::wstring((const wchar_t *)s->chars, (size_t)s->length) : std::wstring();
  }
  static bool Measure(void *component, Layout &out)
  {
    if (IsTmp(component)) return TmpCells(component, out);
    if (void *generator = FieldRef(component, "textGenerator")) return UtageCells(generator, out);
    return TextCells(component, TextOf(component), out);
  }

  // The way from the component's units to screen pixels. false: it is not on screen
  static bool Project(void *component, int sw, int sh, UnityChoiceText::Projection &projection, UnityChoiceText::Matrix &matrix)
  {
    void *transform = Call(component, "get_transform");
    if (!transform || !Read(transform, "get_localToWorldMatrix", matrix)) return false;
    void *canvas = Call(component, "get_canvas"), *root = canvas ? Call(canvas, "get_rootCanvas") : nullptr, *camera = nullptr;
    if (!root) root = canvas;
    projection = {sh, false};
    if (root)
    {
      bool shown = true;
      if ((Read(root, "get_isActiveAndEnabled", shown) || Read(root, "get_enabled", shown)) && !shown) return false;
      int mode = 0;
      if (!Read(root, "get_renderMode", mode)) return false;
      if (mode == 0) return true;
      camera = Call(root, "get_worldCamera");
      if (!camera && mode == 1) return true; // a camera canvas without its camera is laid over the screen
    }
    if (!camera && CameraClass)
    {
      static void *main = nullptr;
      if (!main) main = A.method(CameraClass, "get_main", 0);
      void *exc = nullptr;
      camera = main ? A.invoke(main, nullptr, nullptr, &exc) : nullptr;
      if (exc) camera = nullptr;
    }
    if (!camera || !Read(camera, "get_worldToCameraMatrix", projection.view) || !Read(camera, "get_projectionMatrix", projection.projection) ||
        !Read(camera, "get_pixelRect", projection.viewport)) return false;
    /* a camera that draws into a picture the game then shows on the whole screen */
    if (Call(camera, "get_targetTexture")) projection.viewport = {0, 0, (float)sw, (float)sh};
    projection.camera = true;
    return true;
  }
  static bool CanvasOff(void *canvas)
  {
    bool shown = true;
    return canvas && (Read(canvas, "get_isActiveAndEnabled", shown) || Read(canvas, "get_enabled", shown)) && !shown;
  }
  static void *TypeOf(void *klass)
  {
    void *type = klass && LM.type ? LM.type(klass) : nullptr;
    return !type ? nullptr : LM.object ? LM.object(type) : LM.objectIn ? LM.objectIn(LM.domain(), type) : nullptr;
  }
  // The alpha of the canvas groups above, asked one by one: a build that stripped GetInheritedAlpha still fades its windows with them
  static float GroupsAlpha(void *component)
  {
    void *type = TypeOf(GroupClass);
    void *holder = type ? Call(component, "get_gameObject") : nullptr;
    float alpha = 1;
    for (int i = 0; holder && i < 16; i++)
    {
      bool all = true, on = true, alone = false;
      float own = 1;
      void *args[] = {type, &all};
      void *group = Call(holder, "GetComponentInParent", args, 2);
      if (!group) group = Call(holder, "GetComponentInParent", args, 1);
      if (!group) break;
      if ((!Read(group, "get_enabled", on) || on) && Read(group, "get_alpha", own)) alpha *= own;
      if (Read(group, "get_ignoreParentGroups", alone) && alone) break;
      holder = Call(Call(Call(group, "get_transform"), "get_parent"), "get_gameObject");
    }
    return alpha;
  }
  // On, its canvas too, and not faded out with its window by a canvas group
  static bool Seeable(void *component)
  {
    bool active = false;
    float alpha = 1;
    if (!Read(component, "get_isActiveAndEnabled", active) || !active) return false;
    void *renderer = Call(component, "get_canvasRenderer");
    if (!renderer) return true;
    if (CanvasOff(Call(component, "get_canvas"))) return false;
    if (!Read(renderer, "GetInheritedAlpha", alpha)) alpha = GroupsAlpha(component);
    return alpha > .3f;
  }
  static void TellWay(void *component)
  {
    static int times = 0;
    if (times++ > 2) return;
    UnityChoiceText::Matrix m{}; UnityChoiceText::Projection p{};
    void *transform = Call(component, "get_transform");
    const bool world = Read(transform, "get_localToWorldMatrix", m);
    Msg::Log("ToMe_UNITYWHY way transform %d world %d (%s)", transform != nullptr, (int)world, Why);
    void *canvas = Call(component, "get_canvas"); Msg::Log("ToMe_UNITYWHY way canvas %d (%s)", canvas != nullptr, Why);
    void *root = Call(canvas, "get_rootCanvas"); Msg::Log("ToMe_UNITYWHY way root %d (%s)", root != nullptr, Why);
    if (!root) root = canvas;
    bool shown = true; int mode = -1;
    const bool on = Read(root, "get_isActiveAndEnabled", shown); Msg::Log("ToMe_UNITYWHY way on %d %d (%s)", (int)on, (int)shown, Why);
    const bool enabled = Read(root, "get_enabled", shown); Msg::Log("ToMe_UNITYWHY way enabled %d %d (%s)", (int)enabled, (int)shown, Why);
    const bool moded = Read(root, "get_renderMode", mode); Msg::Log("ToMe_UNITYWHY way mode %d %d (%s)", (int)moded, mode, Why);
    void *camera = Call(root, "get_worldCamera"); Msg::Log("ToMe_UNITYWHY way camera %d (%s) class %d", camera != nullptr, Why, CameraClass != nullptr);
    if (!camera && CameraClass) { void *main = A.method(CameraClass, "get_main", 0), *exc = nullptr; camera = main ? A.invoke(main, nullptr, nullptr, &exc) : nullptr; Msg::Log("ToMe_UNITYWHY way main %d %d %d", main != nullptr, camera != nullptr, exc != nullptr); }
    const bool v = Read(camera, "get_worldToCameraMatrix", p.view); Msg::Log("ToMe_UNITYWHY way view %d (%s)", (int)v, Why);
    const bool q = Read(camera, "get_projectionMatrix", p.projection); Msg::Log("ToMe_UNITYWHY way projection %d (%s)", (int)q, Why);
    const bool r = Read(camera, "get_pixelRect", p.viewport); Msg::Log("ToMe_UNITYWHY way viewport %d (%s)", (int)r, Why);
    for (const char *n : {"get_orthographic", "get_orthographicSize", "get_fieldOfView", "get_aspect", "get_nearClipPlane", "get_farClipPlane", "get_rect", "get_pixelWidth", "get_pixelHeight"}) Msg::Log("ToMe_UNITYWHY way has %s %d", n, camera && Find(camera, n, 0) != nullptr);
    for (const char *n : {"WorldToScreenPoint", "WorldToViewportPoint"}) for (int k = 1; k < 3; k++) Msg::Log("ToMe_UNITYWHY way has %s/%d %d", n, k, camera && Find(camera, n, k) != nullptr);
    for (const char *n : {"UnityEngine.Camera::get_worldToCameraMatrix_Injected", "UnityEngine.Camera::get_projectionMatrix_Injected", "UnityEngine.Camera::get_pixelRect_Injected", "UnityEngine.Camera::WorldToScreenPoint_Injected", "UnityEngine.Canvas::get_renderMode", "UnityEngine.Canvas::get_worldCamera", "UnityEngine.Transform::get_localToWorldMatrix_Injected"}) Msg::Log("ToMe_UNITYWHY way icall %s %d", n, A.icall(n) != nullptr);
    UnityChoiceText::Projection projection{}; UnityChoiceText::Matrix matrix{}; UnityChoiceText::Box b{};
    const bool done = Project(component, 1080, 1080, projection, matrix), boxed = done && projection.box(matrix, 0, 0, 26, 26, b);
    Msg::Log("ToMe_UNITYWHY way project %d box %d  %d %d %d %d", (int)done, (int)boxed, b.l, b.t, b.r, b.b);
    Msg::Log("ToMe_UNITYWHY way world %g %g %g %g / %g %g %g %g", ((float *)&m)[0], ((float *)&m)[1], ((float *)&m)[5], ((float *)&m)[10], ((float *)&m)[12], ((float *)&m)[13], ((float *)&m)[14], ((float *)&m)[15]);
  }
  /* the cells on screen, "x,y,w,h,code;" with r after the code for a character of a reading. false: the text is not on screen */
  static bool Place(void *component, const Layout &layout, int sw, int sh, std::vector<std::wstring> &cells, int &em)
  {
    UnityChoiceText::Projection projection{};
    UnityChoiceText::Matrix matrix{};
    UnityChoiceText::Box b{};
    if (!Project(component, sw, sh, projection, matrix) || !projection.box(matrix, 0, 0, layout.em, layout.em, b)) return false;
    em = b.b - b.t;
    if (em < 4 || layout.cells.size() > 1500) return false; // more than the reader takes: the game goes on drawing it
    int inside = 0, outside = 0;
    for (auto &c : layout.cells)
    {
      wchar_t cell[96];
      if (c.c == L'\n') { cells.push_back(L"0,0,0,0,a;"); continue; }
      if (!projection.box(matrix, c.x0, c.y0, c.x1, c.y1, b)) return false;
      (b.l < -2 || b.t < -2 || b.r > sw + 2 || b.b > sh + 2 ? outside : inside)++;
      swprintf_s(cell, L"%d,%d,%d,%d,%x%ls;", b.l, b.t, b.r - b.l, b.b - b.t, (unsigned)c.c, c.reading ? L"r" : L"");
      cells.push_back(cell);
    }
    return inside > 0 && outside * 4 <= inside;
  }

  /* everything undrawn but the components in keep is drawn again */
  static void Uncover(const std::vector<void *> &keep)
  {
    for (auto *list : {&LineMesh, &LineText})
      for (size_t i = list->size(); i-- > 0;)
      {
        void *c = (*list)[i].component;
        if (std::find(keep.begin(), keep.end(), c) == keep.end()) SetLabelHidden(c, false, *list);
      }
  }
  // One component undrawn, and kept so when the game sets a value of its own (a fade). false: no way to hide it here
  static bool CoverText(void *component)
  {
    if (Restored) ResetEvent(Restored);
    bool covered = false;
    if (Call(component, "get_canvasRenderer")) // 3D text has a mesh renderer: only its own alpha hides it
    {
      HideOne(component, false, nullptr, LineMesh);
      for (auto &h : LineMesh)
      {
        float now = 0;
        if (h.component != component || !Alpha(h.renderer, now)) continue;
        if (now != HiddenValue) h.saved = now;
        covered = now == HiddenValue || SetAlpha(h.renderer, HiddenValue);
      }
    }
    if (IsTmp(component)) covered = SetLabelHidden(component, true, LineText) || covered;
    return covered;
  }

  static std::wstring ObjectName(void *component) { return NameOf(Call(component, "get_gameObject")); }
  // its own name and that of the object it sits in: tells a window's text from another text called as shortly ("Text")
  static std::wstring PlaceName(void *component)
  {
    const auto above = Above(component, 1);
    return ObjectName(component) + L"/" + (above.empty() ? std::wstring() : NameOf(Call(above[0], "get_gameObject")));
  }
  /* One of several like it in the same place: a row of the backlog or of a list, all made from one template */
  static bool OneOfMany(const Plate &plate)
  {
    const std::wstring name = ObjectName(plate.component);
    const auto above = Above(plate.component, 5);
    for (auto &p : Seen)
    {
      if (p.component == plate.component || p.name || !(p.tp == plate.tp) || !Seeable(p.component) || ObjectName(p.component) != name || !Dialogue(TextOf(p.component))) continue;
      for (void *x : Above(p.component, 5)) if (std::find(above.begin(), above.end(), x) != above.end()) return true;
    }
    return false;
  }
  static bool Has(const std::vector<void *> &list, void *component) { return std::find(list.begin(), list.end(), component) != list.end(); }
  static std::vector<void *> Parts(const Body &b) { return b.rows.empty() ? std::vector<void *>{b.component} : b.rows; }
  // the component is a body, a row of one or the shadow of a row
  static bool Taken(void *component)
  {
    for (auto &b : Bodies) if (b.component == component || Has(b.rows, component) || Has(b.copies, component)) return true;
    return false;
  }
  static bool OnScreen(const Body &b) { for (void *c : Parts(b)) if (Seeable(c)) return true; return false; }
  static Body *BodyOf(void *component) { for (auto &b : Bodies) if (b.component == component) return &b; return nullptr; }
  // What the component's string says without its tags and blanks. TextMeshPro has far more tags than uGUI (line-height, alpha, #ff0000)
  static std::vector<bool> TagsOf(void *component, const std::wstring &text) { return IsTmp(component) ? UnityLineCells::TmpTags(text) : UnityLineCells::Tags(text); }
  static std::wstring Words(void *component)
  {
    const std::wstring text = TextOf(component);
    const auto tag = TagsOf(component, text);
    std::wstring out;
    for (size_t i = 0; i < text.size(); i++) if (!tag[i]) out += text[i];
    return Flat(out);
  }
  static std::wstring WordsOf(const Body &b) { std::wstring out; for (void *c : Parts(b)) if (b.rows.empty() || Seeable(c)) out += Words(c); return out; }
  /* 2027-01-01 (player, 逆転裁判123 成歩堂セレクション): a message window whose rows are text components of their own. Only the first was followed:
     the game's second row stayed on the screen in the reader's text, and the sentence was read and translated by halves.
     The rows of one window are made alike: same class and font size, boxes of one size, one exactly under the other at an even distance
     of about a line. A name plate, a list of choices or a second language has a box of its own size or something to press. What the
     components say does not count, a row that is still empty belongs to them as well. */
  struct Box { float x, y, w, h; };
  struct Spot { UnityChoiceText::Matrix at; Box box; float em; };
  static bool SpotOf(void *component, Spot &out)
  {
    int points = 0;
    void *transform = Call(component, "get_transform");
    if (IsTmp(component)) { if (!FieldValue(component, "m_fontSize", out.em)) return false; out.em *= TmpScale(component); }
    else { if (!Read(component, "get_fontSize", points)) return false; out.em = (float)points; }
    return out.em > 0 && transform && Read(transform, "get_rect", out.box) && Read(transform, "get_localToWorldMatrix", out.at);
  }
  static bool Near(float a, float b) { return std::fabs(a - b) <= (std::max)(.5f, std::fabs(b) * .02f); }
  // something to press is made of this text alone, not of the window it shares with the line
  static bool Button(void *component, void *line)
  {
    void *type = TypeOf(ClickClass);
    if (!type) return false;
    const auto window = Above(line, 12);
    for (void *t = Call(component, "get_transform"); t && !Has(window, t); t = Call(t, "get_parent"))
    {
      bool all = false;
      void *args[] = {type, &all}, *box = Call(t, "get_gameObject");
      if (Call(box, "GetComponentInChildren", args, 2) || Call(box, "GetComponentInChildren", args, 1)) return true;
    }
    return false;
  }
  static void RowsOf(Body &b)
  {
    b.rows.clear(); b.copies.clear();
    Spot own;
    if (b.alone || UnityRoles::RoleOf(b.component).role == UnityRoles::Line || !SpotOf(b.component, own)) return;
    const float *m = own.at.m, across = m[0] * m[0] + m[1] * m[1] + m[2] * m[2], up = m[4] * m[4] + m[5] * m[5] + m[6] * m[6];
    if (!(across > 0) || !(up > 0)) return;
    std::vector<std::pair<float, void *>> column; // how far above the body
    for (auto &p : Seen)
    {
      Spot s;
      if (p.name || p.component == b.component || UnityRoles::M.class_of(p.component) != UnityRoles::M.class_of(b.component) || !SpotOf(p.component, s)) continue;
      if (!Near(s.box.w, own.box.w) || !Near(s.box.h, own.box.h) || !Near(s.em, own.em)) continue;
      const float d[3] = {s.at.m[12] - m[12], s.at.m[13] - m[13], s.at.m[14] - m[14]};
      const float x = (d[0] * m[0] + d[1] * m[1] + d[2] * m[2]) / across, y = (d[0] * m[4] + d[1] * m[5] + d[2] * m[6]) / up;
      if (std::fabs(x) < own.em * .25f && SameWindow(b.component, p.component) && !Button(p.component, b.component)) column.push_back({y, p.component});
    }
    std::sort(column.begin(), column.end(), [](auto &l, auto &r) { return std::fabs(l.first) < std::fabs(r.first); });
    float pitch = 0;
    std::vector<std::pair<float, void *>> rows{{0.f, b.component}};
    for (int way : {1, -1})
    {
      float last = 0;
      for (auto &c : column)
      {
        const float gap = c.first * way - last;
        if (gap < own.em * .8f || gap > own.em * 2.5f || (pitch > 0 && std::fabs(gap - pitch) > pitch * .15f)) continue;
        if (!(pitch > 0)) pitch = gap;
        rows.push_back(c); last = c.first * way;
      }
    }
    if (rows.size() < 2) return;
    std::sort(rows.begin(), rows.end(), [](auto &l, auto &r) { return l.first > r.first; });
    for (auto &r : rows) b.rows.push_back(r.second);
    for (auto &c : column)
      if (!Has(b.rows, c.second)) for (auto &r : rows) if (std::fabs(c.first - r.first) < own.em * .5f) { b.copies.push_back(c.second); break; }
  }
  /* looked up again when the game set a text on a new component (Seen), and now and then: a window is laid out after its first text */
  static ULONGLONG RowsNext = 0;
  static uintptr_t RowsSeen = 0;
  static void Regroup(bool now = false)
  {
    uintptr_t seen = Seen.size();
    for (auto &p : Seen) seen = seen * 31 + (uintptr_t)p.component;
    if (!now && seen == RowsSeen && GetTickCount64() < RowsNext) return;
    RowsSeen = seen; RowsNext = GetTickCount64() + 500;
    for (size_t i = 0; i < Bodies.size(); i++)
    {
      RowsOf(Bodies[i]);
      for (size_t k = Bodies.size(); k-- > i + 1;)
        if (Has(Bodies[i].rows, Bodies[k].component) || Has(Bodies[i].copies, Bodies[k].component)) { A.gc_free(Bodies[k].handle); Bodies.erase(Bodies.begin() + k); }
    }
  }
  /* what a proven dialogue component is called: a game that builds its window anew for every line has a new component under the old name */
  static std::vector<std::wstring> Named, Speakers; // said one line, said two
  static bool Speaker(const std::wstring &name) { return std::find(Speakers.begin(), Speakers.end(), name) != Speakers.end(); }
  static bool Spoken(const Body &b) { return b.sentences >= 2 || Speaker(b.name); }
  /* not the dialogue: a question or a request of the game's windows (one in a component called as the lines' is a character's), the log, a list */
  static bool Aside(const Plate &p)
  {
    const std::wstring words = Words(p.component);
    if (!Speaker(PlaceName(p.component))) return SystemText(words) || OneOfMany(p);
    return ((Read16.empty() || Read16.back() != words) && Logged(words)) || OneOfMany(p); // the last line again: its window was built anew
  }
  /* a box of the game's own: something to press sits right beside its text (「《資料》が更新されました！」 [更新ページを開く]) */
  static bool Pressed(const Plate &p)
  {
    void *type = TypeOf(ClickClass);
    if (!type) return false;
    for (void *t : Above(p.component, 3))
    {
      for (auto &b : Bodies) for (void *over : Above(b.component, 12)) if (over == t) return false; // the whole screen's
      bool all = false;
      void *args[] = {type, &all}, *box = Call(t, "get_gameObject");
      if (Call(box, "GetComponentInChildren", args, 2) || Call(box, "GetComponentInChildren", args, 1)) return true;
    }
    return false;
  }
  static void Learn(const Plate &p)
  {
    for (size_t i = Bodies.size(); i-- > 0;)
      if ((Bodies[i].sentences < 2 && !OnScreen(Bodies[i])) || (Bodies.size() >= 4 && !i)) { A.gc_free(Bodies[i].handle); Bodies.erase(Bodies.begin() + i); }
    Bodies.push_back({p.component, Keep(p.component), {}, 0, p.order, Words(p.component), p.order, PlaceName(p.component)});
    Regroup(true);
    Msg::Log(L"ToMe_UIHIDE dialogue component %p%ls %ls", p.component, p.owner ? L" (framework)" : L"", PlaceName(p.component).substr(0, 60).c_str());
  }
  /* The text calls the bridge chose. It chooses one caller of the call (the context), and not always the window's: 2026-12-24 (live)
     it stayed with the title's buttons in one start out of eight and moved to the log's rows with every look at them. Which component
     speaks is found here. */
  static std::vector<uint64_t> Setters;
  static void FindBodies()
  {
    for (auto &p : Seen)
      if (p.known && std::find(Setters.begin(), Setters.end(), p.tp.addr) == Setters.end() && check_embed_able(p.tp)) Setters.push_back(p.tp.addr);
    unsigned newest = 0;
    const Body *standing = nullptr; // a line on screen in a component that has said lines before
    Regroup();
    for (auto &b : Bodies)
    {
      const auto parts = Parts(b);
      unsigned set = 0;
      for (auto &p : Seen) if (Has(parts, p.component)) set = (std::max)(set, p.order);
      if (!set) continue;
      if (b.set != set)
      {
        b.set = set;
        const std::wstring words = WordsOf(b);
        if (words != b.words) { b.words = words; b.order = set; }
      }
      if (!OnScreen(b)) continue;
      newest = (std::max)(newest, b.order);
      if (Spoken(b) && !b.words.empty() && (!standing || b.order > standing->order)) standing = &b;
    }
    const Plate *found = nullptr;
    for (auto &p : Seen)
    {
      if (p.name || p.order <= newest || (found && p.order < found->order) || Taken(p.component)) continue;
      const bool framework = UnityRoles::RoleOf(p.component).role == UnityRoles::Line;
      if (!framework && !(p.known && std::find(Setters.begin(), Setters.end(), p.tp.addr) != Setters.end())) continue;
      if (!Seeable(p.component) || !Dialogue(TextOf(p.component)) || (!framework && Aside(p))) continue;
      /* a notice that opens beside the line (「資料が更新されました」): the line stands, and its window makes no text under that name */
      if (!framework && standing && PlaceName(p.component) != standing->name) continue;
      /* nor is a box that opens while the window is away, once the game has shown where its lines are said */
      if (!framework && !Speakers.empty() && !Speaker(PlaceName(p.component)) && Pressed(p)) continue;
      found = &p;
    }
    if (found) Learn(*found);
  }

  static void *PlateOf(void *line)
  {
    void *plate = nullptr;
    unsigned newest = 0;
    for (auto &body : Seen)
    {
      if (body.component != line) continue;
      for (auto &p : Seen)
        if (p.name && p.component != line && p.order >= newest && Belongs(body, p) && Seeable(p.component)) { plate = p.component; newest = p.order; }
      if (!plate) for (void *n : UnityRoles::NamesOf(body.owner)) if (Seeable(n)) plate = n;
      break;
    }
    return plate;
  }
  static void Who(void *line)
  {
    void *plate = PlateOf(line);
    const std::wstring text = plate ? TextOf(plate) : std::wstring();
    const auto tag = plate ? TagsOf(plate, text) : std::vector<bool>();
    std::wstring code;
    int count = 0;
    for (size_t i = 0; i < text.size(); i++)
    {
      if (tag[i] || text[i] < 0x20 || UnityLineCells::Blank(text[i])) continue;
      if (++count > 32) return; // no name
      wchar_t hex[8];
      swprintf_s(hex, L"%x;", (unsigned)text[i]);
      code += hex;
    }
    if (count) Msg::Log(L"ToMe_UNITYLINE who\t%ls", code.c_str());
  }
  static void NamePlates(void *line, int sw, int sh, std::vector<void *> &kept)
  {
    /* the plate stays the game's unless the player wants names replaced too: then only its place is told, for the translation to keep off */
    void *plate = LinesHide ? PlateOf(line) : nullptr;
    Layout layout;
    std::vector<std::wstring> cells;
    int em = 0;
    if (!plate || !Measure(plate, layout) || !Place(plate, layout, sw, sh, cells, em) || (NameOn && !CoverText(plate))) { Gone(L"name", ToldName); return; }
    if (NameOn) kept.push_back(plate);
    std::wstring name;
    for (auto &c : layout.cells) name += c.c;
    NamePace.Look(name, name, 0, LinePages);
    Tell(L"name", ToldName, NamePace.page, NameOn != 0, sw, sh, em, layout.colour, cells);
  }
  // a transform's place among its parent's children; a build that stripped GetSiblingIndex still has GetChild
  static int Sibling(void *transform)
  {
    int place = -1, count = 0;
    if (Read(transform, "GetSiblingIndex", place)) return place;
    void *parent = Call(transform, "get_parent");
    if (!Read(parent, "get_childCount", count)) return -1;
    for (int i = 0; i < count && i < 256; i++) { void *args[] = {&i}; if (Call(parent, "GetChild", args, 1) == transform) return i; }
    return -1;
  }
  // a is drawn over b, two components in one place: sorting order, the canvas's own order, then nearer to the camera, then later in the scene's tree
  static bool Over(void *a, void *b, int sw, int sh)
  {
    /* two canvases: one laid over the screen is above every camera's, then the sorting order; the depths below count inside one canvas */
    void *root[2] = {Call(a, "get_canvas"), Call(b, "get_canvas")};
    for (auto &r : root) if (void *top = r ? Call(r, "get_rootCanvas") : nullptr) r = top;
    if (root[0] && root[1] && root[0] != root[1])
    {
      int mode[2] = {-1, -1}, sorted[2] = {};
      for (int i = 0; i < 2; i++) { Read(root[i], "get_renderMode", mode[i]); Read(root[i], "get_sortingOrder", sorted[i]); }
      if (!mode[0] != !mode[1]) return !mode[0];
      if (sorted[0] != sorted[1]) return sorted[0] > sorted[1];
    }
    void *drawn[2] = {Call(a, "get_renderer"), Call(b, "get_renderer")};
    int order[2] = {};
    if (drawn[0] && drawn[1] && Read(drawn[0], "get_sortingOrder", order[0]) && Read(drawn[1], "get_sortingOrder", order[1]) && order[0] != order[1]) return order[0] > order[1];
    /* on a canvas: the place in its drawing order */
    int layer[2] = {-1, -1};
    if (Read(Call(a, "get_canvasRenderer"), "get_absoluteDepth", layer[0]) && Read(Call(b, "get_canvasRenderer"), "get_absoluteDepth", layer[1]) &&
        layer[0] >= 0 && layer[1] >= 0 && layer[0] != layer[1]) return layer[0] > layer[1];
    UnityChoiceText::Projection projection[2]{};
    UnityChoiceText::Matrix matrix[2]{};
    if (Project(a, sw, sh, projection[0], matrix[0]) && Project(b, sw, sh, projection[1], matrix[1]) && projection[0].camera && projection[1].camera)
    {
      float depth[2];
      for (int i = 0; i < 2; i++)
      {
        float seen[4];
        projection[i].view.apply(matrix[i].m[12], matrix[i].m[13], matrix[i].m[14], 1, seen);
        depth[i] = -seen[2]; // Unity's camera looks along -z
      }
      if (std::fabs(depth[0] - depth[1]) > 1e-4f) return depth[0] < depth[1];
    }
    void *at[2] = {Call(a, "get_transform"), Call(b, "get_transform")};
    std::vector<void *> way[2];
    for (int i = 0; i < 2; i++) { way[i] = Above(i ? b : a, 12); way[i].insert(way[i].begin(), at[i]); }
    for (size_t i = 0; i < way[0].size(); i++)
      for (size_t k = 0; k < way[1].size(); k++)
      {
        if (way[0][i] != way[1][k]) continue;
        if (!i || !k) return i > k; // one holds the other: a child is drawn over its parent
        const int below = Sibling(way[1][k - 1]);
        return below >= 0 && Sibling(way[0][i - 1]) > below;
      }
    return false;
  }
  /* The same words on the same place in a second component: a shadow or an outline made of a copy. The one drawn on top is what the
     player reads, so its places and its colour are the line's. */
  static std::vector<void *> TwinsOf(void *line, Layout &layout, std::vector<std::wstring> &cells, int sw, int sh, int &em)
  {
    std::vector<void *> twins;
    const std::wstring words = Words(line);
    void *front = line;
    int x = 0, y = 0;
    if (words.empty() || cells.empty() || swscanf_s(cells[0].c_str(), L"%d,%d", &x, &y) != 2) return twins;
    for (auto &p : Seen)
    {
      if (p.component == line || !Seeable(p.component) || Words(p.component) != words) continue;
      Layout own;
      std::vector<std::wstring> other;
      int size = 0, ox = 0, oy = 0;
      if (!Measure(p.component, own) || !Place(p.component, own, sw, sh, other, size) || swscanf_s(other[0].c_str(), L"%d,%d", &ox, &oy) != 2) continue;
      if (abs(ox - x) > em / 2 || abs(oy - y) > em / 2) continue;
      twins.push_back(p.component);
      if (Over(p.component, front, sw, sh)) { front = p.component; layout = own; cells = other; em = size; }
    }
    return twins;
  }
  static bool BoundsOf(const std::vector<std::wstring> &cells, RECT &box)
  {
    int x, y, w, h;
    box = {LONG_MAX, LONG_MAX, LONG_MIN, LONG_MIN};
    for (auto &c : cells)
      if (swscanf_s(c.c_str(), L"%d,%d,%d,%d", &x, &y, &w, &h) == 4 && w > 0)
        box = {(std::min)(box.left, (LONG)x), (std::min)(box.top, (LONG)y), (std::max)(box.right, (LONG)(x + w)), (std::max)(box.bottom, (LONG)(y + h))};
    return box.left < box.right;
  }
  /* Other words stand on the line and are drawn after it: a page of the game (the menu, the log) lies over the message window, which
     knows nothing of it and stays switched on. No game writes over a line that can still be read. */
  static bool Under(void *line, const std::vector<std::wstring> &cells, int sw, int sh)
  {
    const std::wstring words = Words(line);
    for (auto &p : Seen)
    {
      bool culled = false;
      float colour[4] = {0, 0, 0, 1};
      if (p.component == line || !Seeable(p.component) || Words(p.component).empty() || Words(p.component) == words || !Over(p.component, line, sw, sh)) continue;
      if (Taken(p.component) || (Read(Call(p.component, "get_canvasRenderer"), "get_cull", culled) && culled)) continue; // scrolled out of its list
      if (void *boxed = Call(p.component, "get_color")) memcpy(colour, A.unbox(boxed), sizeof colour);
      Layout layout;
      std::vector<std::wstring> other;
      int em = 0;
      RECT own, box;
      if (colour[3] <= .3f || !Measure(p.component, layout) || !Place(p.component, layout, sw, sh, other, em) || !BoundsOf(other, box)) continue;
      /* a character of the line that lies half under it, not a reading or an edge that touches */
      for (auto &c : cells)
      {
        const std::vector<std::wstring> one{c};
        if (!BoundsOf(one, own)) continue;
        const LONG w = (std::min)(own.right, box.right) - (std::max)(own.left, box.left), h = (std::min)(own.bottom, box.bottom) - (std::max)(own.top, box.top);
        if (w > 0 && h > 0 && w * 2 >= own.right - own.left && h * 2 >= own.bottom - own.top) return true;
      }
    }
    return false;
  }
  /* The rows of the line on screen, measured, placed and put together: their components, and the shadows of each. false: one of them
     cannot be placed */
  static bool LayRows(Body &b, int sw, int sh, Layout &layout, std::vector<std::wstring> &cells, int &em, std::vector<void *> &rows, std::vector<void *> &shadows)
  {
    layout = {}; cells.clear(); rows.clear(); shadows.clear(); em = 0;
    for (void *c : b.rows) if (Seeable(c) && !Words(c).empty()) rows.push_back(c);
    if (rows.empty()) rows.push_back(b.component);
    for (void *row : rows)
    {
      Layout own;
      std::vector<std::wstring> placed;
      int size = 0;
      if (!Measure(row, own) || !Place(row, own, sw, sh, placed, size)) return false;
      if (b.rows.size() > 1)
      {
        /* a component that wraps its text is no row of a window made of rows */
        float top = -1e30f, bottom = 1e30f;
        for (auto &c : own.cells) if (!c.reading && c.c != L'\n') { top = (std::max)(top, c.y0); bottom = (std::min)(bottom, c.y0); }
        if (top - bottom > own.em * .5f) { b.alone = true; b.rows.clear(); b.copies.clear(); return LayRows(b, sw, sh, layout, cells, em, rows, shadows); }
      }
      for (void *twin : TwinsOf(row, own, placed, sw, sh, size)) shadows.push_back(twin);
      if (!cells.empty()) { layout.cells.push_back({0, 0, 0, 0, L'\n', false}); cells.push_back(L"0,0,0,0,a;"); }
      layout.cells.insert(layout.cells.end(), own.cells.begin(), own.cells.end());
      cells.insert(cells.end(), placed.begin(), placed.end());
      if (layout.colour < 0) layout.colour = own.colour;
      em = (std::max)(em, size);
    }
    return true;
  }
  static bool LineUnder = false;
  static ULONGLONG UnderNext = 0;
  static void LinesLook(ULONGLONG now)
  {
    /* 2026-12-24 (live): a game that builds its window anew for every line throws the old ones away, and opening its menu had their
       memory cleaned up. Asking such a component faulted, and with the fault the line on screen was forgotten for good. */
    for (size_t i = Seen.size(); i-- > 0;)
      if (Seen[i].weak && !UnityRoles::M.target(Seen[i].weak)) { Unwatch(Seen[i]); Seen.erase(Seen.begin() + i); }
    FindBodies();
    Body *body = nullptr; // the newest dialogue text on screen
    for (auto &b : Bodies) if ((!body || b.order >= body->order) && OnScreen(b)) body = &b;
    int sw = 0, sh = 0, em = 0;
    Layout layout;
    std::vector<std::wstring> cells;
    std::vector<void *> kept, rows, shadows;
    if (!body || !ScreenSize(sw, sh) || !LayRows(*body, sw, sh, layout, cells, em, rows, shadows))
    {
      Gone(L"line", ToldLine); Gone(L"name", ToldName);
      Uncover(kept);
      /* an emptied box is between two lines, not a line that cannot be placed */
      if (body && !LineLost && !WordsOf(*body).empty()) { LineLost = true; Msg::Log("ToMe_UNITYLINE lost"); }
      { static ULONGLONG again = 0; if (body && now > again && !WordsOf(*body).empty()) { again = now + 3000; Layout l; const bool m = Measure(body->component, l); Msg::Log("ToMe_UNITYWHY measure %d cells %d em %d screen %d %d", (int)m, (int)l.cells.size(), (int)l.em, sw, sh); if (m) { std::vector<std::wstring> c; int e = 0; const bool p = Place(body->component, l, sw, sh, c, e); Msg::Log("ToMe_UNITYWHY place %d told %d em %d", (int)p, (int)c.size(), e); for (size_t i = 0; i < c.size() && i < 200; i += 12) Msg::Log(L"ToMe_UNITYWHY cell %ls", c[i].c_str()); } TellWay(body->component); TellWhy(body->component); } }
      return;
    }
    LineLost = false;
    void *first = rows[0];
    if (LineUnder || now >= UnderNext) { UnderNext = now + 90; LineUnder = Under(first, cells, sw, sh); }
    if (LineUnder) { Gone(L"line", ToldLine); Gone(L"name", ToldName); Uncover(kept); return; }
    std::wstring shown, signature;
    for (auto &c : layout.cells) if (!c.reading) shown += c.c;
    for (auto &c : cells) signature += c;
    const unsigned page = body->pace.page;
    const bool ready = body->pace.Look(shown, signature, now, LinePages);
    if (page != body->pace.page)
    {
      body->sentences++; Gone(L"line", ToldLine);
      if (std::find(Named.begin(), Named.end(), body->name) == Named.end()) { Named.push_back(body->name); if (Named.size() > 16) Named.erase(Named.begin()); }
      else if (!Speaker(body->name)) { Speakers.push_back(body->name); if (Speakers.size() > 16) Speakers.erase(Speakers.begin()); }
    }
    bool hidden = LinesHide && body->pace.Hides();
    for (void *row : rows) hidden = hidden && CoverText(row);
    if (hidden)
    {
      kept = rows;
      for (void *twin : shadows) if (CoverText(twin)) kept.push_back(twin);
    }
    else if (!body->pace.Hides()) Gone(L"line", ToldLine); // more of the page is being typed: the game shows all of it
    if (ready) Remember(shown);
    if (ready && body->pace.page != WhoPage) { WhoPage = body->pace.page; Who(first); }
    if (ready)
    {
      const auto &tints = body->tints.Look(shown, UnityLineCells::Tints(layout.cells, layout.colour), now);
      for (size_t i = 0; i < cells.size() && i + 1 < tints.size(); i++)
      {
        wchar_t own[10];
        if (tints[i + 1] < 0) continue;
        swprintf_s(own, L",%06x;", tints[i + 1]);
        cells[i].replace(cells[i].size() - 1, 1, own);
      }
      Tell(L"line", ToldLine, body->pace.page, hidden, sw, sh, em, tints[0], cells);
    }
    NamePlates(first, sw, sh, kept);
    Uncover(kept);
  }
  static void LinesFrame()
  {
    if (!Lines() || Detaching)
    {
      if (!LinesTold) return;
      LinesTold = false;
      Gone(L"line", ToldLine); Gone(L"name", ToldName);
      Uncover({});
      Msg::Log("ToMe_UNITYLINE off");
      return;
    }
    if (!LinesTold) { LinesTold = true; Msg::Log("ToMe_UNITYLINE on"); }
    const ULONGLONG now = GetTickCount64();
    if (now < LineNext) return;
    LineNext = now + 15;
    LinesLook(now);
  }
  /* the scene was thrown away under a component: everything is given back (Give guards each) and learned anew from the next text */
  static void LinesForget()
  {
    for (auto *list : {&LineMesh, &LineText}) { for (auto &h : *list) Give(h); list->clear(); }
    for (auto &p : Seen) Unwatch(p);
    Bodies.clear(); Seen.clear(); Named.clear(); Speakers.clear(); Read16.clear();
  }
  // once per frame (Il2cppUiHide::Frame, main thread)
  static void LinesTick()
  {
    __try { LinesFrame(); }
    __except (EXCEPTION_EXECUTE_HANDLER) { LinesForget(); }
  }
  static bool LinesCover() { return !LineMesh.empty() || !LineText.empty(); }
}
