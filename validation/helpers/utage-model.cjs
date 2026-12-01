// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'), os=require('node:os'), path=require('node:path');
const reader=require('../../services/original-engines/utage.cjs');
const {serializedFile,monoBook,monoChapter}=require('./utage-book.cjs');
const sample=require('../../engine/tests/utage.json');

function install(root) {
  const dir=path.join(root,'game','Demo_Data');
  fs.mkdirSync(path.join(dir,'Managed'),{recursive:true});
  fs.writeFileSync(path.join(dir,'Managed','Utage.dll'),'');
  fs.writeFileSync(path.join(dir,'resources.assets'),serializedFile([
    monoBook('story.book', sample.scenes.map(s=>[s.name,s.rows])),
    monoChapter('settings.chapter', sample.settings.map(s=>[s.name,s.rows]))
  ]));
  return path.dirname(dir);
}
function dump(root) {
  const dir=install(root);
  return reader.semanticScenes?.(dir) || reader.scenes(dir).map(s=>({
    name:s.name,records:reader.parse(s.read()).lines.map(text=>({text})),choices:[]
  }));
}
if(require.main===module){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'utage-contract-'));
  try{process.stdout.write(JSON.stringify(dump(root)));}finally{fs.rmSync(root,{recursive:true,force:true});}
}
module.exports={install,dump};
