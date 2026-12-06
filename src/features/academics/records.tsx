"use client";

import { AcademicForm, CollectionView, Disclosure, Field, Select, formValues, muted, panel, value } from "./controls";
import type { AcademicAction, AcademicRole, AcademicRow } from "./model";
import { attendanceDescription, markDescription } from "./presentation";
import { Badge, ResponsiveTable } from "@/components/ui/primitives";

const observations = [["scored", "Scored"], ["absent", "Absent"], ["unavailable", "Marks unavailable"]] as const;

export const assessmentLabel = (row: AcademicRow) =>
  [row.title, row.assessment_type, row.assessed_on, "Maximum " + row.maximum_marks].join(" · ");

export function MarkFields({ row = {} }: { row?: AcademicRow }) {
  return <>
    <Select name="observation" label="Observation" options={observations} initial={value(row, "observation")} />
    <Field name="obtainedMarks" label="Marks obtained (scored observations)" initial={value(row, "obtained_marks")} required={false} maxLength={100} />
  </>;
}

export function AttendanceFields({ row = {} }: { row?: AcademicRow }) {
  return <div className="grid gap-3 sm:grid-cols-2">
    <Field name="attendedSessions" label="Attended sessions" type="number" initial={value(row, "attended_sessions")} />
    <Field name="totalSessions" label="Expected sessions" type="number" initial={value(row, "total_sessions")} />
  </div>;
}

export function attendanceValues(form: FormData) {
  return { attendedSessions: Number(form.get("attendedSessions")), totalSessions: Number(form.get("totalSessions")) };
}

function ResultFields({ row = {} }: { row?: AcademicRow }) {
  return <>
    <div className="grid gap-3 sm:grid-cols-2">
      <Field name="publishedOn" label="Official issue date" type="date" initial={value(row, "published_on")} />
      <Field name="resultCode" label="Official result status" initial={value(row, "result_code")} required={false} />
    </div>
    <div className="grid gap-3 sm:grid-cols-2">
      <Field name="cgpa" label="Official CGPA" initial={value(row, "cgpa")} required={false} maxLength={100} />
      <Field name="cgpaScaleMax" label="CGPA scale maximum" initial={value(row, "cgpa_scale_max")} required={false} maxLength={100} />
      <Field name="sgpa" label="Official SGPA" initial={value(row, "sgpa")} required={false} maxLength={100} />
      <Field name="sgpaScaleMax" label="SGPA scale maximum" initial={value(row, "sgpa_scale_max")} required={false} maxLength={100} />
    </div>
  </>;
}

const resultValues = (form: FormData) => formValues(form, "publishedOn", "resultCode", "cgpa", "cgpaScaleMax", "sgpa", "sgpaScaleMax");

const labels = { marks: "Marks", attendance: "Attendance", results: "Official results" } as const;
type RecordKind = keyof typeof labels;
const prefixes = { marks: "mark", attendance: "attendance", results: "result" } as const;

function RecordDescription({ kind, row }: { kind: RecordKind; row: AcademicRow }) {
  if (kind === "marks") return <>
    <h3 className="font-semibold">{row.code} · {row.title}</h3>
    <p className={muted}>{row.assessment_type} · {row.assessed_on} · Maximum {row.maximum_marks}</p>
    <p>{markDescription(row)}</p>
  </>;
  if (kind === "attendance") return <>
    <h3 className="font-semibold">{row.code} · {row.attended_on}</h3>
    <p>{attendanceDescription(row)}</p>
  </>;
  return <>
    <h3 className="font-semibold">Official result · {row.published_on}</h3>
    <p>{row.result_code ?? "Result status unavailable"}</p>
    {row.cgpa != null && <p>CGPA {row.cgpa} / {row.cgpa_scale_max}</p>}
    {row.sgpa != null && <p>SGPA {row.sgpa} / {row.sgpa_scale_max}</p>}
  </>;
}

function RecordActions({ role, kind, row, scope, onSaved }: {
  role: "teacher" | "administrator"; kind: RecordKind; row: AcademicRow; scope: string; onSaved: () => void;
}) {
  const record = { target: row.id, expectedRevision: row.revision };
  const prefix = prefixes[kind];
  const released = row.released_at != null;
  return <div className="grid gap-2">
    {(role === "administrator" || row.can_correct) && <Disclosure label="Correct record">
      <AcademicForm role={role} action={(prefix + "_correct") as AcademicAction} label="Save correction" onSaved={onSaved} reason
        toBody={(form) => ({
          ...record, ...(role === "teacher" ? { assignmentId: scope } : {}),
          ...(kind === "marks" ? formValues(form, "observation", "obtainedMarks")
            : kind === "attendance" ? attendanceValues(form) : resultValues(form)),
        })}>
        {released && <p className={muted}>The record will return to review before it appears again in the Student view.</p>}
        {kind === "marks" ? <MarkFields row={row} /> : kind === "attendance" ? <AttendanceFields row={row} /> : <ResultFields row={row} />}
      </AcademicForm>
    </Disclosure>}
    {role === "administrator" && !released && <Disclosure label="Verify and release">
      <AcademicForm role={role} action={(prefix + "_release") as AcademicAction} label="Release record" onSaved={onSaved}
        toBody={() => record} />
    </Disclosure>}
    {role === "administrator" && <Disclosure label="Void record">
      <AcademicForm role={role} action={(prefix + "_void") as AcademicAction} label="Confirm void" onSaved={onSaved} reason
        toBody={() => record} />
    </Disclosure>}
  </div>;
}

export function AcademicRecords({ role, kind, scope, revision, onSaved }: {
  role: AcademicRole; kind: RecordKind; scope: string; revision: number; onSaved: () => void;
}) {
  return <section className={panel}>
    <h2 className="text-lg font-semibold">{labels[kind]}</h2>
    {role === "administrator" && kind === "results" && <Disclosure label="Record official result">
      <AcademicForm role={role} action="result_create" label="Save result for review" onSaved={onSaved}
        toBody={(form) => ({ target: scope, ...resultValues(form) })}>
        <ResultFields />
      </AcademicForm>
    </Disclosure>}
    {role === "student" && kind === "attendance" && <CollectionView role={role} resource="attendance-totals" scope={scope}
      revision={revision} empty="No released attendance totals are available.">
      {(rows) => <ul className="space-y-1">{rows.map((row) =>
        <li key={value(row, "id")} className={muted}>{row.code} · {attendanceDescription(row)}</li>)}</ul>}
    </CollectionView>}
    <CollectionView key={scope + kind} role={role} resource={kind} scope={scope} revision={revision} empty="No records are available.">
      {(rows) => role === "teacher" ? <ResponsiveTable caption={labels[kind]} headings={["Record", "Student and status", "Actions"]}>
        {rows.map((row) => <tr key={value(row, "id")} role="row">
          <td role="cell" className="space-y-1"><RecordDescription kind={kind} row={row} /></td>
          <td role="cell" className="space-y-1">
            <p className="font-medium">{row.student_name}</p>
            <Badge tone={row.released_at ? "success" : "attention"}>{row.released_at ? "Released" : "Awaiting review"}</Badge>
          </td>
          <td role="cell">{row.can_correct && <RecordActions role={role} kind={kind} row={row} scope={scope} onSaved={onSaved} />}</td>
        </tr>)}
      </ResponsiveTable> : <ul className="space-y-3">{rows.map((row) => <li key={value(row, "id") || value(row, "assessment_id")}
        className="space-y-2 rounded-lg border border-line p-3">
        <RecordDescription kind={kind} row={row} />
        {row.student_name && <p className={muted}>{row.student_name}</p>}
        {role !== "student" && <>
          <Badge tone={row.voided_at ? "neutral" : row.released_at ? "success" : "attention"}>{row.voided_at ? "Voided" : row.released_at ? "Released" : "Awaiting review"}</Badge>
          {!row.voided_at && <RecordActions role={role} kind={kind} row={row} scope={scope} onSaved={onSaved} />}
        </>}
      </li>)}</ul>}
    </CollectionView>
  </section>;
}
