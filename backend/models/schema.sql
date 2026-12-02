CREATE TABLE IF NOT EXISTS subscribers (
  id UUID PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL UNIQUE,
  tag TEXT NOT NULL DEFAULT '',
  subscribed BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'subscribed' CHECK (status IN ('subscribed', 'unsubscribed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$
DECLARE
  has_status BOOLEAN;
  has_subscribed BOOLEAN;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'subscribers' AND column_name = 'status'
  ) INTO has_status;
  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'subscribers' AND column_name = 'subscribed'
  ) INTO has_subscribed;

  IF NOT has_status THEN
    ALTER TABLE subscribers ADD COLUMN status TEXT NOT NULL DEFAULT 'subscribed';
    UPDATE subscribers
    SET status = CASE WHEN subscribed THEN 'subscribed' ELSE 'unsubscribed' END;
  END IF;
  IF NOT has_subscribed THEN
    ALTER TABLE subscribers ADD COLUMN subscribed BOOLEAN NOT NULL DEFAULT TRUE;
    UPDATE subscribers SET subscribed = status = 'subscribed';
  END IF;
END $$;
ALTER TABLE subscribers DROP CONSTRAINT IF EXISTS subscribers_status_check;
ALTER TABLE subscribers ADD CONSTRAINT subscribers_status_check
  CHECK (status IN ('subscribed', 'unsubscribed'));

CREATE INDEX IF NOT EXISTS subscribers_status_created_at_idx
  ON subscribers (status, created_at DESC);

CREATE TABLE IF NOT EXISTS campaigns (
  id UUID PRIMARY KEY,
  campaign_name TEXT NOT NULL,
  subject TEXT NOT NULL,
  from_name TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL,
  recipients INTEGER NOT NULL DEFAULT 0,
  sent_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'sent' CHECK (status IN ('draft', 'sent')),
  target_tag TEXT,
  mode TEXT CHECK (mode IN ('live', 'simulated')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS sent_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS failed_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'sent';
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS target_tag TEXT;
ALTER TABLE campaigns ALTER COLUMN mode DROP NOT NULL;
ALTER TABLE campaigns DROP CONSTRAINT IF EXISTS campaigns_status_check;
ALTER TABLE campaigns ADD CONSTRAINT campaigns_status_check
  CHECK (status IN ('draft', 'sent'));

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'campaigns' AND column_name = 'sent'
  ) THEN
    EXECUTE 'UPDATE campaigns SET sent_count = sent WHERE sent_count = 0 AND sent IS NOT NULL';
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'campaigns' AND column_name = 'failed'
  ) THEN
    EXECUTE 'UPDATE campaigns SET failed_count = failed WHERE failed_count = 0 AND failed IS NOT NULL';
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS campaigns_created_at_idx ON campaigns (created_at DESC);
CREATE INDEX IF NOT EXISTS campaigns_status_created_at_idx
  ON campaigns (status, created_at DESC);

CREATE TABLE IF NOT EXISTS campaign_logs (
  id UUID PRIMARY KEY,
  campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  subscriber_id UUID REFERENCES subscribers(id) ON DELETE SET NULL,
  email TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('sent', 'failed', 'simulated')),
  mode TEXT NOT NULL CHECK (mode IN ('live', 'simulated')),
  provider_id TEXT,
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE campaign_logs DROP CONSTRAINT IF EXISTS campaign_logs_status_check;
ALTER TABLE campaign_logs ADD CONSTRAINT campaign_logs_status_check
  CHECK (status IN ('sent', 'failed', 'simulated'));

CREATE INDEX IF NOT EXISTS campaign_logs_campaign_status_idx
  ON campaign_logs (campaign_id, status);

ALTER TABLE campaign_logs
  ADD COLUMN IF NOT EXISTS is_follow_up BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS follow_up_queue (
  id UUID PRIMARY KEY,
  campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  campaign_log_id UUID NOT NULL UNIQUE REFERENCES campaign_logs(id) ON DELETE CASCADE,
  subscriber_id UUID REFERENCES subscribers(id) ON DELETE SET NULL,
  email TEXT NOT NULL,
  initial_sent_at TIMESTAMPTZ NOT NULL,
  replied BOOLEAN NOT NULL DEFAULT FALSE,
  replied_at TIMESTAMPTZ,
  follow_up_sent_at TIMESTAMPTZ,
  follow_up_count INTEGER NOT NULL DEFAULT 0 CHECK (follow_up_count >= 0),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'sending', 'replied', 'completed')),
  last_error TEXT
);

ALTER TABLE follow_up_queue
  ADD COLUMN IF NOT EXISTS replied_at TIMESTAMPTZ;
ALTER TABLE follow_up_queue
  ADD COLUMN IF NOT EXISTS last_error TEXT;

CREATE INDEX IF NOT EXISTS follow_up_queue_due_idx
  ON follow_up_queue (status, replied, initial_sent_at);
CREATE INDEX IF NOT EXISTS follow_up_queue_campaign_idx
  ON follow_up_queue (campaign_id, initial_sent_at);
