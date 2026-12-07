import { ActionLink, PageHeading, ReadError } from "@/components/ui/primitives";
import { readSection } from "@/features/dashboard/data";
import { requireDashboardRole } from "@/features/dashboard/identity";
import { registrations } from "@/features/predictions/server";
import { StudentForecasts } from "@/features/predictions/student";

export default async function Page() {
  const identity = await requireDashboardRole("student");
  const subjects = await readSection(registrations(identity));
  return <>
    <PageHeading title="Performance prediction" description="Check availability and review saved forecasts for your subjects."
      action={<ActionLink href="/account/student/academics">Official academic records</ActionLink>} />
    {subjects.ok ? <StudentForecasts subjects={subjects.data} /> : <ReadError message="Prediction subjects could not be loaded."
      retry={<ActionLink href="/account/student/predictions">Try again</ActionLink>} />}
  </>;
}
