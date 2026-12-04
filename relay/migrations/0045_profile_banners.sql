-- SPDX-License-Identifier: GPL-3.0-or-later
-- 1.4.32 profile banners: the picture across the top of a profile card (relay/src/community.js). Applies after 0044.
-- One per leaderboard id hash. Only a picture the vision model called SAFE is stored (refused ones are not kept), so a
-- row always means a public banner. The bytes live in R2 at banners/<banner_id>.webp and are served only while this
-- row exists: deleting the row (by hand, or leaving the leaderboard / deleting the account) takes the banner down.
CREATE TABLE IF NOT EXISTS banners (
  id_hash    TEXT PRIMARY KEY,
  banner_id  TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
);
