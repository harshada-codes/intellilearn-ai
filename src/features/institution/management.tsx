"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { RecordPicker, SelectField, buttonStyle, fieldStyle, primaryStyle, type Option } from "./controls";
import { sections, type AdminItem, type AdminAllocation, type Branch, type Division, type List, type ListQuery, type Section, type Semester, type SessionRecord, type Subject } from "./model";

type MutableSection = "sessions" | "divisions" | "subjects" | "assignments";
type MutableRecord = SessionRecord | Division | Subject | AdminAllocation;
type Operation = "create" | "edit" | "archive" | "activate" | "deactivate";
type Editor = { section: MutableSection; action: Operation; record?: MutableRecord };

const base = "/account/administrator/institution";
const api = "/api/institution/admin/";
const sectionSingular = { sessions: "academic session", divisions: "division", subjects: "subject", assignments: "allocation" };

const statuses: Partial<Record<Section, Option[]>> = {
  sessions: [{ id: "current", label: "Current" }, { id: "upcoming", label: "Upcoming" }, { id: "ended", label: "Ended" }],
  subjects: [{ id: "available", label: "Available" }, { id: "archived", label: "Archived" }],
  assignments: [{ id: "active", label: "Active" }, { id: "inactive", label: "Inactive" }],
};

function options(branches: Branch[], semesters: Semester[]) {
  return {
    branchChoices: branches.map(({ id, code }) => ({ id, label: code })),
    semesterChoices: semesters.map(({ id, number, yearLevel }) => ({ id, label: "Semester " + number + " · " + yearLevel })),
  };
}

function title(record: AdminItem) {
  if ("teacher" in record) return record.teacher.fullName + " · " + record.subject.code;
  if ("label" in record) return "Division " + record.label;
  if ("yearLevel" in record) return "Semester " + record.number;
  if ("code" in record) return record.code + " · " + record.name;
  return "name" in record ? record.name : record.fullName;
}

function description(record: AdminItem) {
  if ("teacher" in record) return record.subject.name + " · " + record.session.name + " · " +
    record.branch.code + " · Semester " + record.semester.number + " · Division " + record.division.label;
  if ("label" in record) return record.session.name + " · " + record.branch.code + " · Semester " + record.semester.number;
  if ("archivedAt" in record) return record.branch.code + " · Semester " + record.semester.number;
  if ("startsOn" in record) return record.startsOn + " to " + record.endsOn;
  return "yearLevel" in record ? record.yearLevel : "";
}

function statusText(record: AdminItem) {
  if ("teacher" in record) return record.session.status === "ended" ? "Ended session" : record.active ? "Active" : "Inactive";
  if ("archivedAt" in record) return record.archivedAt ? "Archived" : "Available";
  if ("status" in record) return record.status;
  return "";
}

function listHref(section: Section, query: ListQuery, offset: number) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (key !== "offset" && value) params.set(key, String(value));
  }
  if (offset) params.set("offset", String(offset));
  return base + "/" + section + (params.size ? "?" + params : "");
}

export function Management({
  section, results, query, branches, semesters,
}: {
  section: Section;
  results: List<AdminItem>;
  query: ListQuery;
  branches: Branch[];
  semesters: Semester[];
}) {
  const router = useRouter();
  const [editor, setEditor] = useState<Editor>();
  const [notice, setNotice] = useState("");
  const { branchChoices, semesterChoices } = options(branches, semesters);
  const current = sections.find((item) => item.id === section)!;
  const statusOptions = statuses[section];
  const hasScope = section === "divisions" || section === "subjects" || section === "assignments";
  const canCreate = section !== "branches" && section !== "semesters";

  function filter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = new URLSearchParams();
    for (const [key, value] of new FormData(event.currentTarget)) {
      if (typeof value === "string" && value.trim()) params.set(key, value.trim());
    }
    router.push(base + "/" + section + (params.size ? "?" + params : ""));
  }

  return (
    <>
      <Link href="/account/administrator" prefetch={false} className="text-sm font-semibold text-indigo-800 hover:underline">Manage accounts</Link>
      <h1 className="text-3xl font-semibold tracking-tight">Institutional management</h1>
      <nav aria-label="Institutional sections" className="flex flex-wrap gap-2">
        {sections.map(({ id, title }) => (
          <Link key={id} href={base + "/" + id} prefetch={false} aria-current={id === section ? "page" : undefined}
            className={id === section ? primaryStyle : buttonStyle}>{title}</Link>
        ))}
      </nav>
      <section aria-labelledby="section-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="section-heading" className="text-xl font-semibold">{current.title}</h2>
          {canCreate && <button type="button" className={primaryStyle}
            onClick={() => { setNotice(""); setEditor({ section, action: "create" }); }}>Add {sectionSingular[section]}</button>}
        </div>
        {notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</p>}
        <form aria-label="Filter records" action={base + "/" + section} onSubmit={filter}
          className="grid items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-3">
          <label className="space-y-1 text-sm font-medium">
            <span>{current.search}</span>
            <input className={fieldStyle} name="q" type="search" maxLength={100} defaultValue={query.q} />
          </label>
          {hasScope && <SelectField label="Branch" name="branchId" initial={query.branchId} choices={branchChoices} />}
          {hasScope && <SelectField label="Semester" name="semesterId" initial={query.semesterId} choices={semesterChoices} />}
          {(section === "divisions" || section === "assignments") && (
            <RecordPicker resource="sessions" label="Academic session" searchLabel="Find sessions" name="academicYearId"
              initial={query.academicYearId ? { id: query.academicYearId, label: "Selected session" } : undefined} allowEnded />
          )}
          {statusOptions && <SelectField name="status" label="Status" choices={statusOptions} initial={query.status} />}
          <div className="flex flex-wrap gap-3 self-end">
            <button className={buttonStyle} type="submit">Apply filters</button>
            <Link className="self-center text-sm font-semibold text-indigo-800 hover:underline" href={base + "/" + section} prefetch={false}>Clear filters</Link>
          </div>
        </form>
        {results.items.length === 0 && (
          <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-700">
            {Object.entries(query).some(([key, value]) => key !== "offset" && value) ? "No records match these filters." : "No records are available."}
          </p>
        )}
        <ul className="grid gap-3">
          {results.items.map((record) => (
            <li key={record.id} className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4">
              <div className="min-w-0 space-y-1 break-words text-sm">
                <p className="font-semibold">{title(record)}</p>
                {description(record) && <p className="text-slate-700">{description(record)}</p>}
                {statusText(record) && <p className="capitalize text-slate-600">{statusText(record)}</p>}
                {"sourceReference" in record && record.sourceReference && <p className="text-slate-600">Source · {record.sourceReference}</p>}
              </div>
              <div className="flex flex-wrap gap-2">
                {canCreate && "canCorrect" in record && record.canCorrect &&
                  <button type="button" className={buttonStyle} onClick={() => setEditor({ section, action: "edit", record })}>Correct {sectionSingular[section]}</button>}
                {"archivedAt" in record && !record.archivedAt &&
                  <button type="button" className={buttonStyle} onClick={() => setEditor({ section: "subjects", action: "archive", record })}>Archive subject</button>}
                {"active" in record && record.session.status !== "ended" && (record.active || record.canActivate) && (
                  <button type="button" className={buttonStyle}
                    onClick={() => setEditor({ section: "assignments", action: record.active ? "deactivate" : "activate", record })}>
                    {record.active ? "Deactivate allocation" : "Activate allocation"}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
        {(query.offset > 0 || results.nextOffset !== null) && (
          <nav className="flex gap-3" aria-label="Record pages">
            {query.offset > 0 && <Link className={buttonStyle} href={listHref(section, query, Math.max(0, query.offset - 25))} prefetch={false}>Previous</Link>}
            {results.nextOffset !== null && <Link className={buttonStyle} href={listHref(section, query, results.nextOffset)} prefetch={false}>Next</Link>}
          </nav>
        )}
      </section>
      {editor && <EditDialog editor={editor} branches={branches} semesters={semesters} close={() => setEditor(undefined)}
        onSaved={() => { setEditor(undefined); setNotice("Institutional record saved."); router.refresh(); }} />}
    </>
  );
}

function EditDialog({
  editor, branches, semesters, close, onSaved,
}: {
  editor: Editor;
  branches: Branch[];
  semesters: Semester[];
  close: () => void;
  onSaved: () => void;
}) {
  const { section, action, record } = editor;
  const modal = useRef<HTMLDialogElement>(null);
  const attempt = useRef<{ form: string; id: string }>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [branchId, chooseBranch] = useState("");
  const [semesterId, chooseSemester] = useState("");
  const [academicYearId, chooseSession] = useState("");
  const { branchChoices, semesterChoices } = options(branches, semesters);
  const transition = action === "archive" || action === "activate" || action === "deactivate";
  const source = action !== "archive" && action !== "deactivate";
  const label = { create: "Add", edit: "Correct", archive: "Archive", activate: "Activate", deactivate: "Deactivate" }[action] + " " + sectionSingular[section];
  const scope = new URLSearchParams({ branchId, semesterId });
  const allocationScopeReady = branchId && semesterId && academicYearId;

  useEffect(() => { modal.current?.showModal(); }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError("");
    const values: Record<string, unknown> = Object.fromEntries(new FormData(event.currentTarget));
    if (source) values.verified = values.verified === "on";
    if (transition) values.confirmed = true;
    if (record) values.expectedUpdatedAt = record.updatedAt;
    const form = JSON.stringify(values);
    if (attempt.current?.form !== form) attempt.current = { form, id: crypto.randomUUID() };
    const path = api + section + (record ? "/" + record.id : "") + (transition ? "/" + action : "");
    try {
      const response = await fetch(path, {
        method: action === "edit" ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...values, requestId: attempt.current.id }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error?.message ?? "The change could not be saved.");
      onSaved();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The change could not be saved. Try again.");
    } finally {
      setSaving(false);
    }
  }

  const existingSession = record && "label" in record ? { id: record.session.id, label: record.session.name } : undefined;
  const existingBranch = record && "branch" in record ? record.branch.id : undefined;
  const existingSemester = record && "semester" in record ? record.semester.id : undefined;
  return (
    <dialog ref={modal} aria-labelledby="institution-dialog-title"
      className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-xl overflow-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-xl backdrop:bg-slate-950/50 sm:p-7"
      onClose={close} onCancel={(event) => { if (saving) event.preventDefault(); }}>
      <form onSubmit={submit} aria-busy={saving} className="space-y-4">
        <h3 id="institution-dialog-title" className="text-xl font-semibold">{label}</h3>
        {record && <p className="break-words text-sm text-slate-700">{title(record)} {description(record) && "· " + description(record)}</p>}
        <fieldset disabled={saving} className="space-y-4">
          {!transition && section === "sessions" && (
            <>
              <TextInput name="name" label="Session name" initial={record && "startsOn" in record ? record.name : undefined} />
              <div className="grid gap-3 sm:grid-cols-2">
                <TextInput name="startsOn" label="Start date" type="date" initial={record && "startsOn" in record ? record.startsOn : undefined} />
                <TextInput name="endsOn" label="End date" type="date" initial={record && "endsOn" in record ? record.endsOn : undefined} />
              </div>
            </>
          )}
          {!transition && section !== "sessions" && (
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField label="Branch" choices={branchChoices} name={section === "assignments" ? undefined : "branchId"}
                initial={existingBranch} required onSelect={chooseBranch} />
              <SelectField label="Semester" choices={semesterChoices} name={section === "assignments" ? undefined : "semesterId"}
                initial={existingSemester} required onSelect={chooseSemester} />
            </div>
          )}
          {!transition && (section === "divisions" || section === "assignments") && (
            <RecordPicker resource="sessions" label="Academic session" searchLabel="Find sessions"
              name={section === "divisions" ? "academicYearId" : undefined} initial={existingSession} onSelect={chooseSession} required />
          )}
          {!transition && section === "divisions" && (
            <SelectField label="Division label" name="label" choices={[{ id: "A", label: "A" }, { id: "B", label: "B" }]}
              initial={record && "label" in record ? record.label : undefined} required />
          )}
          {!transition && section === "subjects" && (
            <>
              <TextInput name="code" label="Subject code" initial={record && "code" in record ? record.code : undefined} />
              <TextInput name="name" label="Subject name" initial={record && "code" in record ? record.name : undefined} />
            </>
          )}
          {!transition && section === "assignments" && (
            <>
              <RecordPicker resource="teacher-options" label="Teacher" searchLabel="Find Teachers" name="teacherId" required />
              {allocationScopeReady && (
                <div key={scope.toString() + academicYearId} className="grid gap-4 sm:grid-cols-2">
                  <RecordPicker resource="divisions" label="Division" searchLabel="Find division labels" name="divisionId"
                    scope={scope.toString() + "&academicYearId=" + academicYearId} required />
                  <RecordPicker resource="subjects" label="Subject" searchLabel="Find subject codes" name="subjectId"
                    scope={scope.toString() + "&status=available"} required />
                </div>
              )}
            </>
          )}
          {source && (
            <>
              <TextInput name="sourceReference" label="Institutional source reference" initial={record?.sourceReference ?? undefined} />
              <p className="text-xs text-slate-600">Enter a short reference to the authorized record, calendar, syllabus or timetable. Leave out personal and confidential details.</p>
              <label className="flex gap-2 text-sm font-medium">
                <input type="checkbox" name="verified" required className="mt-1 accent-indigo-700" />
                <span>I verified these details against the authorized institutional source.</span>
              </label>
            </>
          )}
        </fieldset>
        {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-900">{error}</p>}
        <div className="flex flex-wrap justify-end gap-3">
          <button className={buttonStyle} type="button" disabled={saving} onClick={() => modal.current?.close()}>Cancel</button>
          <button className={primaryStyle} type="submit" disabled={saving || (section === "assignments" && action === "create" && !allocationScopeReady)}>
            {saving ? "Saving…" : transition ? "Confirm " + action : "Save " + sectionSingular[section]}
          </button>
        </div>
      </form>
    </dialog>
  );
}

function TextInput({ name, label, initial, type = "text" }: { name: string; label: string; initial?: string; type?: "text" | "date" }) {
  return (
    <label className="block space-y-1 text-sm font-medium">
      <span>{label}</span>
      <input className={fieldStyle} name={name} type={type} defaultValue={initial} maxLength={type === "text" ? 200 : undefined} required />
    </label>
  );
}
