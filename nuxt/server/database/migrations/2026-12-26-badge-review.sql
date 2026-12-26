ALTER TABLE submissions ADD COLUMN badge_page TEXT NOT NULL DEFAULT '';
ALTER TABLE submissions ADD COLUMN badge_key TEXT NOT NULL DEFAULT '';
ALTER TABLE submissions ADD COLUMN badge_next INTEGER NOT NULL DEFAULT 0;
ALTER TABLE submissions ADD COLUMN badge_missing_since INTEGER NOT NULL DEFAULT 0;
ALTER TABLE submissions ADD COLUMN publisher_details TEXT NOT NULL DEFAULT '{}';
CREATE INDEX idx_badge_next ON submissions(badge_next) WHERE badge_next>0 AND plan='free' AND status IN ('pending','approved');
CREATE TRIGGER pending_badge_review BEFORE UPDATE OF status ON submissions
WHEN NEW.status='approved' AND NEW.plan='free' AND NEW.intake IN ('badge_pending','badge_expired')
BEGIN SELECT RAISE(ABORT,'badge_missing'); END;
