import { describe, expect, it } from "vitest";
import { getSessionCookieOptions } from "../_core/cookies";
import {
  hashSessionToken,
  isApprovalVersionCurrent,
  LOCAL_SESSION_COOKIE_NAME,
  newSessionToken,
} from "./session";

describe("local session primitives", () => {
  it("accepts only sessions created for the current approval version", () => {
    expect(isApprovalVersionCurrent(0, 0)).toBe(true);
    expect(isApprovalVersionCurrent(4, 4)).toBe(true);
    // Even if session and review timestamps fall in the same second,
    // a prior approval generation can never be reactivated.
    expect(isApprovalVersionCurrent(0, 1)).toBe(false);
    expect(isApprovalVersionCurrent(7, 8)).toBe(false);
  });

  it("creates unpredictable opaque tokens whose database value is a one-way hash", () => {
    const first = newSessionToken();
    const second = newSessionToken();
    expect(first).toMatch(/^[A-Za-z0-9_-]{40,64}$/);
    expect(first).not.toBe(second);
    expect(hashSessionToken(first)).toMatch(/^[a-f0-9]{64}$/);
    expect(hashSessionToken(first)).not.toBe(first);
    expect(hashSessionToken(first)).toBe(hashSessionToken(first));
  });

  it("uses a dedicated host cookie that is HttpOnly, Secure and cross-site Preview compatible", () => {
    expect(LOCAL_SESSION_COOKIE_NAME).toBe("vozativa_session");
    expect(LOCAL_SESSION_COOKIE_NAME).not.toBe("webdev_app_session");
    expect(
      getSessionCookieOptions({ protocol: "http", headers: {} } as never)
    ).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: "none",
      path: "/",
    });
  });
});
