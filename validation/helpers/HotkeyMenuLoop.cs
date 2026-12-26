// SPDX-License-Identifier: GPL-3.0-or-later
/* validation/hotkey-key-state.test.cjs: compiled together with a native/BridgeHotkeys.cs and run on an unattended desktop. A window with a
   system menu that counts its frames stands in for the game; it is in front and the menu hotkey is on Alt+F24. The key is pressed for real
   and nothing reads BridgeHotkeys.Fired meanwhile (a bridge that is late). Then: is the game's thread in its menu loop, does it still paint?
   Exit 0: measured. 3: inconclusive (the window could not be put in front, or a lone Alt opens no menu loop here at all). */
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

static class HotkeyMenuLoop {
    [StructLayout(LayoutKind.Sequential)] struct GuiInfo{public int Size,Flags;public IntPtr Active,Focus,Capture,MenuOwner,MoveSize,Caret;public int L,T,R,B;}
    [DllImport("user32.dll")] static extern bool GetGUIThreadInfo(uint thread,ref GuiInfo info);
    [DllImport("user32.dll")] static extern void keybd_event(byte vk,byte scan,uint flags,UIntPtr extra);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool PeekMessage(out Msg m,IntPtr h,uint min,uint max,uint remove);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    [StructLayout(LayoutKind.Sequential)] struct Msg{public IntPtr hwnd;public uint message;public UIntPtr wParam;public IntPtr lParam;public uint time;public int x,y;}
    const byte F24=0x87,Alt=0x12,Esc=0x1B;
    static volatile int frames;static volatile bool quit;static uint gameThread;static IntPtr game;
    /* a game's main loop: messages, then a frame. While a modal menu loop runs inside DispatchMessage no frame comes */
    static void Game(){
        var form=new Form{Text="game",Width=400,Height=300,StartPosition=FormStartPosition.CenterScreen,TopMost=true};
        gameThread=GetCurrentThreadId();form.Show();form.Activate();game=form.Handle;
        while(!quit){Application.DoEvents();frames++;Thread.Sleep(16);}
        form.Dispose();
    }
    static void Tap(byte key){keybd_event(key,0,0,UIntPtr.Zero);Thread.Sleep(40);keybd_event(key,0,2,UIntPtr.Zero);}
    static bool InMenu(){var i=new GuiInfo();i.Size=Marshal.SizeOf(typeof(GuiInfo));return GetGUIThreadInfo(gameThread,ref i)&&(i.Flags&4)!=0;}
    static int Inconclusive(string why){Console.WriteLine("{\"inconclusive\":\""+why+"\"}");return 3;}
    static int Main(){
        var thread=new Thread(Game){IsBackground=true};thread.SetApartmentState(ApartmentState.STA);thread.Start();
        Thread.Sleep(800);
        if(GetForegroundWindow()!=game){Tap(Alt);SetForegroundWindow(game);Thread.Sleep(400);if(InMenu())Tap(Esc);Thread.Sleep(200);}
        if(GetForegroundWindow()!=game)return Inconclusive("the window is not in front");
        Tap(Alt);Thread.Sleep(300);bool known=InMenu();if(known){Tap(Esc);Thread.Sleep(300);}
        if(!known||InMenu())return Inconclusive("a lone Alt opens no menu loop here");
        BridgeHotkeys.Configure(new Dictionary<string,object>{{"menuMods",1},{"menuKey",(int)F24},{"menuMouse",0},{"coverMods",0},{"coverKey",0},{"coverMouse",0},{"bindMods",0},{"bindKey",0},{"bindMouse",0},{"logMods",0},{"logKey",0},{"logMouse",0}});
        BridgeHotkeys.InFront=delegate{return true;};
        BridgeHotkeys.ApplyGlobal(false);
        if(!BridgeHotkeys.SlotOk(0))return Inconclusive("Alt+F24 is held by another program");
        BridgeHotkeys.UpdateKeyHook(false);
        try{
            keybd_event(Alt,0,0,UIntPtr.Zero);Thread.Sleep(40);Tap(F24);Thread.Sleep(40);keybd_event(Alt,0,2,UIntPtr.Zero);
            Thread.Sleep(200);int from=frames;Thread.Sleep(500);int painted=frames-from;bool menu=InMenu();
            int fired=0;BridgeHotkeys.Press f;while(BridgeHotkeys.Fired.TryDequeue(out f))fired++;
            if(menu)Tap(Esc);
            Console.WriteLine("{\"menuLoop\":"+(menu?"true":"false")+",\"frames\":"+painted+",\"fired\":"+fired+"}");
            return 0;
        }finally{BridgeHotkeys.ReleaseAll();quit=true;}
    }
}
