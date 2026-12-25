// SPDX-License-Identifier: GPL-3.0-or-later
// Which of the running processes MeguLitLaunch --hold has to look at (Launch.cpp). 2026-12-25 (cloud runs: 2 of some 40 first starts were not
// held, nothing was said, and the first sentence was drawn before the hooks were in): a process was judged once and by its number alone.
//   - a process whose program cannot be read yet (Windows is still making it, a scanner has it) is asked again, not taken for another program;
//   - Windows gives the number of a process that ended to a new one: that is another process, and nobody has judged it.
#pragma once
#include <map>
#include <string>
#include <vector>

namespace HoldWatch {
struct Process { unsigned long pid, parent; std::wstring name; };
enum class Is { Ours, Other, Unread };
class Watch {
 struct Known { unsigned long parent; std::wstring name; bool judged; };
 std::map<unsigned long, Known> all;
public:
 // now: every process there is (none: the list could not be made). read(pid) says what one is. -> ours, each told once
 template <class Read> std::vector<unsigned long> look(const std::vector<Process> &now, Read read) {
  std::vector<unsigned long> ours; if (now.empty()) return ours;
  std::map<unsigned long, Known> next;
  for (const Process &p : now) {
   const auto was = all.find(p.pid); const bool same = was != all.end() && was->second.parent == p.parent && was->second.name == p.name;
   bool judged = same && was->second.judged;
   if (!judged) { const Is is = read(p.pid); judged = is != Is::Unread; if (is == Is::Ours) ours.push_back(p.pid); }
   next[p.pid] = {p.parent, p.name, judged};
  }
  all.swap(next); return ours;
 }
};
} // namespace HoldWatch
