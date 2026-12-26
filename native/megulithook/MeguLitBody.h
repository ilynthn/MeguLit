// SPDX-License-Identifier: GPL-3.0-or-later
// LunaHook's Malie and NeXAS engines as they are, plus the message window's hook when this build has the text layout it knows
// (MalieBody.h, NexasBody.h). The upstream streams stay for the games calibrated on them.
#pragma once
#include "MalieBody.h"
#include "MinHook.h"
#define DIRECT_MOUSE_HOOK // the selftests take the decision only
#include "NexasBody.h"
class MeguLitMalie : public Malie {
public:
  MeguLitMalie() { enginename = "Malie"; }
  bool attach_function() { const bool body = MalieBody::Attach(processStartAddress); return Malie::attach_function() || body; }
};
class MeguLitNeXAS : public NeXAS {
public:
  MeguLitNeXAS() { enginename = "NeXAS"; }
  bool attach_function() { const bool body = NexasBody::Attach(processStartAddress); return NeXAS::attach_function() || body; }
};
