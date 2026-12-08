"use client";

import { useState } from "react";
import { AcademicForm, AcademicPicker, CollectionView, Disclosure, Field, Select, formValues, muted, panel, placementLabel, value } from "./controls";
import type { AcademicRow } from "./model";
import { AcademicRecords } from "./records";
import { ProgressionPanel } from "@/features/progression/view";

const rosterLabel = (row: AcademicRow) => row.full_name + " · " + row.enrollment_number;
const subjectLabel = (row: AcademicRow) => row.code + " · " + row.name;
const endReasons = [["completed", "Completed"], ["transfer", "Transfer"], ["withdrawal", "Withdrawal"]] as const;

export function PlacementPicker({ revision, name = "divisionId", onSelect, includeEnded = false }: {
  revision: number; name?: string | null; onSelect?: (row?: AcademicRow) => void; includeEnded?: boolean;
}) {
  return <AcademicPicker role="administrator" resource="divisions" revision={revision} label="Verified division"
    name={name ?? undefined} describe={placementLabel} search onSelect={onSelect}
    allowed={(row) => includeEnded || row.can_place === true} />;
}

function PlacementFields({ row = {} }: { row?: AcademicRow }) {
  return <div className="grid gap-3 sm:grid-cols-3">
    <Field name="startsOn" label="First day" type="date" initial={value(row, "starts_on")} />
    <Field name="endsBefore" label="End date (exclusive)" type="date" initial={value(row, "ends_before")} />
    <Field name="rollNumber" label="Division roll number" initial={value(row, "roll_number")} required={false} />
  </div>;
}

function PlacementChange({ row, mode, revision, onSaved }: {
  row: AcademicRow; mode: "close" | "void"; revision: number; onSaved: () => void;
}) {
  const [replace, setReplace] = useState(false);
  const close = mode === "close";
  return <AcademicForm role="administrator" action={close ? "enrollment_close" : "enrollment_void"}
    onSaved={onSaved} label={close ? "Confirm placement change" : "Confirm void"} reason
    toBody={(form) => ({
      target: row.id, expectedRevision: row.revision,
      ...(close ? formValues(form, "endsBefore", "endReason") : {}),
      ...(replace ? { successor: {
        divisionId: form.get("successorDivision"), endsBefore: form.get("successorEnd"),
        rollNumber: form.get("successorRoll"),
        ...(close ? {} : { studentId: form.get("successorStudent"), startsOn: form.get("successorStart") }),
      } } : {}),
    })}>
    {close && <>
      <Field name="endsBefore" label="Transition date (exclusive end)" type="date" initial={value(row, "ends_before")} />
      <Select name="endReason" label="Placement ending" options={endReasons} />
    </>}
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={replace} onChange={(event) => setReplace(event.target.checked)} />
      {close ? "Create successor starting on the transition date" : "Create a verified replacement placement"}
    </label>
    {replace && <div className="space-y-3 rounded-lg bg-canvas p-3">
      {!close && <>
        <AcademicPicker role="administrator" resource="students" revision={revision} label="Replacement student"
          name="successorStudent" describe={rosterLabel} search />
        <Field name="successorStart" label="Replacement first day" type="date" />
      </>}
      <PlacementPicker revision={revision} name="successorDivision" />
      <Field name="successorEnd" label="Successor end date (exclusive)" type="date" />
      <Field name="successorRoll" label="Successor roll number" required={false} />
    </div>}
  </AcademicForm>;
}

export function EnrollmentSummary({ row }: { row: AcademicRow }) {
  return <>
    <h3 className="font-semibold">{placementLabel(row)}</h3>
    <p className={muted}>
      <span className="capitalize">{row.status}</span> · {row.starts_on} to before {row.ends_before}
      {row.end_reason && " · " + row.end_reason}
      {row.roll_number && " · Roll " + row.roll_number}
    </p>
  </>;
}

export function RegisteredSubjects({ role, enrollment, revision, onSaved }: {
  role: "student" | "administrator"; enrollment: AcademicRow; revision: number; onSaved: () => void;
}) {
  const scope = value(enrollment, "id");
  return <section className={panel}>
    <h2 className="text-lg font-semibold">Registered subjects</h2>
    {role === "administrator" && ["current", "scheduled"].includes(value(enrollment, "status")) && <Disclosure label="Register a subject">
      <AcademicForm role={role} action="registration_create" label="Register subject" onSaved={onSaved}
        toBody={(form) => ({ target: scope, subjectId: form.get("subjectId") })}>
        <AcademicPicker role={role} resource="subjects" scope={value(enrollment, "division_id")} revision={revision}
          label="Verified subject" name="subjectId" describe={subjectLabel} />
      </AcademicForm>
    </Disclosure>}
    <CollectionView role={role} resource="registrations" scope={scope} revision={revision} empty="No registered subjects are available.">
      {(rows) => <ul className="space-y-2">{rows.map((row) => <li key={value(row, "id")} className="space-y-2">
        <p>{subjectLabel(row)} {row.voided_at && <span className={muted}>· Voided</span>}</p>
        {role === "administrator" && !row.voided_at && enrollment.status !== "voided" && <Disclosure label="Void registration">
          <AcademicForm role={role} action="registration_void" label="Confirm void" reason onSaved={onSaved}
            toBody={() => ({ target: row.id, expectedRevision: row.revision })} />
        </Disclosure>}
      </li>)}</ul>}
    </CollectionView>
  </section>;
}

export function EnrollmentDetails({ role, enrollment, revision, onSaved }: {
  role: "student" | "administrator"; enrollment: AcademicRow; revision: number; onSaved: () => void;
}) {
  return <div className="space-y-4">
    <RegisteredSubjects role={role} enrollment={enrollment} revision={revision} onSaved={onSaved} />
    {(["marks", "attendance", "results"] as const).map((kind) =>
      <AcademicRecords key={kind} kind={kind} role={role} scope={value(enrollment, "id")} revision={revision} onSaved={onSaved} />)}
  </div>;
}

export function ManagePlacements({ student, revision, onSaved }: {
  student: string; revision: number; onSaved: () => void;
}) {
  const [selected, setSelected] = useState("");
  return <>
    <section className={panel}>
      <h2 className="text-lg font-semibold">Enrollment placements</h2>
      <Disclosure label="Add verified placement">
        <AcademicForm role="administrator" action="enrollment_create" label="Save placement" onSaved={onSaved}
          toBody={(form) => ({ target: student, ...formValues(form, "divisionId", "startsOn", "endsBefore", "rollNumber") })}>
          <PlacementPicker revision={revision} />
          <PlacementFields />
        </AcademicForm>
      </Disclosure>
      <CollectionView role="administrator" resource="enrollments" scope={student} revision={revision} empty="This Student has no placements.">
        {(rows) => <ul className="space-y-3">{rows.map((row) => <li key={value(row, "id")} className="space-y-2 rounded-lg border border-line p-3">
          <EnrollmentSummary row={row} />
          <button type="button" className="text-sm font-semibold text-link underline"
            aria-expanded={selected === row.id} onClick={() => setSelected(selected === row.id ? "" : value(row, "id"))}>
            {selected === row.id ? "Hide academic records" : "View academic records"}
          </button>
          {row.status !== "voided" && <>
            {row.can_correct && <Disclosure label="Correct unused placement">
              <AcademicForm role="administrator" action="enrollment_correct" label="Save correction" onSaved={onSaved} reason
                toBody={(form) => ({ target: row.id, expectedRevision: row.revision, ...formValues(form, "startsOn", "endsBefore", "rollNumber") })}>
                <PlacementFields row={row} />
              </AcademicForm>
            </Disclosure>}
            <Disclosure label="Close or transfer placement"><PlacementChange row={row} mode="close" revision={revision} onSaved={onSaved} /></Disclosure>
            <Disclosure label="Void incorrect placement"><PlacementChange row={row} mode="void" revision={revision} onSaved={onSaved} /></Disclosure>
          </>}
          {selected === row.id && <>
            {row.status !== "voided" && <ProgressionPanel role="administrator" scope={value(row, "id")} revision={revision} />}
            <EnrollmentDetails role="administrator" enrollment={row} revision={revision} onSaved={onSaved} />
          </>}
        </li>)}</ul>}
      </CollectionView>
    </section>
  </>;
}
