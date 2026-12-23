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
#endif
  printf("%d failures\n", failures);
  return failures;
}
