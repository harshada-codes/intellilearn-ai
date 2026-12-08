import { ActionLink, PageHeading } from "@/components/ui/primitives";
import { requireDashboardRole } from "@/features/dashboard/identity";
import { tutorPage } from "@/features/personalized-learning/model";
import { StudentLearning } from "@/features/personalized-learning/student";

export default async function Page() {
  await requireDashboardRole("student");
  return <>
    <PageHeading title="Personalized Learning" description="Use released academic evidence and your available time to plan revision."
      action={<ActionLink href={tutorPage}>Open AI Tutor</ActionLink>} />
    <StudentLearning />
  </>;
}
