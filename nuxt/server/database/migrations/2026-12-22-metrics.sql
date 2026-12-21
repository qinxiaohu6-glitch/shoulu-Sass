
-- Anonymous hourly events. Payment amounts and paid status stay in payment_order.
CREATE TABLE IF NOT EXISTS directory_metrics (
  bucket TEXT NOT NULL,
  kind TEXT NOT NULL,
  segment TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (bucket, kind, segment)
);
CREATE INDEX IF NOT EXISTS idx_submissions_category_cards
  ON submissions (category, status, listing_type, created_at DESC);
