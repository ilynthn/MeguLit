// SPDX-License-Identifier: GPL-3.0-or-later
/* ArtemisBody.h without a game, 32- and 64-bit: the dialogue layer is hidden through a stand-in of the engine's [lyprop] handler that
   reads the tag's attributes with the real std::map, on the thread that owns the window. Run: run-artemisbody.cmd; exit code = failures. */
#include <windows.h>
#include <cstdarg>
#include <cstdint>
#include <cstdio>
#include <map>
#include <string>
struct ThreadParam { DWORD processId; uint64_t addr, ctx, ctx2; };
static bool on = true; // MeguLit hides this stream
#define ARTEMISBODY_ACTIVE(tp) (on && (tp).addr == 7)
#define ARTEMISBODY_HOST on
#include <vector>
static std::vector<std::wstring> wire;
namespace Msg {
  void Log(const char *f, ...) { char b[600]; va_list a; va_start(a, f); _vsnprintf_s(b, _TRUNCATE, f, a); va_end(a); wire.push_back(std::wstring(b, b + strlen(b))); }
  void Log(const wchar_t *f, ...) { wchar_t b[600]; va_list a; va_start(a, f); _vsnwprintf_s(b, _TRUNCATE, f, a); va_end(a); wire.push_back(b); }
}
bool host_connected = true;
#include "../ArtemisBody.h"
#include "../ArtemisLines.h"
bool (*MeguLitKeepText)(const ThreadParam &tp, const char *answer, size_t size) = nullptr;
static int failures = 0;
static void Check(bool ok, const char *what) { printf("%s %s\n", ok ? "PASS" : "FAIL", what); if (!ok) failures++; }
typedef std::map<std::string, std::string> Map;
struct GameTag { char head[ArtemisTags::MapAt]; Map attrs; };
static std::map<std::string, std::string> layers; // what the engine draws each layer with
static int recorded = 0;
#ifdef _WIN64
static void Engine(uintptr_t, uintptr_t tag, int quiet)
#else
static void __fastcall Engine(uintptr_t, uintptr_t, uintptr_t tag, int quiet)
#endif
{
  Map &attrs = *(Map *)(tag + ArtemisTags::MapAt);
  std::string id = attrs["id"];
  if (attrs.count("left") || attrs.count("zz")) recorded += 100; // attributes nobody gave
  if (attrs.count("alpha")) layers[id] = attrs["alpha"];
  if (!(char)quiet) recorded++;
}
static void GameSets(const char *id, const char *alpha)
{
  GameTag tag = {}; tag.attrs["id"] = id; tag.attrs["alpha"] = alpha;
  ArtemisBody::Prop(1, (uintptr_t)&tag);
  layers[id] = alpha;
}
static void Lydel(const char *id) { GameTag tag = {}; tag.attrs["id"] = id; ArtemisBody::Gone((uintptr_t)&tag);
  for (auto i = layers.begin(); i != layers.end();) if (ArtemisTags::Places::Under(i->first.c_str(), id)) i = layers.erase(i); else ++i; }
static void Tween(const char *id) { GameTag tag = {}; tag.attrs["id"] = id; tag.attrs["param"] = "alpha"; tag.attrs["to"] = "255"; ArtemisBody::Tween((uintptr_t)&tag); }
static const char *Blanks = "\xe3\x80\x80\xe3\x80\x80";
static bool Piece(const char *layer, const char *answer) // the layout call: true = the engine keeps its own words
{
  static const ThreadParam say{1, 7, 0, 0};
  ArtemisBody::Laid(layer);
  return answer && ArtemisBody::Take(layer, say, answer, strlen(answer));
}
static void Frames() // the watch thread asks, the game pumps its messages
{
  for (int i = 0; i < 3; i++)
  {
    ArtemisBody::Look();
    MSG m;
    while (PeekMessageW(&m, nullptr, 0, 0, PM_REMOVE)) DispatchMessageW(&m);
  }
}
/* The engine's text layer: rows, blocks and characters as objects behind method tables with the compiler's class names */
struct Class {
  uintptr_t type[16]; uintptr_t col[8]; uintptr_t table[8];
  Class(const char *name) {
    memset(this, 0, sizeof(*this)); strcpy_s((char *)(type + 2), sizeof(type) - 2 * sizeof(uintptr_t), name);
#ifdef _WIN64
    unsigned *c = (unsigned *)col; c[0] = 1; c[3] = (unsigned)((char *)type - (char *)this); c[5] = (unsigned)((char *)col - (char *)this);
#else
    col[3] = (uintptr_t)type;
#endif
    table[0] = (uintptr_t)col;
  }
  uintptr_t Methods() { return (uintptr_t)(table + 1); }
};
static Class RowClass(".?AVCOneLine@CTextLayer@artemis@@"), BlockClass(".?AVCOneBlock@COneLine@CTextLayer@artemis@@"),
  CharClass(".?AVCOneChar@COneBlock@COneLine@CTextLayer@artemis@@"), MatrixClass(".?AVCMatrix2D@artemis@@"), LayerClass(".?AVCTextLayer@artemis@@"),
  PictureClass(".?AVCGpuLayer@artemis@@");
/* the picture of one character: a layer, held by the character, at its place inside the cell */
struct Picture { uintptr_t words[4]; float place[8]; Picture(float x, float y) : words{PictureClass.Methods(), 0, 0, 0}, place{x, y, 1} {} };
struct Node {
  uintptr_t words[2]; float place[8]; uintptr_t pad[5]; std::vector<Node *> body, above;
  Node(Class &c, float x, float y, float half = 0) : words{c.Methods(), 0}, place{x, y, 1, half, half} { memset(pad, 0, sizeof(pad)); }
};
struct TextLayer {
  uintptr_t words[2]; float place[8]; uintptr_t matrix; float m[6]; uintptr_t pad[40]; std::vector<Node *> rows;
  float pen = 0; bool laid = true;
  TextLayer(float x, float y) : words{LayerClass.Methods(), 0}, place{x, y}, matrix(MatrixClass.Methods()), m{1, 0, x, 0, 1, y} { memset(pad, 0, sizeof(pad)); }
  void Clear() { rows.clear(); pen = 0; }
  /* the layout call: the hook first, then the engine takes the words, 10 characters of 30 pixels to a row */
  void Say(const char *id, const char *text, int count, const char *reading = nullptr, int readings = 0) {
    char key[24]; if (reading) ArtemisLines::Ruby(reading);
    ArtemisBody::Name(key, id, (uintptr_t)this); if (!*id) strcpy_s(key, "5.1"); /* the alpha of a nameless layer is set through its object, tested below */ ArtemisLines::Piece((uintptr_t)this, id, key, text); ArtemisLines::Word((uintptr_t)this, id, key, text, "");
    Lay(count, readings);
  }
  void Word(const char *id, const char *text, int count, const char *reading, int readings) {
    char key[24]; ArtemisBody::Name(key, id, (uintptr_t)this); ArtemisLines::Word((uintptr_t)this, id, key, text, reading);
    Lay(count, readings);
  }
  void Lay(int count, int readings) {
    if (rows.empty() || pen >= 300) { rows.push_back(new Node(RowClass, 0, 40.f * rows.size())); pen = 0; }
    Node *block = new Node(BlockClass, laid ? pen : 0, 0);
    for (int i = 0; i < count; i++) block->body.push_back(new Node(CharClass, laid ? 30.f * i : 0, 0, 15));
    for (int i = 0; i < readings; i++) block->above.push_back(new Node(CharClass, 12.f * i, -14, 6));
    rows.back()->body.push_back(block); pen += 30.f * count;
  }
};
// the last of these, a line said in several messages put together
static std::wstring Told(const wchar_t *start) { std::wstring s; for (auto &l : wire) if (l.rfind(start, 0) == 0) { const size_t cells = l.rfind(L'\t') + 1; if (l.find(L"\t0\t") == std::wstring::npos && !s.empty()) s += l.substr(cells); else s = l; } return s; }
static void Wait() { for (int i = 0; i < 30; i++) { Frames(); Sleep(15); } }
static void LineTests()
{
  using namespace ArtemisBody;
  Forget(); on = true; Asked = true; LinesHide = true; ArtemisLines::Asked = 2; LinesDue = ArtemisLines::Due; Lines = ArtemisLines::Frame;
  layers.clear(); GameSets("5.1", "255"); ArtemisLines::ColourOf = [](const char *) { return 0xd8c0b8; };
  TextLayer line(100, 500);
  for (auto c : {"\u300c", "\u4eca", "\u65e5"}) line.Say("5.1", c, 1);
  line.Say("5.1", "\u306f\u6674\u308c\u3060\u304b\u3089", 6);
  line.Say("5.1", "\u3001", 1); line.Say("5.1", "\u6563\u6b69", 2, "\u3055\u3093\u307d", 3); line.Say("5.1", "\u3060\u3002\u300d", 3);
  Check(layers["5.1"] == "255", "nothing is hidden before the reader has it");
  Wait();
  std::wstring said = Told(L"ToMe_UNITYLINE cells\tline");
  Check(said.find(L"\t1\t1\t") != std::wstring::npos && said.find(L"\t30\td8c0b8\t0\t") != std::wstring::npos && said.find(L"\t100,500,30,30,300c;130,500,30,30,4eca;") != std::wstring::npos, "the line with the place of each character, in the size it stands in and the colour the scripts asked for (a line read before is written in another one)"); ArtemisLines::ColourOf = nullptr;
  Check(said.find(L"0,0,0,0,a;100,540,30,30,6563;") != std::wstring::npos && said.find(L"100,526,12,12,3055r;112,526,12,12,3093r;124,526,12,12,307dr;") != std::wstring::npos, "the second row where the engine broke it, and the game's reading above its word");
  Check(said.find(L"\t1\t1\t1\t1\t30\t") != std::wstring::npos, "places in the canvas: no size of the window goes with them");
  Check(layers["5.1"] == "0", "told, and hidden");
  Check(ArtemisLines::Keeps((uintptr_t)&line), "the write-back's blanks are not put into it");
  LinesHide = false; ArtemisLines::Asked = 1; Frames();
  Check(layers["5.1"] == "255", "Alt+H: the whole sentence is back at once");
  LinesHide = true; ArtemisLines::Asked = 2; Wait();
  Check(layers["5.1"] == "0", "and hidden again");
  wire.clear(); line.Clear(); line.laid = false;
  line.Say("5.1", "\u6b21\u306e\u6587\u3067\u3059\u3002", 6);
  Check(layers["5.1"] == "0", "the next page is hidden from its first frame");
  Frames(); Check(Told(L"ToMe_UNITYLINE cells").empty(), "not placed by the engine yet: nothing is said");
  { float x = 0; for (auto c : line.rows[0]->body[0]->body) { c->place[0] = x; x += 30; } }
  Wait(); Check(Told(L"ToMe_UNITYLINE cells").find(L"\t2\t1\t") != std::wstring::npos, "said once it is, as the next page");
  /* 2026-12-25 (cloud run): a line of a silence alone has no kana, so it was taken for no line at all, and the place it stands in was never said */
  wire.clear(); line.Clear(); line.laid = true; line.Say("5.1", "\u300c\u2026\u2026\u300d", 4); Wait();
  Check(Told(L"ToMe_UNITYLINE cells").find(L",2026;") != std::wstring::npos && layers["5.1"] == "0", "a silence on the layer of the lines is a line, with its place");
  { TextLayer other(300, 700); wire.clear(); other.Say("7.1", "\u300c\u2026\u2026\u300d", 4); Wait(); Check(wire.empty(), "on a layer that never had a line it says nothing"); other.Clear(); }
  line.Clear(); line.Say("5.1", "\u6b21\u306e\u6587\u3067\u3059\u3002", 6); Wait();
  GameTag fade = {}; fade.attrs["id"] = "5.1"; fade.attrs["param"] = "alpha"; fade.attrs["to"] = "200"; Tween((uintptr_t)&fade); layers["5.1"] = "90"; Frames();
  Check(layers["5.1"] == "0", "a window that fades in stays hidden");
  /* the pointer on a button of the message window: its hint is a sentence, on a layer inside the same window */
  wire.clear(); { TextLayer hint(300, 700);
  Check(ArtemisLines::Hint((uintptr_t)&hint, "5.2.1", "\u30d0\u30c3\u30af\u30ed\u30b0\u3092\u958b\u304d\u307e\u3059\u3002") && !ArtemisLines::Hint((uintptr_t)&hint, "5.2.1", "\u5922") && !ArtemisLines::Hint((uintptr_t)&hint, "6.1", "\u30d0\u30c3\u30af\u30ed\u30b0\u3092\u958b\u304d\u307e\u3059\u3002") && !ArtemisLines::Hint((uintptr_t)&line, "5.1", "\u30d0\u30c3\u30af\u30ed\u30b0\u3092\u958b\u304d\u307e\u3059\u3002"), "it is no text stream; a name in the window, another window and the line itself are");
  hint.Say("5.2.1", "\u30d0\u30c3\u30af\u30ed\u30b0\u3092\u958b\u304d\u307e\u3059\u3002", 11); Wait();
  Check(wire.empty() && layers["5.1"] == "0", "a button's hint does not take the line's place");
  hint.Clear(); Wait(); }
  /* the log: a newer text with the sentence inside */
  TextLayer log(50, 50); log.Say("9.1", "\u300c\u4eca\u65e5\u306f\u6674\u308c\u3060\u304b\u3089\u3001\u6563\u6b69\u3060\u3002\u300d\u6b21\u306e\u6587\u3067\u3059\u3002", 21);
  Wait(); Check(!Told(L"ToMe_UNITYLINE gone\tline").empty() && layers["5.1"] == "0", "the game's log is open: the line is off the screen");
  log.Clear(); wire.clear(); Wait();
  Check(!Told(L"ToMe_UNITYLINE cells").empty(), "closed: it is back");
  /* the settings page over the dialogue: a sentence in it that cannot be followed */
  { TextLayer page(50, 50); page.Say("500.1", "\u524d\u306e\u753b\u9762\u306b\u623b\u308a\u307e\u3059\u3002", 10); page.rows[0]->body[0]->body.push_back(new Node(CharClass, 200, 0, 15));
  wire.clear(); Wait(); Check(Told(L"ToMe_UNITYLINE lost").empty(), "a page that cannot be read does not end the reading of the dialogue"); page.Clear(); }
  wire.clear(); Wait(); Check(!Told(L"ToMe_UNITYLINE cells").empty() && layers["5.1"] == "0", "and the line is back when it is closed");
  /* a page with characters nobody told this file about */
  line.rows[0]->body[0]->body.push_back(new Node(CharClass, 200, 0, 15)); Wait();
  Check(!Told(L"ToMe_UNITYLINE lost").empty() && layers["5.1"] == "200" && !ArtemisLines::Keeps((uintptr_t)&line), "not all of the text is known: the game draws it, the streams are the line");
  line.Clear(); line.laid = true; wire.clear(); line.Say("5.1", "\u307e\u305f\u8aad\u3081\u308b\u3002", 6); Wait();
  Check(!Told(L"ToMe_UNITYLINE cells").empty() && layers["5.1"] == "0", "the next page is read again");
  /* a font with much room above its letters: the picture of each character hangs in its cell, and the letter is where the picture is */
  line.Clear(); wire.clear(); line.Say("5.1", "\u4eca\u65e5\u306f\u591c\u3002", 5);
  for (auto c : line.rows[0]->body[0]->body) c->pad[0] = (uintptr_t)new Picture(1, 11);
  Wait(); Check(Told(L"ToMe_UNITYLINE cells").find(L"\t101,511,30,30,4eca;131,511,30,30,65e5;") != std::wstring::npos, "each character stands where its picture is drawn, not at the corner of its cell");
  /* a word with a reading that the layout call never brings: the layer's method gets it, and each other character with an empty reading */
  line.Clear(); wire.clear(); line.Say("5.1", "\u898b\u3048\u308b\u5cf6\u3001", 5); line.Word("5.1", "\u7dbf\u6d25", 2, "\u308f\u305f\u3064", 3); line.Say("5.1", "\u3060\u3002", 2); Wait();
  { const std::wstring all = Told(L"ToMe_UNITYLINE cells"); Check(Told(L"ToMe_UNITYLINE lost").empty() && layers["5.1"] == "0" && all.find(L",7dbf;") != std::wstring::npos && all.find(L",6d25;") != std::wstring::npos && all.find(L",308fr;") != std::wstring::npos, "a word that comes with its reading only: the sentence is whole, told and hidden"); }
  line.Clear(); line.Say("5.1", "\u307e\u305f\u8aad\u3081\u308b\u3002", 6); Wait();
  ArtemisLines::Asked = 0; LinesHide = false; Frames();
  Check(layers["5.1"] == "200" && !Told(L"ToMe_UNITYLINE off").empty(), "learning mode off: given back");
  /* switched on again: the sentence that stands there, laid out before or in between, is the line without another click */
  wire.clear(); ArtemisLines::Asked = 2; LinesHide = true; Wait();
  Check(Told(L"ToMe_UNITYLINE cells").find(L",307e;") != std::wstring::npos && layers["5.1"] == "0", "learning mode on again: the sentence on the screen is told and hidden");
  ArtemisLines::Asked = 0; LinesHide = false; Asked = false; Frames(); line.Clear(); line.Say("5.1", "\u6b21\u306b\u9032\u3080\u3002", 5); Frames();
  Check(layers["5.1"] == "200", "off: the next sentence is the game's"); wire.clear();
  Asked = true; ArtemisLines::Asked = 2; LinesHide = true; Wait();
  Check(Told(L"ToMe_UNITYLINE cells").find(L",9032;") != std::wstring::npos && layers["5.1"] == "0", "on: that sentence is told and hidden");
  /* a save loaded: the engine starts over and lays out a sentence of this run again. It is the line, not the game's log of it; so is the next */
  { TextLayer loaded(100, 500), name(100, 450); ArtemisLines::Forget(); Forget(); layers.clear(); GameSets("5.1", "255"); GameSets("5.0", "255"); wire.clear();
  loaded.Say("5.1", "\u307e\u305f\u8aad\u3081\u308b\u3002", 6); name.Say("5.0", "\u71d5", 1); Wait();
  Check(Told(L"ToMe_UNITYLINE cells").find(L",8aad;") != std::wstring::npos && layers["5.1"] == "0", "a save loaded: the sentence read before is told and hidden");
  wire.clear(); loaded.Clear(); loaded.Say("5.1", "\u6b21\u306e\u6587\u3067\u3059\u3002", 6); Wait();
  Check(Told(L"ToMe_UNITYLINE cells").find(L",6587;") != std::wstring::npos && layers["5.1"] == "0", "and the one after it"); loaded.Clear(); name.Clear();
  /* a build whose quick load starts nothing over: only the layers are made anew, under the names they had */
  TextLayer again(100, 500); again.Say("5.1", "\u307e\u305f\u8aad\u3081\u308b\u3002", 6); wire.clear(); Wait();
  again.Clear(); wire.clear(); TextLayer quick(100, 500); quick.Say("5.1", "\u6b21\u306e\u6587\u3067\u3059\u3002", 6); Wait();
  Check(Told(L"ToMe_UNITYLINE cells").find(L",6587;") != std::wstring::npos && layers["5.1"] == "0", "a quick load: the sentence read before stands in the line's layer made anew, and is the line"); quick.Clear(); }
  /* 「これは」, a line without a mark behind it (2026-12-25, cloud run): on the layer of the lines it is one, elsewhere a caption */
  { TextLayer more(100, 500), other(300, 700); wire.clear(); more.Say("5.1", "\u3053\u308c\u306f", 3);
  Check(layers["5.1"] == "0", "the layer made anew sets its pages whole as before: hidden from its first frame"); Wait();
  Check(Told(L"ToMe_UNITYLINE cells").find(L",3053;") != std::wstring::npos && layers["5.1"] == "0", "three characters without a mark are a line where the lines stand");
  more.Clear(); more.Say("5.1", "\u5144\u5f1f", 2); Wait(); Check(Told(L"ToMe_UNITYLINE cells").find(L",5144;") != std::wstring::npos, "and a word without kana");
  more.Clear(); Wait(); wire.clear(); other.Say("7.1", "\u3053\u308c\u306f", 3); Wait(); Check(wire.empty(), "on another layer they are not"); other.Clear(); }
  /* the next start of the game: nothing is known but what the last one kept */
  auto start = [&](const char *kept) { ArtemisLines::Asked = 0; LinesHide = false; Frames(); ArtemisLines::Forget(); Forget(); layers.clear(); GameSets("5.1", "255"); ArtemisLines::LineId[0] = 0; ArtemisLines::LineSeen = ArtemisLines::LineWhole = ArtemisLines::KeptReady = false;
    EngineLearned::Told().clear(); wire.clear(); if (kept) ArtemisLines::Remembered(kept); ArtemisLines::Asked = 2; LinesHide = true; Frames(); };
  start(nullptr); Check(Told(L"ToMe_UNITYLINE known").empty(), "the first start: no layer is known");
  { TextLayer first(100, 500); first.Say("5.1", "\u3053\u308c\u306f", 3); Wait(); Check(layers["5.1"] == "255" && Told(L"ToMe_UNITYLINE cells").empty(), "a caption or a line: the game's own");
  first.Clear(); first.Say("5.1", "\u6b21\u306e\u6587\u3067\u3059\u3002", 6); Wait(); Check(Told(L"ToMe_DRAWRUN engine=artemis learned").empty(), "one sentence: not kept yet");
  first.Clear(); first.Say("5.1", "\u307e\u305f\u8aad\u3081\u308b\u3002", 6); Wait(); Check(Told(L"ToMe_DRAWRUN engine=artemis learned") == L"ToMe_DRAWRUN engine=artemis learned v=1 line=5.1 whole=1", "two: the layer is kept for the next start"); first.Clear(); }
  start("#learned artemis v=1 line=5.1 whole=1"); Check(!Told(L"ToMe_UNITYLINE known").empty(), "the next start: the layer is known before its first line");
  { TextLayer next(100, 500); next.Say("5.1", "\u3053\u308c\u306f", 3); Check(layers["5.1"] == "0", "its first line is hidden from its first frame"); Wait();
  Check(Told(L"ToMe_UNITYLINE cells").find(L",3053;") != std::wstring::npos && Told(L"ToMe_UNITYLINE cells").find(L"\t0\t1\t1\t30") == std::wstring::npos && layers["5.1"] == "0", "and told, never as the game's own"); next.Clear(); }
  /* an older build: the layer of the lines has an empty name, and is known by that */
  start(nullptr); { TextLayer first(100, 500); first.Say("", "\u6b21\u306e\u6587\u3067\u3059\u3002", 6); Wait(); first.Clear(); first.Say("", "\u307e\u305f\u8aad\u3081\u308b\u3002", 6); Wait();
  Check(Told(L"ToMe_DRAWRUN engine=artemis learned") == L"ToMe_DRAWRUN engine=artemis learned v=1 line=- whole=1", "a layer without a name is kept as one"); first.Clear();
  ArtemisLines::Forget(); TextLayer again(100, 500); wire.clear(); again.Say("", "\u3053\u308c\u306f", 3); Wait(); Check(Told(L"ToMe_UNITYLINE cells").find(L",3053;") != std::wstring::npos, "begun again in the same run: three characters without a mark are its first line"); again.Clear(); }
  start("#learned artemis v=1 line=- whole=1"); { TextLayer next(100, 500); next.Say("", "\u3053\u308c\u306f", 3); Wait(); Check(!Told(L"ToMe_UNITYLINE known").empty() && Told(L"ToMe_UNITYLINE cells").find(L",3053;") != std::wstring::npos, "and at the next start"); next.Clear(); }
  start("#learned artemis v=1 line=5.1"); Check(Told(L"ToMe_UNITYLINE known").empty(), "a line of the file cut short is not taken");
  ArtemisLines::Asked = 0; LinesHide = false; Frames(); Following = false;
  Lines = nullptr; LinesDue = nullptr; Forget(); layers.clear();
}
int main()
{
  using namespace ArtemisBody;
  Window = CreateWindowExW(0, L"STATIC", L"", WS_POPUP, 0, 0, 1280, 720, HWND_MESSAGE, nullptr, nullptr, nullptr);
  ArtemisBody::Lyprop = (Handler)(void *)&Engine;
  GameSets("900.1", "255");
  Check(!Piece("900.1", Blanks) && layers["900.1"] == "255", "not asked for: the blanks are written as before");
  Asked = true;
  Check(!Piece("900.1", Blanks), "asked for, but the thread was never seen to take our message: the blanks are written");
  Frames();
  Check(Ran && Piece("900.1", Blanks) && layers["900.1"] == "0", "the layer is not drawn, the engine keeps the sentence");
  Check(Piece("900.1", Blanks) && recorded == 0, "the next piece of the line too; nothing of ours is recorded, no attribute is added");
  on = false; Frames();
  Check(layers["900.1"] == "255", "Alt+H, or MeguLit gone: the sentence on screen is drawn again, with no new line");
  on = true; Frames();
  Check(layers["900.1"] == "0", "Alt+H back: hidden again");
  GameSets("900.1", "128"); Frames();
  Check(layers["900.1"] == "0", "the game sets its own alpha: hidden again in the next frame");
  on = false; Frames();
  Check(layers["900.1"] == "128", "what the game set is what it gets back");
  on = true; Frames();
  Check(!Piece("900.1", "\xe5\x90\x8d") && (Frames(), layers["900.1"] == "128"), "words the reader was not given: the layer is drawn");
  Check(!Piece("900.1", Blanks) && layers["900.1"] == "128", "the rest of that page goes back to blanks");
  Page("900.1");
  Check(Piece("900.1", Blanks) && layers["900.1"] == "0", "the next page is hidden as a layer again");
  Check(Piece("901.1", Blanks) && layers["900.1"] == "128" && layers["901.1"] == "0", "another dialogue layer: the one before is given back");
  Lydel("901"); Frames();
  Check(layers.count("901.1") == 0 && Piece("901.1", Blanks) && layers["901.1"] == "0", "a window made anew is hidden with its first piece");
  Tween("901.1");
  Check(layers["901.1"] == "255" && !Piece("901.1", Blanks), "a layer the game fades is left to the blanks");
  Lydel("901"); Forget();
  Check(!Piece("a-layer-with-a-long-id", Blanks), "an id the tag cannot carry: the blanks are written");
  Check(Piece("900.1", Blanks) && layers["900.1"] == "0", "hidden before MeguLit takes its hooks out");
  Stopping = true; Frames();
  Check(layers["900.1"] == "255" || layers["900.1"] == "128", "given back while it does");
  Stopping = false; Frames(); LineTests();
  ArtemisBody::BeforeDetach();
  Check(!Pump && !Asked, "nothing of ours stays in the game's message queue");
#ifdef _WIN64
  unsigned char code[64] = {0x44, 0x88, 0x44, 0x24, 0x34, 0x8b, 0x05, 0, 0, 0, 0, 0x80, 0x7c, 0x24, 0x34, 0x00, 0x75, 0x05, 0xc3, 0xcc, 0xcc, 0xcc};
  uintptr_t alpha = (uintptr_t)code + 48; int rel = 48 - 11; memcpy(code + 7, &rel, 4);
  Check(Known(code, sizeof(code), alpha), "the 2024 handler's shape is known");
  code[14] = 0x30; Check(!Known(code, sizeof(code), alpha), "a byte it never compares: not known");
  code[14] = 0x34; Check(!Known(code, sizeof(code), alpha + 1), "no alpha: not known");
#else
  unsigned char code[32] = {0x68, 0, 0, 0, 0, 0x80, 0x7d, 0x0c, 0x00, 0x75, 0x05, 0x8b, 0xe5, 0x5d, 0xc2, 0x08, 0x00};
  uintptr_t alpha = 0x7d38f8; memcpy(code + 1, &alpha, 4);
  Check(Known(code, sizeof(code), alpha), "the 2019 handler's shape is known");
  code[15] = 4; Check(!Known(code, sizeof(code), alpha), "a handler of one argument: not known");
  code[15] = 8; Check(!Known(code, sizeof(code), alpha + 1), "no alpha: not known");

  /* 2026-12-24 an older build: the dialogue stands in a message layer with the empty id that [lyprop] does not find */
  {
    unsigned char *exec = (unsigned char *)VirtualAlloc(nullptr, 0x1000, MEM_COMMIT, PAGE_EXECUTE_READWRITE);
    const unsigned char setter[] = {0x55, 0x8b, 0xec, 0x8a, 0x45, 0x08, 0x38, 0x81, 0xc4, 0, 0, 0, 0x74, 0x0a, 0x83, 0x49, 0x34, 0x04, 0x88, 0x81, 0xc4, 0, 0, 0, 0x5d, 0xc2, 0x04, 0};
    memcpy(exec, setter, sizeof(setter));
    memset(exec + 0x100, 0x90, 64); // another method of the same slot number in another class
    uintptr_t table[0x40], other[0x40];
    for (auto &m : table) m = (uintptr_t)exec + 0x100;
    for (auto &m : other) m = (uintptr_t)exec + 0x100;
    table[0x58 / 4] = (uintptr_t)exec;
    struct Object { uintptr_t *table; unsigned char body[0x200]; } line = {table}, name = {table}, strange = {other}, bare = {table};
    // the display part stands behind the first word pair, its matrix 3ch further on
    auto drawn = [](Object &o) -> float & { return *(float *)((char *)&o + 8 + 0x10); };
    auto marks = [](Object &o) -> unsigned & { return *(unsigned *)((char *)&o + 8 + 0x2c); };
    for (Object *o : {&line, &name, &strange}) *(uintptr_t *)((char *)o + 8 + 0x3c) = MatrixClass.Methods();
    drawn(line) = drawn(name) = drawn(strange) = 1;
    MatrixOf = ArtemisLines::MatrixIn;
    unsigned char engine[0x400] = {};
    engine[0x10] = 0x68; memcpy(engine + 0x11, &alpha, 4); engine[0x60] = 0xff; engine[0x61] = 0x56; engine[0x62] = 0x58; // push "alpha" … call [esi+58h]
    engine[0x200] = 0x68; memcpy(engine + 0x201, &alpha, 4); engine[0x240] = 0xff; engine[0x241] = 0x50; engine[0x242] = 0xe8;
    Forget(); on = true; Stream = {}; char key[24];
    Asked = true; Name(key, "", (uintptr_t)&line);
    Check(!key[0], "no method found: the layer is called by the scripts' id");
    Find(engine, sizeof(engine), alpha);
    Check(SlotCount == 1 && Slots[0] == 0x58, "the method the engine hands an alpha to");
    Name(key, "", (uintptr_t)&strange);
    Check(!key[0], "an object whose method is another one is left alone");
    Name(key, "", (uintptr_t)&strange); { Object &o = bare; uintptr_t own[0x40]; memcpy(own, table, sizeof(own)); o.table = own; Name(key, "", (uintptr_t)&o); }
    Check(!key[0], "an object without a display part is left alone");
    auto piece = [&](Object &o, const char *id, const char *answer) { Name(key, id, (uintptr_t)&o); return Piece(key, answer); };
    Frames();
    Check(piece(line, "", "\x81\x40") && piece(line, "", "\x81\x40\x81\x40") && !drawn(line), "Shift-JIS blanks for the bracket and the words: the nameless layer is not drawn");
    Check(marks(line) == 2, "and the engine is told that its alpha changed");
    on = false; Frames();
    Check(drawn(line) == 1, "Alt+H: the sentence is drawn again at once");
    on = true; Frames();
    drawn(line) = .75f; Frames();
    Check(!drawn(line), "the game sets an alpha of its own: hidden again");
    on = false; Frames();
    Check(drawn(line) == .75f, "what the game set in between is what it gets back");
    on = true; Frames();
    Check(!piece(name, "name", nullptr) && drawn(name) == 1 && !drawn(line), "the name in a layer of its own is drawn, the sentence stays hidden");
    drawn(name) = 1; Frames();
    Check(piece(name, "name", Blanks) && !drawn(name) && drawn(line) == .75f, "the line moves to a layer with an id: hidden there");
    Tween("name");
    Check(drawn(name) == 1 && !piece(name, "name", Blanks), "and left to the blanks once the game fades it");
    Check(piece(line, "", Blanks) && !drawn(line), "back in the first layer");
    line.table = other; Frames();
    Check(!Held[0], "the engine put another object there: nothing is written to it");
    SlotCount = 0; Forget();
    VirtualFree(exec, 0, MEM_RELEASE);
  }
#endif
  printf("%d failures\n", failures);
  return failures;
}
