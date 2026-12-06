import { redirect } from "next/navigation";
import { Button, Notice, PageHeading } from "@/components/ui/primitives";
import { destination, pageIdentityContext } from "@/features/auth/server";

export default async function AccountStatusPage() {
  const { context } = await pageIdentityContext();
  if (!context || context.status === "active") redirect(destination(context));
  const copy = {
    pending: ["Pending approval", "Your account is awaiting Administrator review. Return here to check its status.", "attention"],
    suspended: ["Account suspended", "This account cannot access protected resources. Contact an Administrator for assistance.", "danger"],
    unassigned: ["Account access unavailable", "An Administrator needs to complete the setup for this account.", "info"],
  } as const;
  const [title, message, tone] = copy[context.status];

  return <section className="ui-card space-y-4">
    <PageHeading title={title} />
    <Notice tone={tone}>{message}</Notice>
    <form method="get" action="/account/status"><Button type="submit">Check account status</Button></form>
  </section>;
}
