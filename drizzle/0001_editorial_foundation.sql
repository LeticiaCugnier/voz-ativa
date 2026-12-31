CREATE TABLE `audit_logs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`actorUserId` int,
	`action` varchar(100) NOT NULL,
	`entityType` varchar(80) NOT NULL,
	`entityId` varchar(128),
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `audit_logs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `permissions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`permission_key` varchar(100) NOT NULL,
	`description` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `permissions_id` PRIMARY KEY(`id`),
	CONSTRAINT `permissions_permission_key_unique` UNIQUE(`permission_key`)
);
--> statement-breakpoint
CREATE TABLE `role_permissions` (
	`roleId` int NOT NULL,
	`permissionId` int NOT NULL,
	CONSTRAINT `role_permissions_pk` PRIMARY KEY(`roleId`,`permissionId`)
);
--> statement-breakpoint
CREATE TABLE `roles` (
	`id` int AUTO_INCREMENT NOT NULL,
	`role_key` varchar(64) NOT NULL,
	`name` varchar(120) NOT NULL,
	`description` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `roles_id` PRIMARY KEY(`id`),
	CONSTRAINT `roles_role_key_unique` UNIQUE(`role_key`)
);
--> statement-breakpoint
CREATE TABLE `user_roles` (
	`userId` int NOT NULL,
	`roleId` int NOT NULL,
	`assignedByUserId` int,
	`assignedAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `user_roles_pk` PRIMARY KEY(`userId`,`roleId`)
);
--> statement-breakpoint
ALTER TABLE `audit_logs` ADD CONSTRAINT `audit_logs_actorUserId_users_id_fk` FOREIGN KEY (`actorUserId`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `role_permissions` ADD CONSTRAINT `role_permissions_roleId_roles_id_fk` FOREIGN KEY (`roleId`) REFERENCES `roles`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `role_permissions` ADD CONSTRAINT `role_permissions_permissionId_permissions_id_fk` FOREIGN KEY (`permissionId`) REFERENCES `permissions`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `user_roles` ADD CONSTRAINT `user_roles_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `user_roles` ADD CONSTRAINT `user_roles_roleId_roles_id_fk` FOREIGN KEY (`roleId`) REFERENCES `roles`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `user_roles` ADD CONSTRAINT `user_roles_assignedByUserId_users_id_fk` FOREIGN KEY (`assignedByUserId`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `audit_logs_actor_created_idx` ON `audit_logs` (`actorUserId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `audit_logs_entity_created_idx` ON `audit_logs` (`entityType`,`entityId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `role_permissions_permission_idx` ON `role_permissions` (`permissionId`);--> statement-breakpoint
CREATE INDEX `user_roles_role_idx` ON `user_roles` (`roleId`);

--> statement-breakpoint
INSERT INTO `roles` (`role_key`, `name`, `description`) VALUES
  ('admin', 'Administradora ou administrador', 'Acesso integral ao painel editorial e à gestão de acessos.'),
  ('editor', 'Editora ou editor', 'Acesso editorial e permissão para publicar conteúdos.'),
  ('reporter', 'Repórter', 'Acesso ao painel e criação de conteúdo para revisão.');
--> statement-breakpoint
INSERT INTO `permissions` (`permission_key`, `description`) VALUES
  ('admin.access', 'Acessar o painel administrativo.'),
  ('audit.read', 'Consultar o histórico de auditoria.'),
  ('roles.manage', 'Conceder ou remover funções de usuários.'),
  ('users.manage', 'Consultar e administrar usuários do sistema.'),
  ('news.create', 'Criar e editar conteúdo editorial.'),
  ('news.manage', 'Administrar conteúdo editorial.'),
  ('content.publish', 'Publicar ou agendar conteúdos.');
--> statement-breakpoint
INSERT INTO `role_permissions` (`roleId`, `permissionId`)
SELECT r.`id`, p.`id` FROM `roles` r CROSS JOIN `permissions` p
WHERE r.`role_key` = 'admin';
--> statement-breakpoint
INSERT INTO `role_permissions` (`roleId`, `permissionId`)
SELECT r.`id`, p.`id` FROM `roles` r CROSS JOIN `permissions` p
WHERE r.`role_key` = 'editor'
  AND p.`permission_key` IN ('admin.access', 'news.create', 'news.manage', 'content.publish');
--> statement-breakpoint
INSERT INTO `role_permissions` (`roleId`, `permissionId`)
SELECT r.`id`, p.`id` FROM `roles` r CROSS JOIN `permissions` p
WHERE r.`role_key` = 'reporter'
  AND p.`permission_key` IN ('admin.access', 'news.create');
