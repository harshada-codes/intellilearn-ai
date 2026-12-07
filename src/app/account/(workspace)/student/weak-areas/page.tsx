import { ActionLink, PageHeading, ReadError } from "@/components/ui/primitives";
import { readSection } from "@/features/dashboard/data";
import { requireDashboardRole } from "@/features/dashboard/identity";
import { readWeakAreas } from "@/features/weak-areas/server";
import { StudentWeakAreas } from "@/features/weak-areas/student";

export default async function Page() {
  const identity = await requireDashboardRole("student");
  const result = await readSection(readWeakAreas(identity));
  return <>
    <PageHeading title="Weak areas" description="Observed academic performance against a verified or configured target."
      action={<ActionLink href="/account/student/academics">Official academic records</ActionLink>} />
    {result.ok ? <StudentWeakAreas results={result.data} /> :
      <ReadError message="Weak area information could not be loaded."
        retry={<ActionLink href="/account/student/weak-areas">Try again</ActionLink>} />}
  </>;
}
