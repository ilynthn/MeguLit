// SPDX-License-Identifier: GPL-3.0-or-later
/* validation/hotkey-key-state.test.cjs: compiled together with a native/BridgeHotkeys.cs (this branch's, or another version's for a
   comparison) and run on an unattended desktop. It sets the keys up the way GalWindowBridge does when it starts (Configure,
   ApplyGlobal, then UpdateKeyHook when that version has one), with the bound game in front, presses the menu hotkey for real
   (injected Ctrl+F24, a key no program acts on) and reports whether F24 reached the system key state that a game polls
   (GetAsyncKeyState) and how many times the menu action came (WM_HOTKEY or the hook's Fired queue).
   Exit 0: no leak, one action. 1: leaked or wrong count. 3: inconclusive (not on the input desktop, or an injected key never
   shows in the key state here at all). */
using System;
using System.Collections.Generic;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;

static class HotkeyKeyState {
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
    [DllImport("user32.dll")] static extern void keybd_event(byte vk,byte scan,uint flags,UIntPtr extra);
    [DllImport("user32.dll")] static extern bool PeekMessage(out Msg m,IntPtr h,uint min,uint max,uint remove);
    [DllImport("user32.dll")] static extern IntPtr OpenInputDesktop(uint flags,bool inherit,uint access);
    [DllImport("user32.dll")] static extern IntPtr GetThreadDesktop(uint thread);
    [DllImport("user32.dll")] static extern bool CloseDesktop(IntPtr d);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern bool GetUserObjectInformation(IntPtr o,int index,System.Text.StringBuilder info,int length,out int needed);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    [StructLayout(LayoutKind.Sequential)] struct Msg{public IntPtr hwnd;public uint message;public UIntPtr wParam;public IntPtr lParam;public uint time;public int x,y;}
    const byte F24=0x87,Ctrl=0x11;
    static int hotkeys;
    static void Pump(int ms){var end=DateTime.UtcNow.AddMilliseconds(ms);do{Msg m;while(PeekMessage(out m,IntPtr.Zero,0,0,1))if(m.message==0x312)hotkeys++;Thread.Sleep(5);}while(DateTime.UtcNow<end);}
    static bool Press(){GetAsyncKeyState(F24);keybd_event(Ctrl,0,0,UIntPtr.Zero);keybd_event(F24,0,0,UIntPtr.Zero);Pump(100);
        bool seen=(GetAsyncKeyState(F24)&0x8001)!=0;keybd_event(F24,0,2,UIntPtr.Zero);keybd_event(Ctrl,0,2,UIntPtr.Zero);Pump(150);return seen;}
    static string Name(IntPtr desk){var b=new System.Text.StringBuilder(256);int n;return GetUserObjectInformation(desk,2,b,512,out n)?b.ToString():"";}
    static int Main(){
        IntPtr input=OpenInputDesktop(0,false,0x0001);
        string inputName=input==IntPtr.Zero?"":Name(input),own=Name(GetThreadDesktop(GetCurrentThreadId()));if(input!=IntPtr.Zero)CloseDesktop(input);
        if(inputName==""||inputName!=own){Console.WriteLine("{\"inconclusive\":\"not on the input desktop ("+own+")\"}");return 3;}
        /* the key state can be observed here at all */
        if(!Press()){Console.WriteLine("{\"inconclusive\":\"an injected key never shows in the key state on this desktop\"}");return 3;}
        var t=typeof(BridgeHotkeys);
        /* the bridge's start: the player's keys (menu on Ctrl+F24, the rest off), the bound game in front */
        BridgeHotkeys.Configure(new Dictionary<string,object>{{"menuMods",2},{"menuKey",(int)F24},{"menuMouse",0},{"coverMods",0},{"coverKey",0},{"coverMouse",0},{"bindMods",0},{"bindKey",0},{"bindMouse",0},{"logMods",0},{"logKey",0},{"logMouse",0}});
        BridgeHotkeys.InFront=delegate{return true;};
        BridgeHotkeys.ApplyGlobal(false);
        if(!BridgeHotkeys.SlotOk(0)){Console.WriteLine("{\"inconclusive\":\"Ctrl+F24 is held by another program\"}");return 3;}
        MethodInfo keyHook=t.GetMethod("UpdateKeyHook",BindingFlags.Public|BindingFlags.Static);
        if(keyHook!=null)keyHook.Invoke(null,new object[]{false});
        try{
            hotkeys=0;int fired=0;BridgeHotkeys.Press f;while(BridgeHotkeys.Fired.TryDequeue(out f)){}
            bool leaked=Press();
            while(BridgeHotkeys.Fired.TryDequeue(out f))if(f.Slot==0)fired++;
            int actions=hotkeys+fired;
            Console.WriteLine("{\"leaked\":"+(leaked?"true":"false")+",\"actions\":"+actions+",\"keyHook\":"+(keyHook!=null?"true":"false")+"}");
            return !leaked&&actions==1?0:1;
        }finally{BridgeHotkeys.ReleaseAll();}
    }
}
