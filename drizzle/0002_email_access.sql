CREATE TABLE `email_access_requests` (
	`id` int AUTO_INCREMENT NOT NULL,
	`normalized_email` varchar(320) NOT NULL,
	`status` enum('pending','approved','rejected') NOT NULL DEFAULT 'pending',
	`requested_at` timestamp NOT NULL DEFAULT (now()),
	`verified_at` timestamp NOT NULL DEFAULT (now()),
	`reviewed_by_user_id` int,
	`reviewed_at` timestamp,
	`granted_role_id` int,
	CONSTRAINT `email_access_requests_id` PRIMARY KEY(`id`),
	CONSTRAINT `email_access_requests_email_unique` UNIQUE(`normalized_email`)
);
--> statement-breakpoint
CREATE TABLE `email_auth_settings` (
	`id` int NOT NULL,
	`oauth_fallback_enabled` boolean NOT NULL DEFAULT true,
	`owner_email_verified_at` timestamp,
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `email_auth_settings_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `email_auth_tokens` (
	`id` int AUTO_INCREMENT NOT NULL,
	`normalized_email` varchar(320) NOT NULL,
	`token_hash` varchar(64) NOT NULL,
	`purpose` enum('login','access_request','owner_bootstrap') NOT NULL,
	`ip_hash` varchar(64),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`expires_at` timestamp NOT NULL,
	`consumed_at` timestamp,
	CONSTRAINT `email_auth_tokens_id` PRIMARY KEY(`id`),
	CONSTRAINT `email_auth_tokens_hash_unique` UNIQUE(`token_hash`)
);
--> statement-breakpoint
CREATE TABLE `email_identities` (
	`id` int AUTO_INCREMENT NOT NULL,
	`user_id` int NOT NULL,
	`normalized_email` varchar(320) NOT NULL,
	`verified_at` timestamp NOT NULL DEFAULT (now()),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `email_identities_id` PRIMARY KEY(`id`),
	CONSTRAINT `email_identities_email_unique` UNIQUE(`normalized_email`),
	CONSTRAINT `email_identities_user_unique` UNIQUE(`user_id`)
);
--> statement-breakpoint
ALTER TABLE `email_access_requests` ADD CONSTRAINT `email_access_requests_reviewed_by_user_id_users_id_fk` FOREIGN KEY (`reviewed_by_user_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `email_access_requests` ADD CONSTRAINT `email_access_requests_granted_role_id_roles_id_fk` FOREIGN KEY (`granted_role_id`) REFERENCES `roles`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `email_identities` ADD CONSTRAINT `email_identities_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `email_access_requests_status_requested_idx` ON `email_access_requests` (`status`,`requested_at`);--> statement-breakpoint
CREATE INDEX `email_auth_tokens_email_created_idx` ON `email_auth_tokens` (`normalized_email`,`created_at`);--> statement-breakpoint
CREATE INDEX `email_auth_tokens_ip_created_idx` ON `email_auth_tokens` (`ip_hash`,`created_at`);--> statement-breakpoint
CREATE INDEX `email_auth_tokens_expires_idx` ON `email_auth_tokens` (`expires_at`);

--> statement-breakpoint
INSERT INTO `email_auth_settings` (`id`, `oauth_fallback_enabled`, `owner_email_verified_at`) VALUES (1, true, NULL);
