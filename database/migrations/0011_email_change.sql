-- 0011_email_change.sql
-- A super administrator changing their own sign-in e-mail must first prove the new
-- mailbox receives mail: sign-in codes go there, so a typing mistake would lock the
-- account out for good. One pending change per account; the code is stored as an HMAC.

CREATE TABLE email_change_requests (
  user_id             uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  challenge_id        uuid        NOT NULL UNIQUE,
  new_email           citext      NOT NULL,
  code_hash           text        NOT NULL,
  expires_at          timestamptz NOT NULL,
  password_changed_at timestamptz NOT NULL,
  attempts            integer     NOT NULL DEFAULT 0
);

COMMENT ON TABLE email_change_requests IS
  'Pending sign-in e-mail changes. users.email is only updated once the code sent to new_email is entered.';
