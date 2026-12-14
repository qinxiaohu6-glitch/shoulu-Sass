-- Owner choice of nofollow or dofollow on an unpaid submission.
-- Existing rows get the empty default. That keeps today's link attribute:
-- a paid row stays dofollow, an unpaid row stays nofollow. This does not
-- change plan, status, or paid_at, and it does not touch dir_tool.
ALTER TABLE submissions ADD COLUMN link_follow TEXT NOT NULL DEFAULT '';
