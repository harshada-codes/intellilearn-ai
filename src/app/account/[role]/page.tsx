
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AuthForm } from "@/features/auth/form";
import { roleLabels, rolePaths, type Role } from "@/features/auth/paths";
import { destination, listAccounts, pageIdentityContext, type AccountRow } from "@/features/auth/server";
import { readOffset } from "@/features/auth/validation";

export default async function RoleLanding({
  params, searchParams,
}: {
  params: Promise<{ role: string }>;
  searchParams: Promise<{ offset?: string; done?: string }>;
}) {
  const { role: slug } = await params;
  const role = (Object.keys(rolePaths) as Role[]).find((value) => rolePaths[value] === "/account/" + slug);
  if (!role) notFound();

  const { identity, context } = await pageIdentityContext();
  if (!identity || !context?.role) redirect(destination(context));
  if (context.role !== role) redirect("/account/unauthorized");

  if (role !== "administrator") {
    return (
      <section className="max-w-xl space-y-2 rounded-2xl border border-slate-200 bg-white p-7">
        <h1 className="text-3xl font-semibold tracking-tight">{roleLabels[role]} account</h1>
        <p className="text-slate-700">You are signed in and your account is active.</p>
        {role === "teacher" && (
          <Link className="inline-block text-sm font-semibold text-indigo-800 hover:underline"
            href="/account/teacher/allocations" prefetch={false}>My allocations</Link>
        )}
        {role === "teacher" && (
          <Link className="block text-sm font-semibold text-indigo-800 hover:underline"
            href="/account/teacher/academics" prefetch={false}>Manage academic records</Link>
        )}
        {role === "student" && (
          <Link className="block text-sm font-semibold text-indigo-800 hover:underline"
            href="/account/student/academics" prefetch={false}>Academic profile</Link>
        )}
      </section>
    );
  }

  const { offset: offsetParam, done } = await searchParams;
  let offset = 0;
  try { offset = readOffset(offsetParam); } catch { notFound(); }
  const accounts = await listAccounts(identity, offset);
  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight">Manage accounts</h1>
      <Link className="inline-block text-sm font-semibold text-indigo-800 hover:underline"
        href="/account/administrator/institution" prefetch={false}>Manage institution</Link>
      <Link className="block text-sm font-semibold text-indigo-800 hover:underline"
        href="/account/administrator/students" prefetch={false}>Manage student academics</Link>
      {done === "approve" && <p role="status" className="text-sm text-emerald-800">Account approved.</p>}
      {done === "suspend" && <p role="status" className="text-sm text-emerald-800">Account suspended.</p>}
      <details className="rounded-2xl border border-slate-200 bg-white p-5">
        <summary className="cursor-pointer font-semibold text-indigo-950">Provision a staff account</summary>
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
        {accounts.length === 0 && <p className="text-slate-700">There are no accounts on this page.</p>}
        <ul className="space-y-3">
          {accounts.map((account) => <AccountItem key={account.id} account={account} viewer={identity.user} />)}
        </ul>
        <nav aria-label="Account pages" className="flex gap-5 text-sm font-semibold text-indigo-800">
          {offset > 0 && <Link href={"/account/administrator?offset=" + Math.max(offset - 25, 0)} prefetch={false}>Previous</Link>}
          {accounts.length === 25 && offset < 100000 && <Link href={"/account/administrator?offset=" + (offset + 25)} prefetch={false}>Next</Link>}
        </nav>
      </section>
    </>
  );
}

function AccountItem({ account, viewer }: { account: AccountRow; viewer: string }) {
  const role = account.role_code ?? account.requested_role;
  const canSuspend = viewer !== account.id && role !== "administrator" && account.account_status !== "suspended";
  const canApprove = account.verified && account.account_status === "pending" &&
    (account.requested_role === "student" || account.requested_role === "recruiter");

  return (
    <li className="grid gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2">
      <div className="min-w-0 space-y-1 text-sm">
        <p className="font-semibold">{account.full_name}</p>
        <p className="break-all text-slate-700">{account.email}</p>
        <p className="capitalize text-slate-700">{role ? roleLabels[role] : "Unassigned"} · {account.account_status}</p>
        {account.organization && <p className="text-slate-700">{account.organization}</p>}
      </div>
      {canSuspend && (
        <div className="space-y-3">
          {canApprove && (
            <AuthForm operation="approve" compact refresh submit="Approve account" values={{ target: account.id }} fields={[
              { name: "verified", type: "checkbox", label: account.requested_role === "student"
                ? "I verified enrollment against genuine institutional records."
                : "I independently verified this affiliation using legitimate company information." },
            ]} />
          )}
          <AuthForm operation="suspend" compact refresh submit="Suspend account" values={{ target: account.id }} fields={[
            { name: "confirmed", type: "checkbox", label: "Confirm suspension of this account." },
          ]} />
        </div>
      )}
    </li>
  );
}
