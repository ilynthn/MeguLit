// SPDX-License-Identifier: GPL-3.0-or-later
// The window bridge started in standby (overlay handle 0, services/reader.cjs standby) with a remembered game, on a test desktop
// (tools/run-isolated.cjs): the game is started outside MeguLit; the bridge must ask for the reader window (overlayWanted), and
// bind the game once it has it. Prints one line per step for validation/standby-autobind.test.cjs.
//   StandbyAutoBind.exe <bridge.exe> <game.exe>     the run
//   <game.exe> --game                                 the game: one ordinary 640x480 window
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

static class StandbyAutoBind {
    static readonly object Gate=new object();
    static readonly List<Dictionary<string,object>> Lines=new List<Dictionary<string,object>>();
    static readonly Stopwatch Clock=Stopwatch.StartNew();
    static readonly List<long> At=new List<long>();

    [STAThread]
    static int Main(string[] args){
        if(args.Length==1&&args[0]=="--game"){
            var game=new Form{Text="MeguLit standby fixture game",Width=640,Height=480,StartPosition=FormStartPosition.Manual,Left=40,Top=40};
            Application.Run(game);return 0;
        }
        if(args.Length!=2){Console.WriteLine("usage");return 2;}
        // The reader window: this process owns it (the bridge's overlay pid); it pumps messages for the bridge's calls on it.
        var reader=new Form{Text="MeguLit standby fixture reader",ShowInTaskbar=false};
        IntPtr readerHandle=reader.Handle;
        int code=2;
        var run=new Thread(()=>{try{code=Drive(args[0],args[1],readerHandle);}catch(Exception error){Console.WriteLine("error "+error.Message);code=3;}
            Console.Out.Flush();reader.BeginInvoke(new Action(()=>Application.ExitThread()));}){IsBackground=true};
        run.Start();
        Application.Run();
        return code;
    }

    static int Drive(string bridgeExe,string gameExe,IntPtr readerHandle){
        var json=new JavaScriptSerializer();
        var start=new ProcessStartInfo(bridgeExe,Process.GetCurrentProcess().Id+" 0"){UseShellExecute=false,CreateNoWindow=true,RedirectStandardInput=true,RedirectStandardOutput=true,
            StandardOutputEncoding=Encoding.UTF8,WorkingDirectory=Path.GetDirectoryName(bridgeExe)};
        start.EnvironmentVariables["MEGULIT_NO_HOTKEYS"]="1";
        Process bridge=Process.Start(start),game=null;
        try{
            var input=new StreamWriter(bridge.StandardInput.BaseStream,new UTF8Encoding(false)){AutoFlush=true,NewLine="\n"};
            new Thread(()=>{string line;while((line=bridge.StandardOutput.ReadLine())!=null){Dictionary<string,object> m;try{m=json.Deserialize<Dictionary<string,object>>(line);}catch{continue;}
                lock(Gate){Lines.Add(m);At.Add(Clock.ElapsedMilliseconds);Monitor.PulseAll(Gate);}}}){IsBackground=true}.Start();
            if(Wait(m=>Type(m)=="ready",0,20000)<0){Console.WriteLine("ready none");return 4;}
            Console.WriteLine("ready");
            string gameName=Path.GetFileNameWithoutExtension(gameExe);
            // what MeguLit tells the bridge from gal-preferences.json for a remembered game (core/gal-native.cjs configureWindow)
            input.WriteLine(json.Serialize(new Dictionary<string,object>{{"type","configure"},{"bindEnabled",true},{"gameProcess",gameName},{"gameExecutable",gameExe}}));
            int from;lock(Gate)from=Lines.Count;
            long started=Clock.ElapsedMilliseconds;
            game=Process.Start(new ProcessStartInfo(gameExe,"--game"){UseShellExecute=false});
            int wanted=Wait(m=>Type(m)=="overlayWanted",from,10000);
            int earlyBind=Wait(m=>IsBind(m),from,0);
            Console.WriteLine("bound-before-window "+(earlyBind>=0?"yes":"no"));
            if(wanted<0){Console.WriteLine("overlayWanted none");return 0;}
            Console.WriteLine("overlayWanted "+(AtOf(wanted)-started));
            input.WriteLine(json.Serialize(new Dictionary<string,object>{{"type","overlay"},{"hwnd",readerHandle.ToInt64().ToString()}}));
            int bound=Wait(m=>IsBind(m),wanted,10000);
            if(bound<0){Console.WriteLine("bound none");return 0;}
            Dictionary<string,object> b;lock(Gate)b=Lines[bound];
            Console.WriteLine("bound "+b["processName"]+" "+(AtOf(bound)-started));
            int asked=0;lock(Gate)foreach(var m in Lines)if(Type(m)=="overlayWanted")asked++;
            Console.WriteLine("overlayWanted-count "+asked);
            input.WriteLine("{\"type\":\"quit\"}");
            return 0;
        }finally{
            if(game!=null)try{game.Kill();game.WaitForExit(5000);}catch{}
            try{if(!bridge.WaitForExit(3000))bridge.Kill();}catch{}
        }
    }
    static string Type(Dictionary<string,object> m){object t;return m.TryGetValue("type",out t)?Convert.ToString(t):"";}
    /* the reply of a bind (GalWindowBridge Bind): a bound message that names the game window */
    static bool IsBind(Dictionary<string,object> m){object h;return Type(m)=="bound"&&m.TryGetValue("gameHwnd",out h)&&Convert.ToString(h)!=""&&Convert.ToString(h)!="0";}
    static long AtOf(int index){lock(Gate)return At[index];}
    static int Wait(Func<Dictionary<string,object>,bool> match,int from,int ms){
        var until=Clock.ElapsedMilliseconds+ms;
        lock(Gate){
            for(;;){
                for(int i=from;i<Lines.Count;i++)if(match(Lines[i]))return i;
                from=Lines.Count;
                long left=until-Clock.ElapsedMilliseconds;if(left<=0)return -1;
                Monitor.Wait(Gate,(int)Math.Min(left,200));
            }
        }
    }
}
