import { z } from "zod";

const positiveId = z.number().int().positive();
const editorialSlug = z
  .string()
  .trim()
  .min(1)
  .max(190)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use um slug em minúsculas, com palavras separadas por hífen.");

export const articleWriteSchema = z
  .object({
    title: z.string().trim().min(1).max(220),
    slug: editorialSlug,
    subtitle: z.string().trim().max(300).nullable().optional(),
    summary: z.string().trim().max(500).nullable().optional(),
    body: z.string().max(60_000),
    categoryId: positiveId.nullable().optional(),
    authorId: positiveId.nullable().optional(),
    bylineName: z.string().trim().max(160).nullable().optional(),
    bylineTitle: z.string().trim().max(160).nullable().optional(),
    tagIds: z
      .array(positiveId)
      .max(30)
      .default([])
      .refine(ids => new Set(ids).size === ids.length, "Não repita tags na matéria."),
    sourceReferences: z
      .array(
        z.object({
          sourceId: positiveId,
          referenceNote: z.string().trim().max(500).nullable().optional(),
        }).strict(),
      )
      .max(20)
      .default([])
      .refine(
        references => new Set(references.map(reference => reference.sourceId)).size === references.length,
        "Não repita fontes na matéria.",
      ),
  })
  .strict();

export const draftWriteSchema = articleWriteSchema
  .omit({ authorId: true })
  .extend({
    id: positiveId.optional(),
    expectedVersion: positiveId.optional(),
  })
  .strict()
  .refine(
    input => (input.id === undefined) === (input.expectedVersion === undefined),
    "Informe o identificador e a versão juntos ao editar um rascunho.",
  );

export const categoryWriteSchema = z.object({
  id: positiveId.optional(),
  name: z.string().trim().min(1).max(120),
  slug: editorialSlug,
  description: z.string().trim().max(10_000).nullable().optional(),
}).strict();

export const tagWriteSchema = z.object({
  id: positiveId.optional(),
  name: z.string().trim().min(1).max(100),
  slug: editorialSlug,
}).strict();

const httpUrl = z
  .string()
  .trim()
  .url()
  .max(2048)
  .refine(value => {
    try {
      const protocol = new URL(value).protocol;
      return protocol === "http:" || protocol === "https:";
    } catch {
      return false;
    }
  }, "Informe um endereço HTTP ou HTTPS.");

export const sourceWriteSchema = z.object({
  id: positiveId.optional(),
  title: z.string().trim().min(1).max(240),
  organization: z.string().trim().max(200).nullable().optional(),
  url: httpUrl,
  publishedAt: z.string().datetime().nullable().optional(),
  notes: z.string().trim().max(20_000).nullable().optional(),
}).strict();

export type ArticleWriteInput = z.infer<typeof articleWriteSchema>;
export type DraftWriteInput = z.infer<typeof draftWriteSchema>;
export type CategoryWriteInput = z.infer<typeof categoryWriteSchema>;
export type TagWriteInput = z.infer<typeof tagWriteSchema>;
export type SourceWriteInput = z.infer<typeof sourceWriteSchema>;

export const articleIdSchema = z.object({ articleId: positiveId }).strict();

export const articleSlugSchema = z
  .object({ slug: z.string().trim().min(1).max(190) })
  .strict();
