import { relations } from "drizzle-orm";
import {
  authors,
  categories,
  emailAccessRequests,
  emailIdentities,
  mediaAssets,
  newsArticles,
  newsMedia,
  newsRevisions,
  newsReviewNotes,
  newsSchedules,
  newsSources,
  newsTags,
  roles,
  sources,
  tags,
  users,
} from "./schema";

// Schema-only relations for legacy tables still present in the shared database.
export const emailIdentityRelations = relations(emailIdentities, ({ one }) => ({
  user: one(users, {
    fields: [emailIdentities.userId],
    references: [users.id],
  }),
}));

export const emailAccessRequestRelations = relations(emailAccessRequests, ({ one }) => ({
  reviewer: one(users, {
    fields: [emailAccessRequests.reviewedByUserId],
    references: [users.id],
    relationName: "emailAccessReviewer",
  }),
  grantedRole: one(roles, {
    fields: [emailAccessRequests.grantedRoleId],
    references: [roles.id],
  }),
}));

export const authorsRelations = relations(authors, ({ many, one }) => ({
  user: one(users, {
    fields: [authors.userId],
    references: [users.id],
  }),
  articles: many(newsArticles),
}));

export const categoriesRelations = relations(categories, ({ many }) => ({
  articles: many(newsArticles),
}));

export const tagsRelations = relations(tags, ({ many }) => ({
  newsTags: many(newsTags),
}));

export const sourcesRelations = relations(sources, ({ many }) => ({
  newsSources: many(newsSources),
}));

export const mediaAssetsRelations = relations(mediaAssets, ({ many, one }) => ({
  newsMedia: many(newsMedia),
  uploader: one(users, {
    fields: [mediaAssets.uploadedByUserId],
    references: [users.id],
    relationName: "mediaUploader",
  }),
}));

export const newsArticlesRelations = relations(newsArticles, ({ many, one }) => ({
  category: one(categories, {
    fields: [newsArticles.categoryId],
    references: [categories.id],
  }),
  author: one(authors, {
    fields: [newsArticles.authorId],
    references: [authors.id],
  }),
  creator: one(users, {
    fields: [newsArticles.createdByUserId],
    references: [users.id],
    relationName: "newsCreator",
  }),
  editor: one(users, {
    fields: [newsArticles.updatedByUserId],
    references: [users.id],
    relationName: "newsEditor",
  }),
  approver: one(users, {
    fields: [newsArticles.approvedByUserId],
    references: [users.id],
    relationName: "newsApprover",
  }),
  publisher: one(users, {
    fields: [newsArticles.publishedByUserId],
    references: [users.id],
    relationName: "newsPublisher",
  }),
  tags: many(newsTags),
  sources: many(newsSources),
  media: many(newsMedia),
  revisions: many(newsRevisions),
  reviewNotes: many(newsReviewNotes),
  schedule: one(newsSchedules),
}));

export const newsTagsRelations = relations(newsTags, ({ one }) => ({
  article: one(newsArticles, {
    fields: [newsTags.newsArticleId],
    references: [newsArticles.id],
  }),
  tag: one(tags, {
    fields: [newsTags.tagId],
    references: [tags.id],
  }),
}));

export const newsSourcesRelations = relations(newsSources, ({ one }) => ({
  article: one(newsArticles, {
    fields: [newsSources.newsArticleId],
    references: [newsArticles.id],
  }),
  source: one(sources, {
    fields: [newsSources.sourceId],
    references: [sources.id],
  }),
}));

export const newsMediaRelations = relations(newsMedia, ({ one }) => ({
  article: one(newsArticles, {
    fields: [newsMedia.newsArticleId],
    references: [newsArticles.id],
  }),
  asset: one(mediaAssets, {
    fields: [newsMedia.mediaAssetId],
    references: [mediaAssets.id],
  }),
}));

export const newsRevisionsRelations = relations(
  newsRevisions,
  ({ many, one }) => ({
    article: one(newsArticles, {
      fields: [newsRevisions.newsArticleId],
      references: [newsArticles.id],
    }),
    actor: one(users, {
      fields: [newsRevisions.actorUserId],
      references: [users.id],
      relationName: "newsRevisionActor",
    }),
    reviewNotes: many(newsReviewNotes),
  })
);

export const newsReviewNotesRelations = relations(
  newsReviewNotes,
  ({ one }) => ({
    article: one(newsArticles, {
      fields: [newsReviewNotes.newsArticleId],
      references: [newsArticles.id],
    }),
    revision: one(newsRevisions, {
      fields: [newsReviewNotes.newsRevisionId],
      references: [newsRevisions.id],
    }),
    actor: one(users, {
      fields: [newsReviewNotes.actorUserId],
      references: [users.id],
      relationName: "newsReviewNoteActor",
    }),
  })
);

export const newsSchedulesRelations = relations(newsSchedules, ({ one }) => ({
  article: one(newsArticles, {
    fields: [newsSchedules.newsArticleId],
    references: [newsArticles.id],
  }),
}));

export const usersEditorialRelations = relations(users, ({ many }) => ({
  authorProfiles: many(authors),
  createdArticles: many(newsArticles, { relationName: "newsCreator" }),
  editedArticles: many(newsArticles, { relationName: "newsEditor" }),
  approvedArticles: many(newsArticles, { relationName: "newsApprover" }),
  publishedArticles: many(newsArticles, { relationName: "newsPublisher" }),
  uploadedMedia: many(mediaAssets, { relationName: "mediaUploader" }),
  articleRevisions: many(newsRevisions, { relationName: "newsRevisionActor" }),
  reviewNotes: many(newsReviewNotes, { relationName: "newsReviewNoteActor" }),
}));
