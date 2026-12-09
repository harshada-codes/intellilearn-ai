import { ActionLink, PageHeading, ReadError } from "@/components/ui/primitives";
import { readSection } from "@/features/dashboard/data";
import { requireDashboardRole } from "@/features/dashboard/identity";
import { ModelManagement } from "@/features/predictions/administrator";
import { ResearchEvaluation } from "@/features/predictions/research-evaluation";
import { readModelAdministration } from "@/features/predictions/server";

export default async function Page() {
  const identity = await requireDashboardRole("administrator");
  const data = await readSection(readModelAdministration(identity));
  return <>
    <PageHeading title="Prediction models" description="Review research results, manage trusted model versions and configure forecasting windows." />
    <ResearchEvaluation />
    {data.ok ? <ModelManagement data={data.data} /> : <ReadError message="Model management could not be loaded."
      retry={<ActionLink href="/account/administrator/prediction-models">Try again</ActionLink>} />}
  </>;
}
