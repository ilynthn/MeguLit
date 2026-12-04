// SPDX-License-Identifier: GPL-3.0-or-later
using System.IO;
using BepInEx;

[BepInPlugin("com.megulit.unitytext", "MeguLit Unity Text", "1.0.0")]
public class MeguLitUnityText : BaseUnityPlugin {
 UnityTextCore core;
 void Awake() {
  core = new UnityTextCore(message => Logger.LogInfo(message), message => Logger.LogWarning(message));
  enabled = core.Start(Path.GetDirectoryName(Info.Location));
  if (enabled) StartCoroutine(core.EndOfFrame());
 }
 void LateUpdate() { WheelHold.Tick(); core.LateUpdate(); }
 void OnDestroy() { core.OnDestroy(); WheelHold.Remove(); }
}
