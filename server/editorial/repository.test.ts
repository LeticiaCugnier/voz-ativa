import { describe, expect, it } from "vitest";
import { isSlugUniqueConstraintError } from "./repository";

describe("editorial slug constraint errors", () => {
  it("recognizes MySQL duplicate-key errors for the article slug index", () => {
    const error = Object.assign(
      new Error(
        "Duplicate entry 'noticia-local' for key 'news_articles_slug_unique'"
      ),
      { code: "ER_DUP_ENTRY", errno: 1062 }
    );

    expect(isSlugUniqueConstraintError(error)).toBe(true);
  });

  it("does not translate unrelated unique-key errors into slug conflicts", () => {
    const error = Object.assign(
      new Error(
        "Duplicate entry '1' for key 'news_revisions_article_revision_unique'"
      ),
      { code: "ER_DUP_ENTRY", errno: 1062 }
    );

    expect(isSlugUniqueConstraintError(error)).toBe(false);
  });

  it("recognizes a wrapped duplicate-key error", () => {
    const cause = Object.assign(
      new Error(
        "Duplicate entry 'noticia-local' for key 'news_articles_slug_unique'"
      ),
      { code: "ER_DUP_ENTRY", errno: 1062 }
    );

    expect(
      isSlugUniqueConstraintError(
        new Error("Database transaction failed", { cause })
      )
    ).toBe(true);
  });
});
