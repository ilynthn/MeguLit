// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), vm = require('node:vm');
const {profileFor} = require('../core/profiles/index.cjs');
const {HookNative} = require('../core/hook-native.cjs');
const scripts = require('../services/script-model.cjs');

function hooks(t, profile) {
  const h = new HookNative({native:__dirname, hook:__dirname}, () => {}, () => {}, () => 5000);
  clearInterval(h.timer);
  t.after(() => clearTimeout(h.choiceTimer));
  h.profile = profile;
  h.enabled = true;
  h.trace = h.locateChoices = () => {};
  return h;
}

const higurashi = [
  ['HigurashiEp02.exe','ddccddb5679519199196854fe5020c73c79bcceceb3125c674dc1bfbbcbbb75c'],
  ['HigurashiEp03.exe','48b88e266609ebf9ef3bb1723f581db30d14408f3458a987f53908abd3827f1f'],
  ['HigurashiEp04.exe','5eb067e1d166e86f2937bf104683fd12dba2adde186d8e997fd902ca04bb8d9a'],
  ['HigurashiEp05.exe','38a8d159a3e33afc47a84662db2e1b6ecc1f5920d56197e1bc83b40584869775'],
  ['HigurashiEp06.exe','2fcda84572dde78ffc0370c6f20cb8db19e14a4d2507d04f492febf444d46735'],
  ['HigurashiEp07.exe','88967161f3bc590ce9b59b9e4da3784471dc60b9198d5ba9921fff76ced88732'],
  ['HigurashiEp08.exe','6e270fef68784329bac1b2ae3f36a141b1585945e1e08e52c2bddedec663a6e2'],
  ['HigurashiEp10.exe','ecccc7721046cba94d763156a2c96f8f703500b8b01c1b07d5dd9611ee7468d6'],
];

for (const [exe, exeSha256] of higurashi) test(exe + ' keeps a quoted title in narration and restores menu order', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'reading-seed-'));
  t.after(() => fs.rmSync(root, {recursive:true, force:true}));
  const game = path.join(root, 'game'), file = path.join(game, exe);
  const dir = path.join(game, path.parse(exe).name + '_Data', 'StreamingAssets', 'Scripts');
  fs.mkdirSync(dir, {recursive:true});
  const line = '本の題は「海」';
  fs.writeFileSync(path.join(dir, 'scene.txt'), [
    'OutputLine(NULL,"' + line + '",NULL,NULL,Line_Normal);',
    'Item[0]="進む"; Item[1]="戻る"; Select(2,Item);',
    'if(LoadValueFromLocalWork(SelectResult)==0){CallSection("next");}',
    'if(LoadValueFromLocalWork(SelectResult)==1){CallSection("back");}'
  ].join('\n'));
  const input = {engine:'Unity', exe:file};
  assert.equal(profileFor(input).source.scriptReading, false);
  const h = hooks(t, profileFor({...input, exeSha256}));
  await scripts.bind(h, root, file, h.profile);
  assert.equal(h.semanticBinding.id, 'higurashi');
  h.sourcePage({type:'hookSource', sourceName:'MeguLitHigurashi', text:line,
    higurashiGeneration:1, higurashiMode:0, higurashiLanguage:1});
  const bridge = {galStatus(){}};
  const document = {documentElement:{}, head:{append(){}}, createElement:() => ({})};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../web/reader/modules/hook-reader.js'), 'utf8'),
    {document, window:{__megulitChinese:bridge}, MutationObserver:class { observe() {} }});
  const shown = bridge.splitDialogue(h.state.hookSource, h.state);
  assert.deepEqual([shown.name, shown.text], ['', line]);
  h.emitSource('戻る\n進む', 'live', '', 0, {type:'hookSource'});
  assert.equal(h.state.hookSource, line);
  assert.deepEqual(h.state.hookChoices?.items.map(o => [o.text, o.target]), [['進む','next'], ['戻る','back']]);
});

test('Umineko EP1 keeps the speaker out of the line and binds the selected script labels', t => {
  const input = {engine:'NScripter', exe:'うみねこのなく頃に.exe'};
  const exeSha256 = '7bd024621f91d3d30c8c7598472d25e00bf0e1d3d6a54eca9d88eef7cfba1034';
  assert.equal(profileFor({...input, exeSha256:'a'.repeat(64)}).source.scriptReading, false);
  const h = hooks(t, profileFor({...input, exeSha256}));
  assert.equal(h.profile.source.scriptSpeakerCommentPrefix, ';＜');
  const text = '朝だ。', readings = [{start:0, end:1, reading:'あさ'}];
  const options = [{text:'はい', target:'*yes'}, {text:'いいえ', target:'*no'}];
  const records = [
    {kind:'speaker-name', text:'葵'},
    {kind:'dialogue', text, speaker:'葵', readings},
    ...options.map(o => ({...o, kind:'choice', choiceGroup:'branch'}))
  ].map((r,index) => ({...r,index,id:'row'+index}));
  h.setScriptModel([{records, choices:[{id:'branch', after:1, options}]}]);
  const emit = value => h.emitSource(value, 'live', '', 0, {type:'hookSource'});
  emit('葵\n' + text);
  assert.deepEqual([h.state.hookSource, h.state.hookSpeaker, h.state.hookSourceReadings], [text, '葵', readings]);
  emit('いいえ\nはい');
  assert.equal(h.state.hookSource, text);
  assert.deepEqual(h.state.hookChoices?.items.map(o => o.target), ['*yes', '*no']);
});
