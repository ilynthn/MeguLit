// SPDX-License-Identifier: GPL-3.0-or-later
const labels={
 zh:['本次诊断已关闭','自动截图','GPU 绘制探针','页面图像 OCR','阅读层动画'],
 en:['Disabled for this session','automatic screenshots','GPU draw probe','page art OCR','reader animation'],
 ja:['今回の診断で無効','自動スクリーンショット','GPU 描画プローブ','ページ画像の OCR','読書レイヤーのアニメーション'],
};
export function performanceDiagnostic(settings,locale){
 const [prefix,...names]=labels[String(locale).split('-')[0]]||labels.en;
 const keys=['autoCapture','gpuDrawProbe','pageArtScan','readerMotion'];
 const disabled=names.filter((_,index)=>settings?.[keys[index]]===false);
 return disabled.length?prefix+' · '+disabled.join(' / '):'';
}
