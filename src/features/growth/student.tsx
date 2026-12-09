import { ActionLink, Badge, Card, EmptyState, ReadError } from "@/components/ui/primitives";
import type { AcademicList, AcademicRow } from "@/features/academics/model";
import { academicPercentage, formatAcademicPercentage, markDescription } from "@/features/academics/presentation";
import type { Identity } from "@/features/auth/server";
import { academicRows, readSection, type Read } from "@/features/dashboard/data";
import { learningPage, type Plan, type Plans } from "@/features/personalized-learning/model";
import { learningOperation } from "@/features/personalized-learning/server";
import { attendanceCounts, gradeComparison, gradeFields, gradeValue } from "./model";

const enrollmentLimit = 6;
const markLimit = 6;
const planLimit = 3;
const number = new Intl.NumberFormat("en", { maximumFractionDigits: 4, signDisplay: "exceptZero" });

async function enrollmentEvidence(identity: Identity, enrollment: AcademicRow) {
  const scope = String(enrollment.id);
  const [results, marks, attendance] = await Promise.all([
    readSection(academicRows(identity, "student", "results", scope)),
    readSection(academicRows(identity, "student", "marks", scope)),
    readSection(academicRows(identity, "student", "attendance-totals", scope)),
  ]);
  return { enrollment, results, result: results.ok ? results.data.items[0] : undefined, marks, attendance };
}

type Evidence = Awaited<ReturnType<typeof enrollmentEvidence>>;

function placementLabel(enrollment: AcademicRow) {
  return `${enrollment.branch} · Semester ${enrollment.semester} · Division ${enrollment.label}`;
}

function Bar({ value, max }: { value: number; max: number }) {
  return <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-track">
    <div className="h-full bg-data" style={{ width: (academicPercentage(value, max) ?? 0) + "%" }} />
  </div>;
}

function GradeTrends({ history }: { history: Evidence[] }) {
  return <div className="grid gap-4 md:grid-cols-2">
    {gradeFields.map((field) => {
      const label = field.toUpperCase();
      const index = history.findIndex((later, i) => gradeComparison(history[i + 1], later, field) !== null);
      const earlier = history[index + 1];
      const later = history[index];
      const comparison = index >= 0 ? gradeComparison(earlier, later, field) : null;
      return <div key={field} className="space-y-2 rounded-lg border border-line p-3">
        <h3 className="font-semibold">{label} change</h3>
        {comparison ? <>
          <ul className="space-y-2 text-sm">
            {[{ period: earlier, grade: comparison.first }, { period: later, grade: comparison.second }].map(({ period, grade }) =>
              <li key={String(period.enrollment.id)} className="space-y-1">
                <div className="flex flex-wrap justify-between gap-x-3">
                  <span>{period.enrollment.branch} · Semester {period.enrollment.semester} · {period.enrollment.session}</span>
                  <span className="font-semibold tabular-nums">{grade.label}</span>
                </div>
                <Bar value={grade.value} max={grade.scale} />
              </li>
            )}
          </ul>
          <p className="text-sm text-muted">{comparison.change === 0 ? "No change" : `${number.format(comparison.change)} GPA points`}</p>
        </> : <p className="text-sm text-muted">A comparison needs released {label} values from adjacent semesters in the same branch on the same scale.</p>}
      </div>;
    })}
  </div>;
}

function Attendance({ attendance }: { attendance: Evidence["attendance"] }) {
  const counts = attendance.ok && attendance.data.nextOffset === null ? attendanceCounts(attendance.data.items) : null;
  if (!attendance.ok) return <span>Attendance could not be loaded</span>;
  if (!counts) return <span>Complete attendance totals unavailable</span>;
  if (!attendance.data.items.length) return <span>No released attendance</span>;
  const { attended, expected } = counts;
  const percent = academicPercentage(attended, expected);
  if (percent === null) return <span>No sessions expected in the released records</span>;
  return <div className="space-y-1">
    <p>{formatAcademicPercentage(percent)} · {attended} / {expected} released sessions</p>
    <Bar value={attended} max={expected} />
  </div>;
}

function AcademicHistory({ enrollments, history }: { enrollments: AcademicList; history: Evidence[] }) {
  return <div className="space-y-4">
    <h3 className="font-semibold">Academic history</h3>
    {enrollments.items.length === 0 && <EmptyState>No verified enrollments are available.</EmptyState>}
    <ul className="divide-y divide-line">
      {enrollments.items.slice(0, enrollmentLimit).map((enrollment) => {
        const evidence = history.find((item) => item.enrollment.id === enrollment.id);
        const marks = evidence?.marks;
        const releasedMarks = marks?.ok ? marks.data.items.filter((row) => row.id != null && row.released_at != null && row.voided_at == null) : [];
        const result = evidence?.result;
        return <li key={String(enrollment.id)} className="space-y-2 py-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h4 className="font-semibold">{placementLabel(enrollment)}</h4>
              <p className="text-sm text-muted">{enrollment.session} · Starts {enrollment.starts_on}</p>
            </div>
            <Badge tone={enrollment.status === "current" ? "success" : "neutral"}>
              {enrollment.status === "current" ? "Current" : enrollment.status === "scheduled" ? "Scheduled" : "Ended"}
            </Badge>
          </div>
          {evidence && <dl className="grid gap-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="font-medium">Official semester result</dt>
              <dd className="text-muted">{result ? <>
                <p>Issued {result.published_on}{result.result_code ? " · " + result.result_code : ""}</p>
                {gradeFields.map((field) => <p key={field}>{field.toUpperCase()} {gradeValue(result, field)?.label ?? "unavailable"}</p>)}
              </> : evidence.results.ok ? "No released result" : "Result could not be loaded"}</dd>
            </div>
            <div>
              <dt className="font-medium">Released attendance</dt>
              <dd className="text-muted"><Attendance attendance={evidence.attendance} /></dd>
            </div>
          </dl>}
          {marks && <details className="text-sm">
            <summary className="w-fit cursor-pointer font-medium">Assessment records</summary>
            {!marks.ok ? <p className="mt-2 text-muted">Assessment records could not be loaded.</p> :
              releasedMarks.length ? <ul className="mt-2 space-y-1 text-muted">
                {releasedMarks.slice(0, markLimit).map((row) =>
                  <li key={String(row.id)}>{row.assessed_on} · {row.code} · {row.title} ({row.assessment_type}) · {markDescription(row)}</li>
                )}
              </ul> : <p className="mt-2 text-muted">No released observations in this assessment preview.</p>}
            {marks.ok && (marks.data.nextOffset !== null || releasedMarks.length > markLimit) &&
              <p className="mt-2 text-muted">Open Academic Profile to see all assessments.</p>}
          </details>}
        </li>;
      })}
    </ul>
    {(enrollments.items.length > enrollmentLimit || enrollments.nextOffset !== null) &&
      <p className="text-sm text-muted">Showing up to {enrollmentLimit} enrollments. Open Academic Profile for the full history.</p>}
    <div className="flex flex-wrap gap-2">
      <ActionLink href="/account/student/academics">Open academic profile</ActionLink>
      <ActionLink href="/account/student/progression">View semester progression</ActionLink>
    </div>
  </div>;
}

export async function StudyProgress({ identity }: { identity: Identity }) {
  const result = await readSection(learningOperation<Plans>(identity, "student", "list"));
  const plans = result.ok ? [result.data.currentPlan, ...result.data.items].filter((plan) => plan !== null) : [];
  const preview = await Promise.all(plans.slice(0, planLimit).map(async (plan) => ({
    plan,
    detail: await readSection(learningOperation<Pick<Plan, "progress">>(identity, "student", "detail", { planId: plan.id })),
  })));

  return <Card title="Self-reported study progress">
    <p className="text-sm text-muted">Task completion is based on what you marked complete in each study plan.</p>
    {!result.ok ? <ReadError message="Study progress could not be loaded." /> :
      preview.length === 0 ? <EmptyState>No study plans are available.</EmptyState> :
        <ul className="divide-y divide-line text-sm">
          {preview.map(({ plan, detail }) => {
            const progress = detail.ok ? detail.data.progress : null;
            return <li key={plan.id} className="space-y-1 py-3">
              <div className="flex flex-wrap justify-between gap-2">
                <span className="font-medium">{plan.startsOn} to {plan.endsOn}</span>
                <Badge>{plan.state === "current" ? "Current" : plan.state === "expired" ? "Expired" : "Archived"}</Badge>
              </div>
              <p className="text-muted">{progress ? progress.totalTasks > 0
                ? `${progress.completedTasks} / ${progress.totalTasks} tasks marked complete`
                : "No tasks recorded" : "Completion could not be loaded"}</p>
              {progress && progress.totalTasks > 0 && <Bar value={progress.completedTasks} max={progress.totalTasks} />}
            </li>;
          })}
        </ul>}
    {result.ok && (plans.length > planLimit || result.data.nextCursor !== null) &&
      <p className="text-sm text-muted">Showing the latest {planLimit} plans from your study history.</p>}
    <ActionLink href={learningPage}>Open study plans</ActionLink>
  </Card>;
}

export async function StudentGrowth({ identity, enrollments }: { identity: Identity; enrollments: Read<AcademicList> }) {
  const history = enrollments.ok ? await Promise.all(enrollments.data.items.slice(0, enrollmentLimit)
    .filter((row) => row.status !== "scheduled").map((row) => enrollmentEvidence(identity, row))) : [];

  return <Card title="Student Growth Tracker">
    {enrollments.ok ? <>
      {history.length > 0 && <GradeTrends history={history} />}
      <AcademicHistory enrollments={enrollments.data} history={history} />
    </> : <ReadError message="Academic history could not be loaded." />}
  </Card>;
}
