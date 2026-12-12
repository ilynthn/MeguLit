-- SPDX-License-Identifier: GPL-3.0-or-later
-- 2026-12-12 Yui reports are grouped by relay/src/yui.js group() (the failure and the step or phase before it), one GitHub
-- issue per group. yui_issues (one row per failure type) stays as the record of the old issues; nothing writes it any more.
ALTER TABLE yui_events ADD COLUMN grp TEXT;
CREATE TABLE yui_groups (grp TEXT PRIMARY KEY, stage TEXT NOT NULL, count INTEGER NOT NULL, previous TEXT NOT NULL, ms INTEGER NOT NULL,
  synced INTEGER NOT NULL DEFAULT 0, issue INTEGER, lease INTEGER NOT NULL DEFAULT 0);
DROP TRIGGER IF EXISTS yui_count;
CREATE TRIGGER yui_group_count AFTER INSERT ON yui_events WHEN NEW.grp IS NOT NULL BEGIN
  INSERT INTO yui_groups(grp,stage,count,previous,ms) VALUES (NEW.grp,NEW.stage,1,NEW.previous,NEW.ms)
  ON CONFLICT(grp) DO UPDATE SET count=count+1,previous=excluded.previous,ms=excluded.ms;
END;
