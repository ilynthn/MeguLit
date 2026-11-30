// SPDX-License-Identifier: GPL-3.0-or-later
const labels={
 zh:'本次会话已关闭 GPU 绘制探针',
 en:'GPU draw probe disabled for this session',
 ja:'このセッションでは GPU 描画プローブが無効です',
};
export function performanceDiagnostic(settings,locale){
 if(settings?.gpuDrawProbe!==false)return '';
 return labels[String(locale).split('-')[0]]||labels.en;
}
