// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Windows.Forms;

// Compiled with the bridge on a private desktop. These three forms share one
// input queue, so its active window stands in for the desktop's foreground.
public partial class GalWindowBridge {
    [DllImport("user32.dll")] static extern IntPtr GetActiveWindow();
    [DllImport("user32.dll")] static extern IntPtr SetActiveWindow(IntPtr window);
    [DllImport("user32.dll")] static extern IntPtr GetFocus();
    static IntPtr GetForegroundWindow(){return GetActiveWindow();}
    static bool SetForegroundWindow(IntPtr window){
        SetActiveWindow(window);
        return GetActiveWindow()==window;
    }
    static void Send(string type,bool active){
        Command(new Dictionary<string,object>{{"type",type},{type=="menu"?"open":"active",active}});
        Application.DoEvents();
    }
    static void Check(bool ok,string why){if(!ok)throw new Exception(why);}
    [STAThread]
    public static int RunFocusTest(bool full){
        using(var game=new Form{FormBorderStyle=FormBorderStyle.None,StartPosition=FormStartPosition.Manual})
        using(var reader=new Form())
        using(var other=new Form())
        using(var field=new TextBox{Multiline=true,ImeMode=ImeMode.On}){
            reader.Controls.Add(field);
            if(full)game.Bounds=Screen.PrimaryScreen.Bounds;
            reader.Show();field.Focus();other.Show();game.Show();game.Activate();Application.DoEvents();
            Target=game.Handle;Overlay=reader.Handle;TranslationMode=MenuOpen=MenuRegionReady=MenuFocusPending=IsShown=true;
            Check(FullscreenTarget()==full&&GetActiveWindow()==Target,"fixture game in front");
            ReaderActivationPolicy();FocusMenuOnce();
            Check(GetActiveWindow()==(full?Target:Overlay),"ordinary menu focus policy");
            Send("typing",true);
            Check(GetFocus()==field.Handle,"the reader edit must have native focus for IME composition");
            ReaderInputTick(false);
            Check(!BridgeHotkeys.Typing,"raw key relay is off while composing");
            Send("typing",false);
            Check(GetActiveWindow()==(full?Target:Overlay),"blur releases only borrowed focus");
            Send("typing",true);
            Send("menu",false);
            Check(GetActiveWindow()==Target,"Alt+T returns focus to game");
            MenuOpen=MenuRegionReady=true;
            game.Activate();Send("typing",true);
            Check(GetFocus()==field.Handle,"the next edit can take focus");
            other.Activate();Send("typing",false);
            Check(GetActiveWindow()==other.Handle,"blur does not steal from another app");
            Send("typing",true);
            Check(GetActiveWindow()==other.Handle,"late caret cannot take focus from another app");
            Send("typing",false);
            game.Activate();Send("typing",true);
            IsShown=false;ReaderInputTick(false);
            Check(GetActiveWindow()==Target&&!BridgeHotkeys.PageTypingOn,"hiding the layer releases the game");
            IsShown=true;Send("typing",true);
            game.Activate();ReaderInputTick(true);
            Check(GetActiveWindow()==Target&&!BridgeHotkeys.PageTypingOn&&!BridgeHotkeys.Typing,"returning to game ends editing");
            return 0;
        }
    }
}
class ReaderImeFocus {
    [STAThread] static int Main(string[] args){
        try{return GalWindowBridge.RunFocusTest(args[0]=="full");}
        catch(Exception ex){Console.Error.WriteLine(ex);return 1;}
    }
}
