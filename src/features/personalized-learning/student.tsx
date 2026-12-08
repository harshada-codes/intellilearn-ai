"use client";

import { useState, type FormEvent } from "react";
import { ActionLink, Badge, Button, Card, EmptyState, FormField, Notice, ReadError, Skeleton, fieldClass } from "@/components/ui/primitives";
import { evidenceReasons, targetKinds, targetTime } from "@/features/weak-areas/model";
import { useLearningMutation, useLearningRead } from "./client";
import {
  learningApi, objectives, resourceTypes, studyDate, tutorPage,
  type Plan, type Plans, type Recommendation, type Recommendations, type TaskReference,
} from "./model";

const plansPath = learningApi + "/plans";

function RecommendationCard({ item }: { item: Recommendation }) {
  const { benchmark, evidence, target, observedPercent, targetPercent, status, reason, rank } = item;
  const gap = item.gapPercentagePoints === "0.00" && status === "weak" ? "<0.01 pp" : item.gapPercentagePoints + " pp";
  return <li className="space-y-2 py-4">
    <div className="flex flex-wrap items-center gap-2">
      <h3 className="break-words font-semibold">{item.subjectCode} · {item.subjectName}</h3>
      <Badge tone={status === "weak" ? "attention" : status === "target_met" ? "success" : "neutral"}>
        {status === "weak" ? "Priority " + rank : status === "target_met" ? "Target met" :
          status === "target_unavailable" ? "Target unavailable" : "Insufficient evidence"}
      </Badge>
    </div>
    {status === "weak" && <p className="text-sm">Review and practise this subject first. The released benchmark is {gap} below its target.</p>}
    {status === "target_met" && <p className="text-sm">The released benchmark met its target. You can add maintenance revision and practice.</p>}
    {reason && <p className="text-sm">{evidenceReasons[reason]} You can select general revision for this subject.</p>}
    {(benchmark || target || evidence) && <details className="rounded-lg border border-line px-3 py-2 text-sm">
      <summary className="cursor-pointer font-medium">Benchmark and target evidence</summary>
      {benchmark && <p className="mt-2 break-words">{benchmark.title} · {studyDate(benchmark.assessedOn)} · Benchmark revision {benchmark.revision}</p>}
      {observedPercent !== null && <p>Observed {observedPercent}% · Target {targetPercent}%</p>}
      {target && <p>{targetKinds[target.kind]} · Version {target.version} · Effective {targetTime(target.effectiveFrom)}</p>}
      {evidence && <p>Released {targetTime(evidence.releasedAt)} · Record revision {evidence.revision}</p>}
    </details>}
    <div className="text-sm">
      <h4 className="font-medium">Verified resources</h4>
      {item.resources.length ? <ul className="mt-1 space-y-1">
        {item.resources.map((resource) => <li key={resource.id} className="break-words">
          {resource.url ? <a href={resource.url} target="_blank" rel="noopener noreferrer" className="font-medium text-link underline">
            {resource.title} (opens in a new tab)
          </a> : <><strong>{resource.title}</strong> · {resource.reference}</>}
          {" · "}{resourceTypes[resource.type]} · {resource.sourceReference}
        </li>)}
      </ul> : <p className="text-muted">No verified resources available for this subject.</p>}
    </div>
  </li>;
}

function RecommendationsView({ data }: { data: Recommendations }) {
  const evaluated = data.items.filter(({ status }) => status === "weak" || status === "target_met").length;
  return <Card title="Recommended subjects">
    {data.status !== "ready" ? <>
      <EmptyState>{data.status === "no_current_enrollment" ? "No current enrollment is available." : "No subjects are registered for this enrollment."}</EmptyState>
      <ActionLink href="/account/student/academics">Open Academic Profile</ActionLink>
    </> : <>
      <p className="text-sm text-muted">{evaluated} of {data.items.length} registered subjects evaluated using released benchmarks.</p>
      {data.items.every(({ status }) => status === "target_met") &&
        <Notice tone="success">All registered subjects met their configured targets. Select any subjects you want to maintain.</Notice>}
      <ul aria-label="Recommended subjects" className="divide-y divide-line">
        {data.items.map((item) => <RecommendationCard key={item.registrationId} item={item} />)}
      </ul>
      <ActionLink href="/account/student/weak-areas">Review Weak areas</ActionLink>
    </>}
  </Card>;
}

function AvailabilityForm({ recommendations, plans, previous, onSaved }: {
  recommendations: Recommendations; plans: Plans; previous?: Plan; onSaved: () => void;
}) {
  const { pending, error, save } = useLearningMutation();
  const replacing = !!plans.currentPlanId;
  const optional = recommendations.items.filter(({ status }) => status !== "weak");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (await save(plansPath, "POST", {
      inputVersion: recommendations.inputVersion, expectedPlanId: plans.latestPlanId,
      availability: recommendations.eligibleDates.map((date) => ({ date, minutes: Number(form.get(date)) })),
      blockMinutes: Number(form.get("blockMinutes")), optionalRegistrationIds: form.getAll("optionalRegistrationIds"),
      confirmReplacement: form.has("confirmReplacement"),
    })) onSaved();
  }

  return <Card title="Study availability">
    <p className="text-sm text-muted">Enter available minutes for each date in IST. Use 0 for rest days. Weak subjects are included automatically.</p>
    <form onSubmit={submit} className="space-y-4">
      <fieldset disabled={pending} className="grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-4">
        <legend className="sr-only">Available study minutes per day</legend>
        {recommendations.eligibleDates.map((date) => <FormField label={studyDate(date) + " minutes"} key={date}>
          <input className={fieldClass} name={date} type="number" min={0} max={1440} step={1} required
            defaultValue={previous?.availability.find((entry) => entry.date === date)?.minutes} />
        </FormField>)}
        <FormField label="Minutes per task">
          <input className={fieldClass} name="blockMinutes" type="number" min={15} max={60} step={1} required defaultValue={previous?.blockMinutes} />
        </FormField>
      </fieldset>
      {optional.length > 0 && <fieldset disabled={pending} className="min-w-0 space-y-2">
        <legend className="font-medium">Optional maintenance or general revision</legend>
        {optional.map((item) => <label key={item.registrationId} className="flex min-w-0 items-start gap-2 text-sm">
          <input type="checkbox" name="optionalRegistrationIds" value={item.registrationId} className="mt-1"
            defaultChecked={previous?.optionalRegistrationIds.includes(item.registrationId)} />
          <span>{item.subjectCode} · {item.subjectName}</span>
        </label>)}
      </fieldset>}
      {replacing && <label className="flex items-start gap-2 text-sm">
        <input className="mt-1" type="checkbox" name="confirmReplacement" required disabled={pending} />
        <span>Replace my current plan and keep it in plan history.</span>
      </label>}
      <Button variant="primary" type="submit" disabled={pending}>
        {pending ? "Saving…" : replacing ? "Regenerate study plan" : "Generate study plan"}
      </Button>
      {error && <Notice tone="danger">{error}</Notice>}
    </form>
  </Card>;
}

const staleMessages = {
  evidence_changed: "The available academic evidence changed. Review your recommendations before regenerating.",
  target_changed: "An applicable subject target changed. Review your recommendations before regenerating.",
  benchmark_changed: "A benchmark assessment changed. Review your recommendations before regenerating.",
  observation_changed: "A released academic observation changed or was withdrawn. Review your recommendations before regenerating.",
  registrations_changed: "Your registered subjects changed. Review the current recommendations before regenerating.",
  enrollment_changed: "Your eligible enrollment or planning dates changed. Check your Academic Profile before regenerating.",
  evidence_unavailable: "Current academic evidence could not be checked. Try again to resume task tracking.",
};

function activityName(task: TaskReference) {
  return objectives[task.objective].title + " · " + (task.subjectCode ?? "Previous registration");
}

function StudyPlan({ plan, onSaved, retry }: { plan: Plan; onSaved: (message: string) => void; retry: () => void }) {
  const { pending, error, save } = useLearningMutation();
  const { completedTasks, totalTasks, completedPlannedMinutes } = plan.progress;
  const editable = plan.state === "current" && !plan.staleReason;
  return <Card title={plan.state === "current" ? "Current study plan" : "Study plan history"}>
    <p className="text-sm text-muted">{studyDate(plan.startsOn)} to {studyDate(plan.endsOn)} · {plan.blockMinutes} minutes per task · IST</p>
    {plan.staleReason && <Notice tone="attention"><strong>Plan needs review.</strong> {staleMessages[plan.staleReason]}{" "}
      {plan.staleReason === "evidence_unavailable" && <button type="button" className="font-semibold underline" onClick={retry}>Retry</button>}
    </Notice>}
    <p className="text-sm" role="status"><strong>{completedTasks} of {totalTasks} tasks completed.</strong>{" "}
      {completedPlannedMinutes} planned minutes for self-reported completed tasks.</p>
    <ol className="space-y-3">
      {plan.availability.map((day) => {
        const tasks = plan.tasks.filter((task) => task.date === day.date);
        return <li className="rounded-lg border border-line p-3" key={day.date}>
          <h3 className="font-semibold">{studyDate(day.date)}</h3>
          <p className="text-sm text-muted">{tasks.reduce((total, task) => total + task.minutes, 0)} scheduled minutes · {day.minutes} available minutes</p>
          {tasks.length === 0 ? <p className="text-sm text-muted">{day.minutes === 0 ? "Rest day" : "No tasks scheduled"}</p> :
            <ul className="divide-y divide-line">
              {tasks.map((task) => <li className="space-y-1 py-3" key={task.id}>
                <h4 className="break-words font-medium">{activityName(task)}{task.subjectName && " · " + task.subjectName}</h4>
                <p className="text-sm">{objectives[task.objective].instruction}</p>
                <p className="text-sm text-muted">{task.minutes} minutes · {task.status === "completed" ? "Completed" :
                  plan.state === "current" ? "Planned" : "Unfinished"}</p>
                {task.provenance && <p className="break-words text-sm text-muted">
                  {task.provenance.status === "weak" ? "FR-06 priority " + task.provenance.rank :
                    task.provenance.status === "target_met" ? "Selected maintenance" : "Selected general revision"}
                  {task.provenance.benchmark && " · " + task.provenance.benchmark.title}
                  {task.provenance.target && " · Target version " + task.provenance.target.version}
                </p>}
                {task.completedAt && <p className="text-sm text-muted">Reported complete {targetTime(task.completedAt)}</p>}
                {editable && task.date <= plan.today && <Button disabled={pending}
                  aria-label={(task.status === "planned" ? "Mark complete: " : "Undo completion: ") + activityName(task)}
                  onClick={async () => {
                    const status = task.status === "planned" ? "completed" : "planned";
                    if (await save(plansPath + "/" + plan.id + "/tasks/" + task.id, "PATCH", { status, expectedRevision: task.revision })) {
                      onSaved(status === "completed" ? "Task marked complete." : "Completion corrected.");
                    }
                  }}>{task.status === "planned" ? "Mark complete" : "Undo completion"}</Button>}
              </li>)}
            </ul>}
        </li>;
      })}
    </ol>
    {error && <ReadError message={error} retry={<Button onClick={retry}>Refresh plan</Button>} />}
    {plan.unscheduled.length > 0 && <details className="text-sm">
      <summary className="cursor-pointer font-medium">Activities that did not fit ({plan.unscheduled.length})</summary>
      <ul className="mt-2 list-disc space-y-1 ps-5">{plan.unscheduled.map((task) =>
        <li key={task.registrationId + task.objective}>{activityName(task)}</li>)}</ul>
    </details>}
    <ActionLink href={tutorPage}>Open AI Tutor for practice</ActionLink>
  </Card>;
}

export function StudentLearning() {
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState("");
  const [cursor, setCursor] = useState<string>();
  const [selectedHistory, setSelectedHistory] = useState<string>();
  const recommendations = useLearningRead<Recommendations>(learningApi + "/recommendations", revision);
  const plans = useLearningRead<Plans>(plansPath + (cursor ? "?cursor=" + cursor : ""), revision);
  const current = useLearningRead<Plan>(plans.data?.currentPlanId ? plansPath + "/" + plans.data.currentPlanId : null, revision);
  const history = useLearningRead<Plan>(selectedHistory ? plansPath + "/" + selectedHistory : null, revision);

  function update(message: string) {
    setNotice(message);
    setRevision((value) => value + 1);
    setCursor(undefined);
  }

  return <>
    {notice && <Notice tone="success">{notice}</Notice>}
    {recommendations.loading && <Skeleton label="Loading recommendations…" />}
    {recommendations.error && <ReadError message={recommendations.error} retry={<Button onClick={recommendations.retry}>Retry</Button>} />}
    {recommendations.data && <RecommendationsView data={recommendations.data} />}
    {plans.loading && <Skeleton label="Loading study plans…" />}
    {plans.error && <ReadError message={plans.error} retry={<Button onClick={plans.retry}>Retry</Button>} />}
    {current.loading && <Skeleton label="Loading the current plan…" />}
    {current.error && <ReadError message={current.error} retry={<Button onClick={current.retry}>Retry</Button>} />}
    {current.data && <StudyPlan plan={current.data} onSaved={update} retry={() => update("")} />}
    {plans.data && !plans.data.currentPlanId && <EmptyState>No current study plan. Set your availability to generate one when subjects are registered.</EmptyState>}
    {recommendations.data?.status === "ready" && plans.data && (!plans.data.currentPlanId || current.data) &&
      <AvailabilityForm key={recommendations.data.inputVersion + (plans.data.latestPlanId ?? "")}
        recommendations={recommendations.data} plans={plans.data} previous={current.data} onSaved={() => update("Study plan saved.")} />}
    {plans.data && (plans.data.items.length > 0 || cursor) && <Card title="Previous plans">
      <ul className="space-y-2">
        {plans.data.items.map((plan) => <li key={plan.id} className="flex flex-wrap items-center justify-between gap-2">
          <span>{studyDate(plan.startsOn)} to {studyDate(plan.endsOn)} · {plan.state === "archived" ? "Archived" : "Ended"}</span>
          <Button aria-expanded={selectedHistory === plan.id} onClick={() => setSelectedHistory(selectedHistory === plan.id ? undefined : plan.id)}>
            {selectedHistory === plan.id ? "Close plan" : "View plan"}
          </Button>
        </li>)}
      </ul>
      <div className="flex flex-wrap gap-2">
        {cursor && <Button onClick={() => setCursor(undefined)}>Newest plans</Button>}
        {plans.data.nextCursor && <Button onClick={() => setCursor(plans.data?.nextCursor ?? undefined)}>Older plans</Button>}
      </div>
    </Card>}
    {history.loading && <Skeleton label="Loading plan history…" />}
    {history.error && <ReadError message={history.error} retry={<Button onClick={history.retry}>Retry</Button>} />}
    {history.data && <StudyPlan plan={history.data} onSaved={update} retry={history.retry} />}
  </>;
}
