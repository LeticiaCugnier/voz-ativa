CREATE TABLE `auth_login_attempts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`email_hash` varchar(64) NOT NULL,
	`ip_hash` varchar(64) NOT NULL,
	`action` enum('login','access_request') NOT NULL,
	`attempted_at` timestamp NOT NULL DEFAULT (now()),
	`expires_at` timestamp NOT NULL,
	CONSTRAINT `auth_login_attempts_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `auth_sessions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`access_request_id` int NOT NULL,
	`user_id` int NOT NULL,
	`token_hash` varchar(64) NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`expires_at` timestamp NOT NULL,
	`last_used_at` timestamp,
	`revoked_at` timestamp,
	CONSTRAINT `auth_sessions_id` PRIMARY KEY(`id`),
	CONSTRAINT `auth_sessions_token_hash_unique` UNIQUE(`token_hash`)
);
--> statement-breakpoint
ALTER TABLE `users` MODIFY COLUMN `openId` varchar(64);--> statement-breakpoint
ALTER TABLE `email_access_requests` ADD `password_hash` varchar(255);--> statement-breakpoint
ALTER TABLE `email_access_requests` ADD `user_id` int;--> statement-breakpoint
ALTER TABLE `auth_sessions` ADD CONSTRAINT `auth_sessions_access_request_id_email_access_requests_id_fk` FOREIGN KEY (`access_request_id`) REFERENCES `email_access_requests`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `auth_sessions` ADD CONSTRAINT `auth_sessions_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `auth_login_attempts_email_action_time_idx` ON `auth_login_attempts` (`email_hash`,`action`,`attempted_at`);--> statement-breakpoint
CREATE INDEX `auth_login_attempts_ip_action_time_idx` ON `auth_login_attempts` (`ip_hash`,`action`,`attempted_at`);--> statement-breakpoint
CREATE INDEX `auth_login_attempts_expires_idx` ON `auth_login_attempts` (`expires_at`);--> statement-breakpoint
CREATE INDEX `auth_sessions_user_exp_idx` ON `auth_sessions` (`user_id`,`expires_at`);--> statement-breakpoint
CREATE INDEX `auth_sessions_request_exp_idx` ON `auth_sessions` (`access_request_id`,`expires_at`);--> statement-breakpoint
ALTER TABLE `email_access_requests` ADD CONSTRAINT `email_access_requests_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `email_access_requests_user_id_idx` ON `email_access_requests` (`user_id`);