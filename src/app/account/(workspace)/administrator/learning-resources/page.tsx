import { ActionLink, PageHeading } from "@/components/ui/primitives";
import { requireDashboardRole } from "@/features/dashboard/identity";
import { AdministratorLearning } from "@/features/personalized-learning/administrator";

export default async function Page() {
  await requireDashboardRole("administrator");
  return <>
    <PageHeading title="Learning resources" description="Verify and manage resources for registered subjects."
      action={<ActionLink href="/account/administrator/students">Student academic management</ActionLink>} />
    <AdministratorLearning />
  </>;
}
