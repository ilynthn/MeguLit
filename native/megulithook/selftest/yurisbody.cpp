// SPDX-License-Identifier: GPL-3.0-or-later
/* YU-RIS message positions (YurisBody.h) on the bytes of four builds (euphoria, euphoria HD 1.474, 女装山脈, OZMAFIA!!;
   selftest/yurisbody-snippets.h, the same bytes as validation/fixtures/engine-sigs/yuris-layer.json):
   1. the two fields of the layer object CG writes its X / Y to, as the JavaScript matcher found them; a build whose read of
      the present value is gone, or doubled, gives nothing.
   2. the control file's table line, and the record a run of characters becomes.
   Exit code = failures. */
#include "../YurisBody.h"
#include "yurisbody-snippets.h"
#include <vector>
static int Failures = 0;
static void Check(bool ok, const std::string &what) { printf("%s %s\n", ok ? "PASS" : "FAIL", what.c_str()); if (!ok) Failures++; }
static std::vector<unsigned char> Bytes(const char *hex) {
  std::vector<unsigned char> v; for (size_t i = 0; hex[i] && hex[i + 1]; i += 2) { unsigned b; sscanf_s(hex + i, "%2x", &b); v.push_back((unsigned char)b); }
  return v;
}
static std::vector<unsigned char> Control(const wchar_t *text) {
  std::vector<unsigned char> v; for (const wchar_t *p = text; *p; p++) { v.push_back((unsigned char)(*p & 0xff)); v.push_back((unsigned char)(*p >> 8)); }
  return v;
}
int main() {
  for (const auto &s : YurisLayerSnippets) {
    auto b = Bytes(s.hex); YurisBody::Config c; c.on = true; c.x = s.x; c.y = s.y;
    int x = 0, y = 0;
    Check(YurisBody::Fields(b.data(), b.size(), s.types, c, &x, &y) && x == s.fieldX && y == s.fieldY, std::string(s.name) + ": the layer's X / Y fields");
    Check(YurisBody::FieldOf(b.data(), b.size(), s.types, 9) == -1, std::string(s.name) + ": an argument CG never reads this way has no field");
    auto twice = b; twice.insert(twice.end(), b.begin(), b.end());
    Check(!YurisBody::Fields(twice.data(), twice.size(), s.types, c, &x, &y), std::string(s.name) + ": two reads of the same argument, no match");
    auto gone = b; for (size_t i = 0; i + 9 <= gone.size(); i++) if (gone[i] == 0x0f && gone[i + 1] == 0xb6 && gone[i + 2] == 0x05 && gone[i + 7] == 0x85) gone[i + 8] = 0xc9; // test ecx, ecx
    Check(!YurisBody::Fields(gone.data(), gone.size(), s.types, c, &x, &y), std::string(s.name) + ": another test after the type read, no match");
    YurisBody::Config swapped = c; swapped.x = s.y; swapped.y = s.x;
    Check(!YurisBody::Fields(b.data(), b.size(), s.types, swapped, &x, &y), std::string(s.name) + ": Y before X is not a layer's pair");
  }
  auto file = Control(L"\xfeff#cfg roles=0 embed=0 zh=1 yurisMessage=1 yurisBody=1\r\n#table yuris cg=1 cgX=3 cgY=4 canvas=800,600\r\n");
  YurisBody::Config c = YurisBody::FromControl(file.data(), file.size());
  Check(c.on && c.cg == 1 && c.x == 3 && c.y == 4 && c.w == 800 && c.h == 600, "the table line names CG, its X / Y arguments and the canvas");
  auto mixed = Control(L"\xfeff#cfg roles=0\r\n#table yuris nameCg=1 nameFile=20 canvas=1024,768 cg=1 cgY=4 cgX=3\r\n");
  c = YurisBody::FromControl(mixed.data(), mixed.size());
  Check(c.on && c.x == 3 && c.y == 4 && c.w == 1024 && c.h == 768, "the keys of other roles on the same line are left alone, any order");
  const wchar_t *bad[] = {L"\xfeff#cfg roles=0\r\n#table yuris cg=1 cgX=3 canvas=800,600\r\n", L"\xfeff#cfg roles=0\r\n#table yuris cg=1 cgX=3 cgY=3 canvas=800,600\r\n",
                          L"\xfeff#cfg roles=0\r\n#table yuris cg=999 cgX=3 cgY=4 canvas=800,600\r\n", L"\xfeff#cfg roles=0\r\n#table yuris cg=1 cgX=3 cgY=4 canvas=80,60\r\n",
                          L"\xfeff#cfg roles=0\r\n#table mages cg=1 cgX=3 cgY=4 canvas=800,600\r\n", L"\xfeff#cfg roles=0 cg=1 cgX=3 cgY=4 canvas=800,600\r\n"};
  for (auto text : bad) { auto raw = Control(text); Check(!YurisBody::FromControl(raw.data(), raw.size()).on, "a table without every key, with a wrong value or of another engine gives nothing"); }

  YurisBody::Config table; table.on = true; table.w = 800; table.h = 600;
  YurisBody::Page page; page.Begin();
  Check(page.Line(table).empty(), "no characters, no record");
  page.Add(0x1a2b3c, 20, 21, 62, 484, "\xe3\x83\x89"); page.Add(0x1a2b3c, 20, 21, 83, 484, "\xe3\x82\xa2");
  Check(page.Line(table) == "ToMe_DRAWRUN engine=yuris body=1 at=0 layer=1a2b3c size=20,21 canvas=800,600 pen=62,484;83,484 text=\xe3\x83\x89\xe3\x82\xa2", "a run's record: serial, index, layer, font cell, canvas, one pen a character");
  Check(page.Fits(0x1a2b3c, 20, 21) && !page.Fits(0x1a2b3c, 12, 13) && !page.Fits(0x999999, 20, 21), "another font or another layer starts a new record");
  page.Drop(); page.Add(0x1a2b3c, 20, 21, 104, 484, "\xe4\xb8\x8a");
  Check(page.Line(table).find(" body=1 at=2 ") != std::string::npos, "the next record of the message continues the count");
  for (int i = 0; i < 15; i++) page.Add(0x1a2b3c, 20, 21, 125 + 21 * i, 484, "\xe3\x80\x82");
  Check(!page.Fits(0x1a2b3c, 20, 21) && page.Line(table).size() < 490, "a full record stays under the message size");
  page.Begin();
  Check(page.serial == 2 && page.count == 0 && page.Line(table).empty(), "a new message starts its own serial at character 0");
  printf("%d failure(s)\n", Failures);
  return Failures;
}
