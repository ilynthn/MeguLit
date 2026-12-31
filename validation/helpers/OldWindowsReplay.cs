// SPDX-License-Identifier: GPL-3.0-or-later
// Calls one thing the bridge calls in TextDetect, TextRead or TextErase, on a thread of its own with nothing round it, as the bridge
// does (GameTextMask.CoverWarm), and prints what came back (old-windows-ml.test.cjs).
using System;using System.Drawing;using System.Threading;
static class OldWindowsReplay{
    static string Said;
    static int Main(string[] args){
        /* what ends the bridge ends this process: said in one word and without Windows' error report */
        AppDomain.CurrentDomain.UnhandledException+=delegate(object sender,UnhandledExceptionEventArgs e){Console.Error.WriteLine("ENDED "+e.ExceptionObject.GetType().FullName);Environment.Exit(3);};
        var thread=new Thread(delegate(){Said=Call(args[0]);});thread.Start();thread.Join();
        Thread.Sleep(300);/* Release goes on on a thread of its own */
        Console.WriteLine("SAID "+Said);return 0;
    }
    static string Text(object value){return value==null?"null":value.ToString();}
    static string Call(string name){
        double score,weakest;
        using(var picture=new Bitmap(320,64))switch(name){
            case "TextDetect.Available":return Text(TextDetect.Available)+" "+TextDetect.Device;
            case "TextDetect.Warm":TextDetect.Warm(1280,720,delegate{return true;});return "returned "+TextDetect.Device;
            case "TextDetect.Release":TextDetect.Release(delegate{return false;});return "returned";
            case "TextDetect.Lines":return Text(TextDetect.Lines(picture))+" "+TextDetect.Device;
            case "TextDetect.Lines(side)":return Text(TextDetect.Lines(picture,960))+" "+TextDetect.Device;
            case "TextDetect.Open":TextDetect.Open("none.onnx",true);return "returned";
            case "TextRead.Available":return Text(TextRead.Available);
            case "TextRead.Line":return Text(TextRead.Line(picture,out score));
            case "TextRead.Line(weakest)":return Text(TextRead.Line(picture,out score,out weakest));
            case "TextRead.Open":TextRead.Open("none.onnx");return "returned";
            case "TextErase.Available":return Text(TextErase.Available)+" "+TextErase.Device;
            case "TextErase.Warm":TextErase.Warm(delegate{return true;});return "returned "+TextErase.Device;
            case "TextErase.Release":TextErase.Release(delegate{return false;});return "returned";
            case "TextErase.Refine":return Text(TextErase.Refine(new TextErase.Patch{Area=new Rectangle(8,8,16,16),Mask=new bool[256],Pixels=new byte[1024]},new byte[320*64*4],320,64))+" "+TextErase.Device;
            case "TextErase.Open":TextErase.Open("none.onnx");return "returned";
        }
        throw new ArgumentException(name);
    }
}
