CREATE TABLE `news_review_notes` (
	`id` int AUTO_INCREMENT NOT NULL,
	`news_article_id` int NOT NULL,
	`news_revision_id` int NOT NULL,
	`actor_user_id` int,
	`kind` enum('comment','rejection') NOT NULL,
	`body` text NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `news_review_notes_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `news_worker_settings` (
	`id` int NOT NULL,
	`task_uid` varchar(128),
	`state` enum('inactive','provisioning','active','error') NOT NULL DEFAULT 'inactive',
	`lease_until` timestamp,
	`last_error_code` varchar(80),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `news_worker_settings_id` PRIMARY KEY(`id`),
	CONSTRAINT `news_worker_settings_task_uid_unique` UNIQUE(`task_uid`)
);
--> statement-breakpoint
ALTER TABLE `news_schedules` ADD `approved_version` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `news_review_notes` ADD CONSTRAINT `news_review_notes_news_article_id_news_articles_id_fk` FOREIGN KEY (`news_article_id`) REFERENCES `news_articles`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `news_review_notes` ADD CONSTRAINT `news_review_notes_news_revision_id_news_revisions_id_fk` FOREIGN KEY (`news_revision_id`) REFERENCES `news_revisions`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `news_review_notes` ADD CONSTRAINT `news_review_notes_actor_user_id_users_id_fk` FOREIGN KEY (`actor_user_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `news_review_notes_article_revision_created_idx` ON `news_review_notes` (`news_article_id`,`news_revision_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `news_review_notes_actor_created_idx` ON `news_review_notes` (`actor_user_id`,`created_at`);

--> statement-breakpoint
INSERT INTO `permissions` (`permission_key`, `description`)
VALUES ('news.review', 'Revisar, comentar, aprovar e rejeitar matérias enviadas para revisão.')
ON DUPLICATE KEY UPDATE `description` = 'Revisar, comentar, aprovar e rejeitar matérias enviadas para revisão.';
--> statement-breakpoint
INSERT IGNORE INTO `role_permissions` (`roleId`, `permissionId`)
SELECT r.`id`, p.`id`
FROM `roles` r
INNER JOIN `permissions` p ON p.`permission_key` = 'news.review'
WHERE r.`role_key` IN ('admin', 'editor');
--> statement-breakpoint
INSERT INTO `news_worker_settings` (`id`, `state`)
VALUES (1, 'inactive')
ON DUPLICATE KEY UPDATE `id` = VALUES(`id`);
