// SPDX-License-Identifier: GPL-3.0-or-later
// Code bytes of the N2System typewriter routines (N2TextSig.h) of one build: the start of each routine the signature
// matches, and of the routine that calls the typewriter only the instructions the signature reads (its click wait
// compare, its page break compares before the page clear calls, its first call of the typewriter). The self-test lays
// those pieces into one window and fills the rest with nops.
#pragma once
struct N2TextWindow { unsigned va; const char *hex; };
struct N2TextBuild { const char *name; unsigned base, reveal, draw, dirty, clear, destroy; N2TextWindow windows[6]; N2TextWindow caller[5]; };
static const N2TextBuild N2TextBuilds[] = {
 {"muramasa-1.0", 0x400000, 0x87510, 0x15da0, 0x8a8e0, 0x87fd0, 0x87400,
  {{0x415da0, "8b44240483ec5480781800750633c083c454c38b482c85c975"},
   {0x4845b7, "39acb32c4106007505396b3c7c208bfbe8043a0000"},
   {0x487400, "568b742408833e00750433c05ec353558b2d60904f005733dbbf340107008bff8b068b8c037c410000"},
   {0x487510, "558b6c2408568bb5041200008b462c8bc86bc95483bc862cc1050000578dbc312c4100007d06837e4c007c108b96342107005255e8b703000083c4088b4e2c8b948e2c8106008b47508b480c53528b5028518b8e34210700528b501051e89ee3fdff83c410837e2400752a8b47508b48288b590c8b49088b950012000053518b4a108b520c03481003500ce84032000083c408eb0b8b8d00120000e830330000"},
   {0x487fd0, "8b8734210700568b700803f603f60faf700c8b40285650e8d4f5fdff8b873821070083c40885c0740d8b48285651e8bdf5"},
   {0x48a8e0, "83ec1885c90f84460200008b41208b5004538b18558b68088b400c03c2895424148b51248b4924560fb7b18000000057668bba80000000668b9288000000c1fb"}},
  {{0x483b12, "837c8b6003"},
   {0x483f89, "39bc832c4106007505397b3c7c298bfbe832400000"},
   {0x4841f9, "39b48b2c410600750539733c7c298bfbe8c23d0000"},
   {0x484472, "39ac832c4106007505396b3c7c208bfbe8493b0000"},
   {0x4844a1, "e86a300000"}}},
};
