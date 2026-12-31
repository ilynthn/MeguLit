// SPDX-License-Identifier: GPL-3.0-or-later
/* validation/vocal-sep-memory.test.cjs: compiled with the reader bridge's sources; asks it for the free memory as core/gal-native.cjs does. */
using System;using System.Collections.Generic;using System.Reflection;
static class BridgeMemory{
 static int Main(){
  const BindingFlags All=BindingFlags.Static|BindingFlags.Public|BindingFlags.NonPublic;
  typeof(GalWindowBridge).GetMethod("Command",All).Invoke(null,new object[]{new Dictionary<string,object>{{"type","memory"}}});
  typeof(GalWindowBridge).GetMethod("DrainOutput",All).Invoke(null,null);
  return 0;
 }
}
