-- Only changes to publicly visible listing data should invalidate directory caches.
-- The recurring badge schedule and missing-since timestamps are private.
DROP TRIGGER IF EXISTS rev_submissions_update;
CREATE TRIGGER rev_submissions_update AFTER UPDATE ON submissions
WHEN (OLD.status = 'approved' OR NEW.status = 'approved') AND
  (OLD.status, OLD.link_follow, OLD.updated_at, OLD.reviewed_at, OLD.created_at, OLD.paid_at, OLD.plan,
   OLD.slug, OLD.url, OLD.domain, OLD.name, OLD.short, OLD.category, OLD.tags, OLD.logo, OLD.maker,
   OLD.listing_type, OLD.app_stores, OLD.long_desc, OLD.detail_en, OLD.detail_zh, OLD.shots, OLD.publisher_details)
  IS NOT
  (NEW.status, NEW.link_follow, NEW.updated_at, NEW.reviewed_at, NEW.created_at, NEW.paid_at, NEW.plan,
   NEW.slug, NEW.url, NEW.domain, NEW.name, NEW.short, NEW.category, NEW.tags, NEW.logo, NEW.maker,
   NEW.listing_type, NEW.app_stores, NEW.long_desc, NEW.detail_en, NEW.detail_zh, NEW.shots, NEW.publisher_details)
BEGIN
  UPDATE directory_revision SET revision = revision + 1 WHERE id = 1;
END;
