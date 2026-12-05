// SPDX-License-Identifier: GPL-3.0-or-later
using UnityEngine;

public sealed class UnityTextBootstrap : MonoBehaviour {
 static UnityTextBootstrap current;
 UnityTextCore core;

 // Unity lifecycle entry point. The caller must be on the Unity main thread.
 public static void Init(string dir) {
  if (current != null) return;
  var host = new GameObject("MeguLit Unity Text");
  DontDestroyOnLoad(host);
  current = host.AddComponent<UnityTextBootstrap>();
  current.core = new UnityTextCore(message => Debug.Log(message), message => Debug.LogWarning(message));
  current.enabled = current.core.Start(dir);
  if (current.enabled) current.StartCoroutine(current.core.EndOfFrame());
 }
 void LateUpdate() { WheelHold.Tick(); core.LateUpdate(); }
 void OnDestroy() { core.OnDestroy(); WheelHold.Remove(); current = null; }
}
