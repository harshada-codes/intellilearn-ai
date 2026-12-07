import { ActionLink, PageHeading } from "@/components/ui/primitives";
import { requireDashboardRole } from "@/features/dashboard/identity";
import { TargetAdministration } from "@/features/weak-areas/administrator";

export default async function Page() {
  await requireDashboardRole("administrator");
  return <>
    <PageHeading title="Weak area targets" description="Configure a verified benchmark and performance target for a subject offering."
      action={<ActionLink href="/account/administrator/students">Student academic management</ActionLink>} />
    <TargetAdministration />
  </>;
}
