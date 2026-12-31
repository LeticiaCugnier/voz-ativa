import { and, asc, desc, eq, lte } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import {
  auditLogs,
  categories,
  newsArticles,
  newsSources,
  newsTags,
  sources,
  tags,
} from "../../drizzle/schema";
import { getDb } from "../db";

function databaseUnavailable(): never {
  throw new TRPCError({
    code: "INTERNAL_SERVER_ERROR",
    message: "Banco de dados indisponível.",
  });
}

async function requireDatabase() {
  const db = await getDb();
  if (!db) databaseUnavailable();
  return db;
}

function isDuplicateKeyError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const value = error as { code?: unknown; errno?: unknown };
  return value.code === "ER_DUP_ENTRY" || value.errno === 1062;
}

async function withConflict<T>(message: string, operation: () => Promise<T>) {
  try {
    return await operation();
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw new TRPCError({ code: "CONFLICT", message });
    }
    throw error;
  }
}

export async function listEditorialCatalogForWriter() {
  const db = await requireDatabase();
  const [categoryRows, tagRows, sourceRows] = await Promise.all([
    db
      .select({ id: categories.id, name: categories.name, slug: categories.slug })
      .from(categories)
      .orderBy(asc(categories.name))
      .limit(500),
    db.select({ id: tags.id, name: tags.name, slug: tags.slug })
      .from(tags)
      .orderBy(asc(tags.name))
      .limit(500),
    db
      .select({
        id: sources.id,
        title: sources.title,
        organization: sources.organization,
        url: sources.url,
        publishedAt: sources.publishedAt,
      })
      .from(sources)
      .orderBy(desc(sources.createdAt))
      .limit(500),
  ]);
  return { categories: categoryRows, tags: tagRows, sources: sourceRows };
}

export async function listManagedEditorialCatalog() {
  const db = await requireDatabase();
  const [categoryRows, tagRows, sourceRows] = await Promise.all([
    db.select().from(categories).orderBy(asc(categories.name)).limit(500),
    db.select().from(tags).orderBy(asc(tags.name)).limit(500),
    db.select().from(sources).orderBy(desc(sources.createdAt)).limit(500),
  ]);
  return { categories: categoryRows, tags: tagRows, sources: sourceRows };
}

export async function saveCategory(input: {
  id?: number;
  name: string;
  slug: string;
  description?: string | null;
  actorUserId: number;
}) {
  const db = await requireDatabase();
  return withConflict("Já existe uma categoria com este nome ou endereço.", () =>
    db.transaction(async tx => {
      if (input.id !== undefined) {
        const [existing] = await tx
          .select({ id: categories.id })
          .from(categories)
          .where(eq(categories.id, input.id))
          .limit(1)
          .for("update");
        if (!existing) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Categoria não encontrada." });
        }
        const [slugMatch] = await tx
          .select({ id: categories.id })
          .from(categories)
          .where(eq(categories.slug, input.slug))
          .limit(1);
        const [nameMatch] = await tx
          .select({ id: categories.id })
          .from(categories)
          .where(eq(categories.name, input.name))
          .limit(1);
        if ((slugMatch && slugMatch.id !== input.id) || (nameMatch && nameMatch.id !== input.id)) {
          throw new TRPCError({ code: "CONFLICT", message: "Já existe uma categoria com este nome ou endereço." });
        }
        await tx.update(categories).set({
          name: input.name,
          slug: input.slug,
          description: input.description ?? null,
          updatedAt: new Date(),
        }).where(eq(categories.id, input.id));
      } else {
        const [slugMatch] = await tx
          .select({ id: categories.id })
          .from(categories)
          .where(eq(categories.slug, input.slug))
          .limit(1);
        const [nameMatch] = await tx
          .select({ id: categories.id })
          .from(categories)
          .where(eq(categories.name, input.name))
          .limit(1);
        if (slugMatch || nameMatch) {
          throw new TRPCError({ code: "CONFLICT", message: "Já existe uma categoria com este nome ou endereço." });
        }
        await tx.insert(categories).values({
          name: input.name,
          slug: input.slug,
          description: input.description ?? null,
          createdByUserId: input.actorUserId,
        });
      }
      await tx.insert(auditLogs).values({
        actorUserId: input.actorUserId,
        action: input.id === undefined ? "catalog.category_created" : "catalog.category_updated",
        entityType: "category",
        entityId: input.id === undefined ? null : String(input.id),
        metadata: { name: input.name, slug: input.slug },
      });
      return { success: true };
    })
  );
}

export async function deleteCategory(input: { id: number; actorUserId: number }) {
  const db = await requireDatabase();
  return db.transaction(async tx => {
    const [existing] = await tx
      .select({ id: categories.id, name: categories.name })
      .from(categories)
      .where(eq(categories.id, input.id))
      .limit(1)
      .for("update");
    if (!existing) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Categoria não encontrada." });
    }
    const [used] = await tx
      .select({ id: newsArticles.id })
      .from(newsArticles)
      .where(eq(newsArticles.categoryId, input.id))
      .limit(1);
    if (used) {
      throw new TRPCError({ code: "CONFLICT", message: "A categoria está associada a uma ou mais notícias e não pode ser removida." });
    }
    await tx.delete(categories).where(eq(categories.id, input.id));
    await tx.insert(auditLogs).values({
      actorUserId: input.actorUserId,
      action: "catalog.category_deleted",
      entityType: "category",
      entityId: String(input.id),
      metadata: { name: existing.name },
    });
    return { success: true };
  });
}

export async function saveTag(input: {
  id?: number;
  name: string;
  slug: string;
  actorUserId: number;
}) {
  const db = await requireDatabase();
  return withConflict("Já existe uma tag com este nome ou endereço.", () =>
    db.transaction(async tx => {
      if (input.id !== undefined) {
        const [existing] = await tx
          .select({ id: tags.id })
          .from(tags)
          .where(eq(tags.id, input.id))
          .limit(1)
          .for("update");
        if (!existing) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Tag não encontrada." });
        }
        const [slugMatch] = await tx.select({ id: tags.id }).from(tags).where(eq(tags.slug, input.slug)).limit(1);
        const [nameMatch] = await tx.select({ id: tags.id }).from(tags).where(eq(tags.name, input.name)).limit(1);
        if ((slugMatch && slugMatch.id !== input.id) || (nameMatch && nameMatch.id !== input.id)) {
          throw new TRPCError({ code: "CONFLICT", message: "Já existe uma tag com este nome ou endereço." });
        }
        await tx.update(tags).set({ name: input.name, slug: input.slug }).where(eq(tags.id, input.id));
      } else {
        const [slugMatch] = await tx.select({ id: tags.id }).from(tags).where(eq(tags.slug, input.slug)).limit(1);
        const [nameMatch] = await tx.select({ id: tags.id }).from(tags).where(eq(tags.name, input.name)).limit(1);
        if (slugMatch || nameMatch) {
          throw new TRPCError({ code: "CONFLICT", message: "Já existe uma tag com este nome ou endereço." });
        }
        await tx.insert(tags).values({ name: input.name, slug: input.slug, createdByUserId: input.actorUserId });
      }
      await tx.insert(auditLogs).values({
        actorUserId: input.actorUserId,
        action: input.id === undefined ? "catalog.tag_created" : "catalog.tag_updated",
        entityType: "tag",
        entityId: input.id === undefined ? null : String(input.id),
        metadata: { name: input.name, slug: input.slug },
      });
      return { success: true };
    })
  );
}

export async function deleteTag(input: { id: number; actorUserId: number }) {
  const db = await requireDatabase();
  return db.transaction(async tx => {
    const [existing] = await tx.select({ id: tags.id, name: tags.name }).from(tags).where(eq(tags.id, input.id)).limit(1).for("update");
    if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Tag não encontrada." });
    const [used] = await tx.select({ newsArticleId: newsTags.newsArticleId }).from(newsTags).where(eq(newsTags.tagId, input.id)).limit(1);
    if (used) throw new TRPCError({ code: "CONFLICT", message: "A tag está associada a uma ou mais notícias e não pode ser removida." });
    await tx.delete(tags).where(eq(tags.id, input.id));
    await tx.insert(auditLogs).values({ actorUserId: input.actorUserId, action: "catalog.tag_deleted", entityType: "tag", entityId: String(input.id), metadata: { name: existing.name } });
    return { success: true };
  });
}

export async function saveSource(input: {
  id?: number;
  title: string;
  organization?: string | null;
  url: string;
  publishedAt?: Date | null;
  notes?: string | null;
  actorUserId: number;
}) {
  const db = await requireDatabase();
  return db.transaction(async tx => {
    if (input.id !== undefined) {
      const [existing] = await tx.select({ id: sources.id }).from(sources).where(eq(sources.id, input.id)).limit(1).for("update");
      if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Fonte não encontrada." });
      await tx.update(sources).set({
        title: input.title,
        organization: input.organization ?? null,
        url: input.url,
        publishedAt: input.publishedAt ?? null,
        notes: input.notes ?? null,
      }).where(eq(sources.id, input.id));
    } else {
      await tx.insert(sources).values({
        title: input.title,
        organization: input.organization ?? null,
        url: input.url,
        publishedAt: input.publishedAt ?? null,
        notes: input.notes ?? null,
        createdByUserId: input.actorUserId,
      });
    }
    await tx.insert(auditLogs).values({
      actorUserId: input.actorUserId,
      action: input.id === undefined ? "catalog.source_created" : "catalog.source_updated",
      entityType: "source",
      entityId: input.id === undefined ? null : String(input.id),
      metadata: { title: input.title, organization: input.organization ?? null, url: input.url },
    });
    return { success: true };
  });
}

export async function deleteSource(input: { id: number; actorUserId: number }) {
  const db = await requireDatabase();
  return db.transaction(async tx => {
    const [existing] = await tx.select({ id: sources.id, title: sources.title }).from(sources).where(eq(sources.id, input.id)).limit(1).for("update");
    if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Fonte não encontrada." });
    const [used] = await tx.select({ newsArticleId: newsSources.newsArticleId }).from(newsSources).where(eq(newsSources.sourceId, input.id)).limit(1);
    if (used) throw new TRPCError({ code: "CONFLICT", message: "A fonte está associada a uma ou mais notícias e não pode ser removida." });
    await tx.delete(sources).where(eq(sources.id, input.id));
    await tx.insert(auditLogs).values({ actorUserId: input.actorUserId, action: "catalog.source_deleted", entityType: "source", entityId: String(input.id), metadata: { title: existing.title } });
    return { success: true };
  });
}

const publicTimeFilter = (now: Date) =>
  and(eq(newsArticles.status, "published"), lte(newsArticles.publishedAt, now));

export async function listPublicCategories() {
  const db = await requireDatabase();
  return db
    .selectDistinct({ id: categories.id, name: categories.name, slug: categories.slug, description: categories.description })
    .from(categories)
    .innerJoin(newsArticles, eq(newsArticles.categoryId, categories.id))
    .where(publicTimeFilter(new Date()))
    .orderBy(asc(categories.name))
    .limit(100);
}

export async function listPublicTags() {
  const db = await requireDatabase();
  return db
    .selectDistinct({ id: tags.id, name: tags.name, slug: tags.slug })
    .from(tags)
    .innerJoin(newsTags, eq(newsTags.tagId, tags.id))
    .innerJoin(newsArticles, eq(newsArticles.id, newsTags.newsArticleId))
    .where(publicTimeFilter(new Date()))
    .orderBy(asc(tags.name))
    .limit(200);
}

export async function getPublicCategoryPage(slug: string) {
  const db = await requireDatabase();
  const [category] = await db
    .select({ id: categories.id, name: categories.name, slug: categories.slug, description: categories.description })
    .from(categories)
    .where(eq(categories.slug, slug))
    .limit(1);
  if (!category) return null;
  const articles = await db
    .select({
      id: newsArticles.id,
      slug: newsArticles.slug,
      title: newsArticles.title,
      subtitle: newsArticles.subtitle,
      summary: newsArticles.summary,
      bylineName: newsArticles.bylineName,
      bylineTitle: newsArticles.bylineTitle,
      publishedAt: newsArticles.publishedAt,
      categoryName: categories.name,
      categorySlug: categories.slug,
    })
    .from(newsArticles)
    .leftJoin(categories, eq(newsArticles.categoryId, categories.id))
    .where(and(eq(newsArticles.categoryId, category.id), publicTimeFilter(new Date())))
    .orderBy(desc(newsArticles.publishedAt))
    .limit(50);
  if (articles.length === 0) return null;
  return { ...category, articles };
}

export async function getPublicTagPage(slug: string) {
  const db = await requireDatabase();
  const [tag] = await db
    .select({ id: tags.id, name: tags.name, slug: tags.slug })
    .from(tags)
    .where(eq(tags.slug, slug))
    .limit(1);
  if (!tag) return null;
  const articles = await db
    .select({
      id: newsArticles.id,
      slug: newsArticles.slug,
      title: newsArticles.title,
      subtitle: newsArticles.subtitle,
      summary: newsArticles.summary,
      bylineName: newsArticles.bylineName,
      bylineTitle: newsArticles.bylineTitle,
      publishedAt: newsArticles.publishedAt,
      categoryName: categories.name,
      categorySlug: categories.slug,
    })
    .from(newsArticles)
    .innerJoin(newsTags, eq(newsTags.newsArticleId, newsArticles.id))
    .leftJoin(categories, eq(newsArticles.categoryId, categories.id))
    .where(and(eq(newsTags.tagId, tag.id), publicTimeFilter(new Date())))
    .orderBy(desc(newsArticles.publishedAt))
    .limit(50);
  if (articles.length === 0) return null;
  return { ...tag, articles };
}
