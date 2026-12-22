-- One small revision for the anonymous directory. Moderation and payments can
-- also be performed outside the Worker, so invalidate at the write, atomically.
CREATE TABLE IF NOT EXISTS directory_revision (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  revision INTEGER NOT NULL DEFAULT 0
);
INSERT OR IGNORE INTO directory_revision(id, revision) VALUES (1, 0);
CREATE TRIGGER IF NOT EXISTS rev_submissions_insert AFTER INSERT ON submissions WHEN NEW.status = 'approved'
BEGIN
  UPDATE directory_revision SET revision = revision + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS rev_submissions_update AFTER UPDATE ON submissions WHEN OLD.status = 'approved' OR NEW.status = 'approved'
BEGIN
  UPDATE directory_revision SET revision = revision + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS rev_submissions_delete AFTER DELETE ON submissions WHEN OLD.status = 'approved'
BEGIN
  UPDATE directory_revision SET revision = revision + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS rev_dir_tool_insert AFTER INSERT ON dir_tool
BEGIN
  UPDATE directory_revision SET revision = revision + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS rev_dir_tool_update AFTER UPDATE ON dir_tool
BEGIN
  UPDATE directory_revision SET revision = revision + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS rev_dir_tool_delete AFTER DELETE ON dir_tool
BEGIN
  UPDATE directory_revision SET revision = revision + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS rev_dir_tool_tr_insert AFTER INSERT ON dir_tool_tr
BEGIN
  UPDATE directory_revision SET revision = revision + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS rev_dir_tool_tr_update AFTER UPDATE ON dir_tool_tr
BEGIN
  UPDATE directory_revision SET revision = revision + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS rev_dir_tool_tr_delete AFTER DELETE ON dir_tool_tr
BEGIN
  UPDATE directory_revision SET revision = revision + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS rev_tool_overrides_insert AFTER INSERT ON tool_overrides
BEGIN
  UPDATE directory_revision SET revision = revision + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS rev_tool_overrides_update AFTER UPDATE ON tool_overrides
BEGIN
  UPDATE directory_revision SET revision = revision + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS rev_tool_overrides_delete AFTER DELETE ON tool_overrides
BEGIN
  UPDATE directory_revision SET revision = revision + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS rev_dir_category_insert AFTER INSERT ON dir_category
BEGIN
  UPDATE directory_revision SET revision = revision + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS rev_dir_category_update AFTER UPDATE ON dir_category
BEGIN
  UPDATE directory_revision SET revision = revision + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS rev_dir_category_delete AFTER DELETE ON dir_category
BEGIN
  UPDATE directory_revision SET revision = revision + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS rev_dir_category_tr_insert AFTER INSERT ON dir_category_tr
BEGIN
  UPDATE directory_revision SET revision = revision + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS rev_dir_category_tr_update AFTER UPDATE ON dir_category_tr
BEGIN
  UPDATE directory_revision SET revision = revision + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS rev_dir_category_tr_delete AFTER DELETE ON dir_category_tr
BEGIN
  UPDATE directory_revision SET revision = revision + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS rev_dir_tag_insert AFTER INSERT ON dir_tag
BEGIN
  UPDATE directory_revision SET revision = revision + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS rev_dir_tag_update AFTER UPDATE ON dir_tag
BEGIN
  UPDATE directory_revision SET revision = revision + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS rev_dir_tag_delete AFTER DELETE ON dir_tag
BEGIN
  UPDATE directory_revision SET revision = revision + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS rev_dir_tag_tr_insert AFTER INSERT ON dir_tag_tr
BEGIN
  UPDATE directory_revision SET revision = revision + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS rev_dir_tag_tr_update AFTER UPDATE ON dir_tag_tr
BEGIN
  UPDATE directory_revision SET revision = revision + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS rev_dir_tag_tr_delete AFTER DELETE ON dir_tag_tr
BEGIN
  UPDATE directory_revision SET revision = revision + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS rev_ads_insert AFTER INSERT ON ads
BEGIN
  UPDATE directory_revision SET revision = revision + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS rev_ads_update AFTER UPDATE ON ads
BEGIN
  UPDATE directory_revision SET revision = revision + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS rev_ads_delete AFTER DELETE ON ads
BEGIN
  UPDATE directory_revision SET revision = revision + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS rev_votes_insert AFTER INSERT ON votes
BEGIN
  UPDATE directory_revision SET revision = revision + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS rev_votes_update AFTER UPDATE ON votes
BEGIN
  UPDATE directory_revision SET revision = revision + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS rev_votes_delete AFTER DELETE ON votes
BEGIN
  UPDATE directory_revision SET revision = revision + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS rev_product_slug_alias_insert AFTER INSERT ON product_slug_alias
BEGIN
  UPDATE directory_revision SET revision = revision + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS rev_product_slug_alias_update AFTER UPDATE ON product_slug_alias
BEGIN
  UPDATE directory_revision SET revision = revision + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS rev_product_slug_alias_delete AFTER DELETE ON product_slug_alias
BEGIN
  UPDATE directory_revision SET revision = revision + 1 WHERE id = 1;
END;
