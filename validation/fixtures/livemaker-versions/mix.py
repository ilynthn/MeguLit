# SPDX-License-Identifier: GPL-3.0-or-later
# Every command that gained a field over the LSB versions, plus a TextIns whose TpWord holds text, a variable, a history-only
# variable and a picture, compiled by pylivemaker at the LSB and TpWord versions given.
import sys
from livemaker.lsb import LMScript
from livemaker.lsb import command as C
from livemaker.lsb.core import LiveParser, OpeData, OpeDataType, Param, ParamType
from livemaker.lsb.novel import TpWord, TWdChar, TWdOpeReturn, TWdOpeVar, TWdOpeHistChar, TWdImg, TDecorate
out, lsbv, tpv = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
def lit(s):
    return LiveParser(entries=[OpeData(type=OpeDataType.To, name='____arg', operands=[Param(s, ParamType.Str)])])
def glyph(cls, **kw):
    g = cls(**kw)
    if tpv < 104: g.condition = None
    else: g.condition = -1
    if hasattr(g, 'link_name'):
        if tpv < 105: g.link_name, g.link = '', None
        else: g.link_name, g.link = None, -1
    return g
def varg(cls):
    g = glyph(cls, decorator=-1, unk3=0 if tpv > 100 else None, var_name=None if tpv < 102 else 'v',
              var_name_params=LiveParser() if tpv < 102 else None)
    g.link_name = '' if 100 < tpv < 105 else None; g.link = -1 if tpv >= 105 else None
    return g
body = [glyph(TWdChar, ch=c, decorator=-1) for c in 'あいう'] + [glyph(TWdOpeReturn, break_type=1)]
body += [varg(TWdOpeVar), glyph(TWdChar, ch='え', decorator=-1), varg(TWdOpeHistChar), glyph(TWdOpeReturn, break_type=1)]
img = glyph(TWdImg, src='a.png', align=0, hoversrc='b.png' if tpv >= 103 else None, downsrc='c.png' if tpv >= 105 else None)
if tpv < 105: img.mgnleft = img.mgnright = img.mgntop = img.mgnbottom = None
if tpv < 103: img.hoversrc = None
body += [img, glyph(TWdChar, ch='お', decorator=-1), glyph(TWdOpeReturn, break_type=1)]
tp = TpWord(version=tpv, decorators=[], conditions=[] if tpv >= 104 else None, links=[] if tpv >= 105 else None, body=body)
p = LiveParser
cmds = [
    C.Wait(Calc=p(), Time=p(), StopEvent=p() if lsbv > 106 else None),
    C.Flip(Wipe=p(), Time=p(), Reverse=p(), Act=p(), Targets=[], Delete=p(), Param=[p(), p()], Source=p(),
           StopEvent=p() if lsbv > 106 else None, DifferenceOnly=p() if lsbv > 116 else None),
    C.MovieStop(Target=p(), Time=p(), Wait=p(), StopEvent=p() if lsbv > 106 else None),
    C.CallHist(Target=p(), Index=p(), Count=p(), CutBreak=p(), FormatName=p() if lsbv > 110 else None),
    C.GameSave(No=p(), Page='a.lsb', Label=0 if lsbv > 104 else None, Caption=p()),
    C.PropMotion(Name=p(), ObjName=p(), ObjProp=p(), Value=p(), Time=p(), MoveType=p(), Paused=p() if lsbv > 107 else None),
    C.FormatHist(Name=p(), Target=p() if lsbv > 110 else None),
    C.TextIns(Text=tp, Target=lit('メッセージボックス'), Hist=p(), Wait=p(), StopEvent=p() if lsbv > 106 else None),
]
for i, c in enumerate(cmds): c.LineNo = i + 1
lm = LMScript(version=lsbv, flags=0, command_params=[[False] * 176 for _ in range(64)], commands=cmds)
data = lm.to_lsb()
open(out, 'wb').write(data)
back = LMScript.from_lsb(data)
print(out, len(data), 'commands', len(back.commands))
