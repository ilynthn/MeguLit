// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const publish = require('../tools/defender-alert.cjs');

test('confirmed detections annotate the release and one issue across repeat scans and hotfixes', async () => {
  const notes = '维护者的发布说明';
  const release = {id: 42, body: notes};
  const issues = [];
  const rest = {
    repos: {
      getReleaseByTag: async () => ({data: release}),
      updateRelease: async ({body}) => { release.body = body; },
    },
    issues: {
      listForRepo() {},
      create: async ({body}) => {
        const issue = {number: 8, html_url: 'https://example.invalid/issues/8', body};
        issues.push(issue);
        return {data: issue};
      },
      update: async ({body}) => { issues[0].body = body; },
    },
  };
  const github = {rest, paginate: {async *iterator() { yield {data: issues}; }}};
  const context = {repo: {owner: 'example', repo: 'test'}, serverUrl: 'https://example.invalid', runId: 7};
  const scan = rows => publish(github, context, rows, 'v1');
  const hit = {asset: 'full.zip', digest: 'sha256:one', member: 'setup/<sample>.ps1', threat: 'Test:Script/Example'};
  await scan([]);
  assert.equal(release.body, notes);
  assert.equal(issues.length, 0);
  await scan([hit, hit]);
  assert.match(release.body, /setup\/&lt;sample&gt;\.ps1/);
  assert.ok(release.body.includes(hit.threat));
  assert.ok(release.body.includes(issues[0].html_url));
  const first = [release.body, issues[0].body];
  await scan([hit]);
  assert.deepEqual([release.body, issues[0].body], first);
  await scan([{...hit, digest: 'sha256:two', asset: 'hot.zip'}]);
  assert.equal(issues.length, 1);
  assert.match(issues[0].body, /full\.zip/);
  assert.match(issues[0].body, /hot\.zip/);
  assert.ok(release.body.endsWith(notes));
});
