// SPDX-License-Identifier: GPL-3.0-or-later
export const defaults = Object.freeze({
  mode:'page-ltr', cover:true, click:false, reverse:false, animation:true, auto:false, interval:5, speed:1,
  doubleZoom:true, holdZoom:true, zoomAt:'pointer', widthLimit:true, info:false, systemBars:true,
  favoriteGesture:'off', preload:4, pageNumber:true, brightness:100, contrast:100, saturation:100, invert:false
});
const modes=['page-ltr','page-rtl','page-down','flow-ltr','flow-rtl','flow-down','double-ltr','double-rtl'];
const choices={mode:modes,zoomAt:['pointer','center'],favoriteGesture:['off','right','middle']};
const ranges={interval:[2,30,1],speed:[.25,3,.25],preload:[0,12,1],brightness:[60,150,5],contrast:[60,180,5],saturation:[0,160,5]};
const storageKey='megulit-pdf-reader-settings';

const strings={
  zh:{settings:'阅读设置',personal:'仅对此书使用自定义设置',mode:'阅读模式',modes:['画廊 · 从左到右','画廊 · 从右到左','画廊 · 从上到下','连续 · 从左到右','连续 · 从右到左','连续 · 从上到下','双页 · 从左到右','双页 · 从右到左'],cover:'第一页单独显示',click:'点击页边翻页',reverse:'反转点击翻页',animation:'翻页动效',auto:'自动翻页',interval:'自动翻页间隔',speed:'鼠标滚动速度',doubleZoom:'双击缩放',holdZoom:'长按缩放',zoomAt:'长按缩放位置',pointer:'按压位置',center:'画面中心',widthLimit:'限制纵向连续阅读的图片宽度',info:'显示时间和电量',systemBars:'显示系统栏',favoriteGesture:'快速收藏图片',off:'不启用',right:'右键',middle:'鼠标中键',preload:'预加载页数',pageNumber:'显示页码',image:'图片处理',brightness:'亮度',contrast:'对比度',saturation:'饱和度',invert:'反色',resetImage:'恢复原图',favorites:'图片收藏',favorite:'收藏当前页',saved:'已收藏',empty:'还没有收藏图片',remove:'移除',download:'下载',failed:'无法保存图片',seconds:'秒',pages:'页'},
  ja:{settings:'閲覧設定',personal:'この本専用の設定を使う',mode:'閲覧モード',modes:['ページ · 左から右','ページ · 右から左','ページ · 上から下','連続 · 左から右','連続 · 右から左','連続 · 上から下','見開き · 左から右','見開き · 右から左'],cover:'最初のページを 1 枚で表示',click:'端をクリックしてページを送る',reverse:'クリック方向を反転',animation:'ページ切り替えアニメーション',auto:'自動ページ送り',interval:'自動ページ送りの間隔',speed:'マウスのスクロール速度',doubleZoom:'ダブルクリックで拡大',holdZoom:'長押しで拡大',zoomAt:'長押し時の拡大位置',pointer:'押した位置',center:'画面中央',widthLimit:'縦スクロール時の画像幅を制限',info:'時刻とバッテリーを表示',systemBars:'システムバーを表示',favoriteGesture:'画像のお気に入りに追加する操作',off:'無効',right:'右クリック',middle:'中クリック',preload:'先読みするページ数',pageNumber:'ページ番号を表示',image:'画像調整',brightness:'明るさ',contrast:'コントラスト',saturation:'彩度',invert:'色を反転',resetImage:'元の画像に戻す',favorites:'画像のお気に入り',favorite:'現在のページを追加',saved:'追加しました',empty:'お気に入りの画像はありません',remove:'削除',download:'ダウンロード',failed:'画像を保存できませんでした',seconds:'秒',pages:'ページ'},
  en:{settings:'Reading settings',personal:'Use settings for this book',mode:'Reading mode',modes:['Paged · Left to right','Paged · Right to left','Paged · Top to bottom','Continuous · Left to right','Continuous · Right to left','Continuous · Top to bottom','Two pages · Left to right','Two pages · Right to left'],cover:'Show the first page alone',click:'Click the edge to turn',reverse:'Reverse click direction',animation:'Page animation',auto:'Auto advance',interval:'Auto advance interval',speed:'Mouse scroll speed',doubleZoom:'Double-click to zoom',holdZoom:'Hold to zoom',zoomAt:'Hold zoom anchor',pointer:'Press location',center:'Center of view',widthLimit:'Limit image width in vertical scrolling',info:'Show time and battery',systemBars:'Show system bars',favoriteGesture:'Quickly save an image',off:'Off',right:'Right click',middle:'Middle click',preload:'Pages to preload',pageNumber:'Show page number',image:'Image adjustments',brightness:'Brightness',contrast:'Contrast',saturation:'Saturation',invert:'Invert colors',resetImage:'Reset image adjustments',favorites:'Saved images',favorite:'Save this page',saved:'Image saved',empty:'No saved images yet',remove:'Remove',download:'Download',failed:'Could not save the image',seconds:'s',pages:'pages'}
};

export function pdfSettingsLabels(locale) {
  return strings[locale]||strings.zh;
}

function valueOf(name,value) {
  if (choices[name]) return choices[name].includes(value)?value:defaults[name];
  if (ranges[name]) {
    if (!Number.isFinite(value)) return defaults[name];
    const [min,max,step]=ranges[name];
    return Math.max(min,Math.min(max,Math.round(value/step)*step));
  }
  return typeof value==='boolean'?value:defaults[name];
}

function sanitized(values) {
  return Object.fromEntries(Object.keys(defaults).map(name=>[name,valueOf(name,values?.[name])]));
}

/* fallback: the reading mode of a book whose reader was never told one (a Japanese comic turns right to left). The shared settings keep
   no mode until the reader picks one, so a change of brightness does not fix a direction for every other book; settings saved by an
   earlier version hold a mode and keep it. */
export function pdfSettingsState(id, fallback) {
  const bookKey=`${storageKey}:${id}`;
  const read=key=>{
    try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
  };
  const write=(key,value)=>{try { localStorage.setItem(key,JSON.stringify(value)); } catch {}};
  const stored=read(storageKey);
  let chosen=choices.mode.includes(stored?.mode);
  const start=choices.mode.includes(fallback)?fallback:defaults.mode;
  let global=sanitized({...stored,mode:chosen?stored.mode:start});
  const saved=read(bookKey);
  let personal=saved?.values?sanitized(saved.values):null;
  let enabled=saved?.enabled===true;
  return {
    get values() { return enabled&&personal?personal:global; },
    get personal() { return enabled; },
    assign(changes) {
      if (enabled) {
        personal=sanitized({...(personal??global),...changes});
        write(bookKey,{enabled,values:personal});
      } else {
        global=sanitized({...global,...changes});
        chosen||='mode' in changes;
        const {mode,...rest}=global;
        write(storageKey,chosen?global:rest);
      }
    },
    usePersonal(value) {
      enabled=value;
      if (enabled&&!personal) personal={...global};
      write(bookKey,{enabled,values:personal});
    }
  };
}

export function pdfSettingsMenu(w,esc,reader) {
  const check=name=>`<label class="nv-pdf-setting"><span>${esc(w[name])}</span><input type="checkbox" data-pdf-setting="${name}"></label>`;
  const select=name=>`<label class="nv-pdf-setting"><span>${esc(w[name])}</span><select data-pdf-setting="${name}">
    ${choices[name].map((value,index)=>`<option value="${value}">${esc(name==='mode'?w.modes[index]:w[value])}</option>`).join('')}</select></label>`;
  const range=name=>{
    const [min,max,step]=ranges[name];
    return `<label class="nv-pdf-setting nv-pdf-range"><span>${esc(w[name])}</span><output data-pdf-value="${name}"></output>
      <input type="range" min="${min}" max="${max}" step="${step}" data-pdf-setting="${name}"></label>`;
  };
  return `
    <details class="nv-pdf-options"><summary>${esc(w.settings)}</summary><div class="nv-pdf-settings">
      ${check('personal')}
      <div>${select('mode')}${check('cover')}${check('click')}${check('reverse')}${check('animation')}
      ${check('auto')}${range('interval')}${range('speed')}${range('preload')}</div>
      <div>${check('doubleZoom')}${check('holdZoom')}${select('zoomAt')}${check('widthLimit')}</div>
      <div>${check('pageNumber')}${check('info')}${check('systemBars')}${select('favoriteGesture')}</div>
      <details class="nv-pdf-options"><summary>${esc(w.image)}</summary>
        ${range('brightness')}${range('contrast')}${range('saturation')}${check('invert')}
        <button type="button" data-action="image-reset">${esc(w.resetImage)}</button>
      </details>
    </div></details>
    <details class="nv-pdf-options" data-pdf-favorites><summary>${esc(w.favorites)}</summary>
      <button type="button" data-action="favorite">${esc(w.favorite)}</button>
      <div data-pdf-saved></div>
    </details>`;
}

export function bindPdfSettings(host,state,w,onChange,signal) {
  const inputs=[...host.querySelectorAll('[data-pdf-setting]')];
  const update=()=>{
    const settings=state.values;
    for (const input of inputs) {
      const name=input.dataset.pdfSetting, value=name==='personal'?state.personal:settings[name];
      if (input.type==='checkbox') input.checked=value;
      else input.value=value;
      input.disabled=name==='reverse'&&!settings.click || name==='zoomAt'&&!settings.holdZoom ||
        name==='widthLimit'&&settings.mode!=='flow-down' || name==='cover'&&!settings.mode.startsWith('double-');
      if (input.type==='range') {
        const unit=name==='interval'?w.seconds:name==='preload'?w.pages:name==='speed'?'×':'%';
        const output=host.querySelector(`[data-pdf-value="${name}"]`);
        output.textContent=`${value}${unit==='%'?'':' '}${unit}`;
      }
    }
  };
  for (const input of inputs) input.addEventListener(input.type==='range'?'input':'change',()=>{
    const name=input.dataset.pdfSetting;
    const before=state.values;
    if (name==='personal') state.usePersonal(input.checked);
    else state.assign({[name]:input.type==='checkbox'?input.checked:input.type==='range'?input.valueAsNumber:input.value});
    update();
    onChange(before);
  },{signal});
  update();
  return update;
}

export function pdfMode(value) {
  return {continuous:value.startsWith('flow-'),vertical:value.endsWith('-down'),double:value.startsWith('double-'),reverse:value.endsWith('-rtl')};
}

/* The pages shown together with page: 2–3, 4–5 … (1–2, 3–4 … when the first page does not stand alone). A spread printed on one wide
   page fills the screen by itself, and so does the page that would have faced it: later pairs do not shift. */
export function pdfSpread(page,count,{cover,wide}) {
  const first=cover?page-page%2:page-(page+1)%2, pair=[first,first+1].filter(n=>n>=1&&n<=count);
  return pair.length===2&&!pair.some(wide)?pair:[page];
}

export function pdfImageFilter(prefs) {
  return `brightness(${prefs.brightness}%) contrast(${prefs.contrast}%) saturate(${prefs.saturation}%) invert(${prefs.invert?100:0}%)`;
}

export function pdfStrip(store,w,h,zoom,widthLimit,vertical,count,typical,inset=16) {
  const offsets=new Float64Array(count+2);
  const sizes=new Array(count+1);
  const width=Math.max(1,w-2*inset), height=Math.max(1,h-2*inset);
  offsets[1]=inset;
  let cross=0;
  for (let page=1;page<=count;page++) {
    const aspect=store.get(page)?.aspect||typical;
    const measuredWidth=vertical?Math.min(width,widthLimit?900:Infinity)*zoom:height*zoom*aspect;
    const measuredHeight=vertical?measuredWidth/aspect:height*zoom;
    // Use the same whole-pixel edges for the painted page and its scroll position.
    const size={width:Math.max(1,Math.round(measuredWidth)),height:Math.max(1,Math.round(measuredHeight))};
    sizes[page]=size;
    offsets[page+1]=offsets[page]+(vertical?size.height:size.width);
    cross=Math.max(cross,vertical?size.width:size.height);
  }
  return {sizes,offsets,cross:cross+2*inset,extent:offsets[count+1]+inset};
}

export function pdfStripPage(strip,point) {
  let lo=1, hi=strip.sizes.length-1;
  while (lo<hi) {
    const mid=(lo+hi+1)>>1;
    if (strip.offsets[mid]<=point) lo=mid;
    else hi=mid-1;
  }
  return lo;
}

export { pdfFavorites } from './novel-pdf-favorites.js';
