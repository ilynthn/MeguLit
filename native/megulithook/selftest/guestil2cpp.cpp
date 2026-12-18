// SPDX-License-Identifier: GPL-3.0-or-later
// Self-test for ..\GuestIl2cpp.h outside an emulator: a made-up guest image with a metadata string table, Il2CppClass records
// and MethodInfo records in both layouts (metadata up to v27: name at +0x10; v29 and later: name at +0x18). Before the change a
// Unity game that LunaHook's table does not list had no hook at all on yuzu: nothing was read and nothing could be hidden.
// Build and run: run-guestil2cpp.cmd (PASS/FAIL per case, exit code = failures). A tree from before the change has no
// GuestIl2cpp.h: this file does not build there.
#include <cstdio>
#include "../GuestIl2cpp.h"

using namespace MeguLitGuestIl2cpp;
static int failures = 0;
static void Check(bool ok, const char *what)
{
  printf("%s %s\n", ok ? "PASS" : "FAIL", what);
  if (!ok)
    failures++;
}

// A guest image: code at 0x80004000, the metadata string table at 0x2000000000, runtime records on a heap at 0x2100000000.
struct Image
{
  static constexpr uint64_t Code = 0x80004000, Strings = 0x2000000000ull, Heap = 0x2100000000ull;
  std::vector<uint8_t> strings, heap;
  Image() : strings(1, 0), heap(0x40, 0xCC) {}
  uint64_t Str(const char *s)
  {
    uint64_t at = Strings + strings.size();
    strings.insert(strings.end(), s, s + strlen(s) + 1);
    return at;
  }
  uint64_t Put(std::initializer_list<uint64_t> words)
  {
    while (heap.size() % 8)
      heap.push_back(0);
    uint64_t at = Heap + heap.size();
    for (uint64_t w : words)
      heap.insert(heap.end(), (uint8_t *)&w, (uint8_t *)&w + 8);
    return at;
  }
  uint64_t Class(uint64_t name, uint64_t space) { return Put({0x2100000000ull, 0, name, space, 0, 0}); }
  // metadata up to v27: methodPointer, invoker, name, klass
  uint64_t MethodOld(uint64_t code, uint64_t name, uint64_t klass) { return Put({code, Code + 0x10, name, klass, 0, 0}); }
  // metadata v29 on: methodPointer, virtualMethodPointer, invoker, name, klass
  uint64_t MethodNew(uint64_t code, uint64_t name, uint64_t klass) { return Put({code, code, Code + 0x10, name, klass, 0, 0}); }
  Memory View() const
  {
    Memory m;
    m.runs.push_back({Strings, strings.data(), strings.size()});
    m.runs.push_back({Heap, heap.data(), heap.size()});
    return m;
  }
};
static const Setter *Find(const std::vector<Setter> &all, uint64_t method)
{
  for (auto &s : all)
    if (s.method == method)
      return &s;
  return nullptr;
}

int main()
{
  for (int layout = 0; layout < 2; layout++)
  {
    Image g;
    uint64_t getText = g.Str("get_text"), setText = g.Str("set_text"), SetText = g.Str("SetText"), other = g.Str("offset_text");
    uint64_t tmpText = g.Class(g.Str("TMP_Text"), g.Str("TMPro"));
    uint64_t uiText = g.Class(g.Str("Text"), g.Str("UnityEngine.UI"));
    uint64_t input = g.Class(g.Str("InputField"), g.Str("UnityEngine.UI"));
    uint64_t string = g.Class(g.Str("String"), g.Str("System"));
    auto method = [&](uint64_t code, uint64_t name, uint64_t klass)
    { return layout ? g.MethodNew(code, name, klass) : g.MethodOld(code, name, klass); };
    method(Image::Code + 0x1000, getText, tmpText);
    method(Image::Code + 0x1100, setText, tmpText);
    method(Image::Code + 0x1200, SetText, tmpText);
    method(Image::Code + 0x1300, SetText, tmpText); // an overload
    method(Image::Code + 0x2000, setText, uiText);
    method(Image::Code + 0x3000, setText, input);  // an input field is not a text box
    method(Image::Code + 0x4000, other, tmpText);  // a name that only ends like the setter
    method(0x7000000000ull, setText, tmpText);     // a method pointer outside the game's code: not a record
    g.Put({setText, 0x1234, 0x5678});              // the name's address in unrelated data
    uint64_t line = g.Put({string, 0, 5});         // a System.String object
    uint64_t builder = g.Put({input, 0, 5});       // some other object

    auto all = TextSetters(g.View(), Image::Code, Image::Code + 0x1000000);
    const char *tag = layout ? "v29 layout" : "v24-v27 layout";
    printf("-- %s\n", tag);
    Check(all.size() == 4, "exactly the four text setters are found");
    auto a = Find(all, Image::Code + 0x1100);
    Check(a && a->space == "TMPro" && a->klass == "TMP_Text" && a->name == "set_text", "TMPro.TMP_Text.set_text");
    Check(Find(all, Image::Code + 0x1200) && Find(all, Image::Code + 0x1300), "both TMP_Text.SetText overloads");
    auto b = Find(all, Image::Code + 0x2000);
    Check(b && b->space == "UnityEngine.UI" && b->klass == "Text", "UnityEngine.UI.Text.set_text");
    Check(!Find(all, Image::Code + 0x1000) && !Find(all, Image::Code + 0x3000) && !Find(all, Image::Code + 0x4000), "a getter, another class and a look-alike name are left out");
    Check(IsString(g.View(), line) && !IsString(g.View(), builder) && !IsString(g.View(), 0x1000), "the argument is checked to be a System.String");
  }
  for (int layout = 0; layout < 2; layout++)
  {
    // 薄桜鬼異聞 ベレジンスキーの魔女 (Unity 6, metadata v39): the dialogue and the name box go through the game's own
    // App.TMPRuby.SetTextAndExpandRuby; TMP_Text.set_text gets the expanded copy plus every menu string
    Image g;
    uint64_t expand = g.Str("SetTextAndExpandRuby"), setText = g.Str("set_text");
    uint64_t ruby = g.Class(g.Str("TMPRuby"), g.Str("App"));
    uint64_t look = g.Class(g.Str("TMPRuby"), g.Str("Other"));
    uint64_t tmpText = g.Class(g.Str("TMP_Text"), g.Str("TMPro"));
    auto method = [&](uint64_t code, uint64_t name, uint64_t klass)
    { return layout ? g.MethodNew(code, name, klass) : g.MethodOld(code, name, klass); };
    const char *tag = layout ? "v29 layout" : "v24-v27 layout";
    printf("-- named method, %s\n", tag);
    Check(Method(g.View(), Image::Code, Image::Code + 0x1000000, "App", "TMPRuby", "SetTextAndExpandRuby").empty(), "nothing before the runtime made the record");
    method(Image::Code + 0x5000, expand, ruby);
    method(Image::Code + 0x6000, expand, look);   // the same class name in another namespace
    method(Image::Code + 0x7000, setText, ruby);  // another method of the class
    method(Image::Code + 0x8000, setText, tmpText);
    auto named = Method(g.View(), Image::Code, Image::Code + 0x1000000, "App", "TMPRuby", "SetTextAndExpandRuby");
    Check(named.size() == 1 && named[0].method == Image::Code + 0x5000 && named[0].space == "App" && named[0].klass == "TMPRuby" &&
              named[0].name == "SetTextAndExpandRuby",
          "App.TMPRuby.SetTextAndExpandRuby and nothing else");
    auto setters = TextSetters(g.View(), Image::Code, Image::Code + 0x1000000);
    Check(setters.size() == 1 && setters[0].method == Image::Code + 0x8000, "the generic setters stay the TMPro ones");
  }
  {
    // 2026-12-18 (薄桜鬼異聞, measured live): one TextMeshPro component draws the dialogue box (m_HorizontalAlignment Left = 1) and
    // the centred prologue (Center = 2); where that field lies comes from its FieldInfo (name, type, parent, offset, token)
    Image g;
    uint64_t align = g.Str("m_HorizontalAlignment");
    uint64_t tmpText = g.Class(g.Str("TMP_Text"), g.Str("TMPro"));
    uint64_t other = g.Class(g.Str("TMP_Text"), g.Str("Other"));
    printf("-- field\n");
    Check(Field(g.View(), "TMPro", "TMP_Text", "m_HorizontalAlignment") == -1, "no offset before the runtime laid the class out");
    g.Put({align, 0x2100000040ull, other, 0x188, 0}); // the same names in another namespace
    g.Put({align, 0x2100000040ull, tmpText, 0x294, 0x04000123});
    g.Put({align, 0x1234, 0x5678});                   // the name's address in unrelated data
    Check(Field(g.View(), "TMPro", "TMP_Text", "m_HorizontalAlignment") == 0x294, "TMPro.TMP_Text.m_HorizontalAlignment lies at +0x294");
    g.Put({align, 0x2100000040ull, tmpText, 0x2A0, 0});
    Check(Field(g.View(), "TMPro", "TMP_Text", "m_HorizontalAlignment") == -1, "two records that disagree are no answer");
  }
  {
    // a load builds the dialogue box and the name box again (measured on Eden, 2026-12-18): the old ones are destroyed, the new name
    // box is called first, then the new dialogue box
    printf("-- boxes\n");
    std::unordered_map<uint64_t, Box> now;
    auto look = [&](uint64_t c) { return now.count(c) ? now[c] : Box{}; };
    const uint64_t text = 0x1171122000ull, name = 0x11708F4000ull, newText = 0x117B4A0000ull, newName = 0x117F224000ull;
    now[text] = {1200, 250, true};
    now[name] = {500, 80, true};
    Boxes boxes;
    Check(boxes.Stream(name, look) == name && boxes.Stream(text, look) == text, "each text component is a stream of its own");
    boxes.Armed(text, text, now[text]);
    now[text].alive = now[name].alive = false;
    now[newName] = {500, 80, true};
    now[newText] = {1200, 250, true};
    bool took = true;
    Check(boxes.Stream(newName, look, &took) == newName && !took, "the rebuilt name box, called first, stays a stream of its own");
    Check(boxes.Stream(newText, look, &took) == text && took,
          "the rebuilt dialogue box keeps the hidden stream: its first line after the load is hidden like the ones before");
    Check(boxes.Stream(newText, look, &took) == text && !took, "and keeps it for the lines after");
    boxes.Armed(newText, text, now[newText]);
    const uint64_t backlog = 0x1180000000ull;
    now[backlog] = {1200, 250, true};
    Check(boxes.Stream(backlog, look) == backlog, "a box of the same size while the dialogue box still lives is a stream of its own");
    Boxes unknown;
    unknown.Armed(text, text, Box{});
    now[text].alive = false;
    Check(unknown.Stream(newText, look) == newText, "without the fields (no size known) nothing takes over a stream");
  }
  {
    // 2026-12-18: the list is UnityTextSetters.h, the PC Unity hook's own (UnityEngine.cpp). Before, the guest kept a list of its
    // own (TMP_Text, TextMeshPro(UGUI), UI.Text, TextMesh): NGUI's UILabel (no namespace), UI Toolkit's TextElement and GUIText were
    // never hooked on the Switch, while the PC hooked them.
    Image g;
    uint64_t setText = g.Str("set_text"), setValue = g.Str("set_value");
    uint64_t label = g.Class(g.Str("UILabel"), g.Str(""));
    uint64_t element = g.Class(g.Str("TextElement"), g.Str("UnityEngine.UIElements"));
    uint64_t field = g.Class(g.Str("TextField"), g.Str("UnityEngine.UIElements"));
    uint64_t mesh = g.Class(g.Str("TextMesh"), g.Str("UnityEngine"));
    uint64_t gui = g.Class(g.Str("GUIText"), g.Str("UnityEngine"));
    uint64_t own = g.Class(g.Str("Label"), g.Str("")); // a game's own class outside any namespace
    g.MethodNew(Image::Code + 0x100, setText, label);
    g.MethodNew(Image::Code + 0x200, setText, element);
    g.MethodNew(Image::Code + 0x300, setValue, field); // what the player types: never hooked in the guest
    g.MethodNew(Image::Code + 0x400, setText, mesh);
    g.MethodNew(Image::Code + 0x500, setText, gui);
    g.MethodNew(Image::Code + 0x600, setText, own);
    auto all = TextSetters(g.View(), Image::Code, Image::Code + 0x1000000);
    printf("-- the shared list\n");
    auto l = Find(all, Image::Code + 0x100);
    Check(l && l->space.empty() && l->klass == "UILabel" && l->row && l->row->kind == UnityTextSetters::Plain, "NGUI UILabel.set_text, a class without a namespace");
    Check(Find(all, Image::Code + 0x200) && Find(all, Image::Code + 0x400) && Find(all, Image::Code + 0x500), "UIElements.TextElement, TextMesh and GUIText");
    Check(!Find(all, Image::Code + 0x300), "UIElements.TextField.set_value (the player's input) is left out");
    Check(!Find(all, Image::Code + 0x600), "a class of the game's own that is not in the list is left out");
    Check(all.size() == 4, "exactly those four");
    auto names = SetterNames(g.View());
    Check(TextSetters(g.View(), Image::Code, Image::Code + 0x1000000, names).size() == 4, "names found once give the same setters on a later pass");
  }
  {
    printf("-- streams and readouts\n");
    uint64_t box = 0x21000123A0ull;
    Check(StreamOf(box, 0x81000100) == StreamOf(box, 0x81000100), "one component and one caller: one stream");
    Check(StreamOf(box, 0x81000100) != StreamOf(box, 0x81000200), "one component set from two places: two streams");
    Check((StreamOf(box, 0x81000100) & ((1ull << 39) - 1)) == box, "the component stays readable in the stream's low bits");
    Check(StreamOf(box, 0x81000100) != StreamOf(box + 0x80, 0x81000100), "two components: two streams");
    auto readout = [](const char16_t *s) { return Readout(s, std::char_traits<char16_t>::length(s)); };
    Check(readout(u"12") && readout(u"00:31") && readout(u"100%") && readout(u"３／１０"), "counters, clocks and percentages are readouts");
    Check(!readout(u"") && !readout(u"　") && !readout(u"はい") && !readout(u"第3話") && !readout(u"「3つ」"), "a blank, words and numbers inside words are not");
  }
  {
    // not a Unity game: no such names anywhere
    Image g;
    g.Str("drawText");
    g.Put({Image::Code + 0x100, 0, 0});
    Check(TextSetters(g.View(), Image::Code, Image::Code + 0x1000000).empty(), "an image without the names yields nothing");
  }
  printf("%d failure(s)\n", failures);
  return failures;
}
