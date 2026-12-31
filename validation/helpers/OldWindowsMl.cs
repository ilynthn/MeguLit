// SPDX-License-Identifier: GPL-3.0-or-later
// A stand-in for Windows.AI.MachineLearning, only the members TextDetect.cs, TextRead.cs and TextErase.cs name, so that they can be
// compiled against an assembly the test can take the types out of again (old-windows-ml.test.cjs). Nothing here is ever run: the test
// has no model file. Compiled with OLD_WINDOWS it is the same assembly without a single type, as on Windows 10 before 1809.
#if !OLD_WINDOWS
using System;using System.Collections.Generic;
namespace Windows.AI.MachineLearning{
    public enum LearningModelDeviceKind{Default,Cpu,DirectX,DirectXHighPerformance,DirectXMinPower}
    public struct DisplayAdapterId{public uint LowPart;public int HighPart;}
    public sealed class Feature{public string Name{get{return "";}}}
    public sealed class LearningModel:IDisposable{
        public static LearningModel LoadFromFilePath(string path){throw new NotSupportedException();}
        public IReadOnlyList<Feature> InputFeatures{get{return null;}}
        public IReadOnlyList<Feature> OutputFeatures{get{return null;}}
        public IReadOnlyDictionary<string,string> Metadata{get{return null;}}
        public void Dispose(){}
    }
    public sealed class LearningModelDevice{public LearningModelDevice(LearningModelDeviceKind kind){}public DisplayAdapterId AdapterId{get{return new DisplayAdapterId();}}}
    public sealed class LearningModelSessionOptions{}
    public sealed class LearningModelSession:IDisposable{
        public LearningModelSession(LearningModel model,LearningModelDevice device){}
        public LearningModelSession(LearningModel model,LearningModelDevice device,LearningModelSessionOptions options){}
        public LearningModelEvaluationResult Evaluate(LearningModelBinding binding,string id){return null;}
        public void Dispose(){}
    }
    public sealed class LearningModelBinding{public LearningModelBinding(LearningModelSession session){}public void Bind(string name,object value){}public void Clear(){}}
    public sealed class LearningModelEvaluationResult{public IReadOnlyDictionary<string,object> Outputs{get{return null;}}}
    public sealed class TensorFloat:IDisposable{
        public static TensorFloat CreateFromArray(IEnumerable<long> shape,float[] data){return null;}
        public IReadOnlyList<long> Shape{get{return null;}}
        public IDisposable CreateReference(){return null;}
        public void Dispose(){}
    }
}
#endif
