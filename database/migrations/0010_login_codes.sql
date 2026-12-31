CREATE TABLE login_codes (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  challenge_id uuid NOT NULL UNIQUE,
  code_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  password_changed_at timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0
);
