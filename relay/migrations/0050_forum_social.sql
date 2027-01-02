-- SPDX-License-Identifier: GPL-3.0-or-later
-- 交流: a post says which work it is about and how far the writer is, can be marked as spoiler or adult, quotes lines apart from
-- the text, can be edited, liked, saved and reported (relay/src/forum.js, relay/src/forum-social.js). Applies after 0049.
-- Only adds: a relay without the new code keeps running on this schema.

-- work_id: 'v17' (VNDB) or 'b876' (Bangumi subject), NULL = none. work_type: game | novel | comic | video.
-- progress: '' or '<unit>:<n>', unit percent | chapter | episode | volume | done. rating: '' (everyone) | adult.
-- quotes: '' or a JSON list of lines. deleted gains 3 = hidden by reports, waiting for the maintainer (the text is kept).
ALTER TABLE forum_posts ADD COLUMN work_type TEXT NOT NULL DEFAULT '';
ALTER TABLE forum_posts ADD COLUMN work_id TEXT;
ALTER TABLE forum_posts ADD COLUMN progress TEXT NOT NULL DEFAULT '';
ALTER TABLE forum_posts ADD COLUMN spoiler INTEGER NOT NULL DEFAULT 0;
ALTER TABLE forum_posts ADD COLUMN rating TEXT NOT NULL DEFAULT '';
ALTER TABLE forum_posts ADD COLUMN quotes TEXT NOT NULL DEFAULT '';
ALTER TABLE forum_posts ADD COLUMN edited_at INTEGER NOT NULL DEFAULT 0;
ALTER TABLE forum_posts ADD COLUMN likes INTEGER NOT NULL DEFAULT 0;
ALTER TABLE forum_posts ADD COLUMN learned INTEGER NOT NULL DEFAULT 0;
-- every index is one more row written per post: one for 最新 and 最热, one for a work's posts and one for an engine's (only posts that
-- name one; without it ?engine= reads every post)
CREATE INDEX IF NOT EXISTS forum_posts_created ON forum_posts(deleted, created_at DESC);
CREATE INDEX IF NOT EXISTS forum_posts_work ON forum_posts(work_id, deleted, active_at DESC) WHERE work_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS forum_posts_engine ON forum_posts(engine COLLATE NOCASE, deleted, active_at DESC) WHERE engine<>'';

-- reply_to: the reply (floor) this one answers. mention: the post or reply whose writer is meant, so no account is stored here.
-- likes and learned are kept here as on posts: counting marks would read every mark of a thread each time it is opened.
ALTER TABLE forum_replies ADD COLUMN reply_to TEXT NOT NULL DEFAULT '';
ALTER TABLE forum_replies ADD COLUMN mention TEXT NOT NULL DEFAULT '';
ALTER TABLE forum_replies ADD COLUMN quotes TEXT NOT NULL DEFAULT '';
ALTER TABLE forum_replies ADD COLUMN spoiler INTEGER NOT NULL DEFAULT 0;
ALTER TABLE forum_replies ADD COLUMN rating TEXT NOT NULL DEFAULT '';
ALTER TABLE forum_replies ADD COLUMN edited_at INTEGER NOT NULL DEFAULT 0;
ALTER TABLE forum_replies ADD COLUMN likes INTEGER NOT NULL DEFAULT 0;
ALTER TABLE forum_replies ADD COLUMN learned INTEGER NOT NULL DEFAULT 0;

-- account, actor and reporter are the same id hash as forum_posts.author. WITHOUT ROWID: the key is the table, one row written each.
-- kind: like | learned | save. target = post_id for the post itself, else a reply of that post.
CREATE TABLE IF NOT EXISTS forum_marks (
  account    TEXT NOT NULL,
  post_id    TEXT NOT NULL,
  target     TEXT NOT NULL,
  kind       TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (account, post_id, target, kind)
) WITHOUT ROWID;
-- 收藏的: only saves are in it, so a like or 学到了 writes no extra row
CREATE INDEX IF NOT EXISTS forum_marks_saved ON forum_marks(account) WHERE kind='save';

CREATE TABLE IF NOT EXISTS work_follows (
  account    TEXT NOT NULL,
  work_id    TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (account, work_id)
) WITHOUT ROWID;

-- kind: reply (to your post) | floor (to your reply) | mention. One per reader and reply, kept 60 days. No index on created_at or actor:
-- only the daily cleanup and a deleted account look by them, and each would be one more row written for every notice.
CREATE TABLE IF NOT EXISTS notices (
  account    TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  reply_id   TEXT NOT NULL,
  post_id    TEXT NOT NULL,
  kind       TEXT NOT NULL,
  actor      TEXT NOT NULL,
  read_at    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (account, created_at, reply_id)
) WITHOUT ROWID;
-- the unread count is asked for often and reads only the unread rows
CREATE INDEX IF NOT EXISTS notices_unread ON notices(account) WHERE read_at=0;

-- kind: post | person. target: the post id, or the person's id hash. via: the post or reply the person was hidden from; the
-- app knows a person only by it.
CREATE TABLE IF NOT EXISTS forum_hides (
  account    TEXT NOT NULL,
  kind       TEXT NOT NULL,
  target     TEXT NOT NULL,
  via        TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (account, kind, target)
) WITHOUT ROWID;
-- hides and reports are rare writes; deleting an account looks for both from the other side
CREATE INDEX IF NOT EXISTS forum_hides_target ON forum_hides(target);

-- one per reporter and post or reply. settled=1: the maintainer looked and let it stand, so it takes new reporters to hide it again.
CREATE TABLE IF NOT EXISTS forum_reports (
  target     TEXT NOT NULL,
  reporter   TEXT NOT NULL,
  kind       TEXT NOT NULL,
  reason     TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  settled    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (target, reporter)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS forum_reports_reporter ON forum_reports(reporter);
