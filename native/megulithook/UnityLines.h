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
// A component whose layout cannot be read is not hidden: the game goes on showing it, and "lost" tells the kernel to read the
// text streams. A text that is typed letter by letter stays the game's until it is told: at no moment both sides are empty.
//
// Wire (Msg::Log, below LunaHost's 499 characters; core/unity-lines.cjs puts it together):
//   ToMe_UNITYLINE on | off
//   ToMe_UNITYLINE cells <TAB> role <TAB> page <TAB> hidden <TAB> sw <TAB> sh <TAB> em <TAB> rrggbb <TAB> at <TAB> count <TAB> x,y,w,h,code[r];...
//   ToMe_UNITYLINE gone <TAB> role <TAB> page
//   ToMe_UNITYLINE who <TAB> code;code;...      the speaker, before the first cells of a page (UTF-16, hex)
//   ToMe_UNITYLINE lost                         the dialogue on screen cannot be placed
#include "UnityLineCells.h"

namespace Il2cppUiHide
{
  struct LineMeta
  {
    void *(*element)(void *klass);
    int (*size)(void *klass, uint32_t *align);
  };
  static LineMeta LM{};
  static void ArmLines(HMODULE runtime, const char *prefix)
  {
    const std::string p = prefix;
    if (!Get(runtime, (p + "class_get_element_class").c_str(), LM.element) || !Get(runtime, (p + "class_value_size").c_str(), LM.size)) LM = LineMeta{};
  }
  static void *CameraClass = nullptr; // UnityEngine.Camera, looked up with the owner hooks

  struct Told { std::wstring signature; unsigned page = 0; };
  /* A component taken for the dialogue. sentences: how many different texts stood in it; from the second one on it stays one when the
     bridge moves on to another stream (a game with an ADV and an NVL window). */
  struct Body { void *component; uintptr_t handle; UnityLineCells::Pace pace; int sentences; unsigned order; };
  static std::vector<Body> Bodies;
  static std::vector<std::wstring> Read16; // the last sentences told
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
      out.cells.push_back({x0, line - em * .12f, x1 > x0 ? x1 : x0 + em, line + em * .88f, c, kana && points <= largest * .62f});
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
        if (ink.drawn && colour >= 0) out.Colour((unsigned char *)(q + colour));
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
        if (ink.drawn && !reading && colour >= 0) out.Colour((unsigned char *)(ArrayData(verts) + colour));
      }
      inks.push_back(ink);
    }
    return true;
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
  // On, and not faded out with its window by a canvas group (a build may have no call to ask that with: then it counts as shown)
  static bool Seeable(void *component)
  {
    bool active = false;
    float alpha = 1;
    if (!Read(component, "get_isActiveAndEnabled", active) || !active) return false;
    if (void *renderer = Call(component, "get_canvasRenderer")) Read(renderer, "GetInheritedAlpha", alpha);
    return alpha > .3f;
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

  static void Gone(const wchar_t *role, Told &told)
  {
    if (told.signature.empty()) return;
    told.signature.clear();
    Msg::Log(L"ToMe_UNITYLINE gone\t%ls\t%u", role, told.page);
  }
  static void Tell(const wchar_t *role, Told &told, unsigned page, bool hidden, int sw, int sh, int em, int colour, const std::vector<std::wstring> &cells)
  {
    wchar_t head[128];
    swprintf_s(head, L"%ls\t%u\t%d\t%d\t%d\t%d\t%06x", role, page, hidden ? 1 : 0, sw, sh, em, colour < 0 ? 0xffffff : colour);
    std::wstring signature = head;
    for (auto &c : cells) signature += c;
    if (told.signature == signature) return;
    if (told.page != page) Gone(role, told);
    told.signature = signature; told.page = page;
    for (size_t at = 0; at < cells.size();)
    {
      const size_t start = at;
      std::wstring chunk;
      while (at < cells.size() && chunk.size() + cells[at].size() < 320) chunk += cells[at++];
      Msg::Log(L"ToMe_UNITYLINE cells\t%ls\t%u\t%u\t%ls", head, (unsigned)start, (unsigned)cells.size(), chunk.c_str());
    }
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

  static bool Dash(wchar_t c) { return c == 0x2014 || c == 0x2015 || c == 0x2500; }
  /* 「――ま――き―」: a voice drawn out or cut off. The same dashes on both ends and none between them only frame a caption. */
  static bool Drawn(const std::wstring &s)
  {
    size_t from = 0, to = s.size();
    while (from < to && Dash(s[from])) from++;
    while (to > from && Dash(s[to - 1])) to--;
    const size_t before = from, after = s.size() - to;
    for (size_t i = from; i < to; i++) if (Dash(s[i])) return true;
    return before != after && before + after >= 2;
  }
  static bool Dialogue(const std::wstring &s)
  {
    bool kana = false, sentence = false;
    int letters = 0;
    for (wchar_t c : s)
    {
      const bool k = c >= 0x3041 && c <= 0x30fe;
      kana = kana || k;
      if (k || (c >= 0x3400 && c <= 0x9fff)) letters++;
      if (wcschr(L"。、！？…「『（", c)) sentence = true;
    }
    return kana && (sentence || letters >= 10 || Drawn(s));
  }
  static std::wstring ObjectName(void *component) { return NameOf(Call(component, "get_gameObject")); }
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
  static Body *BodyOf(void *component) { for (auto &b : Bodies) if (b.component == component) return &b; return nullptr; }
  static std::wstring Flat(std::wstring s)
  {
    s.erase(std::remove_if(s.begin(), s.end(), [](wchar_t c) { return c == L'\n' || c == L'\r' || c == L' ' || c == L'　'; }), s.end());
    return s;
  }
  /* A question of the game's own windows (「セーブしますか？」), or its log (a text with a sentence in it that was just read): neither is
     the dialogue. Asked only of a component that is not known as one: a character's question is said where the lines are. */
  static bool SystemText(const std::wstring &shown)
  {
    const std::wstring s = Flat(shown);
    if (s.empty() || s.back() == L'？' || s.back() == L'?' || s.find(L"ください") != std::wstring::npos) return true;
    for (auto &read : Read16) if (read.size() >= 6 && s.find(read) != std::wstring::npos) return true;
    return false;
  }
  static void Remember(const std::wstring &shown)
  {
    const std::wstring s = Flat(shown);
    if (!Read16.empty() && s.find(Read16.back()) == 0) { Read16.back() = s; return; }
    Read16.push_back(s);
    if (Read16.size() > 16) Read16.erase(Read16.begin());
  }
  static void Learn(const Plate &p)
  {
    for (size_t i = Bodies.size(); i-- > 0;)
      if (Bodies[i].sentences < 2 || (Bodies.size() >= 4 && !i)) { A.gc_free(Bodies[i].handle); Bodies.erase(Bodies.begin() + i); }
    Bodies.push_back({p.component, Keep(p.component), {}, 0, p.order});
    Msg::Log("ToMe_UIHIDE dialogue component %p%s", p.component, p.owner ? " (framework)" : "");
  }
  static void FindBodies()
  {
    for (auto &p : Seen)
    {
      if (Body *b = BodyOf(p.component)) { b->order = p.order; continue; }
      if (p.name) continue;
      const bool framework = UnityRoles::RoleOf(p.component).role == UnityRoles::Line;
      if (!framework && !(p.known && check_embed_able(p.tp))) continue;
      if (!Seeable(p.component) || !Dialogue(TextOf(p.component)) || (!framework && (SystemText(TextOf(p.component)) || OneOfMany(p)))) continue;
      Learn(p);
    }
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
    const auto tag = UnityLineCells::Tags(text);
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
    void *plate = NameOn && LinesHide ? PlateOf(line) : nullptr;
    Layout layout;
    std::vector<std::wstring> cells;
    int em = 0;
    if (!plate || !Measure(plate, layout) || !Place(plate, layout, sw, sh, cells, em) || !CoverText(plate)) { Gone(L"name", ToldName); return; }
    kept.push_back(plate);
    std::wstring name;
    for (auto &c : layout.cells) name += c.c;
    NamePace.Look(name, name, 0, LinePages);
    Tell(L"name", ToldName, NamePace.page, true, sw, sh, em, layout.colour, cells);
  }
  // the same words on the same place in a second component (a shadow made of a copy): undrawn with the line
  static void CoverTwins(void *line, const std::vector<std::wstring> &cells, int sw, int sh, int em, std::vector<void *> &kept)
  {
    const std::wstring words = Flat(TextOf(line));
    int x = 0, y = 0;
    if (words.empty() || cells.empty() || swscanf_s(cells[0].c_str(), L"%d,%d", &x, &y) != 2) return;
    for (auto &p : Seen)
    {
      if (p.component == line || !Seeable(p.component) || Flat(TextOf(p.component)) != words) continue;
      Layout layout;
      std::vector<std::wstring> other;
      int size = 0, ox = 0, oy = 0;
      if (!Measure(p.component, layout) || !Place(p.component, layout, sw, sh, other, size) || swscanf_s(other[0].c_str(), L"%d,%d", &ox, &oy) != 2) continue;
      if (abs(ox - x) <= em / 2 && abs(oy - y) <= em / 2 && CoverText(p.component)) kept.push_back(p.component);
    }
  }
  static void LinesLook(ULONGLONG now)
  {
    FindBodies();
    Body *body = nullptr; // the newest dialogue text on screen
    for (auto &b : Bodies) if ((!body || b.order >= body->order) && Seeable(b.component)) body = &b;
    int sw = 0, sh = 0, em = 0;
    Layout layout;
    std::vector<std::wstring> cells;
    std::vector<void *> kept;
    if (!body || !ScreenSize(sw, sh) || !Measure(body->component, layout) || !Place(body->component, layout, sw, sh, cells, em))
    {
      Gone(L"line", ToldLine); Gone(L"name", ToldName);
      Uncover(kept);
      if (body && !LineLost) { LineLost = true; Msg::Log("ToMe_UNITYLINE lost"); }
      return;
    }
    LineLost = false;
    std::wstring shown, signature;
    for (auto &c : layout.cells) if (!c.reading) shown += c.c;
    for (auto &c : cells) signature += c;
    const unsigned page = body->pace.page;
    const bool ready = body->pace.Look(shown, signature, now, LinePages);
    if (page != body->pace.page) { body->sentences++; Gone(L"line", ToldLine); }
    const bool hidden = LinesHide && body->pace.Hides() && CoverText(body->component);
    if (hidden) { kept.push_back(body->component); CoverTwins(body->component, cells, sw, sh, em, kept); }
    else if (!body->pace.Hides()) Gone(L"line", ToldLine); // more of the page is being typed: the game shows all of it
    if (ready) Remember(shown);
    if (ready && body->pace.page != WhoPage) { WhoPage = body->pace.page; Who(body->component); }
    if (ready) Tell(L"line", ToldLine, body->pace.page, hidden, sw, sh, em, layout.colour, cells);
    NamePlates(body->component, sw, sh, kept);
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
    Bodies.clear(); Seen.clear();
  }
  // once per frame (Il2cppUiHide::Frame, main thread)
  static void LinesTick()
  {
    __try { LinesFrame(); }
    __except (EXCEPTION_EXECUTE_HANDLER) { LinesForget(); }
  }
  static bool LinesCover() { return !LineMesh.empty() || !LineText.empty(); }
}
