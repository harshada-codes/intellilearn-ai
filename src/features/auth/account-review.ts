import type { AccountRow } from "./server";

export function isPendingApproval(account: AccountRow) {
  return Boolean(account.verified) && account.account_status === "pending" &&
    (account.requested_role === "student" || account.requested_role === "recruiter");
}
