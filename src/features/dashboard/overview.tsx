import Link from "next/link";
import { ArrowRight, BookOpen, Building2, CalendarDays, ClipboardList, GraduationCap, ListChecks, Users, UserCheck } from "lucide-react";
import { Suspense, type ReactNode } from "react";
import { AttendanceComparison } from "@/components/ui/attendance-comparison";
import { ActionLink, Badge, Card, DataTable, EmptyState, Notice, PageHeading, ReadError, Skeleton } from "@/components/ui/primitives";
import { Metric, Metrics } from "@/components/ui/metrics";
import type { AcademicList, AcademicRow } from "@/features/academics/model";
import { academicPercentage, formatAcademicPercentage, markDescription } from "@/features/academics/presentation";
import { roleLabels, rolePaths } from "@/features/auth/paths";
import type { Identity } from "@/features/auth/server";
import { isUuid } from "@/features/auth/validation";
import { careerGuidancePath } from "@/features/career-guidance/model";
import { attendanceCounts } from "@/features/growth/model";
import { StudentGrowth, StudyProgress } from "@/features/growth/student";
import { journeyPath } from "@/features/journey/model";
import { sections } from "@/features/institution/model";
import { projectRecommendationsPath } from "@/features/project-recommendations/paths";
import { hackathonPath } from "@/features/hackathons/model";
import { internshipPath } from "@/features/internships/model";
import { placementManagePath, placementPath } from "@/features/placements/model";
import { companyManagePath, companyPath } from "@/features/companies/paths";
import { teacherViewHref, teacherViews } from "@/features/teacher-analytics/model";
import { academicAllocation } from "@/features/teacher-analytics/server";
import { skillGapPath } from "@/features/skill-gap/model";
import { academicProfile, academicRows, administratorSummary, readSection, type Read } from "./data";
import { ownDisplayName } from "./identity";

const studentPath = rolePaths.student + "/academics";
const teacherPath = rolePaths.teacher + "/academics";
const accountsPath = rolePaths.administrator + "/accounts";
const institutionPath = rolePaths.administrator + "/institution";
const adminAcademicsPath = rolePaths.administrator + "/students";
const previewLimit = 6;

function rowText(row: AcademicRow, field: string) {
  return String(row[field] ?? "");
}

function SectionContent<T>({ result, retry, children }: { result: Read<T>; retry: string; children: (data: T) => ReactNode }) {
  if (result.ok) return children(result.data);
  return <ReadError message="This section could not be loaded." retry={<a href={retry} className="ui-button">Try again</a>} />;
}

function Preview({ list, href, action }: { list: AcademicList; href: string; action: string }) {
  if (list.items.length <= previewLimit && list.nextOffset === null) return null;
  return <p className="text-sm text-muted">Showing up to {previewLimit} records. <Link className="ui-link" href={href} prefetch={false}>{action}</Link></p>;
}

function Placement({ row }: { row: AcademicRow }) {
  return <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-1">
    <div>
      <p className="font-semibold">{rowText(row, "branch")} · Semester {rowText(row, "semester")} · Division {rowText(row, "label")}</p>
      <p className="text-sm text-muted">{rowText(row, "session")}</p>
    </div>
    <Badge tone={row.status === "current" ? "success" : "neutral"}>
      {row.status === "current" ? "Current" : row.status === "scheduled" ? "Scheduled" : "Ended"}
    </Badge>
  </div>;
}

function Grade({ result, field }: { result?: AcademicRow; field: "cgpa" | "sgpa" }) {
  return result?.[field] != null ? <>{rowText(result, field)} <span className="text-sm font-medium text-muted">/ {rowText(result, field + "_scale_max")}</span></> : <Unavailable />;
}

function Unavailable({ children = "Unavailable" }: { children?: ReactNode }) {
  return <span className="text-sm font-medium text-muted">{children}</span>;
}

function pageCount(result: Read<AcademicList>) {
  if (!result.ok) return <Unavailable />;
  return result.data.items.length + (result.data.nextOffset === null ? "" : "+");
}

function StudentProfile({ profile }: { profile: AcademicRow }) {
  if (profile.revision === null) return <EmptyState>Your academic profile is awaiting verification.</EmptyState>;
  return <dl className="space-y-3 text-sm">
    {(["skills", "interests", "career_goals"] as const).map((key) => {
      const value = profile[key];
      const label = key === "career_goals" ? "Career goals" : key === "skills" ? "Skills" : "Interests";
      return <div key={key}><dt className="font-semibold">{label}</dt>
        <dd className="mt-0.5 break-words text-muted">{Array.isArray(value) ? value.join(", ") || "None entered" : value || "None entered"}</dd></div>;
    })}
  </dl>;
}

export async function StudentOverview({ identity }: { identity: Identity }) {
  const retry = rolePaths.student;
  const [profile, enrollments] = await Promise.all([
    readSection(academicProfile(identity)),
    readSection(academicRows(identity, "student", "enrollments")),
  ]);

  const current = enrollments.ok ? enrollments.data.items.find((row) => row.status === "current") : undefined;

  return <>
    <Card title="Current enrollment" className="border-s-[3px] border-s-primary">
      <SectionContent result={enrollments} retry={retry}>{() => current ?
        <Placement row={current} /> : <EmptyState>No current enrollment. Confirmed prior or scheduled placements appear in Academic history.</EmptyState>}
      </SectionContent>
    </Card>
    {current && <StudentEnrollment identity={identity} scope={rowText(current, "id")} />}
    <Card title="Student Journey Memory">
      <ActionLink href={journeyPath}>View your journey timeline</ActionLink>
    </Card>
    <div id="growth-tracker" className="scroll-mt-20">
      <Suspense fallback={<Skeleton label="Loading academic history…" />}>
        <StudentGrowth identity={identity} enrollments={enrollments} />
      </Suspense>
    </div>
    <Suspense fallback={<Skeleton label="Loading study progress…" />}>
      <StudyProgress identity={identity} />
    </Suspense>
    <div className="grid items-start gap-4 md:grid-cols-2">
      <Card title="Weak areas">
        <ActionLink href="/account/student/weak-areas">Review observed performance</ActionLink>
      </Card>
      <Card title="Personalized Learning">
        <ActionLink href="/account/student/personalized-learning">Plan your revision</ActionLink>
      </Card>
      <Card title="Performance prediction">
        <ActionLink href="/account/student/predictions">Check forecast availability</ActionLink>
      </Card>
      <Card title="Skill Gap Analysis">
        <ActionLink href={skillGapPath}>Compare skills with career roles</ActionLink>
      </Card>
      <Card title="Career Guidance">
        <ActionLink href={careerGuidancePath}>Explore career paths and learning roadmaps</ActionLink>
      </Card>
      <Card title="Project Recommendations">
        <ActionLink href={projectRecommendationsPath}>Find projects and track milestones</ActionLink>
      </Card>
      <Card title="Hackathon Recommendations">
        <ActionLink href={hackathonPath}>Explore and bookmark hackathons</ActionLink>
      </Card>
      <Card title="Internship Guidance">
        <ActionLink href={internshipPath}>Find internships and plan your preparation</ActionLink>
      </Card>
      <Card title="Placement Recommendations">
        <ActionLink href={placementPath}>Explore graduate jobs and campus placements</ActionLink>
      </Card>
      <Card title="Company Knowledge Base">
        <ActionLink href={companyPath}>Explore companies and interview preparation</ActionLink>
      </Card>
    </div>
    <Card title="Self-reported information">
      <SectionContent result={profile} retry={retry}>{(data) => <StudentProfile profile={data} />}</SectionContent>
      <Link href={studentPath} prefetch={false} className="ui-link text-sm">Open academic profile</Link>
    </Card>
  </>;
}

async function StudentEnrollment({ identity, scope }: { identity: Identity; scope: string }) {
  const retry = rolePaths.student;
  const [results, subjects, marks, attendance] = await Promise.all([
    readSection(academicRows(identity, "student", "results", scope)),
    readSection(academicRows(identity, "student", "registrations", scope)),
    readSection(academicRows(identity, "student", "marks", scope)),
    readSection(academicRows(identity, "student", "attendance-totals", scope)),
  ]);
  const official = results.ok ? results.data.items[0] : undefined;
  const totals = attendance.ok && attendance.data.nextOffset === null
    ? attendanceCounts(attendance.data.items)
    : undefined;
  const percentage = totals ? academicPercentage(totals.attended, totals.expected) : null;
  return <>
    <Metrics title="Academic summary">
      <Metric icon={GraduationCap} label="Official CGPA" value={<Grade result={official} field="cgpa" />} />
      <Metric icon={GraduationCap} label="Official SGPA" value={<Grade result={official} field="sgpa" />} />
      <Metric icon={BookOpen} label="Registered subjects" value={pageCount(subjects)} />
      <Metric icon={CalendarDays} label="Released attendance"
        value={percentage === null ? <Unavailable /> : formatAcademicPercentage(percentage)}
        detail={totals && totals.expected > 0 ? totals.attended + " / " + totals.expected + " released sessions"
          : totals && attendance.ok && attendance.data.items.length ? "No sessions expected"
          : attendance.ok && attendance.data.nextOffset !== null ? "View subject-wise totals" : undefined} />
    </Metrics>
    <SectionContent result={results} retry={retry}>{() => official &&
      <p className="text-sm text-muted">Official results issued {rowText(official, "published_on")}{official.result_code ? " · " + rowText(official, "result_code") : ""}</p>}
    </SectionContent>
    <div className="grid items-start gap-4 md:grid-cols-2">
    <Card title="Registered subjects" className="md:col-span-2">
      <SectionContent result={subjects} retry={retry}>{(list) => list.items.length ? <>
        <ul className="grid gap-x-5 gap-y-1 text-sm sm:grid-cols-2 xl:grid-cols-3">
          {list.items.slice(0, previewLimit).map((row) => <li key={rowText(row, "id")} className="flex flex-wrap gap-x-2 border-b border-line py-2">
            <span className="font-semibold">{rowText(row, "code")}</span><span className="break-words text-muted">{rowText(row, "name")}</span>
          </li>)}
        </ul>
        <Preview list={list} href={studentPath} action="View registered subjects" />
      </> : <EmptyState>No subject registrations are available for this enrollment.</EmptyState>}</SectionContent>
    </Card>
    <Card title="Released marks">
      <SectionContent result={marks} retry={retry}>{(list) => list.items.length ? <>
        <DataTable caption="Recent assessments and released observations" headings={["Recent assessments", "Marks or status"]}>
          {list.items.slice(0, previewLimit).map((row) => <tr key={rowText(row, "assessment_id")}>
            <th scope="row" className="font-medium">{rowText(row, "code")} · {rowText(row, "title")}
              <span className="block text-xs font-normal text-muted">{rowText(row, "assessed_on")}</span></th>
            <td className="tabular-nums">{markDescription(row)}</td>
          </tr>)}
        </DataTable>
        <Preview list={list} href={studentPath} action="View all assessment records" />
      </> : <EmptyState>No assessment records are available for this enrollment.</EmptyState>}</SectionContent>
    </Card>
    <Card title="Released attendance">
      <SectionContent result={attendance} retry={retry}>{(list) => list.items.length ? <>
        <p className="text-sm text-muted">Totals use released attendance for this enrollment.</p>
        <AttendanceComparison records={list.items.slice(0, previewLimit).map((row) => ({
          id: rowText(row, "id"), code: rowText(row, "code"),
          attended: Number(row.attended_sessions), expected: Number(row.total_sessions),
        }))} />
        <Preview list={list} href={studentPath} action="View attendance details" />
      </> : <EmptyState>No released attendance records are available for this enrollment.</EmptyState>}</SectionContent>
    </Card>
    </div>
  </>;
}

export async function TeacherOverview({ identity, selectedId }: { identity: Identity; selectedId?: string }) {
  const retry = rolePaths.teacher;
  const allocations = await readSection(academicRows(identity, "teacher", "allocations"));
  const selection = isUuid(selectedId) ? await readSection(academicAllocation(identity, selectedId)) : undefined;
  const selected = selection?.ok ? selection.data : undefined;
  const scope = selected ? rowText(selected, "id") : undefined;
  const [roster, marks, attendance] = await Promise.all([
    scope ? readSection(academicRows(identity, "teacher", "roster", scope)) : undefined,
    scope ? readSection(academicRows(identity, "teacher", "marks", scope)) : undefined,
    scope ? readSection(academicRows(identity, "teacher", "attendance", scope)) : undefined,
  ]);
  const subjectCount = allocations.ok && allocations.data.nextOffset === null
    ? new Set(allocations.data.items.map((row) => JSON.stringify([row.branch, row.semester, row.code?.toString().toLowerCase()]))).size
    : undefined;
  const reviewCount = marks?.ok && attendance?.ok && marks.data.nextOffset === null && attendance.data.nextOffset === null
    ? [...marks.data.items, ...attendance.data.items].filter((row) => row.can_correct === true && row.released_at == null).length
    : undefined;
  const recordsHref = selected ? teacherPath + "?allocation=" + rowText(selected, "id") : teacherPath;
  return <>
    <Metrics title="Teaching summary">
      <Metric icon={ClipboardList} label="Current allocations" value={pageCount(allocations)} />
      <Metric icon={BookOpen} label="Assigned subjects" value={subjectCount ?? <Unavailable />} />
      <Metric icon={Users} label="Registered students" value={roster ? pageCount(roster) : <Unavailable>Choose allocation</Unavailable>}
        detail={selected && "Selected allocation"} />
      <Metric icon={ListChecks} label="My records awaiting review" value={reviewCount ?? <Unavailable>{selected ? "See records" : "Choose allocation"}</Unavailable>}
        detail={selected && "Selected allocation"} />
    </Metrics>
    <Card title="Current allocations">
      <SectionContent result={allocations} retry={retry}>{(list) => list.items.length ? <>
        <ul className="divide-y divide-line">{list.items.slice(0, previewLimit).map((row) => {
          const id = rowText(row, "id");
          return <li key={id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="break-words font-semibold">{rowText(row, "code")} · {rowText(row, "name")}</p>
              <p className="text-sm text-muted">{rowText(row, "session")} · {rowText(row, "branch")} · Semester {rowText(row, "semester")} · Division {rowText(row, "label")}</p>
            </div>
            <ActionLink href={retry + "?allocation=" + id + "#roster"} aria-current={selected?.id === id ? "true" : undefined}
              aria-label={"View roster for " + rowText(row, "code") + ", division " + rowText(row, "label")}>View roster</ActionLink>
          </li>;
        })}</ul>
        <Preview list={list} href={retry + "/allocations"} action="View all allocations" />
      </> : <EmptyState>You have no current teaching allocations.</EmptyState>}</SectionContent>
    </Card>
    <div className="grid gap-4 md:grid-cols-2">
      <div id="roster">
        <Card title="Registered roster">
          {selectedId !== undefined && !selected && allocations.ok && <Notice tone="attention">The requested allocation is unavailable.</Notice>}
          {selected && roster ? <>
            <p className="text-sm font-medium">{rowText(selected, "code")} · {rowText(selected, "name")} · Division {rowText(selected, "label")}</p>
            <nav aria-label="Allocation insights" className="flex flex-wrap gap-2">
              {(["roster", "analytics", "weak-areas"] as const).map((view) =>
                <ActionLink key={view} href={teacherViewHref(view, { allocation: selected.id })}>
                  {teacherViews[view]}
                </ActionLink>)}
            </nav>
            <SectionContent result={roster} retry={retry + "?allocation=" + rowText(selected, "id") + "#roster"}>{(list) => list.items.length ? <>
              <DataTable caption="Registered students in the selected allocation" headings={["Student", "Roll number"]}>
                {list.items.slice(0, previewLimit).map((row) => <tr key={rowText(row, "id")}>
                  <th scope="row" className="font-medium">{rowText(row, "full_name")}</th>
                  <td>{row.roll_number ?? "Unavailable"}</td>
                </tr>)}
              </DataTable>
              <Preview list={list} href={recordsHref} action="View full roster" />
            </> : <EmptyState>No current registrations for this allocation.</EmptyState>}</SectionContent>
          </> : <EmptyState>Select a current allocation to view its registered students.</EmptyState>}
        </Card>
      </div>
      <Card title="Academic records">
        <p className="text-sm text-muted">Enter marks and attendance for review or correct your eligible records for a current allocation.</p>
        <ActionLink href={recordsHref} variant="primary">Open academic records <ArrowRight aria-hidden="true" size={16} /></ActionLink>
      </Card>
    </div>
  </>;
}

function Count({ result }: { result: Read<number> }) {
  return result.ok ? <span className="font-semibold tabular-nums">{result.data}</span> : <span className="text-sm font-medium text-danger">Unavailable</span>;
}

export async function AdministratorOverview({ identity }: { identity: Identity }) {
  const summary = await administratorSummary(identity);
  const issue = Object.values(summary).some((section) => !section.ok);
  const drafts = summary.marks.ok && summary.attendance.ok && summary.results.ok
    ? summary.marks.data + summary.attendance.data + summary.results.data
    : undefined;
  return <>
    <Metrics title="Operations summary">
      <Metric icon={Users} label="Total accounts" value={<Count result={summary.total} />} />
      <Metric icon={GraduationCap} label="Active Students" value={<Count result={summary.students} />} />
      <Metric icon={BookOpen} label="Active Teachers" value={<Count result={summary.teachers} />} />
      <Metric icon={UserCheck} label="Pending approvals" value={summary.approvals.ok && summary.approvals.data !== null ? summary.approvals.data : <Unavailable>See accounts</Unavailable>}
        detail={<Link href={accountsPath} prefetch={false} className="ui-link">Review accounts</Link>} />
      <Metric icon={ListChecks} label="Records awaiting review" value={drafts ?? <Unavailable />} />
    </Metrics>
    <div className="grid items-start gap-4 md:grid-cols-2">
      <Card title="Current academic session">
        <CalendarDays aria-hidden="true" size={20} strokeWidth={1.75} className="text-link" />
        {summary.session.ok ? summary.session.data ?
          <div><p className="break-words font-semibold">{summary.session.data.name}</p>
            <p className="text-sm text-muted">{summary.session.data.startsOn} to {summary.session.data.endsOn}</p></div>
          : <p className="text-sm text-muted">No current academic session.</p> : <p className="text-sm text-danger">Unavailable</p>}
        <Link href={institutionPath + "/sessions"} prefetch={false} className="ui-link text-sm">View academic sessions</Link>
      </Card>
      <Card title="Draft records">
        <dl className="space-y-2 text-sm">{([["Marks", summary.marks], ["Attendance", summary.attendance], ["Official results", summary.results]] as const)
          .map(([label, result]) => <div key={label} className="flex flex-wrap justify-between gap-x-3 border-b border-line pb-1.5">
            <dt className="text-muted">{label}</dt><dd><Count result={result} /></dd>
          </div>)}</dl>
        <Link href={adminAcademicsPath} prefetch={false} className="ui-link text-sm">Open record review</Link>
      </Card>
    </div>
    {issue && <ReadError message="Some summaries could not be loaded." retry={<a href={rolePaths.administrator} className="ui-button">Try again</a>} />}
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Card title="Institutional management">
        <Building2 aria-hidden="true" size={20} strokeWidth={1.75} className="text-link" />
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {sections.map(({ id, title }) => <li key={id}><ActionLink href={institutionPath + "/" + id} className="w-full justify-start">{title}</ActionLink></li>)}
        </ul>
        <Link href={institutionPath} prefetch={false} className="ui-link text-sm">Manage institution</Link>
      </Card>
      <Card title="Student academic management">
        <ClipboardList aria-hidden="true" size={20} strokeWidth={1.75} className="text-link" />
        <p className="text-sm text-muted">Manage verified enrollments and assessments, publish academic records, and record official results.</p>
        <ActionLink href={adminAcademicsPath}>Manage student academics</ActionLink>
        <p className="text-sm text-muted">Use account management to approve applicants and provision staff.</p>
        <Link href={accountsPath + "#provision-staff"} prefetch={false} className="ui-link text-sm">Provision staff</Link>
      </Card>
    </div>
  </>;
}

export async function CareerRoleOverview({ role, identity }: { role: "placement_officer" | "recruiter"; identity: Identity }) {
  const name = await ownDisplayName(identity.user);
  const placement = role === "placement_officer";
  return <div className="grid gap-4 md:grid-cols-2">
    <Card title="My account">
      <dl className="grid gap-3 text-sm">
        <div><dt className="text-muted">Account name</dt><dd className="font-medium">{name}</dd></div>
        <div><dt className="text-muted">Assigned role</dt><dd className="font-medium">{roleLabels[role]}</dd></div>
        <div><dt className="mb-1 text-muted">Account status</dt><dd><Badge tone="success">Active</Badge></dd></div>
      </dl>
    </Card>
    <Card title={placement ? "Placement workspace" : "Recruitment workspace"}>
      <ActionLink href={placementManagePath(role)}>{placement ? "Review and publish placements" : "Submit and track placements"}</ActionLink>
      {placement && <ActionLink href={companyManagePath("placement_officer")}>Manage company profiles</ActionLink>}
    </Card>
  </div>;
}

export function OverviewHeading({ role }: { role: keyof typeof roleLabels }) {
  const links = {
    student: <ActionLink href={studentPath} variant="primary">Academic profile</ActionLink>,
    teacher: <ActionLink href={teacherPath} variant="primary">Open academic records</ActionLink>,
    administrator: <ActionLink href={accountsPath} variant="primary">Manage accounts</ActionLink>,
    placement_officer: undefined,
    recruiter: undefined,
  };
  const descriptions = {
    student: "Your enrollment, verified academic records and progress.",
    teacher: "Current teaching allocations and records to review.",
    administrator: "Account activity, institutional settings and academic review.",
    placement_officer: "Your account and placement workspace access.",
    recruiter: "Your account and recruitment workspace access.",
  };
  return <PageHeading title={roleLabels[role] + " overview"} description={descriptions[role]} action={links[role]} />;
}
