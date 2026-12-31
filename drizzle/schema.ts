import {
  boolean,
  index,
  int,
  json,
  mysqlEnum,
  mysqlTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";

/** Contas da aplicação; openId permanece apenas para identidades legadas. */
export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  phone: varchar("phone", { length: 40 }),
  reporterSignature: varchar("reporter_signature", { length: 200 }),
  editorialSignature: varchar("editorial_signature", { length: 200 }),
  profileUpdateRequired: boolean("profile_update_required").default(false).notNull(),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export const roles = mysqlTable(
  "roles",
  {
    id: int("id").autoincrement().primaryKey(),
    key: varchar("role_key", { length: 64 }).notNull(),
    name: varchar("name", { length: 120 }).notNull(),
    description: text("description"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => ({
    keyUnique: uniqueIndex("roles_role_key_unique").on(table.key),
  })
);

export const permissions = mysqlTable(
  "permissions",
  {
    id: int("id").autoincrement().primaryKey(),
    key: varchar("permission_key", { length: 100 }).notNull(),
    description: text("description"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => ({
    keyUnique: uniqueIndex("permissions_permission_key_unique").on(table.key),
  })
);

export const userRoles = mysqlTable(
  "user_roles",
  {
    userId: int("userId")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    roleId: int("roleId")
      .notNull()
      .references(() => roles.id, { onDelete: "cascade" }),
    assignedByUserId: int("assignedByUserId").references(() => users.id, {
      onDelete: "set null",
    }),
    assignedAt: timestamp("assignedAt").defaultNow().notNull(),
  },
  table => ({
    pk: primaryKey({
      columns: [table.userId, table.roleId],
      name: "user_roles_pk",
    }),
    roleLookup: index("user_roles_role_idx").on(table.roleId),
  })
);

export const rolePermissions = mysqlTable(
  "role_permissions",
  {
    roleId: int("roleId")
      .notNull()
      .references(() => roles.id, { onDelete: "cascade" }),
    permissionId: int("permissionId")
      .notNull()
      .references(() => permissions.id, { onDelete: "cascade" }),
  },
  table => ({
    pk: primaryKey({
      columns: [table.roleId, table.permissionId],
      name: "role_permissions_pk",
    }),
    permissionLookup: index("role_permissions_permission_idx").on(
      table.permissionId
    ),
  })
);

export const auditLogs = mysqlTable(
  "audit_logs",
  {
    id: int("id").autoincrement().primaryKey(),
    actorUserId: int("actorUserId").references(() => users.id, {
      onDelete: "set null",
    }),
    action: varchar("action", { length: 100 }).notNull(),
    entityType: varchar("entityType", { length: 80 }).notNull(),
    entityId: varchar("entityId", { length: 128 }),
    metadata: json("metadata").$type<Record<string, unknown> | null>(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => ({
    actorCreated: index("audit_logs_actor_created_idx").on(
      table.actorUserId,
      table.createdAt
    ),
    entityCreated: index("audit_logs_entity_created_idx").on(
      table.entityType,
      table.entityId,
      table.createdAt
    ),
  })
);

/** Legacy schema baseline: these tables remain in the shared database after rollback.
 * No application login, email-sending, or route behavior is enabled by these declarations.
 */
export const emailIdentities = mysqlTable(
  "email_identities",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    normalizedEmail: varchar("normalized_email", { length: 320 }).notNull(),
    verifiedAt: timestamp("verified_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  table => ({
    emailUnique: uniqueIndex("email_identities_email_unique").on(
      table.normalizedEmail
    ),
    userUnique: uniqueIndex("email_identities_user_unique").on(table.userId),
  })
);

export const emailAccessRequests = mysqlTable(
  "email_access_requests",
  {
    id: int("id").autoincrement().primaryKey(),
    normalizedEmail: varchar("normalized_email", { length: 320 }).notNull(),
    displayName: varchar("display_name", { length: 160 }),
    status: mysqlEnum("status", ["pending", "approved", "rejected"])
      .default("pending")
      .notNull(),
    passwordHash: varchar("password_hash", { length: 255 }),
    userId: int("user_id").references(() => users.id, { onDelete: "set null" }),
    requestedAt: timestamp("requested_at").defaultNow().notNull(),
    verifiedAt: timestamp("verified_at").defaultNow().notNull(),
    reviewedByUserId: int("reviewed_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    reviewedAt: timestamp("reviewed_at"),
    approvalVersion: int("approval_version").default(0).notNull(),
    grantedRoleId: int("granted_role_id").references(() => roles.id, {
      onDelete: "set null",
    }),
  },
  table => ({
    emailUnique: uniqueIndex("email_access_requests_email_unique").on(
      table.normalizedEmail
    ),
    userLookup: index("email_access_requests_user_id_idx").on(table.userId),
    statusRequested: index("email_access_requests_status_requested_idx").on(
      table.status,
      table.requestedAt
    ),
  })
);

export const emailAuthTokens = mysqlTable(
  "email_auth_tokens",
  {
    id: int("id").autoincrement().primaryKey(),
    normalizedEmail: varchar("normalized_email", { length: 320 }).notNull(),
    tokenHash: varchar("token_hash", { length: 64 }).notNull(),
    purpose: mysqlEnum("purpose", [
      "login",
      "access_request",
      "owner_bootstrap",
      "password_reset",
    ]).notNull(),
    ipHash: varchar("ip_hash", { length: 64 }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    consumedAt: timestamp("consumed_at"),
  },
  table => ({
    tokenUnique: uniqueIndex("email_auth_tokens_hash_unique").on(
      table.tokenHash
    ),
    emailCreated: index("email_auth_tokens_email_created_idx").on(
      table.normalizedEmail,
      table.createdAt
    ),
    ipCreated: index("email_auth_tokens_ip_created_idx").on(
      table.ipHash,
      table.createdAt
    ),
    expires: index("email_auth_tokens_expires_idx").on(table.expiresAt),
  })
);

export const emailChangeTokens = mysqlTable(
  "email_change_tokens",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    normalizedEmail: varchar("normalized_email", { length: 320 }).notNull(),
    tokenHash: varchar("token_hash", { length: 64 }).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    consumedAt: timestamp("consumed_at"),
  },
  table => ({
    tokenUnique: uniqueIndex("email_change_tokens_hash_unique").on(table.tokenHash),
    userExpires: index("email_change_tokens_user_exp_idx").on(table.userId, table.expiresAt),
    emailLookup: index("email_change_tokens_email_idx").on(table.normalizedEmail),
  })
);

export const emailAuthSettings = mysqlTable("email_auth_settings", {
  id: int("id").primaryKey(),
  oauthFallbackEnabled: boolean("oauth_fallback_enabled")
    .default(true)
    .notNull(),
  ownerEmailVerifiedAt: timestamp("owner_email_verified_at"),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
});

export const authSessions = mysqlTable(
  "auth_sessions",
  {
    id: int("id").autoincrement().primaryKey(),
    accessRequestId: int("access_request_id")
      .notNull()
      .references(() => emailAccessRequests.id, { onDelete: "cascade" }),
    userId: int("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: varchar("token_hash", { length: 64 }).notNull(),
    approvalVersion: int("approval_version").default(0).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    lastUsedAt: timestamp("last_used_at"),
    revokedAt: timestamp("revoked_at"),
  },
  table => ({
    tokenUnique: uniqueIndex("auth_sessions_token_hash_unique").on(
      table.tokenHash
    ),
    userExpires: index("auth_sessions_user_exp_idx").on(
      table.userId,
      table.expiresAt
    ),
    requestExpires: index("auth_sessions_request_exp_idx").on(
      table.accessRequestId,
      table.expiresAt
    ),
  })
);

export const authLoginAttempts = mysqlTable(
  "auth_login_attempts",
  {
    id: int("id").autoincrement().primaryKey(),
    emailHash: varchar("email_hash", { length: 64 }).notNull(),
    ipHash: varchar("ip_hash", { length: 64 }).notNull(),
    action: mysqlEnum("action", [
      "login",
      "access_request",
      "password_reset",
      "email_change",
    ]).notNull(),
    attemptedAt: timestamp("attempted_at").defaultNow().notNull(),
    expiresAt: timestamp("expires_at").notNull(),
  },
  table => ({
    emailWindow: index("auth_login_attempts_email_action_time_idx").on(
      table.emailHash,
      table.action,
      table.attemptedAt
    ),
    ipWindow: index("auth_login_attempts_ip_action_time_idx").on(
      table.ipHash,
      table.action,
      table.attemptedAt
    ),
    expires: index("auth_login_attempts_expires_idx").on(table.expiresAt),
  })
);

export const authors = mysqlTable(
  "authors",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("user_id").references(() => users.id, { onDelete: "set null" }),
    publicName: varchar("public_name", { length: 160 }).notNull(),
    publicTitle: varchar("public_title", { length: 160 }),
    isPseudonym: boolean("is_pseudonym").default(false).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
  },
  table => ({
    userLookup: index("authors_user_id_idx").on(table.userId),
    nameLookup: index("authors_public_name_idx").on(table.publicName),
  })
);

export const categories = mysqlTable(
  "categories",
  {
    id: int("id").autoincrement().primaryKey(),
    name: varchar("name", { length: 120 }).notNull(),
    slug: varchar("slug", { length: 190 }).notNull(),
    description: text("description"),
    createdByUserId: int("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
  },
  table => ({
    slugUnique: uniqueIndex("categories_slug_unique").on(table.slug),
    nameUnique: uniqueIndex("categories_name_unique").on(table.name),
  })
);

export const tags = mysqlTable(
  "tags",
  {
    id: int("id").autoincrement().primaryKey(),
    name: varchar("name", { length: 100 }).notNull(),
    slug: varchar("slug", { length: 190 }).notNull(),
    createdByUserId: int("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  table => ({
    slugUnique: uniqueIndex("tags_slug_unique").on(table.slug),
    nameUnique: uniqueIndex("tags_name_unique").on(table.name),
  })
);

export const sources = mysqlTable(
  "sources",
  {
    id: int("id").autoincrement().primaryKey(),
    title: varchar("title", { length: 240 }).notNull(),
    organization: varchar("organization", { length: 200 }),
    url: varchar("url", { length: 2048 }).notNull(),
    publishedAt: timestamp("published_at"),
    accessedAt: timestamp("accessed_at").defaultNow().notNull(),
    notes: text("notes"),
    createdByUserId: int("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  table => ({
    titleLookup: index("sources_title_idx").on(table.title),
  })
);

export const mediaAssets = mysqlTable(
  "media_assets",
  {
    id: int("id").autoincrement().primaryKey(),
    objectKey: varchar("object_key", { length: 512 }).notNull(),
    mediaType: mysqlEnum("media_type", ["image", "video", "audio"]).notNull(),
    mimeType: varchar("mime_type", { length: 120 }).notNull(),
    sizeBytes: int("size_bytes").notNull(),
    originalFileName: varchar("original_file_name", { length: 255 }),
    uploadedByUserId: int("uploaded_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  table => ({
    objectKeyUnique: uniqueIndex("media_assets_object_key_unique").on(
      table.objectKey
    ),
    uploaderLookup: index("media_assets_uploader_idx").on(
      table.uploadedByUserId
    ),
  })
);

export const newsArticles = mysqlTable(
  "news_articles",
  {
    id: int("id").autoincrement().primaryKey(),
    slug: varchar("slug", { length: 190 }).notNull(),
    title: varchar("title", { length: 220 }).notNull(),
    subtitle: varchar("subtitle", { length: 300 }),
    summary: varchar("summary", { length: 500 }),
    body: text("body").notNull(),
    status: mysqlEnum("status", [
      "draft",
      "review",
      "approved",
      "scheduled",
      "published",
      "archived",
    ])
      .default("draft")
      .notNull(),
    categoryId: int("category_id").references(() => categories.id, {
      onDelete: "set null",
    }),
    authorId: int("author_id").references(() => authors.id, {
      onDelete: "set null",
    }),
    bylineName: varchar("byline_name", { length: 160 }),
    bylineTitle: varchar("byline_title", { length: 160 }),
    createdByUserId: int("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    updatedByUserId: int("updated_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    approvedByUserId: int("approved_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    publishedByUserId: int("published_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    submittedAt: timestamp("submitted_at"),
    approvedAt: timestamp("approved_at"),
    scheduledAt: timestamp("scheduled_at"),
    publishedAt: timestamp("published_at"),
    archivedAt: timestamp("archived_at"),
    version: int("version").default(1).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
  },
  table => ({
    slugUnique: uniqueIndex("news_articles_slug_unique").on(table.slug),
    statusPublished: index("news_articles_status_published_idx").on(
      table.status,
      table.publishedAt
    ),
    statusScheduled: index("news_articles_status_scheduled_idx").on(
      table.status,
      table.scheduledAt
    ),
    categoryPublic: index("news_articles_category_public_idx").on(
      table.categoryId,
      table.status,
      table.publishedAt
    ),
    creatorStatus: index("news_articles_creator_status_idx").on(
      table.createdByUserId,
      table.status,
      table.updatedAt
    ),
  })
);

export const newsTags = mysqlTable(
  "news_tags",
  {
    newsArticleId: int("news_article_id")
      .notNull()
      .references(() => newsArticles.id, { onDelete: "restrict" }),
    tagId: int("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "restrict" }),
  },
  table => ({
    pk: primaryKey({
      columns: [table.newsArticleId, table.tagId],
      name: "news_tags_pk",
    }),
    tagLookup: index("news_tags_tag_id_idx").on(table.tagId),
  })
);

export const newsSources = mysqlTable(
  "news_sources",
  {
    newsArticleId: int("news_article_id")
      .notNull()
      .references(() => newsArticles.id, { onDelete: "restrict" }),
    sourceId: int("source_id")
      .notNull()
      .references(() => sources.id, { onDelete: "restrict" }),
    referenceNote: varchar("reference_note", { length: 500 }),
  },
  table => ({
    pk: primaryKey({
      columns: [table.newsArticleId, table.sourceId],
      name: "news_sources_pk",
    }),
    sourceLookup: index("news_sources_source_id_idx").on(table.sourceId),
  })
);

export const newsMedia = mysqlTable(
  "news_media",
  {
    id: int("id").autoincrement().primaryKey(),
    newsArticleId: int("news_article_id")
      .notNull()
      .references(() => newsArticles.id, { onDelete: "restrict" }),
    mediaAssetId: int("media_asset_id")
      .notNull()
      .references(() => mediaAssets.id, { onDelete: "restrict" }),
    role: mysqlEnum("role", ["hero", "inline", "video", "audio"])
      .default("inline")
      .notNull(),
    sortOrder: int("sort_order").default(0).notNull(),
    altText: varchar("alt_text", { length: 300 }),
    caption: varchar("caption", { length: 500 }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  table => ({
    articleAssetUnique: uniqueIndex("news_media_article_asset_unique").on(
      table.newsArticleId,
      table.mediaAssetId
    ),
    articleOrder: index("news_media_article_order_idx").on(
      table.newsArticleId,
      table.sortOrder
    ),
  })
);

export const newsRevisions = mysqlTable(
  "news_revisions",
  {
    id: int("id").autoincrement().primaryKey(),
    newsArticleId: int("news_article_id")
      .notNull()
      .references(() => newsArticles.id, { onDelete: "restrict" }),
    revisionNumber: int("revision_number").notNull(),
    actorUserId: int("actor_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    action: varchar("action", { length: 40 }).notNull(),
    changeSummary: varchar("change_summary", { length: 500 }),
    snapshot: json("snapshot").$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  table => ({
    articleRevisionUnique: uniqueIndex(
      "news_revisions_article_revision_unique"
    ).on(table.newsArticleId, table.revisionNumber),
    articleCreated: index("news_revisions_article_created_idx").on(
      table.newsArticleId,
      table.createdAt
    ),
    actorCreated: index("news_revisions_actor_created_idx").on(
      table.actorUserId,
      table.createdAt
    ),
  })
);

export const newsReviewNotes = mysqlTable(
  "news_review_notes",
  {
    id: int("id").autoincrement().primaryKey(),
    newsArticleId: int("news_article_id")
      .notNull()
      .references(() => newsArticles.id, { onDelete: "restrict" }),
    newsRevisionId: int("news_revision_id")
      .notNull()
      .references(() => newsRevisions.id, { onDelete: "restrict" }),
    actorUserId: int("actor_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    kind: mysqlEnum("kind", ["comment", "rejection"]).notNull(),
    body: text("body").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  table => ({
    articleRevisionCreated: index(
      "news_review_notes_article_revision_created_idx"
    ).on(table.newsArticleId, table.newsRevisionId, table.createdAt),
    actorCreated: index("news_review_notes_actor_created_idx").on(
      table.actorUserId,
      table.createdAt
    ),
  })
);

export const newsWorkerSettings = mysqlTable(
  "news_worker_settings",
  {
    id: int("id").primaryKey(),
    taskUid: varchar("task_uid", { length: 128 }),
    state: mysqlEnum("state", ["inactive", "provisioning", "active", "error"])
      .default("inactive")
      .notNull(),
    leaseUntil: timestamp("lease_until"),
    lastErrorCode: varchar("last_error_code", { length: 80 }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
  },
  table => ({
    taskUnique: uniqueIndex("news_worker_settings_task_uid_unique").on(
      table.taskUid
    ),
  })
);

export const newsSchedules = mysqlTable(
  "news_schedules",
  {
    id: int("id").autoincrement().primaryKey(),
    newsArticleId: int("news_article_id")
      .notNull()
      .references(() => newsArticles.id, { onDelete: "restrict" }),
    taskUid: varchar("task_uid", { length: 128 }),
    dueAt: timestamp("due_at").notNull(),
    approvedVersion: int("approved_version").default(0).notNull(),
    status: mysqlEnum("status", [
      "pending",
      "active",
      "completed",
      "cancelled",
      "failed",
    ])
      .default("pending")
      .notNull(),
    attemptCount: int("attempt_count").default(0).notNull(),
    lastAttemptAt: timestamp("last_attempt_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
  },
  table => ({
    articleUnique: uniqueIndex("news_schedules_article_unique").on(
      table.newsArticleId
    ),
    taskUnique: uniqueIndex("news_schedules_task_uid_unique").on(table.taskUid),
    statusDue: index("news_schedules_status_due_idx").on(
      table.status,
      table.dueAt
    ),
  })
);

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;
export type Role = typeof roles.$inferSelect;
export type Permission = typeof permissions.$inferSelect;
export type NewsArticle = typeof newsArticles.$inferSelect;
export type NewNewsArticle = typeof newsArticles.$inferInsert;
export type ArticleRevision = typeof newsRevisions.$inferSelect;

export const socialPosts = mysqlTable("social_posts", {
  id: int("id").autoincrement().primaryKey(),
  newsArticleId: int("news_article_id").notNull().references(() => newsArticles.id, { onDelete: "restrict" }),
  platform: mysqlEnum("platform", ["facebook", "instagram"]).notNull(),
  caption: text("caption").notNull(),
  mediaAssetId: int("media_asset_id").references(() => mediaAssets.id, { onDelete: "set null" }),
  scheduledAt: timestamp("scheduled_at"),
  status: mysqlEnum("status", ["pending", "sent", "failed", "cancelled"]).default("pending").notNull(),
  externalId: varchar("external_id", { length: 190 }),
  errorMessage: varchar("error_message", { length: 500 }),
  createdByUserId: int("created_by_user_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
}, table => ({ articleIdx: index("social_posts_article_idx").on(table.newsArticleId, table.platform), queueIdx: index("social_posts_queue_idx").on(table.status, table.scheduledAt) }));
