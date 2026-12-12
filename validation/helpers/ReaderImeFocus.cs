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
    static bool NoForeground;
    static IntPtr GetForegroundWindow(){return NoForeground?IntPtr.Zero:GetActiveWindow();}
    // Form.Activate calls the real SetForegroundWindow and ignores a refusal.
    // Simulate user switches on the same private queue as the bridge substitute.
    static void SwitchTo(Form form){
        SetActiveWindow(form.Handle);
        Application.DoEvents();
        Check(GetActiveWindow()==form.Handle,"fixture failed to switch the active window");
    }
    // Reproduce the old display probes without changing the desktop's mode.
    // "nochange" has equal resolutions and no exclusive D3D notification, but
    // still minimizes on deactivation. "full" stays up if deactivated.
    static string Scenario;
    static bool DisplaySize(string device,int mode,out uint width,out uint height){
        width=1920;height=Scenario=="cds"&&mode==-1?900u:1080u;
        return Scenario!="unknown";
    }
    static int SHQueryUserNotificationState(out int state){state=Scenario=="d3d"?3:1;return 0;}
    static int FocusRequests,DeclinedRequests;
    static bool DeclineFocus;
    static bool SetForegroundWindow(IntPtr window){
        FocusRequests++;
        if(DeclineFocus){DeclinedRequests++;return false;}
        SetActiveWindow(window);
        return GetActiveWindow()==window;
    }
    static void Send(string type,bool active){
        Command(new Dictionary<string,object>{{"type",type},{type=="menu"?"open":"active",active}});
        Application.DoEvents();
    }
    static void Check(bool ok,string why){if(!ok)throw new Exception(why);}
    [STAThread]
    public static int RunFocusTest(string scenario){
        Scenario=scenario;
        bool full=scenario!="window";
        using(var game=new Form{FormBorderStyle=FormBorderStyle.None,StartPosition=FormStartPosition.Manual})
        using(var reader=new Form())
        using(var other=new Form())
        using(var field=new TextBox{Multiline=true,ImeMode=ImeMode.On}){
            reader.Controls.Add(field);
            if(full)game.Bounds=Screen.PrimaryScreen.Bounds;
            reader.Show();field.Focus();other.Show();game.Show();SwitchTo(game);
            Target=game.Handle;Overlay=reader.Handle;TranslationMode=MenuOpen=MenuRegionReady=MenuFocusPending=IsShown=true;
            Check(FullscreenTarget()==full&&GetActiveWindow()==Target,"fixture game in front");
            bool deactivated=false;
            if(full)game.Deactivate+=delegate{
                deactivated=true;
                if(scenario!="full")game.WindowState=FormWindowState.Minimized;
            };
            ReaderActivationPolicy();FocusMenuOnce();
            Check(GetActiveWindow()==(full?Target:Overlay),"ordinary menu focus policy");
            Send("typing",true);
            if(full){
                ReaderInputTick(GetActiveWindow()==Target);
                Check(!deactivated&&GetActiveWindow()==Target&&!IsIconic(Target),"fullscreen game must never lose activation or minimize");
                Check(BridgeHotkeys.Typing,"fullscreen game keeps the key relay");
                Send("typing",false);
                Check(!BridgeHotkeys.Typing&&!deactivated,"blur releases keys without switching windows");
                Send("typing",true);ReaderInputTick(true);Send("menu",false);
                Check(!BridgeHotkeys.Typing&&!deactivated&&GetActiveWindow()==Target,"menu close leaves fullscreen game in front");
                return 0;
            }
            Check(GetFocus()==field.Handle,"the reader edit must have native focus for IME composition");
            ReaderInputTick(false);
            Check(!BridgeHotkeys.Typing,"raw key relay is off while composing");
            Send("typing",false);
            Check(GetActiveWindow()==Overlay,"blur does not release ordinary windowed menu focus");
            Send("typing",true);
            Send("menu",false);
            Check(GetActiveWindow()==Target,"Alt+T returns focus to game");
            MenuOpen=MenuRegionReady=true;
            SwitchTo(game);Send("typing",true);
            Check(GetFocus()==field.Handle,"the next windowed edit can take focus for IME composition");
            Send("typing",false);
            Check(GetActiveWindow()==Target,"blur returns borrowed windowed focus");
            DeclineFocus=true;
            Send("typing",true);ReaderInputTick(true);ReaderInputTick(true);
            Check(DeclinedRequests==1&&GetActiveWindow()==Target&&BridgeHotkeys.Typing,"a refused edit falls back to relay without retrying");
            Send("typing",false);DeclineFocus=false;
            Check(!BridgeHotkeys.Typing,"blur releases the fallback relay");
            foreach(bool unavailable in new[]{false,true}){
                SwitchTo(game);Send("typing",true);
                Check(GetFocus()==field.Handle,"a later edit can request focus again");
                SwitchTo(other);
                // A private desktop can also report no system foreground. Neither
                // state permits even a transient request to reactivate the game.
                NoForeground=unavailable;
                int before=FocusRequests;
                Send("typing",false);
                Check(GetActiveWindow()==other.Handle&&FocusRequests==before,"blur does not steal from another app");
                Send("typing",true);
                Check(GetActiveWindow()==other.Handle&&FocusRequests==before,"late caret cannot take focus from another app");
                Send("typing",false);
                NoForeground=false;
            }
            SwitchTo(game);Send("typing",true);
            IsShown=false;ReaderInputTick(false);
            Check(GetActiveWindow()==Target&&!BridgeHotkeys.PageTypingOn,"hiding the layer releases the game");
            IsShown=true;Send("typing",true);
            SwitchTo(game);ReaderInputTick(true);
            Check(GetActiveWindow()==Target&&!BridgeHotkeys.PageTypingOn&&!BridgeHotkeys.Typing,"returning to game ends editing");
            return 0;
        }
    }
}
class ReaderImeFocus {
    [STAThread] static int Main(string[] args){
        try{return GalWindowBridge.RunFocusTest(args[0]);}
        catch(Exception ex){Console.Error.WriteLine(ex);return 1;}
    }
}
