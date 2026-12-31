import { describe, expect, it } from "vitest";
import { getApprovedRequestsAwaitingFirstLogin } from "../../shared/adminUsersModel";

describe("getApprovedRequestsAwaitingFirstLogin", () => {
  it("includes only approved requests that have not been linked to an account", () => {
    const requests = [
      {
        id: 101,
        status: "approved" as const,
        userId: null,
        email: "fran@example.com",
      },
      {
        id: 102,
        status: "approved" as const,
        userId: 45,
        email: "signed-in@example.com",
      },
      {
        id: 103,
        status: "pending" as const,
        userId: null,
        email: "pending@example.com",
      },
      {
        id: 104,
        status: "rejected" as const,
        userId: null,
        email: "rejected@example.com",
      },
    ];

    expect(getApprovedRequestsAwaitingFirstLogin(requests)).toEqual([
      requests[0],
    ]);
  });
});
