// SPDX-License-Identifier: GPL-3.0-or-later
// script.inc for a KiriKiri 2 engine before 2.25 (MeguLitKrkr32Std.dll only; KrkrText.cpp Script()). 2026-12-22, Fate/stay night
// (engine 2.19.15, TJS 2.3.13): the game's own console log showed the script did not compile there,
//   syntax error, unexpected "*", expecting "," or ")"
// at every function(args*) and f(a*): that TJS has no argument collapse or expansion. It does pass its own arguments on with
// f(...), so each wrapper takes a fixed number of arguments instead (Layer.drawText has eleven) and forwards them with (...)
// where it changes nothing. Every row is {the piece of script.inc, what this build evaluates in its place}; each piece
// stands exactly once in script.inc (validation/krkr-old-engine-script.test.cjs), and the build for 2.25 and later
// evaluates script.inc as it is.
// The game's drawText through the wrapper: trailing arguments the game left out are dropped again, so the counts the wrapper
// looks at (opacity given or not) are the ones the game passed.
{LR"MGLT(global.__megulitDraw=function(args*){)MGLT", LR"MGLT(global.__megulitDraw=function(a0,a1,a2,a3,a4,a5,a6,a7,a8,a9,a10){var args=[a0,a1,a2,a3,a4,a5,a6,a7,a8,a9,a10];while(args.count>0 && args[args.count-1]===void) args.erase(args.count-1);)MGLT"},
// The hidden draw: opacity and shadow are set by then, the arguments after them were void (their defaults) or the game's.
{LR"MGLT(return (old incontextof self)(a*);)MGLT", LR"MGLT(while(a.count<11) a.add(void);return (old incontextof self)(a[0],a[1],a[2],a[3],a[4],a[5],a[6],a[7],a[8],a[9],a[10]);)MGLT"},
{LR"MGLT(return (old incontextof self)(args*);)MGLT", LR"MGLT(return (old incontextof self)(...);)MGLT"},
{LR"MGLT((global.Layer.drawText incontextof T)(d*);)MGLT", LR"MGLT(while(d.count<11) d.add(void);(global.Layer.drawText incontextof T)(d[0],d[1],d[2],d[3],d[4],d[5],d[6],d[7],d[8],d[9],d[10]);)MGLT"},
{LR"MGLT(global.__megulitTrHook=function(args*){)MGLT", LR"MGLT(global.__megulitTrHook=function(){)MGLT"},
{LR"MGLT((global.__megulitTrDone incontextof this)(args*))MGLT", LR"MGLT((global.__megulitTrDone incontextof this)(...))MGLT"},
{LR"MGLT(o.fn=function(args*){try {var a=args.count>0?args[0]:void;)MGLT", LR"MGLT(o.fn=function(a0){try {var a=a0;)MGLT"},
{LR"MGLT((this.old incontextof this.L)(args*))MGLT", LR"MGLT((this.old incontextof this.L)(...))MGLT"},
