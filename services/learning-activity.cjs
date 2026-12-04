// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

function activity(db, request = {}) {
  const { period } = require('./statistics.cjs');
  const p = period('day', request.date);
  const start = new Date(p.start + 'T00:00:00');
  start.setDate(start.getDate() - 370);
  const from = Math.floor(start.getTime() / 1000);
  const until = ['month', 'week'].includes(request.range) ? period(request.range, p.date).until : p.until;
  return db.prepare(`SELECT day,SUM(seconds) seconds,SUM(characters) characters,SUM(sentences) sentences,SUM(lookups) lookups FROM (
    SELECT date(started_at,'unixepoch','localtime') day,active_seconds seconds,characters,sentences,0 lookups
      FROM visible_reading_sessions WHERE started_at>=?1 AND started_at<?2
    UNION ALL SELECT date(occurred_at,'unixepoch','localtime'),seconds,characters,0,0
      FROM novel_events WHERE occurred_at>=?1 AND occurred_at<?2
    UNION ALL SELECT date(read_at,'unixepoch','localtime'),0,0,1,0
      FROM novel_reading_dialogue WHERE read_at>=?1 AND read_at<?2
    UNION ALL SELECT day,seconds,characters,sentences,0 FROM novel_reading_days
      WHERE device!='' AND day>=date(?1,'unixepoch','localtime') AND day<=date(?2-1,'unixepoch','localtime')
    UNION ALL SELECT date(occurred_at,'unixepoch','localtime'),0,0,0,1
      FROM visible_lookup_events WHERE occurred_at>=?1 AND occurred_at<?2
  ) GROUP BY day ORDER BY day`).all({1: from, 2: until});
}

module.exports = { activity };
