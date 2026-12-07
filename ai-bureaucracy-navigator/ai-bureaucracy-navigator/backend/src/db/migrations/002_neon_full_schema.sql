-- Neon DB full schema upgrade for CivicFlow

-- 1. Support en, ta, hi languages and user profile verifications in Neon DB
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_preferred_lang_check;
ALTER TABLE users
  ADD CONSTRAINT users_preferred_lang_check CHECK (preferred_lang IN ('en', 'ta', 'hi'));

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS verifications JSONB NOT NULL DEFAULT '[
    {"label":"Aadhaar Verified","verified":false},
    {"label":"Mobile Verified","verified":false},
    {"label":"Email Verified","verified":false},
    {"label":"Address Proof","verified":false}
  ]'::jsonb;

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS profile_completion INT NOT NULL DEFAULT 0;

-- 2. Government services portal_name support
ALTER TABLE gov_services
  ADD COLUMN IF NOT EXISTS portal_name TEXT;

-- 3. Notifications table persisted in Neon DB
CREATE TABLE IF NOT EXISTS notifications (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title        TEXT NOT NULL,
  message      TEXT NOT NULL,
  category     TEXT NOT NULL DEFAULT 'application',
  priority     TEXT NOT NULL DEFAULT 'medium',
  link         TEXT,
  action_label TEXT,
  is_read      BOOLEAN NOT NULL DEFAULT false,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at DESC);

-- 4. Allow both authenticated users (user_id) and guest sessions (session_id) in chat_messages
ALTER TABLE chat_messages
  ALTER COLUMN user_id DROP NOT NULL;

ALTER TABLE chat_messages
  ADD COLUMN IF NOT EXISTS session_id TEXT;

CREATE INDEX IF NOT EXISTS idx_chat_session ON chat_messages(session_id, created_at);
