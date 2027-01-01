// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// A game that streams its archive reads a voice in blocks. A block was kept as the voice of the line on screen: 58 bytes of header,
// or 2048 bytes without an end, on lines nobody speaks (魔法使いの夜).
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const gv=require('../services/game-voice.cjs'),saved=require('../services/saved-line-voice.cjs');
const {ogg,wav}=require('./helpers/recordings.cjs');

// The first page of a real voice, as the game's first small read left it.
const HEADER=Buffer.from('4f67675300020000000000000000bb290000000000003e4a73c8011e01766f72626973000000000280bb00000000000000ee020000000000b801','hex');
const SPOKEN='「それも当然よね」',NARRATION='ほどなくして背中の悪寒は消えた。';

function temp(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-recording-')),old=process.env.MEGULIT_RUNTIME_DUMP;
 process.env.MEGULIT_RUNTIME_DUMP=path.join(dir,'dump');gv._reset();
 t.after(()=>{gv._reset();if(old===undefined)delete process.env.MEGULIT_RUNTIME_DUMP;else process.env.MEGULIT_RUNTIME_DUMP=old;fs.rmSync(dir,{recursive:true,force:true});});
 return dir;
}
/* One run: what the game read and played (file, when, its bytes) and the lines on screen. Answers what each line plays. */
function play(root,game,events,lines){
 for(const m of ['../services/runtime-dump.cjs','../services/voice-harvest.cjs'])delete require.cache[require.resolve(m)];
 const vh=require('../services/voice-harvest.cjs'),dir=vh.voiceDir(game);
 fs.mkdirSync(dir,{recursive:true});
 for(const e of events)fs.writeFileSync(path.join(dir,e.file),e.data);
 fs.writeFileSync(path.join(dir,'events.jsonl'),events.map(({data,...e})=>JSON.stringify({ms:0,bytes:data.length,crc:e.file,stopped:false,...e})+'\n').join(''));
 for(const [text,t] of lines)vh.noteLine(game,text,t);
 vh.build(game);vh.publish(root,game);
 return Object.fromEntries(lines.map(([text])=>[text,gv.find(root,text)?.data??null]));
}
const read=(file,start,data)=>({file,start,data,api:'file',raw:true,fmt:'ogg',name:'D:\\game\\data03100.hfa'});
const heard=(file,start,data,ms)=>({file,start,data,ms,api:'xaudio2'});

test('pieces of a streamed voice are nobody\'s voice, and the sound that was heard is the line\'s',t=>{
 const root=temp(t),sound=wav({seconds:2});
 const got=play(root,path.join(root,'Game'),[
  read('f00001.ogg',1000,HEADER),
  read('f00002.ogg',5000,HEADER),read('f00003.ogg',5010,ogg({pages:4}).subarray(0,2048)),heard('00001.wav',5100,sound,2000),
 ],[[NARRATION,950],[SPOKEN,5050],['次の地の文です。',9000]]);
 assert.equal(got[NARRATION],null,'the narration has no voice');
 assert.deepEqual(got[SPOKEN],sound);
});

test('a voice loaded ahead of its line is not the voice of the narration on screen',t=>{
 const root=temp(t),first=ogg({fill:1}),second=ogg({fill:2,seconds:2});
 const got=play(root,path.join(root,'Game'),[
  read('f00001.ogg',1000,first),heard('00001.wav',1050,wav({seconds:1}),1000),
  read('f00002.ogg',5050,second),heard('00002.wav',9050,wav({seconds:2}),2000),
 ],[['「最初の台詞です」',950],[NARRATION,5000],[SPOKEN,9000]]);
 assert.deepEqual(got['「最初の台詞です」'],first,'the file of a sound that was heard');
 assert.equal(got[NARRATION],null);
 assert.equal(got[SPOKEN].toString('latin1',0,4),'RIFF');
});

test('where only the files are seen, a whole one still is the line\'s voice',t=>{
 const root=temp(t),voice=ogg();
 const got=play(root,path.join(root,'Game'),[read('f00001.ogg',1000,voice)],[[SPOKEN,950]]);
 assert.deepEqual(got[SPOKEN],voice);
});

test('a piece an older version kept plays nowhere, and its line can get a real recording',t=>{
 const root=temp(t),cache=path.join(root,'data','voice-cache'),key=gv.keyOf(NARRATION);
 fs.mkdirSync(path.join(cache,'runtime'),{recursive:true});
 fs.writeFileSync(path.join(cache,'runtime',key+'.ogg'),HEADER);
 fs.writeFileSync(path.join(cache,'lines.json'),JSON.stringify({schema:1,games:{},lines:{[key]:['runtime','runtime','.ogg']}}));
 assert.equal(gv.find(root,NARRATION),null);
 assert.equal(gv.voiceState(root,NARRATION),null,'no 原声 button');
 assert.deepEqual(saved.has(root,[{text:NARRATION}]),[false]);
 fs.mkdirSync(path.join(root,'data','saved-voice'),{recursive:true});
 fs.writeFileSync(path.join(root,'data','saved-voice','7.ogg'),HEADER);
 assert.equal(saved.read(root,{kind:'file',file:'7.ogg',from:'runtime'}),null,'nor from a saved line');
 assert.equal(gv.remember(root,NARRATION,HEADER),false);
 assert.equal(gv.remember(root,NARRATION,ogg()),true);
 assert.equal(gv.find(root,NARRATION).source,'runtime');
});

test('whole: every format by its own structure, never by its size',()=>{
 const {whole}=require('../services/recording.cjs');
 const opus=Buffer.from(ogg());/* the same pages with the other codec's opening packet */
 opus.write('OpusHead',28,'latin1');opus.writeUInt16LE(312,38);
 const box=(type,n)=>{const b=Buffer.alloc(8+n);b.writeUInt32BE(8+n,0);b.write(type,4,'latin1');return b;};
 const frame=Buffer.alloc(417);frame.writeUInt32BE(0xfffb9000);// MPEG-1 Layer III, 128 kbps, 44.1 kHz
 const clips={ogg:ogg(),opus,wav:wav(),mp3:Buffer.concat([frame,frame,frame]),m4a:Buffer.concat([box('ftyp',8),box('moov',40),box('mdat',400)])};
 for(const [name,data] of Object.entries(clips)){
  assert.ok(whole(data),name);
  for(const part of [58,Math.floor(data.length/2),data.length-1])assert.equal(whole(data.subarray(0,part)),null,name+' cut at '+part);
 }
 assert.equal(whole(clips.ogg).seconds,1);
 assert.equal(whole(clips.wav).seconds,1);
 const at9=wav();at9.writeUInt16LE(0x161,20);
 assert.equal(whole(at9),null,'a codec no browser plays');
});
