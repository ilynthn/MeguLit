// SPDX-License-Identifier: GPL-3.0-or-later
/* ArtemisBody.h without a game, 32- and 64-bit: the dialogue layer is hidden through a stand-in of the engine's [lyprop] handler that
   reads the tag's attributes with the real std::map, on the thread that owns the window. Run: run-artemisbody.cmd; exit code = failures. */
#include <windows.h>
#include <cstdint>
#include <cstdio>
#include <map>
#include <string>
struct ThreadParam { DWORD processId; uint64_t addr, ctx, ctx2; };
static bool on = true; // MeguLit hides this stream
#define ARTEMISBODY_ACTIVE(tp) (on && (tp).addr == 7)
#include "../ArtemisBody.h"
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
int main()
{
  using namespace ArtemisBody;
  Window = CreateWindowExW(0, L"STATIC", L"", 0, 0, 0, 1, 1, HWND_MESSAGE, nullptr, nullptr, nullptr);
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
    struct Object { uintptr_t *table; unsigned char body[0x200]; } line = {table}, name = {table}, strange = {other};
    auto drawn = [](Object &o) -> unsigned char & { return ((unsigned char *)&o)[0xc4]; };
    drawn(line) = drawn(name) = drawn(strange) = 255;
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
    auto piece = [&](Object &o, const char *id, const char *answer) { Name(key, id, (uintptr_t)&o); return Piece(key, answer); };
    Frames();
    Check(piece(line, "", "\x81\x40") && piece(line, "", "\x81\x40\x81\x40") && !drawn(line), "Shift-JIS blanks for the bracket and the words: the nameless layer is not drawn");
    on = false; Frames();
    Check(drawn(line) == 255, "Alt+H: the sentence is drawn again at once");
    on = true; Frames();
    drawn(line) = 200; Frames();
    Check(!drawn(line), "the game sets an alpha of its own: hidden again");
    on = false; Frames();
    Check(drawn(line) == 200, "what the game set in between is what it gets back");
    on = true; Frames();
    Check(!piece(name, "name", nullptr) && drawn(name) == 255 && !drawn(line), "the name in a layer of its own is drawn, the sentence stays hidden");
    drawn(name) = 255; Frames();
    Check(piece(name, "name", Blanks) && !drawn(name) && drawn(line) == 200, "the line moves to a layer with an id: hidden there");
    Tween("name");
    Check(drawn(name) == 255 && !piece(name, "name", Blanks), "and left to the blanks once the game fades it");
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
