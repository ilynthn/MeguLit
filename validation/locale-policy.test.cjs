require('./helpers/test-tmp.cjs');/* local runs keep temp files off C: (MEGULIT_TEST_TMP) */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {chineseSystem4Patch}=require('../core/locale-policy.cjs'),{useJapanese,josouOriginal}=require('../services/locale-launch.cjs');
function fixture(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-locale-policy-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));const exe=path.join(dir,'Game.exe'),pe=Buffer.alloc(128);pe.writeUInt16LE(0x5a4d);pe.writeUInt32LE(64,60);pe.writeUInt32LE(0x4550,64);pe.writeUInt16LE(0x14c,68);fs.writeFileSync(exe,pe);return {dir,exe,ini:path.join(dir,'AliceStart.ini')};}
test('automatic Japanese launch excludes an explicit GBK System4 Chinese patch and preserves manual overrides',t=>{const {exe,ini}=fixture(t);fs.writeFileSync(ini,Buffer.concat([Buffer.from('GameName = "Rance01 '),Buffer.from('bababbafb0e6','hex'),Buffer.from('"\r\nCodeName="Rance01.ain"')]));assert.equal(chineseSystem4Patch(exe),true);assert.equal(useJapanese({}, {localeAutoJapanese:true},exe),false);assert.equal(useJapanese({localeMode:'japanese'},{},exe),true);assert.equal(useJapanese({localeJapanese:true},{},exe),true);assert.equal(useJapanese({localeMode:'off',localeJapanese:true},{},exe),false);});
test('ordinary Japanese System4 games and unrelated translated library names retain automatic Japanese launch',t=>{const {exe,ini}=fixture(t);fs.writeFileSync(ini,'GameName="Rance01"\r\n; 汉化组 comment is not the engine title');assert.equal(chineseSystem4Patch(exe),false);assert.equal(useJapanese({title:'兰斯 中文版'},{localeAutoJapanese:true},exe),true);assert.equal(useJapanese({},{localeAutoJapanese:false},exe),false);fs.unlinkSync(ini);assert.equal(chineseSystem4Patch(exe),false);});
test('UTF-8 explicit patch declarations work, oversized configurations are not read',t=>{const {exe,ini}=fixture(t);fs.writeFileSync(ini,'GameName="兰斯01汉化版"');assert.equal(chineseSystem4Patch(exe),true);fs.writeFileSync(ini,'GameName="中文版"\n'+'x'.repeat(65536));assert.equal(chineseSystem4Patch(exe),false);});
test('the missing-child check applies only to the Josou Sanmyaku game executable with its title asset',t=>{
 const {dir}=fixture(t),exe=path.join(dir,'女装山脈.exe');
 assert.equal(josouOriginal(exe),false);
 fs.mkdirSync(path.join(dir,'pac'));
 fs.writeFileSync(path.join(dir,'pac','jyosou.ico'),'fixture');
 assert.equal(josouOriginal(exe),true);
 for(const other of ['女装山脉cn1.1.exe','女装山脈_エンジン設定.exe','other.exe'])
  assert.equal(josouOriginal(path.join(dir,other)),false);
});
