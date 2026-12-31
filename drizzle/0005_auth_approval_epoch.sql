ALTER TABLE `auth_sessions` ADD COLUMN IF NOT EXISTS `approval_version` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `email_access_requests` ADD COLUMN IF NOT EXISTS `approval_version` int DEFAULT 0 NOT NULL;
