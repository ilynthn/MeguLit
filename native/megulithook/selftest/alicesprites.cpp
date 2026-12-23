// SPDX-License-Identifier: GPL-3.0-or-later
/* The sprite calls of AliceSoft's 2007-2010 library as exports, for alicedraw.cpp section 7. */
#define API extern "C" __declspec(dllexport) int __cdecl
static volatile int Rate[8192], Frames;
API SP_SetTextSprite(int sp, void *) { Rate[sp & 8191] = 255; return 1; }
API SP_SetBlendRate(int sp, int v) { Rate[sp & 8191] = v; return 1; }
API SP_GetBlendRate(int sp) { return Rate[sp & 8191]; }
API SP_Delete(int sp) { Rate[sp & 8191] = 0; return 1; }
API SP_DeleteAll() { for (int i = 0; i < 8192; i++) Rate[i] = 0; return 1; }
API SP_GetPosX(int) { return 100 + Frames * 0; }
API SP_GetPosY(int) { return 560 + Frames * 0; }
API SP_GetWidth(int) { return 28 + Frames * 0; }
API SP_GetHeight(int) { return 30 + Frames * 0; }
API Update() { return ++Frames; }
