import { describe, expect, it } from "vitest";
import { AI_REVIEW_MODEL } from "./ai-review";

describe("AI editorial review configuration", () => {
  it("uses the model selected for the editorial pilot", () => {
    expect(AI_REVIEW_MODEL).toBe("gpt-5-mini");
  });
});
