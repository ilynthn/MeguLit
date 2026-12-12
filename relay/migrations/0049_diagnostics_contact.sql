-- SPDX-License-Identifier: GPL-3.0-or-later
-- 2026-12-12 the contact a user leaves with a logs upload (feedback window): kept here for the maintainers, never in the
-- public issue (relay/src/validate.js issueBody).
ALTER TABLE diagnostics ADD COLUMN contact TEXT;
