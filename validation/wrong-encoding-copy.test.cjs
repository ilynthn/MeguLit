// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2027-01-01 Fate/stay night REMASTERED: after a restart our first line came up and then went away for good. The game decodes its UTF-8
   script a second time with the system code page, and that copy (「縺昴ｌ縺ｯ…」) arrives on another context of the chosen hook. Three
   seconds after the last line the bridge took it for the context of a new chapter and moved there; the reader then held a line nothing
   on the screen shows, and put ours away. The same copies also went out as possible choices, and looking for them on the screen
   held the first line back for two seconds. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const root=path.join(__dirname,'..'),sanity=require('../core/text-sanity.cjs');
const {compileRoslyn}=require('./helpers/roslyn-compile.cjs');

test('the same line decoded wrong never takes the place of the stream that is read',{skip:process.platform!=='win32'&&'Windows only'},t=>{
 const work=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-wrong-encoding-'));
 t.after(()=>fs.rmSync(work,{recursive:true,force:true}));
 const exe=path.join(work,'replay.exe');
 compileRoslyn(['/nologo','/codepage:65001','/langversion:5','/main:WrongEncodingReplay','/out:'+exe,
  ...['System','System.Core','System.Drawing','System.Web.Extensions','System.Windows.Forms'].map(f=>'/reference:'+f+'.dll'),
  ...['HookBridge','CaptureSchedule','EmbedTextPolicy','HookSourceFrames','WaitRenderHook','HookTarget','HookSignature','TextPathCanary','GpuHideLayer'].map(f=>path.join(process.env.MEGULIT_BRIDGE_SOURCES||root,'native',f+'.cs')),
  path.join(__dirname,'helpers','WrongEncodingReplay.cs')]);
 const r=spawnSync(exe,[],{cwd:work,encoding:'utf8',windowsHide:true,timeout:60000});
 assert.equal(r.status,0,r.stderr||String(r.error));
 assert.deepEqual(r.stdout.trim().split(/\r?\n/).map(l=>JSON.parse(l)),[
  {step:'first line',chosen:'right',source:'　それは、稲妻のような切っ先だった。',other:''},
  {step:'its wrong copy at once',chosen:'right',source:'',other:''},
  {step:'its wrong copy',chosen:'right',source:'',other:''},
  {step:'second line',chosen:'right',source:'　心臓を串刺しにせんと迫る。',other:''},
  {step:'another wrong copy',chosen:'right',source:'',other:''},
  {step:'another wrong copy',chosen:'right',source:'',other:''},
  {step:'another wrong copy',chosen:'right',source:'',other:''},
  {step:'a new chapter',chosen:'chapter',source:'　それは、昨日のことのように思い出せる。',other:''},
  {step:'wrong copy first',chosen:'',source:'',other:''},
  {step:'then the line',chosen:'right',source:'　それは、稲妻のような切っ先だった。',other:''},
 ]);
});

test('a wide hook keeps the noise the game writes itself, and loses a line the game decoded wrong',()=>{
 for(const t of ['縲縺昴ｌ縺ｯ縲∫ｨｲ螯ｻ縺ｮ繧医≧縺ｪ蛻・▲蜈医','縺｣縺溘・','邵ｲﾂ邵ｺ譏ｴ・檎ｸｺ・ｯ邵ｲ竏ｫ・ｨ','銆銇濄倢銇紝绋插'])assert.equal(sanity.misdecoded(t),true,t);
 for(const t of ['糸が縺れて、解けない。','縺れに縺れた話だ。','『二十Aﾅ像ナッテ初y(VQｳッテノハ、今日日ソウソウイ梗WfA繙ャナイカナ？』','　それは、稲妻のような切っ先だった。',''])assert.equal(sanity.misdecoded(t),false,t);
});

/* 2027-01-02, the same game: a short line has one or two kana only, and its copy was still read, annotated and translated. */
test('a short line decoded wrong is told from a short line that is right',()=>{
 const wrong=(t,codec)=>new TextDecoder(codec).decode(new TextEncoder().encode(t)).replace(/\ufffd+/g,codec==='gbk'?'\ufffd':'・');
 for(const t of ['え？','あの……','「違う」','　否。','そう、夢だ。','「問おう、貴方が私のマスターか」','　音もない。','身体は剣で出来ている。'])
  for(const codec of ['shift_jis','gbk'])assert.equal(sanity.misdecoded(wrong(t,codec)),true,t+' → '+wrong(t,codec));
 for(const t of ['「縲悟小蝟壹↓蠕薙＞蜿ゆｸ翫＠縺溘・','縲蜷ｦ縲ら岼蜑阪↓','髻ｳ縺ｯ驪ｼ縲・'])assert.equal(sanity.misdecoded(t),true,t);
 for(const t of ['え？','……','「……」','ん','ッ‥‥ウ‥‥','縺れた','舌が縺れる','足が縺れて……','縺れ合う','繧繝','繧繝彩色の襖','ｱﾊﾊ','OK?','「Never mind.」','銀・鉄・銅'])assert.equal(sanity.misdecoded(t),false,t);
 assert.equal(sanity.garbledSource('縺茨ｼ・',{controls:false}),true);
});
