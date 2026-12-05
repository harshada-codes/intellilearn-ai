
import { redirect } from "next/navigation";
import { destination, pageIdentityContext } from "@/features/auth/server";

export default async function AccountStatusPage() {
  const { context } = await pageIdentityContext();
  if (!context || context.status === "active") redirect(destination(context));
  const copy = {
    pending: ["Pending approval", "Your account is awaiting Administrator review. Return here to check its status."],
    suspended: ["Account suspended", "This account cannot access protected resources. Contact an Administrator for assistance."],
    unassigned: ["Account access unavailable", "An Administrator needs to complete the setup for this account."],
  } as const;
  const [title, message] = copy[context.status];

  return (
    <section className="max-w-xl space-y-4 rounded-2xl border border-slate-200 bg-white p-7">
      <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
      <p className="text-slate-700">{message}</p>
      <form method="get" action="/account/status">
        <button className="font-medium text-indigo-800 underline" type="submit">Check account status</button>
      </form>
    </section>
  );
}
