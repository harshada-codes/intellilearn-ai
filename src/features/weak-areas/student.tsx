import { Badge, Card, EmptyState } from "@/components/ui/primitives";
import { targetKinds, targetTime, type EvidenceReason, type WeakAreaList, type WeakAreaResult } from "./model";

const reasons: Record<EvidenceReason, string> = {
  no_target: "No applicable target is configured for this subject.",
  benchmark_unavailable: "The configured benchmark is unavailable. A verified replacement is needed.",
  benchmark_outside_enrollment: "The benchmark falls outside this enrollment.",
  benchmark_pending: "The benchmark assessment has not taken place yet.",
  no_released_mark: "No released mark is available for this benchmark.",
  absent: "The released record shows absence.",
  marks_unavailable: "The released record has no mark.",
  invalid_score: "The released mark is outside the verified assessment scale.",
};

function weakAreaLabel(result: WeakAreaResult) {
  if (result.status === "weak") return "Priority " + result.rank;
  if (result.status === "target_met") return "Target met";
  return result.status === "target_unavailable" ? "Target unavailable" : "Insufficient evidence";
}

function SubjectResult({ result }: { result: WeakAreaResult }) {
  const { benchmark, evidence, target, observedPercent, targetPercent, gapPercentagePoints, reason, status } = result;
  const gap = gapPercentagePoints === null ? "Unavailable" :
    status === "weak" && Number(gapPercentagePoints) === 0 ? "<0.01 pp" : gapPercentagePoints + " pp";
  return <Card title={result.subjectCode + " · " + result.subjectName}>
    <Badge tone={status === "weak" ? "attention" : status === "target_met" ? "success" : "neutral"}>{weakAreaLabel(result)}</Badge>
    {reason && <p className="text-sm text-muted">{reasons[reason]}</p>}
    <dl className="grid gap-3 text-sm sm:grid-cols-3">
      <div><dt className="text-muted">Observed performance</dt><dd className="font-medium">{observedPercent === null ? "Unavailable" : observedPercent + "%"}</dd></div>
      <div><dt className="text-muted">Applicable target</dt><dd className="font-medium">{targetPercent === null ? "Unavailable" : targetPercent + "%"}</dd></div>
      <div><dt className="text-muted">Performance gap</dt><dd className="font-medium">{gap}</dd></div>
    </dl>
    {benchmark && <p className="text-sm">
      <strong>{benchmark.title}</strong> · {benchmark.type} · {benchmark.assessedOn}
      {evidence?.earnedMarks != null && <> · {evidence.earnedMarks} of {benchmark.maximumMarks} marks</>}
    </p>}
    {target && <p className="text-sm text-muted">
      {targetKinds[target.kind]} · Version {target.version} · Effective {targetTime(target.effectiveFrom)}
      {target.kind === "learning_target" && <>. Configured for learning support.</>}
    </p>}
    {evidence && <p className="text-sm text-muted">Released {targetTime(evidence.releasedAt)} · Mark revision {evidence.revision}</p>}
  </Card>;
}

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
