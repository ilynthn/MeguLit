// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Windows.Forms;

// validation/game-dialog-escape.test.cjs: compiled with the bridge on a private desktop; the queue's active window stands for the foreground
public partial class GalWindowBridge {
    [DllImport("user32.dll")] static extern IntPtr GetActiveWindow();
    [DllImport("user32.dll")] static extern bool EnableWindow(IntPtr h,bool on);
    static IntPtr GetForegroundWindow(){return GetActiveWindow();}
    static void Check(bool ok,string why){if(!ok)throw new Exception(why);}
    static bool Key(uint message,uint vk){return (bool)typeof(BridgeHotkeys).GetMethod("TypeIntoReader",BindingFlags.NonPublic|BindingFlags.Static).Invoke(null,new object[]{message,vk,1u});}
    static int Typed(){int n=0;object o;while(BridgeHotkeys.Typed.TryDequeue(out o))n++;return n;}
    public static int RunOwnDialog(string part){
        using(var game=new Form{StartPosition=FormStartPosition.Manual,Left=0,Top=0,Width=800,Height=600})
        using(var reader=new Form{StartPosition=FormStartPosition.Manual,Left=900,Top=0})
        using(var question=new Form{FormBorderStyle=FormBorderStyle.None,StartPosition=FormStartPosition.Manual,Left=200,Top=200,Width=300,Height=150}){
            reader.Show();game.Show();question.Owner=game;question.Show();Application.DoEvents();
            Target=game.Handle;Overlay=reader.Handle;TranslationMode=IsShown=true;
            if(part=="dialog"){
                Check(!GameDialogFront(question.Handle),"a captionless list beside an input the game still takes is not a dialog");
                EnableWindow(game.Handle,false);
                Check(GameDialogFront(question.Handle),"the game's own modal question lies over MeguLit's layer");
                Check(!GameDialogFront(game.Handle),"the game's own window");
                EnableWindow(game.Handle,true);return 0;
            }
            Check(!Key(0x100,0x1B)&&!Key(0x101,0x1B),"nothing open: Esc is the game's");
            LookupOpen=true;ReaderInputTick(true);
            Check(Key(0x100,0x1B)&&Typed()==1,"a word card open: Esc goes to the page, not to the game");
            Check(!Key(0x100,0x0D)&&!Key(0x101,0x0D),"every other key stays the game's");
            LookupOpen=false;ReaderInputTick(true);
            Check(Key(0x101,0x1B)&&Typed()==1,"its release does not reach the game either");
            Check(!Key(0x100,0x1B)&&!Key(0x101,0x1B),"the card closed: the next Esc is the game's");
            LookupOpen=true;ReaderInputTick(false);
            Check(!Key(0x100,0x1B)&&!Key(0x101,0x1B),"another window in front: untouched");
            BridgeHotkeys.ReleaseAll();return 0;
        }
    }
}
static class GameOwnDialog {
    [STAThread] static int Main(string[] args){
        try{return GalWindowBridge.RunOwnDialog(args[0]);}catch(Exception e){Console.WriteLine((e.InnerException??e).Message);return 1;}
    }
}
