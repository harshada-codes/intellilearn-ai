"use client";

import { useState } from "react";
import { EmptyState, buttonClass } from "@/components/ui/primitives";
import { Feedback, muted, panel, useAcademicData } from "@/features/academics/controls";
import { objectives } from "@/features/personalized-learning/model";
import { stages, weeklyPlan, type Progression, type SemesterRoadmap } from "./model";

function Roadmap({ roadmap }: { roadmap: SemesterRoadmap }) {
  const [selected, setSelected] = useState<number>();
  const week = selected && selected <= roadmap.totalWeeks ? selected : roadmap.currentWeek;
  const plan = weeklyPlan(roadmap, week);
  if (!plan) return null;
  return <>
    <section className={panel}>
      <h3 className="font-semibold">Semester roadmap</h3>
      <ol className="space-y-1 text-sm">
        {stages(roadmap.totalWeeks).map(({ first, last, title }) =>
          <li key={first}><span className="font-medium">{first === last ? `Week ${first}` : `Weeks ${first}–${last}`}</span> · {title}</li>)}
      </ol>
    </section>
    <section className={panel}>
      <h3 className="font-semibold">Weekly study plan</h3>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={buttonClass} disabled={week <= 1} onClick={() => setSelected(week - 1)}>Previous week</button>
        <button type="button" className={buttonClass} disabled={week >= roadmap.totalWeeks} onClick={() => setSelected(week + 1)}>Next week</button>
        <p className={muted} aria-live="polite">Week {week} of {roadmap.totalWeeks} · {plan.first} to {plan.last}</p>
      </div>
      <ul className="divide-y divide-line text-sm">
        {plan.tasks.map(({ date, code, name, objective }) => <li key={code} className="space-y-1 py-2">
          <p className="font-medium">{date} · {code} · {name}</p>
          <p className={muted}>{objectives[objective].instruction}</p>
        </li>)}
      </ul>
    </section>
  </>;
}

export function ProgressionPanel({ role, scope, revision }: {
  role: "student" | "administrator"; scope: string; revision: number;
}) {
  const { result, retry } = useAcademicData<Progression>(role, "progression", scope, revision);
  const progression = result?.data;
  if (!progression) return <Feedback waiting={!result} error={result?.error} retry={retry} />;
  return <>
    <section className={panel}>
      <h3 className="font-semibold">Semester progression eligibility</h3>
      <p><strong>Undetermined.</strong> The applicable institutional promotion criteria require verification.</p>
      {progression.result
        ? <p className={muted}>Latest released result · {progression.result.publishedOn} · {progression.result.code ?? "Status unavailable"}</p>
        : <p className={muted}>No released official result is available for this placement.</p>}
    </section>
    {role === "student" && (progression.roadmap
      ? <Roadmap roadmap={progression.roadmap} />
      : progression.placement !== "ended" && <EmptyState>The roadmap and weekly plan become available when verified subjects are registered.</EmptyState>)}
  </>;
}
