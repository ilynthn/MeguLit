// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const directory=/^(?:save(?:s|data|games?)?|user_?data|saved games|存档|存檔|セーブ(?:データ)?)(?:[ _.-]*\d+)?$/i;
const protectedPath=file=>String(file).split(/[\\/]/).some(name=>directory.test(name)) || /\.(sav|save|rpgsave|rvdata2|lsd)$/i.test(file);
module.exports={directory,protectedPath};
