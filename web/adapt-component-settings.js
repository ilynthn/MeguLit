// SPDX-License-Identifier: GPL-3.0-or-later
const words = {
 zh:{title:'游戏适配组件', early:'抢先收适配更新', earlyHelp:'先收到还在测试的适配组件，包括钩子和插件；出了问题会自动退回', empty:'尚未安装适配组件包', all:'此引擎的所有作品', official:'MeguLit 官方镜像', local:'本地签名包',
  applied:'已应用', ready:'下次启动时应用', disabled:'已停用', 'rolled-back':'已自动回滚',
  enable:'启用', disable:'停用', next:'更改将在下次启动游戏时生效', retry:'重试'},
 en:{title:'Game adaptation components', early:'Early adaptation updates',
  earlyHelp:'Get adaptation components still in testing, hooks and plugins included. One that fails is rolled back automatically',
  empty:'No adaptation components installed', all:'All games using this engine',
  official:'MeguLit official mirror', local:'Locally installed signed package', applied:'Applied', ready:'Ready for next launch',
  disabled:'Disabled', 'rolled-back':'Rolled back', enable:'Enable', disable:'Disable', next:'Changes take effect the next time the game starts', retry:'Retry'},
 ja:{title:'ゲーム適応コンポーネント', early:'適応アップデートを先行受信',
  earlyHelp:'テスト中の適応コンポーネント（フックやプラグインを含む）を先に受け取ります。問題があれば自動で元に戻ります',
  empty:'インストール済みのコンポーネントはありません', all:'このエンジンを使うすべての作品',
  official:'MeguLit 公式ミラー', local:'ローカルの署名済みパッケージ', applied:'適用済み', ready:'次回起動時に適用',
  disabled:'無効', 'rolled-back':'自動でロールバック済み', enable:'有効にする', disable:'無効にする', next:'変更はゲームの次回起動時に反映されます', retry:'再試行'}
};

export function mountAdaptComponents({form, api, locale, toast, failed}) {
 const w=words[locale], panel=document.createElement('section'), title=document.createElement('h3'), list=document.createElement('div');
 panel.className='panel';panel.dataset.adaptComponents='';title.className='panel-title';title.textContent=w.title;
 list.setAttribute('aria-live','polite');panel.append(title,earlyRow(),list);form.querySelector('.settings-page').before(panel);
 // Maintainer 12-01: testers join by choice; test-channel releases (native components first) reach only them.
 function earlyRow() {
  const row=document.createElement('label'), description=document.createElement('span'), label=document.createElement('span'), help=document.createElement('small'), toggle=document.createElement('input');
  row.className='settings-row';description.className='setting-description';label.className='settings-label';help.className='settings-help';
  label.textContent=w.early;help.textContent=w.earlyHelp;toggle.type='checkbox';toggle.className='switch';toggle.dataset.adaptEarly='';toggle.disabled=true;
  toggle.setAttribute('aria-label',w.early);description.append(label,help);row.append(description,toggle);
  api('adapter_components_channel',{}).then(state=>{toggle.checked=state?.test===true;toggle.disabled=false;}).catch(()=>{toggle.disabled=false;});
  toggle.addEventListener('change',async event=>{
   event.stopPropagation();
   const test=toggle.checked;toggle.disabled=true;
   try {await api('adapter_components_channel',{test});} catch {toggle.checked=!test;toast(failed);} finally {toggle.disabled=false;}
  });
  return row;
 }
 function button(text,action) {
  const element=document.createElement('button');element.type='button';element.className='secondary';
  element.textContent=text;element.onclick=action;return element;
 }
 async function load() {
  try {
   const rows=await api('adapter_components_status',{});
   if(!panel.isConnected)return;
   list.replaceChildren();
   if(!rows.length){list.textContent=w.empty;return;}
   for(const pack of rows) {
    const row=document.createElement('div'), description=document.createElement('span'), label=document.createElement('span'), detail=document.createElement('small');
    row.className='settings-row';description.className='setting-description';label.className='settings-label';detail.className='settings-help';
    label.textContent=pack.work ? pack.work.title+' ('+pack.work.vndb+')' : w.all;
    detail.textContent=[pack.engine, 'v'+pack.version, w[pack.source], w[pack.state]].join(' · ');
    const enabled=pack.state==='disabled';
    const toggle=button(enabled?w.enable:w.disable,async()=>{
     toggle.disabled=true;
     try {
      await api('adapter_component_enable',{engine:pack.engine,vndb:pack.work?.vndb,enabled});
      toast(w.next);await load();
     } catch {toggle.disabled=false;toast(failed);}
    });
    toggle.setAttribute('aria-label',[toggle.textContent,label.textContent,pack.engine].join(' · '));
    description.append(label,detail);row.append(description,toggle);list.append(row);
   }
  } catch {
   if(panel.isConnected)list.replaceChildren(document.createTextNode(failed+' '),button(w.retry,load));
  }
 }
 return load();
}
