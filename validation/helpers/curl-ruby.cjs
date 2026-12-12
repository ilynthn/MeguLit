// SPDX-License-Identifier: GPL-3.0-or-later
// 让纸背和注音临时参与命中测试，按实际绘制顺序逐个检查纸背盖住的旧页读音
exports.coveredRuby = selector => `(() => {
  const paper = document.querySelector('.page-curl-paper');
  const labels = document.querySelectorAll(${JSON.stringify(selector)});
  const style = document.createElement('style');
  style.textContent = '.page-curl-paper, ${selector} { pointer-events: auto }';
  document.head.append(style);
  let covered = 0, leaking = 0;
  for (const label of labels) {
    const r = label.getBoundingClientRect();
    const stack = document.elementsFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    if (!stack.includes(label) || !stack.includes(paper)) continue;
    covered++;
    if (stack.indexOf(label) < stack.indexOf(paper)) leaking++;
  }
  style.remove();
  return { covered, leaking };
})()`;
