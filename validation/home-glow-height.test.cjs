// SPDX-License-Identifier: GPL-3.0-or-later
// 首页封面光效：.grimoire-glow .ember 的高度变量不能和全局 @property 注册的变量重名
// 注册过的自定义属性永远有值（initial-value），var() 的后备值不会生效，光效高度会变成 0
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const web = path.join(__dirname, '..', 'web');
const css = fs.readdirSync(web).filter(f => f.endsWith('.css'))
  .map(f => fs.readFileSync(path.join(web, f), 'utf8')).join('\n');

test('首页光效的高度不被全局注册的同名变量清零', () => {
  const rule = fs.readFileSync(path.join(web, 'grimoire.css'), 'utf8').match(/\.grimoire-glow \.ember\{[^}]*\}/);
  assert.ok(rule, '找不到 .grimoire-glow .ember 规则');
  const height = rule[0].match(/[;{]height:([^;}]+)/);
  assert.ok(height, '光效没有设置高度');
  for (const [, name] of height[1].matchAll(/var\((--[\w-]+)/g)) {
    const registered = new RegExp(String.raw`@property\s+${name}\s*\{([^}]*)\}`).exec(css);
    assert.equal(registered, null, `光效高度用的 ${name} 被 @property 注册了（${registered && registered[1]}），后备值失效，高度为 0`);
  }
});
