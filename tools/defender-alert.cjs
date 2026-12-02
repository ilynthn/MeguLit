// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

module.exports = async function publishDetections(github, context, findings, tag) {
  if (!findings.length) return;
  const {owner, repo} = context.repo;
  const repository = {owner, repo};
  const release = (await github.rest.repos.getReleaseByTag({...repository, tag})).data;
  const marker = '<!-- megulit-defender-release-' + release.id + ' -->';
  const run = context.serverUrl + '/' + owner + '/' + repo + '/actions/runs/' + context.runId;
  const escape = value => String(value).replace(/[&<>"@]/g, char =>
    ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '@': '&#64;'})[char]);

  // Keep one issue per release, including repeated scans and replacements under the same tag.
  let issue;
  for await (const page of github.paginate.iterator(github.rest.issues.listForRepo, {
    ...repository, state: 'all', creator: 'github-actions[bot]', per_page: 100,
  })) {
    issue = page.data.find(item => !item.pull_request && item.body?.includes(marker));
    if (issue) break;
  }
  let body = issue?.body || marker + '\nMicrosoft Defender 在以下发布附件中报告了威胁，请暂停使用对应附件，等待维护者核实。';
  for (const digest of new Set(findings.map(item => item.digest))) {
    const rows = findings.filter(item => item.digest === digest);
    const lines = [...new Set(rows.map(r => '<li><code>' + escape(r.member) + '</code> — <code>' + escape(r.threat) + '</code></li>'))].sort();
    const proof = require('node:crypto').createHash('sha256').update(digest + '\n' + lines.join('\n')).digest('hex');
    const receipt = '<!-- megulit-defender-result-' + proof + ' -->';
    if (body.includes(receipt)) continue;
    body += '\n\n' + receipt + '\n**' + escape(rows[0].asset) + '** · <code>' + escape(digest) + '</code>\n<ul>\n' +
      lines.slice(0, 40).join('\n') + '\n</ul>\n共 ' + lines.length + ' 条命中记录。[完整扫描日志](' + run + ')';
  }
  if (!issue) {
    issue = (await github.rest.issues.create({...repository, title: 'Defender 报警 · ' + tag, body})).data;
  } else if (issue.body !== body) {
    await github.rest.issues.update({...repository, issue_number: issue.number, body, state: 'open'});
  }
  const notice = marker + '\n> [!WARNING]\n> Microsoft Defender 检出威胁。请暂停使用列出的附件。' +
    '[查看诊断工单](' + issue.html_url + ')\n' +
    [...new Set(findings.map(r => '> - <code>' + escape(r.asset) + ' / ' + escape(r.member) +
      '</code> — <code>' + escape(r.threat) + '</code>'))].slice(0, 12).join('\n');
  const end = '<!-- /megulit-defender-release-' + release.id + ' -->';
  const notes = release.body || '';
  const start = notes.indexOf(marker);
  const finish = notes.indexOf(end, start);
  const block = notice + '\n' + end;
  const updated = start >= 0 && finish >= start ? notes.slice(0, start) + block + notes.slice(finish + end.length)
    : block + '\n\n' + notes;
  if (updated !== notes) await github.rest.repos.updateRelease({...repository, release_id: release.id, body: updated});
};
