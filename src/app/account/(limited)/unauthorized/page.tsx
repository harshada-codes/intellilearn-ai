import { redirect } from "next/navigation";
import { ActionLink, PageHeading } from "@/components/ui/primitives";
import { destination, pageIdentityContext } from "@/features/auth/server";

export default async function UnauthorizedPage() {
  const { context } = await pageIdentityContext();
  if (!context?.role) redirect(destination(context));
  return <section className="ui-card space-y-4">
    <PageHeading title="Access denied" description="Your account does not have permission to open this page." />
    <ActionLink href={destination(context)}>Return to your account</ActionLink>
  </section>;
}
