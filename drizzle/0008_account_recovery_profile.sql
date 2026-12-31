ALTER TABLE `users` ADD COLUMN `phone` varchar(40);--> statement-breakpoint
ALTER TABLE `users` ADD COLUMN `reporter_signature` varchar(200);--> statement-breakpoint
ALTER TABLE `users` ADD COLUMN `editorial_signature` varchar(200);--> statement-breakpoint
ALTER TABLE `users` ADD COLUMN `profile_update_required` boolean NOT NULL DEFAULT false;--> statement-breakpoint
ALTER TABLE `email_auth_tokens` MODIFY COLUMN `purpose` enum('login','access_request','owner_bootstrap','password_reset') NOT NULL;--> statement-breakpoint
ALTER TABLE `auth_login_attempts` MODIFY COLUMN `action` enum('login','access_request','password_reset','email_change') NOT NULL;--> statement-breakpoint
CREATE TABLE `email_change_tokens` (
  `id` int AUTO_INCREMENT NOT NULL,
  `user_id` int NOT NULL,
  `normalized_email` varchar(320) NOT NULL,
  `token_hash` varchar(64) NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT (now()),
  `expires_at` timestamp NOT NULL,
  `consumed_at` timestamp,
  CONSTRAINT `email_change_tokens_id` PRIMARY KEY(`id`),
  CONSTRAINT `email_change_tokens_hash_unique` UNIQUE(`token_hash`),
  CONSTRAINT `email_change_tokens_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action
);--> statement-breakpoint
CREATE INDEX `email_change_tokens_user_exp_idx` ON `email_change_tokens` (`user_id`,`expires_at`);--> statement-breakpoint
CREATE INDEX `email_change_tokens_email_idx` ON `email_change_tokens` (`normalized_email`);
