// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {Reader}=require('../../services/reader.cjs');

exports.embeddedReply=async function(hooks,text,translation) {
  const reader=Object.create(Reader.prototype);
  reader.gal={hooks};
  reader.targetLanguage=()=>'zh';
  reader.localTranslation=source=>source===text?translation:'';
  let reply;
  hooks.embedReply=(id,translated)=>{reply={id,translated};};
  await reader.embedTranslate(1,text);
  return reply;
};
