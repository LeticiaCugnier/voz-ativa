export type AccessRequestRosterEntry = {
  id: number;
  status: "pending" | "approved" | "rejected";
  userId: number | null;
};

export function getApprovedRequestsAwaitingFirstLogin<
  T extends AccessRequestRosterEntry,
>(requests: readonly T[]): T[] {
  return requests.filter(
    request => request.status === "approved" && request.userId === null
  );
}
