// SPDX-License-Identifier: GPL-3.0-or-later
/* 作品、帖子、榜单下面并列的小字（类型、年份、话数、国家、时间、在不在库里）：一项一个 span，只用间距隔开（community.css 的
   .mini-facts），不加逗号、点号、竖线。项之间留一个空格，读屏和复制时不会粘在一起。空的项不画，只有一项就是原来那句字。 */
export const facts=(list,esc)=>{const items=list.filter(Boolean);return items.length>1?`<span class="mini-facts">${items.map(x=>`<span>${esc(x)}</span>`).join(' ')}</span>`:esc(items[0]||'');};
/* 词表里的一句写着几项，用竖线分开：'{users} 人查过|{n} 次' */
export const factsOf=(template,values,esc)=>facts(template.split('|').map(t=>t.replace(/\{(\w+)\}/g,(_,k)=>values[k]??'')),esc);
