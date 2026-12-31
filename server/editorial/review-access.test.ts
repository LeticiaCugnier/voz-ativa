import { describe, expect, it } from "vitest";
import { getEditorialDetail, canReadEditorialReviewHistory } from "./review";

describe("editorial review history access", () => {
  it("permite somente news.review ou news.manage para abrir histórico", () => {
    expect(canReadEditorialReviewHistory({ permissionKeys: ["news.create"] })).toBe(false);
    expect(canReadEditorialReviewHistory({ permissionKeys: ["news.review"] })).toBe(true);
    expect(canReadEditorialReviewHistory({ permissionKeys: ["news.manage"] })).toBe(true);
  });

  it("nega a rota de detalhe a um reporter antes de consultar o banco", async () => {
    await expect(
      getEditorialDetail({
        articleId: 1,
        actor: { userId: 42, permissionKeys: ["news.create"] },
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
