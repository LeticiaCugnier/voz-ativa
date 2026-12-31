import { describe, expect, it } from "vitest";
import {
  articleWriteSchema,
  categoryWriteSchema,
  draftWriteSchema,
  sourceWriteSchema,
  tagWriteSchema,
} from "./validators";

const validArticle = {
  title: "Agenda da comunidade",
  slug: "agenda-da-comunidade",
  subtitle: null,
  summary: "Eventos desta semana.",
  body: "Texto em parágrafos, armazenado como texto simples.",
  categoryId: 2,
  authorId: 3,
  bylineName: "Equipe Voz Ativa",
  bylineTitle: "Redação",
  tagIds: [4, 5],
  sourceReferences: [{ sourceId: 9, referenceNote: "Agenda oficial" }],
};

describe("articleWriteSchema", () => {
  it("accepts valid editorial input with relational references", () => {
    expect(articleWriteSchema.parse(validArticle)).toMatchObject(validArticle);
  });

  it("rejects empty titles, unsafe slug shapes, and unknown properties", () => {
    expect(() => articleWriteSchema.parse({ ...validArticle, title: "  " })).toThrow();
    expect(() => articleWriteSchema.parse({ ...validArticle, slug: "Notícia/Hoje" })).toThrow();
    expect(() => articleWriteSchema.parse({ ...validArticle, isPublished: true })).toThrow();
  });

  it("rejects duplicate tag and source references", () => {
    expect(() => articleWriteSchema.parse({ ...validArticle, tagIds: [4, 4] })).toThrow();
    expect(() => articleWriteSchema.parse({
      ...validArticle,
      sourceReferences: [{ sourceId: 9 }, { sourceId: 9 }],
    })).toThrow();
  });

  it("applies bounded empty relationships when omitted", () => {
    const parsed = articleWriteSchema.parse({
      ...validArticle,
      tagIds: undefined,
      sourceReferences: undefined,
    });
    expect(parsed.tagIds).toEqual([]);
    expect(parsed.sourceReferences).toEqual([]);
  });
});

describe("draftWriteSchema", () => {
  const draft = {
    title: validArticle.title,
    slug: validArticle.slug,
    subtitle: validArticle.subtitle,
    summary: validArticle.summary,
    body: validArticle.body,
    categoryId: validArticle.categoryId,
    bylineName: validArticle.bylineName,
    bylineTitle: validArticle.bylineTitle,
    tagIds: validArticle.tagIds,
    sourceReferences: validArticle.sourceReferences,
  };

  it("accepts article associations while keeping status server-owned", () => {
    expect(draftWriteSchema.parse(draft)).toMatchObject(draft);
    expect(() => draftWriteSchema.parse({ ...draft, status: "published" })).toThrow();
  });

  it("requires the optimistic version whenever an existing draft id is supplied", () => {
    expect(() => draftWriteSchema.parse({ ...draft, id: 12 })).toThrow();
    expect(() => draftWriteSchema.parse({ ...draft, expectedVersion: 3 })).toThrow();
    expect(draftWriteSchema.parse({ ...draft, id: 12, expectedVersion: 3 })).toMatchObject({ id: 12, expectedVersion: 3 });
  });
});

describe("catalog input schemas", () => {
  it("validates category and tag slugs and field lengths", () => {
    expect(categoryWriteSchema.parse({ name: "Cidade", slug: "cidade", description: null })).toMatchObject({ slug: "cidade" });
    expect(tagWriteSchema.parse({ name: "Trânsito", slug: "transito" })).toMatchObject({ slug: "transito" });
    expect(() => categoryWriteSchema.parse({ name: "Cidade", slug: "Cidade/Agora" })).toThrow();
  });

  it("accepts only HTTP(S) source URLs and strict source fields", () => {
    expect(sourceWriteSchema.parse({ title: "Portal público", url: "https://example.org/fonte" })).toMatchObject({ title: "Portal público" });
    expect(() => sourceWriteSchema.parse({ title: "Fonte insegura", url: "javascript:alert(1)" })).toThrow();
    expect(() => sourceWriteSchema.parse({ title: "Fonte", url: "https://example.org", isAdmin: true })).toThrow();
  });
});
