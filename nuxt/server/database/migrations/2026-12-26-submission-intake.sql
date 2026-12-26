ALTER TABLE submissions ADD COLUMN intake TEXT NOT NULL DEFAULT 'legacy';
CREATE INDEX IF NOT EXISTS idx_free_intake_day ON submissions(created_at,owner_sub,owner_email)
  WHERE plan='free' AND intake IN ('legacy','standard');
CREATE TRIGGER IF NOT EXISTS standard_daily_quota BEFORE INSERT ON submissions
WHEN NEW.intake='standard' AND NEW.plan='free'
BEGIN
  SELECT CASE WHEN COUNT(*) FILTER (WHERE owner_sub=NEW.owner_sub OR lower(owner_email)=lower(NEW.owner_email)) >= 3
    THEN RAISE(ABORT,'personal_daily_limit') WHEN COUNT(*) >= 10 THEN RAISE(ABORT,'global_daily_limit') END
  FROM submissions WHERE plan='free' AND intake IN ('legacy','standard')
    AND created_at >= (NEW.created_at+28800)/86400*86400-28800
    AND created_at < (NEW.created_at+28800)/86400*86400+57600;
END;
CREATE TABLE IF NOT EXISTS submission_store_identity (
  platform TEXT NOT NULL, app_id TEXT NOT NULL, submission_id TEXT NOT NULL,
  PRIMARY KEY(platform,app_id,submission_id)
);
CREATE INDEX IF NOT EXISTS idx_store_submission ON submission_store_identity(submission_id);
INSERT OR IGNORE INTO submission_store_identity
  SELECT j.value->>'$.platform',j.value->>'$.appId',s.id
  FROM submissions s,json_each(CASE WHEN json_valid(s.app_stores) THEN s.app_stores ELSE '[]' END) j
  WHERE s.listing_type='app' AND j.type='object' AND j.value->>'$.platform' IS NOT NULL AND j.value->>'$.appId' IS NOT NULL;
CREATE TRIGGER IF NOT EXISTS register_store_identity AFTER INSERT ON submissions WHEN NEW.listing_type='app'
BEGIN
  SELECT CASE WHEN EXISTS(SELECT 1 FROM json_each(NEW.app_stores) j JOIN submission_store_identity i
    ON i.platform=j.value->>'$.platform' AND i.app_id=j.value->>'$.appId'
    JOIN submissions s ON s.id=i.submission_id WHERE s.status IN ('pending','approved'))
    THEN RAISE(ABORT,'duplicate_app') END;
  INSERT OR IGNORE INTO submission_store_identity SELECT value->>'$.platform',value->>'$.appId',NEW.id FROM json_each(NEW.app_stores);
END;
CREATE TRIGGER IF NOT EXISTS update_store_identity AFTER UPDATE OF app_stores ON submissions BEGIN
  DELETE FROM submission_store_identity WHERE submission_id=NEW.id;
  INSERT OR IGNORE INTO submission_store_identity SELECT value->>'$.platform',value->>'$.appId',NEW.id
    FROM json_each(CASE WHEN json_valid(NEW.app_stores) THEN NEW.app_stores ELSE '[]' END);
END;
CREATE TRIGGER IF NOT EXISTS remove_store_identity AFTER DELETE ON submissions BEGIN
  DELETE FROM submission_store_identity WHERE submission_id=OLD.id;
END;
CREATE TRIGGER IF NOT EXISTS unique_intake_website BEFORE INSERT ON submissions WHEN NEW.listing_type='website' AND NEW.intake!='legacy'
BEGIN
  SELECT CASE WHEN EXISTS(SELECT 1 FROM submissions WHERE domain=NEW.domain AND listing_type='website' AND status IN ('pending','approved'))
    THEN RAISE(ABORT,'duplicate_website') END;
END;
