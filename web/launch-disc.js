// SPDX-License-Identifier: GPL-3.0-or-later
/* The disc image of a boxed game (services/launch-disc.cjs): its row in 启动选项, and the way out of a start that had no disc. */
import {launchReason} from './launch-feedback.js';
const words={
 zh:{disc:'光盘镜像',none:'开游戏要插盘的话，选它的镜像，启动时会自动插好',gone:'找不到了，重新选一个吧',pick:'选镜像',change:'换一个',repick:'换个镜像',clear:'不用了',bad:'这个镜像打不开，换一个试试',
  title:'选择光盘镜像',install:'安装挂载工具',installing:'正在安装…',installFailed:'没装上，再试一次吧',support:'看厂商的说明',close:'知道了',problem:'光盘没插上',asks:'游戏在找光盘',
  saved:'选好了。关掉游戏的提示，再启动一次就行',ready:'装好了。关掉游戏，再启动一次就行'},
 en:{disc:'Disc image',none:'If the game asks for its disc, pick the image and it goes in at every start',gone:'It is no longer there. Pick it again',pick:'Pick image',change:'Change',repick:'Pick another image',clear:'Remove',bad:'This image does not open. Try another one',
  title:'Choose the disc image',install:'Install the mounting tool',installing:'Installing…',installFailed:'It was not installed. Try again',support:'See the publisher’s help',close:'Close',problem:'The disc is not in',asks:'The game wants its disc',
  saved:'Got it. Close the game’s message and start it again',ready:'Installed. Close the game and start it again'},
 ja:{disc:'ディスクイメージ',none:'ディスクが必要なゲームなら、イメージを選ぶと起動時に自動で入れます',gone:'見つかりません。選び直してください',pick:'イメージを選ぶ',change:'変更',repick:'別のイメージを選ぶ',clear:'使わない',bad:'このイメージは開けません。別のものを選んでください',
  title:'ディスクイメージを選択',install:'マウントツールをインストール',installing:'インストール中…',installFailed:'インストールできませんでした。もう一度お試しください',support:'メーカーの案内を見る',close:'閉じる',problem:'ディスクが入っていません',asks:'ゲームがディスクを探しています',
  saved:'選びました。ゲームのメッセージを閉じて、もう一度起動してください',ready:'インストールしました。ゲームを閉じて、もう一度起動してください'}
};
const copy=locale=>words[locale]||words.en,nameOf=file=>String(file).split(/[\\/]/).pop();
/* a picked image that can be mounted, '' when the picker was closed; throws DISC_… when it cannot */
async function choose({api,invoke,locale}){
 const file=await invoke('pick_patch_file',{title:copy(locale).title});
 return file?(await api('launch_disc_check',{image:file})).image:'';
}
export function discRow(locale){
 const w=copy(locale);
 return `<div class="launch-row launch-disc" data-launch-disc><span><strong>${w.disc}</strong><span data-disc-name aria-live="polite"></span></span>
  <button type="button" class="secondary" data-disc-pick></button><button type="button" class="secondary" data-disc-clear>${w.clear}</button></div>`;
}
/* nothing is kept before 保存: read() is undefined while the choice is untouched, '' when it was taken away */
export function bindDiscRow({host,disc,api,invoke,locale}){
 const w=copy(locale),name=host.querySelector('[data-disc-name]'),pick=host.querySelector('[data-disc-pick]'),clear=host.querySelector('[data-disc-clear]');
 let current=disc,changed;
 const paint=(problem='')=>{
  name.textContent=problem||(current?current.name+(current.missing?' · '+w.gone:''):w.none);
  name.title=current?.image||'';pick.textContent=current?w.change:w.pick;clear.hidden=!current;
 };
 paint();
 pick.onclick=async()=>{
  pick.disabled=true;
  try{const image=await choose({api,invoke,locale});if(image){changed=image;current={image,name:nameOf(image)};paint();}}
  catch{paint(w.bad);}
  finally{pick.disabled=false;}
 };
 clear.onclick=()=>{changed='';current=null;paint();pick.focus();};
 return {read:()=>changed};
}
export const discProblem=code=>/^(?:DISC_LAUNCH_(?:IMAGE|TOOL|MOUNT)|GAME_DISC_(?:REQUIRED|REJECTED))$/.test(code||'');
/* the next step under a message: pick the image, or install the tool. done(saved|ready) runs after it worked.
   A disc that is not accepted: the publisher's own page, where there is one (launch-disc.cjs support) */
export function discActions({dialog,code,id,api,invoke,locale,done}){
 const w=copy(locale),actions=dialog.querySelector('.dialog-actions'),line=dialog.querySelector('p'),add=(label,kind,run)=>{
  const b=document.createElement('button');b.type='button';b.className=kind;b.textContent=label;b.onclick=()=>run(b);actions.append(b);return b;};
 if(code==='GAME_DISC_REJECTED')void api('launch_disc_support',{id}).then(r=>{if(r?.support)actions.lastElementChild.before(add(w.support,'secondary',()=>api('open_source',{url:'https://visual-arts.jp/avg-support/top2.html'}).catch(()=>{})));}).catch(()=>{});
 if(code==='DISC_LAUNCH_TOOL')add(w.install,'primary',async b=>{
  b.disabled=true;b.textContent=w.installing;
  try{await api('launch_disc_install');dialog.close();done(w.ready);}
  catch{b.disabled=false;b.textContent=w.install;line.textContent=w.installFailed;}
 }).dataset.discInstall='';
 else add(code==='GAME_DISC_REQUIRED'?w.pick:w.repick,'primary',async b=>{
  b.disabled=true;
  try{const image=await choose({api,invoke,locale});if(image){await api('launch_disc_save',{id,image});dialog.close();done(w.saved);}}
  catch{line.textContent=w.bad;}
  finally{b.disabled=false;}
 }).dataset.discPick='';
}
/* the game runs, but its disc is not in (or is not the one it takes) */
export function discNotice({code,modal,locale,esc,toast,...rest}){
 const w=copy(locale),dialog=modal(`<h2>${/^GAME_/.test(code)?w.asks:w.problem}</h2><p>${esc(launchReason(code,locale))}</p><div class="dialog-actions"><button type="button" class="secondary" data-launch-close>${w.close}</button></div>`);
 dialog.querySelector('[data-launch-close]').onclick=()=>dialog.close();
 discActions({dialog,code,locale,done:toast,...rest});
 return dialog;
}
