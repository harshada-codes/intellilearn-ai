import Link from "next/link";
import { notFound } from "next/navigation";
import { readOffset } from "@/features/auth/validation";
import { institutionPage, teacherAllocations } from "@/features/institution/server";
import { teacherViewHref } from "@/features/teacher-analytics/model";

const path = "/account/teacher/allocations";

export default async function Allocations({ searchParams }: { searchParams: Promise<{ offset?: string }> }) {
  const { client, identity } = await institutionPage("teacher");
  let offset;
  try { offset = readOffset((await searchParams).offset); } catch { notFound(); }
  const { items, nextOffset } = await teacherAllocations(client, identity, offset);
  return (
    <>
      <Link href="/account/teacher" prefetch={false} className="text-sm font-semibold text-link hover:underline">Teacher account</Link>
      <h1 className="text-3xl font-semibold tracking-tight">My allocations</h1>
      <Link href="/account/teacher/academics" prefetch={false} className="text-sm font-semibold text-link hover:underline">Manage academic records</Link>
      {items.length === 0 && <p className="rounded-xl border border-line bg-surface p-5 text-muted">You have no current allocations on this page.</p>}
      <ul className="grid gap-3 sm:grid-cols-2">
        {items.map(({ id, subject, branch, session, semester, division }) => (
          <li key={id} className="space-y-2 rounded-xl border border-line bg-surface p-5">
            <h2 className="break-words font-semibold">{subject.code} · {subject.name}</h2>
            <p className="text-sm text-muted">{branch.name} · {semester.yearLevel} · Semester {semester.number} · Division {division.label}</p>
            <p className="text-sm text-muted">{session.name} · {session.startsOn} to {session.endsOn}</p>
            <Link href={teacherViewHref("roster", { allocation: id })} prefetch={false} className="ui-link">
              Student roster
            </Link>
          </li>
        ))}
      </ul>
      {(offset > 0 || nextOffset !== null) && (
        <nav className="flex gap-4 text-sm font-semibold text-link" aria-label="Allocation pages">
          {offset > 0 && <Link href={path + "?offset=" + Math.max(0, offset - 25)} prefetch={false}>Previous</Link>}
          {nextOffset !== null && <Link href={path + "?offset=" + nextOffset} prefetch={false}>Next</Link>}
        </nav>
      )}
    </>
  );
}
