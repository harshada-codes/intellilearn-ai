import { Badge, Card } from "@/components/ui/primitives";
import { evidenceReasons, targetKinds, targetTime, type WeakAreaResult } from "./model";

export const resultLabels = {
  weak: "Weakness detected",
  target_met: "Target met",
  target_unavailable: "Target unavailable",
  insufficient_evidence: "Insufficient evidence",
};

export function SubjectResult({ result, student }: { result: WeakAreaResult; student?: string }) {
  const { benchmark, evidence, target, observedPercent, targetPercent, gapPercentagePoints, reason, status } = result;
  const gap = gapPercentagePoints === null ? "Unavailable" :
    status === "weak" && Number(gapPercentagePoints) === 0 ? "<0.01 pp" : gapPercentagePoints + " pp";
  return <Card title={(student ? student + " · " : "") + result.subjectCode + " · " + result.subjectName}>
    <Badge tone={status === "weak" ? "attention" : status === "target_met" ? "success" : "neutral"}>
      {status === "weak" && result.rank !== null ? "Priority " + result.rank : resultLabels[status]}
    </Badge>
    {reason && <p className="text-sm text-muted">{evidenceReasons[reason]}</p>}
    <dl className="grid gap-3 text-sm sm:grid-cols-3">
      <div><dt className="text-muted">Observed performance</dt><dd className="font-medium">{observedPercent === null ? "Unavailable" : observedPercent + "%"}</dd></div>
      <div><dt className="text-muted">Applicable target</dt><dd className="font-medium">{targetPercent === null ? "Unavailable" : targetPercent + "%"}</dd></div>
      <div><dt className="text-muted">Performance gap</dt><dd className="font-medium">{gap}</dd></div>
    </dl>
    {benchmark && <p className="text-sm">
      <strong>{benchmark.title}</strong> · {benchmark.type} · {benchmark.assessedOn}
      {evidence?.earnedMarks != null ? <> · {evidence.earnedMarks} of {benchmark.maximumMarks} marks</> :
        student && <> · Maximum {benchmark.maximumMarks} marks</>}
    </p>}
    {target && <p className="text-sm text-muted">
      {targetKinds[target.kind]} · Version {target.version} · Effective {targetTime(target.effectiveFrom)}
      {target.kind === "learning_target" && <>. Configured for learning support.</>}
    </p>}
    {evidence && <p className="text-sm text-muted">Released {targetTime(evidence.releasedAt)} · Mark revision {evidence.revision}</p>}
  </Card>;
}
