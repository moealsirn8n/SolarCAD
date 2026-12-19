ALTER TABLE account_tickets
  ADD COLUMN mail_seed uuid,
  ADD COLUMN mail_due timestamptz,
  ADD COLUMN mail_accepted timestamptz,
  ADD COLUMN mail_attempts integer NOT NULL DEFAULT 0,
  ADD CONSTRAINT account_tickets_mail CHECK ((mail_due IS NULL)=(mail_seed IS NULL));
--> statement-breakpoint
CREATE INDEX account_tickets_mail_due ON account_tickets(mail_due) WHERE mail_due IS NOT NULL;
--> statement-breakpoint
ALTER TABLE workspace_invites
  ADD COLUMN mail_seed uuid,
  ADD COLUMN mail_due timestamptz,
  ADD COLUMN mail_accepted timestamptz,
  ADD COLUMN mail_attempts integer NOT NULL DEFAULT 0,
  ADD CONSTRAINT workspace_invites_mail CHECK ((mail_due IS NULL)=(mail_seed IS NULL));
--> statement-breakpoint
CREATE INDEX workspace_invites_mail_due ON workspace_invites(mail_due) WHERE mail_due IS NOT NULL;
