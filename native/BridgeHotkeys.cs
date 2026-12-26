// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Threading;
using System.Web.Script.Serialization;

/* 2026-11-27 (owner: 支持Alt+T alt+H L之类的热键可以自定义设置 也可以绑定在鼠标上). The keys of GalWindowBridge are the player's:
   core/hotkeys.cjs passes them in MEGULIT_HOTKEYS at start and as {type:'hotkeys'} after every change (no restart).
   Slots: 0 menu (Alt+T, hotkey id 0x541), 1 cover (Alt+H, 0x542), 2 bind (Alt+M, 0x543), 3 log (Alt+L, 0x544).
   Keyboard: menu / cover / bind are RegisterHotKey keys held all the time, as before; the log key stays with
   GalWindowBridge.BacklogHotkeyTick (held only while the bound game is in front). Mouse (side buttons X1 / X2, the middle
   button with a modifier): a low-level mouse hook on its own thread, installed only while some action is on a mouse button;
   it takes the button only while the bound game (or MeguLit's own layer) is in front and passes it on untouched otherwise,
   so other programs keep their mouse buttons. While the 热键 panel records a key everything is let go (Pause). */
public static class BridgeHotkeys {
    public const int Menu=0,Cover=1,Bind=2,Log=3,Follow=4;
    public static readonly int[] Ids={0x541,0x542,0x543,0x544,0x545};
    static readonly string[] Names={"menu","cover","bind","log","follow"};
    public static readonly uint[] Mods=new uint[5],Keys=new uint[5],Mouse=new uint[5];
    static readonly uint[] HeldMods=new uint[3],HeldKeys=new uint[3];
    static readonly bool[] Ok={true,true,true};
    [DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr h,int id,uint modifiers,uint key);
    [DllImport("user32.dll")] static extern bool UnregisterHotKey(IntPtr h,int id);
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
    static BridgeHotkeys(){Defaults();}
    public static void Defaults(){Set(Menu,1,0x54,0);Set(Cover,1,0x48,0);Set(Bind,1,0x4D,0);Set(Log,1,0x4C,0);Set(Follow,1,0x42,0);}
    static void Set(int i,uint mods,uint key,uint mouse){Mods[i]=mods;Keys[i]=key;Mouse[i]=mouse;}
    /* a keyboard key: Alt (1), Ctrl (2) or Win (8), maybe Shift (4), plus one key that is not itself a modifier */
    internal static bool KeyValid(uint mods,uint key){return key>=0x08&&key<=0xFE&&key!=0x10&&key!=0x11&&key!=0x12&&key!=0x5B&&key!=0x5C&&key!=0xA0&&key!=0xA1&&key!=0xA2&&key!=0xA3&&key!=0xA4&&key!=0xA5&&(mods&~15u)==0&&(mods&11u)!=0;}
    /* a mouse button: 2 X1 / 3 X2 alone or with modifiers; 1 the middle button only with a modifier */
    internal static bool MouseValid(uint mods,uint mouse){if((mods&~15u)!=0)return false;return mouse==2||mouse==3||mouse==1&&mods!=0;}
    static uint Num(Dictionary<string,object> d,string k){object v;if(d==null||!d.TryGetValue(k,out v)||v==null)return 0;try{double x=Convert.ToDouble(v);return x<0||x>255?0u:(uint)x;}catch{return 0;}}
    /* {menuMods,menuKey,menuMouse,...} (web/hotkeys.js nativeSpec); an action left out keeps its key, a broken one is off */
    public static void Configure(Dictionary<string,object> d){
        for(int i=0;i<Names.Length;i++){string n=Names[i];if(d==null||!d.ContainsKey(n+"Mods"))continue;uint m=Num(d,n+"Mods"),k=Num(d,n+"Key"),mo=Num(d,n+"Mouse");
            if(mo!=0){if(MouseValid(m,mo))Set(i,m,0,mo);else Set(i,0,0,0);}
            else if(k!=0&&KeyValid(m,k))Set(i,m,k,0);else Set(i,0,0,0);}
    }
    public static void ConfigureFromEnvironment(){string s=Environment.GetEnvironmentVariable("MEGULIT_HOTKEYS");if(String.IsNullOrEmpty(s))return;try{Configure(new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(s));}catch{}}
    /* the 热键 panel is recording: every key and button is let go so the one pressed reaches the page; ends by itself after 30 s */
    static DateTime PausedUntil=DateTime.MinValue;static bool LastPaused;
    public static void Pause(bool on){PausedUntil=on?DateTime.UtcNow.AddSeconds(30):DateTime.MinValue;}
    public static bool Paused{get{return DateTime.UtcNow<PausedUntil;}}
    /* true once each time the pause starts or ends (the bridge then applies the keys again) */
    public static bool PauseChanged(){bool p=Paused;if(p==LastPaused)return false;LastPaused=p;return true;}
    /* slot 0..2 has what it wants (its key held, or no keyboard key wanted) */
    public static bool SlotOk(int i){return Ok[i];}
    public static bool SlotHeld(int i){return i>=0&&i<3&&HeldKeys[i]!=0;}
    public static bool AllOk{get{return Ok[0]&&Ok[1]&&Ok[2];}}
    /* 2026-12-06 (owner's PC: Alt+R did nothing, the NVIDIA overlay holds it): the actions whose key another program holds, by name
       (web/hotkeys.js ACTIONS): menu / cover / bind that RegisterHotKey could not take, and the log / follow keys whose last try
       failed (logTaken / followTaken from GalWindowBridge). The hotkeys panel says so on their rows. */
    internal static string[] Taken(bool noHotkeys,bool logTaken,bool followTaken){var list=new List<string>();if(noHotkeys)return list.ToArray();
        for(int i=0;i<3;i++)if(!Ok[i])list.Add(Names[i]);if(logTaken)list.Add(Names[Log]);if(followTaken)list.Add(Names[Follow]);return list.ToArray();}
    /* (un)registers menu / cover / bind to match the wanted keys; true when anything changed. Called on the bridge's main thread,
       which owns the WM_HOTKEY messages */
    public static bool ApplyGlobal(bool noHotkeys){
        bool changed=false,paused=Paused;
        for(int i=0;i<3;i++){
            uint wm=noHotkeys||paused?0:Mods[i],wk=noHotkeys||paused?0:Keys[i];
            if(HeldKeys[i]!=0&&(HeldKeys[i]!=wk||HeldMods[i]!=wm)){UnregisterHotKey(IntPtr.Zero,Ids[i]);HeldKeys[i]=0;HeldMods[i]=0;changed=true;}
            if(wk!=0&&HeldKeys[i]==0&&RegisterHotKey(IntPtr.Zero,Ids[i],wm|0x4000,wk)){HeldKeys[i]=wk;HeldMods[i]=wm;changed=true;}
            bool ok=wk==0||HeldKeys[i]!=0;if(ok!=Ok[i]){Ok[i]=ok;changed=true;}
        }
        return changed;
    }
    public static void ReleaseAll(){for(int i=0;i<3;i++)if(HeldKeys[i]!=0){UnregisterHotKey(IntPtr.Zero,Ids[i]);HeldKeys[i]=0;HeldMods[i]=0;}StopMouseHook();StopKeyHook();}
    /* the slot whose keyboard key works right now: menu / cover / bind while RegisterHotKey holds them; the bridge adds the log key
       and the follow key (held by GalWindowBridge only while the bound game is in front) */
    public static Func<int,bool> KeyLive=delegate(int i){return i<3&&HeldKeys[i]!=0;};
    /* the log key for BacklogHotkeyTick: its keyboard key, or none */
    public static uint LogMods{get{return Keys[Log]!=0?Mods[Log]:0;}}
    public static uint LogKey{get{return Keys[Log];}}
    /* 2026-12-06 (QQ: 「搞个快捷键恢复跟随原位置」) the follow key (回到原文位置, Alt+B by default) is held like the log key: only while the
       bound game is in front (GalWindowBridge.FollowHotkeyTick) */
    public static uint FollowMods{get{return Keys[Follow]!=0?Mods[Follow]:0;}}
    public static uint FollowKey{get{return Keys[Follow];}}

    /* ---- mouse ---- */
    delegate IntPtr LowLevelProc(int code,IntPtr wParam,IntPtr lParam);
    [DllImport("user32.dll",SetLastError=true)] static extern IntPtr SetWindowsHookEx(int id,LowLevelProc proc,IntPtr module,uint thread);
    [DllImport("user32.dll")] static extern bool UnhookWindowsHookEx(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr h,int code,IntPtr w,IntPtr l);
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] static extern IntPtr GetModuleHandle(string name);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    [DllImport("user32.dll")] static extern int GetMessage(out HookMsg m,IntPtr h,uint min,uint max);
    [DllImport("user32.dll")] static extern bool PostThreadMessage(uint thread,uint msg,UIntPtr w,IntPtr l);
    [StructLayout(LayoutKind.Sequential)] struct HookMsg{public IntPtr hwnd;public uint message;public UIntPtr wParam;public IntPtr lParam;public uint time;public int x,y;}
    [StructLayout(LayoutKind.Sequential)] struct MouseInfo{public int X,Y;public uint mouseData,flags,time;public UIntPtr extra;}
    /* slots whose key or mouse button fired and when it went down (the hook's time, GetTickCount as Msg.time), read by the bridge's main loop */
    public struct Press{public int Slot;public uint Time;}
    public static readonly ConcurrentQueue<Press> Fired=new ConcurrentQueue<Press>();
    /* set by the bridge: the bound game (or MeguLit's own layer) is the window in front */
    public static Func<bool> InFront=delegate{return false;};
    static readonly LowLevelProc Proc=HookProc;
    static IntPtr Hook=IntPtr.Zero;static Thread HookThread;static uint HookThreadId;
    static readonly bool[] Swallowed=new bool[4];
    public static bool MouseHookActive{get{return HookThread!=null;}}
    /* Alt 1, Ctrl 2, Shift 4, Win 8 as held right now */
    static uint ModsNow(){uint m=0;if(GetAsyncKeyState(0x12)<0)m|=1;if(GetAsyncKeyState(0x11)<0)m|=2;if(GetAsyncKeyState(0x10)<0)m|=4;if(GetAsyncKeyState(0x5B)<0||GetAsyncKeyState(0x5C)<0)m|=8;return m;}
    /* the slot a button (1 middle, 2 X1, 3 X2) with these modifiers belongs to, or -1 */
    internal static int MouseSlot(uint button,uint mods){for(int i=0;i<Mouse.Length;i++)if(Mouse[i]!=0&&Mouse[i]==button&&Mods[i]==mods)return i;return -1;}
    /* the button a low-level mouse message is about (0 for anything else) and whether it went down */
    internal static uint MouseButton(uint message,uint mouseData,out bool down){
        down=message==0x207||message==0x20B;
        if(message==0x207||message==0x208)return 1;
        if(message==0x20B||message==0x20C){uint x=(mouseData>>16)&0xFFFF;return x==1?2u:x==2?3u:0u;}
        return 0;
    }
    static IntPtr HookProc(int code,IntPtr w,IntPtr l){
        try{
            if(code>=0){
                uint message=(uint)w.ToInt64();
                if(message==0x207||message==0x208||message==0x20B||message==0x20C){
                    var info=(MouseInfo)Marshal.PtrToStructure(l,typeof(MouseInfo));bool down;uint button=MouseButton(message,info.mouseData,out down);
                    if(button!=0){
                        /* the release of a press MeguLit took is taken too, wherever the pointer is now */
                        if(!down&&Swallowed[button]){Swallowed[button]=false;return (IntPtr)1;}
                        if(down&&!Paused){int slot=MouseSlot(button,ModsNow());if(slot>=0&&InFront()){Swallowed[button]=true;Fired.Enqueue(new Press{Slot=slot,Time=info.time});MaskAltRelease();return (IntPtr)1;}}
                    }
                }
            }
        }catch{}
        return CallNextHookEx(Hook,code,w,l);
    }
    /* A key or button taken while Alt is down leaves the window in front a lone Alt press, and its release opens that window's menu:
       a game then sits in its modal menu loop and paints nothing until the next key. An unassigned key (VK 0xE8, AutoHotkey's menu
       mask key) while Alt is still down makes the release ordinary.
       2026-12-25 (cloud runs: Alt+H, and the game's own line did not come back until Alt+H was pressed again): the hooks do this
       themselves. The bridge's main loop did it when it got to the press, and on a busy machine Alt was up by then. */
    [DllImport("user32.dll")] static extern void keybd_event(byte vk,byte scan,uint flags,UIntPtr extra);
    public static void MaskAltRelease(){if((GetAsyncKeyState(0x12)&0x8000)==0)return;keybd_event(0xE8,0,0,UIntPtr.Zero);keybd_event(0xE8,0,2,UIntPtr.Zero);}
    /* the hook runs only while some action is on a mouse button */
    public static void UpdateMouseHook(bool noHotkeys){bool want=!noHotkeys&&(Mouse[0]|Mouse[1]|Mouse[2]|Mouse[3]|Mouse[4])!=0;if(want&&HookThread==null)StartMouseHook();else if(!want&&HookThread!=null)StopMouseHook();}
    static void StartMouseHook(){
        var ready=new ManualResetEvent(false);
        var thread=new Thread(delegate(){
            HookThreadId=GetCurrentThreadId();
            Hook=SetWindowsHookEx(14,Proc,GetModuleHandle(null),0);
            ready.Set();
            HookMsg m;while(Hook!=IntPtr.Zero&&GetMessage(out m,IntPtr.Zero,0,0)>0){}
            if(Hook!=IntPtr.Zero)UnhookWindowsHookEx(Hook);Hook=IntPtr.Zero;
        });
        thread.IsBackground=true;thread.Name="MeguLit mouse keys";HookThread=thread;thread.Start();ready.WaitOne(2000);
    }
    static void StopMouseHook(){if(HookThread==null)return;if(HookThreadId!=0)PostThreadMessage(HookThreadId,0x12,UIntPtr.Zero,IntPtr.Zero);HookThread=null;HookThreadId=0;for(int i=0;i<Swallowed.Length;i++)Swallowed[i]=false;}

    /* ---- keyboard ----
       2026-12-06 (QQ, ピオフィオーレの晩鐘 -Ricordo-（晚钟物语）: 「剧情中途按 alt+t 会退回游戏主页，字幕卡死在那」). RegisterHotKey turns Alt+T into
       WM_HOTKEY, but the T still goes down in the system's key state: a game that polls the keyboard (GetAsyncKeyState / DirectInput,
       Artemis) reads a T press, and in this game T goes back to the start. While the bound game (or MeguLit's own layer) is in front,
       a low-level keyboard hook takes the key of a working hotkey before the system records it, and the action fires from here (the
       bridge's main loop, the same as a mouse key). Elsewhere the hook lets everything through and RegisterHotKey works as before. */
    [StructLayout(LayoutKind.Sequential)] struct KeyInfo{public uint vkCode,scanCode,flags,time;public UIntPtr extra;}
    static readonly LowLevelProc KeyProcRef=KeyProc;
    static IntPtr KeyHook=IntPtr.Zero;static Thread KeyThread;static uint KeyThreadId;
    /* per key: 0 up, 1 its press went on to the game (its repeats and release go on too), 2 MeguLit took its press */
    static readonly byte[] KeyState=new byte[256];
    public static bool KeyHookActive{get{return KeyThread!=null;}}
    /* the slot a keyboard key with exactly these modifiers belongs to, or -1 */
    internal static int KeySlot(uint vk,uint mods){for(int i=0;i<Keys.Length;i++)if(Keys[i]!=0&&Keys[i]==vk&&Mods[i]==mods)return i;return -1;}
    /* what the hook does with one key message: 0 pass it on, 1 take it, 2 take it and fire slot (out) */
    internal static int KeyDecision(uint message,uint vk,uint mods,byte[] state,Func<int,bool> live,bool inFront,bool paused,out int slot){
        slot=-1;if(vk>255)return 0;
        bool down=message==0x100||message==0x104,up=message==0x101||message==0x105;
        if(up){bool taken=state[vk]==2;state[vk]=0;return taken?1:0;}
        if(!down)return 0;
        if(state[vk]==2)return 1; /* auto-repeat of a key MeguLit took */
        /* a press that went on to the game keeps going: Alt pressed while T repeats does not take T's release away (T would stay down) */
        if(state[vk]==1)return 0;
        int s=paused||!inFront?-1:KeySlot(vk,mods);
        if(s<0||!live(s)){state[vk]=1;return 0;}
        state[vk]=2;slot=s;return 2;
    }
    static IntPtr KeyProc(int code,IntPtr w,IntPtr l){
        try{
            if(code>=0){
                var info=(KeyInfo)Marshal.PtrToStructure(l,typeof(KeyInfo));int slot;
                int d=KeyDecision((uint)w.ToInt64(),info.vkCode,ModsNow(),KeyState,KeyLive,InFront(),Paused,out slot);
                if(d==2){Fired.Enqueue(new Press{Slot=slot,Time=info.time});MaskAltRelease();}
                if(d!=0)return (IntPtr)1;
                if(TypeIntoReader((uint)w.ToInt64(),info.vkCode,info.scanCode))return (IntPtr)1;
            }
        }catch{}
        return CallNextHookEx(KeyHook,code,w,l);
    }
    /* ---- typing into MeguLit while the game keeps the keyboard ----
       2026-12-11 (QQ, 1.4.38: Alt+T 的「自定义翻译提示词（本作品）」又改不了了). Over a full-screen game the reading layer never takes the
       foreground (GalWindowBridge.OverlayMayActivate, P0 2026-11-13: ファタモルガーナの館 and other games that change the display
       mode minimise themselves the moment they lose it). A click put the caret in the prompt box, but every key went on to the game:
       nothing could be typed or pasted into the box, nor into any other field of the layer (API key, model, address). While the page
       has the caret in one of its fields and the bound game is in front (Typing, set by the bridge each tick), the hook takes the
       keys instead and they are typed into the page (Typed, emitted by the bridge, then Input.dispatchKeyEvent in desktop/src/
       reader_pointer.rs), the way clicks on the layer reach it. Alt and Win (Alt+Tab, Alt+T, the Start menu) stay with the system and
       MeguLit's hotkeys. A key whose press was typed into the page also gives its release to the page. */
    public static volatile bool Typing;
    /* 2026-12-25 (live, a word card open and Esc pressed: the game took the key too and asked whether to end). While something of MeguLit's
       that Esc closes is open over the game in front, Esc goes to the page alone; every other key stays the game's. Set by the bridge each tick */
    public static volatile bool Closing;
    public static void SetClosing(bool on){if(on==Closing)return;Closing=on;UpdateKeyHook(NoHotkeysNow);}
    public static readonly ConcurrentQueue<object> Typed=new ConcurrentQueue<object>();
    static readonly bool[] TypedDown=new bool[256];
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window,out uint process);
    [DllImport("user32.dll")] static extern IntPtr GetKeyboardLayout(uint thread);
    [DllImport("user32.dll")] static extern short GetKeyState(int key);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int ToUnicodeEx(uint vk,uint scan,byte[] state,System.Text.StringBuilder text,int size,uint flags,IntPtr layout);
    /* the keys a page field gets while typing: not Alt, Win, the Apps key, Print Screen, the browser / media / volume keys */
    internal static bool TypedKey(uint vk,bool altOrWin){return !altOrWin&&vk>=0x08&&vk<=0xFE&&vk!=0x12&&vk!=0xA4&&vk!=0xA5&&vk!=0x5B&&vk!=0x5C&&vk!=0x5D&&vk!=0x2C&&!(vk>=0xA6&&vk<=0xB7);}
    static bool HeldHere(int vk,int left,int right){return TypedDown[left]||TypedDown[right]||TypedDown[vk]||GetAsyncKeyState(vk)<0;}
    static bool TypeIntoReader(uint message,uint vk,uint scan){
        if(vk>255)return false;
        bool down=message==0x100||message==0x104,up=message==0x101||message==0x105;
        if(up){if(!TypedDown[vk])return false;TypedDown[vk]=false;Typed.Enqueue(KeyEvent(false,vk,"",TypedModifiers(),false));return true;}
        if(!down)return false;
        bool altOrWin=GetAsyncKeyState(0x12)<0||GetAsyncKeyState(0x5B)<0||GetAsyncKeyState(0x5C)<0;
        if(!(Typing&&TypedKey(vk,altOrWin)||Closing&&vk==0x1B&&!altOrWin&&GetAsyncKeyState(0x11)>=0))return false;
        bool repeat=TypedDown[vk];TypedDown[vk]=true;int mods=TypedModifiers();
        Typed.Enqueue(KeyEvent(true,vk,(mods&2)!=0?"":KeyText(vk,scan,(mods&8)!=0),mods,repeat));return true;
    }
    /* the modifiers as the page sees them (CDP: Ctrl 2, Shift 8): the hook takes their presses too, so the system key state misses them */
    static int TypedModifiers(){return (HeldHere(0x11,0xA2,0xA3)?2:0)|(HeldHere(0x10,0xA0,0xA1)?8:0);}
    /* the text the key types with the keyboard layout of the window in front (the game's), Shift and Caps Lock; none for control keys */
    static string KeyText(uint vk,uint scan,bool shift){
        uint pid;IntPtr layout=GetKeyboardLayout(GetWindowThreadProcessId(GetForegroundWindow(),out pid));
        var state=new byte[256];if(shift)state[0x10]=state[0xA0]=0x80;if((GetKeyState(0x14)&1)!=0)state[0x14]=1;
        var text=new System.Text.StringBuilder(8);int n=ToUnicodeEx(vk,scan,state,text,8,4,layout);
        if(n<=0)return "";string s=text.ToString(0,Math.Min(n,text.Length));
        if(s=="\r")return s;foreach(char c in s)if(c<0x20||c==0x7F)return "";return s;
    }
    /* one Input.dispatchKeyEvent: typed text (keyDown with text), a key without text (rawKeyDown), its release (keyUp); Ctrl+A/C/V/X/Z/Y
       carry their editing command, as a keyboard shortcut in the page would run it */
    internal static object KeyEvent(bool down,uint vk,string text,int modifiers,bool repeat){
        var p=new Dictionary<string,object>{{"type",down?(text.Length>0?"keyDown":"rawKeyDown"):"keyUp"},{"modifiers",modifiers},{"windowsVirtualKeyCode",(int)vk},{"nativeVirtualKeyCode",(int)vk},{"key",KeyName(vk,text,(modifiers&8)!=0)},{"code",CodeName(vk)}};
        if(text.Length>0){p["text"]=text;p["unmodifiedText"]=text;}
        if(repeat)p["autoRepeat"]=true;
        if(down&&modifiers==2){string command=vk==0x41?"selectAll":vk==0x43?"copy":vk==0x56?"paste":vk==0x58?"cut":vk==0x5A?"undo":vk==0x59?"redo":null;if(command!=null)p["commands"]=new[]{command};}
        return new Dictionary<string,object>{{"type","readerPointer"},{"kind","key"},{"key",p}};
    }
    static string KeyName(uint vk,string text,bool shift){
        switch(vk){case 0x08:return "Backspace";case 0x09:return "Tab";case 0x0D:return "Enter";case 0x1B:return "Escape";case 0x20:return " ";case 0x21:return "PageUp";case 0x22:return "PageDown";
            case 0x23:return "End";case 0x24:return "Home";case 0x25:return "ArrowLeft";case 0x26:return "ArrowUp";case 0x27:return "ArrowRight";case 0x28:return "ArrowDown";case 0x2D:return "Insert";case 0x2E:return "Delete";
            case 0x10:case 0xA0:case 0xA1:return "Shift";case 0x11:case 0xA2:case 0xA3:return "Control";case 0x14:return "CapsLock";}
        if(text.Length>0)return text;
        if(vk>=0x41&&vk<=0x5A)return ((char)(shift?vk:vk+32)).ToString();
        if(vk>=0x30&&vk<=0x39)return ((char)vk).ToString();
        if(vk>=0x70&&vk<=0x87)return "F"+(vk-0x6F);
        return "Unidentified";
    }
    static string CodeName(uint vk){
        if(vk>=0x41&&vk<=0x5A)return "Key"+(char)vk;
        if(vk>=0x30&&vk<=0x39)return "Digit"+(char)vk;
        switch(vk){case 0x08:return "Backspace";case 0x09:return "Tab";case 0x0D:return "Enter";case 0x1B:return "Escape";case 0x20:return "Space";case 0x21:return "PageUp";case 0x22:return "PageDown";
            case 0x23:return "End";case 0x24:return "Home";case 0x25:return "ArrowLeft";case 0x26:return "ArrowUp";case 0x27:return "ArrowRight";case 0x28:return "ArrowDown";case 0x2D:return "Insert";case 0x2E:return "Delete";
            case 0xA0:return "ShiftLeft";case 0xA1:return "ShiftRight";case 0xA2:return "ControlLeft";case 0xA3:return "ControlRight";case 0x14:return "CapsLock";}
        return "";
    }
    /* the hook runs while some action is on a keyboard key, and while the page has the caret in a field (typing) */
    static bool NoHotkeysNow;
    public static void UpdateKeyHook(bool noHotkeys){bool want=!noHotkeys&&(Keys[0]|Keys[1]|Keys[2]|Keys[3]|Keys[4])!=0||Typing||Closing;NoHotkeysNow=noHotkeys;if(want&&KeyThread==null)StartKeyHook();else if(!want&&KeyThread!=null)StopKeyHook();}
    public static void SetTyping(bool on){if(on==Typing)return;Typing=on;UpdateKeyHook(NoHotkeysNow);}
    /* the page's word on its caret (GalWindowBridge {type:'typing'}) and what ends it on the bridge's side, each the owner of its own
       state: the page ends it when its field is hidden or its panel closes; the bridge when the menu (or log) is closed, the reading layer
       is hidden or the game itself is pressed. Codex review #2146: a caret left in a closed panel must never keep the game's Enter,
       Space and arrows. An ending on the bridge's side returns true once, and the bridge tells the page (typingEnded). */
    static volatile bool PageCaret;
    public static bool PageTypingOn{get{return PageCaret;}}
    public static void PageTyping(bool on){PageCaret=on;if(!on)SetTyping(false);}
    public static bool EndTyping(){bool was=PageCaret;PageCaret=false;SetTyping(false);return was;}
    /* each tick: the keys go to the page while it has the caret, the bound game is in front and the reading layer is shown */
    public static bool TypingTick(bool gameInFront,bool shown){bool ended=!shown&&EndTyping();SetTyping(PageCaret&&gameInFront&&shown);return ended;}
    static void StartKeyHook(){
        var ready=new ManualResetEvent(false);
        var thread=new Thread(delegate(){
            KeyThreadId=GetCurrentThreadId();
            KeyHook=SetWindowsHookEx(13,KeyProcRef,GetModuleHandle(null),0);
            ready.Set();
            HookMsg m;while(KeyHook!=IntPtr.Zero&&GetMessage(out m,IntPtr.Zero,0,0)>0){}
            if(KeyHook!=IntPtr.Zero)UnhookWindowsHookEx(KeyHook);KeyHook=IntPtr.Zero;
        });
        thread.IsBackground=true;thread.Name="MeguLit keyboard keys";KeyThread=thread;thread.Start();ready.WaitOne(2000);
    }
    static void StopKeyHook(){if(KeyThread==null)return;if(KeyThreadId!=0)PostThreadMessage(KeyThreadId,0x12,UIntPtr.Zero,IntPtr.Zero);KeyThread=null;KeyThreadId=0;for(int i=0;i<KeyState.Length;i++){KeyState[i]=0;TypedDown[i]=false;}}
    /* --mode-self-test: what is a key, which slot a button belongs to, configure/off */
    internal static bool SelfTest(){
        if(!KeyValid(1,0x54)||!KeyValid(6,0x71)||!KeyValid(8,0x4C)||KeyValid(4,0x4C)||KeyValid(0,0x4C)||KeyValid(16,0x4C)||KeyValid(1,0x12))return false;
        if(!MouseValid(0,2)||!MouseValid(0,3)||MouseValid(0,1)||!MouseValid(2,1)||MouseValid(0,4)||MouseValid(32,2))return false;
        bool down;if(MouseButton(0x20B,1u<<16,out down)!=2||!down||MouseButton(0x20C,2u<<16,out down)!=3||down||MouseButton(0x207,0,out down)!=1||!down||MouseButton(0x201,0,out down)!=0)return false;
        Configure(new Dictionary<string,object>{{"menuMods",0},{"menuKey",0},{"menuMouse",2},{"coverMods",2},{"coverKey",0},{"coverMouse",1},{"logMods",0},{"logKey",0},{"logMouse",0},{"bindMods",3},{"bindKey",0x71},{"bindMouse",0}});
        bool ok=MouseSlot(2,0)==Menu&&MouseSlot(2,1)==-1&&MouseSlot(1,2)==Cover&&MouseSlot(3,0)==-1&&Keys[Bind]==0x71&&Mods[Bind]==3&&LogKey==0&&Keys[Menu]==0;
        Configure(new Dictionary<string,object>{{"coverMods",0},{"coverKey",0},{"coverMouse",1}});ok=ok&&Mouse[Cover]==0&&Mouse[Menu]==2;
        ok=ok&&FollowKey==0x42&&FollowMods==1;Configure(new Dictionary<string,object>{{"followMods",0},{"followKey",0},{"followMouse",3}});ok=ok&&MouseSlot(3,0)==Follow&&FollowKey==0;
        Defaults();ok=ok&&Keys[Menu]==0x54&&LogKey==0x4C&&FollowKey==0x42;
        ok=ok&&String.Join(",",Taken(false,false,true))=="follow"&&Taken(true,true,true).Length==0&&Taken(false,false,false).Length==0;
        Ok[0]=false;ok=ok&&String.Join(",",Taken(false,true,true))=="menu,log,follow";Ok[0]=true;
        /* the keyboard hook: Alt+T in front is taken with its repeats and release and fires menu once; T alone, Alt+T with another
           window in front, a key no slot holds now, and a paused panel are let through */
        var st=new byte[256];int slot;Func<int,bool> all=delegate(int i){return true;},none=delegate(int i){return false;};
        ok=ok&&KeyDecision(0x104,0x54,1,st,all,true,false,out slot)==2&&slot==Menu&&KeyDecision(0x104,0x54,1,st,all,true,false,out slot)==1&&slot==-1
           &&KeyDecision(0x101,0x54,0,st,all,true,false,out slot)==1&&st[0x54]==0&&KeyDecision(0x101,0x54,0,st,all,true,false,out slot)==0
           &&KeyDecision(0x100,0x54,0,st,all,true,false,out slot)==0&&KeyDecision(0x101,0x54,0,st,all,true,false,out slot)==0
           &&KeyDecision(0x104,0x54,1,st,all,false,false,out slot)==0&&KeyDecision(0x105,0x54,1,st,all,false,false,out slot)==0
           &&KeyDecision(0x104,0x54,1,st,none,true,false,out slot)==0&&KeyDecision(0x105,0x54,1,st,none,true,false,out slot)==0
           &&KeyDecision(0x104,0x54,1,st,all,true,true,out slot)==0&&KeyDecision(0x105,0x54,1,st,all,true,true,out slot)==0
           &&KeyDecision(0x104,0x4C,1,st,all,true,false,out slot)==2&&slot==Log&&KeyDecision(0x105,0x4C,1,st,all,true,false,out slot)==1
           &&KeyDecision(0x104,0x42,1,st,all,true,false,out slot)==2&&slot==Follow&&KeyDecision(0x105,0x42,1,st,all,true,false,out slot)==1;
        /* Codex #1896: T held alone, then Alt while T repeats: the repeats and the release go on to the game like the first press */
        ok=ok&&KeyDecision(0x100,0x54,0,st,all,true,false,out slot)==0&&KeyDecision(0x104,0x54,1,st,all,true,false,out slot)==0&&slot==-1
           &&KeyDecision(0x105,0x54,1,st,all,true,false,out slot)==0&&st[0x54]==0&&KeyDecision(0x104,0x54,1,st,all,true,false,out slot)==2;st[0x54]=0;
        return ok;
    }
}
