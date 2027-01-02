import sys, json, os
from pathlib import Path
sys.path.insert(0, os.environ.get('MEGULIT_READING_RUNTIME',str(Path(__file__).resolve().parent.parent / 'runtime' / 'reading')))
sys.stdin.reconfigure(encoding='utf-8')
sys.stdout.reconfigure(encoding='utf-8')
from sudachipy import dictionary, tokenizer
engine = dictionary.Dictionary(dict='full').create()
import fugashi, unidic_lite
unidic = fugashi.Tagger('-d "'+Path(unidic_lite.DICDIR).as_posix()+'"')

def normalized(s):
    return ''.join(chr(ord(c)-96) if 'ァ' <= c <= 'ヶ' else c for c in str(s or ''))

def pitches(text):
    result=[]; cursor=0
    for node in unidic(text):
        start=text.find(node.surface,cursor)
        if start<0: continue
        cursor=start+len(node.surface)
        feat=node.feature
        accents=[]
        for part in str(getattr(feat,'aType','')).split(','):
            if part.isdigit(): accents.append(int(part))
        result.append((start,cursor,normalized(getattr(feat,'kana','')),sorted(set(accents)),getattr(feat,'orthBase',''),getattr(feat,'kanaBase','')))
    return result
from importlib.metadata import version
print(json.dumps({'type':'ready','dictionary':'SudachiDict Full','dictionaryVersion':version('sudachidict-full'),'engineVersion':version('sudachipy')},ensure_ascii=False),flush=True)
def convert(m):
    return {'surface':m.surface(),'reading':m.reading_form(),'base_form':m.dictionary_form(),
            'normalized':m.normalized_form(),'pos':m.part_of_speech()[0],
            'grammar':list(m.part_of_speech()),'start':m.begin(),'end':m.end(),
            'source':'SudachiDict Full'}
# 2027-01-02 (first-seen sentences): the dictionaries are mapped files (0.6 GB). Each word met for the first time waited for its pages from the disk: a
# sentence took 0.17 to 0.48 s, 16 to 47 ms of it computing, and its readings came that much after its characters. They are read once into the system's
# file cache as soon as the worker runs, behind everything else the disk has to do, and only while that leaves the game room.
def available():
    if sys.platform != 'win32': return None
    import ctypes
    class Status(ctypes.Structure):
        _fields_=[('length',ctypes.c_ulong),('load',ctypes.c_ulong)]+[(n,ctypes.c_ulonglong) for n in ('total','free','pageTotal','pageFree','virtualTotal','virtualFree','extended')]
    status=Status(); status.length=ctypes.sizeof(Status)
    return status.free if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(status)) else None

def read_ahead():
    done=0
    try:
        import sudachidict_full
        if sys.platform == 'win32':
            import ctypes
            kernel=ctypes.windll.kernel32; kernel.GetCurrentThread.restype=ctypes.c_void_p
            kernel.SetThreadPriority(ctypes.c_void_p(kernel.GetCurrentThread()),0x10000) # THREAD_MODE_BACKGROUND_BEGIN
        for file in (Path(sudachidict_full.__file__).parent/'resources'/'system.dic',Path(unidic_lite.DICDIR)/'sys.dic',Path(unidic_lite.DICDIR)/'matrix.bin'):
            free=available()
            if free is not None and free < file.stat().st_size+(512<<20): break
            with open(file,'rb',buffering=0) as f:
                buffer=bytearray(4<<20)
                while (n:=f.readinto(buffer)): done+=n
    except Exception: pass
    return done
def read_ahead_told():
    done=read_ahead()
    say({'type':'cached','bytes':done})
import threading
saying=threading.Lock()
def say(message): # a whole line at a time: two threads speak
    with saying: print(json.dumps(message,ensure_ascii=False),flush=True)
threading.Thread(target=read_ahead_told,daemon=True).start()
for line in sys.stdin:
    request={}
    try:
        request=json.loads(line)
        text=request.get('text','')
        if not isinstance(text,str) or len(text)>4000: raise ValueError('Invalid sentence')
        result=[]
        pitch_tokens=pitches(text)
        for m in engine.tokenize(text,tokenizer.Tokenizer.SplitMode.C):
            token=convert(m)
            match=next((p for p in pitch_tokens if p[0]==token['start'] and p[1]==token['end'] and p[2]==normalized(token['reading'])),None)
            token['pitch']=match[3] if match else []
            token['lexeme']={'base':match[4],'reading':match[5]} if match else None
            token['pitch_source']='UniDic lite 2.1.2 / aType' if match else 'UniDic 无对应音调'
            token['reading_ambiguous']=m.is_oov()
            parts=list(m.split(tokenizer.Tokenizer.SplitMode.A))
            if len(parts)>1: token['subtokens']=[convert(p) for p in parts]
            result.append(token)
        say({'id':request['id'],'tokens':result})
    except Exception:
        say({'id':request.get('id',0),'error':'Sudachi 本地分词失败'})
