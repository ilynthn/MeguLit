// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const macros = `*chara_app_pf
\t[if estimate="$place == t.define.LEFT"]
\t\t[txtwin_pos x="220" y="352"]
\t[elseif estimate="$place == t.define.MD_LEFT"]
\t\t[txtwin_pos x="220" y="352"]
\t[elseif estimate="$place == t.define.CENTER"]
\t\t[txtwin_pos x="120" y="352"]
\t[elseif estimate="$place == t.define.RIGHT"]
\t\t[txtwin_pos x="40" y="352"]
\t[/if]
[return]

*speaker_change_pf
\t[if estimate="$S_Mode.txtwin.type == t.define.WINTYPE_NOVEL"]
\t\t[return]
\t[/if]
\t[if estimate="$place1 == t.define.LEFT"]
\t\t[txtwin_pos x="220" y="352"]
\t[elseif estimate="$place1 == t.define.HI_LEFT"]
\t\t[txtwin_pos x="220" y="352"]
\t[elseif estimate="$place1 == t.define.CENTER"]
\t\t[txtwin_pos x="120" y="352"]
\t[elseif estimate="$place1 == t.define.RIGHT"]
\t\t[txtwin_pos x="40" y="352"]
\t[/if]
\t[speaker_change name="$name"]
[return]

*status_on
\t[txtwin_pos x="999" y="999"]
[return]
`;
const talkLua = `AD_MAIN_WIN_FRAME_W = 939
AD_MAIN_WIN_FRAME_H = 213
function AD_AdvMainWinFrame01(e, win_type, root_id, alpha, count, text_line, kaisou)
\tlocal frameX = tonumber(e:var("S_Mode.txtwin.x")) * 4/3
\tlocal frameY = tonumber(e:var("S_Mode.txtwin.y")) * 4/3
\tlocal text = {
\t\tx\t= 62,
\t\ty\t= 45,
\t}
\tlocal win = {
\t\tx\t= frameX,
\t\ty\t= frameY + 27,
\t}
end
`;
const ini = '[WINDOWS]\nWIDTH=1280\nHEIGHT=720\n';
module.exports = {macros, talkLua, ini};
