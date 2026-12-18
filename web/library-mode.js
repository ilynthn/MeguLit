// SPDX-License-Identifier: GPL-3.0-or-later
export async function openPlayReader({api,invoke,wait}){
 if((await api('reader_status')).libraryOnly)return false;
 await invoke('reader_open',{background:true});
 if((await api('reader_status')).libraryOnly)return false;
 if(wait)await wait();
 return true;
}
/* 2026-12-18 (owner: 阅读层窗口第一次需要时才建) at start and when learning mode is switched on: the window bridge alone holds the
   hotkeys and binds the remembered game; the reader window is made the first time a key or a game needs it (services/reader.cjs) */
export async function standbyPlayReader({api,invoke,wait}){
 if((await api('reader_status')).libraryOnly)return false;
 await invoke('reader_standby');
 if((await api('reader_status')).libraryOnly)return false;
 if(wait)await wait();
 return true;
}
