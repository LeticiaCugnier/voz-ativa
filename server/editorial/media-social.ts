import { randomUUID } from "crypto";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { TRPCError } from "@trpc/server";
import { desc, eq } from "drizzle-orm";
import { mediaAssets, newsArticles, newsMedia, socialPosts } from "../../drizzle/schema";
import { getDb } from "../db";

export const UPLOADS_DIR = process.env.UPLOADS_DIR ?? path.resolve(process.cwd(), "uploads");
const TYPES: Record<string, { type: "image" | "video" | "audio"; ext: string; max: number }> = {
  "image/jpeg": { type: "image", ext: "jpg", max: 10_000_000 },
  "image/png": { type: "image", ext: "png", max: 10_000_000 },
  "image/webp": { type: "image", ext: "webp", max: 10_000_000 },
  "image/gif": { type: "image", ext: "gif", max: 10_000_000 },
  "video/mp4": { type: "video", ext: "mp4", max: 50_000_000 },
  "video/webm": { type: "video", ext: "webm", max: 50_000_000 },
  "video/quicktime": { type: "video", ext: "mov", max: 50_000_000 },
  "audio/mpeg": { type: "audio", ext: "mp3", max: 25_000_000 },
  "audio/wav": { type: "audio", ext: "wav", max: 25_000_000 },
  "audio/ogg": { type: "audio", ext: "ogg", max: 25_000_000 },
  "audio/mp4": { type: "audio", ext: "m4a", max: 25_000_000 },
};

async function requireDb() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco de dados indisponível." });
  return db;
}
async function requireArticle(articleId: number, userId: number, canManage: boolean) {
  const db = await requireDb();
  const [a] = await db.select().from(newsArticles).where(eq(newsArticles.id, articleId)).limit(1);
  if (!a) throw new TRPCError({ code: "NOT_FOUND", message: "Matéria não encontrada." });
  if (!canManage && a.createdByUserId !== userId)
    throw new TRPCError({ code: "FORBIDDEN", message: "Sem permissão nesta matéria." });
  return { db, article: a };
}

export async function uploadArticleMedia(input: {
  articleId: number; userId: number; canManage: boolean;
  fileName: string; mimeType: string; dataBase64: string; caption?: string | null;
}) {
  const spec = TYPES[input.mimeType];
  if (!spec) throw new TRPCError({ code: "BAD_REQUEST", message: "Tipo não permitido. Use imagem, vídeo MP4/WebM/MOV ou áudio MP3/WAV/OGG/M4A." });
  const buffer = Buffer.from(input.dataBase64, "base64");
  if (!buffer.length || buffer.length > spec.max)
    throw new TRPCError({ code: "BAD_REQUEST", message: `Arquivo acima do limite (${Math.round(spec.max / 1_000_000)} MB).` });
  const { db, article } = await requireArticle(input.articleId, input.userId, input.canManage);
  await mkdir(UPLOADS_DIR, { recursive: true });
  const name = `${Date.now()}-${randomUUID()}.${spec.ext}`;
  await writeFile(path.join(UPLOADS_DIR, name), buffer);
  const objectKey = `/uploads/${name}`;
  await db.insert(mediaAssets).values({
    objectKey, mediaType: spec.type, mimeType: input.mimeType,
    sizeBytes: buffer.length, originalFileName: input.fileName.slice(0, 255),
    uploadedByUserId: input.userId,
  });
  const [asset] = await db.select().from(mediaAssets).where(eq(mediaAssets.objectKey, objectKey)).limit(1);
  const existing = await db.select().from(newsMedia).where(eq(newsMedia.newsArticleId, article.id));
  await db.insert(newsMedia).values({
    newsArticleId: article.id, mediaAssetId: asset.id,
    role: spec.type === "image" && existing.length === 0 ? "hero" : spec.type === "video" ? "video" : spec.type === "audio" ? "audio" : "inline",
    sortOrder: existing.length, altText: article.title, caption: input.caption ?? null,
  });
  return { id: asset.id, url: objectKey, mediaType: spec.type };
}

export async function listArticleMedia(articleId: number, userId: number, canManage: boolean) {
  const { db } = await requireArticle(articleId, userId, canManage);
  return db.select({
    id: mediaAssets.id, url: mediaAssets.objectKey, mediaType: mediaAssets.mediaType,
    mimeType: mediaAssets.mimeType, fileName: mediaAssets.originalFileName, role: newsMedia.role,
  }).from(newsMedia).innerJoin(mediaAssets, eq(newsMedia.mediaAssetId, mediaAssets.id))
    .where(eq(newsMedia.newsArticleId, articleId));
}

export async function queueSocialPosts(input: {
  articleId: number; userId: number; canManage: boolean;
  platforms: ("facebook" | "instagram")[]; caption: string; scheduledAt?: string | null;
}) {
  const { db, article } = await requireArticle(input.articleId, input.userId, input.canManage);
  const media = await listArticleMedia(input.articleId, input.userId, input.canManage);
  const main = media.find(m => m.mediaType === "video") ?? media.find(m => m.mediaType === "image") ?? media[0];
  const caption = input.caption.trim() || [article.title, article.summary].filter(Boolean).join("\n\n");
  for (const platform of input.platforms) {
    await db.insert(socialPosts).values({
      newsArticleId: article.id, platform, caption,
      mediaAssetId: main?.id ?? null,
      scheduledAt: input.scheduledAt ? new Date(input.scheduledAt) : article.scheduledAt,
      status: "pending", createdByUserId: input.userId,
    });
  }
  return listSocialPosts(input.articleId, input.userId, input.canManage);
}

export async function listSocialPosts(articleId: number, userId: number, canManage: boolean) {
  const { db } = await requireArticle(articleId, userId, canManage);
  return db.select().from(socialPosts).where(eq(socialPosts.newsArticleId, articleId))
    .orderBy(desc(socialPosts.createdAt));
}

export async function cancelSocialPost(id: number, articleId: number, userId: number, canManage: boolean) {
  const { db } = await requireArticle(articleId, userId, canManage);
  await db.update(socialPosts).set({ status: "cancelled" }).where(eq(socialPosts.id, id));
  return { ok: true };
}
