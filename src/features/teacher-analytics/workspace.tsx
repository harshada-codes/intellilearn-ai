import { ActionLink, Button, Card, EmptyState, FormField, Notice, PageHeading, fieldClass } from "@/components/ui/primitives";
import type { AcademicRow } from "@/features/academics/model";
import type { Identity } from "@/features/auth/server";
import { isUuid } from "@/features/auth/validation";
import type { Allocation } from "@/features/institution/model";
import { resultLabels, SubjectResult } from "@/features/weak-areas/result";
import { AcademicAnalytics, filter, type Filters } from "./analytics";
import { rosterMatches, teacherViewHref, teacherViews, type TeacherView } from "./model";
import { assignmentWeakAreas, offeredAllocations, teacherRows, teacherWeakArea } from "./server";
import { PageLinks, RecordTable, pagedRows } from "./tables";

const records = "/account/teacher/academics";

function allocationLabel({ subject, branch, semester, division }: Allocation) {
  return subject.code + " · " + subject.name + " · " + branch.code + " · Semester " + semester.number + " · Division " + division.label;
}

export async function TeacherInsights({ identity, view, filters }: { identity: Identity; view: TeacherView; filters: Filters }) {
  const allocations = await offeredAllocations(identity);
  const id = filters.allocation;
  const selected = id === undefined ? allocations[0] : isUuid(id) ? allocations.find((item) => item.id === id) : undefined;
  return <>
    <PageHeading title={teacherViews[view]} />
    {allocations.length ? <Card title="Teaching allocation">
      <form action={teacherViewHref(view)} className="flex flex-wrap items-end gap-3">
        <FormField label="Assigned subject and division">
          <select name="allocation" className={fieldClass} defaultValue={selected?.id ?? ""} required>
            <option value="">Choose an allocation</option>
            {allocations.map((item) => <option key={item.id} value={item.id}>{allocationLabel(item)}</option>)}
          </select>
        </FormField>
        <Button type="submit">Open allocation</Button>
      </form>
      {selected && <>
        <p className="break-words text-sm text-muted">{allocationLabel(selected)} · {selected.session.name}</p>
        <nav aria-label="Selected allocation" className="flex flex-wrap gap-2">
          {(Object.keys(teacherViews) as TeacherView[]).filter((item) => item !== view).map((item) =>
            <ActionLink key={item} href={teacherViewHref(item, { allocation: selected.id })}>{teacherViews[item]}</ActionLink>)}
          <ActionLink href={records + "?allocation=" + selected.id}>Academic records</ActionLink>
        </nav>
      </>}
    </Card> : <EmptyState>You have no current teaching allocations.</EmptyState>}
    {id !== undefined && !selected && <Notice tone="attention">The requested allocation is unavailable.</Notice>}
    {selected && <AllocationView identity={identity} allocation={selected} allocations={allocations} view={view} filters={filters} />}
  </>;
}

async function AllocationView({ identity, allocation, allocations, view, filters }: {
  identity: Identity; allocation: Allocation; allocations: Allocation[]; view: TeacherView; filters: Filters;
}) {
  const roster = await teacherRows(identity, "roster", allocation.id);
  if (view === "analytics") return <AcademicAnalytics {...{ identity, allocation, allocations, roster, filters }} />;
  if (!roster.length) return <EmptyState>No current students are registered for this allocation.</EmptyState>;
  if (view === "weak-areas") return <WeakInsights {...{ identity, allocation, roster, filters }} />;
  return <Roster allocation={allocation} roster={roster} filters={filters} />;
}

function Roster({ allocation, roster, filters }: { allocation: Allocation; roster: AcademicRow[]; filters: Filters }) {
  const search = filter(filters, "q")?.trim() ?? "";
  const valid = search.length <= 100 && !/[\p{Cc}]/u.test(search) && !Array.isArray(filters.q);
  const matches = valid ? roster.filter((row) => rosterMatches(row, search)) : [];
  const { rows, page } = pagedRows(matches, filter(filters, "page"));
  return <Card title="Registered students">
    <form action={teacherViewHref("roster")} className="flex flex-wrap items-end gap-3">
      <input type="hidden" name="allocation" value={allocation.id} />
      <FormField label="Name or roll number">
        <input type="search" name="q" maxLength={100} defaultValue={valid ? search : ""} className={fieldClass} />
      </FormField>
      <Button type="submit">Search roster</Button>
      {search && <ActionLink href={teacherViewHref("roster", { allocation: allocation.id })}>Clear search</ActionLink>}
    </form>
    {!valid ? <Notice tone="danger">Enter a search of up to 100 characters.</Notice> : <>
      <p className="text-sm text-muted">{matches.length} of {roster.length} current registrations</p>
      {rows.length ? <RecordTable caption="Registered students" headings={["Student", "Roll number", "Academic insights"]}
        rows={rows.map((row) => {
          const scope = { allocation: allocation.id, registration: String(row.id) };
          return { id: String(row.id), cells: [row.full_name, row.roll_number ?? "Unavailable", <div className="flex flex-wrap gap-x-3">
            <a className="ui-link" href={teacherViewHref("analytics", { ...scope, tab: "student" })} aria-label={"Marks for " + row.full_name}>Marks</a>
            <a className="ui-link" href={teacherViewHref("weak-areas", scope)} aria-label={"Weak areas for " + row.full_name}>Weak areas</a>
          </div>] };
        })} /> : <EmptyState>No students match your search.</EmptyState>}
      <PageLinks page={page} total={matches.length} href={(page) => teacherViewHref("roster", { allocation: allocation.id, q: search, page: String(page) })} />
    </>}
  </Card>;
}

async function WeakInsights({ identity, allocation, roster, filters }: {
  identity: Identity; allocation: Allocation; roster: AcademicRow[]; filters: Filters;
}) {
  const registration = filters.registration;
  const student = isUuid(registration) ? roster.find(({ id }) => id === registration) : undefined;
  const href = (extra: Record<string, string> = {}) => teacherViewHref("weak-areas", { allocation: allocation.id, ...extra });
  return <>
    <Card title="Benchmark review">
      <p className="text-sm text-muted">Each finding uses one released benchmark for this subject. It supports revision guidance. It cannot establish a topic weakness, the cause of a difficulty, or future performance.</p>
      <form action={teacherViewHref("weak-areas")} className="flex flex-wrap items-end gap-3">
        <input type="hidden" name="allocation" value={allocation.id} />
        <FormField label="Student">
          <select name="registration" className={fieldClass} defaultValue={String(student?.id ?? "")}>
            <option value="">All current registrations</option>
            {roster.map((row) => <option key={String(row.id)} value={String(row.id)}>
              {row.full_name}{row.roll_number ? " · Roll " + row.roll_number : ""}
            </option>)}
          </select>
        </FormField>
        <Button type="submit">View findings</Button>
        {student && <ActionLink href={href()}>Assignment summary</ActionLink>}
      </form>
    </Card>
    {registration && !student ? <Notice tone="attention">The requested student is unavailable in this allocation.</Notice> :
      student ? <SubjectResult result={await teacherWeakArea(identity, allocation, String(student.id))}
        student={String(student.full_name)} /> :
        <WeakSummary {...{ identity, allocation, roster, href }} requestedPage={filter(filters, "page")} />}
  </>;
}

async function WeakSummary({ identity, allocation, roster, href, requestedPage }: {
  identity: Identity; allocation: Allocation; roster: AcademicRow[];
  href: (extra?: Record<string, string>) => string; requestedPage?: string;
}) {
  const summary = await assignmentWeakAreas(identity, allocation, roster).catch(() => null);
  if (!summary) return <Notice tone="attention">
    The complete assignment summary is unavailable. Retry or choose a student to review an individual finding.
    {" "}<a className="ui-link" href={href()}>Retry summary</a>
  </Notice>;
  const { counts, results } = summary;
  const byStudent = new Map(roster.map((row) => [row.id, row]));
  const benchmark = results[0]?.benchmark;
  const target = results[0]?.target;
  const { rows, page } = pagedRows(results, requestedPage);
  return <Card title="Assignment weak area summary">
    {benchmark && target && <p className="text-sm text-muted">
      {benchmark.title} · {benchmark.assessedOn} · Maximum {benchmark.maximumMarks} marks · Target {results[0].targetPercent}% (version {target.version})
    </p>}
    <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
      <div><dt className="text-muted">Eligible students</dt><dd className="text-lg font-semibold">{results.length}</dd></div>
      <div><dt className="text-muted">Weakness detected</dt><dd className="text-lg font-semibold">{counts.weak}</dd></div>
      <div><dt className="text-muted">Met target</dt><dd className="text-lg font-semibold">{counts.target_met}</dd></div>
      <div><dt className="text-muted">Insufficient evidence</dt><dd className="text-lg font-semibold">{counts.insufficient_evidence}</dd></div>
      <div><dt className="text-muted">No applicable target</dt><dd className="text-lg font-semibold">{counts.target_unavailable}</dd></div>
    </dl>
    <p className="text-sm text-muted">Eligible students are the current registrations in this allocation. A result requires released numeric benchmark evidence to meet the target.</p>
    <RecordTable caption="Weak area findings by student" headings={["Student", "Finding"]} rows={rows.map((row) => ({
      id: row.registrationId,
      cells: [<a className="ui-link" href={href({ registration: row.registrationId })}>{byStudent.get(row.registrationId)?.full_name}</a>,
        resultLabels[row.status]],
    }))} />
    <PageLinks page={page} total={results.length} href={(page) => href({ page: String(page) })} />
  </Card>;
}
