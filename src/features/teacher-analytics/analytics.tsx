import { Button, Card, EmptyState, FormField, Notice, SectionTabs, fieldClass } from "@/components/ui/primitives";
import { formatAcademicPercentage, markDescription } from "@/features/academics/presentation";
import type { AcademicRow } from "@/features/academics/model";
import type { Identity } from "@/features/auth/server";
import type { Allocation } from "@/features/institution/model";
import { attendanceTotals, releasedAttendance, sittingSummary, teacherViewHref } from "./model";
import { IncompleteRead, releasedRows, teacherRows } from "./server";
import { Bar, Distribution, PageLinks, RecordTable, pagedRows } from "./tables";

export type Filters = Record<string, string | string[] | undefined>;

export function filter(filters: Filters, name: string) {
  const value = filters[name];
  return typeof value === "string" ? value : undefined;
}

const analyticsTabs = {
  marks: "Assessment marks", student: "Student marks", attendance: "Attendance", division: "Division summary",
};
const dayInIndia = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" });

function validDate(value: string) {
  const date = new Date(value + "T00:00:00.000Z");
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

function attendanceWindow(allocation: Allocation, filters: Filters) {
  const today = dayInIndia.format(new Date());
  const from = filter(filters, "from") || allocation.session.startsOn;
  const through = filter(filters, "through") || today;
  const valid = validDate(from) && validDate(through) && from >= allocation.session.startsOn && through <= today && from <= through;
  return { from, through, today, valid };
}

function attendanceValue(totals: ReturnType<typeof attendanceTotals>) {
  if (totals.days === 0) return "No released attendance";
  if (totals.percent === null) return "No sessions expected";
  return formatAcademicPercentage(totals.percent);
}

function attendanceCount(totals: ReturnType<typeof attendanceTotals>) {
  return totals.days ? totals.attended + " / " + totals.expected : "—";
}

export async function AcademicAnalytics({ identity, allocation, allocations, roster, filters }: {
  identity: Identity; allocation: Allocation; allocations: Allocation[]; roster: AcademicRow[]; filters: Filters;
}) {
  const tab = filter(filters, "tab");
  const activeTab = tab === "attendance" || tab === "division" || tab === "student" ? tab : "marks";
  const href = (values: Record<string, string>) => teacherViewHref("analytics", { allocation: allocation.id, ...values });
  const registration = filter(filters, "registration");
  const page = filter(filters, "page");
  return <>
    <SectionTabs label="Analytics views" current={href({ tab: activeTab })}
      items={Object.entries(analyticsTabs).map(([tab, label]) => ({ label, href: href({ tab }) }))} />
    {activeTab === "attendance" ? <AttendanceView {...{ identity, allocation, roster, filters, href, page }} /> :
      activeTab === "division" ? <DivisionView {...{ identity, allocation, allocations }} /> :
        <MarksView {...{ identity, allocation, roster, filters, href, page, registration }} studentMode={activeTab === "student"} />}
  </>;
}

async function MarksView({ identity, allocation, roster, filters, href, page, registration, studentMode }: {
  identity: Identity; allocation: Allocation; roster: AcademicRow[]; filters: Filters;
  href: (values: Record<string, string>) => string; page?: string; registration?: string; studentMode: boolean;
}) {
  const [assessments, marks] = await Promise.all([
    teacherRows(identity, "assessments", allocation.id), releasedRows(identity, "marks", allocation.id),
  ]);
  if (!assessments.length) return <EmptyState>No verified assessments are available for this allocation.</EmptyState>;
  const today = dayInIndia.format(new Date());
  const selectedId = filter(filters, "assessment");
  const assessment = filters.assessment ? assessments.find(({ id }) => id === selectedId) :
    assessments.find(({ assessed_on }) => String(assessed_on) <= today) ?? assessments[0];
  const student = filters.registration ? roster.find(({ id }) => id === registration) : roster[0];
  const activeId = String(assessment?.id ?? "");
  const registrationId = String(student?.id ?? "");
  const lookup = new Map(marks.map((row) => [studentMode ? row.assessment_id : row.registration_id, row] as const)
    .filter(([, row]) => studentMode ? row.registration_id === student?.id : row.assessment_id === assessment?.id));
  const { rows, page: current } = pagedRows(studentMode ? assessments : roster, page);
  const summary = assessment && !studentMode ? sittingSummary([...lookup.values()], assessment.maximum_marks) : null;
  const future = assessment && String(assessment.assessed_on) > today;
  const validIds = new Set((studentMode ? assessments : roster).map(({ id }) => id));
  if ([...lookup.keys()].some((id) => !validIds.has(id))) throw new IncompleteRead();
  return <Card title={studentMode ? "Dated assessment scores" : "Same-assessment marks"}>
    <form action={teacherViewHref("analytics")} className="flex flex-wrap items-end gap-3">
      <input type="hidden" name="allocation" value={allocation.id} />
      <input type="hidden" name="tab" value={studentMode ? "student" : "marks"} />
      <FormField label={studentMode ? "Student" : "Assessment sitting"}>
        {studentMode ? <select name="registration" className={fieldClass} defaultValue={registrationId}>
          <option value="">Choose a student</option>
          {roster.map((row) => <option key={String(row.id)} value={String(row.id)}>
            {row.full_name}{row.roll_number ? " · Roll " + row.roll_number : ""}
          </option>)}
        </select> : <select name="assessment" className={fieldClass} defaultValue={activeId}>
          <option value="">Choose an assessment</option>
          {assessments.map((row) => <option key={String(row.id)} value={String(row.id)}>
            {row.title} · {row.assessed_on} · Max {row.maximum_marks}
          </option>)}
        </select>}
      </FormField>
      <Button type="submit">Apply</Button>
    </form>
    {studentMode && !student ? <EmptyState>The selected student is unavailable in this allocation.</EmptyState> :
      !studentMode && !assessment ? <EmptyState>The selected assessment is unavailable in this allocation.</EmptyState> : <>
        {studentMode ? <p className="text-sm text-muted">Sittings have separate dates and scales. Verified comparability is unavailable.</p> :
          <p><strong>{assessment?.title}</strong> · {assessment?.assessment_type} · {assessment?.assessed_on} · Maximum {assessment?.maximum_marks} marks</p>}
        {summary && (future ? <EmptyState>This assessment is pending.</EmptyState> : <>
          <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
            <div><dt className="text-muted">Scored</dt><dd>{summary.scored} / {roster.length} current registrations</dd></div>
            <div><dt className="text-muted">Released observations</dt><dd>{lookup.size}</dd></div>
            <div><dt className="text-muted">Mean of scored marks</dt><dd>{summary.mean === null ? "Unavailable" : formatAcademicPercentage(summary.mean)}</dd></div>
            <div><dt className="text-muted">Absent</dt><dd>{summary.absent}</dd></div>
            <div><dt className="text-muted">Marks unavailable</dt><dd>{summary.unavailable}</dd></div>
            <div><dt className="text-muted">No released observation</dt><dd>{roster.length - lookup.size}</dd></div>
          </dl>
          {summary.scored > 0 ? <Distribution bins={summary.bins} total={summary.scored} /> :
            <EmptyState>No released numeric scores are available for this sitting.</EmptyState>}
        </>)}
        {rows.length > 0 && <RecordTable caption={studentMode ? "Dated assessment scores" : "Marks for the selected sitting"}
          headings={studentMode ? ["Assessment", "Date", "Maximum", "Released mark"] : ["Student", "Roll number", "Released mark"]}
          rows={rows.map((row) => {
            const mark = lookup.get(row.id);
            const pending = String(studentMode ? row.assessed_on : assessment?.assessed_on) > today;
            const description = pending ? "Assessment pending" : markDescription(mark ?? {});
            return { id: String(row.id), cells: studentMode
              ? [row.title, row.assessed_on, row.maximum_marks, description]
              : [row.full_name, row.roll_number ?? "Unavailable", description] };
          })} />}
        <p className="text-sm text-muted">A missing release does not establish whether a student was expected to sit the assessment.</p>
        <PageLinks page={current} total={studentMode ? assessments.length : roster.length}
          href={(page) => href({ tab: studentMode ? "student" : "marks", assessment: studentMode ? "" : activeId,
            registration: studentMode ? registrationId : "", page: String(page) })} />
      </>}
  </Card>;
}

async function AttendanceView({ identity, allocation, roster, filters, href, page }: {
  identity: Identity; allocation: Allocation; roster: AcademicRow[]; filters: Filters;
  href: (values: Record<string, string>) => string; page?: string;
}) {
  const { from, through, today, valid } = attendanceWindow(allocation, filters);
  const attendance = valid ? releasedAttendance(await releasedRows(identity, "attendance", allocation.id), from, through) : [];
  const totals = attendanceTotals(attendance);
  const rosterIds = new Set(roster.map(({ id }) => id));
  const byStudent = new Map<AcademicRow[string], AcademicRow[]>();
  for (const row of attendance) {
    if (!rosterIds.has(row.registration_id)) throw new IncompleteRead();
    const existing = byStudent.get(row.registration_id);
    if (existing) existing.push(row);
    else byStudent.set(row.registration_id, [row]);
  }
  const { rows, page: current } = pagedRows(roster, page);
  return <Card title="Released subject attendance">
    <form action={teacherViewHref("analytics")} className="flex flex-wrap items-end gap-3">
      <input type="hidden" name="allocation" value={allocation.id} />
      <input type="hidden" name="tab" value="attendance" />
      <FormField label="From"><input name="from" type="date" className={fieldClass} min={allocation.session.startsOn} max={today} defaultValue={from} required /></FormField>
      <FormField label="Through"><input name="through" type="date" className={fieldClass} min={allocation.session.startsOn} max={today} defaultValue={through} required /></FormField>
      <Button type="submit">Apply date range</Button>
    </form>
    {!valid ? <Notice tone="danger">Choose a date range within the current academic session, ending on or before today.</Notice> : <>
      <p className="text-sm text-muted">{from} through {through} (IST). Missing days contribute no sessions.</p>
      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <div><dt className="text-muted">Subject attendance</dt><dd>{attendanceValue(totals)}</dd></div>
        <div><dt className="text-muted">Attended / expected</dt><dd>{attendanceCount(totals)}</dd></div>
        <div><dt className="text-muted">Released student-days</dt><dd>{totals.days}</dd></div>
        <div><dt className="text-muted">Students with observations</dt><dd>{byStudent.size} / {roster.length}</dd></div>
      </dl>
      {rows.length > 0 && <RecordTable caption="Student attendance comparison" headings={["Student", "Attended / expected", "Observed days", "Attendance"]}
        rows={rows.map((row) => {
          const total = attendanceTotals(byStudent.get(row.id) ?? []);
          return { id: String(row.id), cells: [row.full_name, attendanceCount(total), total.days,
            <>{attendanceValue(total)}{total.percent !== null && <Bar percent={total.percent} />}</>] };
        })} />}
      <PageLinks page={current} total={roster.length} href={(page) => href({ tab: "attendance", from, through, page: String(page) })} />
    </>}
  </Card>;
}

async function DivisionView({ identity, allocation, allocations }: { identity: Identity; allocation: Allocation; allocations: Allocation[] }) {
  const offerings = allocations.filter(({ division, session }) => division.id === allocation.division.id && session.id === allocation.session.id);
  if (offerings.length > 20) throw new IncompleteRead();
  const rows = [];
  for (const item of offerings) {
    const [roster, marks, attendance] = await Promise.all([
      teacherRows(identity, "roster", item.id), releasedRows(identity, "marks", item.id), releasedRows(identity, "attendance", item.id),
    ]);
    const rosterIds = new Set(roster.map(({ id }) => id));
    if (marks.some(({ registration_id }) => !rosterIds.has(registration_id)) ||
      attendance.some(({ registration_id }) => !rosterIds.has(registration_id))) throw new IncompleteRead();
    const totals = attendanceTotals(attendance);
    rows.push({ id: item.id, cells: [
      <a className="ui-link" href={teacherViewHref("analytics", { allocation: item.id })}>{item.subject.code} · {item.subject.name}</a>,
      roster.length, marks.length, attendanceCount(totals), attendanceValue(totals),
    ] });
  }
  return <Card title={"Division " + allocation.division.label + " · Assigned subjects"}>
    <p className="text-sm text-muted">Counts describe each subject’s current roster. Released mark observations can include multiple sittings for one student. Attendance uses all released session observations.</p>
    <RecordTable caption="Assigned subject summary for the selected division" headings={["Subject", "Registrations", "Released marks", "Attended / expected", "Attendance"]} rows={rows} />
  </Card>;
}
