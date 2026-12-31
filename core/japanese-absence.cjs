// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const path=require('node:path');
const absentReasons=new Set(['NO_JAPANESE_TEXT','chinese-only','steam-language-pack','PAZ_CHINESE_ONLY','LIVEMAKER_CHINESE_ONLY',
  'PAZ_ENGLISH_ONLY','PAZ_NO_JAPANESE','WAD_NO_JAPANESE']);
function summarize({script={},restore={},presence={},engine='',release=''}) {
  const evidence=[script.status,script.error,script.reason,restore.state,restore.reason].filter(x=>absentReasons.has(x));
  const available=['already','restorable','applied','imported'].includes(restore.state) || ['native-japanese','ready'].includes(script.status);
  const absent=available?false:evidence.length?true:presence.japanese===true?false:null;
  return {absent,evidence:[...new Set(evidence)],engine:script.engine||restore.engine||engine,release};
}
function inspect(root,db,row) {
  const dir=path.dirname(row.executable),original=JSON.parse(row.original||'{}');
  const script=require('../services/store.cjs').readJSON(path.join(root,'data/config/original-text.json'))?.[row.id]||{};
  const restore=require('./japanese-restore.cjs').detect(dir,require('../services/japanese-restore-options.cjs').forExecutable(row.executable));
  const presence=require('../services/japanese-presence.cjs').verdict(root,db,row.id);
  return summarize({script,restore,presence,engine:original.library?.engine||'',release:original.library?.release||row.source||''});
}
module.exports={inspect,summarize};
