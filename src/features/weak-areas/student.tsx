import { Card, EmptyState } from "@/components/ui/primitives";
import type { WeakAreaList } from "./model";
import { SubjectResult } from "./result";

export function StudentWeakAreas({ results }: { results: WeakAreaList }) {
  if (results.status === "no_current_enrollment") return <EmptyState>No current enrollment is available.</EmptyState>;
  if (results.status === "no_registrations") return <EmptyState>No subjects are registered for this enrollment.</EmptyState>;
  const evaluated = results.items.filter(({ status }) => status === "weak" || status === "target_met").length;
  const weaknesses = results.items.filter(({ status }) => status === "weak").length;
  return <>
    <Card title="How weak areas are detected">
      <p className="text-sm text-muted">Each finding uses one released benchmark score. Earned marks divided by maximum marks gives the observed percentage. A score below its target identifies a potential weakness for revision. The largest shortfall appears first.</p>
      <p className="text-sm text-muted">This reflects performance on one assessment. Forecasts are available separately under Performance prediction.</p>
      <p className="text-sm">{evaluated} of {results.items.length} registered subjects evaluated.</p>
    </Card>
    {evaluated > 0 && weaknesses === 0 && <EmptyState>All evaluated subjects met their targets.</EmptyState>}
    {evaluated === 0 && <EmptyState>No registered subjects can be evaluated yet. See the reason for each subject below.</EmptyState>}
    <ul aria-label="Registered subject results" className="grid gap-4">
      {results.items.map((result) => <li key={result.registrationId}><SubjectResult result={result} /></li>)}
    </ul>
  </>;
}
