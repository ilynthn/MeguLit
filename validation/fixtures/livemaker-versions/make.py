# SPDX-License-Identifier: GPL-3.0-or-later
# Rewrite pylivemaker's own upstream test script as older LSB / TpWord versions, using pylivemaker's construct layout.
import sys, hashlib
from livemaker.lsb import LMScript
from livemaker.lsb.command import TextIns
src, out, lsbv, tpv = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
lm = LMScript.from_file(src)
lm.version = lsbv
for cmd in lm.commands:
    if isinstance(cmd, TextIns):
        tp = cmd.get('Text')
        tp.version = tpv
        if tpv < 104: tp.conditions = None
        if tpv < 105: tp.links = None
        for g in tp.body:
            if hasattr(g, 'condition') and tpv < 104: g.condition = None
            if hasattr(g, 'link_name'):
                if tpv < 105: g.link_name, g.link = '', None
            if hasattr(g, 'padleft') and tpv < 105: g.padleft = g.padright = g.noheight = None
data = lm.to_lsb()
open(out, 'wb').write(data)
back = LMScript.from_lsb(data)
print(out, len(data), hashlib.sha256(data).hexdigest(), 'version', back.version)
