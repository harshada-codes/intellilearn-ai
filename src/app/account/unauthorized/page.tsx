
import Link from "next/link";
import { redirect } from "next/navigation";
import { destination, pageIdentityContext } from "@/features/auth/server";

export default async function UnauthorizedPage() {
  const { context } = await pageIdentityContext();
  if (!context?.role) redirect(destination(context));
  return (
    <section className="max-w-xl space-y-4 rounded-2xl border border-slate-200 bg-white p-7">
      <h1 className="text-3xl font-semibold tracking-tight">Access denied</h1>
      <p className="text-slate-700">Your account does not have permission to open this page.</p>
      <Link href={destination(context)} prefetch={false} className="inline-block font-medium text-indigo-800 underline">Return to your account</Link>
    </section>
  );
}
