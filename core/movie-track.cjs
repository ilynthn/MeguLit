// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-06 (#1872 WHITE ALBUM2（白色相簿2）, opening monologue 「どうしてこうなるんだろう…」: eight cards that are frames of the
   video mv01, no script line and no hook text for any of them; the art scan read them as 「ビうしてこうなるんだろう・」, 「嬉しいこどが」,
   「なのに、ビ)して、一ラなっちゃうんたろ, )、」 and those readings were translated).
   A game's seed lists such a video's lines with the times they are on the picture (source.movieTracks: {cue, skip?, lines:
   [{start, end, ja, zh?}]}, milliseconds from the video's first frame, the Japanese exactly as drawn). The script command that
   plays the video is the clock's start: its name (the cue) comes from the hook like any script string. The track then shows
   each line for its time and nothing reads the picture. It ends with its last line, when the script goes on (the next hook
   line), and, for a track that says skip: 'input', when the player's click or key skips the video.
   The clock, the timers and what showing a line means come from the owner (core/hook-native.cjs), so a replay can drive it. */
const REPEAT_MS=1500;/* the same command seen again on a second stream of the same hook is one playback */
const flat=text=>String(text||'').replace(/\s+/g,'');
class MovieTrack{
 constructor({tracks,show,clear,now=Date.now,timer=setTimeout,cancel=clearTimeout,trace=()=>{}}){
  Object.assign(this,{tracks,show,clear,now,timer,cancel,trace});this.track=null;this.index=-1;this.startedAt=0;this.handle=null;
 }
 get active(){return !!this.track;}
 list(){const all=this.tracks();return Array.isArray(all)?all:[];}
 /* the script played a video: true when a track of the running game's seed belongs to it */
 cue(name){
  const track=this.list().find(t=>t.cue===name);
  if(!track)return false;
  const now=this.now();
  if(this.track?.cue===name&&now-this.startedAt<REPEAT_MS)return true;
  this.stop('the video starts again');
  this.track=track;this.startedAt=now;this.index=-1;
  this.trace('movie track '+name+' started: '+track.lines.length+' lines');
  this.tick();return true;
 }
 tick(){
  const track=this.track;if(!track)return;
  this.handle=null;
  const at=this.now()-this.startedAt,lines=track.lines;
  const index=lines.findIndex(line=>at>=line.start&&at<line.end);
  if(index!==this.index){
   const was=this.index;this.index=index;
   if(index>=0)this.show(lines[index],track);
   else if(was>=0)this.clear('movie track: the line left the picture');
   if(this.track!==track)return;/* showing a line can end the track (the owner refused it) */
  }
  const next=lines.reduce((best,line)=>{for(const edge of [line.start,line.end])if(edge>at&&edge<best)best=edge;return best;},Infinity);
  if(next===Infinity){this.track=null;this.index=-1;this.trace('movie track '+track.cue+' ended');return;}
  this.handle=this.timer(()=>this.tick(),Math.max(1,next-at));
  this.handle?.unref?.();
 }
 stop(why){
  const track=this.track;if(!track)return false;
  if(this.handle!==null)this.cancel(this.handle);
  const shown=this.index>=0;
  this.track=null;this.index=-1;this.handle=null;
  this.trace('movie track '+track.cue+' stopped: '+why);
  if(shown)this.clear('movie track: '+why);
  return true;
 }
 /* the player's click or key on the game: only a track whose video it skips ends */
 input(){return this.track?.skip==='input'&&this.stop('the player skipped the video');}
}
/* the seed's own translation of a track line, '' when the seed leaves that line to the translator */
function translation(tracks,text){
 const key=flat(text);if(!key||!Array.isArray(tracks))return '';
 for(const track of tracks)for(const line of track.lines||[])if(flat(line.ja)===key)return line.zh||'';
 return '';
}
module.exports={MovieTrack,translation,REPEAT_MS};
