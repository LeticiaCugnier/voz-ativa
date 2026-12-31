CREATE TABLE `authors` (
	`id` int AUTO_INCREMENT NOT NULL,
	`user_id` int,
	`public_name` varchar(160) NOT NULL,
	`public_title` varchar(160),
	`is_pseudonym` boolean NOT NULL DEFAULT false,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `authors_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `categories` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(120) NOT NULL,
	`slug` varchar(190) NOT NULL,
	`description` text,
	`created_by_user_id` int,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `categories_id` PRIMARY KEY(`id`),
	CONSTRAINT `categories_slug_unique` UNIQUE(`slug`),
	CONSTRAINT `categories_name_unique` UNIQUE(`name`)
);
--> statement-breakpoint
CREATE TABLE `media_assets` (
	`id` int AUTO_INCREMENT NOT NULL,
	`object_key` varchar(512) NOT NULL,
	`media_type` enum('image','video','audio') NOT NULL,
	`mime_type` varchar(120) NOT NULL,
	`size_bytes` int NOT NULL,
	`original_file_name` varchar(255),
	`uploaded_by_user_id` int,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `media_assets_id` PRIMARY KEY(`id`),
	CONSTRAINT `media_assets_object_key_unique` UNIQUE(`object_key`)
);
--> statement-breakpoint
CREATE TABLE `news_articles` (
	`id` int AUTO_INCREMENT NOT NULL,
	`slug` varchar(190) NOT NULL,
	`title` varchar(220) NOT NULL,
	`subtitle` varchar(300),
	`summary` varchar(500),
	`body` text NOT NULL,
	`status` enum('draft','review','approved','scheduled','published','archived') NOT NULL DEFAULT 'draft',
	`category_id` int,
	`author_id` int,
	`byline_name` varchar(160),
	`byline_title` varchar(160),
	`created_by_user_id` int,
	`updated_by_user_id` int,
	`approved_by_user_id` int,
	`published_by_user_id` int,
	`submitted_at` timestamp,
	`approved_at` timestamp,
	`scheduled_at` timestamp,
	`published_at` timestamp,
	`archived_at` timestamp,
	`version` int NOT NULL DEFAULT 1,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `news_articles_id` PRIMARY KEY(`id`),
	CONSTRAINT `news_articles_slug_unique` UNIQUE(`slug`)
);
--> statement-breakpoint
CREATE TABLE `news_media` (
	`id` int AUTO_INCREMENT NOT NULL,
	`news_article_id` int NOT NULL,
	`media_asset_id` int NOT NULL,
	`role` enum('hero','inline','video','audio') NOT NULL DEFAULT 'inline',
	`sort_order` int NOT NULL DEFAULT 0,
	`alt_text` varchar(300),
	`caption` varchar(500),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `news_media_id` PRIMARY KEY(`id`),
	CONSTRAINT `news_media_article_asset_unique` UNIQUE(`news_article_id`,`media_asset_id`)
);
--> statement-breakpoint
CREATE TABLE `news_revisions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`news_article_id` int NOT NULL,
	`revision_number` int NOT NULL,
	`actor_user_id` int,
	`action` varchar(40) NOT NULL,
	`change_summary` varchar(500),
	`snapshot` json NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `news_revisions_id` PRIMARY KEY(`id`),
	CONSTRAINT `news_revisions_article_revision_unique` UNIQUE(`news_article_id`,`revision_number`)
);
--> statement-breakpoint
CREATE TABLE `news_schedules` (
	`id` int AUTO_INCREMENT NOT NULL,
	`news_article_id` int NOT NULL,
	`task_uid` varchar(128),
	`due_at` timestamp NOT NULL,
	`status` enum('pending','active','completed','cancelled','failed') NOT NULL DEFAULT 'pending',
	`attempt_count` int NOT NULL DEFAULT 0,
	`last_attempt_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `news_schedules_id` PRIMARY KEY(`id`),
	CONSTRAINT `news_schedules_article_unique` UNIQUE(`news_article_id`),
	CONSTRAINT `news_schedules_task_uid_unique` UNIQUE(`task_uid`)
);
--> statement-breakpoint
CREATE TABLE `news_sources` (
	`news_article_id` int NOT NULL,
	`source_id` int NOT NULL,
	`reference_note` varchar(500),
	CONSTRAINT `news_sources_pk` PRIMARY KEY(`news_article_id`,`source_id`)
);
--> statement-breakpoint
CREATE TABLE `news_tags` (
	`news_article_id` int NOT NULL,
	`tag_id` int NOT NULL,
	CONSTRAINT `news_tags_pk` PRIMARY KEY(`news_article_id`,`tag_id`)
);
--> statement-breakpoint
CREATE TABLE `sources` (
	`id` int AUTO_INCREMENT NOT NULL,
	`title` varchar(240) NOT NULL,
	`organization` varchar(200),
	`url` varchar(2048) NOT NULL,
	`published_at` timestamp,
	`accessed_at` timestamp NOT NULL DEFAULT (now()),
	`notes` text,
	`created_by_user_id` int,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `sources_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `tags` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(100) NOT NULL,
	`slug` varchar(190) NOT NULL,
	`created_by_user_id` int,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `tags_id` PRIMARY KEY(`id`),
	CONSTRAINT `tags_slug_unique` UNIQUE(`slug`),
	CONSTRAINT `tags_name_unique` UNIQUE(`name`)
);
--> statement-breakpoint
ALTER TABLE `authors` ADD CONSTRAINT `authors_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `categories` ADD CONSTRAINT `categories_created_by_user_id_users_id_fk` FOREIGN KEY (`created_by_user_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `media_assets` ADD CONSTRAINT `media_assets_uploaded_by_user_id_users_id_fk` FOREIGN KEY (`uploaded_by_user_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `news_articles` ADD CONSTRAINT `news_articles_category_id_categories_id_fk` FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `news_articles` ADD CONSTRAINT `news_articles_author_id_authors_id_fk` FOREIGN KEY (`author_id`) REFERENCES `authors`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `news_articles` ADD CONSTRAINT `news_articles_created_by_user_id_users_id_fk` FOREIGN KEY (`created_by_user_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `news_articles` ADD CONSTRAINT `news_articles_updated_by_user_id_users_id_fk` FOREIGN KEY (`updated_by_user_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `news_articles` ADD CONSTRAINT `news_articles_approved_by_user_id_users_id_fk` FOREIGN KEY (`approved_by_user_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `news_articles` ADD CONSTRAINT `news_articles_published_by_user_id_users_id_fk` FOREIGN KEY (`published_by_user_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `news_media` ADD CONSTRAINT `news_media_news_article_id_news_articles_id_fk` FOREIGN KEY (`news_article_id`) REFERENCES `news_articles`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `news_media` ADD CONSTRAINT `news_media_media_asset_id_media_assets_id_fk` FOREIGN KEY (`media_asset_id`) REFERENCES `media_assets`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `news_revisions` ADD CONSTRAINT `news_revisions_news_article_id_news_articles_id_fk` FOREIGN KEY (`news_article_id`) REFERENCES `news_articles`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `news_revisions` ADD CONSTRAINT `news_revisions_actor_user_id_users_id_fk` FOREIGN KEY (`actor_user_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `news_schedules` ADD CONSTRAINT `news_schedules_news_article_id_news_articles_id_fk` FOREIGN KEY (`news_article_id`) REFERENCES `news_articles`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `news_sources` ADD CONSTRAINT `news_sources_news_article_id_news_articles_id_fk` FOREIGN KEY (`news_article_id`) REFERENCES `news_articles`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `news_sources` ADD CONSTRAINT `news_sources_source_id_sources_id_fk` FOREIGN KEY (`source_id`) REFERENCES `sources`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `news_tags` ADD CONSTRAINT `news_tags_news_article_id_news_articles_id_fk` FOREIGN KEY (`news_article_id`) REFERENCES `news_articles`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `news_tags` ADD CONSTRAINT `news_tags_tag_id_tags_id_fk` FOREIGN KEY (`tag_id`) REFERENCES `tags`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `sources` ADD CONSTRAINT `sources_created_by_user_id_users_id_fk` FOREIGN KEY (`created_by_user_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `tags` ADD CONSTRAINT `tags_created_by_user_id_users_id_fk` FOREIGN KEY (`created_by_user_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `authors_user_id_idx` ON `authors` (`user_id`);--> statement-breakpoint
CREATE INDEX `authors_public_name_idx` ON `authors` (`public_name`);--> statement-breakpoint
CREATE INDEX `media_assets_uploader_idx` ON `media_assets` (`uploaded_by_user_id`);--> statement-breakpoint
CREATE INDEX `news_articles_status_published_idx` ON `news_articles` (`status`,`published_at`);--> statement-breakpoint
CREATE INDEX `news_articles_status_scheduled_idx` ON `news_articles` (`status`,`scheduled_at`);--> statement-breakpoint
CREATE INDEX `news_articles_category_public_idx` ON `news_articles` (`category_id`,`status`,`published_at`);--> statement-breakpoint
CREATE INDEX `news_articles_creator_status_idx` ON `news_articles` (`created_by_user_id`,`status`,`updated_at`);--> statement-breakpoint
CREATE INDEX `news_media_article_order_idx` ON `news_media` (`news_article_id`,`sort_order`);--> statement-breakpoint
CREATE INDEX `news_revisions_article_created_idx` ON `news_revisions` (`news_article_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `news_revisions_actor_created_idx` ON `news_revisions` (`actor_user_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `news_schedules_status_due_idx` ON `news_schedules` (`status`,`due_at`);--> statement-breakpoint
CREATE INDEX `news_sources_source_id_idx` ON `news_sources` (`source_id`);--> statement-breakpoint
CREATE INDEX `news_tags_tag_id_idx` ON `news_tags` (`tag_id`);--> statement-breakpoint
CREATE INDEX `sources_title_idx` ON `sources` (`title`);