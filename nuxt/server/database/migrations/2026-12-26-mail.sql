-- Only new events enqueue mail. The outbox never stores addresses or message bodies.
ALTER TABLE submissions ADD COLUMN mail_locale TEXT NOT NULL DEFAULT 'en';
ALTER TABLE submissions ADD COLUMN public_reason TEXT NOT NULL DEFAULT '';
CREATE TABLE mail_outbox (
  id INTEGER PRIMARY KEY,
  ref TEXT NOT NULL,
  kind TEXT NOT NULL,
  due INTEGER NOT NULL DEFAULT (unixepoch()),
  attempts INTEGER NOT NULL DEFAULT 0,
  started INTEGER,
  state TEXT NOT NULL DEFAULT 'pending',
  result TEXT NOT NULL DEFAULT '',
  finished INTEGER
);
CREATE INDEX mail_due ON mail_outbox(due) WHERE state='pending';
CREATE INDEX mail_ref ON mail_outbox(ref) WHERE state='pending';
CREATE TRIGGER mail_new AFTER INSERT ON submissions
WHEN NEW.status='pending' AND NEW.intake!='legacy' AND NEW.owner_sub!=''
BEGIN
  INSERT INTO mail_outbox(ref,kind) VALUES(NEW.id,'receipt'),(NEW.id,'owner');
  INSERT INTO mail_outbox(ref,kind,due) SELECT NEW.id,'reminder',NEW.created_at+518400
    WHERE NEW.intake='badge_pending';
END;
CREATE TRIGGER mail_decision AFTER UPDATE OF status ON submissions
WHEN NEW.status<>OLD.status AND NEW.status IN ('approved','rejected')
BEGIN
  UPDATE mail_outbox SET state='skipped',result='superseded',finished=unixepoch()
    WHERE ref=NEW.id AND state='pending' AND kind NOT IN ('owner','ticket','reply');
  INSERT INTO mail_outbox(ref,kind) VALUES (NEW.id,CASE
    WHEN NEW.status='rejected' AND NEW.intake='badge_expired' THEN 'expired'
    WHEN NEW.status='rejected' THEN 'rejected'
    WHEN NEW.paid_at IS NOT NULL THEN 'paid'
    ELSE 'approved' END);
END;
CREATE TRIGGER mail_ticket AFTER INSERT ON ticket_message
WHEN NEW.role='admin' OR NOT EXISTS (
  SELECT 1 FROM ticket_message WHERE ticket_id=NEW.ticket_id AND id<>NEW.id
)
BEGIN
  INSERT INTO mail_outbox(ref,kind) VALUES(NEW.id,CASE NEW.role WHEN 'admin' THEN 'reply' ELSE 'ticket' END);
END;
INSERT INTO mail_outbox(ref,kind,due)
 SELECT id,'reminder',created_at+518400 FROM submissions
 WHERE intake='badge_pending' AND status='pending' AND created_at+604800>unixepoch();
