// SPDX-License-Identifier: GPL-3.0-or-later
/* validation/altt-prompt-fullscreen-typing.test.cjs: compiled together with native/BridgeHotkeys.cs (MEGULIT_HOTKEYS_SOURCE: another
   version of it, e.g. main's, for a comparison). It stands for GalWindowBridge with a full-screen game in front that keeps the keyboard
   (the reading layer may not take it) while the caret is in a field of the Alt+T menu, and prints one JSON line:
   {"gameKeys":<keys the game window got>,"typed":[<Input.dispatchKeyEvent parameters>...]}.
     inject  a window of its own is the game, in front; the keyboard hook runs as the bridge starts it, the page's caret is in a field
             (SetTyping), and real key presses are injected: a, b, Shift+c, Ctrl+A, End, Backspace, Shift+d. Only where no one is at
             the keyboard (the test decides). Exit 0: the game got no key and keys came out for the page; 1: otherwise; 3: inconclusive
             (not on the input desktop, the window could not be brought in front).
     events  the same sequence as the hook would put it out for the page (KeyEvent), without pressing anything.
     close <commands>  review #2146: the page has the caret (PageTyping) and a is pressed; then the bridge commands the page and the
             service sent when Alt+T closed the panel ([{type:'typing',active},{type:'menu',open}], routed as GalWindowBridge.Command
             does) are applied, a bridge tick runs, and b, c are pressed. Prints {typedBefore,gameKeysAfter,typedAfter}; exit 0 when a went
             to the page and b, c to the game. */
using System;
using System.Collections.Generic;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

static class TypingRelay {
    [DllImport("user32.dll")] static extern void keybd_event(byte vk,byte scan,uint flags,UIntPtr extra);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr h);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);
    [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a,uint b,bool on);
    [DllImport("user32.dll")] static extern IntPtr OpenInputDesktop(uint flags,bool inherit,uint access);
    [DllImport("user32.dll")] static extern IntPtr GetThreadDesktop(uint thread);
    [DllImport("user32.dll")] static extern bool CloseDesktop(IntPtr d);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern bool GetUserObjectInformation(IntPtr o,int index,System.Text.StringBuilder info,int length,out int needed);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    const byte Shift=0x10,Ctrl=0x11;
    /* key, with Shift / Ctrl held, and the text the page should get (the events mode has no keyboard layout to ask) */
    static readonly object[][] Sequence={new object[]{(byte)0x41,0,"a"},new object[]{(byte)0x42,0,"b"},new object[]{(byte)0x43,Shift,"C"},new object[]{(byte)0x41,Ctrl,""},
        new object[]{(byte)0x23,0,""},new object[]{(byte)0x08,0,""},new object[]{(byte)0x44,Shift,"D"}};
    static string Name(IntPtr desk){var b=new System.Text.StringBuilder(256);int n;return GetUserObjectInformation(desk,2,b,512,out n)?b.ToString():"";}
    static void Pump(int ms){var end=DateTime.UtcNow.AddMilliseconds(ms);do{Application.DoEvents();Thread.Sleep(5);}while(DateTime.UtcNow<end);}
    static object Params(object packet){var d=packet as Dictionary<string,object>;return d!=null&&d.ContainsKey("key")?d["key"]:packet;}
    static Form game;static int gameKeys;
    /* a window of its own as the game, in front; false when it could not be brought there */
    static bool GameInFront(){
        game=new Form{Text="MeguLit typing relay game",KeyPreview=true,Width=320,Height=200,StartPosition=FormStartPosition.Manual,Left=0,Top=0,ShowInTaskbar=false};
        game.KeyDown+=delegate{gameKeys++;};game.KeyPress+=delegate{gameKeys++;};
        game.Show();Pump(200);
        uint pid,front=GetWindowThreadProcessId(GetForegroundWindow(),out pid),me=GetCurrentThreadId();bool attached=front!=0&&front!=me&&AttachThreadInput(me,front,true);
        try{BringWindowToTop(game.Handle);SetForegroundWindow(game.Handle);}finally{if(attached)AttachThreadInput(me,front,false);}
        Pump(300);return GetForegroundWindow()==game.Handle;
    }
    static int Drain(Type t){FieldInfo f=t.GetField("Typed",BindingFlags.Public|BindingFlags.Static);if(f==null)return 0;var q=(System.Collections.Concurrent.ConcurrentQueue<object>)f.GetValue(null);int n=0;object p;while(q.TryDequeue(out p))n++;return n;}
    static void Press(byte vk){keybd_event(vk,0,0,UIntPtr.Zero);Pump(40);keybd_event(vk,0,2,UIntPtr.Zero);Pump(80);}
    static int Close(Type t,JavaScriptSerializer json,string commandsJson){
        MethodInfo pageTyping=t.GetMethod("PageTyping",BindingFlags.Public|BindingFlags.Static),endTyping=t.GetMethod("EndTyping",BindingFlags.Public|BindingFlags.Static),tick=t.GetMethod("TypingTick",BindingFlags.Public|BindingFlags.Static);
        if(pageTyping==null||endTyping==null||tick==null){Console.WriteLine("{\"typedBefore\":0,\"gameKeysAfter\":0,\"typedAfter\":0,\"missing\":\"BridgeHotkeys.PageTyping/EndTyping/TypingTick\"}");return 1;}
        if(!GameInFront()){game.Close();Console.WriteLine("{\"inconclusive\":\"the game window could not be brought in front\"}");return 3;}
        BridgeHotkeys.InFront=delegate{return true;};
        t.GetMethod("UpdateKeyHook",BindingFlags.Public|BindingFlags.Static).Invoke(null,new object[]{false});
        int before,after,typedAfter;
        try{
            pageTyping.Invoke(null,new object[]{true});tick.Invoke(null,new object[]{true,true});Pump(100);
            Press(0x41);Pump(100);before=Drain(t);gameKeys=0;
            foreach(object item in (System.Collections.IEnumerable)json.DeserializeObject(commandsJson)){var c=(Dictionary<string,object>)item;string type=(string)c["type"];
                /* as GalWindowBridge.Command routes them */
                if(type=="typing")pageTyping.Invoke(null,new object[]{(bool)c["active"]});else if(type=="menu"&&!(bool)c["open"])endTyping.Invoke(null,null);}
            tick.Invoke(null,new object[]{true,true});Pump(100);
            if(GetForegroundWindow()!=game.Handle){Console.WriteLine("{\"inconclusive\":\"another window came in front\"}");return 3;}
            Press(0x42);Press(0x43);Pump(150);after=gameKeys;typedAfter=Drain(t);
        }finally{pageTyping.Invoke(null,new object[]{false});BridgeHotkeys.ReleaseAll();game.Close();}
        Console.WriteLine(json.Serialize(new Dictionary<string,object>{{"typedBefore",before},{"gameKeysAfter",after},{"typedAfter",typedAfter}}));
        return before>0&&after>0&&typedAfter==0?0:1;
    }
    static int Main(string[] args){
        var json=new JavaScriptSerializer();var t=typeof(BridgeHotkeys);
        if(args.Length>0&&args[0]=="events"){
            MethodInfo keyEvent=t.GetMethod("KeyEvent",BindingFlags.NonPublic|BindingFlags.Public|BindingFlags.Static);
            if(keyEvent==null){Console.WriteLine("{\"gameKeys\":0,\"typed\":[],\"missing\":\"BridgeHotkeys.KeyEvent\"}");return 1;}
            var typed=new List<object>();
            foreach(var k in Sequence){uint vk=(byte)k[0];int mods=(byte)Convert.ToInt32(k[1])==Ctrl?2:(byte)Convert.ToInt32(k[1])==Shift?8:0;
                if(mods!=0)typed.Add(Params(keyEvent.Invoke(null,new object[]{true,(uint)(mods==2?0xA2:0xA0),"",mods,false})));
                typed.Add(Params(keyEvent.Invoke(null,new object[]{true,vk,(string)k[2],mods,false})));
                typed.Add(Params(keyEvent.Invoke(null,new object[]{false,vk,"",mods,false})));
                if(mods!=0)typed.Add(Params(keyEvent.Invoke(null,new object[]{false,(uint)(mods==2?0xA2:0xA0),"",0,false})));}
            Console.WriteLine(json.Serialize(new Dictionary<string,object>{{"gameKeys",0},{"typed",typed}}));return 0;
        }
        IntPtr input=OpenInputDesktop(0,false,0x0001);
        string inputName=input==IntPtr.Zero?"":Name(input),own=Name(GetThreadDesktop(GetCurrentThreadId()));if(input!=IntPtr.Zero)CloseDesktop(input);
        if(inputName==""||inputName!=own){Console.WriteLine("{\"inconclusive\":\"not on the input desktop ("+own+")\"}");return 3;}
        if(args.Length>1&&args[0]=="close")return Close(t,json,args[1]);
        int gameKeys=0;
        var game=new Form{Text="MeguLit typing relay game",KeyPreview=true,Width=320,Height=200,StartPosition=FormStartPosition.Manual,Left=0,Top=0,ShowInTaskbar=false};
        game.KeyDown+=delegate{gameKeys++;};game.KeyPress+=delegate{gameKeys++;};
        game.Show();Pump(200);
        uint pid,front=GetWindowThreadProcessId(GetForegroundWindow(),out pid),me=GetCurrentThreadId();bool attached=front!=0&&front!=me&&AttachThreadInput(me,front,true);
        try{BringWindowToTop(game.Handle);SetForegroundWindow(game.Handle);}finally{if(attached)AttachThreadInput(me,front,false);}
        Pump(300);
        if(GetForegroundWindow()!=game.Handle){game.Close();Console.WriteLine("{\"inconclusive\":\"the game window could not be brought in front\"}");return 3;}
        /* the bridge with the bound game in front: its keys as it starts them (default hotkeys), the keyboard hook, the page's caret in a field */
        BridgeHotkeys.InFront=delegate{return true;};
        MethodInfo keyHook=t.GetMethod("UpdateKeyHook",BindingFlags.Public|BindingFlags.Static),setTyping=t.GetMethod("SetTyping",BindingFlags.Public|BindingFlags.Static);
        if(keyHook!=null)keyHook.Invoke(null,new object[]{false});
        if(setTyping!=null)setTyping.Invoke(null,new object[]{true});
        var packets=new List<object>();
        try{
            Pump(200);
            foreach(var k in Sequence){byte vk=(byte)k[0],mod=(byte)Convert.ToInt32(k[1]);
                if(GetForegroundWindow()!=game.Handle){Console.WriteLine("{\"inconclusive\":\"another window came in front\"}");return 3;}
                if(mod!=0)keybd_event(mod,0,0,UIntPtr.Zero);keybd_event(vk,0,0,UIntPtr.Zero);Pump(40);keybd_event(vk,0,2,UIntPtr.Zero);if(mod!=0)keybd_event(mod,0,2,UIntPtr.Zero);Pump(60);}
            Pump(200);
            FieldInfo typedField=t.GetField("Typed",BindingFlags.Public|BindingFlags.Static);
            if(typedField!=null){var queue=(System.Collections.Concurrent.ConcurrentQueue<object>)typedField.GetValue(null);object p;while(queue.TryDequeue(out p))packets.Add(Params(p));}
        }finally{if(setTyping!=null)setTyping.Invoke(null,new object[]{false});BridgeHotkeys.ReleaseAll();game.Close();}
        Console.WriteLine(json.Serialize(new Dictionary<string,object>{{"gameKeys",gameKeys},{"typed",packets}}));
        return gameKeys==0&&packets.Count>0?0:1;
    }
}
