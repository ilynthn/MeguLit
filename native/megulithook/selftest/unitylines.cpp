// SPDX-License-Identifier: GPL-3.0-or-later
// Self-test for ..\UnityLines.h outside a game: LunaHook's types and the Unity runtime are stand-ins. An object is a block of memory
// with its class first, the class names its fields with their offsets, as il2cpp_field_get_offset / mono_field_get_offset give them, so
// the header reads TextMeshPro's characterInfo, uGUI's glyph quads and Utage's own lines exactly as in a game.
// Each case is what the player sees: whether the game still draws its line, and which characters the reader is told to draw where.
// Build and run: run-unitylines.cmd (PASS / FAIL per case, exit code = failures).
#include <windows.h>
#include <cstdarg>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <cwchar>
#include <map>
#include <string>
#include <vector>
struct ThreadParam
{
  bool operator==(const ThreadParam &o) const { return processId == o.processId && addr == o.addr && ctx == o.ctx && ctx2 == o.ctx2; }
  DWORD processId;
  uint64_t addr, ctx, ctx2;
};
struct MonoString { void *klass, *monitor; int length; wchar_t chars[128]; };
static std::vector<ThreadParam> on; // the streams the bridge switched on
bool check_embed_able(const ThreadParam &tp) { for (auto &t : on) if (t == tp) return true; return false; }
static bool host_connected = true; // main.cc: a MeguLit is connected
static std::vector<std::wstring> wire;
namespace Msg {
  void Log(const char *f, ...) { char b[600]; va_list a; va_start(a, f); _vsnprintf_s(b, _TRUNCATE, f, a); va_end(a); wire.push_back(std::wstring(b, b + strlen(b))); }
  void Log(const wchar_t *f, ...) { wchar_t b[600]; va_list a; va_start(a, f); _vsnwprintf_s(b, _TRUNCATE, f, a); va_end(a); wire.push_back(b); }
}
static ULONGLONG Clock = 1000;
static ULONGLONG FakeTick() { return Clock; }
#define GetTickCount64 FakeTick
#include "../Il2cppUiHide.h"
#undef GetTickCount64

// ---- the runtime
struct Klass { const char *ns, *name; Klass *parent; std::map<std::string, int> fields; Klass *element; int size; };
struct Head { Klass *klass; void *monitor; };
struct Vec2 { float x, y; };
struct V3 { float x, y, z; };
struct List : Head { void *items; int size; };
struct Array : Head { void *bounds; int length; alignas(void *) char data[1]; };
#define F(T, m) {#m, (int)offsetof(T, m)}
template <class T> static T *Block(Klass *k) { auto p = (T *)calloc(1, sizeof(T)); p->klass = k; return p; }
static Klass ObjectClass{"UnityEngine", "Object"};
static Array *MakeArray(Klass *element, int size, int length)
{
  auto a = (Array *)calloc(1, 4 * sizeof(void *) + (size_t)size * length + 16);
  auto k = new Klass{"", "Array", nullptr, {}, element, 0};
  a->klass = k; a->length = length;
  return a;
}
static char *Data(Array *a) { return (char *)a + 4 * sizeof(void *); }
static Klass ListClass{"System.Collections.Generic", "List`1", nullptr, {{"_items", (int)offsetof(List, items)}, {"_size", (int)offsetof(List, size)}}};
static List *MakeList(Array *items, int size) { auto l = Block<List>(&ListClass); l->items = items; l->size = size; return l; }

struct Group : Head { float alpha; bool alone; struct Transform *at; };
struct Transform : Head { float matrix[16]; Transform *parent; int place; MonoString name; Group *group; bool pressed; float rect[4]; };
struct Renderer : Head { float alpha, inherited; };
struct Camera : Head { bool perspective; float x, y, z; }; // looks along +z from x, y, z; 60 degrees high, or 10 units
struct Canvas : Head { int mode; bool shown; int order; Camera *camera; };
struct Text : Head {
  Renderer *renderer; Transform *transform; Canvas *canvas; bool active; int points; MonoString text; float alpha, pixels, m_fontSize;
  void *m_textInfo, *m_TextCache, *textGenerator; };
static Klass TextClass{"UnityEngine.UI", "Text", nullptr, {F(Text, m_TextCache)}};
static Klass NovelTextClass{"Utage", "UguiNovelText", &TextClass, {F(Text, textGenerator)}};
static Klass TmpBase{"TMPro", "TMP_Text", nullptr, {F(Text, m_textInfo), F(Text, m_fontSize)}}, TmpClass{"TMPro", "TextMeshProUGUI", &TmpBase};
// value types: the runtime's field offsets count the boxed header
static const int Boxed = 2 * sizeof(void *);
struct CharInfo { wchar_t character; float pointSize, origin, xAdvance, baseLine; unsigned char color[4]; };
static Klass CharInfoClass{"TMPro", "TMP_CharacterInfo", nullptr, {{"character", Boxed + (int)offsetof(CharInfo, character)}, {"pointSize", Boxed + (int)offsetof(CharInfo, pointSize)},
  {"origin", Boxed + (int)offsetof(CharInfo, origin)}, {"xAdvance", Boxed + (int)offsetof(CharInfo, xAdvance)}, {"baseLine", Boxed + (int)offsetof(CharInfo, baseLine)}, {"color", Boxed + (int)offsetof(CharInfo, color)}}, nullptr, sizeof(CharInfo)};
struct TextInfo : Head { int characterCount; void *characterInfo; };
static Klass TextInfoClass{"TMPro", "TMP_TextInfo", nullptr, {F(TextInfo, characterCount), F(TextInfo, characterInfo)}};
struct Vertex { V3 position, normal; unsigned char color[4]; float uv[4]; };
static Klass VertexClass{"UnityEngine", "UIVertex", nullptr, {{"position", Boxed}, {"color", Boxed + (int)offsetof(Vertex, color)}}, nullptr, sizeof(Vertex)};
struct Generator : Head { void *m_Verts; };
static Klass GeneratorClass{"UnityEngine", "TextGenerator", nullptr, {F(Generator, m_Verts)}};
struct CharData : Head { wchar_t c; };
static Klass CharDataOld{"Utage", "CharData", nullptr, {F(CharData, c)}}, CharDataNew{"Utage", "CharData", nullptr, {{"<Char>k__BackingField", (int)offsetof(CharData, c)}}};
struct NovelChar : Head { void *charData, *verts; int fontSize; };
static Klass NovelCharClass{"Utage", "UguiNovelTextCharacter", nullptr, {F(NovelChar, charData), F(NovelChar, verts), F(NovelChar, fontSize)}};
struct NovelLine : Head { void *characters, *rubyCharacters; };
static Klass NovelLineClass{"Utage", "UguiNovelTextLine", nullptr, {F(NovelLine, characters), F(NovelLine, rubyCharacters)}};
struct NovelGenerator : Head { void *lineDataList, *info; };
static Klass NovelOld{"Utage", "UguiNovelTextGenerator", nullptr, {F(NovelGenerator, lineDataList)}}, NovelNew{"Utage", "UguiNovelTextGenerator", nullptr, {F(NovelGenerator, info)}};
static Klass NovelInfo{"Utage", "UguiNovelTextGeneratorInfo", nullptr, {{"<LineDataList>k__BackingField", (int)offsetof(NovelGenerator, lineDataList)}}};
struct Window : Head { void *text, *textPro, *nameText, *nameTextPro; };
static Klass WindowClass{"Utage", "AdvUguiMessageWindow", nullptr, {F(Window, text), F(Window, textPro), F(Window, nameText), F(Window, nameTextPro)}};

static void *ClassOf(void *o) { return ((Head *)o)->klass; }
static void *Parent(void *k) { return ((Klass *)k)->parent; }
static void *FieldOf(void *k, const char *name)
{
  for (auto c = (Klass *)k; c; c = c->parent) { auto f = c->fields.find(name); if (f != c->fields.end()) return (void *)(intptr_t)(f->second + 1); }
  return nullptr;
}
static int OffsetOf(void *f) { return (int)(intptr_t)f - 1; }
static const char *NameOfClass(void *k) { return ((Klass *)k)->name; }
static const char *SpaceOfClass(void *k) { return ((Klass *)k)->ns; }
static uintptr_t Weak(void *o, int) { return (uintptr_t)o; }
static std::vector<uintptr_t> swept; // objects the garbage collector took back
static void *Target(uintptr_t h) { for (auto s : swept) if (s == h) return nullptr; return (void *)h; }
static void Release(uintptr_t) {}
static void *Element(void *k) { return ((Klass *)k)->element; }
static int SizeOf(void *k, uint32_t *) { return ((Klass *)k)->size; }
static bool stripMatrices = false; // the build has no Camera.worldToCameraMatrix and projectionMatrix
static bool stripGlyphs = false, stripFade = false; // stripFade: the build has no CanvasRenderer.GetInheritedAlpha
static void *Method(void *k, const char *name, int)
{
  const std::string cls = ((Klass *)k)->name, n = name;
  static const std::map<std::string, std::vector<std::string>> has = {
    {"Text", {"get_canvasRenderer", "get_transform", "get_canvas", "get_isActiveAndEnabled", "get_fontSize", "get_text", "get_gameObject", "get_pixelsPerUnit", "SetVerticesDirty"}},
    {"TMP_Text", {"get_canvasRenderer", "get_transform", "get_canvas", "get_isActiveAndEnabled", "get_text", "get_gameObject", "get_alpha", "set_alpha"}},
    {"Transform", {"get_parent", "get_localToWorldMatrix", "get_gameObject", "get_name", "GetSiblingIndex", "GetComponentInParent", "GetComponentInChildren", "get_rect"}},
    {"CanvasGroup", {"get_alpha", "get_ignoreParentGroups", "get_transform"}},
    {"Canvas", {"get_rootCanvas", "get_renderMode", "get_isActiveAndEnabled", "get_sortingOrder", "get_worldCamera"}},
    {"Camera", {"get_worldToCameraMatrix", "get_projectionMatrix", "get_pixelRect", "WorldToScreenPoint"}},
    {"CanvasRenderer", {"GetAlpha", "SetAlpha", "GetInheritedAlpha"}},
    {"Screen", {"get_width", "get_height"}}};
  if (stripMatrices && (n == "get_worldToCameraMatrix" || n == "get_projectionMatrix")) return nullptr;
  if (stripFade && n == "GetInheritedAlpha") return nullptr;
  auto it = has.find(cls);
  if (it != has.end()) for (auto &m : it->second) if (m == n) return (void *)m.c_str();
  return nullptr;
}
static void *Look(const Camera *c, const std::string &m, void **args)
{
  static float matrix[16], point[3], rect[4] = {0, 0, 1280, 720};
  const float tall = 1.7320508f, wide = tall * 720 / 1280; // of the picture, per unit at depth 1
  if (m == "get_pixelRect") return rect;
  if (m == "WorldToScreenPoint")
  {
    auto p = (const float *)args[0];
    const float depth = p[2] - c->z, w = c->perspective ? depth : 5 * tall;
    point[0] = 640 + 640 * (p[0] - c->x) * wide / w; point[1] = 360 + 360 * (p[1] - c->y) * tall / w; point[2] = depth;
    return point;
  }
  memset(matrix, 0, sizeof matrix);
  if (m == "get_worldToCameraMatrix")
  {
    matrix[0] = matrix[5] = matrix[15] = 1; matrix[10] = -1; matrix[12] = -c->x; matrix[13] = -c->y; matrix[14] = c->z;
    return matrix;
  }
  matrix[10] = -1;
  if (c->perspective) { matrix[0] = wide; matrix[5] = tall; matrix[11] = -1; }
  else { matrix[0] = wide / (5 * tall); matrix[5] = .2f; matrix[15] = 1; }
  return matrix;
}
static void *Invoke(const void *method, void *obj, void **args, void **exc)
{
  *exc = nullptr;
  if (obj && ((Head *)obj)->klass->name == std::string("Camera")) return Look((Camera *)obj, (const char *)method, args);
  static int screen[2] = {1280, 720};
  static float f; static bool b; static int n;
  const std::string m = (const char *)method;
  auto t = (Text *)obj; auto tr = (Transform *)obj; auto r = (Renderer *)obj; auto c = (Canvas *)obj;
  if (t && t->klass->name == std::string("CanvasGroup"))
  {
    auto g = (Group *)obj;
    if (m == "get_alpha") { f = g->alpha; return &f; }
    if (m == "get_ignoreParentGroups") { b = g->alone; return &b; }
    return g->at;
  }
  if (m == "GetComponentInParent") { for (; tr; tr = tr->parent) if (tr->group) return tr->group; return nullptr; }
  if (m == "GetComponentInChildren") return tr->pressed ? tr : nullptr;
  if (m == "get_width") return &screen[0];
  if (m == "get_height") return &screen[1];
  if (m == "get_canvasRenderer") return t->renderer;
  if (m == "get_transform") return t->transform;
  if (m == "get_canvas") return t->canvas;
  if (m == "get_isActiveAndEnabled") { b = t->klass->name == std::string("Canvas") ? c->shown : t->active; return &b; }
  if (m == "get_fontSize") return &t->points;
  if (m == "get_pixelsPerUnit") return &t->pixels;
  if (m == "get_text") return &t->text;
  if (m == "get_gameObject") return t->klass->name == std::string("Transform") ? (void *)tr : (void *)t->transform;
  if (m == "get_alpha") { f = t->alpha; return &f; }
  if (m == "set_alpha") { t->alpha = *(float *)args[0]; return nullptr; }
  if (m == "get_parent") return tr->parent;
  if (m == "get_rect") return tr->rect;
  if (m == "get_localToWorldMatrix") return tr->matrix;
  if (m == "get_name") return &tr->name;
  if (m == "GetSiblingIndex") return &tr->place;
  if (m == "get_rootCanvas") return c;
  if (m == "get_worldCamera") return c->camera;
  if (m == "get_sortingOrder") return &c->order;
  if (m == "get_renderMode") { n = c->mode; return &n; }
  if (m == "GetAlpha") { f = r->alpha; return &f; }
  if (m == "SetAlpha") { r->alpha = *(float *)args[0]; return nullptr; }
  if (m == "GetInheritedAlpha") { f = r->inherited; return &f; }
  return nullptr;
}
static void *Unbox(void *b) { return b; }
static uintptr_t GcNew(void *, bool) { return 1; }
static void GcFree(uintptr_t) {}

// ---- a game's screen
static Klass TransformClass{"UnityEngine", "Transform"}, RendererClass{"UnityEngine", "CanvasRenderer"}, CanvasClass{"UnityEngine", "Canvas"}, ScreenKlass{"UnityEngine", "Screen"}, CameraKlass{"UnityEngine", "Camera"};
static Canvas *canvas;
static Transform *Node(const wchar_t *name, Transform *parent, float x = 0, float y = 0)
{
  auto t = Block<Transform>(&TransformClass);
  t->matrix[0] = t->matrix[5] = t->matrix[10] = t->matrix[15] = 1; t->matrix[12] = x; t->matrix[13] = y;
  t->parent = parent; t->name.length = (int)wcslen(name); wcscpy_s(t->name.chars, name);
  return t;
}
static Text *Label(Klass *klass, const wchar_t *name, Transform *window, float x, float y)
{
  auto t = Block<Text>(klass);
  t->renderer = Block<Renderer>(&RendererClass); t->renderer->alpha = t->renderer->inherited = 1;
  t->transform = Node(name, window, x, y); t->transform->rect[2] = 600; t->transform->rect[3] = 40; t->canvas = canvas; t->active = true; t->points = 30; t->m_fontSize = 30; t->alpha = 1; t->pixels = 1;
  return t;
}
static void Put(Text *t, const std::wstring &s) { t->text.length = (int)s.size(); wcscpy_s(t->text.chars, s.c_str()); }
// TextMeshPro lays the text out: ten characters to a row, 30 units each, the baselines 40 apart; <small> readings after '|'
static void LayTmp(Text *t, const std::wstring &s, float readingSize = 0)
{
  Put(t, s);
  auto info = Block<TextInfo>(&TextInfoClass);
  auto a = MakeArray(&CharInfoClass, sizeof(CharInfo), (int)s.size());
  auto c = (CharInfo *)Data(a);
  float x = 0, base = -30;
  for (size_t i = 0; i < s.size(); i++)
  {
    const float size = readingSize && s[i] >= 0x3041 && s[i] <= 0x309f && i && i < 3 ? readingSize : 30;
    if (x >= 300) { x = 0; base -= 40; }
    c[i] = {s[i], size, x, x + size, base, {0x12, 0x34, 0x56, 0xff}};
    if (s[i] == L'\n') { x = 0; base -= 40; } else x += size;
  }
  info->characterCount = (int)s.size(); info->characterInfo = a; t->m_textInfo = info;
}
static void PutQuad(Vertex *v, float x0, float y0, float x1, float y1)
{
  const V3 p[4] = {{x0, y1, 0}, {x1, y1, 0}, {x1, y0, 0}, {x0, y0, 0}};
  for (int i = 0; i < 4; i++) { v[i].position = p[i]; v[i].color[0] = 0xff; v[i].color[1] = 0xee; v[i].color[2] = 0xdd; }
}
// uGUI: ink of 26 in a cell of 30, 「。」 a speck of 6 in the lower left. old: a quad for every character and one more at the end
static void LayText(Text *t, const std::wstring &s, bool old)
{
  Put(t, s);
  const auto tag = UnityLineCells::Tags(s);
  std::vector<Vertex> v;
  float x = 0, y = 0;
  for (size_t i = 0; i < s.size(); i++)
  {
    const bool blank = tag[i] || UnityLineCells::Blank(s[i]) || s[i] == L'\n';
    if (!blank || old)
    {
      Vertex q[4] = {};
      if (!blank && s[i] == L'。') PutQuad(q, x + 2, y - 28, x + 8, y - 22); else if (!blank) PutQuad(q, x + 2, y - 28, x + 28, y - 2);
      v.insert(v.end(), q, q + 4);
    }
    if (s[i] == L'\n') { x = 0; y -= 40; } else if (!tag[i]) x += 30;
  }
  if (old) v.resize(v.size() + 4);
  auto a = MakeArray(&VertexClass, sizeof(Vertex), (int)v.size() + 8);
  if (!v.empty()) memcpy(Data(a), v.data(), v.size() * sizeof(Vertex));
  auto g = Block<Generator>(&GeneratorClass); g->m_Verts = MakeList(a, (int)v.size()); t->m_TextCache = g;
}
static List *NovelRow(const std::wstring &s, float x, float y, float size, Klass *data)
{
  auto a = MakeArray(&ObjectClass, sizeof(void *), (int)s.size());
  for (size_t i = 0; i < s.size(); i++, x += size)
  {
    auto c = Block<NovelChar>(&NovelCharClass); auto d = Block<CharData>(data); d->c = s[i];
    auto v = MakeArray(&VertexClass, sizeof(Vertex), 4); PutQuad((Vertex *)Data(v), x + 2, y + 2, x + size - 2, y + size - 2);
    c->charData = d; c->verts = v; c->fontSize = (int)size; ((void **)Data(a))[i] = c;
  }
  return MakeList(a, (int)s.size());
}
static void LayNovel(Text *t, bool old)
{
  Put(t, L"<ruby=むら>村</ruby>へ帰る。");
  auto line = Block<NovelLine>(&NovelLineClass);
  line->characters = NovelRow(L"村へ帰る。", 0, -30, 30, old ? &CharDataOld : &CharDataNew);
  line->rubyCharacters = NovelRow(L"むら", 0, 0, 15, old ? &CharDataOld : &CharDataNew);
  auto a = MakeArray(&ObjectClass, sizeof(void *), 1); ((void **)Data(a))[0] = line;
  auto g = Block<NovelGenerator>(old ? &NovelOld : &NovelNew), holder = g;
  if (!old) { holder = Block<NovelGenerator>(&NovelInfo); g->info = holder; }
  holder->lineDataList = MakeList(a, 1); t->textGenerator = g;
}

static int failures = 0;
static void Check(bool ok, const char *name) { printf("%s %s\n", ok ? "PASS" : "FAIL", name); if (!ok) { failures++; for (auto &l : wire) printf("     %ls\n", l.c_str()); } }
// the game sets a text on a stream (UnityEngine.cpp observed_text -> Saw, then the line goes out -> Sent)
static void Set(Text *t, const ThreadParam &tp) { Il2cppUiHide::Saw(t); Il2cppUiHide::Sent(t, tp); }
static void Frames(int n = 6) { for (int i = 0; i < n; i++) { Clock += 17; Il2cppUiHide::Frame(); } }
struct Said { std::wstring role, text, reading; int hidden = -1, count = 0; unsigned page = 0; std::vector<std::wstring> cells; };
// what the reader draws now: the last complete cells message per role, none after a gone
static Said Now(const wchar_t *role)
{
  Said now;
  for (auto &l : wire)
  {
    if (l.rfind(std::wstring(L"ToMe_UNITYLINE gone\t") + role, 0) == 0) now = {};
    if (l.rfind(std::wstring(L"ToMe_UNITYLINE cells\t") + role + L"\t", 0)) continue;
    std::vector<std::wstring> f; size_t at = 0;
    for (size_t e; (e = l.find(L'\t', at)) != std::wstring::npos; at = e + 1) f.push_back(l.substr(at, e - at));
    f.push_back(l.substr(at));
    if (f[8] == L"0") now = {};
    now.role = role; now.page = _wtoi(f[2].c_str()); now.hidden = _wtoi(f[3].c_str()); now.count = _wtoi(f[9].c_str());
    for (size_t s = 0, e; (e = f[10].find(L';', s)) != std::wstring::npos; s = e + 1)
    {
      const std::wstring cell = f[10].substr(s, e - s);
      now.cells.push_back(cell);
      const std::wstring code = cell.substr(cell.rfind(L',') + 1);
      (code.back() == L'r' ? now.reading : now.text) += (wchar_t)wcstoul(code.c_str(), nullptr, 16);
    }
  }
  return now;
}

int main()
{
  using namespace Il2cppUiHide;
  A = {ClassOf, Method, Parent, Invoke, Unbox, GcNew, GcFree, nullptr};
  UnityRoles::M = {ClassOf, Parent, FieldOf, OffsetOf, NameOfClass, SpaceOfClass, Weak, Target, Release, false};
  LM = {Element, SizeOf};
  ScreenClass = &ScreenKlass;
  Restored = CreateEventW(nullptr, TRUE, TRUE, nullptr);
  canvas = Block<Canvas>(&CanvasClass); canvas->shown = true;
  const ThreadParam say{1, 1, 1, 0}, other{1, 1, 2, 0}, ui{1, 1, 3, 0};
  auto window = Node(L"MessageWindow", nullptr), menu = Node(L"Menu", nullptr);

  // a game with draw.unityLines off keeps everything as it is
  auto line = Label(&TmpClass, L"Text", window, 100, 200);
  LayTmp(line, L"春の風が吹いた。"); Set(line, say); on = {say}; Frames();
  Check(wire.empty() && line->renderer->alpha == 1 && line->alpha == 1, "off: nothing hidden, nothing told");

  // 1. TextMeshPro
  LinesOn = LinesHide = 1;
  auto button = Label(&TmpClass, L"Label", menu, 900, 600);
  LayTmp(button, L"セーブ"); Set(button, say); LayTmp(line, L"春の風が吹いた。"); Set(line, say); Frames();
  auto s = Now(L"line");
  Check(line->renderer->alpha == 0 && line->alpha == 0, "TextMeshPro: the game no longer draws its line");
  Check(button->renderer->alpha == 1 && button->alpha == 1, "a menu label set by the same call stays the game's");
  Check(s.text == L"春の風が吹いた。" && s.hidden == 1 && s.cells[0].rfind(L"100,524,30,30,", 0) == 0 && s.cells[7].rfind(L"310,524,30,30,", 0) == 0, "every character on its own place, y from the top");
  Check(std::wstring(line->text.chars) == L"春の風が吹いた。", "the game's string is untouched");

  // 2. the same component through another call site, not switched on
  LayTmp(line, L"二行目の台詞は長いので折り返して表示する。"); Set(line, other); Frames();
  s = Now(L"line");
  Check(line->renderer->alpha == 0 && s.text == L"二行目の台詞は長いので折り返して表示する。" && s.cells[10].rfind(L"100,564,", 0) == 0, "a line set from another call stays hidden; its second row is placed under the first");
  const unsigned second = s.page;

  // 3. the window closes for a menu and comes back
  line->active = false; Frames();
  Check(Now(L"line").text.empty(), "the window closed: the reader's line goes with it");
  line->active = true; Frames();
  s = Now(L"line");
  Check(s.page == second && s.hidden == 1, "back: the same line again, not a new one");
  {
    auto old = Label(&TmpClass, L"Text", window, 100, 200);
    LayTmp(old, L"捨てられた窓。"); old->active = false; Set(old, say); Frames();
    swept.push_back((uintptr_t)old); old->klass = (Klass *)16; Frames();
    Check(Now(L"line").page == second && line->renderer->alpha == 0, "the window of an earlier line was cleaned up: the line on screen stays");
  }
  {
    /* 2026-12-24 (live): the menu with its log is a canvas of its own over the message window, which stays switched on under it */
    auto over = Block<Canvas>(&CanvasClass); *over = *canvas; over->order = 10;
    auto row = Label(&TmpClass, L"Row", menu, 120, 210); row->canvas = over;
    LayTmp(row, L"前の台詞の一行。"); Set(row, ui); Frames();
    Check(Now(L"line").text.empty() && row->alpha == 1, "a page of the game over the window: no line on it");
    over->order = -1; Frames();
    Check(Now(L"line").page == second, "the same words behind the window: the line stays");
    over->order = 10; row->transform->matrix[13] = 700; Frames();
    Check(Now(L"line").page == second && line->renderer->alpha == 0, "words that do not lie on the line: it stays");
    row->active = false; Frames();
  }
  {
    /* 2026-12-24 (live): the words of a hint stand in a colour of their own */
    const std::wstring words = L"こちらに鍵がございます。";
    auto dye = [&](size_t from, size_t to, unsigned char green) {
      auto c = (CharInfo *)Data((Array *)((TextInfo *)line->m_textInfo)->characterInfo);
      for (size_t i = from; i < to; i++) c[i].color[0] = 0xff, c[i].color[1] = green, c[i].color[2] = 0;
    };
    auto coloured = [&] { std::wstring all; for (auto &l : wire) if (l.rfind(L"ToMe_UNITYLINE cells\tline", 0) == 0) all += l; return all; };
    LayTmp(line, words); dye(4, 5, 0xcc); Set(line, say); wire.clear(); Frames();
    std::wstring all = coloured();
    Check(all.find(L",9375,ffcc00;") != std::wstring::npos && all.find(L",3053;") != std::wstring::npos && all.find(L"\t123456\t") != std::wstring::npos, "a word in another colour carries it, the rest is the line's");
    wire.clear(); dye(5, 6, 0xcc); Frames(30); all = coloured();
    Check(all.find(L",304c,ffcc00;") != std::wstring::npos, "a colour that comes after the words is told as well");
    wire.clear(); for (int i = 0; i < 40; i++) { dye(4, 6, (unsigned char)(i * 5)); Frames(1); }
    Check(coloured().empty(), "a word that glows is not told on every frame");
    wire.clear(); LayTmp(line, words); dye(0, words.size(), 0xcc); Frames(30);
    LayTmp(line, L"ひとつの色だけの台詞。"); dye(0, 11, 0xcc); Set(line, say); wire.clear(); Frames(); all = coloured();
    Check(!all.empty() && all.find(L"\tffcc00\t") != std::wstring::npos && all.find(L",ffcc00;") == std::wstring::npos, "a line of one colour is told as before");
    LayTmp(line, L"二行目の台詞は長いので折り返して表示する。"); Set(line, say); Frames();
  }
  const unsigned third = Now(L"line").page;
  line->renderer->inherited = 0; Frames();
  Check(Now(L"line").text.empty(), "faded out with its canvas group: gone as well");
  line->renderer->inherited = 1; Frames();
  {
    /* 2026-12-24 (live): the menu fades the message window out with a canvas group, in a build without GetInheritedAlpha */
    static Klass GroupKlass{"UnityEngine", "CanvasGroup"};
    auto own = Block<Group>(&GroupKlass), above = Block<Group>(&GroupKlass);
    own->alpha = 1; own->at = window; window->group = own;
    auto top = Node(L"Top", nullptr); window->parent = top; above->alpha = 0; above->at = top; top->group = above;
    stripFade = true; GroupClass = &GroupKlass; LM.type = [](void *k) { return k; }; LM.object = [](void *k) { return k; };
    Frames();
    Check(Now(L"line").text.empty(), "faded out by a group further up, no call for the whole fade: gone");
    own->alone = true; Frames();
    Check(Now(L"line").page == third, "a group that ignores the ones above it: the line is there");
    own->alone = false; above->alpha = 1; Frames();
    Check(Now(L"line").page == third && line->renderer->alpha == 0, "the menu closed: the same line again, still hidden");
    stripFade = false; GroupClass = nullptr; window->parent = nullptr; window->group = nullptr;
    canvas->shown = false; Frames();
    const bool away = Now(L"line").text.empty();
    canvas->shown = true; Frames();
    Check(away && Now(L"line").page == third, "its canvas switched off and on: gone and back");
  }

  // 4. the player shows the game's text
  LinesHide = 0; Frames();
  s = Now(L"line");
  Check(line->renderer->alpha == 1 && line->alpha == 1 && s.hidden == 0, "hide off: the game draws its line again and says so");
  LinesHide = 1; Frames();
  Check(line->renderer->alpha == 0 && Now(L"line").hidden == 1, "hide on: hidden again");
  line->alpha = .5f; Frames(); Check(line->alpha == 0, "a fade the game sets does not bring the line back");

  // 4b. MeguLit closes: main.cc waits for one frame, then takes the hooks out one by one while the game goes on drawing
  {
    HANDLE closing = CreateThread(nullptr, 0, [](void *) -> DWORD { BeforeDetach(); return 0; }, nullptr, 0, nullptr);
    while (WaitForSingleObject(closing, 5) == WAIT_TIMEOUT) Frames();
    CloseHandle(closing); Frames();
    Check(line->renderer->alpha == 1 && line->alpha == .5f, "MeguLit closing: the line on screen is the game's again and stays so");
    Attached(); Frames();
    Check(line->renderer->alpha == 0 && Now(L"line").hidden == 1, "MeguLit back in the same game: hidden again");
  }

  // 5. a typewriter that sets the text once per character
  wire.clear();
  const std::wstring typed = L"「おはよう、今日も早いね」";
  for (size_t n = 1; n <= typed.size(); n++) { LayTmp(line, typed.substr(0, n)); Set(line, say); Frames(3); }
  int told = 0; for (auto &l : wire) if (l.rfind(L"ToMe_UNITYLINE cells\tline", 0) == 0) told++;
  Check(told == 0 && line->alpha == .5f && line->renderer->alpha == 1, "typing: not told letter by letter, and the game shows what it types until then");
  Frames(12);
  Check(Now(L"line").text == typed && line->alpha == 0, "typed out: told whole and hidden in the same frame");
  const unsigned page = Now(L"line").page;
  LayTmp(line, typed + L"▼"); Set(line, say); Frames(2);
  Check(line->alpha == 0 && Now(L"line").hidden == 1, "a wait mark behind the line does not bring the game's text back");
  LayTmp(line, typed + L"\n　次"); Set(line, say); Frames(2);
  Check(line->alpha == .5f && Now(L"line").text.empty(), "more is typed under it: the game shows the page, the reader stands back");
  LayTmp(line, typed + L"\n　次の段落が下に続く。"); Set(line, say); Frames(30);
  s = Now(L"line");
  Check(s.page == page && s.text == typed + L"\n　次の段落が下に続く。", "a page that goes on keeps its number");

  // 6. readings set small after their word
  LayTmp(line, L"村むら人が来た。", 12); Set(line, say); Frames();
  s = Now(L"line");
  Check(s.text == L"村人が来た。" && s.reading == L"むら", "a small reading is told apart from the text");

  // 7. the name plate, only when the player wants names replaced
  auto name = Label(&TmpClass, L"NameText", window, 100, 300);
  LayTmp(name, L"芹香"); Set(name, ui); LayTmp(line, L"衣装おっけー！　ぴったりでよかった～"); Set(line, say); Frames();
  Check(name->alpha == 1 && Now(L"name").hidden == 0 && !Now(L"name").text.empty(), "names off: the game keeps its plate and its place is told");
  Check(std::find(wire.begin(), wire.end(), L"ToMe_UNITYLINE who\t82b9;9999;") != wire.end(), "the speaker is said all the same");
  NameOn = 1; Frames();
  Check(name->alpha == 0 && Now(L"name").text == L"芹香" && Now(L"name").hidden == 1, "names on: hidden and told on its place");
  NameOn = 0; Frames();
  Check(name->alpha == 1 && Now(L"name").hidden == 0, "names off again: the plate is back");

  // 8. a backlog made of rows from one template
  auto log = Node(L"Content", nullptr);
  std::vector<Text *> rows;
  for (int i = 0; i < 3; i++) { rows.push_back(Label(&TmpClass, L"Text", Node(L"Row", log), 50.f, 600.f - 100 * i)); LayTmp(rows[i], L"昔の台詞がここに並んでいる。"); Set(rows[i], say); }
  line->active = false; Frames();
  Check(rows[0]->alpha == 1 && rows[2]->alpha == 1 && Now(L"line").text.empty(), "the rows of a log are not the dialogue");
  for (auto r : rows) r->active = false;
  line->active = true; Frames();
  Check(line->alpha == 0 && !Now(L"line").text.empty(), "log closed: the line is back");

  // 9. uGUI, both ways Unity made its quads
  for (int old = 0; old < 2; old++)
  {
    LinesForget(); wire.clear();
    auto text = Label(&TextClass, L"Text", window, 100, 200);
    LayText(text, L"<color=#ff0000>駅</color>に着いた。\nそして　歩く", old != 0); Set(text, say); Frames();
    s = Now(L"line");
    Check(text->renderer->alpha == 0 && s.text == L"駅に着いた。\nそして　歩く" && s.count == 13, old ? "uGUI up to 2018: hidden, tags left out" : "uGUI from 2019: hidden, tags left out");
    Check(s.cells.size() == 13 && s.cells[0].rfind(L"100,520,30,30,", 0) == 0 && s.cells[5].rfind(L"250,520,30,30,", 0) == 0 && s.cells[10].rfind(L"190,560,30,30,3000", 0) == 0, "a full stop and a blank get their whole cell");
    text->active = false;
  }
  {
    LinesForget(); wire.clear();
    auto text = Label(&TextClass, L"Text", window, 100, 200);
    LayText(text, L"影の付いた文字は四倍になる。", false); ((List *)((Generator *)text->m_TextCache)->m_Verts)->size -= 8;
    Set(text, say); Frames();
    Check(text->renderer->alpha == 1 && Now(L"line").text.empty() && wire.back() == L"ToMe_UNITYLINE lost", "quads that fit no reading of the text: the game goes on drawing");
    text->active = false;
  }

  // 10. Utage's own text, old and new, found by its message window and not by a stream
  for (int old = 0; old < 2; old++)
  {
    LinesForget(); wire.clear(); on.clear();
    auto text = Label(&NovelTextClass, L"Text", window, 100, 200);
    auto w = Block<Window>(&WindowClass); w->text = text;
    LayNovel(text, old != 0); UnityRoles::Met(w, 0); Set(text, other); Frames();
    s = Now(L"line");
    Check(text->renderer->alpha == 0 && s.text == L"村へ帰る。" && s.reading == L"むら" && s.cells[0].rfind(L"100,520,30,30,", 0) == 0, old ? "Utage 3: hidden and placed from its own lines" : "Utage 4: hidden and placed from its own lines");
    text->active = false;
  }

  // the game's own windows: a question and the log are set by the same call as the line and stay the game's
  {
    on = {say}; LinesForget(); wire.clear(); line->active = true;
    LayTmp(line, L"夕焼けがきれいだった。"); Set(line, say); Frames();
    auto ask = Label(&TmpClass, L"Question", menu, 300, 400), log = Label(&TmpClass, L"Log", menu, 300, 600);
    LayTmp(ask, L"セーブデータを上書きしますか？"); Set(ask, say); Frames();
    Check(ask->alpha == 1 && line->alpha == 0 && Now(L"line").text == L"夕焼けがきれいだった。", "a question of the game's own window stays the game's, the line stays hidden");
    LayTmp(line, L"そして夜が来た。"); Set(line, say); Frames();
    LayTmp(log, L"夕焼けがきれいだった。\nそして夜が来た。"); Set(log, say); Frames();
    Check(log->alpha == 1 && Now(L"line").text == L"そして夜が来た。", "the log is not taken for a line");
    ask->active = log->active = false;
    auto shadow = Label(&TmpClass, L"Shadow", window, 102, 198);
    LayTmp(shadow, L"そして夜が来た。"); Set(shadow, say); Frames();
    Check(shadow->alpha == 0 && line->alpha == 0, "a shadow made of a second component goes with the line");
    {
      /* 2026-12-24 (live): a game that reveals its text by recolouring every character sets the string of its text and of the black copy
         behind it on every frame. The two took turns as the newest, so neither ever stood long enough to be told */
      auto paint = [&](Text *t, const std::wstring &shown, const std::wstring &raw, unsigned char tone) {
        LayTmp(t, shown); auto i = (TextInfo *)t->m_textInfo; auto c = (CharInfo *)Data((Array *)i->characterInfo);
        for (int k = 0; k < i->characterCount; k++) c[k].color[0] = c[k].color[1] = c[k].color[2] = tone;
        Put(t, raw);
      };
      line->transform->place = 1; shadow->transform->place = 0;
      const std::wstring words = L"鐘が鳴り終わるまで待つ。";
      for (int k = 1; k <= 12; k++)
      {
        const std::wstring part = words.substr(0, k), rest = words.substr(k);
        paint(line, words, L"<line-height=1.6em><#ffffffff>" + part + L"<alpha=#00>" + rest, 0xf0); Set(line, say);
        paint(shadow, words, L"<line-height=1.6em><color=#000000>" + part + L"<alpha=#00>" + rest, 0); Set(shadow, say);
        Frames(1);
      }
      Frames();
      auto told = Now(L"line");
      int colour = -1;
      for (auto &l : wire) if (l.rfind(L"ToMe_UNITYLINE cells\tline\t" + std::to_wstring(told.page) + L"\t", 0) == 0) { size_t at = 0; for (int f = 0; f < 7; f++) at = l.find(L'\t', at) + 1; colour = (int)wcstol(l.c_str() + at, nullptr, 16); }
      Check(told.text == words && told.hidden == 1 && line->alpha == 0 && shadow->alpha == 0, "a text and its shadow, both set anew on every frame: told once and both undrawn");
      Check(colour == 0xf0f0f0, "of the two the one drawn on top gives the colour");
      {
        /* a notice of the game opens beside the line and is set by the same call */
        auto notice = Label(&TmpClass, L"Notice", menu, 500, 60);
        LayTmp(notice, L"「案内人」の資料が更新された。"); Set(notice, say); Frames();
        Check(Now(L"line").text == words && notice->alpha == 1, "a notice beside the line is no line");
        notice->active = false;
        const size_t before = wire.size();
        LayTmp(line, L""); Set(line, say); LayTmp(shadow, L""); Set(shadow, say); Frames();
        bool lost = false; for (size_t i = before; i < wire.size(); i++) if (wire[i] == L"ToMe_UNITYLINE lost") lost = true;
        Check(!lost && Now(L"line").text.empty(), "an emptied box is between two lines: gone, not lost");
        auto anew = Label(&TmpClass, L"Text", window, 100, 200);
        LayTmp(anew, L"画面の右上にご注目ください。"); Set(anew, say); Frames();
        Check(Now(L"line").text == L"画面の右上にご注目ください。" && anew->alpha == 0, "a window built anew for the line: a request in it is the character's");
        anew->active = false; Frames();
        auto again = Label(&TmpClass, L"Text", window, 100, 200);
        LayTmp(again, L"画面の右上にご注目ください。"); on = {other}; Set(again, say); Frames();
        Check(Now(L"line").text == L"画面の右上にご注目ください。" && again->alpha == 0, "back from the log with the window built anew: the same line is the dialogue again");
        again->active = false; on = {say}; Frames();
        {
          /* 2026-12-24 (live): the window is away while the game says that a file changed, with a button under it */
          static Klass Click{"UnityEngine.EventSystems", "IPointerClickHandler"};
          ClickClass = &Click; LM.type = [](void *k) { return k; }; LM.object = [](void *k) { return k; };
          auto box = Node(L"Dialog", nullptr); box->pressed = true;
          auto told = Label(&TmpClass, L"Text", box, 400, 300);
          LayTmp(told, L"《資料》が更新されました！"); Set(told, say); Frames();
          Check(told->alpha == 1 && Now(L"line").text.empty(), "a box with a button in it, while the window is away: the game's");
          box->pressed = false; Frames();
          Check(told->alpha == 0 && Now(L"line").text == L"《資料》が更新されました！", "a second window of lines without one: a line");
          told->active = false; ClickClass = nullptr; Frames();
        }
        Check(!SystemText(L"ようこそお越しくださいました。") && SystemText(L"保護者の同意を得てからご利用ください。"), "a character's polite past is no request of the game");
      }
      line->transform->place = 0;
      LayTmp(line, L"そして夜が来た。"); Set(line, say); LayTmp(shadow, L"そして夜が来た。"); Set(shadow, say); Frames();
    }
    shadow->active = false; Frames();
    on = {say}; LinesForget(); wire.clear(); LayTmp(line, L"――――ま――き―"); Set(line, say); Frames();
    Check(line->alpha == 0 && Now(L"line").text == L"――――ま――き―", "a first line of two kana among dashes is a line");
    Check(!Dialogue(L"―― メニュー ――") && !Dialogue(L"――――"), "a caption framed in dashes, or dashes alone, is none");
    UnityLineCells::Pace pace; unsigned pages = 0; bool told = false;
    for (int i = 0; i < 40; i++) told = pace.Look(L"揺れる窓の台詞。", std::to_wstring(i), 5000 + i * 17, pages) || told;
    Check(told && pages == 1, "a line in a window that never stands still is told all the same");
    pace.Look(L"揺れる窓の台詞。▼", L"m", 6000, pages); pace.Look(L"揺れる窓の台詞。", L"n", 6500, pages);
    Check(pages == 1, "a blinking wait mark starts no page");
  }

  /* 2027-01-01 (player, 逆転裁判123 成歩堂セレクション): a window whose rows are text components of their own, one under the other. The reader's text
     stood on the game's own second row */
  for (int kind = 0; kind < 3; kind++)
  {
    printf("rows: %s\n", kind == 0 ? "uGUI up to 2018" : kind == 1 ? "uGUI from 2019" : "TextMeshPro");
    auto lay = [&](Text *t, const std::wstring &s) { if (kind == 2) LayTmp(t, s); else LayText(t, s, kind == 0); Set(t, say); };
    auto label = [&](const wchar_t *name, Transform *in, float y) { return Label(kind == 2 ? &TmpClass : &TextClass, name, in, 100, y); };
    auto drawn = [](Text *t) { return t->renderer->alpha == 1 && t->alpha == 1; };
    auto board = Node(L"Board", nullptr);
    on = {say}; LinesForget(); wire.clear();
    Text *row[3] = {label(L"line0", board, 300), label(L"line1", board, 255), label(L"line2", board, 210)};
    const std::wstring page[3] = {L"駅前で地図を買って、", L"通りの人に見られない", L"ように裏道を通った。"};
    auto type = [&](int r, const std::wstring &s) { for (size_t n = 1; n <= s.size(); n++) { lay(row[r], s.substr(0, n)); Frames(2); } };
    // the first page with one row: the component is known
    for (auto r : row) lay(r, L"");
    type(0, L"ここは静かな町だ。"); Frames(30);
    Check(Now(L"line").text == L"ここは静かな町だ。" && !drawn(row[0]), "a page of one row");
    for (auto r : row) lay(r, L"");
    for (int r = 0; r < 3; r++) type(r, page[r]);
    Check(drawn(row[0]) && drawn(row[1]) && drawn(row[2]), "typing the third row: the game shows all of them");
    Frames(30);
    auto now = Now(L"line");
    Check(now.text == page[0] + L"\n" + page[1] + L"\n" + page[2] && now.hidden == 1, "three rows: one line");
    Check(!drawn(row[0]) && !drawn(row[1]) && !drawn(row[2]), "and none of them is left to the game");
    const size_t second = page[0].size() + 1, third = second + page[1].size() + 1;
    Check(now.cells.size() > third && now.cells[0].rfind(L"100,", 0) == 0 && _wtoi(now.cells[second].c_str() + 4) - _wtoi(now.cells[0].c_str() + 4) == 45 &&
      _wtoi(now.cells[third].c_str() + 4) - _wtoi(now.cells[0].c_str() + 4) == 90 && now.cells[third].rfind(L"100,", 0) == 0, "each row in the place the game gave it");
    const unsigned three = now.page;
    // the next page is set whole, its first row too short to know a line by
    lay(row[0], L"え"); lay(row[1], L"「誰かいるの？」"); lay(row[2], L""); Frames(40);
    now = Now(L"line");
    Check(now.page != three && now.text == L"え\n「誰かいるの？」" && !drawn(row[0]) && !drawn(row[1]), "the next page: two rows, a new line");
    // what else stands in such a window
    auto name = label(L"caption", board, 345); name->transform->rect[2] = 200; lay(name, L"駅員"); Frames(40);
    Check(Now(L"line").text == now.text && drawn(name), "a caption right above the rows is none of them");
    auto pick = label(L"pick", Node(L"Button", board), 210); pick->transform->matrix[13] = 165; pick->transform->parent->pressed = true;
    static Klass Press{"UnityEngine.EventSystems", "IPointerClickHandler"};
    ClickClass = &Press; LM.type = [](void *k) { return k; }; LM.object = [](void *k) { return k; };
    lay(pick, L"話を聞く"); Frames(40);
    Check(Now(L"line").text == now.text && drawn(pick), "nor is an option under them");
    ClickClass = nullptr; name->active = pick->active = false; lay(pick, L""); pick->transform->rect[2] = 200;
    // a shadow under every row
    Text *dark[2] = {label(L"dark0", board, 298), label(L"dark1", board, 253)};
    lay(dark[0], L"え"); lay(dark[1], L"「誰かいるの？」"); Frames(40);
    Check(Now(L"line").text == now.text && !drawn(dark[0]) && !drawn(dark[1]), "the shadow of each row goes with it");
    dark[0]->active = dark[1]->active = false;
    LinesHide = 0; Frames();
    Check(drawn(row[0]) && drawn(row[1]) && drawn(dark[1]), "hide off: every row is the game's again");
    LinesHide = 1; Frames();
    Check(!drawn(row[0]) && !drawn(row[1]), "hide on: every row is hidden again");
    for (auto r : row) r->active = false; Frames();
    Check(Now(L"line").text.empty(), "the window closed: the line goes");
    for (auto r : row) { r->active = true; lay(r, L""); }
    lay(row[0], L"窓の外を見ていた。\n雨が降る。"); lay(row[2], L"別の文字"); Frames(40);
    Check(Now(L"line").text == L"窓の外を見ていた。\n雨が降る。" && drawn(row[2]), "a component that wraps its text is a whole window, what stands under it is not its row");
    for (auto r : row) r->active = false;
  }

  // 11. off, and the host goes away
  on = {say}; LinesForget(); line->active = true; LayTmp(line, L"最後の台詞です。"); Set(line, say); Frames();
  Check(line->alpha == 0, "hidden before the switch");
  LinesOn = 0; Frames(1);
  Check(line->alpha == .5f && line->renderer->alpha == 1 && wire.back() == L"ToMe_UNITYLINE off", "switched off: everything given back as the game last had it");
  {
    /* 2026-12-25, a Utage game nobody calibrated (cloud run, ms of the log): 23 characters whole at 41444, 「私…」 in their place at 44129, told
       at 44486. The game drew it for 357 ms before ours came */
    UnityLineCells::Pace pace; unsigned pages = 0; const std::wstring before = L"なぜ…その事…なんだろう。", next = L"私…";
    for (unsigned long long t = 41444; t < 44129; t += 15) pace.Look(before, before, t, pages);
    pace.Look(next, next, 44129, pages);
    Check(pages == 2 && pace.Hides(), "a short page where pages come whole: the game never draws it");
    unsigned long long told = 0;
    for (unsigned long long t = 44144; t < 44486 && !told; t += 15) if (pace.Look(next, next, t, pages)) told = t;
    Check(told && told - 44129 <= 75, "and it is ours within a few frames");
  }
  {
    /* a typewriter whose last word moves down a row when the next character comes: still the same page */
    UnityLineCells::Pace pace; unsigned pages = 0; const wchar_t *steps[] = {L"あ", L"あい", L"あいう", L"あい\nうえ", L"あい\nうえお。"};
    unsigned long long now = 1000; bool early = false;
    for (auto s : steps) { early = pace.Look(s, s, now, pages) || pace.Look(s, s, now + 16, pages) || early; now += 40; }
    Check(pages == 1 && !early && pace.Look(steps[4], steps[4], now + 200, pages), "a word that wraps while it is typed does not start a page");
  }
  {
    /* MeguLit gone without taking its control file along (a crash): the game draws its text again */
    wchar_t dir[MAX_PATH]; GetTempPathW(MAX_PATH, dir);
    const std::wstring root = std::wstring(dir) + L"MeguLit", folder = root + L"\\draw", file = folder + L"\\" + std::to_wstring(GetCurrentProcessId()) + L".txt";
    CreateDirectoryW(root.c_str(), nullptr); CreateDirectoryW(folder.c_str(), nullptr);
    HANDLE h = CreateFileW(file.c_str(), GENERIC_WRITE, 0, nullptr, CREATE_ALWAYS, 0, nullptr); DWORD put = 0;
    const wchar_t text[] = L"\xfeff#cfg unityLines=2\n";
    WriteFile(h, text, sizeof text - sizeof(wchar_t), &put, nullptr); CloseHandle(h);
    InstallFrame = [] { return true; };
    CloseHandle(CreateThread(nullptr, 0, Watch, nullptr, 0, nullptr));
    Sleep(300);
    const bool asked = LinesHide == 1;
    /* the hooks of the first MeguLit are gone when a second one comes to the same game: the frame hook is put in again */
    static volatile LONG installed = 0;
    InstallFrame = [] { InterlockedIncrement(&installed); return true; };
    Armed = 1; Arm(nullptr, nullptr); Sleep(500);
    Check(installed == 1, "a second MeguLit in the same game gets the frame hook again, once");
    host_connected = false; Sleep(500);
    Check(asked && LinesHide == 0 && LinesOn == 1, "MeguLit gone, its control file left behind: nothing stays hidden");
    DeleteFileW(file.c_str());
  }
  {
    /* a 30 pixel font whose characters stand 25 pixels apart: cells side by side in the size that is drawn, a short line like the ones before */
    using namespace UnityLineCells;
    auto row = [](const std::wstring &s, float pitch, float ink) {
      std::vector<Ink> v;
      for (size_t i = 0; i < s.size(); i++) { const float m = i * pitch + pitch / 2, w = (s[i] >= 0x4e00 ? ink : ink * .8f) / 2; v.push_back({m - w, -w, m + w, w, s[i], false, true}); }
      return v;
    };
    BodySizes sizes; int one = 0, two = 0;
    const auto line = row(L"今日もまた空虚な一日が終わる", 25, 23);
    const float em = sizes.Of(&one, line, 30);
    const auto cells = FromInk(line, em);
    bool apart = cells.size() == line.size();
    for (size_t i = 1; i < cells.size(); i++) if (std::fabs(cells[i].x0 - cells[i - 1].x1) > .01f) apart = false;
    Check(em == 25 && apart, "characters smaller than their font size: cells stand side by side");
    Check(sizes.Of(&one, row(L"え", 25, 23), 30) == 25, "a line too short to tell keeps the size of the ones before it");
    Check(sizes.Of(&two, row(L"今日もまた空虚な一日が終わる", 30, 28), 30) == 30 && sizes.Of(&two, row(L"今日空虚一日", 25, 28), 30) == 30, "full size characters, also set tight, keep the font size");
  }
  {
    /* a window standing in the scene before a camera: the characters have the same places when the build left Camera's matrices out */
    on = {say}; host_connected = true; LinesOn = LinesHide = 1;
    auto camera = Block<Camera>(&CameraKlass); camera->x = 30; camera->y = 20; camera->z = -12;
    auto world = Block<Canvas>(&CanvasClass); world->shown = true; world->mode = 2; world->camera = camera;
    const wchar_t *said[] = {L"海辺の道を二人で歩く。", L"夕方の風が少し冷たい。", L"場面の中に枠が立った。", L"枠は場面の奥にあった。"}; // four lines: one read before would be taken for the log
    for (bool perspective : {true, false})
    {
      camera->perspective = perspective;
      std::vector<std::wstring> cells[2];
      for (int stripped = 0; stripped < 2; stripped++)
      {
        stripMatrices = stripped != 0; wire.clear();
        auto text = Label(&TmpClass, L"Text", Node(L"MessageWindow", nullptr), 27, 18); text->canvas = world;
        text->transform->matrix[0] = text->transform->matrix[5] = .01f; text->transform->matrix[10] = 0;
        LayTmp(text, said[perspective * 2 + stripped]); Set(text, say); Frames();
        for (auto &cell : Now(L"line").cells) cells[stripped].push_back(cell.substr(0, cell.rfind(L',')));
        text->active = false; Frames();
      }
      stripMatrices = false;
      Check(cells[0].size() == 11 && cells[1] == cells[0], perspective ? "a window in the scene, no camera matrices: every character on its place (perspective)" : "the same under an orthographic camera");
    }
  }
  printf("%d failures\n", failures);
  return failures;
}
