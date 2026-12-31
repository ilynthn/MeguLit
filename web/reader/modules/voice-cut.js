// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-31 The line's own voice on the lookup card, drawn as a wave: what MeguLit cut by itself can be taken wider or narrower by its two
   edges before the card is made (v4.js asks value() when + Anki is pressed). Closed or left alone, nothing changes on the way of a card.
   The service names the voice (services/card-voice.cjs) and takes back only a piece of that voice.
   Choosing the range on a waveform before mining is Fushi's idea (THIRD-PARTY.md); this is written for MeguLit's card. */
(function installVoiceCut(){
 'use strict';
 const b=window.__megulitChinese;if(!b){setTimeout(installVoiceCut,200);return;}if(b.voiceCut)return;
 const T={
  zh:{open:'裁语音',play:'试听',stop:'停止',reset:'恢复自动裁好的范围',from:'起点',to:'终点',time:s=>s+' 秒',none:'这段语音读不出来'},
  en:{open:'Trim voice',play:'Play',stop:'Stop',reset:'Back to the automatic range',from:'Start',to:'End',time:s=>s+' s',none:'This voice could not be read'},
  ja:{open:'音声を切り出す',play:'試聴',stop:'停止',reset:'自動の範囲に戻す',from:'始点',to:'終点',time:s=>s+' 秒',none:'この音声は読み込めませんでした'}
 };
 const t=()=>T[window.__megulitI18n?.get?.()]||T[document.documentElement.lang?.slice(0,2)]||T.zh;
 const SHORTEST=.1,BYTES=1040000,RATES=[44100,32000,24000,16000,8000];
 const limit=(v,low,high)=>Math.min(high,Math.max(low,v));
 /* the range after one edge was moved; the edges never cross */
 const moved=(range,edge,at,total)=>edge==='from'?{...range,from:limit(at,0,range.to-SHORTEST)}:{...range,to:limit(at,range.from+SHORTEST,total)};
 /* the stretch that is drawn: the range with some of the recording on both sides, so there is always somewhere to drag to */
 const around=({from,to},total)=>{const room=Math.max(.6,(to-from)*.35);return {from:Math.max(0,from-room),to:Math.min(total,to+room)};};
 function peaks(samples,rate,view,bars){
  const out=new Float32Array(bars),step=(view.to-view.from)*rate/bars;let top=0;
  for(let i=0;i<bars;i++){let peak=0;const end=Math.min(samples.length,Math.floor((view.from*rate)+(i+1)*step));
   for(let n=Math.max(0,Math.floor(view.from*rate+i*step));n<end;n++)peak=Math.max(peak,Math.abs(samples[n]));
   out[i]=peak;top=Math.max(top,peak);}
  if(top)for(let i=0;i<bars;i++)out[i]/=top;
  return out;
 }
 /* the piece as a 16-bit mono WAV, at the best rate that still fits into one request */
 async function piece(buffer,{from,to}){
  const seconds=to-from,rate=RATES.find(r=>seconds*r*2<=BYTES)||RATES.at(-1),count=Math.round(seconds*rate);
  const offline=new OfflineAudioContext(1,count,rate),source=offline.createBufferSource();source.buffer=buffer;source.connect(offline.destination);source.start(0,from,seconds);
  const samples=(await offline.startRendering()).getChannelData(0),wav=new DataView(new ArrayBuffer(44+count*2)),fade=Math.min(count,Math.round(rate*.01));
  const word=(at,text)=>{for(let i=0;i<text.length;i++)wav.setUint8(at+i,text.charCodeAt(i));};
  word(0,'RIFF');wav.setUint32(4,36+count*2,true);word(8,'WAVEfmt ');wav.setUint32(16,16,true);wav.setUint16(20,1,true);wav.setUint16(22,1,true);
  wav.setUint32(24,rate,true);wav.setUint32(28,rate*2,true);wav.setUint16(32,2,true);wav.setUint16(34,16,true);word(36,'data');wav.setUint32(40,count*2,true);
  for(let i=0;i<count;i++){const edge=Math.min(1,i/fade,(count-1-i)/fade);wav.setInt16(44+i*2,Math.round(limit(samples[i]*edge,-1,1)*32767),true);}
  const bytes=new Uint8Array(wav.buffer);let text='';for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(text);
 }
 const node=(tag,name,parent)=>{const n=document.createElement(tag);if(name)n.className=name;parent?.append(n);return n;};
 const icon=path=>'<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+path+'</svg>';
 const WAVE=icon('<path d="M4 10v4M8 6v12M12 9v6M16 4v16M20 10v4"/>'),PLAY=icon('<path d="M8 5.5v13l10.5-6.5z"/>'),STOP=icon('<rect x="6.5" y="6.5" width="11" height="11" rx="1"/>'),RESET=icon('<path d="M4.5 12a7.5 7.5 0 1 0 2.4-5.5M4.5 4.5v4h4"/>');
 let audio=null;const context=()=>audio??=new AudioContext();

 b.voiceCut=(card,{args,anki,request,shot,volume})=>{
  card.querySelector('.megulit-voice-cut-button')?.remove();card.querySelector('.megulit-voice-cut')?.remove();card.classList.remove('megulit-card-voiced');
  let strip=null,voice=null,buffer=null,range=null,own=null,view=null,playing=null,finish=()=>{};
  const button=node('button','megulit-voice-cut-button');button.type='button';button.innerHTML=WAVE;button.title=t().open;button.setAttribute('aria-label',t().open);button.setAttribute('aria-expanded','false');
  const ask=async peek=>request('ankiVoice',{...args,screenshotId:(await shot?.())?.id,...(peek&&{peek})},20000);
  /* offered only for a line that has a voice. One still being spoken when the card opened is found a little later. */
  const look=async(waits=[4000])=>{
   const found=await ask(true).catch(()=>null);if(!card.isConnected||button.isConnected)return;
   if(found?.voiced){if(anki.isConnected&&anki.dataset.state!=='done'){anki.before(button);card.classList.add('megulit-card-voiced');}}
   else if(found&&waits.length)setTimeout(()=>{if(card.isConnected)look(waits.slice(1));},waits[0]);
  };
  const changed=()=>!!range&&(Math.abs(range.from-own.from)>.005||Math.abs(range.to-own.to)>.005);
  const stop=()=>{const source=playing;playing=null;if(source){source.onended=null;try{source.stop();}catch{}}finish();};
  function paint(){
   if(!strip||!range)return;
   const {canvas,edges,shade,time,reset}=strip.parts,width=canvas.clientWidth,height=canvas.clientHeight;if(!width)return;
   const scale=devicePixelRatio||1,g=canvas.getContext('2d');canvas.width=Math.round(width*scale);canvas.height=Math.round(height*scale);g.scale(scale,scale);
   const bars=Math.floor(width/3),values=peaks(buffer.getChannelData(0),buffer.sampleRate,view,bars),at=s=>(s-view.from)/(view.to-view.from);
   g.fillStyle=getComputedStyle(canvas).color;
   for(let i=0;i<bars;i++){const x=(i+.5)/bars,inside=x>=at(range.from)&&x<=at(range.to),h=Math.max(2,values[i]*(height-8));g.globalAlpha=inside?.95:.3;g.fillRect(i*3,(height-h)/2,2,h);}
   for(const edge of ['from','to']){const n=edges[edge];n.style.left=at(range[edge])*100+'%';n.setAttribute('aria-valuemax',buffer.duration.toFixed(2));n.setAttribute('aria-valuenow',range[edge].toFixed(2));n.setAttribute('aria-valuetext',t().time(range[edge].toFixed(2)));}
   shade.style.left=at(range.from)*100+'%';shade.style.width=(at(range.to)-at(range.from))*100+'%';
   time.textContent=t().time((range.to-range.from).toFixed(1));reset.disabled=!changed();
  }
  const move=(edge,at)=>{stop();range=moved(range,edge,at,buffer.duration);paint();};
  function play(){
   if(playing){stop();return;}
   const {button:control,head}=strip.parts,ctx=context(),source=ctx.createBufferSource(),gain=ctx.createGain(),{from,to}=range,level=Number(volume?.());
   ctx.resume?.();gain.gain.value=Number.isFinite(level)?limit(level,0,1):.9;source.buffer=buffer;source.connect(gain).connect(ctx.destination);
   const started=ctx.currentTime;let frame=0;
   finish=()=>{cancelAnimationFrame(frame);head.hidden=true;control.innerHTML=PLAY;control.title=t().play;control.setAttribute('aria-label',t().play);finish=()=>{};};
   const step=()=>{if(playing!==source)return;if(!card.isConnected){stop();return;}head.style.left=limit((from+ctx.currentTime-started-view.from)/(view.to-view.from),0,1)*100+'%';frame=requestAnimationFrame(step);};
   playing=source;source.onended=()=>{if(playing===source){playing=null;finish();}};source.start(0,from,to-from);
   head.hidden=false;control.innerHTML=STOP;control.title=t().stop;control.setAttribute('aria-label',t().stop);step();
  }
  function build(){
   strip=node('div','megulit-voice-cut');strip.setAttribute('role','group');strip.setAttribute('aria-label',t().open);
   const control=node('button','megulit-voice-cut-play',strip);control.type='button';control.innerHTML=PLAY;control.title=t().play;control.setAttribute('aria-label',t().play);control.onclick=play;
   const wave=node('div','megulit-voice-cut-wave',strip),canvas=node('canvas','',wave),shade=node('i','megulit-voice-cut-range',wave),head=node('i','megulit-voice-cut-head',wave);head.hidden=true;
   const edges={};
   for(const edge of ['from','to']){
    const n=edges[edge]=node('span','megulit-voice-cut-edge',wave);n.dataset.edge=edge;n.tabIndex=0;n.setAttribute('role','slider');n.setAttribute('aria-label',t()[edge]);n.setAttribute('aria-valuemin','0');
    n.onpointerdown=down=>{
     if(down.button)return;down.preventDefault();down.stopPropagation();n.focus({preventScroll:true});n.setPointerCapture(down.pointerId);
     const box=wave.getBoundingClientRect(),grip=down.clientX-n.getBoundingClientRect().left-n.offsetWidth/2;
     n.onpointermove=e=>move(edge,view.from+(e.clientX-grip-box.left)/box.width*(view.to-view.from));
     /* let go: the stretch follows the range, so an edge at the border can be taken further with the next drag */
     n.onpointerup=n.onpointercancel=()=>{n.onpointermove=n.onpointerup=n.onpointercancel=null;view=around(range,buffer.duration);paint();};
    };
    n.onkeydown=e=>{
     const by=e.shiftKey?.1:.02,to={ArrowLeft:range[edge]-by,ArrowDown:range[edge]-by,ArrowRight:range[edge]+by,ArrowUp:range[edge]+by,Home:0,End:buffer.duration}[e.key];
     if(e.key===' '||e.key==='Enter'){e.preventDefault();e.stopPropagation();play();return;}
     if(to===undefined)return;
     e.preventDefault();e.stopPropagation();move(edge,to);view=around(range,buffer.duration);paint();
    };
   }
   const time=node('span','megulit-voice-cut-time',strip),reset=node('button','megulit-voice-cut-reset',strip);
   reset.type='button';reset.innerHTML=RESET;reset.title=t().reset;reset.setAttribute('aria-label',t().reset);
   reset.onclick=()=>{stop();range={...own};view=around(range,buffer.duration);paint();};
   strip.parts={button:control,canvas,shade,head,edges,time,reset};
   card.querySelector('header').after(strip);
   new ResizeObserver(paint).observe(canvas);
  }
  button.onclick=async()=>{
   if(strip){stop();strip.hidden=!strip.hidden;button.setAttribute('aria-expanded',String(!strip.hidden));paint();return;}
   button.disabled=true;
   try{
    voice=await ask();if(!card.isConnected)return;
    const bytes=Uint8Array.from(atob(voice.data),c=>c.charCodeAt(0));
    buffer=await new OfflineAudioContext(1,1,44100).decodeAudioData(bytes.buffer);if(!card.isConnected)return;
    own={from:voice.from??0,to:Math.min(buffer.duration,voice.to??buffer.duration)};range={...own};view=around(range,buffer.duration);
    build();button.setAttribute('aria-expanded','true');paint();
   }catch{voice=null;button.title=t().none;button.setAttribute('aria-label',t().none);return;}
   button.disabled=false;
  };
  return {
   /* asked once the card is drawn and its word is there (v4.js): the voice never holds up a lookup */
   look:()=>{look();},
   /* the piece for the card, or undefined while the automatic range stands */
   value:async()=>{stop();return voice&&changed()?{id:voice.id,data:await piece(buffer,range)}:undefined;},
   done:()=>{stop();button.remove();strip?.remove();card.classList.remove('megulit-card-voiced');}
  };
 };
 Object.assign(b.voiceCut,{moved,around,peaks,piece});
 const style=document.createElement('style');style.id='megulit-voice-cut-style';style.textContent=`
 .megulit-selection-card .megulit-voice-cut-button{flex:none}
 .megulit-voice-cut{display:grid;grid-template-columns:28px minmax(0,1fr) auto 28px;align-items:center;gap:12px;padding:12px 16px 0;color:var(--mgc-ink,#f3efe8)}
 .megulit-voice-cut[hidden]{display:none}
 .megulit-voice-cut>button{all:unset;box-sizing:border-box;width:28px;height:28px;display:inline-flex;align-items:center;justify-content:center;border:1px solid var(--mgc-glass-line,rgb(255 255 255/.16));border-radius:50%;background:var(--mgc-glass,rgb(255 255 255/.06));box-shadow:var(--mgc-glass-shadow,none);color:var(--mgc-ink-2,#cfc8bd);cursor:pointer;transition:opacity .16s,background-color .16s}
 .megulit-voice-cut>button:hover:not(:disabled){border-color:var(--mgc-glass-line-hot,rgb(255 255 255/.3));background:var(--mgc-glass-hot,rgb(255 255 255/.12));color:var(--mgc-ink,#f3efe8)}
 .megulit-voice-cut>button:focus-visible,.megulit-voice-cut-edge:focus-visible{outline:1px solid var(--mgc-gold,#d6a434);outline-offset:2px}
 .megulit-voice-cut>button:disabled{opacity:0;pointer-events:none}
 .megulit-voice-cut svg{width:14px;height:14px}
 .megulit-voice-cut-wave{position:relative;height:44px;touch-action:none}
 .megulit-voice-cut-wave canvas{display:block;width:100%;height:100%;color:var(--mgc-ink,#f3efe8)}
 .megulit-voice-cut-range{position:absolute;inset-block:0;border-radius:4px;background:color-mix(in srgb,var(--mgc-gold,#d6a434) 12%,transparent);pointer-events:none}
 .megulit-voice-cut-head{position:absolute;inset-block:4px;width:1px;background:var(--mgc-ink,#fff);pointer-events:none}
 .megulit-voice-cut-head[hidden]{display:none}
 .megulit-voice-cut-edge{position:absolute;inset-block:0;width:20px;margin-left:-10px;border-radius:4px;cursor:var(--mg-cursor-resize-ew,ew-resize)}
 .megulit-voice-cut-edge::before{content:"";position:absolute;inset-block:0;left:9px;width:2px;border-radius:1px;background:var(--mgc-gold,#d6a434)}
 .megulit-voice-cut-edge::after{content:"";position:absolute;top:50%;left:6px;width:8px;height:16px;margin-top:-8px;border-radius:4px;background:var(--mgc-gold,#d6a434)}
 .megulit-voice-cut-time{font:500 12px/16px var(--mgc-ui,"Segoe UI Variable","Segoe UI",sans-serif);font-variant-numeric:tabular-nums;color:var(--mgc-ink-2,#cfc8bd);white-space:nowrap}`;
 document.head.append(style);
})();
