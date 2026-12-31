CREATE TABLE social_posts (
 id INT AUTO_INCREMENT PRIMARY KEY,
 news_article_id INT NOT NULL,
 platform ENUM('facebook','instagram') NOT NULL,
 caption TEXT NOT NULL,
 media_asset_id INT NULL,
 scheduled_at TIMESTAMP NULL,
 status ENUM('pending','sent','failed','cancelled') NOT NULL DEFAULT 'pending',
 external_id VARCHAR(190) NULL,
 error_message VARCHAR(500) NULL,
 created_by_user_id INT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 INDEX social_posts_article_idx (news_article_id, platform),
 INDEX social_posts_queue_idx (status, scheduled_at),
 CONSTRAINT social_posts_article_fk FOREIGN KEY (news_article_id) REFERENCES news_articles(id),
 CONSTRAINT social_posts_media_fk FOREIGN KEY (media_asset_id) REFERENCES media_assets(id) ON DELETE SET NULL,
 CONSTRAINT social_posts_user_fk FOREIGN KEY (created_by_user_id) REFERENCES users(id) ON DELETE SET NULL
);
