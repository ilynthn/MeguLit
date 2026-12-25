// SPDX-License-Identifier: GPL-3.0-or-later
// HoldWatch.h: the game is found however late its program can be read, and under a number another process had before. (run-hold.cmd)
#include <stdio.h>
#include "../HoldWatch.h"
using namespace HoldWatch;
static int Failed; static void Check(bool ok, const char *what) { printf("%s %s\n", ok ? "ok  " : "FAIL", what); if (!ok) Failed++; }
int main() {
 const Process shell{8, 4, L"explorer.exe"}, helper{40, 8, L"helper.exe"}, game{44, 40, L"game.exe"}; typedef std::vector<unsigned long> Found; int asked = 0;
 auto read = [&](unsigned long pid) { asked++; return pid == 44 ? Is::Ours : Is::Other; };
 { Watch w; Check(w.look({shell}, read).empty() && w.look({shell, game}, read) == Found{44}, "a new process of the game is found");
   asked = 0; Check(w.look({shell, game}, read).empty() && !asked, "and told once; what is known is not asked again"); }
 { Watch w; w.look({shell}, read); auto busy = [](unsigned long) { return Is::Unread; };
   Check(w.look({shell, game}, busy).empty() && w.look({shell, game}, busy).empty() && w.look({shell, game}, read) == Found{44}, "its program cannot be read at first: asked again until it can"); }
 { Watch w; const Process before{44, 8, L"setup.exe"}; w.look({shell, before}, [](unsigned long) { return Is::Other; });
   Check(w.look({shell, helper, game}, read) == Found{44}, "the number was another program's a moment ago"); }
 { Watch w; w.look({shell, game}, read); w.look({shell}, read); Check(w.look({shell, game}, read) == Found{44}, "the game ended and starts again under the same number"); }
 { Watch w; w.look({shell, game}, read); Check(w.look({}, read).empty() && w.look({shell, game}, read).empty(), "no list this time: nothing is forgotten"); }
 if (Failed) printf("FAIL %d\n", Failed); return Failed ? 1 : 0;
}
