'use strict';
/* 2026-11-19 three test copies side by side: a copy in the background took Alt+T/H/M from the copy in front and bound the wrong
   game. MEGULIT_NO_HOTKEYS=1 (test copies only) registers no global key, never retries and never ends other helpers; unset, the
   bridge registers and retries exactly as before. */
const test=require('node:test');const assert=require('node:assert');const fs=require('fs');const path=require('path');
const cs=fs.readFileSync(path.join(__dirname,'..','native','GalWindowBridge.cs'),'utf8');
test('MEGULIT_NO_HOTKEYS=1 turns off every global hotkey of the bridge, nothing else changes',()=>{
 assert.match(cs,/bool noHotkeys=Environment\.GetEnvironmentVariable\("MEGULIT_NO_HOTKEYS"\)=="1";/);
 /* 2026-11-27 the keys are the player's (native/BridgeHotkeys.cs): every RegisterHotKey of menu / cover / bind is in ApplyGlobal,
    which wants no key at all with noHotkeys; the mouse hook is not installed either */
 const keys=fs.readFileSync(path.join(__dirname,'..','native','BridgeHotkeys.cs'),'utf8');
 assert.match(keys,/uint wm=noHotkeys\|\|paused\?0:Mods\[i\],wk=noHotkeys\|\|paused\?0:Keys\[i\];/);
 assert.strictEqual((keys.match(/RegisterHotKey\(IntPtr\.Zero/g)||[]).length,1,'one register, in ApplyGlobal');
 assert.match(keys,/public static void UpdateMouseHook\(bool noHotkeys\)\{bool want=!noHotkeys&&/);
 assert.match(keys,/public static void UpdateKeyHook\(bool noHotkeys\)\{bool want=!noHotkeys&&/,'2026-12-06 the keyboard hook that keeps a hotkey from the game is off too');
 assert.match(cs,/bool hotkey=!noHotkeys&&BridgeHotkeys\.SlotOk\(0\),coverHotkey=!noHotkeys&&BridgeHotkeys\.SlotOk\(1\),modeHotkey=!noHotkeys&&BridgeHotkeys\.SlotOk\(2\);/);
 assert.match(cs,/if\(!sideBySide&&!noHotkeys&&\(!hotkey\|\|!coverHotkey\|\|!modeHotkey\)\)\{if\(EndForeignBridges\(\)>0\)/,'no ending of other helpers');
 assert.match(cs,/if\(!noHotkeys&&\(!hotkey\|\|!coverHotkey\|\|!modeHotkey\)&&DateTime\.UtcNow>=nextHotkeyTry\)/,'no 2 s retry');
 assert.match(cs,/bool want=!noHotkeys&&BacklogKeyWanted\(/,'2026-11-26 the log key (Alt+L) is off too');
 assert.match(cs,/if\(want&&!noHotkeys&&RegisterHotKey\(IntPtr\.Zero,0x544,/);
 assert.ok(!/RegisterHotKey\(IntPtr\.Zero,0x5[0-9a-f]{2}/.test(cs.replace(/!noHotkeys&&RegisterHotKey/g,'')),'no other global hotkey');
 /* 2026-12-06 (ピオフィオーレの晩鐘: Alt+T sent the game back to its start) the one low-level keyboard hook is BridgeHotkeys': it takes only
    the key of a hotkey that works now, only while the bound game or MeguLit's layer is in front, and passes everything else on */
 for(const f of fs.readdirSync(path.join(__dirname,'..','native')).filter(f=>/\.(cs|cpp|h)$/.test(f)&&f!=='BridgeHotkeys.cs'))assert.ok(!/WH_KEYBOARD_LL|SetWindowsHookExW?\(13/.test(fs.readFileSync(path.join(__dirname,'..','native',f),'utf8')),f+' has no low-level keyboard hook');
 assert.match(keys,/int s=paused\|\|!inFront\?-1:KeySlot\(vk,mods\);\s*if\(s<0\|\|!live\(s\)\)\{state\[vk\]=1;return 0;\}/,'everything but a working hotkey with the game in front passes, and so do its repeats and release');});
