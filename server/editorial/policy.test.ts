import { describe, expect, it } from "vitest";
import {
  canEditArticle,
  canReadArticle,
  EditorialPolicyError,
  isPubliclyVisibleArticle,
  transitionEditorialArticle,
  type EditorialActor,
  type EditorialArticleState,
} from "./policy";

const now = new Date("2026-10-28T18:00:00.000Z");
const completeDraft: EditorialArticleState = {
  status: "draft",
  createdByUserId: 41,
  title: "Notícia de teste",
  slug: "noticia-de-teste",
  body: "Texto informativo em parágrafos.",
  bylineName: "Redação Voz Ativa",
  scheduledAt: null,
  publishedAt: null,
};

function actor(userId: number, ...permissionKeys: string[]): EditorialActor {
  return { userId, permissionKeys };
}

describe("editorial policy", () => {
  it("allows a reporter to submit only their own draft for review", () => {
    const reporter = actor(41, "news.create");
    expect(
      transitionEditorialArticle({ action: "submitForReview", actor: reporter, article: completeDraft, now }),
    ).toBe("review");
    expect(() =>
      transitionEditorialArticle({
        action: "submitForReview",
        actor: actor(42, "news.create"),
        article: completeDraft,
        now,
      }),
    ).toThrow(EditorialPolicyError);
  });

  it("requires news.review to approve or reject a submitted story", () => {
    const inReview = { ...completeDraft, status: "review" as const };
    expect(
      transitionEditorialArticle({
        action: "approve",
        actor: actor(7, "news.review"),
        article: inReview,
        now,
      }),
    ).toBe("approved");
    expect(
      transitionEditorialArticle({
        action: "reject",
        actor: actor(7, "news.review"),
        article: inReview,
        now,
      }),
    ).toBe("draft");
    expect(() =>
      transitionEditorialArticle({
        action: "approve",
        actor: actor(7, "news.manage"),
        article: inReview,
        now,
      }),
    ).toThrow(EditorialPolicyError);
  });

  it("requires content.publish and an approved, complete story to publish", () => {
    const approved = { ...completeDraft, status: "approved" as const };
    expect(() =>
      transitionEditorialArticle({
        action: "publish",
        actor: actor(41, "news.create"),
        article: approved,
        now,
      }),
    ).toThrow(expect.objectContaining({ code: "FORBIDDEN" }));
    expect(
      transitionEditorialArticle({
        action: "publish",
        actor: actor(8, "content.publish"),
        article: approved,
        now,
      }),
    ).toBe("published");
  });

  it("does not allow bypassing review and approval", () => {
    expect(() =>
      transitionEditorialArticle({
        action: "publish",
        actor: actor(8, "content.publish"),
        article: completeDraft,
        now,
      }),
    ).toThrow(expect.objectContaining({ code: "CONFLICT" }));
  });

  it("requires public authorship before publishing", () => {
    const approved = { ...completeDraft, status: "approved" as const, bylineName: "   " };
    expect(() =>
      transitionEditorialArticle({
        action: "publish",
        actor: actor(8, "content.publish"),
        article: approved,
        now,
      }),
    ).toThrow(expect.objectContaining({ code: "BAD_REQUEST" }));
  });

  it("accepts only future scheduled publication times", () => {
    const approved = { ...completeDraft, status: "approved" as const };
    expect(
      transitionEditorialArticle({
        action: "schedule",
        actor: actor(8, "content.publish"),
        article: approved,
        scheduledAt: new Date("2026-10-29T09:00:00.000Z"),
        now,
      }),
    ).toBe("scheduled");
    expect(() =>
      transitionEditorialArticle({
        action: "schedule",
        actor: actor(8, "content.publish"),
        article: approved,
        scheduledAt: new Date("2026-10-27T09:00:00.000Z"),
        now,
      }),
    ).toThrow(expect.objectContaining({ code: "BAD_REQUEST" }));
  });

  it("keeps every non-published or future-dated story private", () => {
    const visitor = null;
    expect(canReadArticle(completeDraft, visitor, now)).toBe(false);
    expect(
      isPubliclyVisibleArticle(
        { status: "published", publishedAt: new Date("2026-10-29T09:00:00.000Z") },
        now,
      ),
    ).toBe(false);
    expect(
      isPubliclyVisibleArticle(
        { status: "published", publishedAt: new Date("2026-10-28T17:59:00.000Z") },
        now,
      ),
    ).toBe(true);
    expect(
      canReadArticle(
        { status: "scheduled", publishedAt: null, createdByUserId: 41 },
        visitor,
        now,
      ),
    ).toBe(false);
  });

  it("limits draft editing and private preview to its creator or news managers", () => {
    expect(canEditArticle(actor(41, "news.create"), completeDraft)).toBe(true);
    expect(canEditArticle(actor(42, "news.create"), completeDraft)).toBe(false);
    expect(canEditArticle(actor(7, "news.manage"), completeDraft)).toBe(true);
    expect(canReadArticle(completeDraft, actor(41, "news.create"), now)).toBe(true);
    expect(canReadArticle(completeDraft, actor(42, "news.create"), now)).toBe(false);
  });
});
