
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, EmptyState, Notice, PageHeading, ResponsiveTable } from "@/components/ui/primitives";
import { listTutorEligibility } from "@/features/ai-tutor/eligibility";
import { isPendingApproval } from "@/features/auth/account-review";
import { readSection } from "@/features/dashboard/data";
import { requireDashboardRole } from "@/features/dashboard/identity";
import { AuthForm } from "@/features/auth/form";
import { roleLabels, rolePaths } from "@/features/auth/paths";
import { listAccounts, type AccountRow } from "@/features/auth/server";
import { readOffset } from "@/features/auth/validation";

const accountsPath = rolePaths.administrator + "/accounts";

export default async function Accounts({ searchParams }: {
  searchParams: Promise<{ offset?: string; done?: string }>;
}) {
  const identity = await requireDashboardRole("administrator");
  const { offset: offsetParam, done } = await searchParams;
  let offset = 0;
  try { offset = readOffset(offsetParam); } catch { notFound(); }
  const accounts = await listAccounts(identity, offset);
  const eligibility = await readSection(listTutorEligibility(identity,
    accounts.filter((account) => account.role_code === "student").map((account) => account.id)));
  return (
    <>
      <PageHeading title="Manage accounts" description="Review applications, provision staff and manage account access." />
      {done === "approve" && <Notice tone="success">Account approved.</Notice>}
      {done === "suspend" && <Notice tone="success">Account suspended.</Notice>}
      {done === "tutor-grant" && <Notice tone="success">AI Tutor access granted.</Notice>}
      {done === "tutor-revoke" && <Notice tone="success">AI Tutor access revoked.</Notice>}
      {!eligibility.ok && <Notice tone="danger">AI Tutor eligibility could not be loaded. Other account actions are available.</Notice>}
      <details id="provision-staff" className="ui-card">
        <summary className="cursor-pointer font-semibold text-ink">Provision a staff account</summary>
        <div className="mt-4 max-w-lg">
          <AuthForm operation="provision" submit="Provision account" fields={[
            { name: "name", label: "Full name", maxLength: 200 },
            { name: "email", label: "Email address", type: "email", maxLength: 254 },
            { name: "role", label: "Role", options: [
              { value: "teacher", label: "Teacher" },
              { value: "placement_officer", label: "Placement Officer" },
            ] },
            { name: "verified", label: "I verified the person against authorized faculty records or institutional appointment information.", type: "checkbox" },
          ]} />
        </div>
      </details>
      <section aria-labelledby="account-list" className="space-y-4">
        <h2 id="account-list" className="text-xl font-semibold">Accounts</h2>
        {accounts.length === 0 && <EmptyState>There are no accounts on this page.</EmptyState>}
        {accounts.length > 0 && <ResponsiveTable caption="Accounts" headings={["Account", "Role and status", "Actions"]}>
          {accounts.map((account) => <AccountItem key={account.id} account={account} viewer={identity.user} tutorEligible={eligibility.ok ? eligibility.data.has(account.id) : null} />)}
        </ResponsiveTable>}
        <nav aria-label="Account pages" className="flex gap-5 text-sm font-semibold text-link">
          {offset > 0 && <Link href={accountsPath + "?offset=" + Math.max(offset - 25, 0)} prefetch={false} className="ui-button">Previous</Link>}
          {accounts.length === 25 && offset < 100000 && <Link href={accountsPath + "?offset=" + (offset + 25)} prefetch={false} className="ui-button">Next</Link>}
        </nav>
      </section>
    </>
  );
}

function AccountItem({ account, viewer, tutorEligible }: { account: AccountRow; viewer: string; tutorEligible: boolean | null }) {
  const role = account.role_code ?? account.requested_role;
  const canSuspend = viewer !== account.id && role !== "administrator" && account.account_status !== "suspended";
  const canApprove = isPendingApproval(account);
  const canManageTutor = tutorEligible !== null && account.role_code === "student" && (account.account_status === "active" || tutorEligible);

  return (
    <tr role="row">
      <th role="rowheader" scope="row">
        <p className="font-semibold">{account.full_name}</p>
        <p className="break-all font-normal text-muted">{account.email}</p>
        {account.organization && <p className="font-normal text-muted">{account.organization}</p>}
      </th>
      <td role="cell">
        <div className="flex flex-wrap items-center gap-2">
          <span>{role ? roleLabels[role] : "Unassigned"}</span>
          <Badge tone={account.account_status === "active" ? "success" : account.account_status === "suspended" ? "danger" : "attention"}>
            <span className="capitalize">{account.account_status}</span>
          </Badge>
          {tutorEligible !== null && account.role_code === "student" && <Badge tone={tutorEligible && account.account_status === "active" ? "success" : "neutral"}>
            {tutorEligible && account.account_status === "active" ? "Tutor approved" : "Tutor unavailable"}
          </Badge>}
        </div>
      </td>
      <td role="cell">{(canSuspend || canManageTutor) && (
        <details className="rounded-lg border border-line">
          <summary className="flex min-h-11 items-center px-3 font-semibold text-link">Review account</summary>
          <div className="space-y-3 border-t border-line p-3">
          {canApprove && (
            <AuthForm operation="approve" compact refresh submit="Approve account" values={{ target: account.id }} fields={[
              { name: "verified", type: "checkbox", label: account.requested_role === "student"
                ? "I verified enrollment against genuine institutional records."
                : "I independently verified this affiliation using legitimate company information." },
            ]} />
          )}
          {canManageTutor && (
            <AuthForm operation={tutorEligible ? "tutor-revoke" : "tutor-grant"} compact refresh
              submit={tutorEligible ? "Revoke AI Tutor access" : "Grant AI Tutor access"} values={{ target: account.id }} fields={[
                { name: "confirmed", type: "checkbox", label: tutorEligible
                  ? "Confirm removal of AI Tutor access."
                  : "I verified that this approved Student is at least 18 and eligible for the Tutor pilot." },
              ]} />
          )}
          {canSuspend && <AuthForm operation="suspend" compact refresh submit="Suspend account" values={{ target: account.id }} fields={[
            { name: "confirmed", type: "checkbox", label: "Confirm suspension of this account." },
          ]} />}
          </div>
        </details>
      )}</td>
    </tr>
  );
}
